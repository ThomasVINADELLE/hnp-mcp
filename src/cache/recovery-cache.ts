/**
 * Recovery cache for deleted work items with LRU eviction and concurrency control.
 *
 * Stores work item data before deletion for potential recovery. Uses an LRU
 * eviction policy to manage memory. The cache is intended for crash resilience
 * and manual recovery operations.
 *
 * Key features:
 * - LRU eviction with evicted entry tracking
 * - Concurrency-safe persistence via async-mutex
 * - Lock mechanism to prevent recovery during active deletion
 * - Status tracking for crash resilience (pending_deletion -> deleted)
 *
 * @example
 * ```typescript
 * import { getOrCreateRecoveryCache, resetRecoveryCache } from './recovery-cache.js';
 *
 * const cache = getOrCreateRecoveryCache();
 * cache.store(123, workItem, 'del_token_123');
 * cache.updateStatus(123, workItem.workItemId, 'deleted');
 * ```
 */

import { Mutex } from 'async-mutex';
import path from 'path';
import type {
  RecoveryCacheEntry,
  RecoveryCacheStats,
  DeletionStatus,
  RecoveryCacheFile,
} from '../types/recovery.js';
import { RECOVERY_CACHE_SCHEMA_VERSION } from '../types/recovery.js';
import type { HacknPlanWorkItem } from '../types/hacknplan.js';
import {
  FileSystemAdapter,
  defaultFileSystem,
} from '../utils/filesystem-adapter.js';

/** Default maximum cache capacity */
const DEFAULT_RECOVERY_CACHE_CAPACITY = 1000;

/** Default lock expiration in milliseconds (15 minutes) */
const DEFAULT_LOCK_EXPIRATION_MS = 15 * 60 * 1000;

/** TTL for recovery entries (very long - 30 days in ms) */
const RECOVERY_ENTRY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Path to cache file for disk persistence */
const CACHE_FILE_PATH = '.cache/deletion-backup.json';

/**
 * Validates that a work item has all required fields.
 *
 * @param item - Object to validate
 * @returns True if item has all required HacknPlanWorkItem fields
 */
export function validateWorkItem(item: unknown): item is HacknPlanWorkItem {
  if (typeof item !== 'object' || item === null) {
    return false;
  }

  const obj = item as Record<string, unknown>;

  return (
    typeof obj.workItemId === 'number' &&
    typeof obj.title === 'string' &&
    typeof obj.categoryId === 'number' &&
    typeof obj.stageId === 'number' &&
    typeof obj.isCompleted === 'boolean'
  );
}

/**
 * Gets the configured recovery cache capacity.
 *
 * Reads from HACKNPLAN_DELETION_CACHE_SIZE environment variable,
 * falling back to 1000 if not set or invalid.
 *
 * @returns Cache capacity
 */
