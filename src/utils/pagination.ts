/**
 * Pagination utilities for slicing and formatting paginated responses.
 *
 * Provides helpers for implementing offset/limit pagination with metadata
 * including total count and "has more" flags.
 */

import type { PaginatedResponse } from '../types/hacknplan.js';

/**
 * Paginates an array of items with offset/limit slicing (client-side).
 *
 * Accepts either a plain array or an object with an `items` property.
 * Returns a standardized paginated response with metadata.
 *
 * @template T - Type of items in the array
 * @param items - Array of items or object containing items array
 * @param offset - Starting index (0-based, default: 0)
 * @param limit - Maximum number of items to return (default: 50)
 * @returns PaginatedResponse with sliced items and pagination metadata
 *
 * @example
 * ```typescript
 * const workItems = [/* 150 items *\/];
 * const page1 = paginateResults(workItems, 0, 50);
 * // { items: [...50 items], total: 150, offset: 0, limit: 50, hasMore: true }
 *
 * const page2 = paginateResults(workItems, 50, 50);
 * // { items: [...50 items], total: 150, offset: 50, limit: 50, hasMore: true }
 *
 * const page3 = paginateResults(workItems, 100, 50);
 * // { items: [...50 items], total: 150, offset: 100, limit: 50, hasMore: false }
 * ```
 */
export function paginateResults<T>(
  items: T[] | { items: T[] },
  offset: number = 0,
  limit: number = 50
): PaginatedResponse<T> {
  const allItems = Array.isArray(items) ? items : (items.items || []);
  const paginatedItems = allItems.slice(offset, offset + limit);
  return {
    items: paginatedItems,
    total: allItems.length,
    offset,
    limit,
    hasMore: offset + limit < allItems.length
  };
}

/**
 * Fetches items from a server-side paginated API endpoint with automatic or manual pagination.
 *
 * **Two modes:**
 * 1. **Auto-fetch mode** (offset/limit undefined): Loops through all pages automatically
 * 2. **Manual mode** (offset/limit specified): Returns single page as PaginatedResponse
 *
 * This dual behavior allows tools to support both use cases:
 * - `tool()` → fetch all items automatically
 * - `tool({ offset: 0, limit: 50 })` → get first page with metadata
 *
 * @template T - Type of items being fetched
 * @param fetcher - Async function that fetches a single page given offset and limit
 * @param requestedOffset - User-requested offset (undefined = auto-fetch mode)
 * @param requestedLimit - User-requested limit (undefined = auto-fetch mode)
 * @param autoFetchPageSize - Page size for auto-fetch mode (default: 100, max allowed by HacknPlan API)
 * @returns Array of all items (auto-fetch) or PaginatedResponse (manual)
 *
 * @example
 * ```typescript
 * // Auto-fetch mode (get all items)
 * const allItems = await fetchServerSidePaginatedData(
 *   (offset, limit) => ctx.httpRequest(
 *     `/projects/123/workitems?offset=${offset}&limit=${limit}`
 *   )
 * );
 * // Returns: T[]
 *
 * // Manual mode (single page with metadata)
 * const page = await fetchServerSidePaginatedData(
 *   (offset, limit) => ctx.httpRequest(
 *     `/projects/123/workitems?offset=${offset}&limit=${limit}`
 *   ),
 *   0,    // offset
 *   50    // limit
 * );
 * // Returns: PaginatedResponse<T>
 * ```
 */
export async function fetchServerSidePaginatedData<T>(
  fetcher: (offset: number, limit: number) => Promise<T[] | PaginatedResponse<T>>,
  requestedOffset?: number,
  requestedLimit?: number,
  autoFetchPageSize: number = 100
): Promise<T[] | PaginatedResponse<T>> {
  // Manual pagination mode: return single page with metadata
  if (requestedOffset !== undefined || requestedLimit !== undefined) {
    const offset = requestedOffset ?? 0;
    const limit = requestedLimit ?? 50;
    const response = await fetcher(offset, limit);

    // If response is already paginated, return as-is
    if (!Array.isArray(response)) {
      return response;
    }

    // Convert array response to paginated format
    return {
      items: response,
      total: response.length,
      offset,
      limit,
      hasMore: false
    };
  }

  // Auto-fetch mode: loop through all pages
  const allItems: T[] = [];
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    const response = await fetcher(offset, autoFetchPageSize);

    // Extract items from response
    const pageItems: T[] = Array.isArray(response)
      ? response
      : (response.items || []);

    allItems.push(...pageItems);

    // Check if there are more pages
    if (Array.isArray(response)) {
      // Array response means no pagination metadata - assume we got all items
      hasMore = false;
    } else {
      // Paginated response - continue if we got a full page
      // NOTE: HacknPlan API's 'total' field returns count of items in current page,
      // NOT total across all pages, so we check if we got a full page instead
      hasMore = pageItems.length >= autoFetchPageSize;
      offset += autoFetchPageSize;
    }
  }

  return allItems;
}
