/**
 * Internal dependency operations.
 *
 * These are reusable operations for managing work item dependencies.
 * They contain the core logic for adding and removing dependencies between work items.
 *
 * Key design principles:
 * - Accept InternalContext (not full ToolContext)
 * - Return raw data with warnings (no ResponseBuilder)
 * - Handle cache invalidation
 * - Validate inputs before API calls
 */

import type { InternalContext, InternalOperationResult } from './types.js';

export interface AddDependencyArgs {
  projectId: number;
  successorId: number;
  predecessorId: number;
}

export interface RemoveDependencyArgs {
  projectId: number;
  successorId: number;
  predecessorId: number;
}

/**
 * Adds a single dependency between two work items.
 * The successor work item will depend on the predecessor work item.
 *
 * @param ctx - Internal context with HTTP and cache services
 * @param args - Dependency creation arguments
 * @returns Result with dependency data
 *
 * @example
 * ```typescript
 * const result = await addSingleDependency(ctx, {
 *   projectId: 123456,
 *   successorId: 123,
 *   predecessorId: 100
 * });
 * ```
 */
export async function addSingleDependency(
  ctx: InternalContext,
  args: AddDependencyArgs
): Promise<InternalOperationResult<any>> {
  const warnings: string[] = [];

  // API call - body is plain integer per HacknPlan Swagger spec
  const result = await ctx.httpRequest(
    `/projects/${args.projectId}/workitems/${args.successorId}/dependencies`,
    'POST',
    args.predecessorId
  );

  // Invalidate caches
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.successorId}/dependencies`);

  return { data: result, warnings };
}

/**
 * Removes a single dependency between two work items.
 *
 * @param ctx - Internal context with HTTP and cache services
 * @param args - Dependency removal arguments
 * @returns Result with confirmation
 *
 * @example
 * ```typescript
 * const result = await removeSingleDependency(ctx, {
 *   projectId: 123456,
 *   successorId: 123,
 *   predecessorId: 100
 * });
 * ```
 */
export async function removeSingleDependency(
  ctx: InternalContext,
  args: RemoveDependencyArgs
): Promise<InternalOperationResult<any>> {
  const warnings: string[] = [];

  // API call - DELETE endpoint
  const result = await ctx.httpRequest(
    `/projects/${args.projectId}/workitems/${args.successorId}/dependencies/${args.predecessorId}`,
    'DELETE'
  );

  // Invalidate caches
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.successorId}/dependencies`);

  return { data: result || { success: true }, warnings };
}
