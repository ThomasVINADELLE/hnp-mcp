/**
 * ID ↔ Name resolution utilities for HacknPlan entities.
 *
 * Provides bidirectional resolution between human-readable names and numeric IDs
 * for tags, categories, and importance levels. Enables users to reference entities
 * by name instead of memorizing opaque numeric identifiers.
 *
 * @example
 * ```typescript
 * // Accept "vulkan" or "performance" instead of numeric IDs
 * const tagIds = await resolveTagIds(getMetadata, projectId, ['vulkan', 'performance']);
 * // Returns: [42, 87]
 *
 * // Accept "programming" instead of category ID
 * const categoryId = await resolveCategoryId(getMetadata, projectId, 'programming');
 * // Returns: 5
 * ```
 */

import type { ProjectMetadata } from '../types/hacknplan.js';
import { enhanceNotFoundError, enhanceAmbiguousMatchError, enhanceConfigError } from './errors.js';

/**
 * Resolves tag names or IDs to validated numeric IDs.
 *
 * Accepts a mixed array of tag names (strings) and IDs (numbers). Names are
 * matched case-insensitively. All IDs are validated against project metadata.
 *
 * @param getMetadata - Function to fetch project metadata
 * @param projectId - Project ID to resolve tags for
 * @param tagNames - Array of tag names or IDs to resolve
 * @returns Promise resolving to array of numeric tag IDs
 * @throws {Error} If a tag name is not found or ID is invalid
 *
 * @example
 * ```typescript
 * // Resolve by name
 * const ids = await resolveTagIds(getMetadata, 123, ['vulkan', 'performance']);
 *
 * // Mix names and IDs
 * const ids = await resolveTagIds(getMetadata, 123, ['vulkan', 42]);
 *
 * // Error if invalid
 * await resolveTagIds(getMetadata, 123, ['nonexistent']);
 * // Throws: Unknown tag: "nonexistent". Use list_tags to see available tags.
 * ```
 */
export async function resolveTagIds(
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number,
  tagNames: (string | number)[]
): Promise<number[]> {
  const metadata = await getMetadata(projectId);
  return tagNames.map(name => {
    if (typeof name === 'number') {
      // Validate numeric ID exists
      if (!metadata.tagsById.has(name)) {
        throw new Error(`Invalid tag ID: ${name}. Use list_tags to see valid tag IDs.`);
      }
      return name;
    }
    const id = metadata.tags.get(name.toLowerCase());
    if (!id) {
      throw new Error(`Unknown tag: "${name}". Use list_tags to see available tags.`);
    }
    return id;
  });
}

/**
 * Resolves tag names/IDs with graceful handling of unknown tags.
 * Filters out invalid tags and returns valid IDs plus warnings.
 *
 * @param getMetadata - Function to fetch project metadata
 * @param projectId - Project ID to resolve tags for
 * @param tagNames - Array of tag names or IDs to resolve
 * @returns Promise resolving to { validIds: number[], warnings: string[] }
 *
 * @example
 * ```typescript
 * const result = await resolveTa

gsWithWarnings(getMetadata, 123, ['vulkan', 'invalid', 42]);
 * // Returns: { validIds: [1, 42], warnings: ['Unknown tag: "invalid"'] }
 * ```
 */
export async function resolveTagIdsWithWarnings(
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number,
  tagNames: (string | number)[]
): Promise<{ validIds: number[]; warnings: string[] }> {
  const metadata = await getMetadata(projectId);
  const validIds: number[] = [];
  const warnings: string[] = [];

  for (const name of tagNames) {
    if (typeof name === 'number') {
      // Validate numeric ID exists
      if (!metadata.tagsById.has(name)) {
        warnings.push(`Unknown tag ID: ${name} (skipped)`);
      } else {
        validIds.push(name);
      }
    } else {
      const id = metadata.tags.get(name.toLowerCase());
      if (!id) {
        warnings.push(`Unknown tag: "${name}" (skipped)`);
      } else {
        validIds.push(id);
      }
    }
  }

  return { validIds, warnings };
}

/**
 * Resolves a category name or ID to a validated numeric ID.
 *
 * Accepts either a category name (string) or numeric ID. Names are matched
 * case-insensitively. IDs are validated against project metadata.
 *
 * @param getMetadata - Function to fetch project metadata
 * @param projectId - Project ID to resolve category for
 * @param category - Category name or ID to resolve
 * @returns Promise resolving to numeric category ID
 * @throws {Error} If category name is not found or ID is invalid
 *
 * @example
 * ```typescript
 * // Resolve by name
 * const id = await resolveCategoryId(getMetadata, 123, 'programming');
 *
 * // Validate numeric ID
 * const id = await resolveCategoryId(getMetadata, 123, 5);
 * ```
 */
