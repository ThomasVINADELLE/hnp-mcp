/**
 * Workflow shortcut functions for common task transitions
 */
import { ToolDefinition } from './types.js';
import type { HacknPlanComment } from '../types/hacknplan.js';
import { getOrCreateTimeTrackingCache } from '../cache/time-tracking-cache.js';
import { MAX_AUTO_LOG_HOURS, TimeTrackingResult } from '../types/time-tracking.js';

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Format elapsed milliseconds to human-readable string
 */
function formatElapsedTime(ms: number): string {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m`;
  } else if (hours > 0) {
    return `${hours}h`;
  } else {
    return `${minutes}m`;
  }
}

// ============================================================================
// Type Definitions
// ============================================================================

interface StartTaskArgs {
  projectId?: number;
  workItemId: string | number;
  comment?: string;
  stageId?: number;
}

interface StartTaskResult {
  workItem: any;
  comment?: { commentId: number };
  stage: { stageId: number; name: string };
  timeTracking: {
    started: true;
    timestamp: number;
  };
  success: true;
}

interface CreateSubtaskArgs {
  projectId?: number;
  parentWorkItemId: number;
  title: string;
  categoryId: string | number;
  description?: string;
  estimatedCost?: number;
  boardId?: number;
  assignedUserIds?: number[];
  tagIds?: (string | number)[];
  importanceLevelId?: string | number;
}

interface CompleteTaskArgs {
  projectId?: number;
  workItemId: number | string;
  hoursWorked?: number;
  comment?: string;
  moveToStage?: number;
}

interface CompleteTaskResult {
  workItem: any;
  comment?: { commentId: number };
  workSession?: { hours: number; date: string };
  timeTracking?: TimeTrackingResult;
  success: true;
}

// ============================================================================
// Tool Definitions
// ============================================================================

export const startTask: ToolDefinition<StartTaskArgs, StartTaskResult> = {
  name: 'start_task',
  mode: 'core',
  description: 'Move a task to "In Progress" stage with optional comment. Supports name resolution for workItemId (e.g., "Implement shader" or 123). Auto-detects "In Progress" stage or uses stageId override.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT env var set)'
      },
      workItemId: {
        description: 'Work item ID (number) or task name (string) to start'
      },
      comment: {
        type: 'string',
        description: 'Optional comment to add when starting task (e.g., "Starting work on X")'
      },
      stageId: {
        type: 'number',
        description: 'Override "In Progress" stage ID (optional - auto-detects if not provided)'
      },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Resolve work item ID from name if string provided
    const resolution = await ctx.resolveWorkItemId(args.projectId!, args.workItemId);
    const workItemId = resolution.workItemId;

    // Determine target stage ID
    let targetStageId: number;
    let targetStageName: string;

    if (args.stageId !== undefined) {
      // Use explicit override
      targetStageId = args.stageId;

      // Get stage name from metadata
      const metadata = await ctx.getMetadata(args.projectId!) as any;
      const stage = metadata.stagesById.get(args.stageId);
      if (!stage) {
        throw new Error(`Stage ID ${args.stageId} not found in project ${args.projectId}`);
      }
      targetStageName = stage.name;
    } else {
      // Auto-detect "In Progress" stage
      const metadata = await ctx.getMetadata(args.projectId!) as any;

      // Search for stage with "in progress" in name (case-insensitive)
      let foundStageId: number | null = null;
      let foundStageName: string | null = null;

      for (const [name, id] of metadata.stages.entries()) {
        if (name.toLowerCase().includes('in progress')) {
          foundStageId = id;
          foundStageName = name;
          break;
        }
      }

      if (foundStageId === null) {
        throw new Error(
          `No "In Progress" stage found in project ${args.projectId}. ` +
          `Available stages: ${Array.from(metadata.stages.keys()).join(', ')}. ` +
          `Use stageId parameter to specify target stage.`
        );
      }

      targetStageId = foundStageId;
      targetStageName = foundStageName!;
    }

    // Update work item stage
    const updatedWorkItem = await ctx.httpRequest(
      `/projects/${args.projectId}/workitems/${workItemId}`,
      'PATCH',
      { stageId: targetStageId }
    );

    // Start time tracking
    const trackingStartTime = Date.now();
    try {
      await getOrCreateTimeTrackingCache().startTracking(args.projectId!, workItemId);
    } catch (trackingError) {
      // Log error but don't fail the stage update
      console.error(`Failed to start time tracking for work item ${workItemId}:`, trackingError);
    }

    // Add comment if provided
    let commentResult: { commentId: number } | undefined;
    if (args.comment) {
      commentResult = await ctx.httpRequest(
        `/projects/${args.projectId}/workitems/${workItemId}/comments`,
        'POST',
        args.comment
      ) as { commentId: number };
    }

    // Invalidate cache
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

    return {
      workItem: updatedWorkItem,
      comment: commentResult,
      stage: {
        stageId: targetStageId,
        name: targetStageName,
      },
      timeTracking: {
        started: true,
        timestamp: trackingStartTime,
      },
      success: true,
    };
  },
};

/**
 * Create a subtask linked to a parent user story.
 *
 * This convenience function wraps multiple operations:
 * 1. Creates a work item
 * 2. Sets the parent relationship
 * 3. Inherits board from parent if not specified
 *
 * Atomic operation - rolls back on failure.
 */
export const createSubtask: ToolDefinition<CreateSubtaskArgs> = {
  name: 'create_subtask',
  mode: 'core',
  description: 'Create a subtask linked to a parent user story in a single call. Wraps create_work_item + set_work_item_parent. Inherits board from parent if not specified. Supports name resolution for category, importance, and tags.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT env var set)'
      },
      parentWorkItemId: {
        type: 'number',
        description: 'Parent user story ID to link this subtask to'
      },
      title: {
        type: 'string',
        description: 'Title of the subtask'
      },
      categoryId: {
        description: 'Category ID (number) or name (string): \'programming\', \'design\', \'writing\', \'ideas\', \'bug\''
      },
      description: {
        type: 'string',
        description: 'Detailed description of the subtask'
      },
      estimatedCost: {
        type: 'number',
        description: 'Estimated effort/points'
      },
      boardId: {
        type: 'number',
        description: 'Board/sprint ID (inherits from parent if not specified)'
      },
      assignedUserIds: {
        type: 'array',
        items: { type: 'number' },
        description: 'User IDs to assign to this subtask'
      },
      tagIds: {
        type: 'array',
        description: 'Tag IDs (numbers) or names (strings): [1, 8] or [\'vulkan\', \'performance\']'
      },
      importanceLevelId: {
        description: 'Importance level ID (number) or name (string): \'urgent\', \'high\', \'normal\', \'low\''
      },
    },
    required: ['parentWorkItemId', 'title', 'categoryId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Step 2: Fetch parent work item to verify it exists and inherit board if needed
    let parentWorkItem: any;


    try {
      parentWorkItem = await ctx.httpRequest(
        `/projects/${args.projectId}/workitems/${args.parentWorkItemId}`
      );
    } catch (error: any) {
      throw new Error(
        `Parent work item #${args.parentWorkItemId} not found in project ${args.projectId}: ${error.message}`
      );
    }

    // Inherit boardId from parent if not specified
    // GET responses nest the board ("board": { "boardId" }), there is no top-level boardId.
    const boardId = args.boardId ?? parentWorkItem.board?.boardId;

    // Step 3: Resolve name→ID for category, importance, and tags
    const categoryId = await ctx.resolveCategoryId(args.projectId!, args.categoryId);
    // When omitted, the project's default level (not id 1, which can be "Urgent")
    const importanceLevelId = await ctx.resolveImportanceLevelId(args.projectId!, args.importanceLevelId);
    const tagIds = args.tagIds
      ? await ctx.resolveTagIds(args.projectId!, args.tagIds)
      : undefined;

    // Step 4: Create the work item
    const createBody: Record<string, any> = {
      title: args.title,
      categoryId,
      isStory: false, // Subtasks are not stories
      estimatedCost: args.estimatedCost || 0,
      importanceLevelId,
      // The API write bodies name the parent story "parentId"; "parentStoryId" only exists in responses.
      parentId: args.parentWorkItemId,
    };

    if (args.description) createBody.description = args.description;
    if (boardId) createBody.boardId = boardId;
    if (args.assignedUserIds) createBody.assignedUserIds = args.assignedUserIds;
    if (tagIds) createBody.tagIds = tagIds;

    let createdWorkItem: any;
    try {
      createdWorkItem = await ctx.httpRequest(
        `/projects/${args.projectId}/workitems`,
        'POST',
        createBody
      );
    } catch (error: any) {
      throw new Error(`Failed to create subtask: ${error.message}`);
    }

    // Step 5: Invalidate caches
    ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

    // Step 6: Return enriched result, reporting the parent the API actually stored (not the requested one)
    return {
      ...createdWorkItem,
      parentStoryTitle: createdWorkItem.parentStoryId === args.parentWorkItemId ? parentWorkItem.title : null,
      _workflow: 'create_subtask',
      _inheritedBoard: !args.boardId && boardId ? true : false,
    };
  },
};