export function getCacheCapacity(): number {
  const envValue = process.env.HACKNPLAN_DELETION_CACHE_SIZE;
  if (envValue) {
    const parsed = parseInt(envValue, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_RECOVERY_CACHE_CAPACITY;
}

/**
 * Internal cache entry with expiration tracking.
 */
interface InternalCacheEntry {
  entry: RecoveryCacheEntry;
  expires: number;
}

/**
 * LRU Recovery Cache implementation.
 *
 * Uses a Map for O(1) access with manual LRU ordering via delete/re-add pattern.
 * Tracks evicted entries for caller awareness of data loss.
 */
export class RecoveryLRUCache {
  private cache: Map<string, InternalCacheEntry>;
  private readonly maxCapacity: number;
  /** Mutex for concurrent persistence operations */
  public readonly persistMutex: Mutex;

  /**
   * Creates a new recovery cache.
   *
   * @param capacity - Maximum number of entries (default: from env or 1000)
   */
  constructor(capacity?: number) {
    this.maxCapacity = capacity ?? getCacheCapacity();
    this.cache = new Map();
    this.persistMutex = new Mutex();
  }

  /**
   * Generates cache key from project and work item IDs.
   */
  private makeKey(projectId: number, workItemId: number): string {
    return `${projectId}-${workItemId}`;
  }

  /**
   * Stores a work item for potential recovery.
   *
   * Validates the work item before storage. If the cache is at capacity,
   * the least recently used entry is evicted and returned.
   *
   * @param projectId - Project ID containing the work item
   * @param workItem - Full work item data to preserve
   * @param deletedByToken - Confirmation token that initiated deletion
   * @param status - Initial status (default: 'pending_deletion')
   * @returns Evicted entry if cache was full, null otherwise
   * @throws Error if work item validation fails
   *
   * @example
   * ```typescript
   * const evicted = cache.store(123, workItem, 'del_token_abc');
   * if (evicted) {
   *   console.log(`Evicted item ${evicted.workItem.workItemId}`);
   * }
   * ```
   */
  store(
    projectId: number,
    workItem: HacknPlanWorkItem,
    deletedByToken: string,
    status: DeletionStatus = 'pending_deletion'
  ): RecoveryCacheEntry | null {
    // Validate work item has required fields
    if (!validateWorkItem(workItem)) {
      throw new Error(
        `Invalid work item data: missing required fields. Got: ${JSON.stringify({
          workItemId: (workItem as Record<string, unknown>).workItemId,
          title: (workItem as Record<string, unknown>).title,
          categoryId: (workItem as Record<string, unknown>).categoryId,
          stageId: (workItem as Record<string, unknown>).stageId,
          isCompleted: (workItem as Record<string, unknown>).isCompleted,
        })}`
      );
    }

    const key = this.makeKey(projectId, workItem.workItemId);

    // Create the recovery entry
    const entry: RecoveryCacheEntry = {
      projectId,
      workItem,
      deletedByToken,
      status,
      deletedAt: status === 'deleted' ? new Date().toISOString() : undefined,
    };

    const internalEntry: InternalCacheEntry = {
      entry,
      expires: Date.now() + RECOVERY_ENTRY_TTL_MS,
    };

    // If key exists, delete first to update LRU order
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }

    // Track what we might evict
    let evictedEntry: RecoveryCacheEntry | null = null;

    // Check if we need to evict before adding
    if (this.cache.size >= this.maxCapacity) {
      // Get oldest entry (first in Map iteration order)
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.cache.get(oldestKey);
        if (oldest) {
          evictedEntry = oldest.entry;
        }
        this.cache.delete(oldestKey);
      }
    }

    // Add new entry (at end = most recently used)
    this.cache.set(key, internalEntry);

    return evictedEntry;
  }

  /**
   * Retrieves a cache entry by project and work item ID.
   *
   * Accessing an entry moves it to the end (most recently used).
   * Returns null if entry doesn't exist or has expired.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @returns Cache entry or null
   */
  get(projectId: number, workItemId: number): RecoveryCacheEntry | null {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (!cached) {
      return null;
    }

    // Check expiration
    if (Date.now() > cached.expires) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (most recently used) - delete and re-add
    this.cache.delete(key);
    this.cache.set(key, cached);

    return cached.entry;
  }

  /**
   * Updates the status of an existing entry.
   *
   * Used for crash resilience to track deletion progress:
   * - 'pending_deletion': Staged but not yet deleted from API
   * - 'deleted': Successfully deleted from API
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @param status - New status
   */
  updateStatus(
    projectId: number,
    workItemId: number,
    status: DeletionStatus
  ): void {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached) {
      cached.entry.status = status;
      if (status === 'deleted' && !cached.entry.deletedAt) {
        cached.entry.deletedAt = new Date().toISOString();
      }
    }
  }

  /**
   * Locks an item to prevent recovery during deletion.
   *
   * The lock expires after the specified duration to handle crash scenarios.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @param expiresIn - Lock duration in ms (default: 15 minutes)
   */
  lockForDeletion(
    projectId: number,
    workItemId: number,
    expiresIn: number = DEFAULT_LOCK_EXPIRATION_MS
  ): void {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached) {
      const expireDate = new Date(Date.now() + expiresIn);
      cached.entry.lock = {
        lockedForDeletion: true,
        lockExpires: expireDate.toISOString(),
      };
    }
  }

  /**
   * Checks if an item is currently locked for deletion.
   *
   * Automatically clears expired locks.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @returns True if item is locked and lock hasn't expired
   */
  isLocked(projectId: number, workItemId: number): boolean {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (!cached?.entry.lock) {
      return false;
    }

    const now = new Date();
    const expires = new Date(cached.entry.lock.lockExpires!);

    if (now > expires) {
      // Lock expired, clear it
      delete cached.entry.lock;
      return false;
    }

    return cached.entry.lock.lockedForDeletion;
  }

  /**
   * Unlocks an item after deletion is complete.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   */
  unlock(projectId: number, workItemId: number): void {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached?.entry.lock) {
      delete cached.entry.lock;
    }
  }

  /**
   * Marks an item as recovered.
   *
   * Records the recovery timestamp and new work item ID.
   *
   * @param projectId - Project ID
   * @param workItemId - Original work item ID
   * @param newWorkItemId - New work item ID after recovery
   */
  markRecovered(
    projectId: number,
    workItemId: number,
    newWorkItemId: number
  ): void {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached) {
      cached.entry.recoveredAt = new Date().toISOString();
      cached.entry.recoveredToId = newWorkItemId;
    }
  }

  /**
   * Removes an entry from the cache.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @returns True if entry was removed
   */
  remove(projectId: number, workItemId: number): boolean {
    const key = this.makeKey(projectId, workItemId);
    return this.cache.delete(key);
  }

  /**
   * Gets comprehensive cache statistics.
   *
   * @returns Statistics including entry counts, utilization, and breakdowns
   */
  getStats(): RecoveryCacheStats {
    const entriesByProject: Record<number, number> = {};
    const entriesByStatus: Record<DeletionStatus, number> = {
      pending_deletion: 0,
      deleted: 0,
    };

    let oldestEntry: string | undefined;
    let newestEntry: string | undefined;
    let pendingDeletions = 0;
    let deletedItems = 0;
    let recoveredItems = 0;

    for (const [_, cached] of this.cache) {
      const entry = cached.entry;

      // By project
      entriesByProject[entry.projectId] =
        (entriesByProject[entry.projectId] || 0) + 1;

      // By status
      entriesByStatus[entry.status]++;

      if (entry.status === 'pending_deletion') pendingDeletions++;
      if (entry.status === 'deleted') deletedItems++;
      if (entry.recoveredAt) recoveredItems++;

      // Timestamp tracking (use deletedAt or creation time from work item if available)
      const timestamp = entry.deletedAt;
      if (timestamp) {
        if (!oldestEntry || timestamp < oldestEntry) oldestEntry = timestamp;
        if (!newestEntry || timestamp > newestEntry) newestEntry = timestamp;
      }
    }

    const totalEntries = this.cache.size;

    return {
      totalEntries,
      capacity: this.maxCapacity,
      utilizationPercent: Math.round((totalEntries / this.maxCapacity) * 100),
      oldestEntry,
      newestEntry,
      entriesByProject,
      entriesByStatus,
      pendingDeletions,
      deletedItems,
      recoveredItems,
    };
  }

  /**
   * Gets all entries in the cache.
   *
   * @returns Array of all cache entries
   */
  getAllEntries(): RecoveryCacheEntry[] {
    const entries: RecoveryCacheEntry[] = [];
    const now = Date.now();

    for (const [key, cached] of this.cache) {
      // Skip expired entries
      if (now > cached.expires) {
        this.cache.delete(key);
        continue;
      }
      entries.push(cached.entry);
    }

    return entries;
  }

  /**
   * Gets entries filtered by project.
   *
   * @param projectId - Project ID to filter by
   * @returns Array of entries for the specified project
   */
  getEntriesByProject(projectId: number): RecoveryCacheEntry[] {
    return this.getAllEntries().filter((e) => e.projectId === projectId);
  }

  /**
   * Gets entries filtered by status.
   *
   * @param status - Deletion status to filter by
   * @returns Array of entries with the specified status
   */
  getEntriesByStatus(status: DeletionStatus): RecoveryCacheEntry[] {
    return this.getAllEntries().filter((e) => e.status === status);
  }

  /**
   * Loads entries from an array (for persistence restore).
   *
   * Used to restore cache from disk persistence.
   * Does not validate - assumes pre-validated data.
   *
   * @param entries - Array of entries to load
   * @returns Number of entries loaded
   */
  loadEntries(entries: RecoveryCacheEntry[]): number {
    let loaded = 0;

    for (const entry of entries) {
      const key = this.makeKey(entry.projectId, entry.workItem.workItemId);

      const internalEntry: InternalCacheEntry = {
        entry,
        expires: Date.now() + RECOVERY_ENTRY_TTL_MS,
      };

      // Don't evict during load - just add up to capacity
      if (this.cache.size < this.maxCapacity) {
        this.cache.set(key, internalEntry);
        loaded++;
      }
    }

    return loaded;
  }

  /**
   * Clears all entries from the cache.
   *
   * @returns Number of entries removed
   */
  clear(): number {
    const count = this.cache.size;
    this.cache.clear();
    return count;
  }

  /**
   * Gets the current number of entries.
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Gets the maximum capacity.
   */
  get capacity(): number {
    return this.maxCapacity;
  }
}

