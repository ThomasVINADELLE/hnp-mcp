/**
 * Design Element management tools
 *
 * Includes tools for both design element types and design elements themselves.
 * Uses internal operations for consistency with array-based pattern.
 */
import { ToolDefinition } from './types.js';
import { toInternalContext } from '../internal/context-adapter.js';
import {
  createSingleDesignElementType,
  createSingleDesignElement,
  updateSingleDesignElement,
  deleteSingleDesignElement,
  batchInternalOperation,
  type CreateDesignElementTypeArgs as InternalCreateDesignElementTypeArgs,
  type DesignElementTypeResult,
  type CreateDesignElementArgs as InternalCreateDesignElementArgs,
  type UpdateDesignElementArgs as InternalUpdateDesignElementArgs,
  type DesignElementIdArgs as InternalDesignElementIdArgs,
  type DesignElementResult,
} from '../internal/index.js';
import type { APIResponse, HacknPlanDesignElement, HacknPlanDesignElementType } from '../types/hacknplan.js';


// ============================================================================
// Type Definitions
// ============================================================================

interface ListDesignElementTypesArgs {
  projectId: number;
  offset?: number;
  limit?: number;
}

interface ListDesignElementsArgs {
  projectId: number;
  typeId?: number;
  offset?: number;
  limit?: number;
}

interface GetDesignElementArgs {
  projectId: number;
  designElementId: number;
}

// ============================================================================
// Tool Definitions - Design Element Types
// ============================================================================

export const listDesignElementTypes: ToolDefinition<ListDesignElementTypesArgs> = {
  name: 'list_design_element_types',
  description: 'List design element types (e.g., Character, Item, Level). Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanDesignElementType>>(`/projects/${args.projectId}/designelementtypes`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

// Backward-compatibility alias
export const getDesignElementTypes: ToolDefinition<ListDesignElementTypesArgs> = {
  name: 'get_design_element_types',
  description: 'Alias for list_design_element_types. List design element types (e.g., Character, Item, Level). Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    const response = await ctx.httpRequest<APIResponse<HacknPlanDesignElementType>>(`/projects/${args.projectId}/designelementtypes`);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

// ============================================================================
// Array-Based Tools - Design Element Types
// ============================================================================

interface CreateDesignElementTypesItem {
  name: string;
  icon?: string;
  color?: string;
}

interface CreateDesignElementTypesArgs {
  projectId?: number;
  items: CreateDesignElementTypesItem[];
}

interface CreateDesignElementTypesResult {
  items: (DesignElementTypeResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateDesignElementTypesItem;
  }>;
  warnings: string[];
}

export const createDesignElementTypes: ToolDefinition<CreateDesignElementTypesArgs> = {
  name: 'create_design_element_types',
  description:
    'Create one or more design element types (array-based). Single-item and batch calls ' +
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
        description: 'Array of design element types to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Type name (e.g., \'Enemy\', \'Weapon\')' },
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
  handler: async (args, ctx): Promise<CreateDesignElementTypesResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalCreateDesignElementTypeArgs, DesignElementTypeResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        name: item.name,
        icon: item.icon,
        color: item.color,
      })),
      (internalArgs) => createSingleDesignElementType(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} design element type(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} design element type(s)`);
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
// Tool Definitions - Design Elements
// ============================================================================

export const listDesignElements: ToolDefinition<ListDesignElementsArgs> = {
  name: 'list_design_elements',
  mode: 'core',
  description: 'List design elements (game design documents). Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      typeId: { type: 'number', description: 'Filter by element type ID' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
},
  handler: async (args, ctx) => {
    let endpoint = `/projects/${args.projectId}/designelements`;
    if (args.typeId) endpoint += `?typeId=${args.typeId}`;
    const response = await ctx.httpRequest<APIResponse<HacknPlanDesignElement>>(endpoint);
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

export const getDesignElement: ToolDefinition<GetDesignElementArgs> = {
  name: 'get_design_element',
  mode: 'core',
  description: 'Get details of a design element',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      designElementId: { type: 'number', description: 'The design element ID' },
    },
    required: ['designElementId'],
  },
  handler: async (args, ctx) => {
    return ctx.httpRequest(`/projects/${args.projectId}/designelements/${args.designElementId}`);
  },
};

// ============================================================================
// Array-Based Tools - Design Elements
// ============================================================================

interface CreateDesignElementsItem {
  typeId: number;
  name: string;
  description?: string;
  parentId?: number;
}

interface CreateDesignElementsArgs {
  projectId?: number;
  items: CreateDesignElementsItem[];
}

interface CreateDesignElementsResult {
  items: (DesignElementResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateDesignElementsItem;
  }>;
  warnings: string[];
}

export const createDesignElements: ToolDefinition<CreateDesignElementsArgs> = {
  name: 'create_design_elements',
  mode: 'core',
  description:
    'Create one or more design elements (array-based). Single-item and batch calls ' +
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
        description: 'Array of design elements to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            typeId: { type: 'number', description: 'Design element type ID' },
            name: { type: 'string', description: 'Element name' },
            description: { type: 'string', description: 'Element description (supports markdown)' },
            parentId: { type: 'number', description: 'Parent design element ID (e.g. a Folder); omit to create at the root' },
          },
          required: ['typeId', 'name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<CreateDesignElementsResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalCreateDesignElementArgs, DesignElementResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        typeId: item.typeId,
        name: item.name,
        description: item.description,
        parentId: item.parentId,
      })),
      (internalArgs) => createSingleDesignElement(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} design element(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to create ${batchResult.failed} design element(s)`);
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