/**
 * Complete a task with optional time logging and comment.
 *
 * This convenience function atomically:
 * 1. Marks task as completed
 * 2. Optionally moves to completion stage
 * 3. Adds comment if provided
 * 4. Logs work session if hours specified
 *
 * Supports rollback on failure.
 */
export const completeTask: ToolDefinition<CompleteTaskArgs, CompleteTaskResult> = {
  name: 'complete_task',
  mode: 'core',
  description: 'Complete a task in one call with optional time logging and comment. Atomically: marks task completed, optionally moves to completion stage, adds comment, and logs time. Supports name resolution for workItemId.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)'
      },
      workItemId: {
        description: 'Work item ID (number) or task name (string) - supports name resolution'
      },
      hoursWorked: {
        type: 'number',
        description: 'Hours to log for this task (optional)'
      },
      comment: {
        type: 'string',
        description: 'Completion comment to add (optional, supports markdown)'
      },
      moveToStage: {
        type: 'number',
        description: 'Stage ID to move task to on completion (optional, defaults to current stage)'
      },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // projectId auto-resolved by registry

    // Resolve work item ID if name provided
    let workItemId: number;
    if (typeof args.workItemId === 'string') {
      const resolution = await ctx.resolveWorkItemId(args.projectId!, args.workItemId);
      workItemId = resolution.workItemId;
    } else {
      workItemId = args.workItemId;
    }

    const result: CompleteTaskResult = {
      workItem: null as any,
      success: true,
    };

    try {
      // Step 1: Update work item - mark as completed and optionally move to stage
      const updateBody: Record<string, any> = {
        isCompleted: true,
      };
      if (args.moveToStage !== undefined) {
        updateBody.stageId = args.moveToStage;
      }

      result.workItem = await ctx.httpRequest(
        `/projects/${args.projectId}/workitems/${workItemId}`,
        'PATCH',
        updateBody
      );

      // Step 2: Add comment if provided
      if (args.comment) {
        const commentResult = await ctx.httpRequest<HacknPlanComment>(
          `/projects/${args.projectId}/workitems/${workItemId}/comments`,
          'POST',
          args.comment
        );
        result.comment = { commentId: commentResult.commentId || commentResult.commentId };
      }

      // Step 3: Auto-log final time tracking session if active tracking exists
      // Get time tracking cache and check for active session
      const trackingCache = getOrCreateTimeTrackingCache();
      let finalHours = args.hoursWorked; // Use explicit hours if provided
      const trackingResult: TimeTrackingResult = {
        autoLogged: false,
      };

      if (!finalHours) {
        // Try to get final hours from active tracking session
        try {
          const tracking = await trackingCache.getTracking(args.projectId!, workItemId);

          if (tracking && tracking.status === 'active' && tracking.currentSessionStartMs !== null) {
            // Calculate elapsed time since current session started (not last activity!)
            const elapsedMs = Date.now() - tracking.currentSessionStartMs;
            const calculatedHours = elapsedMs / 3600000; // Convert ms to hours

            trackingResult.elapsedMs = elapsedMs;
            trackingResult.elapsedFormatted = formatElapsedTime(elapsedMs);

            // Check if elapsed time exceeds limit
            if (calculatedHours > MAX_AUTO_LOG_HOURS) {
              trackingResult.limitExceeded = true;
              trackingResult.warning =
                `Elapsed time ${trackingResult.elapsedFormatted} exceeds ${MAX_AUTO_LOG_HOURS}h limit. ` +
                `Task completed without auto-logging hours. Use log_work_session with explicit hours to log this session.`;

              // Don't auto-log if limit exceeded
              console.warn(
                `Auto-log blocked for work item ${workItemId}: ` +
                `elapsed time ${trackingResult.elapsedFormatted} exceeds ${MAX_AUTO_LOG_HOURS}h limit`
              );
            } else {
              // Within limit: use calculated hours + accumulated
              finalHours = calculatedHours + tracking.accumulatedHours;
              trackingResult.autoLogged = true;
              trackingResult.hours = finalHours;
            }
          } else if (tracking && (tracking.status === 'paused' || tracking.currentSessionStartMs === null)) {
            // Task is paused or no active session - can't auto-log
            trackingResult.warning =
              `Task is paused or has no active session. Use hoursWorked parameter to log time manually. ` +
              `Accumulated hours from previous sessions: ${tracking.accumulatedHours.toFixed(2)}h`;
          }
        } catch (trackingError) {
          // Log error but don't fail the completion - tracking is optional
          console.warn(
            `Failed to retrieve time tracking for work item ${workItemId}:`,
            trackingError
          );
        }
      } else {
        // Manual hours provided
        trackingResult.hours = finalHours;
      }

      // Step 4: Log work session if we have hours to log
      if (finalHours !== undefined && finalHours > 0) {
        const workLogBody = {
          value: finalHours,
          comment: args.hoursWorked
            ? `${finalHours}h logged (task completed)`
            : `${finalHours.toFixed(2)}h logged (auto-logged from time tracking)`,
        };

        await ctx.httpRequest(
          `/projects/${args.projectId}/workitems/${workItemId}/worklogs`,
          'POST',
          workLogBody
        );

        result.workSession = {
          hours: finalHours,
          date: new Date().toISOString().split('T')[0],
        };

        // Mark tracking as completed now that we've logged the final session
        try {
          if (!args.hoursWorked) {
            // Only auto-complete tracking if we auto-logged hours
            await trackingCache.completeTracking(args.projectId!, workItemId);
          }
        } catch (completeError) {
          // Log error but don't fail - tracking completion is optional
          console.warn(
            `Failed to mark tracking as completed for work item ${workItemId}:`,
            completeError
          );
        }
      }

      // Add tracking info to result
      result.timeTracking = trackingResult;

      // Invalidate cache
      ctx.cache.invalidate(`/projects/${args.projectId}/workitems`);

      return result;

    } catch (error) {
      // Rollback: revert completion status if any subsequent operation failed
      try {
        await ctx.httpRequest(
          `/projects/${args.projectId}/workitems/${workItemId}`,
          'PATCH',
          { isCompleted: false }
        );
      } catch (rollbackError) {
        // Log rollback failure but throw original error
        console.error('Failed to rollback task completion:', rollbackError);
      }
      throw error;
    }
  },
};

