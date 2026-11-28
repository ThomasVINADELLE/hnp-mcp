/**
 * Milestone management tools
 *
 * These tools are thin wrappers around internal operations defined in
 * ../internal/milestone-ops.ts. The internal operations contain the core
 * logic and can be reused by batch operations.
 */
import { ToolDefinition } from './types.js';
import { toInternalContext } from '../internal/context-adapter.js';
import {
  createSingleMilestone,
  updateSingleMilestone,
  deleteSingleMilestone,
  closeSingleMilestone,
  reopenSingleMilestone,
  batchInternalOperation,
  type InternalContext,
  type CreateMilestoneArgs as InternalCreateMilestoneArgs,
  type UpdateMilestoneArgs as InternalUpdateMilestoneArgs,
  type MilestoneIdArgs as InternalMilestoneIdArgs,
  type MilestoneResult,
} from '../internal/index.js';
import type { APIResponse, HacknPlanMilestone } from '../types/hacknplan.js';


// ============================================================================
// Type Definitions
// ============================================================================

interface ListMilestonesArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}

interface GetMilestoneArgs {
  projectId: number;
  milestoneId: number;
}

interface MilestoneIdArgs {
  projectId: number;
  milestoneId: number;
}

// ============================================================================
// Tool Definitions
// ============================================================================

export const listMilestones: ToolDefinition<ListMilestonesArgs> = {
  name: 'list_milestones',
  description: 'List milestones for a project. Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanMilestone>>(`/projects/${args.projectId}/milestones`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

export const getMilestone: ToolDefinition<GetMilestoneArgs> = {
  name: 'get_milestone',
  description: 'Get details of a specific milestone',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      milestoneId: { type: 'number', description: 'The milestone ID' },
    },
    required: ['milestoneId'],
  },
  handler: async (args, ctx) => {
    return ctx.httpRequest(`/projects/${args.projectId}/milestones/${args.milestoneId}`);
  },
};

// ============================================================================
// Array-Based Tools
// ============================================================================

/**
 * Single milestone definition for array-based creation.
 */
interface CreateMilestonesItem {
  name: string;
  description?: string;
  dueDate?: string;
}

/**
 * Arguments for array-based milestone creation.
 */
interface CreateMilestonesArgs {
  projectId?: number;
  items: CreateMilestonesItem[];
}

/**
 * Result of array-based milestone creation.
 */
interface CreateMilestonesResult {
  items: (MilestoneResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateMilestonesItem;
  }>;
  warnings: string[];
}

/**
 * Array-based milestone creation tool.
 *
 * Unified replacement for both create_milestone (single) and batch milestone operations.
 * Uses internal operations with parallel processing for optimal performance.
 */
export const createMilestones: ToolDefinition<CreateMilestonesArgs> = {
  name: 'create_milestones',
  description:
    'Create one or more milestones (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of milestones to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Milestone name' },
            description: { type: 'string', description: 'Description' },
            dueDate: { type: 'string', description: 'Due date (ISO format)' },
          },
          required: ['name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CreateMilestonesResult> => {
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
    const batchResult = await batchInternalOperation<InternalCreateMilestoneArgs, MilestoneResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        name: item.name,
        description: item.description,
        dueDate: item.dueDate,
      })),
      (internalArgs) => createSingleMilestone(internalArgs, internalCtx)
    );

    // Map errors to include item context
    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    // Log results if responseBuilder available
    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} milestone(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} milestone(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] ${err.error}`);
        });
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
 * Single milestone definition for array-based update.
 */
interface UpdateMilestonesItem {
  milestoneId: number;
  name?: string;
  description?: string;
  dueDate?: string;
}

/**
 * Arguments for array-based milestone update.
 */
interface UpdateMilestonesArgs {
  projectId?: number;
  items: UpdateMilestonesItem[];
}

/**
 * Result of array-based milestone update.
 */
interface UpdateMilestonesResult {
  items: (MilestoneResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: UpdateMilestonesItem;
  }>;
  warnings: string[];
}

/**
 * Array-based milestone update tool.
 */
export const updateMilestones: ToolDefinition<UpdateMilestonesArgs> = {
  name: 'update_milestones',
  description:
    'Update one or more milestones (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of milestone updates (1-100 items)',
        items: {
          type: 'object',
          properties: {
            milestoneId: { type: 'number', description: 'The milestone ID to update' },
            name: { type: 'string', description: 'New name' },
            description: { type: 'string', description: 'New description' },
            dueDate: { type: 'string', description: 'New due date' },
          },
          required: ['milestoneId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<UpdateMilestonesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalUpdateMilestoneArgs, MilestoneResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        milestoneId: item.milestoneId,
        name: item.name,
        description: item.description,
        dueDate: item.dueDate,
      })),
      (internalArgs) => updateSingleMilestone(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Updated ${batchResult.successful} of ${batchResult.total} milestone(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to update ${batchResult.failed} milestone(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] ${err.error}`);
        });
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
 * Single milestone definition for array-based deletion.
 */
