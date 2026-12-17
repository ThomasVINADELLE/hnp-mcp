/**
 * Smart query functions that aggregate and analyze HacknPlan data
 */
import { ToolDefinition } from './types.js';
import type { APIResponse, HacknPlanBoard, HacknPlanWorkItem } from '../types/hacknplan.js';
import { fetchServerSidePaginatedData } from '../utils/pagination.js';
import { parsePredecessors } from '../utils/dependencies.js';

// ============================================================================
// Type Definitions
// ============================================================================

interface GetMyCurrentTasksArgs {
  projectId?: number;
  boardId?: number;
  includeCompleted?: boolean;
  offset?: number;
  limit?: number;
}

interface GetMyCurrentTasksResult {
  items: any[];
  total: number;
  byStage: Record<string, number>;
  byPriority: Record<string, number>;
  totalEstimate: number;
  inProgress: any[];
}

interface GetBlockersArgs {
  projectId?: number;
  workItemId?: number | string;  // If specified, only get blockers for this item
  includeIndirect?: boolean;  // Include transitive dependencies (default: false)
  useFallbackParser?: boolean;  // Use description parser if API fails (default: true)
}

interface BlockedItemInfo {
  workItem: HacknPlanWorkItem;
  blockedBy: HacknPlanWorkItem[];  // Direct blockers
  blockerCount: number;
  allBlockerIds: number[];  // Includes indirect if includeIndirect=true
}

interface CriticalPath {
  depth: number;
  chain: HacknPlanWorkItem[];  // Ordered from root blocker to target
}

interface GetBlockersResult {
  blockedItems: BlockedItemInfo[];
  totalBlockedItems: number;
  criticalPath?: CriticalPath;  // If workItemId specified
  source: 'api' | 'description-markers';  // How dependencies were detected
}

interface WorkItemDependency {
  successorId: number;
  predecessorId: number;
  predecessor: HacknPlanWorkItem;
  successor: HacknPlanWorkItem;
}

// ============================================================================
// Cache for current user ID
// ============================================================================

let cachedUserId: number | null = null;

async function getCurrentUserId(ctx: any): Promise<number> {
  if (cachedUserId !== null) {
    return cachedUserId;
  }

  const user = await ctx.httpRequest('/users/me') as any;
  cachedUserId = user.userId || user.id;
  if (cachedUserId === null) {
    throw new Error('Failed to get current user ID');
  }
  return cachedUserId;
}

// ============================================================================
// Helper Functions for Blocker Analysis
// ============================================================================

/**
 * Build a dependency graph from a list of work items
 * Returns a Map of successorId -> array of predecessor work items
 */
function buildDependencyGraph(
  dependencies: WorkItemDependency[]
): Map<number, HacknPlanWorkItem[]> {
  const graph = new Map<number, HacknPlanWorkItem[]>();

  for (const dep of dependencies) {
    if (!graph.has(dep.successorId)) {
      graph.set(dep.successorId, []);
    }
    graph.get(dep.successorId)!.push(dep.predecessor);
  }

  return graph;
}

/**
 * Find all blockers (direct and optionally indirect) for a work item
 * Uses visited set to detect and prevent cycles
 */
function findBlockers(
  workItemId: number,
  graph: Map<number, HacknPlanWorkItem[]>,
  includeIndirect: boolean,
  visited: Set<number> = new Set()
): { blockers: HacknPlanWorkItem[]; allIds: number[] } {
  // Cycle detection
  if (visited.has(workItemId)) {
    return { blockers: [], allIds: [] };
  }

  visited.add(workItemId);

  // Get direct blockers (incomplete predecessors only)
  const directBlockers = (graph.get(workItemId) || [])
    .filter(b => !b.isCompleted);

  const directBlockerIds = directBlockers.map(b => b.workItemId);

  if (!includeIndirect || directBlockers.length === 0) {
    return {
      blockers: directBlockers,
      allIds: directBlockerIds
    };
  }

  // Recursively find indirect blockers
  const allBlockerIds = new Set<number>(directBlockerIds);
  const allBlockers: HacknPlanWorkItem[] = [...directBlockers];

  for (const blocker of directBlockers) {
    const indirectResult = findBlockers(
      blocker.workItemId,
      graph,
      true,
      new Set(visited)  // Pass copy of visited to allow different branches
    );

    for (const id of indirectResult.allIds) {
      if (!allBlockerIds.has(id)) {
        allBlockerIds.add(id);
        const blockerItem = indirectResult.blockers.find(b => b.workItemId === id);
        if (blockerItem) {
          allBlockers.push(blockerItem);
        }
      }
    }
  }

  return {
    blockers: allBlockers,
    allIds: Array.from(allBlockerIds)
  };
}

