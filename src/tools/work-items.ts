/**
 * Work Item management tools
 *
 * These tools are thin wrappers around internal operations defined in
 * ../internal/work-item-ops.ts. The internal operations contain the core
 * logic and can be reused by batch operations.
 */
import { ToolDefinition, ToolContext } from './types.js';
import { getGlobalVerbosity, type OutputVerbosity } from '../core/verbosity.js';
import { toInternalContext } from '../internal/context-adapter.js';
import { buildQuickAccessIndex } from '../utils/quick-access-index.js';
import {
  createSingleWorkItem,
  updateSingleWorkItem,
  updateSingleWorkItemExtended,
  deleteSingleWorkItem,
  batchInternalOperation,
  type InternalContext,
  type CreateWorkItemArgs as InternalCreateWorkItemArgs,
  type UpdateWorkItemExtendedArgs as InternalUpdateWorkItemExtendedArgs,
} from '../internal/index.js';
import { addSingleDependency, removeSingleDependency } from '../internal/dependency-ops.js';
import type { HacknPlanWorkItem, APIResponse, PaginatedResponse } from '../types/hacknplan.js';

// ============================================================================
// Type Definitions
// ============================================================================

interface ListWorkItemsArgs {
  projectId: number;
  boardId?: number;
  stageId?: number;
  assignedUserId?: number;
  categoryId?: number;
  milestoneId?: number;
  tagId?: number;
  offset?: number;
  limit?: number;
  verbosity?: OutputVerbosity;
}

interface GetWorkItemArgs {
  projectId: number;
  workItemId: number;
}


interface CreateWorkItemArgs {
  projectId?: number;
  title: string;
  description?: string;
  categoryId: string | number;
  boardId?: number;
  stageId?: number;
  milestoneId?: number;
  importanceLevelId?: string | number;
  estimatedCost?: number;
  assignedUserIds?: number[];
  tagIds?: (string | number)[];
  parentStoryId?: number;
  designElementId?: number;
  isStory?: boolean;
}

/**
 * Single work item definition for array-based creation.
 */
interface CreateWorkItemsItem {
  title: string;
  categoryId: string | number;
  description?: string;
  estimatedCost?: number;
  importanceLevelId?: string | number;
  tagIds?: (string | number)[];
  boardId?: number;
  stageId?: number;
  milestoneId?: number;
  assignedUserIds?: number[];
  designElementId?: number;
  parentStoryId?: number;
  isStory?: boolean;
}

/**
 * Arguments for array-based work item creation.
 */
interface CreateWorkItemsArgs {
  projectId?: number;
  items: CreateWorkItemsItem[];
}

/**
 * Result of array-based work item creation.
 */
interface CreateWorkItemsResult {
  items: (HacknPlanWorkItem | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateWorkItemsItem;
  }>;
  warnings: string[];
}

/**
 * Single work item definition for array-based update.
 * Consolidates all update operations including setter operations.
 */
interface UpdateWorkItemsItem {
  workItemId: number;
  // Basic fields
  title?: string;
  description?: string;
  stageId?: number;
  boardId?: number;
  milestoneId?: number;
  estimatedCost?: number;
  isCompleted?: boolean;
  // Fields with name resolution
  categoryId?: string | number;
  importanceLevelId?: string | number;
  // Tags with auto-create support
  tagIds?: (string | number)[];
  // Setter operations (consolidated from separate tools)
  assignedUserIds?: number[];
  parentStoryId?: number | null;
  designElementId?: number | null;
  removeFromBoard?: boolean;
  removeParentStory?: boolean;
  removeDesignElement?: boolean;
}

/**
 * Arguments for array-based work item update.
 */
interface UpdateWorkItemsArgs {
  projectId?: number;
  items: UpdateWorkItemsItem[];
}

/**
 * Result of array-based work item update.
 */
interface UpdateWorkItemsResult {
  items: (HacknPlanWorkItem | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: UpdateWorkItemsItem;
  }>;
  warnings: string[];
}