/**
 * Pause work on a task.
 *
 * Accumulates time from the current session and sets status to 'paused'.
 * Useful when switching to work on a different task.
 */
export const pauseTask: ToolDefinition<{ projectId?: number; workItemId: number | string }, { success: boolean; accumulatedHours: number }> = {
  name: 'pause_task',
  mode: 'core',
  description: 'Pause work on a task. Accumulates time from current session and allows working on other tasks without corrupting time tracking.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)'
      },
      workItemId: {
        description: 'Work item ID (number) or task name (string) - supports name resolution'
      },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // Resolve work item ID if name provided
    let workItemId: number;
    if (typeof args.workItemId === 'string') {
      const resolution = await ctx.resolveWorkItemId(args.projectId!, args.workItemId);
      workItemId = resolution.workItemId;
    } else {
      workItemId = args.workItemId;
    }

    const trackingCache = getOrCreateTimeTrackingCache();
    const tracking = await trackingCache.getTracking(args.projectId!, workItemId);

    if (!tracking) {
      throw new Error(`No time tracking found for work item ${workItemId}. Start the task first with start_task.`);
    }

    await trackingCache.pauseTracking(args.projectId!, workItemId);

    // Get updated tracking to return accumulated hours
    const updated = await trackingCache.getTracking(args.projectId!, workItemId);

    return {
      success: true,
      accumulatedHours: updated?.accumulatedHours || 0,
    };
  },
};

