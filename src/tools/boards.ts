/**
 * Board (Sprint) management tools
 *
 * These tools are thin wrappers around internal operations defined in
 * ../internal/board-ops.ts. The internal operations contain the core
 * logic and can be reused by batch operations.
 */
import type { APIResponse, HacknPlanBoard } from '../types/hacknplan.js';
import { ToolDefinition } from './types.js';
import { getGlobalVerbosity, type OutputVerbosity } from '../core/verbosity.js';
import { toInternalContext } from '../internal/context-adapter.js';
import { buildQuickAccessIndex } from '../utils/quick-access-index.js';
import {
  createSingleBoard,
  updateSingleBoard,
  deleteSingleBoard,
  closeSingleBoard,
  reopenSingleBoard,
  batchInternalOperation,
  type InternalContext,
  type CreateBoardArgs as InternalCreateBoardArgs,
  type UpdateBoardArgs as InternalUpdateBoardArgs,
  type BoardIdArgs as InternalBoardIdArgs,
  type BoardResult,
} from '../internal/index.js';

// ============================================================================
// Type Definitions
// ============================================================================

interface ListBoardsArgs {
  projectId: number;
  offset?: number;
  limit?: number;
  verbosity?: OutputVerbosity;
}

interface GetBoardArgs {
  projectId: number;
  boardId: number;
}

interface BoardIdArgs {
  projectId: number;
  boardId: number;
}

// ============================================================================
// Tool Definitions
// ============================================================================

export const listBoards: ToolDefinition<ListBoardsArgs> = {
  name: 'list_boards',
  mode: 'core',
  description: 'List all boards (sprints) for a project. Returns { items, total, offset, limit, hasMore, index? }. In slim mode, includes index array of [id, name] pairs for all boards (not just current page).',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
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
    const response = await ctx.httpRequest<APIResponse<HacknPlanBoard>>(`/projects/${args.projectId}/boards`);
    const data = Array.isArray(response) ? response : (response.items || []);

    // Apply verbosity transformation
    const processed = verbosity === 'slim'
      ? data.map((item: any) => ctx.slimBoard(item))
      : data;

    const result = ctx.paginateResults(processed, args.offset, args.limit);

    // Add quick-access index in slim mode
    if (verbosity === 'slim') {
      const index = buildQuickAccessIndex(data as any[]);
      return {
        ...(result as object),
        index,
      };
    }

    return result;
  },
};


export const getBoard: ToolDefinition<GetBoardArgs> = {
  name: 'get_board',
  mode: 'core',
  description: 'Get details of a specific board',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'The board ID' },
    },
    required: ['boardId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    return ctx.httpRequest(`/projects/${args.projectId}/boards/${args.boardId}`);
  },
};


export const getBoardMetrics: ToolDefinition<BoardIdArgs> = {
  name: 'get_board_metrics',
  description: 'Get board metrics (burndown data, etc.)',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      boardId: { type: 'number', description: 'The board ID' },
    },
    required: ['boardId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    return ctx.httpRequest(`/projects/${args.projectId}/boards/${args.boardId}/metrics`);
  },
};

// ============================================================================
// Array-Based Tools
// ============================================================================

/**
 * Single board definition for array-based creation.
 */
interface CreateBoardsItem {
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Arguments for array-based board creation.
 */
interface CreateBoardsArgs {
  projectId?: number;
  boards: CreateBoardsItem[];
}

/**
 * Result of array-based board creation.
 */
interface CreateBoardsResult {
  items: (BoardResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: CreateBoardsItem;
  }>;
  warnings: string[];
}

/**
 * Array-based board creation tool.
 *
 * Unified replacement for both create_board (single) and batch board operations.
 * Uses internal operations with parallel processing for optimal performance.
 */
export const createBoards: ToolDefinition<CreateBoardsArgs> = {
  name: 'create_boards',
  description:
    'Create one or more boards/sprints (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      boards: {
        type: 'array',
        description: 'Array of boards to create (1-100 items)',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Board name' },
            description: { type: 'string', description: 'Board description' },
            startDate: { type: 'string', description: 'Start date (ISO format)' },
            endDate: { type: 'string', description: 'End date (ISO format)' },
          },
          required: ['name'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['boards'],
  },
  handler: async (args, ctx): Promise<CreateBoardsResult> => {
    // projectId auto-resolved by registry

    // Validate boards array bounds
    if (!args.boards || args.boards.length === 0) {
      throw new Error('boards array is required and must contain at least 1 item');
    }
    if (args.boards.length > 100) {
      throw new Error('boards array cannot exceed 100 items');
    }

    // Convert ToolContext to InternalContext for internal operations
    const internalCtx = toInternalContext(ctx);

    // Map items to internal operation format and execute in parallel
    const batchResult = await batchInternalOperation<InternalCreateBoardArgs, BoardResult>(
      args.boards.map((board) => ({
        projectId: args.projectId!,
        name: board.name,
        description: board.description,
        startDate: board.startDate,
        endDate: board.endDate,
      })),
      (internalArgs) => createSingleBoard(internalArgs, internalCtx)
    );

    // Build unified response with per-item errors including original item data
    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.boards[err.index],
    }));

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Created ${batchResult.successful} of ${batchResult.total} board(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(
          `Failed to create ${batchResult.failed} board(s)`
        );
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] "${err.item?.name}": ${err.error}`);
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
 * Single board update definition for array-based updates.
 */
interface UpdateBoardsItem {
  boardId: number;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Arguments for array-based board updates.
 */
interface UpdateBoardsArgs {
  projectId?: number;
  items: UpdateBoardsItem[];
}

/**
 * Array-based board update tool.
 */
export const updateBoards: ToolDefinition<UpdateBoardsArgs> = {
  name: 'update_boards',
  description:
    'Update one or more boards (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of board updates (1-100 items)',
        items: {
          type: 'object',
          properties: {
            boardId: { type: 'number', description: 'The board ID to update' },
            name: { type: 'string', description: 'New name' },
            description: { type: 'string', description: 'New description' },
            startDate: { type: 'string', description: 'Start date (ISO format)' },
            endDate: { type: 'string', description: 'End date (ISO format)' },
          },
          required: ['boardId'],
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

    const batchResult = await batchInternalOperation<InternalUpdateBoardArgs, BoardResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        boardId: item.boardId,
        name: item.name,
        description: item.description,
        startDate: item.startDate,
        endDate: item.endDate,
      })),
      (internalArgs) => updateSingleBoard(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Updated ${batchResult.successful} of ${batchResult.total} board(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to update ${batchResult.failed} board(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Board ${err.item.boardId}: ${err.error}`);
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
 * Single board deletion definition for array-based deletions.
 */