export async function resolveCategoryId(
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number,
  category: string | number
): Promise<number> {
  const metadata = await getMetadata(projectId);
  if (typeof category === 'number') {
    // Validate numeric ID exists
    if (!metadata.categoriesById.has(category)) {
      throw new Error(`Invalid category ID: ${category}. Use list_categories to see valid category IDs.`);
    }
    return category;
  }
  const id = metadata.categories.get(category.toLowerCase());
  if (!id) {
    // Enhanced error message with available categories (#107)
    const availableCategories = Array.from(metadata.categories.keys())
      .map(name => `"${name}"`)
      .join(', ');

    const errorMessage = [
      `Unknown category: "${category}"`,
      '',
      `Available categories in project #${projectId}:`,
      `  ${availableCategories}`,
      '',
      'Use one of these category names, or use list_categories to see full details.'
    ].join('\n');

    throw new Error(errorMessage);
  }
  return id;
}

/**
 * Resolves an importance level name or ID to a validated numeric ID.
 *
 * Accepts either an importance level name (string) like "high", "urgent", or a
 * numeric ID. Names are matched case-insensitively. IDs are validated.
 *
 * @param getMetadata - Function to fetch project metadata
 * @param projectId - Project ID to resolve importance level for
 * @param level - Importance level name ("urgent", "high", "normal", "low") or ID
 * @returns Promise resolving to numeric importance level ID
 * @throws {Error} If level name is not found or ID is invalid
 *
 * @example
 * ```typescript
 * // Resolve by name
 * const id = await resolveImportanceLevelId(getMetadata, 123, 'high');
 *
 * // Validate numeric ID
 * const id = await resolveImportanceLevelId(getMetadata, 123, 3);
 * ```
 */
export async function resolveImportanceLevelId(
  getMetadata: (projectId: number) => Promise<ProjectMetadata>,
  projectId: number,
  level: string | number | undefined
): Promise<number> {
  const metadata = await getMetadata(projectId);
  if (level === undefined || level === '') {
    // No level given: use the project's default level (ids are per project, 1 is not always "normal").
    const levels = Array.from(metadata.importanceLevelsById.values());
    const defaultLevel = levels.find(l => l.isDefault === true);
    if (defaultLevel !== undefined) {
      return defaultLevel.importanceLevelId;
    }
    if (levels.length > 0) {
      return levels[0].importanceLevelId;
    }
    throw new Error(`Project #${projectId} has no importance level.`);
  }
  if (typeof level === 'number') {
    // Validate numeric ID exists
    if (!metadata.importanceLevelsById.has(level)) {
      throw new Error(`Invalid importance level ID: ${level}. Use list_importance_levels to see valid IDs.`);
    }
    return level;
  }
  const id = metadata.importanceLevels.get(level.toLowerCase());
  if (!id) {
    // Enhanced error message with available importance levels (#114)
    const availableLevels = Array.from(metadata.importanceLevels.keys())
      .map(name => `"${name}"`)
      .join(', ');

    const errorMessage = [
      `Unknown importance level: "${level}"`,
      '',
      `Available importance levels in project #${projectId}:`,
      `  ${availableLevels}`,
      '',
      'Use one of these level names, or use list_importance_levels to see full details.'
    ].join('\n');

    throw new Error(errorMessage);
  }
  return id;
}

/**
 * Resolves project ID from provided value or environment default.
 *
 * Implements smart defaults - if no project ID is provided, falls back to
 * HACKNPLAN_DEFAULT_PROJECT environment variable. Throws clear error if neither
 * is available.
 *
 * @param providedId - Explicitly provided project ID (optional)
 * @param defaultProjectId - Project ID from HACKNPLAN_DEFAULT_PROJECT env var (nullable)
 * @returns Resolved project ID
 * @throws {Error} If neither provided ID nor default is available
 *
 * @example
 * ```typescript
 * // Explicit ID takes precedence
 * const id = resolveProjectId(123, 456); // Returns: 123
 *
 * // Falls back to environment default
 * const id = resolveProjectId(undefined, 456); // Returns: 456
 *
 * // Error if neither provided
 * const id = resolveProjectId(undefined, null);
 * // Throws: projectId required. Provide it or set HACKNPLAN_DEFAULT_PROJECT env var.
 * ```
 */
export function resolveProjectId(providedId: number | undefined, defaultProjectId: number | null): number {
  if (providedId !== undefined && providedId !== null) return providedId;
  if (defaultProjectId !== null) return defaultProjectId;
  throw enhanceConfigError('HACKNPLAN_DEFAULT_PROJECT', 'projectId required but not provided and HACKNPLAN_DEFAULT_PROJECT is not set');
}

/**
 * Work item structure returned by HacknPlan API
 */
interface WorkItem {
  workItemId: number;
  title: string;
}

/**
 * Result of work item name resolution
 */
export interface WorkItemResolutionResult {
  workItemId: number;
  title: string;
  matchType: 'exact' | 'substring' | 'id';
}

