/**
 * Time tracking cache for automatic time logging with LRU eviction and concurrency control.
 *
 * Tracks work item activity to enable automatic time logging. Uses an LRU
 * eviction policy to manage memory. Active entries are persisted to disk
 * for crash resilience.
 *
 * Key features:
 * - LRU eviction (active entries only, completed can be manually cleared)
 * - Concurrency-safe persistence via async-mutex
 * - Automatic activity timestamp updates
 * - Accumulated hours tracking
 *
 * @example
 * ```typescript
 * import { getOrCreateTimeTrackingCache } from './time-tracking-cache.js';
 *
 * const cache = getOrCreateTimeTrackingCache();
 * await cache.startTracking(123, 456);
 * await cache.updateTracking(123, 456, 2.5);
 * await cache.completeTracking(123, 456);
 * ```
 */

import { Mutex } from 'async-mutex';
import path from 'path';
import type {
  TimeTrackingEntry,
  TimeTrackingFile,
  TimeTrackingStats,
  TimeTrackingStatus,
} from '../types/time-tracking.js';
import { TIME_TRACKING_SCHEMA_VERSION } from '../types/time-tracking.js';
import {
  FileSystemAdapter,
  defaultFileSystem,
} from '../utils/filesystem-adapter.js';

/** Default maximum cache capacity */
const DEFAULT_TIME_TRACKING_CACHE_CAPACITY = 500;

/** TTL for active entries (7 days in ms) */
const ACTIVE_ENTRY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** TTL for completed entries (30 days in ms) */
const COMPLETED_ENTRY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Path to cache file for disk persistence */
const CACHE_FILE_PATH = '.cache/time-tracking.json';

/** Debounce interval for auto-save after modifications (ms) */
const PERSISTENCE_DEBOUNCE_MS = 100;

/** Periodic background save interval (5 minutes) */
const PERIODIC_SAVE_INTERVAL_MS = 5 * 60 * 1000;

/** Module-level state for persistence scheduling */
let persistenceTimer: NodeJS.Timeout | null = null;
let periodicSaveTimer: NodeJS.Timeout | null = null;

/**
 * Schedules a debounced persistence operation.
 *
 * Clears any pending timer and schedules a new one. This ensures
 * multiple rapid modifications only trigger one save operation.
 */
function schedulePersistence(): void {
  if (persistenceTimer) {
    clearTimeout(persistenceTimer);
  }

  persistenceTimer = setTimeout(() => {
    saveTimeTrackingCacheToDisk().catch((err) =>
      console.error('Auto-save failed:', err)
    );
    persistenceTimer = null;
  }, PERSISTENCE_DEBOUNCE_MS);
}

/**
 * Initializes periodic background save.
 *
 * Called once on first cache creation. Saves every 5 minutes
 * to ensure data isn't lost even with light activity.
 */
function initializePeriodicSave(): void {
  if (periodicSaveTimer === null) {
    periodicSaveTimer = setInterval(() => {
      saveTimeTrackingCacheToDisk().catch((err) =>
        console.error('Periodic save failed:', err)
      );
    }, PERIODIC_SAVE_INTERVAL_MS);

    // Unref the timer so it doesn't prevent process exit
    periodicSaveTimer.unref();
  }
}

/**
 * Gets the configured time tracking cache capacity.
 *
 * Reads from HACKNPLAN_TIME_TRACKING_CACHE_SIZE environment variable,
 * falling back to 500 if not set or invalid.
 *
 * @returns Cache capacity
 */
