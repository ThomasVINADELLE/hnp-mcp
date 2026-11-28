/**
 * Advanced operations: search, batch, slim queries, analytics
 */
import { ToolDefinition } from './types.js';
import { stageDeletion } from '../cache/staging-cache.js';
import { buildDeletionPreview, buildDeletionWarnings, getCacheCapacity } from '../utils/warning-builder.js';
import { batchOperationWithMessages } from '../utils/batch.js';
import { fetchServerSidePaginatedData } from '../utils/pagination.js';
import type { ConfirmationRequestResponse, DeletionPreview } from '../types/deletion.js';
import type { APIResponse, HacknPlanBoard, HacknPlanStage, HacknPlanWorkItem } from '../types/hacknplan.js';
import { createWorkItem, updateWorkItem } from './work-items.js';
import { fetchWorkItemForRecovery } from '../internal/work-item-ops.js';
import type { InternalContext } from '../internal/types.js';

// ============================================================================
// Type Definitions - Slim Operations (REMOVED - use verbosity parameter)
// ============================================================================
// Slim variants consolidated into base tools with verbosity parameter.
// Use list_projects/list_boards/list_work_items with verbosity='slim' instead.

// ============================================================================
// Type Definitions - Search
// ============================================================================

interface SearchWorkItemsArgs {
  projectId?: number;
  boardId?: number;
  categoryId?: number;
  stageId?: number;
  milestoneId?: number;
  assignedUserId?: number;
  tags?: (string | number)[];
  isCompleted?: boolean;
  titleContains?: string;
  descriptionContains?: string;
  minEstimate?: number;
  maxEstimate?: number;
  importanceLevels?: (string | number)[];
  categories?: (string | number)[];
  hasAssignedUsers?: boolean;
}

// ============================================================================
// Type Definitions - Batch Operations
// ============================================================================

interface BatchCreateWorkItemsArgs {
  projectId?: number;
  workItems: Array<{
    title: string;
    description?: string;
    categoryId: string | number;
    importanceLevelId?: string | number;
    tagIds?: (string | number)[];
    boardId?: number;
    estimatedCost?: number;
  }>;
}

interface BatchUpdateWorkItemsArgs {
  projectId: number;
  updates: Array<{
    workItemId: number;
    stageId?: number;
    boardId?: number;
    isCompleted?: boolean;
  }>;
}

interface BatchDeleteWorkItemsArgs {
  projectId?: number;
  workItemIds: number[];
}

// ============================================================================
// Type Definitions - Analytics
// ============================================================================

interface GetSprintSummaryArgs {
  projectId: number;
  boardId: number;
}

interface GetWorkItemChildrenArgs {
  projectId: number;
  workItemId: number;
}

interface CreateWorkItemAtomicArgs {
  projectId?: number;
  title: string;
  description?: string;
  categoryId: string | number;
  boardId?: number;
  stageId?: number;
  importanceLevelId?: string | number;
  tagIds?: (string | number)[];
  estimatedCost?: number;
}

// ============================================================================
// Tool Definitions - Slim Operations (REMOVED)
// ============================================================================
// Slim variants removed - use base tools with verbosity='slim' instead:
// - list_projects_slim → list_projects({ verbosity: 'slim' })
// - list_boards_slim → list_boards({ verbosity: 'slim' })
// - list_work_items_slim → list_work_items({ verbosity: 'slim' })

// ============================================================================
// Tool Definitions - Search
// ============================================================================