interface UpdateWorkItemArgs {
  projectId: number;
  workItemId: number;
  title?: string;
  description?: string;
  stageId?: number;
  boardId?: number;
  milestoneId?: number;
  importanceLevelId?: number;
  estimatedCost?: number;
  isCompleted?: boolean;
  tagIds?: number[];
}

interface DeleteWorkItemArgs {
  projectId: number;
  workItemId: number;
}

interface AssignWorkItemArgs {
  projectId: number;
  workItemId: number;
  userIds: number[];
}

interface UnassignWorkItemArgs {
  projectId: number;
  workItemId: number;
  userIds: number[];
}

// ============================================================================
// Tool Definitions - Core CRUD Operations
// ============================================================================

export const listWorkItems: ToolDefinition<ListWorkItemsArgs> = {
  name: 'list_work_items',
  mode: 'core',
  description: 'List work items with optional filters and pagination. Returns { items, total, offset, limit, index? }. In slim mode, includes index array of [id, name] pairs for all work items (not just current page).',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'Filter by board/sprint ID' },
      stageId: { type: 'number', description: 'Filter by stage' },
      assignedUserId: { type: 'number', description: 'Filter by assigned user' },
      categoryId: { type: 'number', description: 'Filter by category' },
      milestoneId: { type: 'number', description: 'Filter by milestone' },
      tagId: { type: 'number', description: 'Filter by tag' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
      verbosity: {
        type: 'string',
        enum: ['full', 'slim'],
        description: 'Output verbosity: "full" (complete objects) or "slim" (minimal fields). Defaults to global setting.',
      },
    },
},
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const verbosity = args.verbosity || getGlobalVerbosity();
    const { fetchServerSidePaginatedData } = await import('../utils/pagination.js');

    const baseParams = new URLSearchParams();
    if (args.boardId) baseParams.append('boardId', String(args.boardId));
    if (args.stageId) baseParams.append('stageId', String(args.stageId));
    // The API filters assignees with "userId"; an "assignedUserId" query parameter is silently ignored
    if (args.assignedUserId) baseParams.append('userId', String(args.assignedUserId));
    if (args.categoryId) baseParams.append('categoryId', String(args.categoryId));
    if (args.milestoneId) baseParams.append('milestoneId', String(args.milestoneId));
    if (args.tagId) baseParams.append('tagId', String(args.tagId));

    const result = await fetchServerSidePaginatedData<HacknPlanWorkItem>(
      (offset, limit) => {
        const params = new URLSearchParams(baseParams);
        params.append('offset', String(offset));
        params.append('limit', String(limit));
        return ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(`/projects/${args.projectId}/workitems?${params.toString()}`);
      },
      args.offset,
      args.limit
    );

    // Apply verbosity transformation to items
    if (verbosity === 'slim') {
      if (Array.isArray(result)) {
        return result.map((item: HacknPlanWorkItem) => ctx.slimWorkItem(item));
      } else if (result.items) {
        result.items = result.items.map((item: HacknPlanWorkItem) => ctx.slimWorkItem(item));
      }

        // Add quick-access index for paginated responses
        const allItems = await fetchServerSidePaginatedData<HacknPlanWorkItem>(
          (offset, limit) => {
            const params = new URLSearchParams(baseParams);
            params.append('offset', String(offset));
            params.append('limit', String(limit));
            return ctx.httpRequest<APIResponse<HacknPlanWorkItem>>(`/projects/${args.projectId}/workitems?${params.toString()}`);
          }
        );
        const itemsArray = Array.isArray(allItems) ? allItems : allItems.items;
        const index = buildQuickAccessIndex(itemsArray);
        // Dynamically add index to paginated response for slim mode
        (result as PaginatedResponse<HacknPlanWorkItem> & { index?: Array<[number, string]> }).index = index;
    }
    return result;
  },
};

