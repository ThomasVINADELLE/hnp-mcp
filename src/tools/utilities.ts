/**
 * Utility tools: work logging, shortcuts, cache management, templates
 *
 * Work logging tools include thin wrappers around internal operations defined in
 * ../internal/logging-ops.ts. The internal operations contain the core logic
 * and can be reused by batch operations.
 */
import { ToolDefinition, ToolContext } from './types.js';
import type { APIResponse, HacknPlanBoard, HacknPlanUser, HacknPlanWorkItem } from '../types/hacknplan.js';

import { toInternalContext } from '../internal/context-adapter.js';
import { getOrCreateTimeTrackingCache } from '../cache/time-tracking-cache.js';
import { MAX_AUTO_LOG_HOURS, TimeTrackingResult } from '../types/time-tracking.js';
import { batchOperationWithMessages } from '../utils/batch.js';
import { fetchServerSidePaginatedData } from '../utils/pagination.js';
import {
  logSingleWorkSession,
  batchInternalOperation,
  type InternalContext,
  type LogWorkSessionArgs as InternalLogWorkSessionArgs,
  type WorkSessionResult,
} from '../internal/index.js';
import { parsePredecessors } from '../utils/dependencies.js';

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Format elapsed milliseconds to human-readable string
 */
function formatElapsedTime(ms: number): string {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m`;
  } else if (hours > 0) {
    return `${hours}h`;
  } else {
    return `${minutes}m`;
  }
}

// ============================================================================
// Type Definitions
// ============================================================================

interface LogWorkSessionArgs {
  projectId: number;
  workItemId: number;
  hours: number;
  description?: string;
  date?: string;
}

interface GetMyTasksArgs {
  projectId?: number;
  boardId?: number;
}

interface GetIncompleteTasksArgs {
  projectId: number;
  boardId?: number;
}

interface GetBacklogArgs {
  projectId?: number;
}

interface GetActiveSprintOverviewArgs {
  projectId: number;
}

interface ClearCacheArgs {
  pattern?: string;
}

interface BatchAssignTagsArgs {
  projectId?: number;
  workItemIds: number[];
  tagIds: (string | number)[];
}

interface BatchLogWorkArgs {
  projectId: number;
  workItems: Array<{
    workItemId: number;
    hours: number;
    description?: string;
  }>;
}

interface GetDependencyTreeArgs {
  projectId: number;
  workItemId: number;
}

interface GetBlockingItemsArgs {
  projectId: number;
  workItemId: number;
}

interface ListTemplatesArgs {
  // No args
}

interface CreateFromTemplateArgs {
  templateName: string;
  projectId?: number;
  boardId?: number;
  variables?: Record<string, string>;
}

// ============================================================================
// Tool Definitions - Work Logging
// ============================================================================

export const logWorkSession: ToolDefinition<LogWorkSessionArgs> = {
  name: 'log_work_session',
  description: 'Log time spent on a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      hours: { type: 'number', description: 'Hours worked' },
      description: { type: 'string', description: 'Work session description' },
      date: { type: 'string', description: 'Date in ISO format (default: today)' },
    },
    required: ['workItemId', 'hours'],
  },
  handler: async (args, ctx) => {
    // Get time tracking cache and calculate elapsed time if tracking is active
    const cache = getOrCreateTimeTrackingCache();
    const tracking = await cache.getTracking(args.projectId!, args.workItemId);

    let finalHours = args.hours; // hours from input
    const trackingResult: TimeTrackingResult = {
      autoLogged: false,
    };

    if (tracking && tracking.status === 'active') {
      // Calculate elapsed time since last activity
      const elapsedMs = Date.now() - tracking.lastActivityAtMs;
      const calculatedHours = elapsedMs / 3600000;

      trackingResult.elapsedMs = elapsedMs;
      trackingResult.elapsedFormatted = formatElapsedTime(elapsedMs);

      // Check if elapsed time exceeds limit
      if (calculatedHours > MAX_AUTO_LOG_HOURS) {
        trackingResult.limitExceeded = true;
        trackingResult.warning =
          `Elapsed time ${trackingResult.elapsedFormatted} exceeds ${MAX_AUTO_LOG_HOURS}h limit. ` +
          `Provide explicit hours parameter to log this session.`;

        // Don't auto-log if limit exceeded and no manual hours provided
        if (!finalHours || finalHours <= 0) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                error: 'Auto-log blocked: session too long',
                timeTracking: trackingResult,
              })
            }]
          };
        }
      }

      if (finalHours && finalHours > 0) {
        // Manual hours provided: use them (don't sum with calculated)
        trackingResult.autoLogged = false;
        trackingResult.hours = finalHours;
      } else if (calculatedHours <= MAX_AUTO_LOG_HOURS) {
        // No manual hours + within limit: use calculated
        finalHours = calculatedHours;
        trackingResult.autoLogged = true;
        trackingResult.hours = finalHours;
      }

      // Update tracking cache with the logged hours
      if (finalHours > 0) {
        await cache.updateTracking(args.projectId, args.workItemId, finalHours);
      }
    } else {
      // No active tracking: use manual hours only
      if (finalHours > 0) {
        trackingResult.hours = finalHours;
      }
    }

    // If still no hours, use the input value or fallback to 0
    if (!finalHours || finalHours <= 0) {
      finalHours = args.hours > 0 ? args.hours : 0;
    }

    const body: any = {
      value: finalHours,
      comment: args.description || `${finalHours.toFixed(2)}h logged`,
    };
    if (args.date) body.date = args.date;

    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/worklogs`,
      'POST',
      body
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

    // Add tracking info to response
    const responseData = typeof result === 'object' && result !== null
      ? { ...result, timeTracking: trackingResult }
      : { workLog: result, timeTracking: trackingResult };

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      ctx.responseBuilder.info(`Logged ${finalHours.toFixed(2)}h on work item #${args.workItemId}`);

      // Add tracking warnings if any
      if (trackingResult.warning) {
        ctx.responseBuilder.warning(trackingResult.warning);
      }

      if (trackingResult.autoLogged) {
        ctx.responseBuilder.info(`Auto-calculated from elapsed time: ${trackingResult.elapsedFormatted}`);
      }

      ctx.responseBuilder.setData(responseData);
      return ctx.responseBuilder.build();
    }

    // Fallback: backward compatibility
    return {
      content: [{
        type: 'text',
        text: JSON.stringify(responseData)
      }]
    };
  },
};