interface UpdateDesignElementsItem {
  designElementId: number;
  name?: string;
  description?: string;
  parentId?: number;
}

interface UpdateDesignElementsArgs {
  projectId?: number;
  items: UpdateDesignElementsItem[];
}

interface UpdateDesignElementsResult {
  items: (DesignElementResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: UpdateDesignElementsItem;
  }>;
  warnings: string[];
}

export const updateDesignElements: ToolDefinition<UpdateDesignElementsArgs> = {
  name: 'update_design_elements',
  description:
    'Update one or more design elements (array-based). Single-item and batch calls ' +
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
        description: 'Array of design element updates (1-100 items)',
        items: {
          type: 'object',
          properties: {
            designElementId: { type: 'number', description: 'The design element ID to update' },
            name: { type: 'string', description: 'New name' },
            description: { type: 'string', description: 'New description' },
            parentId: { type: 'number', description: 'New parent design element ID (moves the element)' },
          },
          required: ['designElementId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<UpdateDesignElementsResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalUpdateDesignElementArgs, DesignElementResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        designElementId: item.designElementId,
        name: item.name,
        description: item.description,
        parentId: item.parentId,
      })),
      (internalArgs) => updateSingleDesignElement(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Updated ${batchResult.successful} of ${batchResult.total} design element(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to update ${batchResult.failed} design element(s)`);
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

interface DeleteDesignElementsItem {
  designElementId: number;
}

interface DeleteDesignElementsArgs {
  projectId?: number;
  items: DeleteDesignElementsItem[];
}

interface DeleteDesignElementsResult {
  items: (null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: DeleteDesignElementsItem;
  }>;
  warnings: string[];
}

export const deleteDesignElements: ToolDefinition<DeleteDesignElementsArgs> = {
  name: 'delete_design_elements',
  description:
    'Delete one or more design elements (array-based, DESTRUCTIVE). Single-item and batch calls ' +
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
        description: 'Array of design elements to delete (1-100 items)',
        items: {
          type: 'object',
          properties: {
            designElementId: { type: 'number', description: 'The design element ID to delete' },
          },
          required: ['designElementId'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx): Promise<DeleteDesignElementsResult> => {
    if (!args.items || args.items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
    if (args.items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }

    const internalCtx = toInternalContext(ctx);

    const batchResult = await batchInternalOperation<InternalDesignElementIdArgs, null>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        designElementId: item.designElementId,
      })),
      (internalArgs) => deleteSingleDesignElement(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Deleted ${batchResult.successful} of ${batchResult.total} design element(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to delete ${batchResult.failed} design element(s)`);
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

export const designElementTools: ToolDefinition[] = [
  listDesignElementTypes,
  // Removed: getDesignElementTypes (alias) - use list_design_element_types [Phase 3]
  createDesignElementTypes,
  listDesignElements,
  getDesignElement,
  createDesignElements,
  updateDesignElements,
  deleteDesignElements,
];