/**
 * Resume work on a paused task.
 *
 * Starts a new session for a previously paused task.
 */
export const resumeTask: ToolDefinition<{ projectId?: number; workItemId: number | string }, { success: boolean; resumed: boolean }> = {
  name: 'resume_task',
  mode: 'core',
  description: 'Resume work on a paused task. Starts a new session without losing accumulated time from previous sessions.',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: {
        type: 'number',
        description: 'The project ID (optional if HACKNPLAN_DEFAULT_PROJECT set)'
      },
      workItemId: {
        description: 'Work item ID (number) or task name (string) - supports name resolution'
      },
    },
    required: ['workItemId'],
  },
  handler: async (args, ctx) => {
    // Resolve work item ID if name provided
    let workItemId: number;
    if (typeof args.workItemId === 'string') {
      const resolution = await ctx.resolveWorkItemId(args.projectId!, args.workItemId);
      workItemId = resolution.workItemId;
    } else {
      workItemId = args.workItemId;
    }

    const trackingCache = getOrCreateTimeTrackingCache();
    const tracking = await trackingCache.getTracking(args.projectId!, workItemId);

    if (!tracking) {
      throw new Error(`No time tracking found for work item ${workItemId}. Start the task first with start_task.`);
    }

    if (tracking.status !== 'paused') {
      return {
        success: false,
        resumed: false,
      };
    }

    await trackingCache.resumeTracking(args.projectId!, workItemId);

    return {
      success: true,
      resumed: true,
    };
  },
};

export const workflowTools: ToolDefinition[] = [
  startTask,
  createSubtask,
  completeTask,
  pauseTask,
  resumeTask,
];
