/**
 * Warning builder utilities for deletion confirmation.
 *
 * Generates user-facing warnings based on the work items being deleted
 * and the system's recovery cache capacity.
 */

import type { HacknPlanWorkItem } from '../types/hacknplan.js';
import type { DeletionBreakdown, DeletionPreview, DeletionPreviewSample } from '../types/deletion.js';

/** Default deletion cache capacity */
const DEFAULT_CACHE_CAPACITY = 1000;

/** Maximum number of sample items to include in preview */
const MAX_PREVIEW_SAMPLES = 5;

/**
 * Gets the configured deletion cache capacity.
 *
 * Reads from HACKNPLAN_DELETION_CACHE_SIZE environment variable,
 * defaulting to 1000 if not set.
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
  return DEFAULT_CACHE_CAPACITY;
}

/**
 * Calculates preview statistics for work items.
 *
 * Analyzes the work items to generate breakdown by status:
 * - completed: Items marked as completed
 * - inProgress: Items with stage indicating in-progress (heuristic)
 * - inClosedSprints: Items in closed boards
 * - withLoggedHours: Items with loggedCost > 0
 *
 * @param workItems - Array of work items to analyze
 * @param closedBoardIds - Set of board IDs that are closed (optional)
 * @returns Breakdown statistics
 *
 * @example
 * ```typescript
 * const breakdown = calculatePreviewStats(workItems, new Set([1, 2]));
 * console.log(`${breakdown.completed} completed items`);
 * ```
 */
export function calculatePreviewStats(
  workItems: HacknPlanWorkItem[],
  closedBoardIds?: Set<number>
): DeletionBreakdown {
  let completed = 0;
  let inProgress = 0;
  let inClosedSprints = 0;
  let withLoggedHours = 0;
  let totalLoggedHours = 0;

  for (const item of workItems) {
    if (item.isCompleted) {
      completed++;
    }

    // Heuristic: items with certain stage patterns might be in progress
    // This would need actual stage name resolution for accuracy
    // For now, count non-completed items as potentially in progress
    if (!item.isCompleted && item.stageId) {
      inProgress++;
    }

    // Check if item is in a closed sprint
    if (closedBoardIds && item.boardId && closedBoardIds.has(item.boardId)) {
      inClosedSprints++;
    }

    // Check for logged hours (estimatedCost used as proxy if loggedCost not available)
    // Note: HacknPlan API may return this as estimatedCost or loggedCost depending on context
    const loggedCost = (item as unknown as { loggedCost?: number }).loggedCost ?? 0;
    if (loggedCost > 0) {
      withLoggedHours++;
      totalLoggedHours += loggedCost;
    }
  }

  return {
    completed,
    inProgress,
    inClosedSprints,
    withLoggedHours,
    totalLoggedHours,
  };
}

/**
 * Generates sample items for the preview.
 *
 * Selects representative items, prioritizing:
 * 1. Completed items
 * 2. Items with logged hours
 * 3. Other items
 *
 * @param workItems - Array of work items
 * @param maxSamples - Maximum samples to return (default: 5)
 * @returns Array of preview samples
 */
export function generatePreviewSamples(
  workItems: HacknPlanWorkItem[],
  maxSamples: number = MAX_PREVIEW_SAMPLES
): DeletionPreviewSample[] {
  if (workItems.length === 0) {
    return [];
  }

  // Sort to prioritize completed and items with logged hours
  const sorted = [...workItems].sort((a, b) => {
    // Completed items first
    if (a.isCompleted !== b.isCompleted) {
      return a.isCompleted ? -1 : 1;
    }

    // Items with logged cost next
    const aLogged = (a as unknown as { loggedCost?: number }).loggedCost ?? 0;
    const bLogged = (b as unknown as { loggedCost?: number }).loggedCost ?? 0;
    if (aLogged !== bLogged) {
      return bLogged - aLogged;
    }

    return 0;
  });

  return sorted.slice(0, maxSamples).map((item) => ({
    workItemId: item.workItemId,
    title: item.title,
    status: item.isCompleted ? 'Completed' : 'Open',
    isCompleted: item.isCompleted,
    loggedCost: (item as unknown as { loggedCost?: number }).loggedCost ?? 0,
  }));
}

/**
 * Builds deletion warnings based on work items and cache capacity.
 *
 * Generates warnings for:
 * - Critical: Item count exceeds cache capacity (data will be lost)
 * - Completed items being deleted
 * - Items in closed sprints
 * - Items with logged hours
 *
 * @param workItems - Array of work items to delete
 * @param cacheCapacity - Recovery cache capacity (default: from env or 1000)
 * @param closedBoardIds - Set of closed board IDs (optional)
 * @returns Array of warning strings
 *
 * @example
 * ```typescript
 * const warnings = buildDeletionWarnings(workItems, 1000);
 * // ["CRITICAL: Deleting 1500 items exceeds cache capacity (1000)", ...]
 * ```
 */
export function buildDeletionWarnings(
  workItems: HacknPlanWorkItem[],
  cacheCapacity?: number,
  closedBoardIds?: Set<number>
): string[] {
  const warnings: string[] = [];
  const capacity = cacheCapacity ?? getCacheCapacity();
  const itemCount = workItems.length;

  const breakdown = calculatePreviewStats(workItems, closedBoardIds);

  // Critical: exceeds cache capacity
  if (itemCount > capacity) {
    const atRisk = itemCount - capacity;
    warnings.push(
      `CRITICAL: Deleting ${itemCount} items exceeds cache capacity (${capacity})`
    );
    warnings.push(`${atRisk} items will be PERMANENTLY UNRECOVERABLE`);
  }

  // Warning: completed items
  if (breakdown.completed > 0) {
    warnings.push(`${breakdown.completed} completed items will be deleted`);
  }

  // Warning: items in closed sprints
  if (breakdown.inClosedSprints > 0) {
    warnings.push(`${breakdown.inClosedSprints} items in closed sprints`);
  }

  // Warning: items with logged hours
  if (breakdown.withLoggedHours > 0) {
    const hoursStr = breakdown.totalLoggedHours
      ? ` (total: ${breakdown.totalLoggedHours}h)`
      : '';
    warnings.push(
      `${breakdown.withLoggedHours} items with logged hours${hoursStr}`
    );
  }

  return warnings;
}

/**
 * Builds a complete deletion preview.
 *
 * Combines statistics, samples, and cache capacity information
 * into a DeletionPreview object.
 *
 * @param workItems - Array of work items to delete
 * @param cacheCapacity - Recovery cache capacity
 * @param closedBoardIds - Set of closed board IDs (optional)
 * @returns Complete preview data
 */
export function buildDeletionPreview(
  workItems: HacknPlanWorkItem[],
  cacheCapacity?: number,
  closedBoardIds?: Set<number>
): DeletionPreview {
  const capacity = cacheCapacity ?? getCacheCapacity();
  const itemCount = workItems.length;
  const exceedsCache = itemCount > capacity;
  const itemsAtRisk = exceedsCache ? itemCount - capacity : 0;

  const breakdown = calculatePreviewStats(workItems, closedBoardIds);
  const samples = generatePreviewSamples(workItems);

  return {
    totalItems: itemCount,
    exceedsCache,
    itemsAtRisk,
    breakdown,
    samples,
  };
}
