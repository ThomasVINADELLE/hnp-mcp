/**
 * Shared context adapter for converting ToolContext to InternalContext
 *
 * This module provides a single point of conversion between the tool handler
 * interface (ToolContext) and the internal operations interface (InternalContext).
 * Eliminates code duplication across tool files.
 */

import type { ToolContext } from '../tools/types.js';
import type { InternalContext } from './types.js';
import type { ProjectMetadata } from '../types/hacknplan.js';

/**
 * Converts a ToolContext to InternalContext.
 *
 * This adapter allows internal operations to be called from tool handlers
 * without requiring the full ToolContext interface. Maps only the methods
 * and properties needed by internal operation handlers.
 */
export function toInternalContext(ctx: ToolContext): InternalContext {
  return {
    httpRequest: ctx.httpRequest,
    cache: ctx.cache,
    getMetadata: ctx.getMetadata as (projectId: number) => Promise<ProjectMetadata>,
    resolveCategoryId: ctx.resolveCategoryId,
    resolveImportanceLevelId: ctx.resolveImportanceLevelId,
    resolveTagIdsWithWarnings: ctx.resolveTagIdsWithWarnings,
    resolveTagIds: ctx.resolveTagIds,
  };
}
