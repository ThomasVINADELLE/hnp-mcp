/**
 * Type definitions for the deletion confirmation system.
 *
 * This module defines all types used for staging deletions, generating previews,
 * and handling confirmation/cancellation flows.
 */

import type { HacknPlanWorkItem } from './hacknplan.js';

/**
 * Breakdown of work items by status category.
 */
export interface DeletionBreakdown {
  /** Number of completed work items */
  completed: number;
  /** Number of work items currently in progress */
  inProgress: number;
  /** Number of work items in closed sprints */
  inClosedSprints: number;
  /** Number of work items with logged hours */
  withLoggedHours: number;
  /** Total logged hours across all items (optional, for warning messages) */
  totalLoggedHours?: number;
}

/**
 * Sample work item for preview display.
 */
export interface DeletionPreviewSample {
  workItemId: number;
  title: string;
  status: string;
  isCompleted: boolean;
  loggedCost: number;
}

/**
 * Preview data for a staged deletion.
 */
export interface DeletionPreview {
  /** Total number of items to be deleted */
  totalItems: number;
  /** True if deletion count exceeds recovery cache capacity */
  exceedsCache: boolean;
  /** Number of items that will be unrecoverable (exceeds cache) */
  itemsAtRisk: number;
  /** Breakdown by status category */
  breakdown: DeletionBreakdown;
  /** Sample items for preview (up to 5) */
  samples: DeletionPreviewSample[];
}

/**
 * Data stored in the staging cache for a pending deletion.
 */
export interface StagedDeletion {
  /** Unique confirmation token */
  token: string;
  /** Project ID */
  projectId: number;
  /** Array of work item IDs to delete */
  workItemIds: number[];
  /** Full work item data (fetched at staging time) */
  workItems: HacknPlanWorkItem[];
  /** Preview data for this deletion */
  preview: DeletionPreview;
  /** ISO timestamp when deletion was staged */
  stagedAt: string;
  /** ISO timestamp when this staged deletion expires */
  expiresAt: string;
}

/**
 * Response returned when batch_delete_work_items is called.
 * Always requires confirmation before actual deletion.
 */
export interface ConfirmationRequestResponse {
  /** Always "confirmation_required" for this response type */
  status: 'confirmation_required';
  /** Token to use for confirm_deletion or cancel_deletion */
  confirmationToken: string;
  /** ISO timestamp when this confirmation expires */
  expiresAt: string;
  /** Preview of what will be deleted */
  preview: DeletionPreview;
  /** Warning messages for the user */
  warnings: string[];
  /** Whether secondary authentication is required (future feature) */
  requiresAuth?: boolean;
  /**
   * IMPORTANT: If true, agent MUST ask user for explicit approval before calling confirm_deletion.
   * Agent should STOP prompt generation and wait for user confirmation.
   * Set to true when deleting completed items, items in closed sprints, or items with logged hours.
   */
  userApprovalRequired?: boolean;
  /**
   * Instruction message for the agent on how to proceed with user confirmation.
   * Only present when userApprovalRequired is true.
   */
  agentInstruction?: string;
}

/**
 * Response returned when deletion is successfully executed.
 */
export interface ConfirmationExecuteResponse {
  /** Always "deletion_executed" for this response type */
  status: 'deletion_executed';
  /** Number of items deleted */
  deleted: number;
  /** Number of items cached for recovery */
  cached: number;
  /** Number of items evicted from cache (unrecoverable) */
  evicted: number;
  /** Duration of the operation in milliseconds */
  duration: number;
}

/**
 * Response returned when deletion is cancelled.
 */
export interface CancellationResponse {
  /** Always "cancelled" for this response type */
  status: 'cancelled';
  /** Number of items released from staging */
  itemsReleased: number;
}

/**
 * Error codes for confirmation operations.
 */
export type ConfirmationErrorCode =
  | 'invalid_token'
  | 'expired'
  | 'invalid_auth'
  | 'invalid_acknowledgment'
  | 'staging_failed';

/**
 * Error response for confirmation operations.
 */
export interface ConfirmationError {
  /** Always "error" for this response type */
  status: 'error';
  /** Error code */
  error: ConfirmationErrorCode;
  /** Human-readable error message */
  message: string;
}

/**
 * Union type for all possible confirmation responses.
 */
export type ConfirmationResponse =
  | ConfirmationRequestResponse
  | ConfirmationExecuteResponse
  | CancellationResponse
  | ConfirmationError;

/**
 * Input for staging a deletion.
 */
export interface StageDeletionInput {
  projectId: number;
  workItemIds: number[];
  workItems: HacknPlanWorkItem[];
}

/**
 * Configuration for the staging cache.
 */
export interface StagingCacheConfig {
  /** Maximum number of concurrent pending deletions (default: 100) */
  maxSize?: number;
  /** Time to live in milliseconds (default: 900000 = 15 minutes) */
  ttl?: number;
}