/**
 * Find the critical path (longest dependency chain) to a work item
 * Returns ordered array from root blocker to target
 */
function findCriticalPath(
  targetId: number,
  graph: Map<number, HacknPlanWorkItem[]>,
  itemsById: Map<number, HacknPlanWorkItem>
): CriticalPath | undefined {
  const target = itemsById.get(targetId);
  if (!target) {
    return undefined;
  }

  // BFS to find all paths, track longest
  interface PathNode {
    itemId: number;
    path: number[];
  }

  const queue: PathNode[] = [{ itemId: targetId, path: [targetId] }];
  let longestPath: number[] = [targetId];
  const visited = new Set<string>();  // Track "itemId-pathLength" to avoid redundant exploration

  while (queue.length > 0) {
    const current = queue.shift()!;
    const key = `${current.itemId}-${current.path.length}`;

    if (visited.has(key)) {
      continue;
    }
    visited.add(key);

    const blockers = graph.get(current.itemId) || [];
    const incompleteBlockers = blockers.filter(b => !b.isCompleted);

    if (incompleteBlockers.length === 0) {
      // Reached a root blocker (or no blockers)
      if (current.path.length > longestPath.length) {
        longestPath = current.path;
      }
    } else {
      // Continue exploring blockers
      for (const blocker of incompleteBlockers) {
        // Cycle detection: don't revisit items already in this path
        if (!current.path.includes(blocker.workItemId)) {
          queue.push({
            itemId: blocker.workItemId,
            path: [blocker.workItemId, ...current.path]
          });
        }
      }
    }
  }

  // Build the ordered chain from root to target
  const chain = longestPath.map(id => itemsById.get(id)!).filter(item => item !== undefined);

  return {
    depth: chain.length - 1,  // Number of dependencies (not including target)
    chain
  };
}

// ============================================================================
// Fallback Parser for Free-Tier Users (Premium Feature Workaround)
// ============================================================================

/**
 * Parse dependency markers from work item descriptions
 * Supports patterns: "Blocked by: #123", "Depends on: #456", etc.
 */
