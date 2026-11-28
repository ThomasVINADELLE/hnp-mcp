/**
 * Deletion confirmation tools for the staged deletion workflow.
 *
 * These tools complete the confirmation flow started by batch_delete_work_items:
 * - confirm_deletion: Validates token and executes the actual deletion
 * - cancel_deletion: Releases staged items without deleting
 *
 * @example
 * ```typescript
 * // After batch_delete_work_items returns a confirmation request:
 * const result = await confirm_deletion({
 *   confirmationToken: 'del_1734469200000_abc123',
 *   acknowledged: 'DELETE'
 * });
 *
 * // Or cancel:
 * const cancelled = await cancel_deletion({
 *   confirmationToken: 'del_1734469200000_abc123'
 * });
 * ```
 */
import { ToolDefinition } from './types.js';
import {
  getStagedDeletion,
  consumeStagedDeletion,
  cancelDeletion,
} from '../cache/staging-cache.js';
import {
  getOrCreateRecoveryCache,
  saveRecoveryCacheToDisk,
} from '../cache/recovery-cache.js';
import type {
  ConfirmationExecuteResponse,
  CancellationResponse,
  ConfirmationError,
} from '../types/deletion.js';
import type { RecoveryCacheEntry } from '../types/recovery.js';

// ============================================================================
// Type Definitions
// ============================================================================

interface ConfirmDeletionArgs {
  confirmationToken: string;
  acknowledged: string;
  authCode?: string;
}

interface CancelDeletionArgs {
  confirmationToken: string;
}

// ============================================================================
// Tool Definitions
// ============================================================================

/**
 * Validates confirmation token and executes the actual deletion.
 *
 * Validates:
 * 1. Token exists in staging cache
 * 2. Token hasn't expired
 * 3. Acknowledged equals "DELETE" or "CONFIRM"
 *
 * On success, executes parallel deletion of all staged work items.
 */
export const confirmDeletion: ToolDefinition<
  ConfirmDeletionArgs,
  ConfirmationExecuteResponse | ConfirmationError
> = {
  name: 'confirm_deletion',
  description:
    'Execute a staged deletion after user confirmation. ' +
    'Requires the confirmation token from batch_delete_work_items and acknowledged must be "DELETE" or "CONFIRM".',
  inputSchema: {
    type: 'object',
    properties: {
      confirmationToken: {
        type: 'string',
        description: 'The confirmation token from batch_delete_work_items',
      },
      acknowledged: {
        type: 'string',
        description: 'Must be "DELETE" or "CONFIRM" to proceed with deletion',
      },
      authCode: {
        type: 'string',
        description: 'Optional authentication code for 2FA (future feature)',
      },
    },
    required: ['confirmationToken', 'acknowledged'],
  },
  handler: async (args, ctx): Promise<ConfirmationExecuteResponse | ConfirmationError> => {
    const startTime = Date.now();

    // Step 1: Validate token exists
    const staged = getStagedDeletion(args.confirmationToken);
    if (!staged) {
      return {
        status: 'error',
        error: 'invalid_token',
        message: 'Confirmation token not found. It may have expired or already been used.',
      };
    }

    // Step 2: Validate not expired (extra check beyond cache TTL)
    const expiresAt = new Date(staged.expiresAt).getTime();
    if (Date.now() > expiresAt) {
      // Consume the expired entry to clean up
      consumeStagedDeletion(args.confirmationToken);
      return {
        status: 'error',
        error: 'expired',
        message: 'Confirmation token has expired. Please retry the deletion request.',
      };
    }

    // Step 3: Validate acknowledgment
    const validAcknowledgments = ['DELETE', 'CONFIRM'];
    if (!validAcknowledgments.includes(args.acknowledged.toUpperCase())) {
      return {
        status: 'error',
        error: 'invalid_acknowledgment',
        message: `Invalid acknowledgment. Must be "DELETE" or "CONFIRM", received: "${args.acknowledged}"`,
      };
    }

    // Step 4: Store items in recovery cache BEFORE deletion (crash resilience)
    const { projectId, workItemIds } = staged;
    const recoveryCache = getOrCreateRecoveryCache();
    const evictedEntries: RecoveryCacheEntry[] = [];

    for (const workItem of staged.workItems) {
      const evicted = recoveryCache.store(
        projectId,
        workItem,
        args.confirmationToken,
        'pending_deletion' // Will update to 'deleted' after successful deletion
      );
      if (evicted) {
        evictedEntries.push(evicted);
      }
    }

    // Persist to disk immediately (crash protection)
    await saveRecoveryCacheToDisk();

    // Step 5: Execute deletions in parallel
    const deleteResults = await ctx.batchOperation(
      workItemIds,
      async (workItemId) => {
        await ctx.httpRequest(
          `/projects/${projectId}/workitems/${workItemId}`,
          'DELETE'
        );

        // Update status to 'deleted' after successful deletion
        recoveryCache.updateStatus(projectId, workItemId, 'deleted');

        return { workItemId, deleted: true };
      },
      'workItemId'
    );

    // Step 6: Persist updated statuses to disk
    await saveRecoveryCacheToDisk();

    // Step 7: Consume the staged deletion from cache
    consumeStagedDeletion(args.confirmationToken);

    // Step 8: Invalidate work items cache
    ctx.cache.invalidate(`/projects/${projectId}/workitems`);

    // Calculate results (handle both array and object responses)
    const resultsArray = Array.isArray(deleteResults) ? deleteResults : [deleteResults];
    const deletedCount = resultsArray.filter((r: any) => r?.deleted).length;
    const duration = Date.now() - startTime;

    // Return success response with actual counts
    return {
      status: 'deletion_executed',
      deleted: deletedCount,
      cached: staged.workItems.length,
      evicted: evictedEntries.length,
      duration,
    };
  },
};

/**
 * Releases staged items without deleting them.
 *
 * Use this to cancel a pending deletion request before confirmation.
 */
export const cancelDeletionTool: ToolDefinition<
  CancelDeletionArgs,
  CancellationResponse | ConfirmationError
> = {
  name: 'cancel_deletion',
  description:
    'Cancel a staged deletion and release items from the confirmation queue. ' +
    'The items will not be deleted and the confirmation token will be invalidated.',
  inputSchema: {
    type: 'object',
    properties: {
      confirmationToken: {
        type: 'string',
        description: 'The confirmation token from batch_delete_work_items',
      },
    },
    required: ['confirmationToken'],
  },
  handler: async (args): Promise<CancellationResponse | ConfirmationError> => {
    // Call cancelDeletion which returns the count of released items
    const itemsReleased = cancelDeletion(args.confirmationToken);

    // If no items were released, the token was invalid or already expired
    if (itemsReleased === 0) {
      return {
        status: 'error',
        error: 'invalid_token',
        message: 'Confirmation token not found. It may have expired or already been used.',
      };
    }

    return {
      status: 'cancelled',
      itemsReleased,
    };
  },
};

// ============================================================================
// Registry Export
// ============================================================================

/**
 * All confirmation tools for registry inclusion.
 */
export const confirmationTools: ToolDefinition[] = [
  confirmDeletion,
  cancelDeletionTool,
];