// ============================================================================
// Disk Persistence Functions
// ============================================================================

/**
 * Ensures the .cache directory exists.
 *
 * @param fs - Filesystem adapter (for testing)
 */
export async function ensureCacheDirectory(
  fs: FileSystemAdapter = defaultFileSystem
): Promise<void> {
  const cacheDir = path.dirname(CACHE_FILE_PATH);
  try {
    await fs.mkdir(cacheDir, { recursive: true });
  } catch (err: any) {
    if (err.code !== 'EEXIST') throw err;
  }
}

/**
 * Validates that parsed data is a valid cache file structure.
 *
 * @param data - Parsed JSON data
 * @returns True if data matches RecoveryCacheFile schema
 */
function isValidCacheFile(data: unknown): data is RecoveryCacheFile {
  if (typeof data !== 'object' || data === null) return false;
  const obj = data as Record<string, unknown>;

  return (
    typeof obj.schemaVersion === 'number' &&
    typeof obj.lastSaved === 'string' &&
    Array.isArray(obj.entries)
  );
}

/**
 * Migrates cache schema to current version.
 *
 * Currently at v1, no migration needed. Future versions will add
 * migration logic here.
 *
 * @param data - Cache file data with older schema
 * @returns Migrated cache file
 */
function migrateCacheSchema(data: RecoveryCacheFile): RecoveryCacheFile {
  // Currently at v1, no migration needed
  // Future: add migration logic for schema changes
  // Example: if (data.schemaVersion === 1) { /* migrate v1 -> v2 */ }
  return data;
}

