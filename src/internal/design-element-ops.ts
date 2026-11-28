/**
 * Internal design element operations.
 *
 * Handles both design element types and design elements themselves.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';
import { validateDesignElementCreate, assertValid } from '../utils/validation.js';

// ============================================================================
// Type Definitions - Design Element Types
// ============================================================================

/**
 * Arguments for creating a design element type via internal operation.
 */
export interface CreateDesignElementTypeArgs {
  projectId: number;
  name: string;
  icon?: string;
  color?: string;
}

/**
 * Result of creating a design element type.
 */
export interface DesignElementTypeResult {
  designElementTypeId: number;
  name: string;
  icon?: string;
  color?: string;
}

// ============================================================================
// Type Definitions - Design Elements
// ============================================================================

/**
 * Arguments for creating a design element via internal operation.
 */
export interface CreateDesignElementArgs {
  projectId: number;
  typeId: number;
  name: string;
  description?: string;
  parentId?: number;
}

/**
 * Arguments for updating a design element via internal operation.
 */
export interface UpdateDesignElementArgs {
  projectId: number;
  designElementId: number;
  name?: string;
  description?: string;
  parentId?: number;
}

/**
 * Arguments for deleting a design element via internal operation.
 */
export interface DesignElementIdArgs {
  projectId: number;
  designElementId: number;
}

/**
 * Result of creating/updating a design element.
 */
export interface DesignElementResult {
  designElementId: number;
  name: string;
  description?: string;
  typeId?: number;
}

// ============================================================================
// Internal Operations - Design Element Types
// ============================================================================

/**
 * Creates a single design element type.
 *
 * @param args - Design element type creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created design element type data
 */
export async function createSingleDesignElementType(
  args: CreateDesignElementTypeArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<DesignElementTypeResult>> {
  // Build request body
  const body: Record<string, unknown> = { name: args.name };
  if (args.icon) body.icon = args.icon;
  if (args.color) body.color = args.color;

  // Create the design element type
  const result = await ctx.httpRequest<DesignElementTypeResult>(
    `/projects/${args.projectId}/designelementtypes`,
    'POST',
    body
  );

  // Invalidate cache for design element types list
  ctx.cache.invalidate(`/projects/${args.projectId}/designelementtypes`);

  return {
    data: result,
    warnings: [],
  };
}

// ============================================================================
// Internal Operations - Design Elements
// ============================================================================

/**
 * Creates a single design element (game design doc entry).
 *
 * @param args - Design element creation arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Created design element data
 */
export async function createSingleDesignElement(
  args: CreateDesignElementArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<DesignElementResult>> {
  // Validate input before API call
  const validation = validateDesignElementCreate(args);
  assertValid(validation, 'create_design_element');

  // API expects designElementTypeId, not typeId
  const body: Record<string, unknown> = {
    designElementTypeId: args.typeId,
    name: args.name,
  };
  if (args.description) body.description = args.description;
  if (args.parentId !== undefined) body.parentId = args.parentId;

  // Create the design element
  const result = await ctx.httpRequest<DesignElementResult>(
    `/projects/${args.projectId}/designelements`,
    'POST',
    body
  );

  // Invalidate cache for design elements list
  ctx.cache.invalidate(`/projects/${args.projectId}/designelements`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Updates a single design element.
 *
 * @param args - Design element update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated design element data
 */
export async function updateSingleDesignElement(
  args: UpdateDesignElementArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<DesignElementResult>> {
  // Build request body with only provided fields
  const body: Record<string, unknown> = {};
  if (args.name !== undefined) body.name = args.name;
  if (args.description !== undefined) body.description = args.description;
  if (args.parentId !== undefined) body.parentId = args.parentId;

  // Update the design element
  const result = await ctx.httpRequest<DesignElementResult>(
    `/projects/${args.projectId}/designelements/${args.designElementId}`,
    'PATCH',
    body
  );

  // Invalidate cache for design elements list and specific element
  ctx.cache.invalidate(`/projects/${args.projectId}/designelements`);
  ctx.cache.invalidate(`/projects/${args.projectId}/designelements/${args.designElementId}`);

  return {
    data: result,
    warnings: [],
  };
}

/**
 * Deletes a single design element.
 *
 * @param args - Design element deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns null (204 response)
 */
export async function deleteSingleDesignElement(
  args: DesignElementIdArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<null>> {
  // The API rejects a DELETE without its deleteDesignElementValues body; linked work items are always kept
  await ctx.httpRequest<null>(
    `/projects/${args.projectId}/designelements/${args.designElementId}`,
    'DELETE',
    { deleteWorkItems: false }
  );

  // Invalidate cache for design elements list and specific element
  ctx.cache.invalidate(`/projects/${args.projectId}/designelements`);
  ctx.cache.invalidate(`/projects/${args.projectId}/designelements/${args.designElementId}`);

  return {
    data: null,
    warnings: [],
  };
}