/**
 * Resolves a work item identifier (name or ID) to a validated work item ID.
 *
 * Accepts either a work item title (string) or numeric ID. Titles are matched
 * using case-insensitive substring matching. Numeric IDs are validated against
 * the project's work items.
 *
 * @param httpRequest - Function to make HTTP requests to HacknPlan API
 * @param projectId - Project ID to search work items in
 * @param taskIdentifier - Work item title (string) or ID (number) to resolve
 * @returns Promise resolving to work item resolution result with ID, title, and match type
 * @throws {Error} If work item is not found, multiple matches exist, or ID is invalid
 */
export async function resolveWorkItemId(
  httpRequest: <T>(endpoint: string, method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown, useCache?: boolean) => Promise<T>,
  projectId: number,
  taskIdentifier: string | number
): Promise<WorkItemResolutionResult> {
  // If numeric ID, validate it exists
  if (typeof taskIdentifier === 'number') {
    try {
      const workItem = await httpRequest<WorkItem>(`/projects/${projectId}/workitems/${taskIdentifier}`);
      return {
        workItemId: workItem.workItemId,
        title: workItem.title,
        matchType: 'id'
      };
    } catch (error: any) {
      if (error.status === 404) {
        throw new Error(`Work item #${taskIdentifier} not found in project ${projectId}.`);
      }
      throw error;
    }
  }

  // String identifier - search by title
  const searchTerm = taskIdentifier.toLowerCase().trim();
  if (!searchTerm) {
    throw new Error('Work item name cannot be empty.');
  }

  // Fetch all work items for the project
  const response = await httpRequest<any>(`/projects/${projectId}/workitems`);
  const workItems: WorkItem[] = Array.isArray(response) ? response : (response.items || []);

  // First, try exact match (case-insensitive)
  const exactMatches = workItems.filter(
    item => item.title.toLowerCase() === searchTerm
  );

  if (exactMatches.length === 1) {
    return {
      workItemId: exactMatches[0].workItemId,
      title: exactMatches[0].title,
      matchType: 'exact'
    };
  }

  if (exactMatches.length > 1) {
    const matches = exactMatches.map(item => ({ id: item.workItemId, name: item.title }));
    throw enhanceAmbiguousMatchError('work item', taskIdentifier, matches);
  }

  // No exact match - try substring match
  const substringMatches = workItems.filter(
    item => item.title.toLowerCase().includes(searchTerm)
  );

  if (substringMatches.length === 0) {
    throw enhanceNotFoundError(
      'Work item',
      taskIdentifier,
      'list_work_items',
      `Search was performed in project ${projectId}`
    );
  }

  if (substringMatches.length === 1) {
    return {
      workItemId: substringMatches[0].workItemId,
      title: substringMatches[0].title,
      matchType: 'substring'
    };
  }

  // Multiple substring matches - ambiguous
  const matches = substringMatches.map(item => ({ id: item.workItemId, name: item.title }));
  throw enhanceAmbiguousMatchError('work item', taskIdentifier, matches);
}

/**
 * Project list entry interface (matches metadata API)
 */
interface ProjectListEntry {
  projectId: number;
  name: string;
  isClosed?: boolean;
}

/**
 * Resolves a project identifier (name or ID) to a numeric project ID.
 *
 * Accepts a project name (string), numeric ID, or undefined. Names are matched
 * case-insensitively with exact match preferred, then partial match. Uses cached
 * project list from metadata API for performance.
 *
 * @param getProjectList - Function to fetch cached project list
 * @param projectIdentifier - Project name, ID, or undefined
 * @param defaultProjectId - Fallback project ID from environment
 * @returns Promise resolving to numeric project ID
 * @throws {Error} If project name is ambiguous, not found, or no ID available
 */
export async function resolveProjectIdFromName(
  getProjectList: () => Promise<ProjectListEntry[]>,
  projectIdentifier: string | number | undefined,
  defaultProjectId: number | null
): Promise<number> {
  if (typeof projectIdentifier === 'number') {
    return projectIdentifier;
  }

  if (projectIdentifier === undefined || projectIdentifier === null) {
    if (defaultProjectId !== null) return defaultProjectId;
    throw new Error('projectId required. Provide project name, ID, or set HACKNPLAN_DEFAULT_PROJECT env var.');
  }

  const searchName = projectIdentifier.toLowerCase().trim();
  if (!searchName) {
    throw new Error('Project name cannot be empty.');
  }

  const projects = await getProjectList();

  const exactMatch = projects.find(p => p.name.toLowerCase() === searchName);
  if (exactMatch) {
    return exactMatch.projectId;
  }

  const partialMatches = projects.filter(p =>
    p.name.toLowerCase().includes(searchName)
  );

  if (partialMatches.length === 0) {
    const availableNames = projects.map(p => p.name).join(', ');
    throw new Error(
      `Unknown project: "${projectIdentifier}". Available projects: ${availableNames || 'none'}`
    );
  }

  if (partialMatches.length === 1) {
    return partialMatches[0].projectId;
  }

  const matchList = partialMatches.map(p => `${p.name} (${p.projectId})`).join(', ');
  throw new Error(
    `Ambiguous project name "${projectIdentifier}" matches multiple projects: ${matchList}. Use exact name or project ID.`
  );
}
