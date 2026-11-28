/**
 * Project management tool handlers
 */

import type { ToolDefinition } from './types.js';
import type { APIResponse, HacknPlanProject, PaginatedResponse } from '../types/hacknplan.js';
import { getGlobalVerbosity, type OutputVerbosity } from '../core/verbosity.js';
import { toInternalContext } from '../internal/context-adapter.js';
import { buildQuickAccessIndex } from '../utils/quick-access-index.js';
import {
  createSingleProject,
  updateSingleProject,
  deleteSingleProject,
  closeSingleProject,
  reopenSingleProject,
  batchInternalOperation,
  type CreateProjectArgs as InternalCreateProjectArgs,
  type UpdateProjectArgs as InternalUpdateProjectArgs,
  type ProjectIdArgs as InternalProjectIdArgs,
  type ProjectResult,
} from '../internal/index.js';

interface ListProjectsArgs {
  offset?: number;
  limit?: number;
  verbosity?: OutputVerbosity;
}

interface GetProjectArgs {
  projectId: number;
}

interface GetProjectMetricsArgs {
  projectId: number;
}

/**
 * List all projects
 */
export const listProjects: ToolDefinition<ListProjectsArgs, PaginatedResponse<HacknPlanProject>> = {
  name: 'list_projects',
  mode: 'core',
  description: 'List all HacknPlan projects accessible with your API key. Returns { items, total, offset, limit, hasMore, index? }. In slim mode, includes index array of [id, name] pairs for all projects (not just current page).',
  inputSchema: {
    type: 'object',
    properties: {
      offset: { type: 'number', description: 'Skip first N items (default: 0)' },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)' },
      verbosity: {
        type: 'string',
        enum: ['full', 'slim'],
        description: 'Output verbosity: "full" (complete objects) or "slim" (minimal fields). Defaults to global setting.',
      },
    },
  },
  handler: async (args, ctx) => {
    const verbosity = args.verbosity || getGlobalVerbosity();
    const response = await ctx.httpRequest<APIResponse<HacknPlanProject>>('/projects');
    const data: HacknPlanProject[] = Array.isArray(response) ? response : (response.items || []);

    // Apply verbosity transformation
    const processed = verbosity === 'slim'
      ? data.map((item: any) => ctx.slimProject(item))
      : data;

    const result = ctx.paginateResults(processed, args.offset, args.limit) as PaginatedResponse<HacknPlanProject>;

    // Add quick-access index in slim mode
    if (verbosity === 'slim') {
      const index = buildQuickAccessIndex(data as any[]);
      return {
        ...result,
        index,
      };
    }

    return result;
  },
};

/**
 * Get project details
 */
export const getProject: ToolDefinition<GetProjectArgs, HacknPlanProject> = {
  name: 'get_project',
  description: 'Get details of a specific project',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
    },
},
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    return await ctx.httpRequest<HacknPlanProject>(`/projects/${args.projectId}`);
  },
};


/**
 * Get project metrics
 */
export const getProjectMetrics: ToolDefinition<GetProjectMetricsArgs, unknown> = {
  name: 'get_project_metrics',
  description: 'Get project metrics (completion stats, etc.)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
    },
},
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    return await ctx.httpRequest(`/projects/${args.projectId}/metrics`);
  },
};

// ============================================================================
// Array-Based Tools
// ============================================================================

/**
 * Single project definition for array-based creation.
 */
interface CreateProjectsItem {
  name: string;
  description?: string;
}

/**
 * Arguments for array-based project creation.
 */
interface CreateProjectsArgs {
  items: CreateProjectsItem[];
}

/**
 * Array-based project creation tool.
 */