export const batchLogWork: ToolDefinition<BatchLogWorkArgs> = {
  name: 'batch_log_work',
  description: 'Log work sessions for multiple work items at once',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItems: {
        type: 'array',
        description: 'Array of work items with hours to log',
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'Work item ID' },
            hours: { type: 'number', description: 'Hours worked' },
            description: { type: 'string', description: 'Work description' },
          },
          required: ['workItemId', 'hours'],
        },
      },
    },
    required: ['workItems'],
  },
  handler: async (args, ctx) => {
    return batchOperationWithMessages(
      args.workItems,
      async (item) => {
        // Call single operation with separate ResponseBuilder
        const { ResponseBuilder } = await import('../utils/response-builder.js');
        const itemResponseBuilder = new ResponseBuilder();

        return await logWorkSession.handler(
          {
            projectId: args.projectId!,
            workItemId: item.workItemId,
            hours: item.hours,
            description: item.description,
          },
          { ...ctx, responseBuilder: itemResponseBuilder }
        );
      },
      'workItemId',
      {
        successMessage: (items, count) => {
          const totalHours = items.reduce((sum, item) => sum + item.hours, 0);
          return `Successfully logged ${totalHours.toFixed(2)}h across ${count} work item(s)`;
        },
        failureMessage: (_items, failed, total) => `${failed} of ${total} work sessions failed to log`,
        formatFailedItem: (item, error) => `#${item.workItemId}: ${error}`
      },
      ctx.responseBuilder
    );
  },
};

// ============================================================================
// Tool Definitions - Shortcuts & Queries
// ============================================================================

export const getMyTasks: ToolDefinition<GetMyTasksArgs> = {
  name: 'get_my_tasks',
  description: 'Get work items assigned to the current user. Returns { items, total }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'Filter by board/sprint ID' },
    },
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const user = await ctx.httpRequest<HacknPlanUser>('/users/me');
    const userId = user.user.id;

    // Fetch ALL assigned work items (paginated, auto-fetch mode only)
    const items = await fetchServerSidePaginatedData<any>(
      (offset, limit) => {
        let endpoint = `/projects/${args.projectId}/workitems?userId=${userId}&offset=${offset}&limit=${limit}`;
        if (args.boardId) endpoint += `&boardId=${args.boardId}`;
        return ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(endpoint);
      },
      undefined,  // No manual pagination - always fetch all
      undefined
    ) as any[];

    return { items, total: items.length };
  },
};