export const searchWorkItems: ToolDefinition<SearchWorkItemsArgs> = {
  name: 'search_work_items',
  mode: 'core',
  description: 'Advanced search for work items with multiple filter criteria. Combines API filters with client-side filtering for comprehensive queries.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'Filter by board/sprint ID' },
      categoryId: { type: 'number', description: 'Filter by category ID' },
      stageId: { type: 'number', description: 'Filter by stage ID' },
      milestoneId: { type: 'number', description: 'Filter by milestone ID' },
      assignedUserId: { type: 'number', description: 'Filter by assigned user ID' },
      tags: { type: 'array', description: 'Filter by tag names or IDs (e.g., [\'vulkan\', \'performance\'] or [1, 8])' },
      isCompleted: { type: 'boolean', description: 'Filter by completion status' },
      titleContains: { type: 'string', description: 'Filter by title substring (case-insensitive)' },
      descriptionContains: { type: 'string', description: 'Filter by description substring (case-insensitive)' },
      minEstimate: { type: 'number', description: 'Minimum estimated cost' },
      maxEstimate: { type: 'number', description: 'Maximum estimated cost' },
      importanceLevels: { type: 'array', description: 'Filter by importance levels (names or IDs, e.g., [\'urgent\', \'high\'] or [1, 2])' },
      categories: { type: 'array', description: 'Filter by category names or IDs (e.g., [\'programming\', \'bug\'] or [1, 5])' },
      hasAssignedUsers: { type: 'boolean', description: 'Filter by whether task has assigned users (true) or not (false)' },
    },
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Extract filter criteria
    const filters: any = {};
    if (args.boardId !== undefined) filters.boardId = args.boardId;
    if (args.categoryId !== undefined) filters.categoryId = args.categoryId;
    if (args.stageId !== undefined) filters.stageId = args.stageId;
    if (args.milestoneId !== undefined) filters.milestoneId = args.milestoneId;
    if (args.assignedUserId !== undefined) filters.assignedUserId = args.assignedUserId;
    if (args.tags !== undefined) filters.tags = args.tags;
    if (args.isCompleted !== undefined) filters.isCompleted = args.isCompleted;
    if (args.titleContains !== undefined) filters.titleContains = args.titleContains;
    if (args.descriptionContains !== undefined) filters.descriptionContains = args.descriptionContains;
    if (args.minEstimate !== undefined) filters.minEstimate = args.minEstimate;
    if (args.maxEstimate !== undefined) filters.maxEstimate = args.maxEstimate;
    if (args.importanceLevels !== undefined) filters.importanceLevels = args.importanceLevels;
    if (args.categories !== undefined) filters.categories = args.categories;
    if (args.hasAssignedUsers !== undefined) filters.hasAssignedUsers = args.hasAssignedUsers;

    return ctx.searchWorkItems(args.projectId!, filters);
  },
};

// ============================================================================
// Tool Definitions - Batch Operations
// ============================================================================

export const batchCreateWorkItems: ToolDefinition<BatchCreateWorkItemsArgs> = {
  name: 'batch_create_work_items',
  description: 'Create multiple work items at once from a list. v4.5+ supports name resolution and smart defaults.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItems: {
        type: 'array',
        description: 'Array of work items to create',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Title' },
            description: { type: 'string', description: 'Description' },
            categoryId: { description: 'Category ID or name' },
            importanceLevelId: { description: 'Importance level ID or name' },
            tagIds: { type: 'array', description: 'Tag IDs or names' },
            boardId: { type: 'number', description: 'Board ID' },
            estimatedCost: { type: 'number', description: 'Estimated cost' },
          },
          required: ['title', 'categoryId'],
        },
      },
    },
    required: ['workItems'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    return batchOperationWithMessages(
      args.workItems,
      async (item) => {
        // Call single operation with separate ResponseBuilder to capture messages
        // without polluting the batch-level ResponseBuilder
        const { ResponseBuilder } = await import('../utils/response-builder.js');
        const itemResponseBuilder = new ResponseBuilder();

        const created = await createWorkItem.handler(
          {
            projectId: args.projectId!,
            title: item.title,
            description: item.description,
            categoryId: item.categoryId,
            importanceLevelId: item.importanceLevelId,
            tagIds: item.tagIds,
            boardId: item.boardId,
            estimatedCost: item.estimatedCost,
          },
          { ...ctx, responseBuilder: itemResponseBuilder }
        );
        return created;
      },
      'title',
      {
        successMessage: (_items, count) => `Successfully created ${count} work item(s)`,
        failureMessage: (_items, failed, total) => `${failed} of ${total} work items failed to create`,
        formatFailedItem: (item, error) => `"${item.title}": ${error}`
      },
      ctx.responseBuilder
    );
  },
};

