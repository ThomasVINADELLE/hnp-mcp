/**
 * Quick-access index utilities for slim mode pagination.
 *
 * When using slim verbosity with pagination, this adds an index of all items
 * (not just the current page) to allow fast lookup by ID or name without
 * needing to paginate through all results.
 */

/**
 * Item with identifiable fields for quick-access index.
 * Used to extract ID and name for slim mode index.
 */
export interface IndexableItem {
  id?: number;
  projectId?: number;
  boardId?: number;
  workItemId?: number;
  milestoneId?: number;
  designElementId?: number;
  categoryId?: number;
  stageId?: number;
  tagId?: number;
  name?: string;
  title?: string;
}

/**
 * Extract ID and name from an item for quick-access index.
 * Supports multiple ID field names (projectId, boardId, workItemId, etc.)
 *
 * @param item - Item to extract ID and name from
 * @returns Tuple of [id, name] or null if either is missing
 */
export function extractIdAndName(item: IndexableItem): [number, string] | null {
  // Try all possible ID fields - prioritize entity-specific IDs over generic ones
  // This ensures boardId is used for boards, workItemId for work items, etc.
  const id = item.id
    ?? item.boardId         // Boards
    ?? item.workItemId      // Work items
    ?? item.milestoneId     // Milestones
    ?? item.designElementId // Design elements
    ?? item.categoryId      // Categories
    ?? item.stageId         // Stages
    ?? item.tagId           // Tags
    ?? item.projectId;      // Projects (lowest priority - used as context in other entities)

  // Try both name and title fields
  const name = item.name ?? item.title;

  if (id === undefined || name === undefined) {
    return null;
  }

  return [id, name];
}

/**
 * Build quick-access index from all items.
 * Returns array of [id, name] tuples for fast lookup.
 *
 * @param items - Full array of items (not just current page)
 * @returns Array of [id, name] tuples
 *
 * @example
 * ```typescript
 * const allProjects = [
 *   { projectId: 1, name: 'Project A' },
 *   { projectId: 2, name: 'Project B' },
 *   { projectId: 3, name: 'Project C' }
 * ];
 * const index = buildQuickAccessIndex(allProjects);
 * // [[1, 'Project A'], [2, 'Project B'], [3, 'Project C']]
 * ```
 */
export function buildQuickAccessIndex(items: IndexableItem[]): Array<[number, string]> {
  return items
    .map(extractIdAndName)
    .filter((pair): pair is [number, string] => pair !== null);
}