export const getWorkItem: ToolDefinition<GetWorkItemArgs> = {
  name: 'get_work_item',
  mode: 'core',
  description: 'Get detailed information about a specific work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // projectId is auto-resolved by dispatcher (registry.ts:resolveToolArgs)
    return ctx.httpRequest(`/projects/${args.projectId}/workitems/${args.workItemId}`);
  },
};

export const createWorkItem: ToolDefinition<CreateWorkItemArgs> = {
  name: 'create_work_item',
  description: 'Create a new work item with full metadata. v4.2+ supports name resolution: categoryId accepts \'programming\'/\'design\'/etc, importanceLevelId accepts \'urgent\'/\'high\'/\'normal\'/\'low\', tagIds accepts [\'vulkan\', \'performance\'] or [1, 8]. v4.5+ supports smart defaults: projectId optional if HACKNPLAN_DEFAULT_PROJECT set.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT env var set)' },
      title: { type: 'string', description: 'Title of the work item' },
      description: { type: 'string', description: 'Description/details' },
      categoryId: { description: 'Category ID (number) or name (string): \'programming\', \'design\', \'writing\', \'ideas\', \'bug\'' },
      boardId: { type: 'number', description: 'Board/sprint to add to' },
      stageId: { type: 'number', description: 'Stage ID' },
      milestoneId: { type: 'number', description: 'Milestone ID' },
      importanceLevelId: { description: 'Importance level ID (number) or name (string): \'urgent\', \'high\', \'normal\', \'low\'' },
      estimatedCost: { type: 'number', description: 'Estimated cost/points' },
      assignedUserIds: { type: 'array', items: { type: 'number' }, description: 'User IDs to assign' },
      tagIds: { type: 'array', description: 'Tag IDs (numbers) or names (strings): [1, 8] or [\'vulkan\', \'performance\']' },
      parentStoryId: { type: 'number', description: 'Parent user story ID' },
      designElementId: { type: 'number', description: 'Linked design element ID' },
    },
    required: ['title', 'categoryId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    // Delegate to internal operation
    const internalCtx = toInternalContext(ctx);
    const result = await createSingleWorkItem(
      {
        projectId: args.projectId!,
        title: args.title,
        description: args.description,
        categoryId: args.categoryId,
        boardId: args.boardId,
        stageId: args.stageId,
        milestoneId: args.milestoneId,
        importanceLevelId: args.importanceLevelId,
        estimatedCost: args.estimatedCost,
        assignedUserIds: args.assignedUserIds,
        tagIds: args.tagIds,
        parentStoryId: args.parentStoryId,
        designElementId: args.designElementId,
        isStory: args.isStory,
      },
      internalCtx
    );

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      ctx.responseBuilder.info(`Created work item "${args.title}"`);

      // Add warnings if any tags were skipped
      if (result.warnings.length > 0) {
        result.warnings.forEach(warning => ctx.responseBuilder!.warning(warning));
      }

      ctx.responseBuilder.setData(result.data);
      return ctx.responseBuilder.build();
    }

    // Fallback: add warnings to response if any tags were skipped (backward compatibility)
    if (result.warnings.length > 0) {
      return {
        ...result.data,
        warnings: result.warnings,
        warningMessage: `Note: ${result.warnings.join('; ')}`
      };
    }

    return result.data;
  },
};

/**
 * Array-based work item creation tool.
 *
 * Unified replacement for both create_work_item (single) and batch_create_work_items.
 * Uses internal operations with parallel processing for optimal performance.
 */
