/**
 * Internal comment operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for adding comments and can be used by
 * both singular tool handlers and batch operations.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';
import { validateCommentCreate, assertValid } from '../utils/validation.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for adding a comment via internal operation.
 */
export interface AddCommentArgs {
  projectId: number;
  workItemId: number;
  text: string;
}

/**
 * Arguments for updating a comment via internal operation.
 */
export interface UpdateCommentArgs {
  projectId: number;
  workItemId: number;
  commentId: number;
  text: string;
}

/**
 * Arguments for deleting a comment via internal operation.
 */
export interface DeleteCommentArgs {
  projectId: number;
  workItemId: number;
  commentId: number;
}

/**
 * Result of adding a comment.
 */
export interface CommentResult {
  commentId: number;
  workItemId: number;
  text: string;
  createdAt?: string;
  userId?: number;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Adds a single comment to a work item.
 *
 * This is the internal implementation used by both add_comment tool
 * and add_comments array-based tool.
 *
 * @param args - Comment creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created comment data
 *
 * @example
 * ```typescript
 * const result = await addSingleComment({
 *   projectId: 123,
 *   workItemId: 456,
 *   text: 'This is a comment',
 * }, ctx);
 *
 * console.log(result.data.commentId);
 * ```
 */
export async function addSingleComment(
  args: AddCommentArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<CommentResult>> {
  // Validate input before API call
  const validation = validateCommentCreate(args);
  assertValid(validation, 'add_comment');

  // API expects plain string body, not JSON object
  const result = await ctx.httpRequest<CommentResult>(
    `/projects/${args.projectId}/workitems/${args.workItemId}/comments`,
    'POST',
    args.text
  );

  // Invalidate cache for work items (comments affect work item data)
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

  return {
    data: {
      ...result,
      workItemId: args.workItemId,
    },
    warnings: [],
  };
}

/**
 * Updates a single comment on a work item.
 *
 * @param args - Comment update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated comment data
 *
 * @example
 * ```typescript
 * const result = await updateSingleComment({
 *   projectId: 123,
 *   workItemId: 456,
 *   commentId: 789,
 *   text: 'Updated comment text',
 * }, ctx);
 * ```
 */
export async function updateSingleComment(
  args: UpdateCommentArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<CommentResult>> {
  const warnings: string[] = [];

  // API expects plain string body, not JSON object
  const result = await ctx.httpRequest<CommentResult>(
    `/projects/${args.projectId}/workitems/${args.workItemId}/comments/${args.commentId}`,
    'PUT',
    args.text
  );

  // Invalidate cache
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.workItemId}/comments`);

  return {
    data: {
      ...result,
      workItemId: args.workItemId,
      commentId: args.commentId,
    },
    warnings,
  };
}

/**
 * Deletes a single comment from a work item.
 *
 * @param args - Comment deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Deletion confirmation
 *
 * @example
 * ```typescript
 * const result = await deleteSingleComment({
 *   projectId: 123,
 *   workItemId: 456,
 *   commentId: 789,
 * }, ctx);
 * ```
 */
export async function deleteSingleComment(
  args: DeleteCommentArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<any>> {
  const warnings: string[] = [];

  // DELETE endpoint
  const result = await ctx.httpRequest(
    `/projects/${args.projectId}/workitems/${args.workItemId}/comments/${args.commentId}`,
    'DELETE'
  );

  // Invalidate cache
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems/${args.workItemId}/comments`);

  return {
    data: result || { success: true, commentId: args.commentId },
    warnings,
  };
}
