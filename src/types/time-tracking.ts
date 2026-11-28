// src/types/time-tracking.ts

/**
 * Time tracking cache schema version for future migrations
 */
export const TIME_TRACKING_SCHEMA_VERSION = 2;

/**
 * Status of a time tracking entry
 */
export type TimeTrackingStatus = 'active' | 'paused' | 'completed';

/**
 * Time tracking entry for a work item
 */
export interface TimeTrackingEntry {
  projectId: number;
  workItemId: number;
  startedAtMs: number; // First time work started on this item
  lastActivityAtMs: number; // Last state transition (start/pause/resume/complete)
  currentSessionStartMs: number | null; // Current active session start (null if paused/completed)
  accumulatedHours: number; // Sum of logged hours from all sessions
  pauseCount: number; // Number of times paused (for analytics)
  status: TimeTrackingStatus;
}

/**
 * Time tracking cache file structure for disk persistence
 */
export interface TimeTrackingFile {
  version: number; // Schema version (start with 1)
  lastSaved: string; // ISO timestamp
  entries: TimeTrackingEntry[];
}

/**
 * Statistics for time tracking overview
 */
export interface TimeTrackingStats {
  totalActive: number;
  totalPaused: number;
  totalCompleted: number;
  oldestActive?: TimeTrackingEntry;
  newestActive?: TimeTrackingEntry;
  byProject: Record<
    number,
    { active: number; paused: number; completed: number; totalHours: number }
  >;
}

/**
 * Maximum hours for automatic time logging
 * Sessions exceeding this require explicit hours parameter
 */
export const MAX_AUTO_LOG_HOURS = 4;

/**
 * Time tracking result returned to user
 */
export interface TimeTrackingResult {
  autoLogged: boolean; // Whether auto-calculation was used
  hours?: number; // Hours logged (if any)
  elapsedMs?: number; // Raw elapsed milliseconds
  elapsedFormatted?: string; // Human-readable elapsed time (e.g., "2h 30m")
  limitExceeded?: boolean; // True if elapsed > MAX_AUTO_LOG_HOURS
  warning?: string; // Warning message if limit exceeded or other issue
}
