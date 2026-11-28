/**
 * Advanced search and filter operations for work items
 */

import type {
  HacknPlanWorkItem,
  SearchFilters,
  ProjectMetadata,
  PaginatedResponse
} from '../types/hacknplan.js';
import type { LRUCache } from '../core/cache.js';
import { getCacheKey } from '../core/cache.js';
import { cacheOperation } from '../core/client.js';

const MAX_PAGES = 100; // Prevent infinite loops
const DEFAULT_PAGE_LIMIT = 200;

/**
 * Advanced multi-criteria search for work items with automatic pagination.
 *
 * Combines API-level filtering (board, category, stage, milestone, user) with
 * client-side filtering (tags, completion, title, description, estimates) to
 * support comprehensive search queries. Automatically fetches all pages up to
 * MAX_PAGES safety limit.
 *
 * @param cache - LRU cache for API responses
 * @param httpRequest - HTTP request function
 * @param getMetadata - Metadata resolver for name→ID lookups
 * @param projectId - HacknPlan project ID
 * @param filters - Multi-criteria search filters (optional)
 * @returns Promise resolving to array of matching work items
 * @throws Error if tag/category/importance name is invalid
 *
 * @example
 * ```typescript
 * // Find incomplete Vulkan tasks in current sprint:
 * const items = await searchWorkItems(cache, httpRequest, getMetadata, 12345, {
 *   boardId: 456,
 *   tags: ['vulkan', 'performance'],
 *   isCompleted: false,
 *   minEstimate: 5
 * });
 * ```
 */
export async function searchWorkItems(
  cache: LRUCache<any>,
  httpRequest: <T>(endpoint: string, method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown, useCache?: boolean) => Promise<T>,
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number,
  filters: SearchFilters = {}
): Promise<HacknPlanWorkItem[]> {
  let items: HacknPlanWorkItem[] = [];
  let offset = 0;
  const limit = DEFAULT_PAGE_LIMIT;
  let hasMore = true;
  let pageCount = 0;

  // Build API query params from supported filters
  const apiParams: Record<string, unknown> = {};
  if (filters.boardId) apiParams.boardId = filters.boardId;
  if (filters.categoryId) apiParams.categoryId = filters.categoryId;
  if (filters.stageId) apiParams.stageId = filters.stageId;
  if (filters.milestoneId) apiParams.milestoneId = filters.milestoneId;
  // The API filters assignees with "userId"
  if (filters.assignedUserId) apiParams.userId = filters.assignedUserId;

  // Fetch paginated results with safety limit
  while (hasMore && pageCount < MAX_PAGES) {
    const cacheKey = getCacheKey(`/projects/${projectId}/workitems`, { ...apiParams, offset, limit });
    const result = await cacheOperation<PaginatedResponse<HacknPlanWorkItem>>(
      cache,
      cacheKey,
      () => httpRequest(`/projects/${projectId}/workitems`, 'GET', { ...apiParams, offset, limit })
    );

    items = items.concat(result.items);
    hasMore = result.offset + result.items.length < result.total;
    offset += limit;
    pageCount++;
  }

  if (pageCount >= MAX_PAGES && hasMore) {
    console.error(`Warning: Hit pagination limit (${MAX_PAGES} pages, ${items.length} items). Results may be incomplete.`);
  }

  // Apply client-side filters for criteria not supported by API
  return applyClientSideFilters(items, filters, getMetadata, projectId);
}

/**
 * Apply client-side filters to work items (not supported by API).
 *
 * Filters work items by criteria that cannot be expressed in the HacknPlan API query:
 * - Tag name matching (with name→ID resolution)
 * - Completion status
 * - Title/description substring search
 * - Estimate range
 * - Importance level names
 * - Category names
 * - Assigned user presence
 *
 * @param items - Work items to filter
 * @param filters - Search filter criteria
 * @param getMetadata - Metadata resolver for name→ID lookups
 * @param projectId - HacknPlan project ID
 * @returns Promise resolving to filtered work items array
 * @throws Error if tag/category/importance name is invalid
 */
async function applyClientSideFilters(
  items: HacknPlanWorkItem[],
  filters: SearchFilters,
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number
): Promise<HacknPlanWorkItem[]> {
  let filtered = items;

  // Filter by tag names or IDs
  if (filters.tags && filters.tags.length > 0) {
    const metadata = await getMetadata(projectId);
    const tagIds = filters.tags.map(tag => {
      if (typeof tag === 'number') return tag;
      const id = metadata.tags.get(tag.toLowerCase());
      if (!id) throw new Error(`Unknown tag: "${tag}". Use list_tags to see available tags.`);
      return id;
    });
    filtered = filtered.filter(item =>
      item.tagIds && item.tagIds.some(tagId => tagIds.includes(tagId))
    );
  }

  // Filter by completion status
  if (filters.isCompleted !== undefined) {
    filtered = filtered.filter(item => item.isCompleted === filters.isCompleted);
  }

  // Filter by title pattern (case-insensitive substring match)
  if (filters.titleContains) {
    const pattern = filters.titleContains.toLowerCase();
    filtered = filtered.filter(item => item.title.toLowerCase().includes(pattern));
  }

  // Filter by description pattern
  if (filters.descriptionContains) {
    const pattern = filters.descriptionContains.toLowerCase();
    filtered = filtered.filter(item =>
      item.description && item.description.toLowerCase().includes(pattern)
    );
  }

  // Filter by estimated cost range
  if (filters.minEstimate !== undefined) {
    filtered = filtered.filter(item =>
      item.estimatedCost !== undefined && item.estimatedCost >= filters.minEstimate!
    );
  }
  if (filters.maxEstimate !== undefined) {
    filtered = filtered.filter(item =>
      item.estimatedCost !== undefined && item.estimatedCost <= filters.maxEstimate!
    );
  }

  // Filter by importance level names
  if (filters.importanceLevels && filters.importanceLevels.length > 0) {
    const metadata = await getMetadata(projectId);
    const levelIds = filters.importanceLevels.map(level => {
      if (typeof level === 'number') return level;
      const id = metadata.importanceLevels.get(level.toLowerCase());
      if (!id) throw new Error(`Unknown importance level: ${level}`);
      return id;
    });
    filtered = filtered.filter(item =>
      item.importanceLevelId && levelIds.includes(item.importanceLevelId)
    );
  }

  // Filter by category names
  if (filters.categories && filters.categories.length > 0) {
    const metadata = await getMetadata(projectId);
    const categoryIds = filters.categories.map(cat => {
      if (typeof cat === 'number') return cat;
      const id = metadata.categories.get(cat.toLowerCase());
      if (!id) throw new Error(`Unknown category: ${cat}`);
      return id;
    });
    filtered = filtered.filter(item =>
      item.categoryId && categoryIds.includes(item.categoryId)
    );
  }

  // Filter by assigned user presence
  if (filters.hasAssignedUsers !== undefined) {
    if (filters.hasAssignedUsers) {
      filtered = filtered.filter(item => item.assignedUserIds && item.assignedUserIds.length > 0);
    } else {
      filtered = filtered.filter(item => !item.assignedUserIds || item.assignedUserIds.length === 0);
    }
  }

  return filtered;
}
