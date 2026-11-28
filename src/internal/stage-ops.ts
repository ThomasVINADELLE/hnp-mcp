/**
 * Internal stage operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for creating stages and can be used by
 * both singular tool handlers and batch operations.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for creating a stage via internal operation.
 */
export interface CreateStageArgs {
  projectId: number;
  name: string;
  color?: string;
  order?: number;
}

/**
 * Result of creating a stage.
 */
export interface StageResult {
  stageId: number;
  name: string;
  color?: string;
  order?: number;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Creates a single workflow stage in a project.
 *
 * This is the internal implementation used by both create_stage tool
 * and create_stages array-based tool.
 *
 * @param args - Stage creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created stage data
 *
 * @example
 * ```typescript
 * const result = await createSingleStage({
 *   projectId: 123,
 *   name: 'Code Review',
 *   color: '#FF5733',
 * }, ctx);
 *
 * console.log(result.data.stageId);
 * ```
 */
export async function createSingleStage(
  args: CreateStageArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<StageResult>> {
  // Build request body
  const body: Record<string, unknown> = { name: args.name };
  if (args.color) body.color = args.color;
  if (args.order !== undefined) body.order = args.order;

  // Create the stage
  const result = await ctx.httpRequest<StageResult>(
    `/projects/${args.projectId}/stages`,
    'POST',
    body
  );

  // Invalidate cache for stages list
  ctx.cache.invalidate(`/projects/${args.projectId}/stages`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Arguments for updating a stage via internal operation.
 */
export interface UpdateStageArgs {
  projectId: number;
  stageId: number;
  name?: string;
  color?: string;
}

/**
 * Updates a single workflow stage in a project.
 *
 * @param args - Stage update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated stage data
 */
export async function updateSingleStage(
  args: UpdateStageArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<StageResult>> {
  // Build request body with only provided fields
  const body: Record<string, unknown> = {};
  if (args.name !== undefined) body.name = args.name;
  if (args.color !== undefined) body.color = args.color;

  // Update the stage
  const result = await ctx.httpRequest<StageResult>(
    `/projects/${args.projectId}/stages/${args.stageId}`,
    'PATCH',
    body
  );

  // Invalidate cache for stages list and specific stage
  ctx.cache.invalidate(`/projects/${args.projectId}/stages`);
  ctx.cache.invalidate(`/projects/${args.projectId}/stages/${args.stageId}`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Arguments for deleting a stage via internal operation.
 */
export interface StageIdArgs {
  projectId: number;
  stageId: number;
}

/**
 * Deletes a single workflow stage from a project.
 *
 * @param args - Stage deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns null (204 response)
 */
export async function deleteSingleStage(
  args: StageIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // Delete the stage
  await ctx.httpRequest<null>(
    `/projects/${args.projectId}/stages/${args.stageId}`,
    'DELETE'
  );

  // Invalidate cache for stages list and specific stage
  ctx.cache.invalidate(`/projects/${args.projectId}/stages`);
  ctx.cache.invalidate(`/projects/${args.projectId}/stages/${args.stageId}`);

  return {
    data: null,
    warnings: [],
  };
}
