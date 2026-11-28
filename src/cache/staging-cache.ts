/**
 * Staging cache for pending deletion confirmations.
 *
 * Uses the existing LRU cache implementation to store pending deletions
 * with automatic TTL-based expiration. Each deletion request is assigned
 * a unique confirmation token that must be used to confirm or cancel.
 *
 * @example
 * ```typescript
 * import { stageDeletion, getStagedDeletion, cancelDeletion } from './staging-cache.js';
 *
 * // Stage a deletion
 * const token = stageDeletion({
 *   projectId: 123,
 *   workItemIds: [1, 2, 3],
 *   workItems: [...],
 * });
 *
 * // Later, retrieve or cancel
 * const staged = getStagedDeletion(token);
 * cancelDeletion(token);
 * ```
 */

import { LRUCache } from '../core/cache.js';
import type {
  StagedDeletion,
  StageDeletionInput,
  DeletionPreview,
  StagingCacheConfig,
} from '../types/deletion.js';

/** Default maximum number of concurrent pending deletions */
const DEFAULT_MAX_SIZE = 100;

/** Default TTL: 15 minutes in milliseconds */
const DEFAULT_TTL_MS = 900000;

/**
 * Singleton staging cache instance.
 * Uses existing LRUCache with TTL support.
 */
let stagingCacheInstance: LRUCache<StagedDeletion> | null = null;

/** Current TTL configuration */
let currentTtlMs = DEFAULT_TTL_MS;

/**
 * Initializes or returns the singleton staging cache.
 *
 * @param config - Optional configuration override
 * @returns The staging cache instance
 */
function getOrCreateCache(config?: StagingCacheConfig): LRUCache<StagedDeletion> {
  if (!stagingCacheInstance) {
    const maxSize = config?.maxSize ?? DEFAULT_MAX_SIZE;
    currentTtlMs = config?.ttl ?? DEFAULT_TTL_MS;
    stagingCacheInstance = new LRUCache<StagedDeletion>(maxSize);
  }
  return stagingCacheInstance;
}

/**
 * Generates a unique confirmation token.
 *
 * Format: `del_${timestamp}_${randomHex}`
 *
 * Uses crypto.randomUUID when available (Node.js 14.17+),
 * falls back to Math.random for older environments.
 *
 * @returns Unique confirmation token
 *
 * @example
 * ```typescript
 * const token = generateConfirmationToken();
 * // "del_1734469200000_a1b2c3d4e5f6"
 * ```
 */
export function generateConfirmationToken(): string {
  const timestamp = Date.now();

  // Try crypto.randomUUID first (Node.js 14.17+)
  let randomPart: string;
  try {
    // Use crypto.randomUUID and extract a portion
    const uuid = crypto.randomUUID();
    randomPart = uuid.replace(/-/g, '').substring(0, 12);
  } catch {
    // Fallback to Math.random
    randomPart = Math.random().toString(36).substring(2, 14);
  }

  return `del_${timestamp}_${randomPart}`;
}

/**
 * Stages a deletion for confirmation.
 *
 * Stores the work items and generates a preview. The deletion
 * will automatically expire after the configured TTL (default 15 minutes).
 *
 * @param input - Deletion data including project ID, work item IDs, and full work items
 * @param preview - Pre-calculated preview data
 * @param config - Optional cache configuration
 * @returns The confirmation token to use for confirm/cancel
 *
 * @example
 * ```typescript
 * const token = stageDeletion({
 *   projectId: 123,
 *   workItemIds: [1, 2, 3],
 *   workItems: fetchedWorkItems,
 * }, previewData);
 * ```
 */
export function stageDeletion(
  input: StageDeletionInput,
  preview: DeletionPreview,
  config?: StagingCacheConfig
): string {
  const cache = getOrCreateCache(config);
  const token = generateConfirmationToken();
  const ttl = config?.ttl ?? currentTtlMs;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttl);

  const staged: StagedDeletion = {
    token,
    projectId: input.projectId,
    workItemIds: input.workItemIds,
    workItems: input.workItems,
    preview,
    stagedAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  cache.set(token, staged, ttl);

  return token;
}

/**
 * Retrieves a staged deletion by its confirmation token.
 *
 * Returns null if the token doesn't exist or has expired.
 *
 * @param token - The confirmation token
 * @returns The staged deletion data or null
 *
 * @example
 * ```typescript
 * const staged = getStagedDeletion('del_1734469200000_abc123');
 * if (staged) {
 *   console.log(`Found ${staged.workItemIds.length} items staged for deletion`);
 * }
 * ```
 */
export function getStagedDeletion(token: string): StagedDeletion | null {
  const cache = getOrCreateCache();
  return cache.get(token);
}

/**
 * Cancels a staged deletion and removes it from the cache.
 *
 * @param token - The confirmation token
 * @returns Number of items that were released (0 if token not found)
 *
 * @example
 * ```typescript
 * const released = cancelDeletion('del_1734469200000_abc123');
 * console.log(`Released ${released} items from staging`);
 * ```
 */
export function cancelDeletion(token: string): number {
  const cache = getOrCreateCache();
  const staged = cache.get(token);

  if (!staged) {
    return 0;
  }

  const itemCount = staged.workItemIds.length;
  cache.delete(token);
  return itemCount;
}

/**
 * Removes a staged deletion after successful confirmation.
 *
 * This is similar to cancelDeletion but semantically different -
 * used after the deletion has been executed.
 *
 * @param token - The confirmation token
 * @returns True if the token was found and removed
 */
export function consumeStagedDeletion(token: string): boolean {
  const cache = getOrCreateCache();
  return cache.delete(token);
}

/**
 * Checks if the staging cache is ready for operations.
 *
 * @returns True if the cache is initialized and operational
 */
export function isStagingCacheReady(): boolean {
  try {
    getOrCreateCache();
    return true;
  } catch {
    return false;
  }
}

/**
 * Gets the current number of staged deletions.
 *
 * @returns Number of pending deletions in the cache
 */
export function getStagedDeletionCount(): number {
  const cache = getOrCreateCache();
  return cache.size;
}

/**
 * Clears all staged deletions.
 *
 * Use with caution - all pending confirmations will be lost.
 */
export function clearStagingCache(): void {
  const cache = getOrCreateCache();
  cache.clear();
}

/**
 * Resets the staging cache singleton (for testing).
 *
 * @internal
 */
export function resetStagingCache(): void {
  if (stagingCacheInstance) {
    stagingCacheInstance.clear();
    stagingCacheInstance = null;
  }
  currentTtlMs = DEFAULT_TTL_MS;
}
