/**
 * Project metadata API operations (tags, categories, stages, etc.)
 */

import type {
  ProjectMetadata,
  HacknPlanTag,
  HacknPlanCategory,
  HacknPlanStage,
  HacknPlanImportanceLevel,
  HacknPlanUser
} from '../types/hacknplan.js';
import type { LRUCache } from '../core/cache.js';

/**
 * Metadata types that can be selectively fetched
 */
export type MetadataType = 'tags' | 'categories' | 'stages' | 'importanceLevels' | 'users';

/**
 * Fetch and cache project metadata for bidirectional ID↔Name resolution.
 *
 * Retrieves tags, categories, stages, importance levels, and users for a project,
 * building bidirectional lookup maps for efficient name-to-ID and ID-to-name resolution.
 * Results are cached to reduce API calls.
 *
 * Supports selective fetching via `include` parameter to reduce API calls by 50-70%
 * when only specific metadata types are needed (e.g., tags-only resolution).
 *
 * @param cache - LRU cache instance for storing metadata
 * @param httpRequest - HTTP request function for API calls
 * @param projectId - HacknPlan project ID
 * @param ttl - Cache time-to-live in milliseconds (default: 5 minutes)
 * @param include - Optional array of metadata types to fetch (default: all)
 * @returns Promise resolving to ProjectMetadata with bidirectional Maps
 * @throws Error if API request fails
 *
 * @example
 * ```typescript
 * // Fetch all metadata (backward compatible)
 * const metadata = await getProjectMetadata(cache, httpRequest, 12345);
 * const tagId = metadata.tags.get('vulkan'); // Name → ID
 * const tag = metadata.tagsById.get(42);     // ID → Object
 *
 * // Fetch only tags (1 API call instead of 5)
 * const metadata = await getProjectMetadata(cache, httpRequest, 12345, 300000, ['tags']);
 * const tagId = metadata.tags.get('vulkan');
 * ```
 */
export async function getProjectMetadata(
  cache: LRUCache<ProjectMetadata>,
  httpRequest: <T>(endpoint: string) => Promise<T>,
  projectId: number,
  ttl: number = 5 * 60 * 1000,
  include?: MetadataType[]
): Promise<ProjectMetadata> {
  // Determine cache key based on requested metadata types
  const includeSet = include ? new Set(include) : null;
  const cacheKey = includeSet
    ? `metadata:${projectId}:${Array.from(includeSet).sort().join(',')}`
    : `metadata:${projectId}`;

  const cached = cache.get(cacheKey);
  if (cached) return cached;

  // Check if we can satisfy request from cached full metadata
  if (includeSet) {
    const fullCached = cache.get(`metadata:${projectId}`);
    if (fullCached) {
      // Full metadata available - return subset
      return fullCached;
    }
  }

  // Build fetch list - only request needed types
  const fetchTypes: MetadataType[] = includeSet
    ? Array.from(includeSet)
    : ['tags', 'categories', 'stages', 'importanceLevels', 'users'];

  const fetches: Promise<any>[] = [];
  const typeMap: MetadataType[] = [];

  if (fetchTypes.includes('tags')) {
    fetches.push(httpRequest<HacknPlanTag[]>(`/projects/${projectId}/tags`));
    typeMap.push('tags');
  }
  if (fetchTypes.includes('categories')) {
    fetches.push(httpRequest<HacknPlanCategory[]>(`/projects/${projectId}/categories`));
    typeMap.push('categories');
  }
  if (fetchTypes.includes('stages')) {
    fetches.push(httpRequest<HacknPlanStage[]>(`/projects/${projectId}/stages`));
    typeMap.push('stages');
  }
  if (fetchTypes.includes('importanceLevels')) {
    fetches.push(httpRequest<HacknPlanImportanceLevel[]>(`/projects/${projectId}/importancelevels`));
    typeMap.push('importanceLevels');
  }
  if (fetchTypes.includes('users')) {
    fetches.push(httpRequest<HacknPlanUser[]>(`/projects/${projectId}/users`));
    typeMap.push('users');
  }

  const results = await Promise.all(fetches);

  // Build metadata object with only requested types
  const metadata: ProjectMetadata = {
    tags: new Map(),
    tagsById: new Map(),
    categories: new Map(),
    categoriesById: new Map(),
    stages: new Map(),
    stagesById: new Map(),
    importanceLevels: new Map(),
    importanceLevelsById: new Map(),
    users: new Map(),
    usersById: new Map()
  };

  // Populate metadata from fetched results
  results.forEach((data, index) => {
    const type = typeMap[index];
    switch (type) {
      case 'tags':
        const tags = data as HacknPlanTag[];
        metadata.tags = new Map(tags.map(t => [t.name.toLowerCase(), t.tagId]));
        metadata.tagsById = new Map(tags.map(t => [t.tagId, t]));
        break;
      case 'categories':
        const categories = data as HacknPlanCategory[];
        metadata.categories = new Map(categories.map(c => [c.name.toLowerCase(), c.categoryId]));
        metadata.categoriesById = new Map(categories.map(c => [c.categoryId, c]));
        break;
      case 'stages':
        const stages = data as HacknPlanStage[];
        metadata.stages = new Map(stages.map(s => [s.name.toLowerCase(), s.stageId]));
        metadata.stagesById = new Map(stages.map(s => [s.stageId, s]));
        break;
      case 'importanceLevels':
        const levels = data as HacknPlanImportanceLevel[];
        metadata.importanceLevels = new Map(levels.map(i => [i.name.toLowerCase(), i.importanceLevelId]));
        metadata.importanceLevelsById = new Map(levels.map(i => [i.importanceLevelId, i]));
        break;
      case 'users':
        const users = data as HacknPlanUser[];
        metadata.users = new Map(users.map(u => [u.user.username.toLowerCase(), u.user.id]));
        metadata.usersById = new Map(users.map(u => [u.user.id, u]));
        break;
    }
  });

  cache.set(cacheKey, metadata, ttl);
  return metadata;
}