export const batchUpdateWorkItems: ToolDefinition<BatchUpdateWorkItemsArgs> = {
  name: 'batch_update_work_items',
  description: 'Update multiple work items at once (change stage, board, completion status)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      updates: {
        type: 'array',
        description: 'Array of work item updates',
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'Work item ID' },
            stageId: { type: 'number', description: 'Move to stage' },
            boardId: { type: 'number', description: 'Move to board' },
            isCompleted: { type: 'boolean', description: 'Mark as completed' },
          },
          required: ['workItemId'],
        },
      },
    },
    required: ['updates'],
  },
  handler: async (args, ctx) => {
    return batchOperationWithMessages(
      args.updates,
      async (update) => {
        // Call single operation with separate ResponseBuilder
        const { ResponseBuilder } = await import('../utils/response-builder.js');
        const itemResponseBuilder = new ResponseBuilder();

        return await updateWorkItem.handler(
          {
            projectId: args.projectId!,
            workItemId: update.workItemId,
            stageId: update.stageId,
            boardId: update.boardId,
            isCompleted: update.isCompleted,
          },
          { ...ctx, responseBuilder: itemResponseBuilder }
        );
      },
      'workItemId',
      {
        successMessage: (_items, count) => `Successfully updated ${count} work item(s)`,
        failureMessage: (_items, failed, total) => `${failed} of ${total} work items failed to update`,
        formatFailedItem: (item, error) => `#${item.workItemId}: ${error}`
      },
      ctx.responseBuilder
    );
  },
};

/**
 * Internal helper to stage work items for deletion.
 *
 * Shared by both batch_delete_work_items and delete_work_items tools.
 * Uses internal operations for consistent work item fetching.
 *
 * @param projectId - Project ID
 * @param workItemIds - Array of work item IDs to stage for deletion
 * @param ctx - Tool context (used to create InternalContext)
 * @returns Confirmation request response
 */
async function stageWorkItemsForDeletion(
  projectId: number,
  workItemIds: number[],
  ctx: { httpRequest: <T>(endpoint: string, method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown) => Promise<T>; cache: any }
): Promise<ConfirmationRequestResponse> {
  // Validate we have items to delete
  if (!workItemIds || workItemIds.length === 0) {
    throw new Error('workItemIds array is required and must not be empty');
  }

  // Create internal context for internal operations
  const internalCtx: InternalContext = {
    httpRequest: ctx.httpRequest,
    cache: ctx.cache,
    // These won't be used by fetchWorkItemForRecovery, but are required by interface
    getMetadata: async () => { throw new Error('Not implemented'); },
    resolveCategoryId: async () => { throw new Error('Not implemented'); },
    resolveImportanceLevelId: async () => { throw new Error('Not implemented'); },
    resolveTagIdsWithWarnings: async () => ({ validIds: [], warnings: [] }),
    resolveTagIds: async () => [],
  };

  // Fetch all work items using internal operation
  const fetchedItems = await Promise.all(
    workItemIds.map((id) => fetchWorkItemForRecovery(projectId, id, internalCtx))
  );

  // Filter out null (non-existent items) and collect valid work items
  const workItems = fetchedItems.filter(
    (item): item is HacknPlanWorkItem => item !== null
  );

  if (workItems.length === 0) {
    throw new Error('No valid work items found for the provided IDs');
  }

  // Get closed board IDs to detect items in closed sprints
  const closedBoardIds = new Set<number>();
  try {
    const boardsResponse = await ctx.httpRequest<HacknPlanBoard[] | { items: HacknPlanBoard[] }>(
      `/projects/${projectId}/boards`
    );
    const boards = Array.isArray(boardsResponse)
      ? boardsResponse
      : boardsResponse.items || [];

    for (const board of boards) {
      if (board.isClosed) {
        closedBoardIds.add(board.boardId);
      }
    }
  } catch (error) {
    // If we can't fetch boards, continue without closed sprint detection
    // This is non-critical for the deletion flow
  }

  // Get cache capacity for preview calculation
  const cacheCapacity = getCacheCapacity();

  // Build the deletion preview
  const preview: DeletionPreview = buildDeletionPreview(
    workItems,
    cacheCapacity,
    closedBoardIds
  );

  // Build warnings
  const warnings = buildDeletionWarnings(workItems, cacheCapacity, closedBoardIds);

  // Stage the deletion and get a confirmation token
  const confirmationToken = stageDeletion(
    {
      projectId,
      workItemIds: workItems.map((item) => item.workItemId),
      workItems,
    },
    preview
  );

  // Calculate expiration time (15 minutes from now)
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  // Determine if user approval is required (completed items, closed sprints, or logged hours)
  const hasCompletedItems = preview.breakdown.completed > 0;
  const hasClosedSprintItems = preview.breakdown.inClosedSprints > 0;
  const hasLoggedHours = preview.breakdown.withLoggedHours > 0;
  const userApprovalRequired = hasCompletedItems || hasClosedSprintItems || hasLoggedHours;

  // Build agent instruction if approval is required
  let agentInstruction: string | undefined;
  if (userApprovalRequired) {
    const reasons: string[] = [];
    if (hasCompletedItems) reasons.push(`${preview.breakdown.completed} completed items`);
    if (hasClosedSprintItems) reasons.push(`${preview.breakdown.inClosedSprints} items in closed sprints`);
    if (hasLoggedHours) reasons.push(`${preview.breakdown.withLoggedHours} items with logged hours`);

    agentInstruction =
      `⚠️ CRITICAL SAFETY CHECK: This deletion includes ${reasons.join(', ')}. ` +
      `You MUST ask the user for EXPLICIT APPROVAL before calling confirm_deletion. ` +
      `DO NOT proceed automatically. STOP and ask: "Do you want to proceed with deleting these items? (yes/no)"`;
  }

  // Return confirmation request response
  return {
    status: 'confirmation_required',
    confirmationToken,
    expiresAt,
    preview,
    warnings,
    requiresAuth: false, // 2FA is future feature
    userApprovalRequired,
    agentInstruction,
  };
}

