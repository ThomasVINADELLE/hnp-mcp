/**
 * ID enrichment utilities for converting opaque IDs to [id, name] tuples.
 *
 * Provides context-aware ID formatting to make responses more human-readable
 * and help catch errors like working on the wrong project/board.
 */

import type { ToolContext } from '../tools/types.js';
import type { ProjectMetadata } from '../types/hacknplan.js';

/**
 * ID-name tuple type: [id, name | null]
 * Name is null if the ID doesn't resolve to a known entity.
 */
export type IdNameTuple = [number, string | null];

/**
 * Enrichment context - provides access to metadata for name resolution
 */
export interface EnrichmentContext {
  projectId?: number;
  getMetadata?: (projectId: number) => Promise<ProjectMetadata>;
  getProjectName?: (projectId: number) => Promise<string | null>;
  getBoardName?: (projectId: number, boardId: number) => Promise<string | null>;
  getMilestoneName?: (projectId: number, milestoneId: number) => Promise<string | null>;
  getDesignElementName?: (projectId: number, designElementId: number) => Promise<string | null>;
  getWorkItemTitle?: (projectId: number, workItemId: number) => Promise<string | null>;
}

/**
 * Enrich a single ID with its name using metadata cache.
 * Returns [id, name] or [id, null] if name not found.
 */
export async function enrichId(
  id: number | null | undefined,
  type: 'category' | 'stage' | 'importance' | 'user',
  metadata: ProjectMetadata
): Promise<IdNameTuple | null> {
  if (id == null) return null;

  let name: string | null = null;

  switch (type) {
    case 'category':
      name = metadata.categoriesById.get(id)?.name || null;
      break;
    case 'stage':
      name = metadata.stagesById.get(id)?.name || null;
      break;
    case 'importance':
      name = metadata.importanceLevelsById.get(id)?.name || null;
      break;
    case 'user':
      name = metadata.usersById.get(id)?.user.username || null;
      break;
  }

  return [id, name];
}

/**
 * Enrich an array of tag IDs with their names.
 * Returns array of [id, name] tuples.
 */
export async function enrichTagIds(
  tagIds: number[] | null | undefined,
  metadata: ProjectMetadata
): Promise<IdNameTuple[]> {
  if (!tagIds || tagIds.length === 0) return [];

  return tagIds.map(id => {
    const tag = metadata.tagsById.get(id);
    return [id, tag?.name || null];
  });
}

/**
 * Enrich an array of user IDs with their usernames.
 * Returns array of [id, username] tuples.
 */
export async function enrichUserIds(
  userIds: number[] | null | undefined,
  metadata: ProjectMetadata
): Promise<IdNameTuple[]> {
  if (!userIds || userIds.length === 0) return [];

  return userIds.map(id => {
    const user = metadata.usersById.get(id);
    return [id, user?.user.username || null];
  });
}

/**
 * Enrich a project ID with project name.
 * Requires external lookup function.
 */
export async function enrichProjectId(
  projectId: number | null | undefined,
  getProjectName: (id: number) => Promise<string | null>
): Promise<IdNameTuple | null> {
  if (projectId == null) return null;

  const name = await getProjectName(projectId);
  return [projectId, name];
}

/**
 * Enrich a board ID with board name.
 * Requires external lookup function.
 */
export async function enrichBoardId(
  boardId: number | null | undefined,
  projectId: number,
  getBoardName: (projectId: number, boardId: number) => Promise<string | null>
): Promise<IdNameTuple | null> {
  if (boardId == null) return null;

  const name = await getBoardName(projectId, boardId);
  return [boardId, name];
}

/**
 * Enrich a milestone ID with milestone name.
 * Requires external lookup function.
 */
export async function enrichMilestoneId(
  milestoneId: number | null | undefined,
  projectId: number,
  getMilestoneName: (projectId: number, milestoneId: number) => Promise<string | null>
): Promise<IdNameTuple | null> {
  if (milestoneId == null) return null;

  const name = await getMilestoneName(projectId, milestoneId);
  return [milestoneId, name];
}

/**
 * Enrich a design element ID with design element name.
 * Requires external lookup function.
 */
export async function enrichDesignElementId(
  designElementId: number | null | undefined,
  projectId: number,
  getDesignElementName: (projectId: number, designElementId: number) => Promise<string | null>
): Promise<IdNameTuple | null> {
  if (designElementId == null) return null;

  const name = await getDesignElementName(projectId, designElementId);
  return [designElementId, name];
}

/**
 * Enrich a parent story ID with work item title.
 * Requires external lookup function.
 */
export async function enrichParentStoryId(
  parentStoryId: number | null | undefined,
  projectId: number,
  getWorkItemTitle: (projectId: number, workItemId: number) => Promise<string | null>
): Promise<IdNameTuple | null> {
  if (parentStoryId == null) return null;

  const title = await getWorkItemTitle(projectId, parentStoryId);
  return [parentStoryId, title];
}

/**
 * Enrich a work item with all ID-name tuples.
 * Replaces all opaque ID fields with [id, name] tuples.
 */
