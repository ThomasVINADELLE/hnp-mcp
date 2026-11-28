/**
 * Batch operation utilities for parallel execution with error isolation.
 *
 * Provides utilities for executing multiple operations concurrently while
 * isolating failures - one item's failure doesn't prevent other items from
 * processing.
 *
 * Features:
 * - Concurrent request limiting to prevent API overload
 * - Request deduplication to avoid redundant operations
 * - Individual error isolation - one failure doesn't block others
 */

import type { BatchOperationResult } from '../types/hacknplan.js';
import type { ResponseBuilder } from './response-builder.js';

interface BatchItem {
  [key: string]: unknown;
}

/**
 * Configuration for batch operations
 */
export interface BatchConfig {
  /**
   * Maximum number of concurrent requests (default: 10)
   * Prevents overwhelming the API server
   */
  maxConcurrent?: number;

  /**
   * Enable request deduplication (default: true)
   * Prevents duplicate simultaneous requests with the same key
   */
  deduplicate?: boolean;
}

/**
 * Default batch configuration
 */
const DEFAULT_BATCH_CONFIG: Required<BatchConfig> = {
  maxConcurrent: 10,
  deduplicate: true,
};

/**
 * In-flight request tracker for deduplication
 * Maps request keys to pending promises
 */
const inflightRequests = new Map<string, Promise<any>>();

/**
 * Generate a unique key for request deduplication
 */
function generateRequestKey<TItem>(item: TItem, itemIdentifier: string): string {
  const identifier = String((item as any)[itemIdentifier] ?? JSON.stringify(item));
  return `${itemIdentifier}:${identifier}`;
}

/**
 * Execute operations with concurrency control
 * Processes items in chunks to respect maxConcurrent limit
 */
async function executeWithConcurrencyLimit<TItem, TResult>(
  items: TItem[],
  operation: (item: TItem) => Promise<TResult>,
  maxConcurrent: number
): Promise<Array<{ item: TItem; result: TResult | Error }>> {
  const results: Array<{ item: TItem; result: TResult | Error }> = [];

  // Process items in chunks of maxConcurrent
  for (let i = 0; i < items.length; i += maxConcurrent) {
    const chunk = items.slice(i, i + maxConcurrent);

    const chunkResults = await Promise.allSettled(
      chunk.map(item => operation(item))
    );

    chunkResults.forEach((result, index) => {
      results.push({
        item: chunk[index],
        result: result.status === 'fulfilled'
          ? result.value
          : result.reason instanceof Error
            ? result.reason
            : new Error(String(result.reason))
      });
    });
  }

  return results;
}

/**
 * Executes batch operations in parallel with individual error isolation.
 *
 * Uses Promise.allSettled to execute all operations concurrently. Individual
 * failures don't block other operations - each result is tracked separately.
 *
 * **Performance Features:**
 * - **Concurrency Limiting**: Limits parallel requests to prevent API overload (default: 10)
 * - **Request Deduplication**: Prevents duplicate simultaneous requests (default: enabled)
 * - **Error Isolation**: One item's failure doesn't block others
 *
 * **Note**: HacknPlan API doesn't provide native batch endpoints. This function
 * optimizes parallel execution of individual API calls.
 *
 * @template TItem - Type of items in the batch (must have indexable properties)
 * @template TResult - Return type of each operation
 * @param items - Array of items to process
 * @param operation - Async function to execute for each item
 * @param itemIdentifier - Property name to use for identifying items in results (default: 'item')
 * @param config - Batch operation configuration (concurrency, deduplication)
 * @returns Promise resolving to BatchOperationResult with success/failure counts
 *
 * @example
 * ```typescript
 * const result = await batchOperation(
 *   [{ workItemId: 1 }, { workItemId: 2 }],
 *   (item) => deleteWorkItem(projectId, item.workItemId),
 *   'workItemId',
 *   { maxConcurrent: 5 }
 * );
 *
 * console.log(`Deleted ${result.successful}/${result.total} work items`);
 * result.details.forEach(d => {
 *   if (!d.success) console.error(`Failed ${d.workItemId}: ${d.error}`);
 * });
 * ```
 */