export const createWorkItems: ToolDefinition<CreateWorkItemsArgs> = {
  name: 'create_work_items',
  mode: 'core',
  description:
    'Create one or more work items (array-based). Supports name resolution for categoryId, ' +
    'importanceLevelId, and tagIds. Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, per-item errors, and warnings.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of work items to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Title of the work item' },
            categoryId: {
              description:
                "Category ID (number) or name (string): 'programming', 'design', 'writing', 'ideas', 'bug'",
            },
            description: { type: 'string', description: 'Description/details' },
            estimatedCost: { type: 'number', description: 'Estimated cost/points' },
            importanceLevelId: {
              description:
                "Importance level ID (number) or name (string): 'urgent', 'high', 'normal', 'low'",
            },
            tagIds: {
              type: 'array',
              description: "Tag IDs (numbers) or names (strings): [1, 8] or ['vulkan', 'performance']",
            },
            boardId: { type: 'number', description: 'Board/sprint to add to' },
            stageId: { type: 'number', description: 'Stage ID' },
            milestoneId: { type: 'number', description: 'Milestone ID' },
            assignedUserIds: {
              type: 'array',
              items: { type: 'number' },
              description: 'User IDs to assign',
            },
            designElementId: { type: 'number', description: 'Linked design element ID' },
            parentStoryId: { type: 'number', description: 'Parent user story ID' },
            isStory: { type: 'boolean', description: 'Create a user story instead of a task (use the "User story" category, id -1)' },
          },
          required: ['title', 'categoryId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CreateWorkItemsResult> => {
    // projectId auto-resolved by registry

    // Validate items array bounds
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    // Convert ToolContext to InternalContext for internal operations
    const internalCtx = toInternalContext(ctx);

    // Map items to internal operation format and execute in parallel
    const batchResult = await batchInternalOperation<InternalCreateWorkItemArgs, HacknPlanWorkItem>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        title: item.title,
        categoryId: item.categoryId,
        description: item.description,
        estimatedCost: item.estimatedCost,
        importanceLevelId: item.importanceLevelId,
        tagIds: item.tagIds,
        boardId: item.boardId,
        stageId: item.stageId,
        milestoneId: item.milestoneId,
        assignedUserIds: item.assignedUserIds,
        designElementId: item.designElementId,
        parentStoryId: item.parentStoryId,
        isStory: item.isStory,
      })),
      (internalArgs) => createSingleWorkItem(internalArgs, internalCtx)
    );

    // Build unified response with per-item errors including original item data
    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} work item(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(
          `Failed to create ${batchResult.failed} work item(s)`
        );
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] "${err.item?.title}": ${err.error}`);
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
      errors,
      warnings: batchResult.warnings,
    };
  },
};

/**
 * Array-based work item update tool with auto-create tags.
 *
 * Unified replacement for multiple setter tools. Supports:
 * - Auto-create tags when string names are provided
 * - Name resolution for categoryId and importanceLevelId
 * - Consolidated setter operations (assignedUserIds, parentStoryId, designElementId)
 */
export const updateWorkItems: ToolDefinition<UpdateWorkItemsArgs> = {
  name: 'update_work_items',
  mode: 'core',
  description:
    'Update one or more work items (array-based). Supports auto-create for tags: when string names ' +
    'are provided and the tag does not exist, it will be created automatically. Consolidates all ' +
    'setter operations (assignedUserIds, tagIds, parentStoryId, designElementId) into a single call. ' +
    'Returns unified response with items array, counts, per-item errors, and warnings for auto-created tags.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of work items to update (1-100 items)',
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID to update' },
            title: { type: 'string', description: 'New title' },
            description: { type: 'string', description: 'New description' },
            stageId: { type: 'number', description: 'Move to this stage' },
            boardId: { type: 'number', description: 'Move to this board' },
            milestoneId: { type: 'number', description: 'Assign to milestone' },
            estimatedCost: { type: 'number', description: 'Set estimate' },
            isCompleted: { type: 'boolean', description: 'Mark as completed' },
            categoryId: {
              description:
                "Category ID (number) or name (string): 'programming', 'design', 'writing', 'ideas', 'bug'",
            },
            importanceLevelId: {
              description:
                "Importance level ID (number) or name (string): 'urgent', 'high', 'normal', 'low'",
            },
            tagIds: {
              type: 'array',
              description:
                "Tag IDs (numbers) or names (strings), replacing the existing tags. Auto-creates missing tags. E.g., [1, 'vulkan', 'new-tag']. An empty array removes every tag.",
            },
            assignedUserIds: {
              type: 'array',
              items: { type: 'number' },
              description: 'User IDs to assign (replaces existing assignments)',
            },
            parentStoryId: {
              type: 'number',
              description: 'Parent user story ID (null to remove)',
            },
            designElementId: {
              type: 'number',
              description: 'Linked design element ID (null to remove, same as removeDesignElement)',
            },
            removeFromBoard: {
              type: 'boolean',
              description: 'true sends the work item to the project backlog (no board). Done with a full PUT that re-sends every other field.',
            },
            removeParentStory: {
              type: 'boolean',
              description: 'true unlinks the work item from its parent user story. Done with a full PUT that re-sends every other field.',
            },
            removeDesignElement: {
              type: 'boolean',
              description: 'true unlinks the work item from its design element. Done with a full PUT that re-sends every other field.',
            },
          },
          required: ['workItemId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<UpdateWorkItemsResult> => {
    // projectId auto-resolved by registry

    // Validate items array bounds
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    // Convert ToolContext to InternalContext for internal operations
    const internalCtx = toInternalContext(ctx);

    // Map items to internal operation format and execute in parallel
    const batchResult = await batchInternalOperation<InternalUpdateWorkItemExtendedArgs, HacknPlanWorkItem>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        workItemId: item.workItemId,
        title: item.title,
        description: item.description,
        stageId: item.stageId,
        boardId: item.boardId,
        milestoneId: item.milestoneId,
        estimatedCost: item.estimatedCost,
        isCompleted: item.isCompleted,
        categoryId: item.categoryId,
        importanceLevelId: item.importanceLevelId,
        tagIds: item.tagIds,
        assignedUserIds: item.assignedUserIds,
        parentStoryId: item.parentStoryId,
        designElementId: item.designElementId,
        removeFromBoard: item.removeFromBoard,
        removeParentStory: item.removeParentStory,
        removeDesignElement: item.removeDesignElement,
      })),
      (internalArgs) => updateSingleWorkItemExtended(internalArgs, internalCtx)
    );

    // Build unified response with per-item errors including original item data
    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Updated ${batchResult.successful} of ${batchResult.total} work item(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(
          `Failed to update ${batchResult.failed} work item(s)`
        );
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] #${err.item?.workItemId}: ${err.error}`);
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
      errors,
      warnings: batchResult.warnings,
    };
  },
};

