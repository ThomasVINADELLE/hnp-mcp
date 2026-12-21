/**
 * Project configuration tools (stages, categories, tags, importance levels, users)
 *
 * Stages use internal operations defined in ../internal/stage-ops.ts for consistency.
 */
import { ToolDefinition } from './types.js';
import { toInternalContext } from '../internal/context-adapter.js';
import { getGlobalVerbosity, setGlobalVerbosity, type OutputVerbosity } from '../core/verbosity.js';
import {
  createSingleStage,
  updateSingleStage,
  deleteSingleStage,
  createSingleCategory,
  createSingleTag,
  deleteSingleTag,
  batchInternalOperation,
  type CreateStageArgs as InternalCreateStageArgs,
  type UpdateStageArgs as InternalUpdateStageArgs,
  type StageIdArgs as InternalStageIdArgs,
  type StageResult,
  type CreateCategoryArgs as InternalCreateCategoryArgs,
  type CategoryResult,
  type CreateTagArgs as InternalCreateTagArgs,
  type TagIdArgs as InternalTagIdArgs,
  type TagResult,
} from '../internal/index.js';
import type { APIResponse, HacknPlanCategory, HacknPlanImportanceLevel, HacknPlanStage, HacknPlanTag, HacknPlanUser } from '../types/hacknplan.js';


// ============================================================================
// Type Definitions
// ============================================================================

interface ListStagesArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}


interface ListCategoriesArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}

interface CreateCategoryArgs {
  projectId: number;
  name: string;
  icon?: string;
  color?: string;
}

interface ListTagsArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}

interface CreateTagArgs {
  projectId: number;
  name: string;
  color?: string;
}

interface ListImportanceLevelsArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}

interface ListUsersArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}

// ============================================================================
// Tool Definitions - Stages
// ============================================================================

export const listStages: ToolDefinition<ListStagesArgs> = {
  name: 'list_stages',
  mode: 'core',
  description: 'List available stages (workflow states) for a project. Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanStage>>(`/projects/${args.projectId}/stages`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

// ============================================================================
// Array-Based Tools - Stages
// ============================================================================

interface CreateStagesItem {
  name: string;
  color?: string;
  order?: number;
}

interface CreateStagesArgs {
  projectId?: number;
  items: CreateStagesItem[];
}

interface CreateStagesResult {
  items: (StageResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateStagesItem;
  }>;
  warnings: string[];
}

export const createStages: ToolDefinition<CreateStagesArgs> = {
  name: 'create_stages',
  description:
    'Create one or more workflow stages (array-based). Single-item and batch calls ' +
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
        description: 'Array of stages to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Stage name' },
            color: { type: 'string', description: 'Color hex code' },
            order: { type: 'number', description: 'Display order' },
          },
          required: ['name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CreateStagesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalCreateStageArgs, StageResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        name: item.name,
        color: item.color,
        order: item.order,
      })),
      (internalArgs) => createSingleStage(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} stage(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} stage(s)`);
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

interface UpdateStagesItem {
  stageId: number;
  name?: string;
  color?: string;
}

interface UpdateStagesArgs {
  projectId?: number;
  items: UpdateStagesItem[];
}

interface UpdateStagesResult {
  items: (StageResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: UpdateStagesItem;
  }>;
  warnings: string[];
}

export const updateStages: ToolDefinition<UpdateStagesArgs> = {
  name: 'update_stages',
  description:
    'Update one or more workflow stages (array-based). Single-item and batch calls ' +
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
        description: 'Array of stage updates (1-100 items)',
        items: {
          type: 'object',
          properties: {
            stageId: { type: 'number', description: 'The stage ID to update' },
            name: { type: 'string', description: 'New name' },
            color: { type: 'string', description: 'New color' },
          },
          required: ['stageId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<UpdateStagesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalUpdateStageArgs, StageResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        stageId: item.stageId,
        name: item.name,
        color: item.color,
      })),
      (internalArgs) => updateSingleStage(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Updated ${batchResult.successful} of ${batchResult.total} stage(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to update ${batchResult.failed} stage(s)`);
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

interface DeleteStagesItem {
  stageId: number;
}

interface DeleteStagesArgs {
  projectId?: number;
  items: DeleteStagesItem[];
}

interface DeleteStagesResult {
  items: (null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: DeleteStagesItem;
  }>;
  warnings: string[];
}