/**
 * Saves the recovery cache to disk with atomic write.
 *
 * Uses the cache's persistMutex to prevent concurrent writes.
 * Writes to a temp file first, then atomically renames to ensure
 * crash safety - if the process dies mid-write, the original file
 * remains intact.
 *
 * @param fs - Filesystem adapter (for testing)
 * @returns Result with success status and optional error
 *
 * @example
 * ```typescript
 * const result = await saveRecoveryCacheToDisk();
 * if (!result.success) {
 *   console.error('Failed to save:', result.error);
 * }
 * ```
 */
export async function saveRecoveryCacheToDisk(
  fs: FileSystemAdapter = defaultFileSystem
): Promise<{ success: boolean; error?: string }> {
  const cache = getOrCreateRecoveryCache();

  // Acquire mutex to prevent concurrent persist operations
  const release = await cache.persistMutex.acquire();

  try {
    await ensureCacheDirectory(fs);

    const entries = cache.getAllEntries();

    const cacheFile: RecoveryCacheFile = {
      schemaVersion: RECOVERY_CACHE_SCHEMA_VERSION,
      lastSaved: new Date().toISOString(),
      entries,
    };

    // Atomic write: write to .tmp then rename
    const tempPath = `${CACHE_FILE_PATH}.tmp`;
    const content = JSON.stringify(cacheFile, null, 2);

    await fs.write(tempPath, content);
    await fs.rename(tempPath, CACHE_FILE_PATH);

    return { success: true };
  } catch (err: any) {
    // Clean up temp file if it exists
    try {
      await fs.unlink(`${CACHE_FILE_PATH}.tmp`);
    } catch {
      // Ignore - temp file may not exist
    }

    if (err.code === 'ENOSPC') {
      console.error('Disk full - recovery cache NOT persisted');
      return { success: false, error: 'disk_full' };
    }

    console.error('Failed to persist recovery cache:', err);
    return { success: false, error: err.message };
  } finally {
    release();
  }
}

