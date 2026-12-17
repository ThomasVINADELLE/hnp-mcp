/**
 * Internal work item operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for creating, updating, and deleting work items,
 * and can be used by both singular tool handlers and batch operations.
 *
 * Key design principles:
 * - Accept InternalContext (not full ToolContext)
 * - Return raw data with warnings (no ResponseBuilder)
 * - Handle all resolution logic (category, importance, tags)
 * - Handle cache invalidation
 * - Validate inputs before API calls
 */

import type { HacknPlanWorkItem, HacknPlanTag } from '../types/hacknplan.js';
import type {
  InternalContext,
  InternalOperationResult,
  CreateWorkItemArgs,
  UpdateWorkItemArgs,
  UpdateWorkItemExtendedArgs,
  DeleteWorkItemArgs,
  DeleteWorkItemResult,
} from './types.js';
import {
  validateWorkItemCreate,
  validateWorkItemUpdate,
  validateWorkItemUpdateExtended,
  assertValid,
} from '../utils/validation.js';
import {
  getOrCreateRecoveryCache,
  saveRecoveryCacheToDisk,
} from '../cache/recovery-cache.js';

/**
 * Creates a single work item with full resolution and validation.
 *
 * This is the internal implementation used by both create_work_item tool
 * and batch_create_work_items. All resolution logic (category names to IDs,
 * importance level names to IDs, tag names to IDs) is handled here.
 *
 * @param args - Work item creation arguments
 * @param ctx - Internal context with HTTP, cache, and resolution services
 * @returns Created work item with any warnings from tag resolution
 *
 * @example
 * ```typescript
 * const result = await createSingleWorkItem({
 *   projectId: 123,
 *   title: 'Implement feature X',
 *   categoryId: 'programming',  // Resolved to numeric ID
 *   tagIds: ['vulkan', 'performance'],  // Resolved with warnings for unknown
 * }, ctx);
 *
 * console.log(result.data.workItemId);
 * result.warnings.forEach(w => console.warn(w));
 * ```
 */