interface DeleteMilestonesItem {
  milestoneId: number;
}

/**
 * Arguments for array-based milestone deletion.
 */
interface DeleteMilestonesArgs {
  projectId?: number;
  items: DeleteMilestonesItem[];
}

/**
 * Result of array-based milestone deletion.
 */
interface DeleteMilestonesResult {
  items: (null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: DeleteMilestonesItem;
  }>;
  warnings: string[];
}

/**
 * Array-based milestone deletion tool.
 */
export const deleteMilestones: ToolDefinition<DeleteMilestonesArgs> = {
  name: 'delete_milestones',
  description:
    'Delete one or more milestones (array-based, DESTRUCTIVE). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of milestones to delete (1-100 items)',
        items: {
          type: 'object',
          properties: {
            milestoneId: { type: 'number', description: 'The milestone ID to delete' },
          },
          required: ['milestoneId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<DeleteMilestonesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalMilestoneIdArgs, null>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        milestoneId: item.milestoneId,
      })),
      (internalArgs) => deleteSingleMilestone(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Deleted ${batchResult.successful} of ${batchResult.total} milestone(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to delete ${batchResult.failed} milestone(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] ${err.error}`);
        });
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
 * Single milestone definition for array-based closure.
 */
interface CloseMilestonesItem {
  milestoneId: number;
}

/**
 * Arguments for array-based milestone closure.
 */
interface CloseMilestonesArgs {
  projectId?: number;
  items: CloseMilestonesItem[];
}

/**
 * Result of array-based milestone closure.
 */
interface CloseMilestonesResult {
  items: (MilestoneResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CloseMilestonesItem;
  }>;
  warnings: string[];
}

/**
 * Array-based milestone closure tool.
 */
export const closeMilestones: ToolDefinition<CloseMilestonesArgs> = {
  name: 'close_milestones',
  description:
    'Close one or more milestones (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of milestones to close (1-100 items)',
        items: {
          type: 'object',
          properties: {
            milestoneId: { type: 'number', description: 'The milestone ID to close' },
          },
          required: ['milestoneId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CloseMilestonesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalMilestoneIdArgs, MilestoneResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        milestoneId: item.milestoneId,
      })),
      (internalArgs) => closeSingleMilestone(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Closed ${batchResult.successful} of ${batchResult.total} milestone(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to close ${batchResult.failed} milestone(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] ${err.error}`);
        });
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
 * Single milestone definition for array-based reopening.
 */
interface ReopenMilestonesItem {
  milestoneId: number;
}

/**
 * Arguments for array-based milestone reopening.
 */
interface ReopenMilestonesArgs {
  projectId?: number;
  items: ReopenMilestonesItem[];
}

/**
 * Result of array-based milestone reopening.
 */
interface ReopenMilestonesResult {
  items: (MilestoneResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: ReopenMilestonesItem;
  }>;
  warnings: string[];
}

/**
 * Array-based milestone reopening tool.
 */
export const reopenMilestones: ToolDefinition<ReopenMilestonesArgs> = {
  name: 'reopen_milestones',
  description:
    'Reopen one or more closed milestones (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of milestones to reopen (1-100 items)',
        items: {
          type: 'object',
          properties: {
            milestoneId: { type: 'number', description: 'The milestone ID to reopen' },
          },
          required: ['milestoneId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<ReopenMilestonesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalMilestoneIdArgs, MilestoneResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        milestoneId: item.milestoneId,
      })),
      (internalArgs) => reopenSingleMilestone(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Reopened ${batchResult.successful} of ${batchResult.total} milestone(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to reopen ${batchResult.failed} milestone(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] ${err.error}`);
        });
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

// ============================================================================
// Registry Export
// ============================================================================

export const milestoneTools: ToolDefinition[] = [
  listMilestones,
  getMilestone,
  createMilestones,
  updateMilestones,
  deleteMilestones,
  closeMilestones,
  reopenMilestones,
];
