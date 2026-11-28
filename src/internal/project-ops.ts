/**
 * Internal project operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for project operations and can be used by
 * both singular tool handlers and batch operations.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';
import { validateProjectCreate, assertValid } from '../utils/validation.js';
import type { HacknPlanProject } from '../types/hacknplan.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for creating a project via internal operation.
 */
export interface CreateProjectArgs {
  name: string;
  description?: string;
}

/**
 * Arguments for updating a project via internal operation.
 */
export interface UpdateProjectArgs {
  projectId: number;
  name?: string;
  description?: string;
}

/**
 * Arguments for deleting/closing/reopening a project via internal operation.
 */
export interface ProjectIdArgs {
  projectId: number;
}

/**
 * Result of project operations.
 */
export interface ProjectResult {
  projectId: number;
  name: string;
  description?: string;
  isClosed?: boolean;
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Creates a single project.
 *
 * @param args - Project creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created project data
 */
export async function createSingleProject(
  args: CreateProjectArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<ProjectResult>> {
  // Validate input before API call
  const validation = validateProjectCreate(args);
  assertValid(validation, 'create_project');

  // HacknPlan API requires full project structure with defaults
  const body: any = {
    workspaceId: 0,
    name: args.name,
    description: args.description || '',
    costMetric: 'hours',
    hoursPerDay: 8,
    moduleConfig: {
      workItems: true,
      workItemCategories: true,
      workItemDates: true,
      workItemCosts: true,
      workItemSubTasks: true,
      workItemDependencies: true,
      workItemAttachments: true,
      workItemComments: true,
      workItemTags: true,
      gameDesignModel: true,
      gameDesignModelTypes: true,
      gameDesignModelDates: true,
      gameDesignModelAttachments: true,
      gameDesignModelComments: true,
      calendar: true,
      burndownChart: true,
      ganttChart: true,
      metrics: false,
      activity: true,
      notifications: true,
      forceWorkItemDesignElement: false,
      forceWorkItemBoard: false,
      forceWorkItemEstimatedCost: false,
      forceWorkItemDueDate: false,
      forceWorkItemDescription: false,
      forceWorkItemUser: false,
      forceWorkItemTag: false
    }
  };

  // Create the project
  const result = await ctx.httpRequest<HacknPlanProject>('/projects', 'POST', body);

  // Invalidate cache for projects list
  ctx.cache.invalidate('/projects');

  return {
    data: {
      projectId: result.projectId,
      name: result.name,
      description: result.description,
      isClosed: result.isClosed,
    },
    warnings: [],
  };
}

/**
 * Updates a single project.
 *
 * @param args - Project update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated project data
 */
export async function updateSingleProject(
  args: UpdateProjectArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<ProjectResult>> {
  // Build request body with only provided fields
  const body: { name?: string; description?: string } = {};
  if (args.name !== undefined) body.name = args.name;
  if (args.description !== undefined) body.description = args.description;

  // Update the project
  const result = await ctx.httpRequest<HacknPlanProject>(
    `/projects/${args.projectId}`,
    'PATCH',
    body
  );

  // Invalidate cache for projects list (name changes affect lookups)
  if (args.name) {
    ctx.cache.invalidate('/projects');
  }
  ctx.cache.invalidate(`/projects/${args.projectId}`);

  return {
    data: {
      projectId: result.projectId,
      name: result.name,
      description: result.description,
      isClosed: result.isClosed,
    },
    warnings: [],
  };
}

/**
 * Deletes a single project.
 *
 * @param args - Project deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns null (success indicator)
 */
export async function deleteSingleProject(
  args: ProjectIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // Delete the project
  await ctx.httpRequest<{ success: boolean }>(
    `/projects/${args.projectId}`,
    'DELETE'
  );

  // Invalidate cache for projects list and specific project
  ctx.cache.invalidate('/projects');
  ctx.cache.invalidate(`/projects/${args.projectId}`);

  return {
    data: null,
    warnings: [],
  };
}

/**
 * Closes a single project.
 *
 * @param args - Project closure arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Success indicator
 */
export async function closeSingleProject(
  args: ProjectIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // Close the project
  await ctx.httpRequest<{ success: boolean }>(
    `/projects/${args.projectId}/closure`,
    'POST'
  );

  // Invalidate cache for projects list and specific project
  ctx.cache.invalidate('/projects');
  ctx.cache.invalidate(`/projects/${args.projectId}`);

  return {
    data: null,
    warnings: [],
  };
}

/**
 * Reopens a closed project.
 *
 * @param args - Project reopening arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Success indicator
 */
export async function reopenSingleProject(
  args: ProjectIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // Reopen the project
  await ctx.httpRequest<{ success: boolean }>(
    `/projects/${args.projectId}/closure`,
    'DELETE'
  );

  // Invalidate cache for projects list and specific project
  ctx.cache.invalidate('/projects');
  ctx.cache.invalidate(`/projects/${args.projectId}`);

  return {
    data: null,
    warnings: [],
  };
}