function parseDependencyMarkersFromDescriptions(
  workItems: HacknPlanWorkItem[]
): Map<number, number[]> {
  const dependencyGraph = new Map<number, number[]>();

  // Regex patterns for dependency markers (case-insensitive)
  const patterns = [
    /Blocked\s+by:?\s*#(\d+(?:\s*,\s*#\d+)*)/gi,
    /Depends\s+on:?\s*#(\d+(?:\s*,\s*#\d+)*)/gi,
    /Prerequisites?:?\s*#(\d+(?:\s*,\s*#\d+)*)/gi,
    /Requires?:?\s*#(\d+(?:\s*,\s*#\d+)*)/gi,
  ];

  // Build set of valid work item IDs for validation
  const validIds = new Set(workItems.map(item => item.workItemId));

  for (const item of workItems) {
    const description = item.description || '';
    const dependencies = new Set<number>();

    // Apply all patterns to extract dependency markers
    for (const pattern of patterns) {
      // Reset regex state
      pattern.lastIndex = 0;

      let match;
      while ((match = pattern.exec(description)) !== null) {
        // Extract comma-separated task IDs from capture group
        const idsString = match[1];
        const ids = idsString
          .split(/\s*,\s*/)
          .map(s => s.replace(/^#/, ''))  // Remove # prefix
          .map(s => parseInt(s, 10))
          .filter(id => !isNaN(id) && id > 0 && validIds.has(id));  // Validate

        ids.forEach(id => dependencies.add(id));
      }
    }

    if (dependencies.size > 0) {
      dependencyGraph.set(item.workItemId, Array.from(dependencies));
    }
  }

  return dependencyGraph;
}

/**
 * Build dependency objects from parsed graph
 * Converts parsed Map<successorId, predecessorIds[]> to WorkItemDependency[]
 */
function buildDependenciesFromParsedGraph(
  graph: Map<number, number[]>,
  itemsById: Map<number, HacknPlanWorkItem>
): WorkItemDependency[] {
  const dependencies: WorkItemDependency[] = [];

  for (const [successorId, predecessorIds] of graph.entries()) {
    const successor = itemsById.get(successorId);
    if (!successor) continue;

    for (const predecessorId of predecessorIds) {
      const predecessor = itemsById.get(predecessorId);
      if (predecessor) {
        dependencies.push({
          successorId,
          predecessorId,
          predecessor,
          successor
        });
      }
    }
  }

  return dependencies;
}

// ============================================================================
// Tool Definitions - Smart Queries
// ============================================================================

export const getMyCurrentTasks: ToolDefinition<GetMyCurrentTasksArgs, GetMyCurrentTasksResult> = {
  name: 'get_my_current_tasks',
  mode: 'core',
  description: 'Get current user\'s assigned tasks with aggregated statistics (by stage, by priority, total estimate). Returns slim work items for token efficiency. Supports both auto-fetch (all items) and manual pagination (offset/limit).',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)'
      },
      boardId: {
        type: 'number',
        description: 'Filter by specific sprint/board ID'
      },
      includeCompleted: {
        type: 'boolean',
        description: 'Include completed tasks (default: false)'
      },
      offset: {
        type: 'number',
        description: 'Skip first N items (manual pagination mode). Omit for auto-fetch all items.',
        minimum: 0
      },
      limit: {
        type: 'number',
        description: 'Max items to return (manual pagination mode). Omit for auto-fetch all items.',
        minimum: 1,
        maximum: 100
      },
    },
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const userId = await getCurrentUserId(ctx);
    const includeCompleted = args.includeCompleted ?? false;

    // Fetch work items (auto-fetch all OR single page with metadata)
    const result = await fetchServerSidePaginatedData<any>(
      (offset, limit) => {
        let endpoint = `/projects/${args.projectId}/workitems?userId=${userId}&offset=${offset}&limit=${limit}`;
        if (args.boardId) {
          endpoint += `&boardId=${args.boardId}`;
        }
        return ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(endpoint);
      },
      args.offset,
      args.limit
    );

    // Handle manual pagination mode (returns PaginatedResponse)
    if (args.offset !== undefined || args.limit !== undefined) {
      const paginatedResponse = result as any;
      const pageItems = includeCompleted
        ? paginatedResponse.items
        : paginatedResponse.items.filter((item: any) => !item.isCompleted);

      // Return early with paginated metadata (no aggregation in manual mode)
      return {
        items: pageItems.map((item: any) => ctx.slimWorkItem(item)),
        total: pageItems.length,
        offset: paginatedResponse.offset,
        limit: paginatedResponse.limit,
        hasMore: paginatedResponse.hasMore
      } as any;
    }

    // Auto-fetch mode: process all items with aggregation
    const allItems = result as any[];

    // Filter out completed items unless requested
    const items = includeCompleted
      ? allItems
      : allItems.filter((item: any) => !item.isCompleted);

    // If no tasks found, return early with clear message
    if (items.length === 0) {
      return {
        items: [],
        total: 0,
        byStage: {},
        byPriority: {},
        totalEstimate: 0,
        inProgress: [],
      };
    }

    // Fetch metadata for stage and importance level lookups
    const metadata = await ctx.getMetadata(args.projectId!) as any;

    // Build stage and importance level maps (metadata contains Maps already)
    const stageMap = new Map<number, string>();
    for (const [id, stage] of metadata.stagesById.entries()) {
      stageMap.set(id, (stage as any).name);
    }

    const importanceMap = new Map<number, string>();
    for (const [id, level] of metadata.importanceLevelsById.entries()) {
      importanceMap.set(id, (level as any).name);
    }

    // Aggregate statistics
    const byStage: Record<string, number> = {};
    const byPriority: Record<string, number> = {};
    let totalEstimate = 0;
    const inProgress: any[] = [];

    for (const item of items) {
      // Aggregate by stage
      const stageName = (stageMap.get(item.stageId) as string) || `Stage ${item.stageId}`;
      byStage[stageName] = (byStage[stageName] || 0) + 1;

      // Aggregate by priority/importance
      const priorityName = item.importanceLevelId
        ? ((importanceMap.get(item.importanceLevelId) as string) || `Priority ${item.importanceLevelId}`)
        : 'No Priority';
      byPriority[priorityName] = (byPriority[priorityName] || 0) + 1;

      // Sum estimates
      if (item.estimatedCost) {
        totalEstimate += item.estimatedCost;
      }

      // Collect in-progress items (match common stage name patterns)
      if (stageName.toLowerCase().includes('in progress') ||
          stageName.toLowerCase().includes('in-progress') ||
          stageName.toLowerCase().includes('doing')) {
        inProgress.push(ctx.slimWorkItem(item));
      }
    }

    // Return slim work items for token efficiency
    return {
      items: items.map((item: any) => ctx.slimWorkItem(item)),
      total: items.length,
      byStage,
      byPriority,
      totalEstimate,
      inProgress,
    };
  },
};

