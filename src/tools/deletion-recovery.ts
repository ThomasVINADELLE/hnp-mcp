/**
 * Recovery tools for deleted work items.
 *
 * Provides functionality to restore deleted work items from the recovery cache.
 * Creates new work items with recovery metadata since original IDs cannot be restored.
 *
 * @example
 * ```typescript
 * // Recover multiple items
 * const result = await recover_deleted_items({
 *   workItemIds: [123, 456, 789],
 *   projectId: 1
 * });
 * // Returns: { status: 'success', recovered: 3, failed: 0, results: [...] }
 * ```
 */
import type { ToolDefinition } from './types.js';
import {
  getOrCreateRecoveryCache,
  saveRecoveryCacheToDisk,
} from '../cache/recovery-cache.js';
import type {
  RecoverResponse,
  RecoverResult,
  RecoveryCacheStats,
  ExportCacheResponse,
  ImportCacheResponse,
  ClearCacheResponse,
  RecoveryCacheFile,
} from '../types/recovery.js';
import { RECOVERY_CACHE_SCHEMA_VERSION } from '../types/recovery.js';
import { defaultFileSystem } from '../utils/filesystem-adapter.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for recover_deleted_items tool
 */
interface RecoverDeletedItemsArgs {
  workItemIds: number[];
  projectId?: number;
}

// ============================================================================
// Tool Definitions
// ============================================================================

/**
 * Recover deleted work items from recovery cache.
 *
 * Creates new work items (cannot restore original IDs due to API limitation).
 * Adds recovery note to description with original ID and timestamp.
 *
 * Handles:
 * - Double-recovery prevention (checks recoveredAt)
 * - Cross-project validation (uses resolved projectId)
 * - Lock checking (prevents recovery during active deletion)
 * - Detailed error responses per item
 */
export const recoverDeletedItems: ToolDefinition<
  RecoverDeletedItemsArgs,
  RecoverResponse
> = {
  name: 'recover_deleted_items',
  mode: 'core',
  description:
    'Restore deleted work items from recovery cache. Creates new items ' +
    '(cannot restore original IDs). Handles double-recovery prevention, ' +
    'cross-project validation, and locked items.',

  inputSchema: {
    type: 'object',
    properties: {
      workItemIds: {
        type: 'array',
        items: { type: 'number' },
        description: 'Array of work item IDs to recover',
      },
      projectId: {
        type: 'number',
        description: 'Project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)',
      },
    },
    required: ['workItemIds'],
  },

  handler: async (args, ctx): Promise<RecoverResponse> => {
    // projectId auto-resolved by registry
    const cache = getOrCreateRecoveryCache();
    const results: RecoverResult[] = [];

    let recovered = 0;
    let failed = 0;

    for (const originalId of args.workItemIds) {
      const entry = cache.get(args.projectId!, originalId);

      // Check if item exists in cache
      if (!entry) {
        results.push({
          originalId,
          success: false,
          error: 'not_in_cache',
          message: `Work item ${originalId} not found in recovery cache`,
        });
        failed++;
        continue;
      }

      // Check if already recovered (double-recovery prevention)
      if (entry.recoveredAt) {
        results.push({
          originalId,
          newId: entry.recoveredToId,
          success: false,
          error: 'already_recovered',
          message: `Already recovered on ${entry.recoveredAt} to work item #${entry.recoveredToId}`,
        });
        failed++;
        continue;
      }

      // Check if locked for deletion (prevents recovery during active deletion)
      if (cache.isLocked(args.projectId!, originalId)) {
        results.push({
          originalId,
          success: false,
          error: 'item_locked',
          message:
            'Item is currently being deleted. Wait for deletion to complete before recovery.',
        });
        failed++;
        continue;
      }

      try {
        // Build recovery description with metadata
        const recoveryTimestamp = new Date().toISOString();
        const recoveryNote =
          `[RECOVERED ${recoveryTimestamp}]\n` +
          `Original Work Item ID: ${originalId}\n\n`;
        const description = recoveryNote + (entry.workItem.description || '');

        // Build create payload from cached work item data
        const createPayload = {
          title: entry.workItem.title,
          description,
          categoryId: entry.workItem.categoryId,
          boardId: entry.workItem.boardId,
          stageId: entry.workItem.stageId,
          importanceLevelId: entry.workItem.importanceLevelId,
          estimatedCost: entry.workItem.estimatedCost,
          assignedUserIds: entry.workItem.assignedUserIds,
          tagIds: entry.workItem.tagIds,
          milestoneId: entry.workItem.milestoneId,
          parentStoryId: entry.workItem.parentStoryId,
          designElementId: entry.workItem.designElementId,
        };

        // Create new work item via API
        const newItem = await ctx.httpRequest<{ workItemId: number }>(
          `/projects/${args.projectId}/workitems`,
          'POST',
          createPayload
        );

        // Mark as recovered in cache
        cache.markRecovered(args.projectId!, originalId, newItem.workItemId);

        results.push({
          originalId,
          newId: newItem.workItemId,
          success: true,
          message: `Recovered to new work item #${newItem.workItemId}`,
        });
        recovered++;
      } catch (err: unknown) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        results.push({
          originalId,
          success: false,
          error: 'api_error',
          message: `Failed to create work item: ${errorMessage}`,
        });
        failed++;
      }
    }

    // Persist updated cache (recoveredAt timestamps)
    await saveRecoveryCacheToDisk();

    // Determine overall status
    const status =
      recovered > 0 && failed === 0
        ? 'success'
        : recovered > 0 && failed > 0
          ? 'partial'
          : 'error';

    return {
      status,
      recovered,
      failed,
      results,
    };
  },
};