/**
 * Loads the recovery cache from disk.
 *
 * Handles various failure scenarios:
 * - Missing file (first run): Returns success with 0 entries
 * - JSON corruption: Backs up corrupted file, starts fresh
 * - Invalid schema: Backs up invalid file, starts fresh
 * - Schema version mismatch: Migrates to current version
 *
 * @param fs - Filesystem adapter (for testing)
 * @returns Result with entries loaded count and any warnings
 *
 * @example
 * ```typescript
 * const result = await loadRecoveryCacheFromDisk();
 * console.log(`Loaded ${result.entriesLoaded} entries`);
 * result.warnings.forEach(w => console.warn(w));
 * ```
 */
export async function loadRecoveryCacheFromDisk(
  fs: FileSystemAdapter = defaultFileSystem
): Promise<{ success: boolean; entriesLoaded: number; warnings: string[] }> {
  const warnings: string[] = [];

  try {
    const content = await fs.read(CACHE_FILE_PATH);

    if (!content) {
      // File doesn't exist - this is OK for first run
      return { success: true, entriesLoaded: 0, warnings: [] };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      // JSON corruption - backup and start fresh
      const backupPath = `${CACHE_FILE_PATH}.corrupt-${Date.now()}`;
      await fs.rename(CACHE_FILE_PATH, backupPath);
      warnings.push(`Cache file corrupted, backed up to ${backupPath}`);
      return { success: true, entriesLoaded: 0, warnings };
    }

    // Schema validation
    if (!isValidCacheFile(parsed)) {
      const backupPath = `${CACHE_FILE_PATH}.invalid-${Date.now()}`;
      await fs.rename(CACHE_FILE_PATH, backupPath);
      warnings.push(`Cache schema invalid, backed up to ${backupPath}`);
      return { success: true, entriesLoaded: 0, warnings };
    }

    // Schema migration (if needed in future)
    let cacheFile = parsed;
    if (cacheFile.schemaVersion < RECOVERY_CACHE_SCHEMA_VERSION) {
      warnings.push(
        `Migrating cache from schema v${cacheFile.schemaVersion} to v${RECOVERY_CACHE_SCHEMA_VERSION}`
      );
      cacheFile = migrateCacheSchema(cacheFile);
    }

    // Load entries into cache
    const cache = getOrCreateRecoveryCache();
    const loaded = cache.loadEntries(cacheFile.entries);

    return { success: true, entriesLoaded: loaded, warnings };
  } catch (err: any) {
    console.error('Failed to load recovery cache:', err);
    return { success: false, entriesLoaded: 0, warnings: [err.message] };
  }
}

/**
 * HTTP request context for API calls (injected from handler).
 */
interface HttpRequestContext {
  httpRequest: (path: string, method: string) => Promise<unknown>;
}

/**
 * Recovers from pending deletions on startup (crash resilience).
 *
 * Checks for items with status='pending_deletion' and validates they
 * still exist in the HacknPlan API. This handles the case where the
 * process crashed after staging items but before confirming deletion.
 *
 * Without API context, assumes deletion occurred (conservative approach
 * for offline recovery).
 *
 * @param ctx - Optional HTTP request context for API verification
 * @returns Count of recovered and deleted items
 *
 * @example
 * ```typescript
 * // With API context (can verify item existence)
 * const result = await recoverPendingDeletions(ctx);
 * console.log(`Recovered: ${result.recovered}, Deleted: ${result.deleted}`);
 *
 * // Without API context (offline mode)
 * const result = await recoverPendingDeletions();
 * ```
 */
