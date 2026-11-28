// src/types/recovery.ts

import type { HacknPlanWorkItem } from './hacknplan.js';

/**
 * Recovery cache schema version for future migrations
 */
export const RECOVERY_CACHE_SCHEMA_VERSION = 1;

/**
 * Deletion status for crash resilience
 */
export type DeletionStatus = 'pending_deletion' | 'deleted';

/**
 * Lock state for recovery-during-deletion prevention
 */
export interface RecoveryLock {
  lockedForDeletion: boolean;
  lockExpires?: string; // ISO timestamp
}

/**
 * Entry stored in recovery cache
 */
export interface RecoveryCacheEntry {
  projectId: number;
  workItem: HacknPlanWorkItem; // From src/types/deletion.ts
  deletedAt?: string; // ISO timestamp (undefined for pending)
  deletedByToken: string; // Link to confirmation token
  status: DeletionStatus;
  lock?: RecoveryLock;

  // Recovery tracking
  recoveredAt?: string; // ISO timestamp
  recoveredToId?: number; // New work item ID after recovery
}

/**
 * Cache statistics for monitoring
 */
export interface RecoveryCacheStats {
  totalEntries: number;
  capacity: number;
  utilizationPercent: number;
  oldestEntry?: string; // ISO timestamp
  newestEntry?: string; // ISO timestamp
  entriesByProject: Record<number, number>;
  entriesByStatus: Record<DeletionStatus, number>;
  pendingDeletions: number;
  deletedItems: number;
  recoveredItems: number;
}

/**
 * Cache file structure for disk persistence
 */
export interface RecoveryCacheFile {
  schemaVersion: number;
  checksum?: string; // Optional SHA-256 for tampering detection
  lastSaved: string; // ISO timestamp
  entries: RecoveryCacheEntry[];
}

/**
 * Response from recovery operation
 */
export interface RecoverResult {
  originalId: number;
  newId?: number; // New work item ID (undefined if failed)
  success: boolean;
  error?: string;
  message?: string;
}

export interface RecoverResponse {
  status: 'success' | 'partial' | 'error';
  recovered: number;
  failed: number;
  results: RecoverResult[];
}

/**
 * Response from cache export operation
 */
export interface ExportCacheResponse {
  status: 'success' | 'empty';
  exported: number;
  filePath?: string;
  message?: string;
}

/**
 * Response from cache import operation
 */
export interface ImportCacheResponse {
  status: 'success';
  imported: number;
  skipped: number;
  warnings: string[];
}

/**
 * Response from cache clear operation
 */
export interface ClearCacheResponse {
  status: 'cleared' | 'cancelled';
  entriesRemoved: number;
  message?: string;
}

// Re-export HacknPlanWorkItem for convenience
export type { HacknPlanWorkItem } from './hacknplan.js';
