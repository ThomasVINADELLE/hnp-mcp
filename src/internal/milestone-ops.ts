/**
 * Internal milestone operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for creating milestones and can be used by
 * both singular tool handlers and batch operations.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';
import { validateMilestoneCreate, assertValid } from '../utils/validation.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for creating a milestone via internal operation.
 */
export interface CreateMilestoneArgs {
  projectId: number;
  name: string;
  description?: string;
  dueDate?: string;
}

/**
 * Result of creating a milestone.
 */
export interface MilestoneResult {
  milestoneId: number;
  name: string;
  description?: string;
  dueDate?: string;
  isClosed?: boolean;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Creates a single milestone in a project.
 *
 * This is the internal implementation used by both create_milestone tool
 * and create_milestones array-based tool.
 *
 * @param args - Milestone creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created milestone data
 *
 * @example
 * ```typescript
 * const result = await createSingleMilestone({
 *   projectId: 123,
 *   name: 'v1.0 Release',
 *   dueDate: '2025-03-01',
 * }, ctx);
 *
 * console.log(result.data.milestoneId);
 * ```
 */
export async function createSingleMilestone(
  args: CreateMilestoneArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<MilestoneResult>> {
  // Validate input before API call
  const validation = validateMilestoneCreate(args);
  assertValid(validation, 'create_milestone');

  // Build request body
  const body: Record<string, unknown> = { name: args.name };
  if (args.description) body.description = args.description;
  if (args.dueDate) body.dueDate = args.dueDate;

  // Create the milestone
  const result = await ctx.httpRequest<MilestoneResult>(
    `/projects/${args.projectId}/milestones`,
    'POST',
    body
  );

  // Invalidate cache for milestones list
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Arguments for updating a milestone via internal operation.
 */
export interface UpdateMilestoneArgs {
  projectId: number;
  milestoneId: number;
  name?: string;
  description?: string;
  dueDate?: string;
}

/**
 * Updates a single milestone in a project.
 *
 * @param args - Milestone update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated milestone data
 */
export async function updateSingleMilestone(
  args: UpdateMilestoneArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<MilestoneResult>> {
  // Build request body with only provided fields
  const body: Record<string, unknown> = {};
  if (args.name !== undefined) body.name = args.name;
  if (args.description !== undefined) body.description = args.description;
  if (args.dueDate !== undefined) body.dueDate = args.dueDate;

  // Update the milestone
  const result = await ctx.httpRequest<MilestoneResult>(
    `/projects/${args.projectId}/milestones/${args.milestoneId}`,
    'PATCH',
    body
  );

  // Invalidate cache for milestones list and specific milestone
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones`);
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones/${args.milestoneId}`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Arguments for deleting/closing/reopening a milestone via internal operation.
 */
export interface MilestoneIdArgs {
  projectId: number;
  milestoneId: number;
}

/**
 * Deletes a single milestone from a project.
 *
 * @param args - Milestone deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns null (204 response)
 */
export async function deleteSingleMilestone(
  args: MilestoneIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // Delete the milestone
  await ctx.httpRequest<null>(
    `/projects/${args.projectId}/milestones/${args.milestoneId}`,
    'DELETE'
  );

  // Invalidate cache for milestones list and specific milestone
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones`);
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones/${args.milestoneId}`);

  return {
    data: null,
    warnings: [],
  };
}

/**
 * Closes a single milestone in a project.
 *
 * @param args - Milestone closure arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Closed milestone data
 */
export async function closeSingleMilestone(
  args: MilestoneIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<MilestoneResult>> {
  // Close the milestone
  const result = await ctx.httpRequest<MilestoneResult>(
    `/projects/${args.projectId}/milestones/${args.milestoneId}/closure`,
    'POST',
    {}
  );

  // Invalidate cache for milestones list and specific milestone
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones`);
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones/${args.milestoneId}`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Reopens a closed milestone in a project.
 *
 * @param args - Milestone reopening arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Reopened milestone data
 */
export async function reopenSingleMilestone(
  args: MilestoneIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<MilestoneResult>> {
  // Reopen the milestone
  const result = await ctx.httpRequest<MilestoneResult>(
    `/projects/${args.projectId}/milestones/${args.milestoneId}/closure`,
    'DELETE'
  );

  // Invalidate cache for milestones list and specific milestone
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones`);
  ctx.cache.invalidate(`/projects/${args.projectId}/milestones/${args.milestoneId}`);

  return {
    data: result,
    warnings: [],
  };
}