export const getIncompleteTasks: ToolDefinition<GetIncompleteTasksArgs> = {
  name: 'get_incomplete_tasks',
  description: 'Get all incomplete work items for a project or board. Returns { items, total }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'Filter by board/sprint ID' },
    },
},
  handler: async (args, ctx) => {
    // Fetch ALL work items (paginated, auto-fetch mode only)
    const allItems = await fetchServerSidePaginatedData<any>(
      (offset, limit) => {
        let endpoint = `/projects/${args.projectId}/workitems?offset=${offset}&limit=${limit}`;
        if (args.boardId) endpoint += `&boardId=${args.boardId}`;
        return ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(endpoint);
      },
      undefined,  // No manual pagination - always fetch all
      undefined
    ) as any[];

    const incomplete = allItems.filter((item: any) => !item.isCompleted);
    return { items: incomplete, total: incomplete.length };
  },
};

export const getBacklog: ToolDefinition<GetBacklogArgs> = {
  name: 'get_backlog',
  description: 'Get TRUE backlog items - work items with NO board/sprint assignment. Returns { items, total }. NOTE: Items in closed sprints are NOT backlog - they are archived work.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
    },
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Fetch ALL work items (paginated, auto-fetch mode only)
    const allItems = await fetchServerSidePaginatedData<any>(
      (offset, limit) => ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(
        `/projects/${args.projectId}/workitems?offset=${offset}&limit=${limit}`
      ),
      undefined,  // No manual pagination - always fetch all
      undefined
    ) as any[];

    // Filter to items with NO board assignment
    // boardId === null or undefined = true backlog
    const backlogItems = allItems.filter((item: any) => !item.board && !item.boardId);

    return {
      items: backlogItems,
      total: backlogItems.length,
      note: 'These are unassigned work items. Items in closed sprints are NOT included - they are archived.'
    };
  },
};

export const getActiveSprintOverview: ToolDefinition<GetActiveSprintOverviewArgs> = {
  name: 'get_active_sprint_overview',
  description: 'Get overview of currently active (open) sprints with task counts. Returns { boards: [...], totalActiveSprints }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
    },
},
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const boardsResponse = await ctx.httpRequest<APIResponse<HacknPlanBoard>>(`/projects/${args.projectId}/boards`);
    const boards = Array.isArray(boardsResponse) ? boardsResponse : (boardsResponse.items || []);
    const activeBoards = boards.filter((b: any) => !b.isClosed);

    const summaries = await Promise.all(
      activeBoards.map(async (board: any) => {
        const itemsResponse = await ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(
          `/projects/${args.projectId}/workitems?boardId=${board.boardId}`
        );
        const items = Array.isArray(itemsResponse) ? itemsResponse : (itemsResponse.items || []);
        const completed = items.filter((i: any) => i.stage?.status === 'closed').length;
        return {
          boardId: board.boardId,
          name: board.name,
          startDate: board.startDate,
          endDate: board.endDate,
          totalTasks: items.length,
          completedTasks: completed,
          progress: items.length > 0 ? Math.round((completed / items.length) * 100) : 0,
        };
      })
    );

    return {
      boards: summaries,
      totalActiveSprints: activeBoards.length,
    };
  },
};

// ============================================================================
// Tool Definitions - Batch Operations
// ============================================================================

export const batchAssignTags: ToolDefinition<BatchAssignTagsArgs> = {
  name: 'batch_assign_tags',
  description: 'Assign tags to multiple work items at once. v4.5+ supports tag name resolution.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemIds: { type: 'array', items: { type: 'number' }, description: 'Array of work item IDs' },
      tagIds: { type: 'array', description: 'Tag IDs or names to assign (e.g., [1, 8] or [\'vulkan\', \'performance\'])' },
    },
    required: ['workItemIds', 'tagIds'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const tagIds = await ctx.resolveTagIds(args.projectId!, args.tagIds);

    return batchOperationWithMessages(
      args.workItemIds.map(id => ({ workItemId: id })),
      async (item) => {
        for (const tagId of tagIds) {
          await ctx.httpRequest(
            `/projects/${args.projectId}/workitems/${item.workItemId}/tags`,
            'POST',
            tagId
          );
        }
        return { workItemId: item.workItemId };
      },
      'workItemId',
      {
        successMessage: (_items, count) => `Successfully assigned ${tagIds.length} tag(s) to ${count} work item(s)`,
        failureMessage: (_items, failed, total) => `${failed} of ${total} items failed tag assignment`,
        formatFailedItem: (item, error) => `#${item.workItemId}: ${error}`
      },
      ctx.responseBuilder
    );
  },
};

