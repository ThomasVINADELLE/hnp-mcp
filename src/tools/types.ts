/**
 * Tool handler type definitions
 */

import type { ResponseBuilder } from '../utils/response-builder.js';
import type { BatchOperationResult } from '../types/hacknplan.js';

/**
 * Tool exposure mode for slim vs full API.
 * - 'core': Always exposed (30 tools in slim mode)
 * - 'full': Only exposed in full mode (117 tools total)
 */
export type ToolMode = 'core' | 'full';

/**
 * Deprecation information for a parameter.
 */
export interface DeprecatedParameter {
  /**
   * Name of the deprecated parameter
   */
  name: string;
  /**
   * Replacement parameter name (if renamed)
   */
  replacedBy?: string;
  /**
   * Version when parameter was deprecated
   */
  deprecatedSince: string;
  /**
   * Version when parameter will be removed
   */
  removalVersion: string;
  /**
   * Migration guidance message
   */
  migrationGuide: string;
  /**
   * Optional: Function to automatically migrate old value to new parameter
   */
  autoMigrate?: (oldValue: unknown) => { paramName: string; value: unknown };
}

/**
 * Tool handler context - provides access to all services
 */
export interface ToolContext {
  apiKey: string;
  defaultProjectId: number | null;
  responseBuilder?: ResponseBuilder;
  cache: {
    get: <T>(key: string) => T | null;
    set: <T>(key: string, value: T, ttl: number) => void;
    invalidate: (pattern: string) => void;
  };
  httpRequest: <T>(endpoint: string, method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown) => Promise<T>;
  getMetadata: (projectId: number, include?: import('../api/metadata.js').MetadataType[]) => Promise<unknown>;
  invalidateMetadataCache: (projectId: number) => void;
  invalidateProjectListCache: () => void;
  resolveProjectId: (providedId: number | undefined) => number;
  resolveProjectIdFromName: (identifier: string | number | undefined) => Promise<number>;
  resolveWorkItemId: (projectId: number, task: string | number) => Promise<import('../utils/resolution.js').WorkItemResolutionResult>;
  resolveTagIds: (projectId: number, tags: (string | number)[]) => Promise<number[]>;
  resolveTagIdsWithWarnings: (projectId: number, tags: (string | number)[]) => Promise<{ validIds: number[]; warnings: string[] }>;
  resolveCategoryId: (projectId: number, category: string | number) => Promise<number>;
  resolveImportanceLevelId: (projectId: number, level: string | number | undefined) => Promise<number>;
  paginateResults: <T>(items: T[], offset?: number, limit?: number) => unknown;
  searchWorkItems: (projectId: number, filters: unknown) => Promise<unknown[]>;
  batchOperation: <T, R>(items: T[], operation: (item: T) => Promise<R>, itemIdentifier?: string) => Promise<BatchOperationResult<R>>;
  slimWorkItem: (item: any) => any;
  slimProject: (project: any) => any;
  slimBoard: (board: any) => any;
  setRuntimeDefaultProjectId: (projectId: number) => void;
}

/**
 * Tool handler function signature
 */
export type ToolHandler<TArgs = unknown, TResult = unknown> = (
  args: TArgs,
  context: ToolContext
) => Promise<TResult>;

/**
 * Tool definition with handler
 */
export interface ToolDefinition<TArgs = any, TResult = unknown> {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  handler: ToolHandler<TArgs, TResult>;
  /**
   * Tool exposure mode: 'core' for slim mode (30 tools), 'full' for full mode only.
   * Defaults to 'full' if not specified.
   */
  mode?: ToolMode;
  /**
   * Deprecated parameters for this tool.
   * Used to warn users about parameters that will be removed in future versions.
   */
  deprecatedParams?: DeprecatedParameter[];
}

/**
 * Tool registry - maps tool names to handlers
 */
export type ToolRegistry = Map<string, ToolDefinition>;
