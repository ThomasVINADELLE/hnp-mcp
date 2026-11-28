/**
 * Comment management tools
 *
 * These tools are thin wrappers around internal operations defined in
 * ../internal/comment-ops.ts. The internal operations contain the core
 * logic and can be reused by batch operations.
 */
import { ToolDefinition, ToolContext } from './types.js';
import { toInternalContext } from '../internal/context-adapter.js';
import { validateCommentCreate, assertValid } from '../utils/validation.js';
import {
  addSingleComment,
  updateSingleComment,
  deleteSingleComment,
  batchInternalOperation,
  type InternalContext,
  type AddCommentArgs as InternalAddCommentArgs,
  type CommentResult,
} from '../internal/index.js';
import type { APIResponse, HacknPlanComment } from '../types/hacknplan.js';


// ============================================================================
// Type Definitions
// ============================================================================

interface ListCommentsArgs {
  projectId: number;
  workItemId: number;
  offset?: number;
  limit?: number;
}

interface AddCommentArgs {
  projectId: number;
  workItemId: number;
  text: string;
}

interface UpdateCommentArgs {
  projectId: number;
  workItemId: number;
  commentId: number;
  text: string;
}

interface DeleteCommentArgs {
  projectId: number;
  workItemId: number;
  commentId: number;
}

// ============================================================================
// Tool Definitions
// ============================================================================

export const listComments: ToolDefinition<ListCommentsArgs> = {
  name: 'list_comments',
  mode: 'core',
  description: 'List comments on a work item. Returns { items, total, offset, limit, hasMore }.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      offset: { type: 'number', description: 'Skip first N items (default: 0)', minimum: 0 },
      limit: { type: 'number', description: 'Max items to return (default: 50, max: 200)', minimum: 1, maximum: 200 },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    const response = await ctx.httpRequest<APIResponse<HacknPlanComment>>(
      `/projects/${args.projectId}/workitems/${args.workItemId}/comments`
    );
    const data = Array.isArray(response) ? response : (response.items || []);
    return ctx.paginateResults(data, args.offset, args.limit);
  },
};

export const addComment: ToolDefinition<AddCommentArgs> = {
  name: 'add_comment',
  description: 'Add a comment to a work item',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      text: { type: 'string', description: 'Comment text (supports markdown)' },
    },
    required: ['workItemId', 'text'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Validate input before API call
    const validation = validateCommentCreate(args);
    assertValid(validation, 'add_comment');

    // API expects plain string body, not JSON object
    return ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/comments`,
      'POST',
      args.text
    );
  },
};

export const updateComment: ToolDefinition<UpdateCommentArgs> = {
  name: 'update_comment',
  description: 'Update a comment',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      commentId: { type: 'number', description: 'The comment ID' },
      text: { type: 'string', description: 'New comment text' },
    },
    required: ['workItemId', 'commentId', 'text'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // API expects plain string body, not JSON object
    return ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/comments/${args.commentId}`,
      'PUT',
      args.text
    );
  },
};