export const createProjects: ToolDefinition<CreateProjectsArgs> = {
  name: 'create_projects',
  description:
    'Create one or more projects (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        description: 'Array of projects to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Project name' },
            description: { type: 'string', description: 'Project description' },
          },
          required: ['name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalCreateProjectArgs, ProjectResult>(
      args.items.map((item) => ({
        name: item.name,
        description: item.description,
      })),
      (internalArgs) => createSingleProject(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} project(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} project(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] "${err.item.name}": ${err.error}`);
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
 * Single project update definition for array-based updates.
 */
interface UpdateProjectsItem {
  projectId: number;
  name?: string;
  description?: string;
}

/**
 * Arguments for array-based project updates.
 */
interface UpdateProjectsArgs {
  items: UpdateProjectsItem[];
}

/**
 * Array-based project update tool.
 */
export const updateProjects: ToolDefinition<UpdateProjectsArgs> = {
  name: 'update_projects',
  description:
    'Update one or more projects (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        description: 'Array of project updates (1-100 items)',
        items: {
          type: 'object',
          properties: {
            projectId: { type: 'number', description: 'The project ID to update' },
            name: { type: 'string', description: 'New project name' },
            description: { type: 'string', description: 'New description' },
          },
          required: ['projectId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalUpdateProjectArgs, ProjectResult>(
      args.items.map((item) => ({
        projectId: item.projectId,
        name: item.name,
        description: item.description,
      })),
      (internalArgs) => updateSingleProject(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Updated ${batchResult.successful} of ${batchResult.total} project(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to update ${batchResult.failed} project(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Project ${err.item.projectId}: ${err.error}`);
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
 * Single project deletion definition for array-based deletions.
 */
interface DeleteProjectsItem {
  projectId: number;
}

/**
 * Arguments for array-based project deletions.
 */
interface DeleteProjectsArgs {
  items: DeleteProjectsItem[];
}

/**
 * Array-based project deletion tool.
 */
export const deleteProjects: ToolDefinition<DeleteProjectsArgs> = {
  name: 'delete_projects',
  description:
    'Delete one or more projects (array-based, DESTRUCTIVE). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        description: 'Array of projects to delete (1-100 items)',
        items: {
          type: 'object',
          properties: {
            projectId: { type: 'number', description: 'The project ID to delete' },
          },
          required: ['projectId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalProjectIdArgs, null>(
      args.items.map((item) => ({
        projectId: item.projectId,
      })),
      (internalArgs) => deleteSingleProject(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Deleted ${batchResult.successful} of ${batchResult.total} project(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to delete ${batchResult.failed} project(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Project ${err.item.projectId}: ${err.error}`);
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
 * Single project closure definition for array-based closures.
 */
interface CloseProjectsItem {
  projectId: number;
}

/**
 * Arguments for array-based project closures.
 */
interface CloseProjectsArgs {
  items: CloseProjectsItem[];
}

/**
 * Array-based project closure tool.
 */
export const closeProjects: ToolDefinition<CloseProjectsArgs> = {
  name: 'close_projects',
  description:
    'Close one or more projects (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        description: 'Array of projects to close (1-100 items)',
        items: {
          type: 'object',
          properties: {
            projectId: { type: 'number', description: 'The project ID to close' },
          },
          required: ['projectId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalProjectIdArgs, null>(
      args.items.map((item) => ({
        projectId: item.projectId,
      })),
      (internalArgs) => closeSingleProject(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Closed ${batchResult.successful} of ${batchResult.total} project(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to close ${batchResult.failed} project(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Project ${err.item.projectId}: ${err.error}`);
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
 * Single project reopening definition for array-based reopening.
 */
interface ReopenProjectsItem {
  projectId: number;
}

/**
 * Arguments for array-based project reopening.
 */
interface ReopenProjectsArgs {
  items: ReopenProjectsItem[];
}

/**
 * Array-based project reopening tool.
 */
export const reopenProjects: ToolDefinition<ReopenProjectsArgs> = {
  name: 'reopen_projects',
  description:
    'Reopen one or more closed projects (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        description: 'Array of projects to reopen (1-100 items)',
        items: {
          type: 'object',
          properties: {
            projectId: { type: 'number', description: 'The project ID to reopen' },
          },
          required: ['projectId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalProjectIdArgs, null>(
      args.items.map((item) => ({
        projectId: item.projectId,
      })),
      (internalArgs) => reopenSingleProject(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Reopened ${batchResult.successful} of ${batchResult.total} project(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to reopen ${batchResult.failed} project(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Project ${err.item.projectId}: ${err.error}`);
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
 * All project tool handlers
 */
export const projectTools: ToolDefinition[] = [
  listProjects,
  getProject,

  // Array-based operations (v7.2.0+)
  createProjects,   // Replaces: createProject (removed)
  updateProjects,   // Replaces: updateProject (removed)
  deleteProjects,   // Replaces: deleteProject (removed)
  closeProjects,    // Replaces: closeProject (removed)
  reopenProjects,   // Replaces: reopenProject (removed)

  getProjectMetrics,
];