// ============================================================================
// Tool Definitions - Dependency Operations
// ============================================================================

export const getDependencyTree: ToolDefinition<GetDependencyTreeArgs> = {
  name: 'get_dependency_tree',
  description: 'Get the direct predecessors of a work item, resolved ones included. The API does not return successors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    const dependencies = await ctx.httpRequest<unknown>(
      `/projects/${args.projectId}/workitems/${args.workItemId}/dependencies`
    );
    return dependencies;
  },
};

export const getBlockingItems: ToolDefinition<GetBlockingItemsArgs> = {
  name: 'get_blocking_items',
  description: 'Get work items that are blocking this work item (predecessors that must complete first)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    const dependencies = await ctx.httpRequest<unknown>(
      `/projects/${args.projectId}/workitems/${args.workItemId}/dependencies`
    );
    return parsePredecessors(dependencies)
      .filter((link) => !link.isResolved)
      .map((link) => link.workItem ?? { workItemId: link.predecessorId });
  },
};

// ============================================================================
// Tool Definitions - Cache & Templates
// ============================================================================

export const clearCache: ToolDefinition<ClearCacheArgs> = {
  name: 'clear_cache',
  description: 'Clear cached data (metadata, work items, etc.). Use pattern to clear specific cache entries.',
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Cache key pattern to clear (e.g., "/projects/123" clears all project 123 cache)' },
    },
  },
  handler: async (args, ctx) => {
    ctx.cache.invalidate(args.pattern || '');
    return { success: true, pattern: args.pattern || 'all' };
  },
};

export const listTemplates: ToolDefinition<ListTemplatesArgs> = {
  name: 'list_templates',
  description: 'List available work item templates',
  inputSchema: {
    type: 'object',
    properties: {},
  },
  handler: async () => {
    // Templates are managed externally - return placeholder
    return { templates: [], message: 'Template system available via external configuration' };
  },
};

export const createFromTemplate: ToolDefinition<CreateFromTemplateArgs> = {
  name: 'create_from_template',
  description: 'Create work items from a template with variable substitution',
  inputSchema: {
    type: 'object',
    properties: {
      templateName: { type: 'string', description: 'Template name' },
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'Board to add items to' },
      variables: { type: 'object', description: 'Template variables for substitution' },
    },
    required: ['templateName'],
  },
  handler: async (args) => {
    // Template expansion handled externally
    return { message: 'Template creation requires external template configuration', template: args.templateName };
  },
};

// ============================================================================
// Array-Based Tools
// ============================================================================

/**
 * Single work session definition for array-based logging.
 */
interface LogWorkSessionsItem {
  workItemId: number;
  hours: number;
  description?: string;
  date?: string;
}

/**
 * Arguments for array-based work session logging.
 */
interface LogWorkSessionsArgs {
  projectId?: number;
  sessions: LogWorkSessionsItem[];
}

/**
 * Result of array-based work session logging.
 */
interface LogWorkSessionsResult {
  items: (WorkSessionResult | null)[];
  total: number;
  successful: number;
  failed: number;
  totalHours: number;
  errors: Array<{
    index: number;
    error: string;
    item?: LogWorkSessionsItem;
  }>;
  warnings: string[];
}

/**
 * Array-based work session logging tool.
 *
 * Unified replacement for both log_work_session (single) and batch_log_work.
 * Uses internal operations with parallel processing for optimal performance.
 *
 * Note: This simplified version does not include automatic time tracking integration.
 * Use the full log_work_session tool for time tracking support.
 */
