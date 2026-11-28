/**
 * Transaction system for atomic operations with automatic rollback.
 *
 * Provides ACID-like guarantees for multi-step operations. If any step fails,
 * all completed steps are automatically rolled back in reverse order.
 *
 * @example
 * ```typescript
 * const result = await executeTransaction(async (ctx) => {
 *   // Create work item
 *   const workItem = await ctx.execute(
 *     () => createWorkItem(projectId, data),
 *     (wi) => deleteWorkItem(projectId, wi.workItemId)
 *   );
 *
 *   // Add tags (if this fails, work item is deleted)
 *   await ctx.execute(
 *     () => addWorkItemTag(projectId, workItem.workItemId, tagId),
 *     () => removeWorkItemTag(projectId, workItem.workItemId, tagId)
 *   );
 *
 *   return workItem;
 * });
 *
 * if (result.success) {
 *   console.log('Transaction committed:', result.result);
 * } else {
 *   console.error('Transaction rolled back:', result.error);
 * }
 * ```
 */

interface Operation {
  operation: () => Promise<unknown>;
  result: unknown;
}

interface RollbackAction {
  rollback: (result: unknown) => Promise<void>;
  result: unknown;
}

/**
 * Result of a transaction execution.
 *
 * @template T - Type of the transaction's return value
 */
export interface TransactionResult<T = unknown> {
  /** Whether the transaction committed successfully */
  success: boolean;
  /** Transaction result (only present if success is true) */
  result?: T;
  /** Number of operations executed before commit/rollback */
  operationCount: number;
  /** Error message (only present if success is false) */
  error?: string;
}

/**
 * Transaction context for tracking operations and rollback actions.
 *
 * Maintains a list of completed operations and their rollback functions.
 * Rollbacks are executed in reverse order (LIFO) to properly unwind changes.
 */
export class TransactionContext {
  private operations: Operation[] = [];
  private rollbackActions: RollbackAction[] = [];
  private committed: boolean = false;

  /**
   * Executes an operation and registers its rollback action.
   *
   * The operation is executed immediately. If it succeeds, its rollback function
   * is stored for potential later execution if the transaction fails.
   *
   * @template T - Return type of the operation
   * @param operation - Async function to execute
   * @param rollback - Async function to undo the operation (receives operation result)
   * @returns Promise resolving to the operation result
   * @throws {Error} If called after transaction is committed
   *
   * @example
   * ```typescript
   * const workItem = await ctx.execute(
   *   () => createWorkItem(projectId, { title: 'Task' }),
   *   (wi) => deleteWorkItem(projectId, wi.workItemId)
   * );
   * ```
   */
  async execute<T>(
    operation: () => Promise<T>,
    rollback: (result: T) => Promise<void>
  ): Promise<T> {
    if (this.committed) {
      throw new Error('Cannot execute operation on committed transaction');
    }

    const result = await operation();
    this.operations.push({ operation, result });
    // Safe widening: T -> unknown for storage in mixed-type array
    this.rollbackActions.push({ rollback: rollback as (result: unknown) => Promise<void>, result });
    return result;
  }

  /**
   * Commits the transaction, preventing further operations.
   *
   * Called automatically by executeTransaction on success.
   */
  commit(): void {
    this.committed = true;
  }

  /**
   * Rolls back all operations in reverse order (LIFO).
   *
   * Continues rolling back even if individual rollbacks fail, then throws
   * an error summarizing all rollback failures.
   *
   * @throws {Error} If any rollback operations fail
   */
  async rollback(): Promise<void> {
    const errors: Array<{ index: number; error: string }> = [];

    // Execute rollbacks in reverse order
    for (let i = this.rollbackActions.length - 1; i >= 0; i--) {
      const { rollback, result } = this.rollbackActions[i];
      try {
        await rollback(result);
      } catch (error) {
        errors.push({
          index: i,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    if (errors.length > 0) {
      throw new Error(`Rollback completed with errors: ${JSON.stringify(errors)}`);
    }
  }

  /**
   * Returns the number of successfully completed operations.
   *
   * @returns Count of operations executed in this transaction
   */
  get operationCount(): number {
    return this.operations.length;
  }
}

/**
 * Executes a transaction function with automatic rollback on failure.
 *
 * If the transaction function completes successfully, the transaction is committed
 * and the result is returned. If any operation fails, all completed operations are
 * automatically rolled back in reverse order.
 *
 * @template T - Return type of the transaction
 * @param transactionFn - Transaction function receiving a TransactionContext
 * @returns Promise resolving to a TransactionResult with success status
 *
 * @example
 * ```typescript
 * const result = await executeTransaction(async (ctx) => {
 *   const workItem = await ctx.execute(
 *     () => createWorkItem(projectId, data),
 *     (wi) => deleteWorkItem(projectId, wi.workItemId)
 *   );
 *
 *   await ctx.execute(
 *     () => addWorkItemTag(projectId, workItem.workItemId, tagId),
 *     () => removeWorkItemTag(projectId, workItem.workItemId, tagId)
 *   );
 *
 *   return workItem;
 * });
 *
 * if (!result.success) {
 *   console.error('Transaction failed:', result.error);
 *   console.log('Completed operations before failure:', result.operationCount);
 * }
 * ```
 */
export async function executeTransaction<T>(
  transactionFn: (ctx: TransactionContext) => Promise<T>
): Promise<TransactionResult<T>> {
  const ctx = new TransactionContext();

  try {
    const result = await transactionFn(ctx);
    ctx.commit();
    return {
      success: true,
      result,
      operationCount: ctx.operationCount
    };
  } catch (error) {
    // Attempt rollback
    try {
      await ctx.rollback();
      return {
        success: false,
        operationCount: ctx.operationCount,
        error: error instanceof Error ? error.message : String(error)
      };
    } catch (rollbackError) {
      return {
        success: false,
        operationCount: ctx.operationCount,
        error: `Transaction failed: ${error instanceof Error ? error.message : String(error)}. Rollback also failed: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`
      };
    }
  }
}
