/**
 * Internal operations module.
 *
 * This module contains reusable operations that are NOT exposed as MCP tools.
 * They are building blocks used by tool handlers to avoid code duplication
 * between singular and batch operations.
 *
 * Usage:
 * ```typescript
 * import { createSingleWorkItem, batchInternalOperation } from '../internal/index.js';
 *
 * // In singular tool handler
 * const result = await createSingleWorkItem(args, ctx);
 *
 * // In batch tool handler
 * const batchResult = await batchInternalOperation(
 *   items,
 *   (item) => createSingleWorkItem(item, ctx)
 * );
 * ```
 */

// Types
export type {
  InternalContext,
  InternalCache,
  InternalOperationResult,
  TagResolutionResult,
  CreateWorkItemArgs,
  UpdateWorkItemArgs,
  UpdateWorkItemExtendedArgs,
  DeleteWorkItemArgs,
  DeleteWorkItemResult,
} from './types.js';

// Work item operations
export {
  createSingleWorkItem,
  updateSingleWorkItem,
  updateSingleWorkItemExtended,
  deleteSingleWorkItem,
  fetchWorkItemForRecovery,
} from './work-item-ops.js';

// Comment operations
export type {
  AddCommentArgs,
  UpdateCommentArgs,
  DeleteCommentArgs,
  CommentResult,
} from './comment-ops.js';

export {
  addSingleComment,
  updateSingleComment,
  deleteSingleComment,
} from './comment-ops.js';

// Board operations
export type {
  CreateBoardArgs,
  UpdateBoardArgs,
  BoardIdArgs,
  BoardResult,
} from './board-ops.js';

export {
  createSingleBoard,
  updateSingleBoard,
  deleteSingleBoard,
  closeSingleBoard,
  reopenSingleBoard,
} from './board-ops.js';

// Work logging operations
export type {
  LogWorkSessionArgs,
  WorkSessionResult,
} from './logging-ops.js';

export {
  logSingleWorkSession,
} from './logging-ops.js';

// Project operations
export type {
  CreateProjectArgs,
  UpdateProjectArgs,
  ProjectIdArgs,
  ProjectResult,
} from './project-ops.js';

export {
  createSingleProject,
  updateSingleProject,
  deleteSingleProject,
  closeSingleProject,
  reopenSingleProject,
} from './project-ops.js';

// Milestone operations
export type {
  CreateMilestoneArgs,
  UpdateMilestoneArgs,
  MilestoneIdArgs,
  MilestoneResult,
} from './milestone-ops.js';

export {
  createSingleMilestone,
  updateSingleMilestone,
  deleteSingleMilestone,
  closeSingleMilestone,
  reopenSingleMilestone,
} from './milestone-ops.js';

// Stage operations
export type {
  CreateStageArgs,
  UpdateStageArgs,
  StageIdArgs,
  StageResult,
} from './stage-ops.js';

export {
  createSingleStage,
  updateSingleStage,
  deleteSingleStage,
} from './stage-ops.js';

// Category operations
export type {
  CreateCategoryArgs,
  CategoryResult,
} from './category-ops.js';

export {
  createSingleCategory,
} from './category-ops.js';

// Tag operations
export type {
  CreateTagArgs,
  TagIdArgs,
  TagResult,
} from './tag-ops.js';

export {
  createSingleTag,
  deleteSingleTag,
} from './tag-ops.js';

// Design element operations
export type {
  CreateDesignElementTypeArgs,
  DesignElementTypeResult,
  CreateDesignElementArgs,
  UpdateDesignElementArgs,
  DesignElementIdArgs,
  DesignElementResult,
} from './design-element-ops.js';

export {
  createSingleDesignElementType,
  createSingleDesignElement,
  updateSingleDesignElement,
  deleteSingleDesignElement,
} from './design-element-ops.js';

// Batch wrapper
export type {
  BatchInternalResult,
  BatchConfig,
} from './batch-wrapper.js';

export {
  batchInternalOperation,
  batchInternalOperationSequential,
  toBatchOperationResult,
} from './batch-wrapper.js';
