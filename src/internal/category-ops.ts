/**
 * Internal category operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * Categories are create-only (no update/delete in HacknPlan API).
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for creating a category via internal operation.
 */
export interface CreateCategoryArgs {
  projectId: number;
  name: string;
  icon?: string;
  color?: string;
}

/**
 * Result of creating a category.
 */
export interface CategoryResult {
  categoryId: number;
  name: string;
  icon?: string;
  color?: string;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Creates a single work item category in a project.
 *
 * @param args - Category creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created category data
 */
export async function createSingleCategory(
  args: CreateCategoryArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<CategoryResult>> {
  // Build request body
  const body: Record<string, unknown> = { name: args.name };
  if (args.icon) body.icon = args.icon;
  if (args.color) body.color = args.color;

  // Create the category
  const result = await ctx.httpRequest<CategoryResult>(
    `/projects/${args.projectId}/categories`,
    'POST',
    body
  );

  // Invalidate metadata cache (categories are part of metadata)
  ctx.cache.invalidate(`/projects/${args.projectId}/categories`);
  ctx.cache.invalidate(`metadata:${args.projectId}`);

  return {
    data: result,
    warnings: [],
  };
}