export async function batchOperation<TItem extends BatchItem, TResult>(
  items: TItem[],
  operation: (item: TItem) => Promise<TResult>,
  itemIdentifier: string = 'item',
  config: BatchConfig = {}
): Promise<BatchOperationResult<TResult>> {
  const { maxConcurrent, deduplicate } = { ...DEFAULT_BATCH_CONFIG, ...config };

  // Deduplicate items if enabled
  const processItems = deduplicate
    ? Array.from(
        new Map(
          items.map(item => [generateRequestKey(item, itemIdentifier), item])
        ).values()
      )
    : items;

  // Track duplicate count
  const duplicatesRemoved = items.length - processItems.length;

  // Wrap operation with deduplication if enabled
  const wrappedOperation = deduplicate
    ? async (item: TItem): Promise<TResult> => {
        const key = generateRequestKey(item, itemIdentifier);

        // Check for in-flight request
        const existing = inflightRequests.get(key);
        if (existing) {
          return existing as Promise<TResult>;
        }

        // Start new request
        const promise = operation(item);
        inflightRequests.set(key, promise);

        try {
          const result = await promise;
          return result;
        } finally {
          inflightRequests.delete(key);
        }
      }
    : operation;

  // Execute with concurrency control
  const execResults = await executeWithConcurrencyLimit(
    processItems,
    wrappedOperation,
    maxConcurrent
  );

  // Format results
  const details = execResults.map(({ item, result }) => {
    if (result instanceof Error) {
      return {
        [itemIdentifier]: (item as any)[itemIdentifier] || item,
        success: false as const,
        error: result.message
      };
    } else {
      return {
        [itemIdentifier]: (item as any)[itemIdentifier] || item,
        success: true as const,
        result
      };
    }
  });

  return {
    total: items.length,
    successful: details.filter(r => r.success).length,
    failed: details.filter(r => !r.success).length,
    details,
    ...(duplicatesRemoved > 0 ? { duplicatesSkipped: duplicatesRemoved } : {})
  };
}

/**
 * Message formatter for batch operation results.
 * Generates user-friendly success/failure messages based on operation type.
 */
export interface BatchMessageFormatter<TItem> {
  /**
   * Format the success message when all items succeed
   * @param items - Original items
   * @param successCount - Number of successful operations
   * @returns Success message (e.g., "Successfully created 5 work items")
   */
  successMessage: (items: TItem[], successCount: number) => string;

  /**
   * Format the warning message when some items fail
   * @param items - Original items
   * @param failedCount - Number of failed operations
   * @param totalCount - Total number of items
   * @returns Warning message (e.g., "3 of 10 work items failed to create")
   */
  failureMessage: (items: TItem[], failedCount: number, totalCount: number) => string;

  /**
   * Format individual failure details for info message
   * @param item - The original item that failed
   * @param error - The error message
   * @param index - Index in the original array
   * @returns Formatted string (e.g., "#42: Network error")
   */
  formatFailedItem: (item: TItem, error: string, index: number) => string;
}

/**
 * Enhanced batch operation with automatic ResponseBuilder integration.
 *
 * Wraps the core batchOperation and automatically generates appropriate
 * success/warning/info messages via ResponseBuilder when available.
 *
 * @param items - Array of items to process
 * @param operation - Async function to execute for each item
 * @param itemIdentifier - Property name to use for identifying items
 * @param formatter - Message formatter for generating user-friendly messages
 * @param responseBuilder - Optional ResponseBuilder for structured responses
 * @param config - Batch operation configuration
 * @returns BatchOperationResult or ResponseBuilder output
 *
 * @example
 * ```typescript
 * const result = await batchOperationWithMessages(
 *   workItems,
 *   async (item) => createWorkItem(item),
 *   'title',
 *   {
 *     successMessage: (items, count) => `Created ${count} work item(s)`,
 *     failureMessage: (items, failed, total) => `${failed} of ${total} failed`,
 *     formatFailedItem: (item, error) => `"${item.title}": ${error}`
 *   },
 *   ctx.responseBuilder
 * );
 * ```
 */
/**
 * Result structure from ResponseBuilder output
 */
interface ResponseBuilderOutput<T = any> {
  data: T;
  messages?: Array<{
    severity: 'info' | 'warning' | 'error';
    message: string;
    details?: any;
  }>;
}

/**
 * Helper to check if result is ResponseBuilder output
 */
function isResponseBuilderOutput<T>(result: any): result is ResponseBuilderOutput<T> {
  return result && typeof result === 'object' && 'data' in result && 'messages' in result;
}

/**
 * Helper to extract data and messages from ResponseBuilder output or raw data
 */
function extractDataAndMessages<T>(
  result: T | ResponseBuilderOutput<T>
): { data: T; messages: ResponseBuilderOutput['messages'] } {
  if (isResponseBuilderOutput(result)) {
    return { data: result.data, messages: result.messages };
  }
  return { data: result as T, messages: undefined };
}