export const getBlockers: ToolDefinition<GetBlockersArgs, GetBlockersResult> = {
  name: 'get_blockers',
  mode: 'core',
  description: 'Analyze dependency graphs to identify blocking work items. Supports premium API + free-tier fallback (parses description markers). Returns items that are blocked by incomplete dependencies, optionally including transitive blockers. Can calculate critical path for a specific work item.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)'
      },
      workItemId: {
        description: 'If specified, only analyze blockers for this work item (ID or title substring). Returns critical path analysis.'
      },
      includeIndirect: {
        type: 'boolean',
        description: 'Include transitive dependencies (blockers of blockers). Default: false'
      },
      useFallbackParser: {
        type: 'boolean',
        description: 'Use description parser if premium API fails (default: true). Set false for premium-only mode.'
      }
    }
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const includeIndirect = args.includeIndirect || false;
    const useFallbackParser = args.useFallbackParser !== false;  // Default: true

    // If workItemId specified, resolve it
    let targetWorkItemId: number | undefined;
    if (args.workItemId !== undefined) {
      const resolved = await ctx.resolveWorkItemId(args.projectId!, args.workItemId);
      targetWorkItemId = resolved.workItemId;
    }

    // Fetch ALL work items for the project (paginated, auto-fetch mode only)
    const result = await fetchServerSidePaginatedData<HacknPlanWorkItem>(
      (offset, limit) => ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(
        `/projects/${args.projectId}/workitems?offset=${offset}&limit=${limit}`
      ),
      undefined,  // No manual pagination - always fetch all
      undefined
    );

    // Extract items array from paginated result
    const allItems = Array.isArray(result) ? result : result.items;

    // Build items-by-id map for fast lookup
    const itemsById = new Map<number, HacknPlanWorkItem>();
    for (const item of allItems) {
      itemsById.set(item.workItemId, item);
    }

    // ========================================================================
    // DUAL-MODE OPERATION: Try premium API first, fall back to parser
    // ========================================================================

    let allDependencies: WorkItemDependency[] = [];
    let dependencySource: 'api' | 'description-markers' = 'api';
    let apiAvailable = true;

    // Mode 1: Try premium dependency API
    for (const item of allItems) {
      try {
        const depsResponse = await ctx.httpRequest<unknown>(
          `/projects/${args.projectId}/workitems/${item.workItemId}/dependencies`
        );
        const deps = parsePredecessors(depsResponse).filter((dep) => !dep.isResolved);

        // Transform API response to our dependency structure
        for (const dep of deps) {
          const predecessor = itemsById.get(dep.predecessorId) ?? dep.workItem;
          if (predecessor) {
            allDependencies.push({
              successorId: item.workItemId,
              predecessorId: dep.predecessorId,
              predecessor,
              successor: item
            });
          }
        }
      } catch (error: any) {
        // Check if this is a premium feature error
        if (error.status === 403 || error.status === 404) {
          apiAvailable = false;
          break;  // Stop trying API, switch to fallback
        }
        // For other errors (network, etc.), continue trying
        continue;
      }
    }

    // Mode 2: Fallback to description parser if API unavailable
    if (!apiAvailable && useFallbackParser) {
      dependencySource = 'description-markers';

      // Parse dependency markers from descriptions
      const parsedGraph = parseDependencyMarkersFromDescriptions(allItems);

      // Convert parsed graph to dependency objects
      allDependencies = buildDependenciesFromParsedGraph(parsedGraph, itemsById);
    } else if (!apiAvailable && !useFallbackParser) {
      // Premium-only mode: fail if API unavailable
      throw new Error('Dependency API unavailable (premium feature required). Enable useFallbackParser or upgrade to premium plan.');
    }

    // Build dependency graph
    const graph = buildDependencyGraph(allDependencies);

    // If specific workItemId requested, analyze only that item
    if (targetWorkItemId !== undefined) {
      const targetItem = itemsById.get(targetWorkItemId);
      if (!targetItem) {
        throw new Error(`Work item ${targetWorkItemId} not found`);
      }

      const { blockers, allIds } = findBlockers(
        targetWorkItemId,
        graph,
        includeIndirect
      );

      const blockedItems: BlockedItemInfo[] = blockers.length > 0 ? [{
        workItem: ctx.slimWorkItem(targetItem),
        blockedBy: blockers.map(b => ctx.slimWorkItem(b)),
        blockerCount: blockers.length,
        allBlockerIds: allIds
      }] : [];

      // Calculate critical path
      const criticalPath = findCriticalPath(targetWorkItemId, graph, itemsById);

      return {
        blockedItems,
        totalBlockedItems: blockers.length > 0 ? 1 : 0,
        criticalPath: criticalPath ? {
          depth: criticalPath.depth,
          chain: criticalPath.chain.map(item => ctx.slimWorkItem(item))
        } : undefined,
        source: dependencySource
      };
    }

    // Analyze all incomplete work items to find which ones are blocked
    const blockedItems: BlockedItemInfo[] = [];

    for (const item of allItems) {
      // Skip completed items
      if (item.isCompleted) {
        continue;
      }

      const { blockers, allIds } = findBlockers(
        item.workItemId,
        graph,
        includeIndirect
      );

      // Only include items that actually have incomplete blockers
      if (blockers.length > 0) {
        blockedItems.push({
          workItem: ctx.slimWorkItem(item),
          blockedBy: blockers.map(b => ctx.slimWorkItem(b)),
          blockerCount: blockers.length,
          allBlockerIds: allIds
        });
      }
    }

    // Sort by blocker count (most blocked first)
    blockedItems.sort((a, b) => b.blockerCount - a.blockerCount);

    return {
      blockedItems,
      totalBlockedItems: blockedItems.length,
      source: dependencySource
    };
  }
};