export const batchDeleteWorkItems: ToolDefinition<BatchDeleteWorkItemsArgs> = {
  name: 'batch_delete_work_items',
  description:
    'Stages work items for deletion and returns a confirmation request. ' +
    'No items are deleted until confirm_deletion is called with the confirmation token. ' +
    'Generates preview with warnings if deletion count exceeds cache capacity.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      workItemIds: {
        type: 'array',
        items: { type: 'number' },
        description: 'Array of work item IDs to delete',
      },
    },
    required: ['workItemIds'],
  },
  handler: async (args, ctx): Promise<ConfirmationRequestResponse> => {
    // projectId auto-resolved by registry
    return stageWorkItemsForDeletion(args.projectId!, args.workItemIds, ctx);
  },
};

/**
 * delete_work_items - Array-based deletion tool (alias for batch_delete_work_items)
 *
 * Follows the array-based naming convention (delete_work_items) for consistency
 * with other plural operations like create_work_items, update_work_items.
 *
 * Same functionality as batch_delete_work_items:
 * - Stages work items for deletion
 * - Returns confirmation token
 * - Requires confirm_deletion call to execute
 * - Stores items in recovery cache for potential recovery
 */
export const deleteWorkItems: ToolDefinition<BatchDeleteWorkItemsArgs> = {
  name: 'delete_work_items',
  mode: 'core',
  description:
    'Delete one or more work items (array-based, requires confirmation). ' +
    'Stages items for deletion and returns a confirmation token. ' +
    'Call confirm_deletion with the token to execute the deletion. ' +
    'Items are stored in recovery cache before deletion for potential recovery.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      workItemIds: {
        type: 'array',
        items: { type: 'number' },
        description: 'Array of work item IDs to delete (1-100 items)',
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['workItemIds'],
  },
  handler: async (args, ctx): Promise<ConfirmationRequestResponse> => {
    // Validate item count
    if (args.workItemIds.length > 100) {
      throw new Error('Maximum 100 work items can be deleted at once');
    }
    // projectId auto-resolved by registry
    return stageWorkItemsForDeletion(args.projectId!, args.workItemIds, ctx);
  },
};

// ============================================================================
// Tool Definitions - Analytics & Special Operations
// ============================================================================