export async function batchOperationWithMessages<TItem extends BatchItem, TResult>(
  items: TItem[],
  operation: (item: TItem) => Promise<TResult>,
  itemIdentifier: string,
  formatter: BatchMessageFormatter<TItem>,
  responseBuilder?: ResponseBuilder,
  config?: BatchConfig
): Promise<BatchOperationResult<TResult> | any> {
  // Collect results and messages from each operation
  const resultsWithMessages: Array<{
    item: TItem;
    result: TResult | Error;
    messages?: ResponseBuilderOutput['messages'];
  }> = [];

  // Execute with concurrency control
  const { maxConcurrent, deduplicate } = {
    maxConcurrent: 10,
    deduplicate: true,
    ...config
  };

  // Deduplicate items if enabled
  const processItems = deduplicate
    ? Array.from(
        new Map(
          items.map(item => {
            const key = String((item as any)[itemIdentifier] ?? JSON.stringify(item));
            return [`${itemIdentifier}:${key}`, item];
          })
        ).values()
      )
    : items;

  // Process in chunks
  for (let i = 0; i < processItems.length; i += maxConcurrent) {
    const chunk = processItems.slice(i, i + maxConcurrent);

    const chunkResults = await Promise.allSettled(
      chunk.map(item => operation(item))
    );

    chunkResults.forEach((promiseResult, index) => {
      const item = chunk[index];

      if (promiseResult.status === 'fulfilled') {
        const { data, messages } = extractDataAndMessages(promiseResult.value);
        resultsWithMessages.push({ item, result: data as TResult, messages });
      } else {
        const error = promiseResult.reason instanceof Error
          ? promiseResult.reason
          : new Error(String(promiseResult.reason));
        resultsWithMessages.push({ item, result: error });
      }
    });
  }

  // Separate successes and failures
  const successes = resultsWithMessages.filter(r => !(r.result instanceof Error));
  const failures = resultsWithMessages.filter(r => r.result instanceof Error);

  // Build BatchOperationResult
  const result: BatchOperationResult<TResult> = {
    total: items.length,
    successful: successes.length,
    failed: failures.length,
    details: resultsWithMessages.map(({ item, result }) => {
      if (result instanceof Error) {
        return {
          [itemIdentifier]: (item as any)[itemIdentifier] || item,
          success: false as const,
          error: result.message
        };
      } else {
        return {
          [itemIdentifier]: (item as any)[itemIdentifier] || item,
          success: true as const,
          result
        };
      }
    })
  };

  // If no ResponseBuilder, return raw result
  if (!responseBuilder) {
    return result;
  }

  // Aggregate messages
  if (result.successful > 0) {
    responseBuilder.info(formatter.successMessage(items, result.successful));
  }

  if (result.failed > 0) {
    responseBuilder.warning(
      formatter.failureMessage(items, result.failed, result.total),
      {
        succeededCount: result.successful,
        failedCount: result.failed
      }
    );

    // Add detailed failure information
    failures.forEach(({ item, result: error }, index) => {
      const itemId = (item as any)[itemIdentifier] || `Item ${index}`;
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      responseBuilder.error(`${itemId}: ${errorMsg}`);
    });
  }

  // Collect warnings from successful operations and group by message
  const warningsByMessage = new Map<string, string[]>();

  successes.forEach(({ item, result, messages }) => {
    const warnings = messages?.filter(m => m.severity === 'warning') || [];

    // Try to extract workItemId from result data, fallback to item identifier
    let itemId: string;
    if (result && typeof result === 'object' && 'workItemId' in result) {
      itemId = `#${(result as any).workItemId}`;
    } else {
      itemId = String((item as any)[itemIdentifier] || 'unknown');
    }

    warnings.forEach(warning => {
      const existing = warningsByMessage.get(warning.message) || [];
      existing.push(itemId);
      warningsByMessage.set(warning.message, existing);
    });
  });

  // Add warnings with affected item IDs (full list for actionability)
  warningsByMessage.forEach((itemIds, message) => {
    if (itemIds.length === 1) {
      // Single item affected
      responseBuilder.warning(`${message} (item: ${itemIds[0]})`);
    } else {
      // Multiple items affected - show full list for actionability
      const itemList = itemIds.join(', ');
      responseBuilder.warning(`${message} (${itemIds.length} items: ${itemList})`);
    }
  });

  responseBuilder.setData(result);
  return responseBuilder.build();
}