export async function enrichWorkItem(
  item: any,
  ctx: ToolContext
): Promise<any> {
  const projectId = item.projectId || ctx.defaultProjectId;
  if (!projectId) return item;

  // Get metadata for the project
  const metadata = await ctx.getMetadata(projectId) as ProjectMetadata;

  // Build enriched work item
  const enriched: any = {
    workItemId: item.workItemId,
    title: item.title,
  };

  // Enrich all ID fields
  if (projectId != null) {
    const projectName = await getProjectNameFromCache(ctx, projectId);
    enriched.project = [projectId, projectName];
  }

  if (item.categoryId != null) {
    enriched.category = await enrichId(item.categoryId, 'category', metadata);
  }

  if (item.stageId != null) {
    enriched.stage = await enrichId(item.stageId, 'stage', metadata);
  }

  if (item.importanceLevelId != null) {
    enriched.importance = await enrichId(item.importanceLevelId, 'importance', metadata);
  }

  if (item.boardId != null) {
    const boardName = await getBoardNameFromCache(ctx, projectId, item.boardId);
    enriched.board = [item.boardId, boardName];
  }

  if (item.milestoneId != null) {
    const milestoneName = await getMilestoneNameFromCache(ctx, projectId, item.milestoneId);
    enriched.milestone = [item.milestoneId, milestoneName];
  }

  if (item.designElementId != null) {
    const designElementName = await getDesignElementNameFromCache(ctx, projectId, item.designElementId);
    enriched.designElement = [item.designElementId, designElementName];
  }

  if (item.parentStoryId != null) {
    const parentTitle = await getWorkItemTitleFromCache(ctx, projectId, item.parentStoryId);
    enriched.parentStory = [item.parentStoryId, parentTitle];
  }

  if (item.tagIds && item.tagIds.length > 0) {
    enriched.tags = await enrichTagIds(item.tagIds, metadata);
  }

  if (item.assignedUserIds && item.assignedUserIds.length > 0) {
    enriched.assignedUsers = await enrichUserIds(item.assignedUserIds, metadata);
  }

  // Include non-ID fields
  if (item.description != null) enriched.description = item.description;
  if (item.estimatedCost != null) enriched.estimatedCost = item.estimatedCost;
  if (item.isCompleted != null) enriched.isCompleted = item.isCompleted;

  return enriched;
}

/**
 * Enrich a board with ID-name tuples.
 */
export async function enrichBoard(
  board: any,
  ctx: ToolContext
): Promise<any> {
  const enriched: any = {
    boardId: board.boardId,
    name: board.name,
  };

  // Add project reference
  const projectId = board.projectId || ctx.defaultProjectId;
  if (projectId != null) {
    const projectName = await getProjectNameFromCache(ctx, projectId);
    enriched.project = [projectId, projectName];
  }

  // Include other fields
  if (board.description != null) enriched.description = board.description;
  if (board.startDate != null) enriched.startDate = board.startDate;
  if (board.endDate != null) enriched.endDate = board.endDate;
  if (board.isClosed != null) enriched.isClosed = board.isClosed;
  if (board.workItemCount != null) enriched.workItemCount = board.workItemCount;

  return enriched;
}

/**
 * Enrich a project (no external IDs to enrich, but keeps consistent pattern).
 */
export function enrichProject(project: any): any {
  return {
    project: [project.projectId, project.name],
    isClosed: project.isClosed,
  };
}

// ============================================================================
// Cache Lookup Helpers
// ============================================================================

/**
 * Get project name from cache (via project list).
 */
async function getProjectNameFromCache(
  ctx: ToolContext,
  projectId: number
): Promise<string | null> {
  try {
    // Check cache for project list
    const projects = ctx.cache.get<any[]>('projects');
    if (projects) {
      const project = projects.find((p: any) => p.projectId === projectId);
      if (project) return project.name;
    }

    // Fallback: fetch from API
    const project = await ctx.httpRequest<any>(`/projects/${projectId}`);
    return project.name || null;
  } catch {
    return null;
  }
}

/**
 * Get board name from cache/API.
 */
async function getBoardNameFromCache(
  ctx: ToolContext,
  projectId: number,
  boardId: number
): Promise<string | null> {
  try {
    const board = await ctx.httpRequest<any>(`/projects/${projectId}/boards/${boardId}`);
    return board.name || null;
  } catch {
    return null;
  }
}

/**
 * Get milestone name from cache/API.
 */
async function getMilestoneNameFromCache(
  ctx: ToolContext,
  projectId: number,
  milestoneId: number
): Promise<string | null> {
  try {
    const milestone = await ctx.httpRequest<any>(`/projects/${projectId}/milestones/${milestoneId}`);
    return milestone.name || null;
  } catch {
    return null;
  }
}

/**
 * Get design element name from cache/API.
 */
async function getDesignElementNameFromCache(
  ctx: ToolContext,
  projectId: number,
  designElementId: number
): Promise<string | null> {
  try {
    const element = await ctx.httpRequest<any>(`/projects/${projectId}/designElements/${designElementId}`);
    return element.name || null;
  } catch {
    return null;
  }
}

/**
 * Get work item title from cache/API.
 */
async function getWorkItemTitleFromCache(
  ctx: ToolContext,
  projectId: number,
  workItemId: number
): Promise<string | null> {
  try {
    const workItem = await ctx.httpRequest<any>(`/projects/${projectId}/workitems/${workItemId}`);
    return workItem.title || null;
  } catch {
    return null;
  }
}
