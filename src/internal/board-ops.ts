/**
 * Internal board operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for creating boards and can be used by
 * both singular tool handlers and batch operations.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';
import { validateBoardCreate, assertValid } from '../utils/validation.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for creating a board via internal operation.
 */
export interface CreateBoardArgs {
  projectId: number;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Result of creating a board.
 */
export interface BoardResult {
  boardId: number;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  isClosed?: boolean;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Creates a single board (sprint) in a project.
 *
 * This is the internal implementation used by both create_board tool
 * and create_boards array-based tool.
 *
 * @param args - Board creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created board data
 *
 * @example
 * ```typescript
 * const result = await createSingleBoard({
 *   projectId: 123,
 *   name: 'Sprint 1',
 *   startDate: '2025-01-01',
 *   endDate: '2025-01-14',
 * }, ctx);
 *
 * console.log(result.data.boardId);
 * ```
 */
export async function createSingleBoard(
  args: CreateBoardArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<BoardResult>> {
  // Validate input before API call
  const validation = validateBoardCreate(args);
  assertValid(validation, 'create_board');

  // Build request body
  const body: Record<string, unknown> = { name: args.name };
  if (args.description) body.description = args.description;
  if (args.startDate) body.startDate = args.startDate;
  if (args.endDate) body.endDate = args.endDate;

  // Create the board
  const result = await ctx.httpRequest<BoardResult>(
    `/projects/${args.projectId}/boards`,
    'POST',
    body
  );

  // Invalidate cache for boards list
  ctx.cache.invalidate(`/projects/${args.projectId}/boards`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Arguments for updating a board via internal operation.
 */
export interface UpdateBoardArgs {
  projectId: number;
  boardId: number;
  name?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Updates a single board (sprint) in a project.
 *
 * @param args - Board update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated board data
 */
export async function updateSingleBoard(
  args: UpdateBoardArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<BoardResult>> {
  // Build request body with only provided fields
  const body: Record<string, unknown> = {};
  if (args.name !== undefined) body.name = args.name;
  if (args.description !== undefined) body.description = args.description;
  if (args.startDate !== undefined) body.startDate = args.startDate;
  if (args.endDate !== undefined) body.endDate = args.endDate;

  // Update the board
  const result = await ctx.httpRequest<BoardResult>(
    `/projects/${args.projectId}/boards/${args.boardId}`,
    'PATCH',
    body
  );

  // Invalidate cache for boards list and specific board
  ctx.cache.invalidate(`/projects/${args.projectId}/boards`);
  ctx.cache.invalidate(`/projects/${args.projectId}/boards/${args.boardId}`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Arguments for deleting/closing/reopening a board via internal operation.
 */
export interface BoardIdArgs {
  projectId: number;
  boardId: number;
}

/**
 * Deletes a single board (sprint) from a project.
 *
 * @param args - Board deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns null (204 response)
 */
export async function deleteSingleBoard(
  args: BoardIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // Delete the board
  await ctx.httpRequest<null>(
    `/projects/${args.projectId}/boards/${args.boardId}`,
    'DELETE'
  );

  // Invalidate cache for boards list and specific board
  ctx.cache.invalidate(`/projects/${args.projectId}/boards`);
  ctx.cache.invalidate(`/projects/${args.projectId}/boards/${args.boardId}`);

  return {
    data: null,
    warnings: [],
  };
}

/**
 * Closes a single board (sprint) in a project.
 *
 * @param args - Board closure arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Closed board data
 */
export async function closeSingleBoard(
  args: BoardIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<BoardResult>> {
  // Close the board
  const result = await ctx.httpRequest<BoardResult>(
    `/projects/${args.projectId}/boards/${args.boardId}/closure`,
    'POST',
    {}
  );

  // Invalidate cache for boards list and specific board
  ctx.cache.invalidate(`/projects/${args.projectId}/boards`);
  ctx.cache.invalidate(`/projects/${args.projectId}/boards/${args.boardId}`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Reopens a closed board (sprint) in a project.
 *
 * @param args - Board reopening arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Reopened board data
 */
export async function reopenSingleBoard(
  args: BoardIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<BoardResult>> {
  // Reopen the board
  const result = await ctx.httpRequest<BoardResult>(
    `/projects/${args.projectId}/boards/${args.boardId}/closure`,
    'DELETE'
  );

  // Invalidate cache for boards list and specific board
  ctx.cache.invalidate(`/projects/${args.projectId}/boards`);
  ctx.cache.invalidate(`/projects/${args.projectId}/boards/${args.boardId}`);

  return {
    data: result,
    warnings: [],
  };
}
