/**
 * Internal work logging operations.
 *
 * These are reusable operations that are NOT exposed as MCP tools.
 * They contain the core logic for logging work sessions and can be used by
 * both singular tool handlers and batch operations.
 */

import type {
  InternalContext,
  InternalOperationResult,
} from './types.js';
import { validatePositiveNumber, validateISODate } from '../utils/validation.js';

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Arguments for logging a work session via internal operation.
 */
export interface LogWorkSessionArgs {
  projectId: number;
  workItemId: number;
  hours: number;
  description?: string;
  date?: string;
}

/**
 * Result of logging a work session.
 */
export interface WorkSessionResult {
  workLogId?: number;
  workItemId: number;
  hours: number;
  description?: string;
  date?: string;
  userId?: number;
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Validate work session logging arguments
 */
function validateWorkSessionLog(args: LogWorkSessionArgs): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Required fields
  if (args.workItemId === undefined || args.workItemId === null) {
    errors.push('workItemId is required');
  } else {
    const intError = Number.isInteger(args.workItemId) ? null : 'workItemId must be an integer';
    if (intError) errors.push(intError);
  }

  if (args.hours === undefined || args.hours === null) {
    errors.push('hours is required');
  } else {
    const hoursError = validatePositiveNumber('hours', args.hours);
    if (hoursError) errors.push(hoursError);
    if (args.hours <= 0) {
      errors.push('hours must be greater than 0');
    }
  }

  // Optional date validation
  if (args.date) {
    const dateError = validateISODate('date', args.date);
    if (dateError) errors.push(dateError);
  }

  return { valid: errors.length === 0, errors };
}

// ============================================================================
// Internal Operations
// ============================================================================

/**
 * Logs a single work session to a work item.
 *
 * This is the internal implementation used by both log_work_session tool
 * and log_work_sessions array-based tool. Note that this is a simplified
 * version that does not include automatic time tracking integration - use
 * the full log_work_session tool for time tracking support.
 *
 * @param args - Work session logging arguments
 * @param ctx - Internal context with HTTP and cache services
 * @returns Logged work session data
 *
 * @example
 * ```typescript
 * const result = await logSingleWorkSession({
 *   projectId: 123,
 *   workItemId: 456,
 *   hours: 2.5,
 *   description: 'Implemented feature X',
 * }, ctx);
 *
 * console.log(result.data.workLogId);
 * ```
 */
export async function logSingleWorkSession(
  args: LogWorkSessionArgs,
  ctx: InternalContext
): Promise<InternalOperationResult<WorkSessionResult>> {
  // Validate input before API call
  const validation = validateWorkSessionLog(args);
  if (!validation.valid) {
    const errorMessage = [
      'Validation failed for log_work_session:',
      ...validation.errors.map(e => `  - ${e}`)
    ].join('\n');
    throw new Error(errorMessage);
  }

  // Build request body
  const body: Record<string, unknown> = {
    value: args.hours,
    comment: args.description || `${args.hours.toFixed(2)}h logged`,
  };
  if (args.date) body.date = args.date;

  // Log the work session
  const result = await ctx.httpRequest<Record<string, unknown>>(
    `/projects/${args.projectId}/workitems/${args.workItemId}/worklogs`,
    'POST',
    body
  );

  // Invalidate cache for work items
  ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

  return {
    data: {
      workLogId: result.workLogId as number | undefined,
      workItemId: args.workItemId,
      hours: args.hours,
      description: args.description,
      date: args.date,
      userId: result.userId as number | undefined,
    },
    warnings: [],
  };
}