export const logWorkSessions: ToolDefinition<LogWorkSessionsArgs> = {
  name: 'log_work_sessions',
  description:
    'Log work time for one or more work items (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, total hours, ' +
    'and per-item errors. Note: Does not include automatic time tracking - use log_work_session for that.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      sessions: {
        type: 'array',
        description: 'Array of work sessions to log (1-100 items)',
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            hours: { type: 'number', description: 'Hours worked (must be > 0)' },
            description: { type: 'string', description: 'Work session description' },
            date: { type: 'string', description: 'Date in ISO format (default: today)' },
          },
          required: ['workItemId', 'hours'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['sessions'],
  },
  handler: async (args, ctx): Promise<LogWorkSessionsResult> => {
    // projectId auto-resolved by registry

    // Validate sessions array bounds
    if (!args.sessions || args.sessions.length === 0) {
      throw new Error('sessions array is required and must contain at least 1 item');
    }
    if (args.sessions.length > 100) {
      throw new Error('sessions array cannot exceed 100 items');
    }

    // Convert ToolContext to InternalContext for internal operations
    const internalCtx = toInternalContext(ctx);

    // Map items to internal operation format and execute in parallel
    const batchResult = await batchInternalOperation<InternalLogWorkSessionArgs, WorkSessionResult>(
      args.sessions.map((session) => ({
        projectId: args.projectId!,
        workItemId: session.workItemId,
        hours: session.hours,
        description: session.description,
        date: session.date,
      })),
      (internalArgs) => logSingleWorkSession(internalArgs, internalCtx)
    );

    // Build unified response with per-item errors including original item data
    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.sessions[err.index],
    }));

    // Calculate total hours logged
    const totalHours = batchResult.items.reduce((sum, item) => sum + (item?.hours || 0), 0);

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Logged ${totalHours.toFixed(2)}h across ${batchResult.successful} of ${batchResult.total} work item(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(
          `Failed to log ${batchResult.failed} work session(s)`
        );
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] work item #${err.item?.workItemId}: ${err.error}`);
        });
      }
      if (batchResult.warnings.length > 0) {
        batchResult.warnings.forEach((warning) => ctx.responseBuilder!.warning(warning));
      }
    }

    return {
      items: batchResult.items,
      total: batchResult.total,
      successful: batchResult.successful,
      failed: batchResult.failed,
      totalHours,
      errors,
      warnings: batchResult.warnings,
    };
  },
};

/**
 * Work log as returned by the HacknPlan API.
 */
interface WorkLogEntry {
  workLogId: number;
  workItemId?: number;
  value: number;
  comment?: string;
  creationDate?: string;
  user?: { id: number; username?: string; name?: string };
}

interface ListWorkSessionsArgs {
  projectId?: number;
  workItemId: number;
}

interface UpdateWorkSessionsArgs {
  projectId?: number;
  items: Array<{ workItemId: number; workLogId: number; hours: number }>;
}

export const listWorkSessions: ToolDefinition<ListWorkSessionsArgs> = {
  name: 'list_work_sessions',
  description:
    'List the time already logged on a work item. Each entry has its workLogId, hours (value), ' +
    'comment, author and date. Returns { items, total, totalHours }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const response = await ctx.httpRequest<APIResponse<WorkLogEntry> | WorkLogEntry[]>(
      `/projects/${args.projectId}/workitems/${args.workItemId}/worklogs`
    );
    const items = Array.isArray(response) ? response : (response.items || []);
    return {
      items,
      total: items.length,
      totalHours: Math.round(items.reduce((sum, item) => sum + item.value, 0) * 100) / 100,
    };
  },
};

export const updateWorkSessions: ToolDefinition<UpdateWorkSessionsArgs> = {
  name: 'update_work_sessions',
  description:
    'Correct the hours of one or more work sessions already logged (array-based). The new value ' +
    'replaces the old one. Get the workLogId from list_work_sessions. The comment cannot be changed.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Work sessions to correct (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            workLogId: { type: 'number', description: 'The work session ID (from list_work_sessions)' },
            hours: { type: 'number', description: 'New number of hours (must be > 0)' },
          },
          required: ['workItemId', 'workLogId', 'hours'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const results = await batchInternalOperation(args.items, async (item) => {
      if (!Number.isFinite(item.hours) || item.hours <= 0) {
        throw new Error('hours must be greater than 0');
      }
      // API expects a plain number body, not a JSON object
      await ctx.httpRequest(
        `/projects/${args.projectId}/workitems/${item.workItemId}/worklogs/${item.workLogId}`,
        'PUT',
        item.hours
      );
      return { data: item, warnings: [] };
    });

    // Logged hours are part of the cached work items
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

    return {
      items: results.items,
      total: results.total,
      successful: results.successful,
      failed: results.failed,
      errors: results.errors,
      warnings: results.warnings,
    };
  },
};

// ============================================================================
// Registry Export
// ============================================================================

export const utilityTools: ToolDefinition[] = [
  // Work logging (array-based v7.2.0+)
  logWorkSessions,  // Replaces: logWorkSession, batchLogWork
  listWorkSessions,
  updateWorkSessions,

  // Shortcuts
  getMyTasks,
  getIncompleteTasks,
  getBacklog,
  getActiveSprintOverview,
  // Removed: batchAssignTags (replaced by updateWorkItems with tagIds)

  // Dependencies
  getDependencyTree,
  getBlockingItems,

  // Cache & templates
  clearCache,
  listTemplates,
  createFromTemplate,
];