// ============================================================================
// Cache Stats Tool
// ============================================================================

/**
 * Arguments for get_deletion_cache_stats tool
 */
interface GetDeletionCacheStatsArgs {
  projectId?: number;
}

/**
 * Get deletion cache statistics and inventory.
 *
 * Returns comprehensive statistics about the recovery cache including:
 * - Total entries and capacity utilization
 * - Breakdown by project and status
 * - Age range of entries (oldest/newest)
 * - Pending, deleted, and recovered item counts
 */
export const getDeletionCacheStats: ToolDefinition<
  GetDeletionCacheStatsArgs,
  RecoveryCacheStats
> = {
  name: 'get_deletion_cache_stats',
  description:
    'View recovery cache statistics including capacity, entries by project/status, ' +
    'and age ranges. Useful for monitoring cache health.',

  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'Optional: filter stats for specific project',
      },
    },
  },

  handler: async (args, _ctx): Promise<RecoveryCacheStats> => {
    const cache = getOrCreateRecoveryCache();
    const stats = cache.getStats();

    // If projectId filter specified, calculate project-specific stats
    if (args.projectId!) {
      const projectEntries = cache.getEntriesByProject(args.projectId!);
      const filteredStats: RecoveryCacheStats = {
        totalEntries: projectEntries.length,
        capacity: stats.capacity,
        utilizationPercent: Math.round(
          (projectEntries.length / stats.capacity) * 100
        ),
        entriesByProject: { [args.projectId]: projectEntries.length },
        entriesByStatus: { pending_deletion: 0, deleted: 0 },
        pendingDeletions: 0,
        deletedItems: 0,
        recoveredItems: 0,
      };

      // Calculate project-specific breakdown
      let oldestTimestamp: string | undefined;
      let newestTimestamp: string | undefined;

      for (const entry of projectEntries) {
        if (entry.status === 'pending_deletion') {
          filteredStats.entriesByStatus.pending_deletion++;
          filteredStats.pendingDeletions++;
        } else if (entry.status === 'deleted') {
          filteredStats.entriesByStatus.deleted++;
          filteredStats.deletedItems++;
        }
        if (entry.recoveredAt) {
          filteredStats.recoveredItems++;
        }

        // Track timestamps
        if (entry.deletedAt) {
          if (!oldestTimestamp || entry.deletedAt < oldestTimestamp) {
            oldestTimestamp = entry.deletedAt;
          }
          if (!newestTimestamp || entry.deletedAt > newestTimestamp) {
            newestTimestamp = entry.deletedAt;
          }
        }
      }

      filteredStats.oldestEntry = oldestTimestamp;
      filteredStats.newestEntry = newestTimestamp;

      return filteredStats;
    }

    return stats;
  },
};