export const deleteStages: ToolDefinition<DeleteStagesArgs> = {
  name: 'delete_stages',
  description:
    'Delete one or more workflow stages (array-based). Single-item and batch calls ' +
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
        description: 'Array of stages to delete (1-100 items)',
        items: {
          type: 'object',
          properties: {
            stageId: { type: 'number', description: 'The stage ID to delete' },
          },
          required: ['stageId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<DeleteStagesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalStageIdArgs, null>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        stageId: item.stageId,
      })),
      (internalArgs) => deleteSingleStage(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Deleted ${batchResult.successful} of ${batchResult.total} stage(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to delete ${batchResult.failed} stage(s)`);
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
// Tool Definitions - Categories
// ============================================================================

export const listCategories: ToolDefinition<ListCategoriesArgs> = {
  name: 'list_categories',
  mode: 'core',
  description: 'List available work item categories (Task, Bug, Feature, etc.). Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanCategory>>(`/projects/${args.projectId}/categories`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

// ============================================================================
// Array-Based Tools - Categories
// ============================================================================

interface CreateCategoriesItem {
  name: string;
  icon?: string;
  color?: string;
}

interface CreateCategoriesArgs {
  projectId?: number;
  items: CreateCategoriesItem[];
}

interface CreateCategoriesResult {
  items: (CategoryResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateCategoriesItem;
  }>;
  warnings: string[];
}

export const createCategories: ToolDefinition<CreateCategoriesArgs> = {
  name: 'create_categories',
  description:
    'Create one or more work item categories (array-based). Single-item and batch calls ' +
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
        description: 'Array of categories to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Category name' },
            icon: { type: 'string', description: 'Icon name' },
            color: { type: 'string', description: 'Color hex code' },
          },
          required: ['name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CreateCategoriesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalCreateCategoryArgs, CategoryResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        name: item.name,
        icon: item.icon,
        color: item.color,
      })),
      (internalArgs) => createSingleCategory(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} categor${batchResult.total === 1 ? 'y' : 'ies'}`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} categor${batchResult.failed === 1 ? 'y' : 'ies'}`);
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
// Tool Definitions - Tags
// ============================================================================

export const listTags: ToolDefinition<ListTagsArgs> = {
  name: 'list_tags',
  mode: 'core',
  description: 'List project tags. Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const response = await ctx.httpRequest<APIResponse<HacknPlanTag>>(`/projects/${args.projectId}/tags`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

// ============================================================================
// Array-Based Tools - Tags
// ============================================================================

interface CreateTagsItem {
  name: string;
  color?: string;
}

interface CreateTagsArgs {
  projectId?: number;
  items: CreateTagsItem[];
}

interface CreateTagsResult {
  items: (TagResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateTagsItem;
  }>;
  warnings: string[];
}

export const createTags: ToolDefinition<CreateTagsArgs> = {
  name: 'create_tags',
  description:
    'Create one or more project tags (array-based). Single-item and batch calls ' +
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
        description: 'Array of tags to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Tag name' },
            color: { type: 'string', description: 'Color hex code' },
          },
          required: ['name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CreateTagsResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalCreateTagArgs, TagResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        name: item.name,
        color: item.color,
      })),
      (internalArgs) => createSingleTag(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} tag(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} tag(s)`);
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

interface DeleteTagsItem {
  tagId: number;
}

interface DeleteTagsArgs {
  projectId?: number;
  items: DeleteTagsItem[];
}

interface DeleteTagsResult {
  items: (null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: DeleteTagsItem;
  }>;
  warnings: string[];
}

export const deleteTags: ToolDefinition<DeleteTagsArgs> = {
  name: 'delete_tags',
  description:
    'Delete one or more project tags (array-based, DESTRUCTIVE). HacknPlan also removes each tag ' +
    'from every work item that carries it, on every board. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of tags to delete (1-100 items)',
        items: {
          type: 'object',
          properties: {
            tagId: { type: 'number', description: 'The tag ID to delete (from list_tags)' },
          },
          required: ['tagId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<DeleteTagsResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalTagIdArgs, null>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        tagId: item.tagId,
      })),
      (internalArgs) => deleteSingleTag(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Deleted ${batchResult.successful} of ${batchResult.total} tag(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to delete ${batchResult.failed} tag(s)`);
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
// Tool Definitions - Importance Levels & Users
// ============================================================================

export const listImportanceLevels: ToolDefinition<ListImportanceLevelsArgs> = {
  name: 'list_importance_levels',
  mode: 'core',
  description: 'List importance/priority levels for a project. Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanImportanceLevel>>(`/projects/${args.projectId}/importancelevels`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

export const listUsers: ToolDefinition<ListUsersArgs> = {
  name: 'list_users',
  mode: 'core',
  description: 'List users in a project. Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanUser>>(`/projects/${args.projectId}/users`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

export const getCurrentUser: ToolDefinition<Record<string, never>> = {
  name: 'get_current_user',
  description: 'Get the current authenticated user information',
  inputSchema: {
    type: 'object',
    properties: {},

  },
  handler: async (_args, ctx) => {
    return ctx.httpRequest('/users/me');
  },
};

export const setDefaultProjectId: ToolDefinition<{ projectId: number }> = {
  name: 'set_default_project_id',
  description: 'Set the default project ID for this MCP server session. This overrides environment variables and .mcp.json config. Useful for switching between projects without restarting the server.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'Project ID to use as default' },
    },
    required: ['projectId'],
  },
  handler: async (args, ctx) => {
    ctx.setRuntimeDefaultProjectId(args.projectId!);
    return {
      success: true,
      projectId: args.projectId!,
      message: `Default project ID set to ${args.projectId}. All subsequent operations without explicit projectId will use this value.`,
    };
  },
};

export const setOutputVerbosity: ToolDefinition<{ verbosity: OutputVerbosity }> = {
  name: 'set_output_verbosity',
  description: 'Set global output verbosity for all list operations. Controls whether list_projects, list_boards, and list_work_items return full or slim output by default.',
  inputSchema: {
    type: 'object',
    properties: {
      verbosity: {
        type: 'string',
        enum: ['full', 'slim'],
        description: 'Output verbosity level: "full" (complete objects) or "slim" (minimal fields for token efficiency)',
      },
    },
    required: ['verbosity'],
  },
  handler: async (args, _ctx) => {
    const previousVerbosity = getGlobalVerbosity();
    setGlobalVerbosity(args.verbosity);
    return {
      success: true,
      previousVerbosity,
      currentVerbosity: args.verbosity,
      message: `Global output verbosity changed from '${previousVerbosity}' to '${args.verbosity}'. All list operations will now use ${args.verbosity} output by default (can be overridden per-request).`,
    };
  },
};

// ============================================================================
// Registry Export
// ============================================================================

export const configurationTools: ToolDefinition[] = [
  // Stages
  listStages,
  createStages,
  updateStages,
  deleteStages,
  // Categories
  listCategories,
  createCategories,
  // Tags
  listTags,
  createTags,
  deleteTags,
  // Other
  listImportanceLevels,
  listUsers,
  getCurrentUser,
  setDefaultProjectId,
  setOutputVerbosity,
];
