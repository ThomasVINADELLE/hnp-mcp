/**
 * Internal tag operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * Tags are create-only (no update/delete in HacknPlan API).
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for creating a tag via internal operation.
 */
export interface CreateTagArgs {
  projectId: number;
  name: string;
  color?: string;
}

/**
 * Result of creating a tag.
 */
export interface TagResult {
  tagId: number;
  name: string;
  color?: string;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Creates a single project tag.
 *
 * @param args - Tag creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created tag data
 */
export async function createSingleTag(
  args: CreateTagArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<TagResult>> {
  // Build request body
  // The API requires displayIconOnly on tag creation (request rejected as malformed otherwise).
  const body: Record<string, unknown> = { name: args.name, displayIconOnly: false };
  if (args.color) body.color = args.color;

  // Create the tag
  const result = await ctx.httpRequest<TagResult>(
    `/projects/${args.projectId}/tags`,
    'POST',
    body
  );

  // Invalidate metadata cache (tags are part of metadata)
  ctx.cache.invalidate(`/projects/${args.projectId}/tags`);
  ctx.cache.invalidate(`metadata:${args.projectId}`);

  return {
    data: result,
    warnings: [],
  };
}