export const updateWorkItem: ToolDefinition<UpdateWorkItemArgs> = {
  name: 'update_work_item',
  description: 'Update an existing work item. Note: Cannot modify tags via PATCH - use set_work_item_tags instead.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      title: { type: 'string', description: 'New title' },
      description: { type: 'string', description: 'New description' },
      stageId: { type: 'number', description: 'Move to this stage' },
      boardId: { type: 'number', description: 'Move to this board' },
      milestoneId: { type: 'number', description: 'Assign to milestone' },
      importanceLevelId: { type: 'number', description: 'Set priority' },
      estimatedCost: { type: 'number', description: 'Set estimate' },
      isCompleted: { type: 'boolean', description: 'Mark as completed' },
      tagIds: { type: 'array', items: { type: 'number' }, description: 'Set tags (replaces existing)' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // Delegate to internal operation
    const internalCtx = toInternalContext(ctx);
    const result = await updateSingleWorkItem(
      {
        projectId: args.projectId!,
        workItemId: args.workItemId,
        title: args.title,
        description: args.description,
        stageId: args.stageId,
        boardId: args.boardId,
        milestoneId: args.milestoneId,
        importanceLevelId: args.importanceLevelId,
        estimatedCost: args.estimatedCost,
        isCompleted: args.isCompleted,
        tagIds: args.tagIds,
      },
      internalCtx
    );

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      ctx.responseBuilder.info(`Updated work item #${args.workItemId}`);
      ctx.responseBuilder.setData(result.data);
      return ctx.responseBuilder.build();
    }

    return result.data;
  },
};