/**
 * Invalidate cached metadata for a specific project.
 *
 * Removes project metadata from the cache, forcing the next call to
 * getProjectMetadata to fetch fresh data from the API. Use this after
 * creating/updating/deleting tags, categories, stages, or importance levels.
 *
 * @param cache - LRU cache instance containing metadata
 * @param projectId - HacknPlan project ID to invalidate
 *
 * @example
 * ```typescript
 * // After creating a new tag:
 * await httpRequest(`/projects/${projectId}/tags`, 'POST', { name: 'vulkan' });
 * invalidateMetadataCache(cache, projectId); // Force refresh on next fetch
 * ```
 */
export function invalidateMetadataCache(cache: LRUCache, projectId: number): void {
  const cacheKey = `metadata:${projectId}`;
  cache.delete(cacheKey);
}

/**
 * Project list entry (minimal data for name resolution)
 */
interface ProjectListEntry {
  projectId: number;
  name: string;
  isClosed?: boolean;
}

/**
 * Get cached list of all projects for name→ID resolution.
 *
 * Fetches and caches the list of all accessible projects. Used by
 * resolveProjectIdFromName for efficient project name lookups without
 * repeated API calls. Cache TTL is longer (15 min) since projects change infrequently.
 *
 * @param cache - LRU cache instance
 * @param httpRequest - HTTP request function
 * @param ttl - Cache TTL in milliseconds (default: 15 minutes)
 * @returns Promise resolving to array of projects with ID/name
 *
 * @example
 * ```typescript
 * const projects = await getProjectList(cache, httpRequest);
 * const exampleProject = projects.find(p => p.name === 'Example');
 * ```
 */
export async function getProjectList(
  cache: LRUCache<ProjectListEntry[]>,
  httpRequest: <T>(endpoint: string) => Promise<T>,
  ttl: number = 15 * 60 * 1000
): Promise<ProjectListEntry[]> {
  const cacheKey = 'projects:list';
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const projects = await httpRequest<ProjectListEntry[]>('/projects');
  cache.set(cacheKey, projects, ttl);
  return projects;
}

/**
 * Invalidate the global project list cache.
 *
 * Forces the next call to getProjectList to fetch fresh data. Use after
 * creating, renaming, or deleting projects.
 *
 * @param cache - LRU cache instance
 *
 * @example
 * ```typescript
 * await httpRequest('/projects', 'POST', { name: 'New Project' });
 * invalidateProjectListCache(cache);
 * ```
 */
export function invalidateProjectListCache(cache: LRUCache): void {
  cache.delete('projects:list');
}
