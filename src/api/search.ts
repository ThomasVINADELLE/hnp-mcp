/**
 * Advanced search and filter operations for work items
 */

import type {
  HacknPlanWorkItem,
  SearchFilters,
  ProjectMetadata,
  APIResponse
} from '../types/hacknplan.js';
import { fetchServerSidePaginatedData } from '../utils/pagination.js';

/**
 * Work item as the API returns it: related entities are nested objects, not flat IDs.
 * The flat fields of HacknPlanWorkItem are kept as a fallback.
 */
type ApiWorkItem = HacknPlanWorkItem & {
  category?: { categoryId: number };
  stage?: { status?: string };
  importanceLevel?: { importanceLevelId: number };
  tags?: { tagId: number }[];
  assignedUsers?: { id: number }[];
};

const getTagIds = (item: ApiWorkItem): number[] => item.tags?.map(tag => tag.tagId) ?? item.tagIds ?? [];
const getCategoryId = (item: ApiWorkItem): number | undefined => item.category?.categoryId ?? item.categoryId;
const getImportanceLevelId = (item: ApiWorkItem): number | undefined => item.importanceLevel?.importanceLevelId ?? item.importanceLevelId;
const getAssignedUserCount = (item: ApiWorkItem): number => (item.assignedUsers ?? item.assignedUserIds ?? []).length;
// The API has no completion flag on work items: a closed stage means completed.
const isItemCompleted = (item: ApiWorkItem): boolean => item.stage?.status !== undefined ? item.stage.status === 'closed' : item.isCompleted === true;

/**
 * Advanced multi-criteria search for work items with automatic pagination.
 *
 * Combines API-level filtering (board, category, stage, milestone, user) with
 * client-side filtering (tags, completion, title, description, estimates) to
 * support comprehensive search queries. Automatically fetches all pages.
 *
 * @param httpRequest - HTTP request function (caches GET responses itself)
 * @param getMetadata - Metadata resolver for name→ID lookups
 * @param projectId - HacknPlan project ID
 * @param filters - Multi-criteria search filters (optional)
 * @returns Promise resolving to array of matching work items
 * @throws Error if tag/category/importance name is invalid
 *
 * @example
 * ```typescript
 * // Find incomplete Vulkan tasks in current sprint:
 * const items = await searchWorkItems(httpRequest, getMetadata, 12345, {
 *   boardId: 456,
 *   tags: ['vulkan', 'performance'],
 *   isCompleted: false,
 *   minEstimate: 5
 * });
 * ```
 */
export async function searchWorkItems(
  httpRequest: <T>(endpoint: string, method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown, useCache?: boolean) => Promise<T>,
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number,
  filters: SearchFilters = {}
): Promise<HacknPlanWorkItem[]> {
  // Filters go in the query string: a GET request cannot carry a body
  const params = new URLSearchParams();
  if (filters.boardId) params.append('boardId', String(filters.boardId));
  if (filters.categoryId) params.append('categoryId', String(filters.categoryId));
  if (filters.stageId) params.append('stageId', String(filters.stageId));
  if (filters.milestoneId) params.append('milestoneId', String(filters.milestoneId));
  // The API filters assignees with "userId"
  if (filters.assignedUserId) params.append('userId', String(filters.assignedUserId));

  const result = await fetchServerSidePaginatedData<HacknPlanWorkItem>((offset, limit) => {
    const pageParams = new URLSearchParams(params);
    pageParams.append('offset', String(offset));
    pageParams.append('limit', String(limit));
    return httpRequest<APIResponse<HacknPlanWorkItem>>(`/projects/${projectId}/workitems?${pageParams.toString()}`);
  });
  const items = Array.isArray(result) ? result : result.items;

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
  let filtered: ApiWorkItem[] = items;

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
      getTagIds(item).some(tagId => tagIds.includes(tagId))
    );
  }

  // Filter by completion status
  if (filters.isCompleted !== undefined) {
    filtered = filtered.filter(item => isItemCompleted(item) === filters.isCompleted);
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
    filtered = filtered.filter(item => {
      const levelId = getImportanceLevelId(item);
      return levelId !== undefined && levelIds.includes(levelId);
    });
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
    filtered = filtered.filter(item => {
      const categoryId = getCategoryId(item);
      return categoryId !== undefined && categoryIds.includes(categoryId);
    });
  }

  // Filter by assigned user presence
  if (filters.hasAssignedUsers !== undefined) {
    filtered = filtered.filter(item => (getAssignedUserCount(item) > 0) === filters.hasAssignedUsers);
  }

  return filtered;
}