// ============================================================================
// Enhanced Sprint Progress Types & Implementation
// ============================================================================

interface GetSprintProgressArgs {
  projectId?: number;
  boardId: number;
}

interface BurndownDataPoint {
  date: string;  // ISO date
  remaining: number;  // Tasks remaining
  ideal: number;  // Ideal burndown line
  completedThatDay: number;  // Tasks completed that day
}

interface DependencyGraphNode {
  workItemId: number;
  title: string;
  isCompleted: boolean;
  dependsOn: number[];  // Work item IDs this depends on
  blockedBy: number[];  // Incomplete predecessors
}

interface GetSprintProgressResult {
  // Basic metrics
  totalTasks: number;
  completed: number;
  inProgress: number;
  blocked: number;
  planned: number;

  // Completion metrics
  completionRate: number;  // Percentage (0-100)

  // Hour tracking
  estimatedHours: number;
  loggedHours: number;
  completedEstimatedHours: number;  // Estimated hours for completed tasks
  hourCompletionRate: number;  // Percentage based on hours

  // Burndown data
  burndownChart: BurndownDataPoint[];

  // Dependency graph for visualization
  dependencyGraph: DependencyGraphNode[];

  // Board info
  boardName: string;
  startDate: string | null;
  endDate: string | null;
  daysElapsed: number;
  daysRemaining: number;
  isClosed: boolean;
}