interface DeleteBoardsItem {
  boardId: number;
}

/**
 * Arguments for array-based board deletions.
 */
interface DeleteBoardsArgs {
  projectId?: number;
  items: DeleteBoardsItem[];
}

/**
 * Array-based board deletion tool.
 */
export const deleteBoards: ToolDefinition<DeleteBoardsArgs> = {
  name: 'delete_boards',
  description:
    'Delete one or more boards (array-based, DESTRUCTIVE). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of boards to delete (1-100 items)',
        items: {
          type: 'object',
          properties: {
            boardId: { type: 'number', description: 'The board ID to delete' },
          },
          required: ['boardId'],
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

    const batchResult = await batchInternalOperation<InternalBoardIdArgs, null>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        boardId: item.boardId,
      })),
      (internalArgs) => deleteSingleBoard(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Deleted ${batchResult.successful} of ${batchResult.total} board(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to delete ${batchResult.failed} board(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Board ${err.item.boardId}: ${err.error}`);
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
 * Single board closure definition for array-based closures.
 */
interface CloseBoardsItem {
  boardId: number;
}

/**
 * Arguments for array-based board closures.
 */
interface CloseBoardsArgs {
  projectId?: number;
  items: CloseBoardsItem[];
}

/**
 * Array-based board closure tool.
 */
export const closeBoards: ToolDefinition<CloseBoardsArgs> = {
  name: 'close_boards',
  description:
    'Close one or more boards/sprints (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of boards to close (1-100 items)',
        items: {
          type: 'object',
          properties: {
            boardId: { type: 'number', description: 'The board ID to close' },
          },
          required: ['boardId'],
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

    const batchResult = await batchInternalOperation<InternalBoardIdArgs, BoardResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        boardId: item.boardId,
      })),
      (internalArgs) => closeSingleBoard(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Closed ${batchResult.successful} of ${batchResult.total} board(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to close ${batchResult.failed} board(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Board ${err.item.boardId}: ${err.error}`);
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
 * Single board reopening definition for array-based reopening.
 */
interface ReopenBoardsItem {
  boardId: number;
}

/**
 * Arguments for array-based board reopening.
 */
interface ReopenBoardsArgs {
  projectId?: number;
  items: ReopenBoardsItem[];
}

/**
 * Array-based board reopening tool.
 */
export const reopenBoards: ToolDefinition<ReopenBoardsArgs> = {
  name: 'reopen_boards',
  description:
    'Reopen one or more closed boards (array-based). Single-item and batch calls use the same interface. ' +
    'Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      items: {
        type: 'array',
        description: 'Array of boards to reopen (1-100 items)',
        items: {
          type: 'object',
          properties: {
            boardId: { type: 'number', description: 'The board ID to reopen' },
          },
          required: ['boardId'],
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

    const batchResult = await batchInternalOperation<InternalBoardIdArgs, BoardResult>(
      args.items.map((item) => ({
        projectId: args.projectId!,
        boardId: item.boardId,
      })),
      (internalArgs) => reopenSingleBoard(internalArgs, internalCtx)
    );

    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.items[err.index],
    }));

    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Reopened ${batchResult.successful} of ${batchResult.total} board(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(`Failed to reopen ${batchResult.failed} board(s)`);
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] Board ${err.item.boardId}: ${err.error}`);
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

export const boardTools: ToolDefinition[] = [
  listBoards,
  getBoard,

  // Array-based operations (v7.2.0+)
  createBoards,   // Replaces: createBoard (removed)
  updateBoards,   // Replaces: updateBoard (removed)
  deleteBoards,   // Replaces: deleteBoard (removed)
  closeBoards,    // Replaces: closeBoard (removed)
  reopenBoards,   // Replaces: reopenBoard (removed)

  getBoardMetrics,
];