export const deleteComment: ToolDefinition<DeleteCommentArgs> = {
  name: 'delete_comment',
  description: 'Delete a comment',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      workItemId: { type: 'number', description: 'The work item ID' },
      commentId: { type: 'number', description: 'The comment ID' },
    },
    required: ['workItemId', 'commentId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry
    return ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${args.workItemId}/comments/${args.commentId}`,
      'DELETE'
    );
  },
};

// ============================================================================
// Array-Based Comment Update/Delete Tools
// ============================================================================

interface UpdateCommentsArgs {
  projectId?: number;
  items: Array<{
    workItemId: number;
    commentId: number;
    text: string;
  }>;
}

interface DeleteCommentsArgs {
  projectId?: number;
  items: Array<{
    workItemId: number;
    commentId: number;
  }>;
}

/**
 * Update multiple comments in a single call (array-based).
 */
export const updateComments: ToolDefinition<UpdateCommentsArgs> = {
  name: 'update_comments',
  description: 'Update one or more comments (array-based). Each item updates a comment with new text.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Array of comments to update (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            commentId: { type: 'number', description: 'The comment ID' },
            text: { type: 'string', description: 'New comment text' },
          },
          required: ['workItemId', 'commentId', 'text'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const internalCtx = toInternalContext(ctx);
    const projectId = args.projectId ?? ctx.defaultProjectId;
    if (!projectId) {
      throw new Error('projectId is required (provide explicitly or set HACKNPLAN_DEFAULT_PROJECT)');
    }

    const results = await batchInternalOperation(
      args.items,
      (item) => updateSingleComment({ projectId, ...item }, internalCtx)
    );

    return {
      items: results.items,
      total: results.total,
      successful: results.successful,
      failed: results.failed,
      errors: results.errors,
      warnings: results.warnings,
    };
  },
};

/**
 * Delete multiple comments in a single call (array-based).
 */
export const deleteComments: ToolDefinition<DeleteCommentsArgs> = {
  name: 'delete_comments',
  description: 'Delete one or more comments (array-based). Each item removes a comment from a work item.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'number', description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)' },
      items: {
        type: 'array',
        description: 'Array of comments to delete (1-100 items)',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID' },
            commentId: { type: 'number', description: 'The comment ID' },
          },
          required: ['workItemId', 'commentId'],
        },
      },
    },
    required: ['items'],
  },
  handler: async (args, ctx) => {
    const internalCtx = toInternalContext(ctx);
    const projectId = args.projectId ?? ctx.defaultProjectId;
    if (!projectId) {
      throw new Error('projectId is required (provide explicitly or set HACKNPLAN_DEFAULT_PROJECT)');
    }

    const results = await batchInternalOperation(
      args.items,
      (item) => deleteSingleComment({ projectId, ...item }, internalCtx)
    );

    return {
      items: results.items,
      total: results.total,
      successful: results.successful,
      failed: results.failed,
      errors: results.errors,
      warnings: results.warnings,
    };
  },
};

// ============================================================================
// Array-Based Tools
// ============================================================================

/**
 * Single comment definition for array-based creation.
 */
interface AddCommentsItem {
  workItemId: number;
  text: string;
}

/**
 * Arguments for array-based comment addition.
 */
interface AddCommentsArgs {
  projectId?: number;
  comments: AddCommentsItem[];
}

/**
 * Result of array-based comment addition.
 */
interface AddCommentsResult {
  items: (CommentResult | null)[];
  total: number;
  successful: number;
  failed: number;
  errors: Array<{
    index: number;
    error: string;
    item?: AddCommentsItem;
  }>;
  warnings: string[];
}

/**
 * Array-based comment addition tool.
 *
 * Unified replacement for both add_comment (single) and batch comment operations.
 * Uses internal operations with parallel processing for optimal performance.
 */
export const addComments: ToolDefinition<AddCommentsArgs> = {
  name: 'add_comments',
  description:
    'Add one or more comments to work items (array-based). Single-item and batch calls ' +
    'use the same interface. Returns unified response with items array, counts, and per-item errors.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
      comments: {
        type: 'array',
        description: 'Array of comments to add (1-100 items)',
        items: {
          type: 'object',
          properties: {
            workItemId: { type: 'number', description: 'The work item ID to add comment to' },
            text: { type: 'string', description: 'Comment text (supports markdown)' },
          },
          required: ['workItemId', 'text'],
        },
        minItems: 1,
        maxItems: 100,
      },
    },
    required: ['comments'],
  },
  handler: async (args, ctx): Promise<AddCommentsResult> => {
    // projectId auto-resolved by registry

    // Validate comments array bounds
    if (!args.comments || args.comments.length === 0) {
      throw new Error('comments array is required and must contain at least 1 item');
    }
    if (args.comments.length > 100) {
      throw new Error('comments array cannot exceed 100 items');
    }

    // Convert ToolContext to InternalContext for internal operations
    const internalCtx = toInternalContext(ctx);

    // Map items to internal operation format and execute in parallel
    const batchResult = await batchInternalOperation<InternalAddCommentArgs, CommentResult>(
      args.comments.map((comment) => ({
        projectId: args.projectId!,
        workItemId: comment.workItemId,
        text: comment.text,
      })),
      (internalArgs) => addSingleComment(internalArgs, internalCtx)
    );

    // Build unified response with per-item errors including original item data
    const errors = batchResult.errors.map((err) => ({
      index: err.index,
      error: err.error,
      item: args.comments[err.index],
    }));

    // Use ResponseBuilder if available for structured output
    if (ctx.responseBuilder) {
      if (batchResult.successful > 0) {
        ctx.responseBuilder.info(
          `Added ${batchResult.successful} of ${batchResult.total} comment(s)`
        );
      }
      if (batchResult.failed > 0) {
        ctx.responseBuilder.error(
          `Failed to add ${batchResult.failed} comment(s)`
        );
        errors.forEach((err) => {
          ctx.responseBuilder!.error(`  [${err.index}] work item #${err.item?.workItemId}: ${err.error}`);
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

// ============================================================================
// Registry Export
// ============================================================================

export const commentTools: ToolDefinition[] = [
  listComments,
  // Array-based operations (v7.2.0+)
  addComments,      // Replaces: addComment
  updateComments,   // Replaces: updateComment (Phase 2)
  deleteComments,   // Replaces: deleteComment (Phase 2)
];