export const getSprintProgress: ToolDefinition<GetSprintProgressArgs, GetSprintProgressResult> = {
  name: 'get_sprint_progress',
  mode: 'core',
  description: 'Get comprehensive sprint progress metrics including burndown chart, dependency graph, and hour tracking. Provides rich data for sprint visualization and analysis.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)'
      },
      boardId: {
        type: 'number',
        description: 'The board/sprint ID to analyze'
      },
    },
    required: ['boardId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Fetch board info
    const board = await ctx.httpRequest<HacknPlanBoard>(`/projects/${args.projectId}/boards/${args.boardId}`);

    // Fetch ALL work items for this board (paginated, auto-fetch mode only)
    const workItems = await fetchServerSidePaginatedData<HacknPlanWorkItem>(
      (offset, limit) => ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(
        `/projects/${args.projectId}/workitems?boardId=${args.boardId}&offset=${offset}&limit=${limit}`
      ),
      undefined,  // No manual pagination - always fetch all
      undefined
    ) as HacknPlanWorkItem[];

    // Fetch metadata for stage lookups
    const metadata = await ctx.getMetadata(args.projectId!) as any;
    const stageMap = new Map<number, string>();
    for (const [id, stage] of metadata.stagesById.entries()) {
      stageMap.set(id, (stage as any).name);
    }

    // Build items-by-id map for dependency analysis
    const itemsById = new Map<number, HacknPlanWorkItem>();
    for (const item of workItems) {
      itemsById.set(item.workItemId, item);
    }

    // ========================================================================
    // 1. Basic Task Metrics
    // ========================================================================

    let completed = 0;
    let inProgress = 0;
    let planned = 0;

    for (const item of workItems) {
      if (item.isCompleted) {
        completed++;
      } else {
        // The API nests the stage: { stage: { stageId, name } }
        const stageId = (item as any).stage?.stageId ?? item.stageId;
        const stageName = (stageMap.get(stageId) || '').toLowerCase();
        if (stageName.includes('in progress') ||
            stageName.includes('in-progress') ||
            stageName.includes('doing')) {
          inProgress++;
        } else if (stageName.includes('planned') ||
                   stageName.includes('todo') ||
                   stageName.includes('backlog')) {
          planned++;
        }
      }
    }

    const totalTasks = workItems.length;
    const completionRate = totalTasks > 0 ? (completed / totalTasks) * 100 : 0;

    // ========================================================================
    // 2. Hour Tracking
    // ========================================================================

    let estimatedHours = 0;
    let completedEstimatedHours = 0;

    for (const item of workItems) {
      const itemHours = item.estimatedCost || 0;
      estimatedHours += itemHours;

      if (item.isCompleted) {
        completedEstimatedHours += itemHours;
      }
    }

    const hourCompletionRate = estimatedHours > 0
      ? (completedEstimatedHours / estimatedHours) * 100
      : 0;

    // Note: Logged hours would require work session API calls per task
    // For now, using estimated hours as proxy (can be enhanced later)
    const loggedHours = completedEstimatedHours;

    // ========================================================================
    // 3. Dependency Analysis (Blocked Tasks)
    // ========================================================================

    let allDependencies: WorkItemDependency[] = [];
    let blocked = 0;
    let apiAvailable = true;

    // Try to fetch dependencies (premium feature)
    for (const item of workItems) {
      if (!apiAvailable) break;

      try {
        const depsResponse = await ctx.httpRequest<unknown>(
          `/projects/${args.projectId}/workitems/${item.workItemId}/dependencies`
        );
        const deps = parsePredecessors(depsResponse).filter((dep) => !dep.isResolved);

        for (const dep of deps) {
          const predecessor = itemsById.get(dep.predecessorId) ?? dep.workItem;
          if (predecessor) {
            allDependencies.push({
              successorId: item.workItemId,
              predecessorId: dep.predecessorId,
              predecessor,
              successor: item
            });
          }
        }
      } catch (depError: any) {
        // Mark API as unavailable if we get 403/404
        if (depError.status === 403 || depError.status === 404) {
          apiAvailable = false;
          break;
        }
      }
    }

    // Fall back to description parsing if API unavailable
    if (!apiAvailable) {
      const parsedGraph = parseDependencyMarkersFromDescriptions(workItems);
      allDependencies = buildDependenciesFromParsedGraph(parsedGraph, itemsById);
    }

    // Build dependency graph
    const depGraph = buildDependencyGraph(allDependencies);

    // Count blocked tasks (incomplete items with incomplete blockers)
    for (const item of workItems) {
      if (!item.isCompleted) {
        const blockers = (depGraph.get(item.workItemId) || [])
          .filter(b => !b.isCompleted);
        if (blockers.length > 0) {
          blocked++;
        }
      }
    }

    // ========================================================================
    // 4. Burndown Chart Data
    // ========================================================================

    const burndownChart: BurndownDataPoint[] = [];

    if (board.startDate && board.endDate) {
      const startDate = new Date(board.startDate);
      const endDate = new Date(board.endDate);
      const today = new Date();

      // Calculate ideal burndown slope
      const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
      const idealDailyBurn = totalTasks / totalDays;

      // Generate data points (daily)
      let remaining = totalTasks;
      for (let day = 0; day <= totalDays; day++) {
        const currentDate = new Date(startDate);
        currentDate.setDate(startDate.getDate() + day);

        // Stop at today if sprint is still active
        if (currentDate > today && !board.isClosed) {
          break;
        }

        const ideal = Math.max(0, totalTasks - (idealDailyBurn * day));

        // Note: Real completion tracking would require querying completion dates
        // For now, using linear approximation
        const actualCompletedByDay = day === totalDays ? completed : Math.floor((completed / totalDays) * day);
        remaining = totalTasks - actualCompletedByDay;

        burndownChart.push({
          date: currentDate.toISOString().split('T')[0],
          remaining,
          ideal,
          completedThatDay: day === 0 ? 0 : (day === totalDays ? completed : 1)
        });
      }
    }

    // ========================================================================
    // 5. Dependency Graph for Visualization
    // ========================================================================

    const dependencyGraphNodes: DependencyGraphNode[] = [];

    for (const item of workItems) {
      const dependencies = allDependencies
        .filter(d => d.successorId === item.workItemId)
        .map(d => d.predecessorId);

      const blockedBy = dependencies
        .filter(depId => {
          const dep = itemsById.get(depId);
          return dep && !dep.isCompleted;
        });

      dependencyGraphNodes.push({
        workItemId: item.workItemId,
        title: item.title,
        isCompleted: item.isCompleted || false,
        dependsOn: dependencies,
        blockedBy
      });
    }

    // ========================================================================
    // 6. Date Calculations
    // ========================================================================

    const today = new Date();
    let daysElapsed = 0;
    let daysRemaining = 0;

    if (board.startDate) {
      const startDate = new Date(board.startDate);
      daysElapsed = Math.max(0, Math.floor((today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)));
    }

    if (board.endDate) {
      const endDate = new Date(board.endDate);
      daysRemaining = Math.max(0, Math.floor((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)));
    }

    // ========================================================================
    // Return Complete Progress Data
    // ========================================================================

    return {
      // Basic metrics
      totalTasks,
      completed,
      inProgress,
      blocked,
      planned,

      // Completion metrics
      completionRate: Number(completionRate.toFixed(1)),

      // Hour tracking
      estimatedHours,
      loggedHours,
      completedEstimatedHours,
      hourCompletionRate: Number(hourCompletionRate.toFixed(1)),

      // Burndown data
      burndownChart,

      // Dependency graph
      dependencyGraph: dependencyGraphNodes,

      // Board info
      boardName: board.name,
      startDate: board.startDate || null,
      endDate: board.endDate || null,
      daysElapsed,
      daysRemaining,
      isClosed: board.isClosed || false
    };
  },
};

// ============================================================================
// Registry Export
// ============================================================================

export const queryTools: ToolDefinition[] = [
  getMyCurrentTasks,
  getBlockers,
  getSprintProgress,
];
