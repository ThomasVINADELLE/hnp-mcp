/**
 * Batch operation wrapper for internal operations.
 *
 * Provides utilities for executing internal operations in parallel
 * with proper error isolation and result aggregation.
 *
 * Key features:
 * - Parallel execution with concurrency limiting
 * - Per-item error tracking with indices
 * - Warning aggregation across all items
 * - Unified result structure for consistent handling
 */

import type { InternalOperationResult } from './types.js';

/**
 * Result of a batch internal operation.
 */
export interface BatchInternalResult<T> {
  /**
   * Successfully processed items with their results.
   */
  items: T[];

  /**
   * Number of items that succeeded.
   */
  successful: number;

  /**
   * Number of items that failed.
   */
  failed: number;

  /**
   * Total items attempted.
   */
  total: number;

  /**
   * Errors from failed items, with index and error message.
   */
  errors: Array<{
    index: number;
    item: unknown;
    error: string;
  }>;

  /**
   * Aggregated warnings from all successful items.
   */
  warnings: string[];
}

/**
 * Configuration for batch operations.
 */
export interface BatchConfig {
  /**
   * Maximum concurrent operations (default: 10).
   */
  maxConcurrent?: number;
}

const DEFAULT_MAX_CONCURRENT = 10;

/**
 * Execute an internal operation for multiple items in parallel.
 *
 * Uses Promise.allSettled for error isolation - one item's failure
 * doesn't prevent other items from processing.
 *
 * @param items - Array of items to process
 * @param operation - Async operation to run for each item
 * @param config - Optional batch configuration
 * @returns Unified result with successes, failures, and warnings
 *
 * @example
 * ```typescript
 * const result = await batchInternalOperation(
 *   workItems,
 *   (item) => createSingleWorkItem(item, ctx),
 *   { maxConcurrent: 5 }
 * );
 *
 * console.log(`Created ${result.successful}/${result.total}`);
 * result.errors.forEach(e => console.error(`Item ${e.index}: ${e.error}`));
 * result.warnings.forEach(w => console.warn(w));
 * ```
 */
export async function batchInternalOperation<TItem, TResult>(
  items: TItem[],
  operation: (item: TItem) => Promise<InternalOperationResult<TResult>>,
  config?: BatchConfig
): Promise<BatchInternalResult<TResult>> {
  const maxConcurrent = config?.maxConcurrent ?? DEFAULT_MAX_CONCURRENT;

  const results: TResult[] = [];
  const errors: Array<{ index: number; item: unknown; error: string }> = [];
  const allWarnings: string[] = [];

  // Process items in chunks to respect concurrency limit
  for (let i = 0; i < items.length; i += maxConcurrent) {
    const chunk = items.slice(i, i + maxConcurrent);
    const chunkStartIndex = i;

    const chunkResults = await Promise.allSettled(
      chunk.map((item, chunkIndex) =>
        operation(item).then((result) => ({
          index: chunkStartIndex + chunkIndex,
          result,
        }))
      )
    );

    for (let j = 0; j < chunkResults.length; j++) {
      const promiseResult = chunkResults[j];
      const index = chunkStartIndex + j;
      const item = chunk[j];

      if (promiseResult.status === 'fulfilled') {
        results.push(promiseResult.value.result.data);
        allWarnings.push(...promiseResult.value.result.warnings);
      } else {
        const error = promiseResult.reason instanceof Error
          ? promiseResult.reason.message
          : String(promiseResult.reason);
        errors.push({ index, item, error });
      }
    }
  }

  return {
    items: results,
    successful: results.length,
    failed: errors.length,
    total: items.length,
    errors,
    warnings: allWarnings,
  };
}

/**
 * Execute an internal operation for multiple items sequentially.
 *
 * Use this when operations must happen in order or when you need
 * to stop on first failure.
 *
 * @param items - Array of items to process
 * @param operation - Async operation to run for each item
 * @param stopOnError - If true, stop processing after first error
 * @returns Unified result with successes, failures, and warnings
 *
 * @example
 * ```typescript
 * const result = await batchInternalOperationSequential(
 *   workItems,
 *   (item) => createSingleWorkItem(item, ctx),
 *   true  // Stop on first error
 * );
 * ```
 */
export async function batchInternalOperationSequential<TItem, TResult>(
  items: TItem[],
  operation: (item: TItem) => Promise<InternalOperationResult<TResult>>,
  stopOnError: boolean = false
): Promise<BatchInternalResult<TResult>> {
  const results: TResult[] = [];
  const errors: Array<{ index: number; item: unknown; error: string }> = [];
  const allWarnings: string[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    try {
      const result = await operation(item);
      results.push(result.data);
      allWarnings.push(...result.warnings);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      errors.push({ index: i, item, error });

      if (stopOnError) {
        break;
      }
    }
  }

  return {
    items: results,
    successful: results.length,
    failed: errors.length,
    total: items.length,
    errors,
    warnings: allWarnings,
  };
}

/**
 * Transform BatchInternalResult to the format expected by ResponseBuilder.
 *
 * Converts internal result structure to the batch operation result
 * format used by MCP tool handlers.
 *
 * @param result - Internal batch result
 * @param itemIdentifier - Property name to use in details
 * @param getIdentifier - Function to extract identifier from result item
 * @returns Transformed result for ResponseBuilder
 */
export function toBatchOperationResult<T>(
  result: BatchInternalResult<T>,
  itemIdentifier: string,
  getIdentifier: (item: T, index: number) => string | number
): {
  total: number;
  successful: number;
  failed: number;
  details: Array<{
    [key: string]: unknown;
    success: boolean;
    result?: T;
    error?: string;
  }>;
  warnings: string[];
} {
  const details: Array<{
    [key: string]: unknown;
    success: boolean;
    result?: T;
    error?: string;
  }> = [];

  // Add successful items
  result.items.forEach((item, index) => {
    details.push({
      [itemIdentifier]: getIdentifier(item, index),
      success: true,
      result: item,
    });
  });

  // Add failed items
  result.errors.forEach((err) => {
    details.push({
      [itemIdentifier]: err.item,
      success: false,
      error: err.error,
    });
  });

  return {
    total: result.total,
    successful: result.successful,
    failed: result.failed,
    details,
    warnings: result.warnings,
  };
}