export async function recoverPendingDeletions(
  ctx?: HttpRequestContext
): Promise<{ recovered: number; deleted: number }> {
  const cache = getOrCreateRecoveryCache();
  const pendingEntries = cache.getEntriesByStatus('pending_deletion');

  if (pendingEntries.length === 0) {
    return { recovered: 0, deleted: 0 };
  }

  console.log(
    `Found ${pendingEntries.length} pending deletions from previous session`
  );

  let recovered = 0;
  let deleted = 0;

  for (const entry of pendingEntries) {
    if (!ctx) {
      // No API context - mark as deleted (assume deletion occurred)
      cache.updateStatus(entry.projectId, entry.workItem.workItemId, 'deleted');
      deleted++;
      continue;
    }

    try {
      // Check if item still exists in HacknPlan
      const response = await ctx.httpRequest(
        `/projects/${entry.projectId}/workitems/${entry.workItem.workItemId}`,
        'GET'
      );

      if (response) {
        // Item still exists - deletion didn't complete
        console.log(`Recovered pending deletion: ${entry.workItem.workItemId}`);
        cache.remove(entry.projectId, entry.workItem.workItemId);
        recovered++;
      }
    } catch (err: any) {
      if (err.status === 404) {
        // Item was deleted successfully
        cache.updateStatus(
          entry.projectId,
          entry.workItem.workItemId,
          'deleted'
        );
        deleted++;
      } else {
        // Unknown error - keep as pending
        console.warn(
          `Could not verify status of work item ${entry.workItem.workItemId}:`,
          err
        );
      }
    }
  }

  // Persist updated statuses
  await saveRecoveryCacheToDisk();

  return { recovered, deleted };
}

// ============================================================================
// Singleton Management
// ============================================================================

/** Singleton cache instance */
let recoveryCacheInstance: RecoveryLRUCache | null = null;

/** Flag to track if auto-load has been attempted */
let autoLoadAttempted = false;

/**
 * Gets or creates the singleton recovery cache.
 *
 * On first access, automatically triggers async disk load. The load
 * happens in the background and doesn't block cache creation.
 *
 * @param capacity - Optional capacity override (only used on first creation)
 * @returns The singleton cache instance
 *
 * @example
 * ```typescript
 * const cache = getOrCreateRecoveryCache();
 * cache.store(projectId, workItem, token);
 * ```
 */
export function getOrCreateRecoveryCache(
  capacity?: number
): RecoveryLRUCache {
  if (!recoveryCacheInstance) {
    const cacheCapacity = capacity ?? getCacheCapacity();
    recoveryCacheInstance = new RecoveryLRUCache(cacheCapacity);

    // Auto-load from disk on first access (non-blocking)
    if (!autoLoadAttempted) {
      autoLoadAttempted = true;
      loadRecoveryCacheFromDisk()
        .then((result) => {
          if (result.entriesLoaded > 0) {
            console.log(
              `Loaded ${result.entriesLoaded} entries from recovery cache`
            );
          }
          if (result.warnings.length > 0) {
            result.warnings.forEach((w) => console.warn(w));
          }
        })
        .catch((err) => {
          console.error('Failed to auto-load recovery cache:', err);
        });
    }
  }
  return recoveryCacheInstance;
}

/**
 * Resets the singleton cache instance.
 *
 * Primarily for testing. Clears all data, destroys the instance,
 * and resets the auto-load flag so next access will trigger disk load.
 *
 * @internal
 */
export function resetRecoveryCache(): void {
  if (recoveryCacheInstance) {
    recoveryCacheInstance.clear();
    recoveryCacheInstance = null;
  }
  autoLoadAttempted = false;
}

/**
 * Checks if the recovery cache is ready for operations.
 *
 * @returns True if cache is initialized
 */
export function isRecoveryCacheReady(): boolean {
  try {
    getOrCreateRecoveryCache();
    return true;
  } catch {
    return false;
  }
}