export function getCacheCapacity(): number {
  const envValue = process.env.HACKNPLAN_TIME_TRACKING_CACHE_SIZE;
  if (envValue) {
    const parsed = parseInt(envValue, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return DEFAULT_TIME_TRACKING_CACHE_CAPACITY;
}

/**
 * Internal cache entry with expiration tracking.
 */
interface InternalTimeTrackingEntry {
  entry: TimeTrackingEntry;
  expires: number;
}

/**
 * LRU Time Tracking Cache implementation.
 *
 * Uses a Map for O(1) access with manual LRU ordering via delete/re-add pattern.
 * Active entries have longer TTL and are prioritized for retention.
 */
export class TimeTrackingLRUCache {
  private cache: Map<string, InternalTimeTrackingEntry>;
  private readonly maxCapacity: number;
  /** Mutex for concurrent persistence operations */
  public readonly persistMutex: Mutex;

  /**
   * Creates a new time tracking cache.
   *
   * @param capacity - Maximum number of entries (default: from env or 500)
   */
  constructor(capacity?: number) {
    this.maxCapacity = capacity ?? getCacheCapacity();
    this.cache = new Map();
    this.persistMutex = new Mutex();

    // Initialize periodic background save on first cache creation
    initializePeriodicSave();
  }

  /**
   * Generates cache key from project and work item IDs.
   */
  private makeKey(projectId: number, workItemId: number): string {
    return `${projectId}-${workItemId}`;
  }

  /**
   * Gets the TTL for an entry based on its status.
   */
  private getTTL(status: TimeTrackingStatus): number {
    return status === 'active' ? ACTIVE_ENTRY_TTL_MS : COMPLETED_ENTRY_TTL_MS;
  }

  /**
   * Starts tracking time for a work item.
   *
   * Creates a new entry if one doesn't exist, or reactivates if completed.
   * Updates lastActivityAtMs to current time.
   *
   * @param projectId - Project ID containing the work item
   * @param workItemId - Work item ID to track
   * @returns Evicted entry if cache was full, null otherwise
   */
  async startTracking(
    projectId: number,
    workItemId: number
  ): Promise<TimeTrackingEntry | null> {
    const key = this.makeKey(projectId, workItemId);
    const existing = this.cache.get(key);
    const now = Date.now();

    if (existing) {
      // Reactivate or update existing entry
      existing.entry.status = 'active';
      existing.entry.lastActivityAtMs = now;
      existing.entry.currentSessionStartMs = now; // Start new session
      existing.expires = now + this.getTTL('active');

      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, existing);

      // Auto-save after changes
      schedulePersistence();

      return null;
    }

    // Create new entry
    const entry: TimeTrackingEntry = {
      projectId,
      workItemId,
      startedAtMs: now,
      lastActivityAtMs: now,
      currentSessionStartMs: now, // Start first session
      accumulatedHours: 0,
      pauseCount: 0,
      status: 'active',
    };

    const internalEntry: InternalTimeTrackingEntry = {
      entry,
      expires: now + this.getTTL('active'),
    };

    // Track what we might evict
    let evictedEntry: TimeTrackingEntry | null = null;

    // Check if we need to evict before adding
    if (this.cache.size >= this.maxCapacity) {
      // Evict oldest entry (first in Map iteration order)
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

    // Auto-save after changes
    schedulePersistence();

    return evictedEntry;
  }

  /**
   * Gets the tracking entry for a work item.
   *
   * Accessing an entry moves it to the end (most recently used).
   * Returns null if entry doesn't exist or has expired.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @returns Tracking entry or null
   */
  async getTracking(
    projectId: number,
    workItemId: number
  ): Promise<TimeTrackingEntry | null> {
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
   * Updates tracking entry with additional hours.
   *
   * Adds hours to accumulated total and updates lastActivityAtMs.
   * Creates entry if it doesn't exist.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   * @param hoursToAdd - Hours to add to accumulated total
   */
  async updateTracking(
    projectId: number,
    workItemId: number,
    hoursToAdd: number
  ): Promise<void> {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);
    const now = Date.now();

    if (cached) {
      cached.entry.accumulatedHours += hoursToAdd;
      cached.entry.lastActivityAtMs = now;
      cached.entry.status = 'active';
      cached.entry.currentSessionStartMs = now; // Start new session when manually adding hours
      cached.expires = now + this.getTTL('active');

      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, cached);

      // Auto-save after changes
      schedulePersistence();
    } else {
      // Create new entry with initial hours
      await this.startTracking(projectId, workItemId);
      const newEntry = this.cache.get(key);
      if (newEntry) {
        newEntry.entry.accumulatedHours = hoursToAdd;
        // Auto-save after changes
        schedulePersistence();
      }
    }
  }

  /**
   * Marks a tracking entry as completed.
   *
   * Changes status to 'completed' and updates lastActivityAtMs.
   * Completed entries have shorter TTL and can be cleared manually.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   */
  async completeTracking(
    projectId: number,
    workItemId: number
  ): Promise<void> {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached) {
      const now = Date.now();

      // Accumulate final session time if there's an active session
      if (cached.entry.currentSessionStartMs !== null) {
        const sessionMs = now - cached.entry.currentSessionStartMs;
        cached.entry.accumulatedHours += sessionMs / 3600000; // Convert ms to hours
      }

      cached.entry.status = 'completed';
      cached.entry.lastActivityAtMs = now;
      cached.entry.currentSessionStartMs = null; // No active session when completed
      cached.expires = now + this.getTTL('completed');

      // Auto-save after changes
      schedulePersistence();
    }
  }

  /**
   * Pauses tracking for a work item.
   *
   * Accumulates time from current session, sets status to 'paused',
   * and clears currentSessionStartMs.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   */
  async pauseTracking(
    projectId: number,
    workItemId: number
  ): Promise<void> {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached) {
      const now = Date.now();

      // Accumulate current session time if active
      if (cached.entry.currentSessionStartMs !== null) {
        const sessionMs = now - cached.entry.currentSessionStartMs;
        cached.entry.accumulatedHours += sessionMs / 3600000; // Convert ms to hours
      }

      cached.entry.status = 'paused';
      cached.entry.lastActivityAtMs = now;
      cached.entry.currentSessionStartMs = null; // No active session when paused
      cached.entry.pauseCount += 1;
      cached.expires = now + this.getTTL('active'); // Keep same TTL as active

      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, cached);

      // Auto-save after changes
      schedulePersistence();
    }
  }

  /**
   * Resumes tracking for a paused work item.
   *
   * Sets status to 'active' and starts a new session.
   *
   * @param projectId - Project ID
   * @param workItemId - Work item ID
   */
  async resumeTracking(
    projectId: number,
    workItemId: number
  ): Promise<void> {
    const key = this.makeKey(projectId, workItemId);
    const cached = this.cache.get(key);

    if (cached) {
      const now = Date.now();

      cached.entry.status = 'active';
      cached.entry.lastActivityAtMs = now;
      cached.entry.currentSessionStartMs = now; // Start new session
      cached.expires = now + this.getTTL('active');

      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, cached);

      // Auto-save after changes
      schedulePersistence();
    }
  }

  /**
   * Gets comprehensive cache statistics.
   *
   * @returns Statistics including counts, oldest/newest active entries, and project breakdown
   */
  async getStats(): Promise<TimeTrackingStats> {
    const byProject: Record<
      number,
      { active: number; paused: number; completed: number; totalHours: number }
    > = {};
    let totalActive = 0;
    let totalPaused = 0;
    let totalCompleted = 0;
    let oldestActive: TimeTrackingEntry | undefined;
    let newestActive: TimeTrackingEntry | undefined;

    const now = Date.now();

    for (const [key, cached] of this.cache) {
      // Skip expired entries
      if (now > cached.expires) {
        this.cache.delete(key);
        continue;
      }

      const entry = cached.entry;

      // By project
      if (!byProject[entry.projectId]) {
        byProject[entry.projectId] = { active: 0, paused: 0, completed: 0, totalHours: 0 };
      }
      byProject[entry.projectId].totalHours += entry.accumulatedHours;

      if (entry.status === 'active') {
        totalActive++;
        byProject[entry.projectId].active++;

        // Track oldest/newest active
        if (
          !oldestActive ||
          entry.startedAtMs < oldestActive.startedAtMs
        ) {
          oldestActive = entry;
        }
        if (
          !newestActive ||
          entry.startedAtMs > newestActive.startedAtMs
        ) {
          newestActive = entry;
        }
      } else if (entry.status === 'paused') {
        totalPaused++;
        byProject[entry.projectId].paused++;
      } else {
        totalCompleted++;
        byProject[entry.projectId].completed++;
      }
    }

    return {
      totalActive,
      totalPaused,
      totalCompleted,
      oldestActive,
      newestActive,
      byProject,
    };
  }

  /**
   * Clears completed entries.
   *
   * Optionally filters by age (lastActivityAtMs older than threshold).
   *
   * @param olderThanMs - Optional timestamp threshold (entries older than this are cleared)
   * @returns Number of entries removed
   */
  async clearCompleted(olderThanMs?: number): Promise<number> {
    let cleared = 0;
    const toDelete: string[] = [];

    for (const [key, cached] of this.cache) {
      if (cached.entry.status === 'completed') {
        if (!olderThanMs || cached.entry.lastActivityAtMs < olderThanMs) {
          toDelete.push(key);
        }
      }
    }

    for (const key of toDelete) {
      this.cache.delete(key);
      cleared++;
    }

    // Auto-save after changes if anything was removed
    if (cleared > 0) {
      schedulePersistence();
    }

    return cleared;
  }

  /**
   * Gets all entries in the cache.
   *
   * Filters out expired entries.
   *
   * @returns Array of all valid cache entries
   */
  getAllEntries(): TimeTrackingEntry[] {
    const entries: TimeTrackingEntry[] = [];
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
  getEntriesByProject(projectId: number): TimeTrackingEntry[] {
    return this.getAllEntries().filter((e) => e.projectId === projectId);
  }

  /**
   * Gets entries filtered by status.
   *
   * @param status - Status to filter by
   * @returns Array of entries with the specified status
   */
  getEntriesByStatus(status: TimeTrackingStatus): TimeTrackingEntry[] {
    return this.getAllEntries().filter((e) => e.status === status);
  }

  /**
   * Loads entries from an array (for persistence restore).
   *
   * Used to restore cache from disk persistence.
   * Recalculates expiration times based on current time.
   *
   * @param entries - Array of entries to load
   * @returns Number of entries loaded
   */
  loadEntries(entries: TimeTrackingEntry[]): number {
    let loaded = 0;
    const now = Date.now();

    for (const entry of entries) {
      const key = this.makeKey(entry.projectId, entry.workItemId);

      const internalEntry: InternalTimeTrackingEntry = {
        entry,
        expires: now + this.getTTL(entry.status),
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
 * @returns True if data matches TimeTrackingFile schema
 */
function isValidCacheFile(data: unknown): data is TimeTrackingFile {
  if (typeof data !== 'object' || data === null) return false;
  const obj = data as Record<string, unknown>;

  return (
    typeof obj.version === 'number' &&
    typeof obj.lastSaved === 'string' &&
    Array.isArray(obj.entries)
  );
}

/**
 * Migrates cache schema to current version.
 *
 * Handles migrations from v1 -> v2 (adds currentSessionStartMs, pauseCount).
 *
 * @param data - Cache file data with older schema
 * @returns Migrated cache file
 */
function migrateCacheSchema(data: TimeTrackingFile): TimeTrackingFile {
  // v1 -> v2: Add currentSessionStartMs and pauseCount
  if (data.version === 1) {
    data.entries = data.entries.map((entry: any) => ({
      ...entry,
      currentSessionStartMs: entry.status === 'active' ? entry.lastActivityAtMs : null,
      pauseCount: 0,
    }));
    data.version = 2;
  }

  return data;
}

/**
 * Saves the time tracking cache to disk with atomic write.
 *
 * Uses the cache's persistMutex to prevent concurrent writes.
 * Writes to a temp file first, then atomically renames to ensure
 * crash safety.
 *
 * @param fs - Filesystem adapter (for testing)
 * @returns Result with success status and optional error
 */
export async function saveTimeTrackingCacheToDisk(
  fs: FileSystemAdapter = defaultFileSystem
): Promise<{ success: boolean; error?: string }> {
  const cache = getOrCreateTimeTrackingCache();

  // Acquire mutex to prevent concurrent persist operations
  const release = await cache.persistMutex.acquire();

  try {
    await ensureCacheDirectory(fs);

    const entries = cache.getAllEntries();

    const cacheFile: TimeTrackingFile = {
      version: TIME_TRACKING_SCHEMA_VERSION,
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
      console.error('Disk full - time tracking cache NOT persisted');
      return { success: false, error: 'disk_full' };
    }

    console.error('Failed to persist time tracking cache:', err);
    return { success: false, error: err.message };
  } finally {
    release();
  }
}

/**
 * Loads the time tracking cache from disk.
 *
 * Handles various failure scenarios:
 * - Missing file (first run): Returns success with 0 entries
 * - JSON corruption: Backs up corrupted file, starts fresh
 * - Invalid schema: Backs up invalid file, starts fresh
 * - Schema version mismatch: Migrates to current version
 *
 * @param fs - Filesystem adapter (for testing)
 * @returns Result with entries loaded count and any warnings
 */
export async function loadTimeTrackingCacheFromDisk(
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
    if (cacheFile.version < TIME_TRACKING_SCHEMA_VERSION) {
      warnings.push(
        `Migrating cache from schema v${cacheFile.version} to v${TIME_TRACKING_SCHEMA_VERSION}`
      );
      cacheFile = migrateCacheSchema(cacheFile);
    }

    // Load entries into cache
    const cache = getOrCreateTimeTrackingCache();
    const loaded = cache.loadEntries(cacheFile.entries);

    return { success: true, entriesLoaded: loaded, warnings };
  } catch (err: any) {
    console.error('Failed to load time tracking cache:', err);
    return { success: false, entriesLoaded: 0, warnings: [err.message] };
  }
}

// ============================================================================
// Singleton Management
// ============================================================================

/** Singleton cache instance */
let timeTrackingCacheInstance: TimeTrackingLRUCache | null = null;

/** Flag to track if auto-load has been attempted */
let autoLoadAttempted = false;

/**
 * Gets or creates the singleton time tracking cache.
 *
 * On first access, automatically triggers async disk load. The load
 * happens in the background and doesn't block cache creation.
 *
 * @param capacity - Optional capacity override (only used on first creation)
 * @returns The singleton cache instance
 */
export function getOrCreateTimeTrackingCache(
  capacity?: number
): TimeTrackingLRUCache {
  if (!timeTrackingCacheInstance) {
    const cacheCapacity = capacity ?? getCacheCapacity();
    timeTrackingCacheInstance = new TimeTrackingLRUCache(cacheCapacity);

    // Auto-load from disk on first access (non-blocking)
    if (!autoLoadAttempted) {
      autoLoadAttempted = true;
      loadTimeTrackingCacheFromDisk()
        .then((result) => {
          if (result.entriesLoaded > 0) {
            console.log(
              `Loaded ${result.entriesLoaded} time tracking entries from cache`
            );
          }
          if (result.warnings.length > 0) {
            result.warnings.forEach((w) => console.warn(w));
          }
        })
        .catch((err) => {
          console.error('Failed to auto-load time tracking cache:', err);
        });
    }
  }
  return timeTrackingCacheInstance;
}

/**
 * Resets the singleton cache instance.
 *
 * Primarily for testing. Clears all data, destroys the instance,
 * resets the auto-load flag, and stops persistence timers.
 *
 * @internal
 */
export function resetTimeTrackingCache(): void {
  if (timeTrackingCacheInstance) {
    timeTrackingCacheInstance.clear();
    timeTrackingCacheInstance = null;
  }

  // Clean up persistence timers
  if (persistenceTimer) {
    clearTimeout(persistenceTimer);
    persistenceTimer = null;
  }
  if (periodicSaveTimer) {
    clearInterval(periodicSaveTimer);
    periodicSaveTimer = null;
  }

  autoLoadAttempted = false;
}

/**
 * Checks if the time tracking cache is ready for operations.
 *
 * @returns True if cache is initialized
 */
export function isTimeTrackingCacheReady(): boolean {
  try {
    getOrCreateTimeTrackingCache();
    return true;
  } catch {
    return false;
  }
}
