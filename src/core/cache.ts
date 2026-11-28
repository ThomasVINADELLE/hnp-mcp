/**
 * LRU (Least Recently Used) Cache implementation with TTL (Time To Live) support.
 *
 * Uses optimized O(1) doubly-linked list implementation for all operations.
 * Provides automatic eviction of least-recently-used entries when the cache reaches
 * its maximum size, and automatic expiration of entries after their TTL expires.
 *
 * @template T - The type of values stored in the cache
 *
 * @example
 * ```typescript
 * const cache = new LRUCache<string>(100); // Max 100 entries
 * cache.set('user:123', userData, 300000); // Store for 5 minutes (O(1))
 * const data = cache.get('user:123'); // Retrieve from cache (O(1))
 * ```
 */

import { LRUCacheOptimized } from './lru-cache-optimized.js';

/**
 * LRU Cache with TTL support and O(1) operations.
 *
 * This is a wrapper around LRUCacheOptimized that maintains backward compatibility
 * with the original Map-based interface while providing 5-10x performance improvement.
 */
export class LRUCache<T = unknown> extends LRUCacheOptimized<T> {
  /**
   * Creates a new LRU cache instance with O(1) operations.
   *
   * @param maxSize - Maximum number of entries to store (default: 1000)
   */
  constructor(maxSize: number = 1000) {
    super(maxSize);
  }
}

/**
 * Generates a deterministic cache key from an endpoint and parameters.
 *
 * Sorts parameter keys alphabetically to ensure the same parameters always
 * produce the same cache key, regardless of insertion order.
 *
 * @param endpoint - API endpoint path (e.g., "/projects/123/workitems")
 * @param params - Query parameters or request body
 * @returns Deterministic cache key string
 *
 * @example
 * ```typescript
 * const key1 = getCacheKey('/projects/123', { boardId: 456, stageId: 1 });
 * const key2 = getCacheKey('/projects/123', { stageId: 1, boardId: 456 });
 * // key1 === key2 (deterministic regardless of param order)
 * ```
 */
export function getCacheKey(endpoint: string, params: Record<string, unknown> = {}): string {
  // Sort keys for deterministic hashing
  const sortedParams = Object.keys(params)
    .sort()
    .reduce((acc, key) => {
      acc[key] = params[key];
      return acc;
    }, {} as Record<string, unknown>);
  return `${endpoint}:${JSON.stringify(sortedParams)}`;
}

/**
 * Invalidates cache entries matching a pattern.
 *
 * Used to surgically invalidate cache entries when data is modified,
 * e.g., invalidate all work items for a specific project.
 *
 * @param cache - LRU cache instance
 * @param pattern - Pattern to match against cache keys (substring match)
 *
 * @example
 * ```typescript
 * // Invalidate all work items for project 123
 * invalidateCache(cache, '/projects/123/workitems');
 *
 * // Invalidate all cached data for project 123
 * invalidateCache(cache, '/projects/123');
 * ```
 */
export function invalidateCache(cache: LRUCache, pattern: string): void {
  for (const key of cache.keys()) {
    if (key.includes(pattern)) {
      cache.delete(key);
    }
  }
}