export async function createSingleWorkItem(
  args: CreateWorkItemArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<HacknPlanWorkItem>> {
  // Validate input before API call
  const validation = validateWorkItemCreate(args);
  assertValid(validation, 'create_work_item');

  const warnings: string[] = [];

  // Resolve category name to ID
  const categoryId = await ctx.resolveCategoryId(args.projectId, args.categoryId);

  // Resolve importance level name to ID; when omitted, the project's default level (not id 1, which can be "Urgent")
  const importanceLevelId = await ctx.resolveImportanceLevelId(args.projectId, args.importanceLevelId);

  // Resolve tags with graceful handling of unknown tags
  let tagIds: number[] | undefined = undefined;
  if (args.tagIds && args.tagIds.length > 0) {
    const tagResult = await ctx.resolveTagIdsWithWarnings(args.projectId, args.tagIds);
    tagIds = tagResult.validIds.length > 0 ? tagResult.validIds : undefined;
    warnings.push(...tagResult.warnings);
  }

  // Build request body - required fields per Swagger: title, isStory, estimatedCost, importanceLevelId
  const body: Record<string, unknown> = {
    title: args.title,
    categoryId,
    isStory: args.isStory || false,
    estimatedCost: args.estimatedCost || 0,
    importanceLevelId,
  };

  // Optional fields
  if (args.description) body.description = args.description;
  if (args.boardId) body.boardId = args.boardId;
  if (args.stageId) body.stageId = args.stageId;
  if (args.milestoneId) body.milestoneId = args.milestoneId;
  if (args.assignedUserIds) body.assignedUserIds = args.assignedUserIds;
  if (tagIds) body.tagIds = tagIds;
  // The API write bodies name the parent story "parentId"; "parentStoryId" only exists in responses.
  if (args.parentStoryId) body.parentId = args.parentStoryId;
  if (args.designElementId) body.designElementId = args.designElementId;

  // Create the work item
  const createdItem = await ctx.httpRequest<HacknPlanWorkItem>(
    `/projects/${args.projectId}/workitems`,
    'POST',
    body
  );

  // Invalidate cache for work items list
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

  return {
    data: createdItem,
    warnings,
  };
}

/**
 * Updates a single work item with validation.
 *
 * This is the internal implementation used by both update_work_item tool
 * and batch_update_work_items.
 *
 * Note: Tags cannot be modified via PATCH. Use set_work_item_tags or
 * add/remove_work_item_tag tools instead.
 *
 * @param args - Work item update arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Updated work item
 *
 * @example
 * ```typescript
 * const result = await updateSingleWorkItem({
 *   projectId: 123,
 *   workItemId: 456,
 *   title: 'Updated title',
 *   isCompleted: true,
 * }, ctx);
 *
 * console.log(result.data.title);
 * ```
 */
export async function updateSingleWorkItem(
  args: UpdateWorkItemArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<HacknPlanWorkItem>> {
  // Validate input before API call
  const validation = validateWorkItemUpdate(args);
  assertValid(validation, 'update_work_item');

  // Build request body with only provided fields
  const body: Record<string, unknown> = {};
  if (args.title !== undefined) body.title = args.title;
  if (args.description !== undefined) body.description = args.description;
  if (args.stageId !== undefined) body.stageId = args.stageId;
  if (args.boardId !== undefined) body.boardId = args.boardId;
  if (args.milestoneId !== undefined) body.milestoneId = args.milestoneId;
  if (args.importanceLevelId !== undefined) body.importanceLevelId = args.importanceLevelId;
  if (args.estimatedCost !== undefined) body.estimatedCost = args.estimatedCost;
  if (args.isCompleted !== undefined) body.isCompleted = args.isCompleted;
  // Note: tagIds not supported in PATCH - use set_work_item_tags or add/remove_work_item_tag

  // Update the work item
  const updatedItem = await ctx.httpRequest<HacknPlanWorkItem>(
    `/projects/${args.projectId}/workitems/${args.workItemId}`,
    'PATCH',
    body
  );

  // Invalidate cache for work items
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

  return {
    data: updatedItem,
    warnings: [],
  };
}

/**
 * Updates a single work item with extended operations including auto-create tags.
 *
 * This is the internal implementation used by update_work_items tool.
 * Supports all basic update fields plus:
 * - Auto-create tags when string names are provided
 * - Name resolution for categoryId and importanceLevelId
 * - Setter operations: assignedUserIds, parentStoryId, designElementId
 *
 * The update is performed in phases:
 * 1. Resolve/create tags (if tagIds provided)
 * 2. PATCH basic fields (title, description, stage, board, milestone, etc.)
 * 3. Apply setter operations (tags, assignments, parent, design element)
 *
 * @param args - Extended work item update arguments
 * @param ctx - Internal context with HTTP, cache, and resolution services
 * @returns Updated work item with any warnings from tag auto-creation
 *
 * @example
 * ```typescript
 * const result = await updateSingleWorkItemExtended({
 *   projectId: 123,
 *   workItemId: 456,
 *   title: 'Updated title',
 *   tagIds: ['vulkan', 'new-tag-name'],  // Auto-creates 'new-tag-name'
 *   assignedUserIds: [1, 2],
 * }, ctx);
 *
 * result.warnings.forEach(w => console.warn(w));  // "Auto-created tag: new-tag-name"
 * ```
 */
export async function updateSingleWorkItemExtended(
  args: UpdateWorkItemExtendedArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<HacknPlanWorkItem>> {
  // Validate input before API call
  const validation = validateWorkItemUpdateExtended(args);
  assertValid(validation, 'update_work_items');

  const warnings: string[] = [];

  // Phase 1: Resolve tags with auto-create
  let resolvedTagIds: number[] | undefined = undefined;
  // An empty array is valid: it clears every tag of the work item
  if (args.tagIds !== undefined) {
    resolvedTagIds = await resolveTagIdsWithAutoCreate(
      args.projectId,
      args.tagIds,
      ctx,
      warnings
    );
  }

  // Resolve categoryId if provided as string
  let resolvedCategoryId: number | undefined = undefined;
  if (args.categoryId !== undefined) {
    resolvedCategoryId = await ctx.resolveCategoryId(args.projectId, args.categoryId);
  }

  // Resolve importanceLevelId if provided as string
  let resolvedImportanceLevelId: number | undefined = undefined;
  if (args.importanceLevelId !== undefined) {
    resolvedImportanceLevelId = await ctx.resolveImportanceLevelId(
      args.projectId,
      args.importanceLevelId
    );
  }

  // Phase 2: Build PATCH body with basic fields
  const body: Record<string, unknown> = {};
  if (args.title !== undefined) body.title = args.title;
  if (args.description !== undefined) body.description = args.description;
  if (args.stageId !== undefined) body.stageId = args.stageId;
  if (args.boardId !== undefined) body.boardId = args.boardId;
  if (args.milestoneId !== undefined) body.milestoneId = args.milestoneId;
  if (args.estimatedCost !== undefined) body.estimatedCost = args.estimatedCost;
  if (args.isCompleted !== undefined) body.isCompleted = args.isCompleted;
  if (resolvedCategoryId !== undefined) body.categoryId = resolvedCategoryId;
  if (resolvedImportanceLevelId !== undefined) body.importanceLevelId = resolvedImportanceLevelId;
  // Parent and design element can be set via PATCH
  // The API write bodies name the parent story "parentId"; "parentStoryId" only exists in responses.
  if (args.parentStoryId !== undefined) body.parentId = args.parentStoryId;
  // A null design element is a removal, handled by the PUT below since PATCH ignores null
  const removeDesignElement = args.removeDesignElement === true || args.designElementId === null;
  if (args.designElementId !== undefined && args.designElementId !== null) body.designElementId = args.designElementId;

  // Apply PATCH if there are fields to update
  if (Object.keys(body).length > 0) {
    await ctx.httpRequest<HacknPlanWorkItem>(
      `/projects/${args.projectId}/workitems/${args.workItemId}`,
      'PATCH',
      body
    );
  }

  // Phase 2b: Clear the board and/or the parent story. PATCH ignores null, but PUT replaces every field
  // and sets the omitted optional ones to null, so re-send the current state minus the cleared fields.
  if (args.removeFromBoard === true || args.removeParentStory === true || removeDesignElement) {
    await clearWorkItemFieldsWithPut(args.projectId, args.workItemId, args.removeFromBoard === true, args.removeParentStory === true, removeDesignElement, ctx);
  }

  // Phase 3: Apply setter operations that require separate API calls

  // Handle tags (cannot be done via PATCH)
  if (resolvedTagIds !== undefined) {
    await setWorkItemTagsInternal(args.projectId, args.workItemId, resolvedTagIds, ctx);
  }

  // Handle user assignments
  if (args.assignedUserIds !== undefined) {
    await setWorkItemAssignmentsInternal(
      args.projectId,
      args.workItemId,
      args.assignedUserIds,
      ctx
    );
  }

  // Fetch the final work item state
  const updatedItem = await ctx.httpRequest<HacknPlanWorkItem>(
    `/projects/${args.projectId}/workitems/${args.workItemId}`
  );

  // Invalidate cache for work items
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

  return {
    data: updatedItem,
    warnings,
  };
}

/**
 * Clears the board and/or the parent story of a work item with a full PUT.
 *
 * The API PATCH ignores null values, while PUT replaces every field and sets the omitted
 * optional ones to null. The current state is read first and re-sent, minus the cleared fields.
 */
async function clearWorkItemFieldsWithPut(
  projectId: number,
  workItemId: number,
  removeFromBoard: boolean,
  removeParentStory: boolean,
  removeDesignElement: boolean,
  ctx: InternalContext
): Promise<void> {
  const current = await ctx.httpRequest<Record<string, any>>(
    `/projects/${projectId}/workitems/${workItemId}`
  );

  const body: Record<string, unknown> = {
    title: current.title,
    description: current.description ?? '',
    isStory: current.isStory === true,
    categoryId: current.category?.categoryId,
    estimatedCost: current.estimatedCost ?? 0,
    importanceLevelId: current.importanceLevel?.importanceLevelId,
    stageId: current.stage?.stageId,
    designElementIndex: current.designElementIndex,
  };

  const parentId = current.parentStoryId;
  if (!removeParentStory && parentId != null) body.parentId = parentId;

  const boardId = current.board?.boardId ?? current.boardId;
  if (!removeFromBoard && boardId != null) {
    body.boardId = boardId;
    body.boardIndex = current.boardIndex;
  }

  const designElementId = current.designElement?.designElementId ?? current.designElementId;
  if (!removeDesignElement && designElementId != null) body.designElementId = designElementId;
  if (current.startDate != null) body.startDate = current.startDate;
  if (current.dueDate != null) body.dueDate = current.dueDate;

  await ctx.httpRequest<HacknPlanWorkItem>(
    `/projects/${projectId}/workitems/${workItemId}`,
    'PUT',
    body
  );
}

/**
 * Resolves tag IDs with auto-create for unknown string names.
 *
 * For each tag in the input:
 * - If numeric ID: validates it exists
 * - If string name: looks up by name, creates if not found
 *
 * @param projectId - Project ID
 * @param tagIds - Mixed array of tag IDs (numbers) and names (strings)
 * @param ctx - Internal context
 * @param warnings - Array to append auto-create warnings to
 * @returns Array of resolved numeric tag IDs
 */
async function resolveTagIdsWithAutoCreate(
  projectId: number,
  tagIds: (string | number)[],
  ctx: InternalContext,
  warnings: string[]
): Promise<number[]> {
  // Fetch existing tags for the project
  const existingTags = await ctx.httpRequest<HacknPlanTag[]>(
    `/projects/${projectId}/tags`
  );

  // Build lookup map (case-insensitive)
  const tagMap = new Map<string, number>();
  for (const tag of existingTags) {
    tagMap.set(tag.name.toLowerCase(), tag.tagId);
  }

  // Build set of existing tag IDs for validation
  const existingTagIds = new Set(existingTags.map(t => t.tagId));

  const resolvedIds: number[] = [];

  for (const tag of tagIds) {
    if (typeof tag === 'number') {
      // Validate numeric ID exists
      if (!existingTagIds.has(tag)) {
        throw new Error(`Invalid tag ID: ${tag}. Use list_tags to see valid tag IDs.`);
      }
      resolvedIds.push(tag);
    } else {
      // String name - look up or create
      const lowerName = tag.toLowerCase();
      const existingId = tagMap.get(lowerName);

      if (existingId !== undefined) {
        resolvedIds.push(existingId);
      } else {
        // Auto-create the tag
        const newTag = await ctx.httpRequest<HacknPlanTag>(
          `/projects/${projectId}/tags`,
          'POST',
          // The API requires displayIconOnly on tag creation (request rejected as malformed otherwise).
          { name: tag, displayIconOnly: false }
        );
        resolvedIds.push(newTag.tagId);
        warnings.push(`Auto-created tag: "${tag}" (ID: ${newTag.tagId})`);

        // Update map for subsequent lookups (in case of duplicates in input)
        tagMap.set(lowerName, newTag.tagId);
        existingTagIds.add(newTag.tagId);
      }
    }
  }

  return resolvedIds;
}

/**
 * Sets tags on a work item (replaces existing tags).
 *
 * @param projectId - Project ID
 * @param workItemId - Work item ID
 * @param tagIds - Array of tag IDs to set
 * @param ctx - Internal context
 */
async function setWorkItemTagsInternal(
  projectId: number,
  workItemId: number,
  tagIds: number[],
  ctx: InternalContext
): Promise<void> {
  // Fetch current work item to get existing tags
  const workItem = await ctx.httpRequest<{ tags?: Array<{ tagId: number }> }>(
    `/projects/${projectId}/workitems/${workItemId}`
  );

  // Remove all existing tags in parallel
  if (workItem.tags && workItem.tags.length > 0) {
    await Promise.all(
      workItem.tags.map(tag =>
        ctx.httpRequest(
          `/projects/${projectId}/workitems/${workItemId}/tags/${tag.tagId}`,
          'DELETE'
        )
      )
    );
  }

  // Add all new tags in parallel
  if (tagIds.length > 0) {
    await Promise.all(
      tagIds.map(tagId =>
        ctx.httpRequest(
          `/projects/${projectId}/workitems/${workItemId}/tags`,
          'POST',
          tagId  // Body is plain integer per Swagger spec
        )
      )
    );
  }
}

/**
 * Sets user assignments on a work item (replaces existing assignments).
 *
 * @param projectId - Project ID
 * @param workItemId - Work item ID
 * @param userIds - Array of user IDs to assign
 * @param ctx - Internal context
 */
async function setWorkItemAssignmentsInternal(
  projectId: number,
  workItemId: number,
  userIds: number[],
  ctx: InternalContext
): Promise<void> {
  // Fetch current work item to get existing assignments
  // API returns assignedUsers as [{ projectId, user: { id, username, name }, ... }]
  const workItem = await ctx.httpRequest<{ assignedUsers?: Array<{ user?: { id?: number }; id?: number; userId?: number }> }>(
    `/projects/${projectId}/workitems/${workItemId}`
  );

  // Remove all existing assignments in parallel
  if (workItem.assignedUsers && workItem.assignedUsers.length > 0) {
    await Promise.all(
      workItem.assignedUsers.map(user => {
        const userId = user.user?.id ?? user.id ?? user.userId;
        return ctx.httpRequest(
          `/projects/${projectId}/workitems/${workItemId}/users/${userId}`,
          'DELETE'
        );
      })
    );
  }

  // Add all new assignments in parallel
  if (userIds.length > 0) {
    await Promise.all(
      userIds.map(userId =>
        ctx.httpRequest(
          `/projects/${projectId}/workitems/${workItemId}/users`,
          'POST',
          userId  // Body is plain integer per Swagger spec
        )
      )
    );
  }
}

/**
 * Deletes a single work item with recovery cache support.
 *
 * This is the internal implementation used by both delete_work_item tool
 * and batch deletion operations. It stores the work item data in the
 * recovery cache before deletion for potential recovery.
 *
 * When HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true, this function will
 * throw an error directing users to use the batch deletion flow instead.
 *
 * @param args - Work item deletion arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Deletion result with recovery cache status
 * @throws Error if HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true
 *
 * @example
 * ```typescript
 * const result = await deleteSingleWorkItem({
 *   projectId: 123,
 *   workItemId: 456,
 * }, ctx);
 *
 * console.log(`Deleted: ${result.data.deleted}, Cached: ${result.data.cachedForRecovery}`);
 * ```
 */
export async function deleteSingleWorkItem(
  args: DeleteWorkItemArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<DeleteWorkItemResult>> {
  // Check if 2-step confirmation is required
  const requireConfirmation = process.env.HACKNPLAN_REQUIRE_DELETE_CONFIRMATION === 'true';

  if (requireConfirmation) {
    throw new Error(
      'HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true requires using batch_delete_work_items + confirm_deletion flow. ' +
      'Single-item deletion is disabled for safety. Use batch_delete_work_items with 1 item instead.'
    );
  }

  // Fetch full work item data before deletion (for recovery cache)
  const apiResponse = await ctx.httpRequest<Record<string, unknown>>(
    `/projects/${args.projectId}/workitems/${args.workItemId}`
  );

  // Transform nested API response to flat structure
  const workItem: HacknPlanWorkItem = {
    workItemId: apiResponse.workItemId as number,
    title: apiResponse.title as string,
    description: apiResponse.description as string | undefined,
    categoryId: (apiResponse.category as Record<string, unknown>)?.categoryId as number ??
      apiResponse.categoryId as number,
    stageId: (apiResponse.stage as Record<string, unknown>)?.stageId as number ??
      apiResponse.stageId as number,
    importanceLevelId: (apiResponse.importanceLevel as Record<string, unknown>)?.importanceLevelId as number ??
      apiResponse.importanceLevelId as number,
    estimatedCost: apiResponse.estimatedCost as number,
    isCompleted: apiResponse.isCompleted as boolean ??
      ((apiResponse.stage as Record<string, unknown>)?.stageId === 4),
    assignedUserIds: (apiResponse.assignedUsers as Array<{ user?: { id?: number }; id?: number }>)?.map(u => u.user?.id ?? u.id).filter((id): id is number => id !== undefined) ??
      apiResponse.assignedUserIds as number[] | undefined,
    tagIds: (apiResponse.tags as Array<{ tagId: number }>)?.map(t => t.tagId) ??
      apiResponse.tagIds as number[] | undefined,
    boardId: apiResponse.boardId as number | undefined,
    milestoneId: apiResponse.milestoneId as number | undefined,
    parentStoryId: apiResponse.parentStoryId as number | undefined,
    designElementId: apiResponse.designElementId as number | undefined,
  };

  // Store in recovery cache before deletion
  const recoveryCache = getOrCreateRecoveryCache();
  const token = `single_delete_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

  recoveryCache.store(
    args.projectId,
    workItem,
    token,
    'pending_deletion'
  );

  // Persist to disk (crash protection)
  await saveRecoveryCacheToDisk();

  // Execute deletion
  await ctx.httpRequest(
    `/projects/${args.projectId}/workitems/${args.workItemId}`,
    'DELETE'
  );

  // Update status to 'deleted'
  recoveryCache.updateStatus(args.projectId, args.workItemId, 'deleted');

  // Persist updated status
  await saveRecoveryCacheToDisk();

  // Invalidate cache
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

  return {
    data: {
      workItemId: args.workItemId,
      deleted: true,
      cachedForRecovery: true,
    },
    warnings: [],
  };
}

/**
 * Fetches a work item and transforms it to flat structure for recovery cache.
 *
 * Used by batch deletion to prepare work items for staging.
 *
 * @param projectId - Project ID
 * @param workItemId - Work item ID
 * @param ctx - Internal context
 * @returns Work item in flat structure or null if not found
 */
export async function fetchWorkItemForRecovery(
  projectId: number,
  workItemId: number,
  ctx: InternalContext
): Promise<HacknPlanWorkItem | null> {
  try {
    const apiResponse = await ctx.httpRequest<Record<string, unknown>>(
      `/projects/${projectId}/workitems/${workItemId}`
    );

    return {
      workItemId: apiResponse.workItemId as number,
      title: apiResponse.title as string,
      description: apiResponse.description as string | undefined,
      categoryId: (apiResponse.category as Record<string, unknown>)?.categoryId as number ??
        apiResponse.categoryId as number,
      stageId: (apiResponse.stage as Record<string, unknown>)?.stageId as number ??
        apiResponse.stageId as number,
      importanceLevelId: (apiResponse.importanceLevel as Record<string, unknown>)?.importanceLevelId as number ??
        apiResponse.importanceLevelId as number,
      estimatedCost: apiResponse.estimatedCost as number,
      isCompleted: apiResponse.isCompleted as boolean ??
        ((apiResponse.stage as Record<string, unknown>)?.stageId === 4),
      assignedUserIds: (apiResponse.assignedUsers as Array<{ user?: { id?: number }; id?: number }>)?.map(u => u.user?.id ?? u.id).filter((id): id is number => id !== undefined) ??
        apiResponse.assignedUserIds as number[] | undefined,
      tagIds: (apiResponse.tags as Array<{ tagId: number }>)?.map(t => t.tagId) ??
        apiResponse.tagIds as number[] | undefined,
      boardId: apiResponse.boardId as number | undefined,
      milestoneId: apiResponse.milestoneId as number | undefined,
      parentStoryId: apiResponse.parentStoryId as number | undefined,
      designElementId: apiResponse.designElementId as number | undefined,
    };
  } catch (error) {
    // Item doesn't exist
    return null;
  }
}
