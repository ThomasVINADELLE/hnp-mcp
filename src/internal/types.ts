/**
 * Internal operation types.
 *
 * These types are used by internal operations that are NOT exposed as MCP tools.
 * Internal operations are reusable building blocks that can be composed by
 * both singular tool handlers and batch operations.
 */

import type { ProjectMetadata } from '../types/hacknplan.js';

/**
 * Cache interface for internal operations.
 * Subset of the full cache interface used by ToolContext.
 */
export interface InternalCache {
  get: <T>(key: string) => T | null;
  set: <T>(key: string, value: T, ttl: number) => void;
  invalidate: (pattern: string) => void;
}

/**
 * Result of tag resolution with warnings for unknown tags.
 */
export interface TagResolutionResult {
  validIds: number[];
  warnings: string[];
}

/**
 * Internal operation context.
 *
 * Subset of ToolContext containing only what internal operations need.
 * This keeps internal operations decoupled from the MCP tool infrastructure
 * while still providing access to essential services.
 *
 * Key differences from ToolContext:
 * - No responseBuilder (internal ops return raw data)
 * - No tool-specific helpers (paginateResults, slimWorkItem, etc.)
 * - Focused on HTTP, cache, and resolution operations
 */
export interface InternalContext {
  /**
   * Make HTTP requests to the HacknPlan API.
   */
  httpRequest: <T>(
    endpoint: string,
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    body?: unknown
  ) => Promise<T>;

  /**
   * LRU cache for API responses.
   */
  cache: InternalCache;

  /**
   * Get project metadata (stages, categories, tags, importance levels).
   */
  getMetadata: (projectId: number) => Promise<ProjectMetadata>;

  /**
   * Resolve category name or ID to validated numeric ID.
   */
  resolveCategoryId: (projectId: number, category: string | number) => Promise<number>;

  /**
   * Resolve importance level name or ID to validated numeric ID.
   */
  resolveImportanceLevelId: (projectId: number, level: string | number | undefined) => Promise<number>;

  /**
   * Resolve tag names/IDs with graceful handling of unknown tags.
   * Returns valid IDs and warnings for skipped tags.
   */
  resolveTagIdsWithWarnings: (
    projectId: number,
    tags: (string | number)[]
  ) => Promise<TagResolutionResult>;

  /**
   * Resolve tag names/IDs to validated numeric IDs.
   * Throws if any tag is unknown.
   */
  resolveTagIds: (projectId: number, tags: (string | number)[]) => Promise<number[]>;
}

/**
 * Result of a single internal operation.
 *
 * All internal operations return this structure to provide
 * consistent handling of data and warnings.
 */
export interface InternalOperationResult<T> {
  /**
   * The raw data returned by the operation.
   */
  data: T;

  /**
   * Warnings generated during the operation (e.g., skipped tags).
   */
  warnings: string[];
}

/**
 * Arguments for creating a work item via internal operation.
 */
export interface CreateWorkItemArgs {
  projectId: number;
  title: string;
  description?: string;
  categoryId: string | number;
  boardId?: number;
  stageId?: number;
  milestoneId?: number;
  importanceLevelId?: string | number;
  estimatedCost?: number;
  assignedUserIds?: number[];
  tagIds?: (string | number)[];
  parentStoryId?: number;
  designElementId?: number;
  isStory?: boolean;
}

/**
 * Arguments for updating a work item via internal operation (basic PATCH).
 */
export interface UpdateWorkItemArgs {
  projectId: number;
  workItemId: number;
  title?: string;
  description?: string;
  stageId?: number;
  boardId?: number;
  milestoneId?: number;
  importanceLevelId?: number;
  estimatedCost?: number;
  isCompleted?: boolean;
  tagIds?: number[];
}

/**
 * Arguments for extended work item update with setter operations.
 *
 * Supports all basic fields plus:
 * - tagIds with auto-create (string names create missing tags)
 * - assignedUserIds (replaces current assignments)
 * - parentStoryId (set or clear parent)
 * - designElementId (set or clear design element link)
 * - categoryId and importanceLevelId with name resolution
 */
export interface UpdateWorkItemExtendedArgs {
  projectId: number;
  workItemId: number;
  // Basic fields
  title?: string;
  description?: string;
  stageId?: number;
  boardId?: number;
  milestoneId?: number;
  estimatedCost?: number;
  isCompleted?: boolean;
  // Fields with name resolution
  categoryId?: string | number;
  importanceLevelId?: string | number;
  // Tags with auto-create support
  tagIds?: (string | number)[];
  // Setter operations (consolidated from separate tools)
  assignedUserIds?: number[];
  parentStoryId?: number | null;
  designElementId?: number | null;
  // Clearing operations (PATCH ignores null; done with a full PUT)
  removeFromBoard?: boolean;
  removeParentStory?: boolean;
  removeDesignElement?: boolean;
}

/**
 * Arguments for deleting a work item via internal operation.
 */
export interface DeleteWorkItemArgs {
  projectId: number;
  workItemId: number;
}

/**
 * Result of a delete operation.
 */
export interface DeleteWorkItemResult {
  workItemId: number;
  deleted: boolean;
  cachedForRecovery: boolean;
}