// ============================================================================
// Clear Cache Tool
// ============================================================================

/**
 * Arguments for clear_deletion_cache tool
 */
interface ClearDeletionCacheArgs {
  acknowledged: string;
  projectId?: number;
}

/**
 * Clear deletion cache with safety confirmation.
 *
 * Requires acknowledged="CLEAR" for safety. Can optionally clear only
 * entries for a specific project.
 *
 * WARNING: This removes recovery capability for deleted items.
 */
export const clearDeletionCache: ToolDefinition<
  ClearDeletionCacheArgs,
  ClearCacheResponse
> = {
  name: 'clear_deletion_cache',
  description:
    'Clear recovery cache entries. Requires acknowledged="CLEAR" for safety. ' +
    'Optionally filter by project. WARNING: This removes recovery capability ' +
    'for deleted items.',

  inputSchema: {
    type: 'object',
    properties: {
      acknowledged: {
        type: 'string',
        description: 'Must be "CLEAR" to confirm (safety check)',
      },
      projectId: {
        type: 'number',
        description: 'Optional: only clear entries for this project',
      },
    },
    required: ['acknowledged'],
  },

  handler: async (args, _ctx): Promise<ClearCacheResponse> => {
    if (args.acknowledged !== 'CLEAR') {
      return {
        status: 'cancelled',
        entriesRemoved: 0,
        message: 'Acknowledged must be "CLEAR" to proceed',
      };
    }

    const cache = getOrCreateRecoveryCache();
    let removed = 0;

    if (args.projectId!) {
      // Clear specific project
      const entries = cache.getEntriesByProject(args.projectId!);
      for (const entry of entries) {
        cache.remove(entry.projectId, entry.workItem.workItemId);
        removed++;
      }
    } else {
      // Clear all
      removed = cache.clear();
    }

    // Persist to disk
    await saveRecoveryCacheToDisk();

    return {
      status: 'cleared',
      entriesRemoved: removed,
      message: args.projectId
        ? `Cleared ${removed} entries for project ${args.projectId}`
        : `Cleared all ${removed} entries`,
    };
  },
};

// ============================================================================
// Export Cache Tool
// ============================================================================

/**
 * Arguments for export_deletion_cache tool
 */
interface ExportDeletionCacheArgs {
  filePath: string;
  projectId?: number;
}

/**
 * Export deletion cache to JSON file.
 *
 * Exports the recovery cache to a JSON file for backup or migration.
 * Supports project-specific export. Handles empty cache gracefully.
 */
export const exportDeletionCache: ToolDefinition<
  ExportDeletionCacheArgs,
  ExportCacheResponse
> = {
  name: 'export_deletion_cache',
  description:
    'Export recovery cache to JSON file. Supports project-specific export. ' +
    'Useful for backup or migration.',

  inputSchema: {
    type: 'object',
    properties: {
      filePath: {
        type: 'string',
        description:
          'Absolute path for export file (e.g., /path/to/backup.json)',
      },
      projectId: {
        type: 'number',
        description: 'Optional: only export entries for this project',
      },
    },
    required: ['filePath'],
  },

  handler: async (args, _ctx): Promise<ExportCacheResponse> => {
    const cache = getOrCreateRecoveryCache();

    const entries = args.projectId
      ? cache.getEntriesByProject(args.projectId!)
      : cache.getAllEntries();

    // Handle empty cache
    if (entries.length === 0) {
      return {
        status: 'empty',
        exported: 0,
        message: 'Recovery cache is empty - no items to export',
      };
    }

    // Deduplicate entries (in case of any internal duplicates)
    const uniqueEntries = new Map<string, (typeof entries)[0]>();
    for (const entry of entries) {
      const key = `${entry.projectId}-${entry.workItem.workItemId}`;
      if (!uniqueEntries.has(key)) {
        uniqueEntries.set(key, entry);
      }
    }

    const exportFile: RecoveryCacheFile = {
      schemaVersion: RECOVERY_CACHE_SCHEMA_VERSION,
      lastSaved: new Date().toISOString(),
      entries: Array.from(uniqueEntries.values()),
    };

    const content = JSON.stringify(exportFile, null, 2);
    await defaultFileSystem.write(args.filePath, content);

    return {
      status: 'success',
      exported: exportFile.entries.length,
      filePath: args.filePath,
      message: args.projectId
        ? `Exported ${exportFile.entries.length} entries for project ${args.projectId}`
        : `Exported ${exportFile.entries.length} entries`,
    };
  },
};