export const deleteWorkItem: ToolDefinition<DeleteWorkItemArgs> = {
  name: 'delete_work_item',
  description: 'Delete a work item with optional recovery cache storage. ' +
    'If HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true, requires 2-step confirmation via batch_delete_work_items. ' +
    'Otherwise, stores item in recovery cache before deletion for recovery capability.',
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
    // Delegate to internal operation
    const internalCtx = toInternalContext(ctx);
    const result = await deleteSingleWorkItem(
      {
        projectId: args.projectId!,
        workItemId: args.workItemId,
      },
      internalCtx
    );

    // Return the deletion result
    return result.data;
  },
};

export const assignWorkItem: ToolDefinition<AssignWorkItemArgs> = {
  name: 'assign_work_item',
  description: 'Assign one or more users to a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      userIds: { type: 'array', items: { type: 'number' }, description: 'Array of user IDs to assign' },
    },
    required: ['workItemId', 'userIds'],
  },
  handler: async (args, ctx) => {
    // Assign all users in parallel using Promise.all for 10x performance improvement
    await Promise.all(
      args.userIds.map(userId =>
        ctx.httpRequest(
          `/projects/${args.projectId}/workitems/${args.workItemId}/users`,
          'POST',
          userId  // Body is plain integer per Swagger spec
        )
      )
    );
    const result = await ctx.httpRequest(`/projects/${args.projectId}/workitems/${args.workItemId}`);
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const unassignWorkItem: ToolDefinition<UnassignWorkItemArgs> = {
  name: 'unassign_work_item',
  description: 'Unassign one or more users from a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      userIds: { type: 'array', items: { type: 'number' }, description: 'Array of user IDs to unassign' },
    },
    required: ['workItemId', 'userIds'],
  },
  handler: async (args, ctx) => {
    // Unassign all users in parallel using Promise.all for 10x performance improvement
    await Promise.all(
      args.userIds.map(userId =>
        ctx.httpRequest(
          `/projects/${args.projectId}/workitems/${args.workItemId}/users/${userId}`,
          'DELETE'
        )
      )
    );
    const result = await ctx.httpRequest(`/projects/${args.projectId}/workitems/${args.workItemId}`);
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

// ============================================================================
// Extended Operations - Type Definitions
// ============================================================================

interface SetWorkItemTagsArgs {
  projectId: number;
  workItemId: number;
  tagIds: number[];
}

interface AddWorkItemTagArgs {
  projectId: number;
  workItemId: number;
  tagId: number;
}

interface RemoveWorkItemTagArgs {
  projectId: number;
  workItemId: number;
  tagId: number;
}

interface AssignWorkItemToMeArgs {
  projectId: number;
  workItemId: number;
}

interface SetWorkItemParentArgs {
  projectId: number;
  workItemId: number;
  parentStoryId?: number | null;
}

interface SetWorkItemDesignElementArgs {
  projectId: number;
  workItemId: number;
  designElementId?: number | null;
}

interface AddWorkItemDependencyArgs {
  projectId: number;
  successorId: number;
  predecessorId: number;
}

interface RemoveWorkItemDependencyArgs {
  projectId: number;
  successorId: number;
  predecessorId: number;
}

interface ListWorkItemDependenciesArgs {
  projectId: number;
  workItemId: number;
}

// ============================================================================
// Extended Operations - Tool Definitions
// ============================================================================

export const setWorkItemTags: ToolDefinition<SetWorkItemTagsArgs> = {
  name: 'set_work_item_tags',
  description: 'Replace all tags on a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      tagIds: { type: 'array', items: { type: 'number' }, description: 'Array of tag IDs' },
    },
    required: ['workItemId', 'tagIds'],
  },
  handler: async (args, ctx) => {
    // Fetch current work item to get existing tags
    const workItem = await ctx.httpRequest<{ tags?: Array<{ tagId: number }> }>(
      `/projects/${args.projectId}/workitems/${args.workItemId}`
    );

    // Remove all existing tags in parallel using Promise.all for 10x performance improvement
    if (workItem.tags && workItem.tags.length > 0) {
      await Promise.all(
        workItem.tags.map(tag =>
          ctx.httpRequest(
            `/projects/${args.projectId}/workitems/${args.workItemId}/tags/${tag.tagId}`,
            'DELETE'
          )
        )
      );
    }

    // Add all new tags in parallel using Promise.all
    if (args.tagIds.length > 0) {
      await Promise.all(
        args.tagIds.map(tagId =>
          ctx.httpRequest(
            `/projects/${args.projectId}/workitems/${args.workItemId}/tags`,
            'POST',
            tagId  // Body is plain integer per Swagger spec
          )
        )
      );
    }

    const result = await ctx.httpRequest(`/projects/${args.projectId}/workitems/${args.workItemId}`);
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const addWorkItemTag: ToolDefinition<AddWorkItemTagArgs> = {
  name: 'add_work_item_tag',
  description: 'Add a single tag to a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      tagId: { type: 'number', description: 'The tag ID to add' },
    },
    required: ['workItemId', 'tagId'],
  },
  handler: async (args, ctx) => {
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/tags`,
      'POST',
      args.tagId  // Body is plain integer per Swagger spec
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const removeWorkItemTag: ToolDefinition<RemoveWorkItemTagArgs> = {
  name: 'remove_work_item_tag',
  description: 'Remove a single tag from a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      tagId: { type: 'number', description: 'The tag ID to remove' },
    },
    required: ['workItemId', 'tagId'],
  },
  handler: async (args, ctx) => {
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/tags/${args.tagId}`,
      'DELETE'
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const assignWorkItemToMe: ToolDefinition<AssignWorkItemToMeArgs> = {
  name: 'assign_work_item_to_me',
  description: 'Assign a work item to the current user',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    const user = await ctx.httpRequest<{ userId?: number; id?: number }>('/users/me');
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/users`,
      'POST',
      user.userId || user.id  // Body is plain integer per Swagger spec
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const setWorkItemParent: ToolDefinition<SetWorkItemParentArgs> = {
  name: 'set_work_item_parent',
  description: 'Set the parent user story for a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      parentStoryId: { type: 'number', description: 'Parent story ID (null to remove)' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}`,
      'PATCH',
      { parentId: args.parentStoryId || null }
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const setWorkItemDesignElement: ToolDefinition<SetWorkItemDesignElementArgs> = {
  name: 'set_work_item_design_element',
  description: 'Link a work item to a design element',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      designElementId: { type: 'number', description: 'Design element ID (null to remove)' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}`,
      'PATCH',
      { designElementId: args.designElementId || null }
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const addWorkItemDependency: ToolDefinition<AddWorkItemDependencyArgs> = {
  name: 'add_work_item_dependency',
  description: 'Add a dependency between work items (successor depends on predecessor)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      successorId: { type: 'number', description: 'The work item that depends on another' },
      predecessorId: { type: 'number', description: 'The work item that must complete first' },
    },
    required: ['successorId', 'predecessorId'],
  },
  handler: async (args, ctx) => {
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.successorId}/dependencies`,
      'POST',
      args.predecessorId  // Body is plain integer per Swagger spec
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

export const removeWorkItemDependency: ToolDefinition<RemoveWorkItemDependencyArgs> = {
  name: 'remove_work_item_dependency',
  description: 'Remove a dependency between work items',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      successorId: { type: 'number', description: 'The dependent work item' },
      predecessorId: { type: 'number', description: 'The predecessor work item' },
    },
    required: ['successorId', 'predecessorId'],
  },
  handler: async (args, ctx) => {
    const result = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.successorId}/dependencies/${args.predecessorId}`,
      'DELETE'
    );
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
    return result;
  },
};

// ============================================================================
// Array-Based Dependency Operations
// ============================================================================

interface AddDependenciesArgs {
  projectId?: number;
  items: Array<{
    successorId: number;
    predecessorId: number;
  }>;
}

interface RemoveDependenciesArgs {
  projectId?: number;
  items: Array<{
    successorId: number;
    predecessorId: number;
  }>;
}

/**
 * Add multiple dependencies in a single call (array-based).
 * Each item creates a dependency where successorId depends on predecessorId.
 */
export const addWorkItemDependencies: ToolDefinition<AddDependenciesArgs> = {
  name: 'add_work_item_dependencies',
  description: 'Add one or more dependencies between work items (array-based). Each item creates a dependency where the successor depends on the predecessor.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Array of dependencies to add (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            successorId: { type: 'number', description: 'The work item that depends on another' },
            predecessorId: { type: 'number', description: 'The work item that must complete first' },
          },
          required: ['successorId', 'predecessorId'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const internalCtx = toInternalContext(ctx);
    const projectId = args.projectId ?? ctx.defaultProjectId;
    if (!projectId) {
      throw new Error('projectId is required (provide explicitly or set HACKNPLAN_DEFAULT_PROJECT)');
    }

    const results = await batchInternalOperation(
      args.items,
      (item) => addSingleDependency(internalCtx, { projectId, ...item })
    );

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

/**
 * Remove multiple dependencies in a single call (array-based).
 * Each item removes a dependency between successorId and predecessorId.
 */
export const removeWorkItemDependencies: ToolDefinition<RemoveDependenciesArgs> = {
  name: 'remove_work_item_dependencies',
  description: 'Remove one or more dependencies between work items (array-based). Each item removes a dependency relationship.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Array of dependencies to remove (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            successorId: { type: 'number', description: 'The dependent work item' },
            predecessorId: { type: 'number', description: 'The predecessor work item' },
          },
          required: ['successorId', 'predecessorId'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const internalCtx = toInternalContext(ctx);
    const projectId = args.projectId ?? ctx.defaultProjectId;
    if (!projectId) {
      throw new Error('projectId is required (provide explicitly or set HACKNPLAN_DEFAULT_PROJECT)');
    }

    const results = await batchInternalOperation(
      args.items,
      (item) => removeSingleDependency(internalCtx, { projectId, ...item })
    );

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

export const listWorkItemDependencies: ToolDefinition<ListWorkItemDependenciesArgs> = {
  name: 'list_work_item_dependencies',
  description: 'List all dependencies for a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    return ctx.httpRequest(`/projects/${args.projectId}/workitems/${args.workItemId}/dependencies`);
  },
};

// ============================================================================
// Registry Export - All Tools
// ============================================================================

export const workItemTools: ToolDefinition[] = [
  // Core CRUD (read operations)
  listWorkItems,
  getWorkItem,

  // Array-based mutation operations (v7.2.0+)
  createWorkItems, // Replaces: createWorkItem, batchCreateWorkItems
  updateWorkItems, // Replaces: updateWorkItem, batchUpdateWorkItems, setWorkItemTags, addWorkItemTag, removeWorkItemTag, setWorkItemParent, setWorkItemDesignElement
  // Note: deleteWorkItems exported from advanced.ts (uses confirmation flow)

  // Array-based dependency operations (Phase 1)
  addWorkItemDependencies,    // Replaces: addWorkItemDependency
  removeWorkItemDependencies, // Replaces: removeWorkItemDependency
  // Removed: listWorkItemDependencies → use get_dependency_tree (identical) [Phase 5]

  // Convenience wrappers with special logic - kept
  assignWorkItemToMe, // Special: auto-assigns to current user (no projectId needed)
];
