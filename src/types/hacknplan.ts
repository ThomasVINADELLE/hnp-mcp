/**
 * HacknPlan API type definitions
 */

export interface HacknPlanProject {
  projectId: number;
  name: string;
  description?: string;
  isClosed: boolean;
}

export interface HacknPlanBoard {
  boardId: number;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  isClosed: boolean;
}

export interface HacknPlanWorkItem {
  workItemId: number;
  title: string;
  description?: string;
  categoryId: number;
  stageId: number;
  importanceLevelId?: number;
  estimatedCost?: number;
  isCompleted: boolean;
  assignedUserIds?: number[];
  tagIds?: number[];
  boardId?: number;
  milestoneId?: number;
  parentStoryId?: number;
  designElementId?: number;
}

export interface HacknPlanTag {
  tagId: number;
  name: string;
  color?: string;
}

export interface HacknPlanCategory {
  categoryId: number;
  name: string;
  color?: string;
  icon?: string;
}

export interface HacknPlanStage {
  stageId: number;
  name: string;
  color?: string;
  order: number;
}

export interface HacknPlanImportanceLevel {
  importanceLevelId: number;
  name: string;
  order: number;
  // Set by the API on the project's default level (used when a work item is created without importance).
  isDefault?: boolean;
}

export interface HacknPlanUser {
  user: {
    id: number;
    username: string;
    email?: string;
  };
}

export interface HacknPlanMilestone {
  milestoneId: number;
  name: string;
  description?: string;
  dueDate?: string;
  isClosed: boolean;
}

export interface HacknPlanDesignElement {
  designElementId: number;
  name: string;
  description?: string;
  typeId: number;
}

export interface HacknPlanDesignElementType {
  designElementTypeId: number;
  name: string;
  color?: string;
  icon?: string;
}

export interface HacknPlanComment {
  commentId: number;
  text: string;
  createdAt: string;
  userId: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

/**
 * HacknPlan API can return either an array directly or a paginated response.
 * Use this union type for endpoints that have inconsistent return types.
 */
export type APIResponse<T> = T[] | PaginatedResponse<T>;

export interface BatchOperationResult<T = unknown> {
  total: number;
  successful: number;
  failed: number;
  details: Array<{
    success: boolean;
    result?: T;
    error?: string;
  }>;
  /**
   * Number of duplicate items skipped during deduplication
   * Only present if duplicates were detected and removed
   */
  duplicatesSkipped?: number;
}

export interface CacheEntry<T> {
  value: T;
  expires: number;
}

export interface ProjectMetadata {
  tags: Map<string, number>;
  tagsById: Map<number, HacknPlanTag>;
  categories: Map<string, number>;
  categoriesById: Map<number, HacknPlanCategory>;
  stages: Map<string, number>;
  stagesById: Map<number, HacknPlanStage>;
  importanceLevels: Map<string, number>;
  importanceLevelsById: Map<number, HacknPlanImportanceLevel>;
  users: Map<string, number>;
  usersById: Map<number, HacknPlanUser>;
}

export interface SearchFilters {
  boardId?: number;
  categoryId?: number;
  stageId?: number;
  milestoneId?: number;
  assignedUserId?: number;
  tags?: (string | number)[];
  isCompleted?: boolean;
  titleContains?: string;
  descriptionContains?: string;
  minEstimate?: number;
  maxEstimate?: number;
  importanceLevels?: (string | number)[];
  categories?: (string | number)[];
  hasAssignedUsers?: boolean;
}

export interface CreateWorkItemParams {
  title: string;
  categoryId: string | number;
  description?: string;
  importanceLevelId?: string | number;
  estimatedCost?: number;
  tagIds?: (string | number)[];
  assignedUserIds?: number[];
  boardId?: number;
  milestoneId?: number;
  stageId?: number;
  parentStoryId?: number;
  designElementId?: number;
}

export interface UpdateWorkItemParams {
  title?: string;
  description?: string;
  stageId?: number;
  importanceLevelId?: number;
  estimatedCost?: number;
  isCompleted?: boolean;
  boardId?: number;
  milestoneId?: number;
  tagIds?: number[];
}