// ============================================================================
// Import Cache Tool
// ============================================================================

/**
 * Arguments for import_deletion_cache tool
 */
interface ImportDeletionCacheArgs {
  filePath: string;
  mode: 'merge' | 'replace';
}

/**
 * Import deletion cache from JSON file.
 *
 * Imports recovery cache entries from a previously exported JSON file.
 * Supports two modes:
 * - merge: Add imported entries to existing cache
 * - replace: Clear cache first, then import
 *
 * Validates file format and handles duplicates.
 */
export const importDeletionCache: ToolDefinition<
  ImportDeletionCacheArgs,
  ImportCacheResponse
> = {
  name: 'import_deletion_cache',
  description:
    'Import recovery cache from JSON file. Supports merge (add to existing) ' +
    'or replace (clear then import) modes. Validates file format.',

  inputSchema: {
    type: 'object',
    properties: {
      filePath: {
        type: 'string',
        description: 'Absolute path to import file',
      },
      mode: {
        type: 'string',
        enum: ['merge', 'replace'],
        description: 'merge: add to existing cache, replace: clear cache first',
      },
    },
    required: ['filePath', 'mode'],
  },

  handler: async (args, _ctx): Promise<ImportCacheResponse> => {
    const warnings: string[] = [];

    // Read file
    const content = await defaultFileSystem.read(args.filePath);
    if (!content) {
      throw new Error(`File not found: ${args.filePath}`);
    }

    // Parse JSON
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error(`Invalid JSON in file: ${args.filePath}`);
    }

    // Validate schema structure
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('schemaVersion' in parsed) ||
      !('entries' in parsed) ||
      !Array.isArray((parsed as Record<string, unknown>).entries)
    ) {
      throw new Error('Invalid cache file format');
    }

    const cacheFile = parsed as RecoveryCacheFile;

    // Schema version check
    if (cacheFile.schemaVersion > RECOVERY_CACHE_SCHEMA_VERSION) {
      warnings.push(
        `File is from newer schema version (${cacheFile.schemaVersion}), ` +
          'may have compatibility issues'
      );
    }

    const cache = getOrCreateRecoveryCache();

    // Replace mode: clear first
    if (args.mode === 'replace') {
      cache.clear();
    }

    // Deduplicate entries from file
    const uniqueEntries = new Map<string, (typeof cacheFile.entries)[0]>();
    for (const entry of cacheFile.entries) {
      const key = `${entry.projectId}-${entry.workItem.workItemId}`;
      if (uniqueEntries.has(key)) {
        warnings.push(`Duplicate entry ${key} in file - using most recent`);
        const existing = uniqueEntries.get(key)!;
        const existingTimestamp = existing.deletedAt || '';
        const newTimestamp = entry.deletedAt || '';
        if (newTimestamp > existingTimestamp) {
          uniqueEntries.set(key, entry);
        }
      } else {
        uniqueEntries.set(key, entry);
      }
    }

    // Load entries
    const entriesToImport = Array.from(uniqueEntries.values());
    cache.loadEntries(entriesToImport);

    // Persist to disk
    await saveRecoveryCacheToDisk();

    const skipped = cacheFile.entries.length - entriesToImport.length;

    return {
      status: 'success',
      imported: entriesToImport.length,
      skipped,
      warnings,
    };
  },
};

// ============================================================================
// Registry Export
// ============================================================================

/**
 * All recovery tools for registry inclusion.
 */
export const recoveryTools: ToolDefinition[] = [
  recoverDeletedItems,
  getDeletionCacheStats,
  clearDeletionCache,
  exportDeletionCache,
  importDeletionCache,
];