export const getSprintSummary: ToolDefinition<GetSprintSummaryArgs> = {
  name: 'get_sprint_summary',
  mode: 'core',
  description: 'Get a compressed summary of current sprint status with task counts by stage (highly optimized for token usage)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'The board/sprint ID' },
    },
    required: ['boardId'],
  },
  handler: async (args, ctx) => {
    // Get board info
    const board = await ctx.httpRequest<HacknPlanBoard>(`/projects/${args.projectId}/boards/${args.boardId}`);

    // Get ALL work items for this board (paginated, auto-fetch mode only)
    const result = await fetchServerSidePaginatedData<any>(
      (offset, limit) => ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(
        `/projects/${args.projectId}/workitems?boardId=${args.boardId}&offset=${offset}&limit=${limit}`
      ),
      undefined,  // No manual pagination - always fetch all
      undefined
    );

    // Extract items array from paginated result
    const workItems = Array.isArray(result) ? result : result.items;

    // Get stages to group by - API may return array or paginated response
    const stagesResponse = await ctx.httpRequest<APIResponse<HacknPlanStage>>(`/projects/${args.projectId}/stages`);
    const stages = Array.isArray(stagesResponse) ? stagesResponse : (stagesResponse.items || []);

    // Calculate summary
    const stageCounts: Record<string, number> = {};
    for (const stage of stages) {
      stageCounts[stage.name] = 0;
    }

    let completedCount = 0;
    let totalEstimate = 0;
    let completedEstimate = 0;

    for (const item of workItems) {
      if (item.stage?.name) {
        stageCounts[item.stage.name] = (stageCounts[item.stage.name] || 0) + 1;
      }
      if (item.isCompleted) completedCount++;
      totalEstimate += item.estimatedCost || 0;
      if (item.isCompleted) completedEstimate += item.estimatedCost || 0;
    }

    return {
      boardId: board.boardId,
      boardName: board.name,
      startDate: board.startDate,
      endDate: board.endDate,
      isClosed: board.isClosed,
      totalTasks: workItems.length,
      completedTasks: completedCount,
      totalEstimate,
      completedEstimate,
      stageCounts,
    };
  },
};

export const getWorkItemChildren: ToolDefinition<GetWorkItemChildrenArgs> = {
  name: 'get_work_item_children',
  description: 'Get all child work items (subtasks) of a parent user story',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The parent work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // Get ALL work items (paginated, auto-fetch mode only) and filter for children
    const allItems = await fetchServerSidePaginatedData<any>(
      (offset, limit) => ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(
        `/projects/${args.projectId}/workitems?offset=${offset}&limit=${limit}`
      ),
      undefined,  // No manual pagination - always fetch all
      undefined
    ) as any[];

    return allItems.filter((item: any) => item.parentStoryId === args.workItemId);
  },
};

export const createWorkItemAtomic: ToolDefinition<CreateWorkItemAtomicArgs> = {
  name: 'create_work_item_atomic',
  description: 'Create a work item atomically with all related operations in a single transaction. v4.5+ supports name resolution.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      title: { type: 'string', description: 'Title of the work item' },
      description: { type: 'string', description: 'Description/details' },
      categoryId: { description: 'Category ID or name' },
      boardId: { type: 'number', description: 'Board/sprint to add to' },
      stageId: { type: 'number', description: 'Stage ID' },
      importanceLevelId: { description: 'Importance level ID or name' },
      tagIds: { type: 'array', description: 'Tag IDs or names' },
      estimatedCost: { type: 'number', description: 'Estimated cost/points' },
    },
    required: ['title', 'categoryId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Resolve all names to IDs atomically
    const categoryId = await ctx.resolveCategoryId(args.projectId!, args.categoryId);
    // When omitted, the project's default level (not id 1, which can be "Urgent")
    const importanceLevelId = await ctx.resolveImportanceLevelId(args.projectId!, args.importanceLevelId);
    const tagIds = args.tagIds
      ? await ctx.resolveTagIds(args.projectId!, args.tagIds)
      : undefined;

    const body: any = {
      title: args.title,
      categoryId,
      isStory: false,
      estimatedCost: args.estimatedCost || 0,
      importanceLevelId,
    };
    if (args.description) body.description = args.description;
    if (args.boardId) body.boardId = args.boardId;
    if (args.stageId) body.stageId = args.stageId;
    if (tagIds) body.tagIds = tagIds;

    return ctx.httpRequest(`/projects/${args.projectId}/workitems`, 'POST', body);
  },
};

// ============================================================================
// Registry Export
// ============================================================================

export const advancedTools: ToolDefinition[] = [
  // Slim operations removed - use verbosity parameter on base tools instead
  // Search
  searchWorkItems,
  // Batch operations - removed duplicates (Phase 2)
  // batch_create_work_items → use create_work_items
  // batch_update_work_items → use update_work_items
  batchDeleteWorkItems, // Kept: staging/confirmation logic (alias for delete_work_items)
  deleteWorkItems,      // Array-based deletion with confirmation
  // Analytics
  getSprintSummary,
  getWorkItemChildren,
  createWorkItemAtomic,
];
