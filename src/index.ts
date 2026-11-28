#!/usr/bin/env node

/**
 * HacknPlan MCP Server
 * Pure TypeScript implementation with modular architecture
 */

import * as fs from 'fs';
import * as path from 'path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { LRUCache } from './core/cache.js';
import { createHttpClient, retryOperation } from './core/client.js';
import { parseVerbosity, setGlobalVerbosity, type OutputVerbosity } from './core/verbosity.js';
import { getProjectMetadata, invalidateMetadataCache, getProjectList, invalidateProjectListCache, type MetadataType } from './api/metadata.js';
import { searchWorkItems } from './api/search.js';
import {
  resolveProjectId as resolveProjectIdUtil,
  resolveProjectIdFromName as resolveProjectIdFromNameUtil,
  resolveWorkItemId as resolveWorkItemIdUtil,
  resolveTagIds as resolveTagIdsUtil,
  resolveTagIdsWithWarnings as resolveTagIdsWithWarningsUtil,
  resolveCategoryId as resolveCategoryIdUtil,
  resolveImportanceLevelId as resolveImportanceLevelIdUtil,
} from './utils/resolution.js';
import { enhanceProjectNotFoundError } from './utils/errors.js';
import { batchOperation } from './utils/batch.js';
import { paginateResults } from './utils/pagination.js';
import { formatToolResult } from './utils/compact-output.js';
import { createGlobalRegistry, executeTool, getToolSchemas, getToolCounts } from './tools/registry.js';
import type { ToolContext } from './tools/types.js';
import type { ProjectMetadata } from './types/hacknplan.js';

// ============ CONFIGURATION ============

// Security: Only accept API key from environment variables, never CLI arguments
const API_KEY = process.env.HACKNPLAN_API_KEY;

// Detect and reject insecure CLI argument usage
if (process.argv.some(arg => arg.includes('api-key') || arg.includes('apikey'))) {
  console.error('ERROR: API key detected in CLI arguments - this is insecure!');
  console.error('API keys in process arguments are visible to all system users via ps/top.');
  console.error('');
  console.error('Use environment variables instead:');
  console.error('  export HACKNPLAN_API_KEY=your_key');
  console.error('  node dist/index.js');
  console.error('');
  console.error('Or in Claude Code:');
  console.error('  claude mcp add hacknplan -s user -e HACKNPLAN_API_KEY=key -- node /path/to/dist/index.js');
  process.exit(1);
}

const BASE_URL = 'https://api.hacknplan.com/v0';
const DEFAULT_PROJECT_ID = process.env.HACKNPLAN_DEFAULT_PROJECT
  ? parseInt(process.env.HACKNPLAN_DEFAULT_PROJECT, 10)
  : null;

// Slim mode: expose only 29 core tools instead of all tools (reduces context usage by ~75%)
const SLIM_MODE = process.env.HACKNPLAN_SLIM_MODE === 'true';

// Output verbosity: 'full' (default) or 'slim' for token-efficient list operations
const OUTPUT_VERBOSITY = parseVerbosity(process.env.HACKNPLAN_OUTPUT_VERBOSITY);
setGlobalVerbosity(OUTPUT_VERBOSITY);

// Runtime override for default project ID (set via set_default_project_id tool)
let RUNTIME_DEFAULT_PROJECT_ID: number | null = null;

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// ============ CACHE SYSTEM ============

const cache = new LRUCache<any>(1000);

function getCacheKey(endpoint: string, params: Record<string, unknown> = {}): string {
  return `${endpoint}:${JSON.stringify(params)}`;
}

function invalidateCache(pattern: string): void {
  const keys = Array.from(cache.keys());
  for (const key of keys) {
    if (key.includes(pattern)) {
      cache.delete(key);
    }
  }
}

// ============ HTTP CLIENT ============
// Consolidated HTTP client from core/client.ts

const httpRequest = createHttpClient(API_KEY!);

async function cacheOperation<T>(
  cacheKey: string,
  operation: () => Promise<T>,
  ttl: number = CACHE_TTL
): Promise<T> {
  const cached = cache.get(cacheKey);
  if (cached) return cached as T;

  const result = await operation();
  cache.set(cacheKey, result, ttl);
  return result;
}

async function hacknplanRequest<T>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
  body: unknown = null,
  useCache: boolean = true
): Promise<T> {
  const operation = async () => {
    try {
      return await httpRequest<T>(endpoint, method, body);
    } catch (error: any) {
      // Detect project 404 errors and enhance with available projects list
      if (error?.status === 404 && endpoint.match(/\/projects\/\d+/)) {
        const projectIdMatch = endpoint.match(/\/projects\/(\d+)/);
        if (projectIdMatch) {
          const invalidProjectId = parseInt(projectIdMatch[1], 10);
          try {
            // Use cached project list to show available projects
            const projects = await getProjectList(cache as LRUCache<any>, httpRequest, CACHE_TTL);
            const formatted = projects.map(p => ({ id: p.projectId, name: p.name }));
            throw enhanceProjectNotFoundError(invalidProjectId, formatted);
          } catch (fetchError) {
            // If we can't fetch project list, just rethrow original error
            throw error;
          }
        }
      }
      throw error;
    }
  };

  // GET requests: cache → retry → fetch
  if (method === 'GET' && useCache) {
    return await cacheOperation(
      getCacheKey(endpoint),
      () => retryOperation(operation)
    );
  }

  // Write operations: retry → fetch → invalidate cache
  const result = await retryOperation(operation);

  if (method !== 'GET') {
    const projectMatch = endpoint.match(/\/projects\/(\d+)/);
    const projectId = projectMatch ? projectMatch[1] : null;

    if (endpoint.includes('workitems')) {
      if (projectId) {
        invalidateCache(`/projects/${projectId}/workitems`);
        invalidateCache(`/projects/${projectId}/boards`);
        invalidateCache(`metrics:${projectId}`);
      } else {
        invalidateCache('workitems');
        invalidateCache('boards');
        invalidateCache('metrics');
      }
    } else if (endpoint.includes('boards')) {
      if (projectId) {
        invalidateCache(`/projects/${projectId}/boards`);
      } else {
        invalidateCache('boards');
      }
    } else if (endpoint.includes('projects')) {
      invalidateCache('projects');
    }
  }

  return result;
}

// ============ HELPER FUNCTIONS ============

function resolveProjectId(providedId: number | undefined): number {
  if (providedId !== undefined && providedId !== null) return providedId;

  // Priority: Runtime override > .mcp.json > Environment variable
  if (RUNTIME_DEFAULT_PROJECT_ID !== null) return RUNTIME_DEFAULT_PROJECT_ID;

  // Try .mcp.json in current working directory
  try {
    const mcpConfigPath = path.join(process.cwd(), '.mcp.json');
    if (fs.existsSync(mcpConfigPath)) {
      const mcpConfig = JSON.parse(fs.readFileSync(mcpConfigPath, 'utf-8'));
      if (mcpConfig.defaultProjectId) {
        return Number(mcpConfig.defaultProjectId);
      }
    }
  } catch (err) {
    // Silent fail - .mcp.json is optional
  }

  if (DEFAULT_PROJECT_ID) return DEFAULT_PROJECT_ID;
  throw new Error('projectId required. Provide it, create .mcp.json with defaultProjectId, set HACKNPLAN_DEFAULT_PROJECT env var, or use set_default_project_id tool.');
}

function slimWorkItem(item: any): any {
  const result: any = {
    workItemId: item.workItemId,
    title: item.title,
    isCompleted: item.isCompleted,
  };

  // Convert all IDs to [id, name] tuples
  if (item.categoryId != null) {
    result.category = [item.categoryId, item.category?.name || null];
  }

  if (item.stageId != null) {
    result.stage = [item.stageId, item.stage?.name || null];
  }

  if (item.importanceLevelId != null) {
    result.importance = [item.importanceLevelId, item.importanceLevel?.name || null];
  }

  if (item.boardId != null) {
    result.board = [item.boardId, item.board?.name || null];
  }

  if (item.milestoneId != null) {
    result.milestone = [item.milestoneId, item.milestone?.name || null];
  }

  if (item.designElementId != null) {
    result.designElement = [item.designElementId, item.designElement?.name || null];
  }

  if (item.parentStoryId != null) {
    result.parentStory = [item.parentStoryId, item.parentStory?.title || null];
  }

  // Convert tag IDs to [id, name] tuples
  if (item.tagIds && item.tagIds.length > 0) {
    result.tags = item.tags
      ? item.tags.map((t: any) => [t.tagId, t.name])
      : item.tagIds.map((id: number) => [id, null]);
  }

  // Convert assigned user IDs to [id, name] tuples
  if (item.assignedUserIds && item.assignedUserIds.length > 0) {
    result.assignedUsers = item.assignedUsers
      ? item.assignedUsers.map((u: any) => [u.user?.id ?? u.userId, u.user?.name ?? u.name])
      : item.assignedUserIds.map((id: number) => [id, null]);
  }

  // Include estimate if present
  if (item.estimatedCost != null) {
    result.estimatedCost = item.estimatedCost;
  }

  return result;
}

function slimBoard(board: any): any {
  const result: any = {
    board: [board.boardId, board.name],
  };

  // Add other fields
  if (board.startDate != null) result.startDate = board.startDate;
  if (board.endDate != null) result.endDate = board.endDate;
  if (board.isClosed != null) result.isClosed = board.isClosed;
  if (board.workItemCount != null) result.workItemCount = board.workItemCount;

  return result;
}

function slimProject(project: any): any {
  return {
    project: [project.projectId, project.name],
    isClosed: project.isClosed,
  };
}

// ============ TOOL CONTEXT ============

function createToolContext(): ToolContext {
  return {
    apiKey: API_KEY!,
    defaultProjectId: RUNTIME_DEFAULT_PROJECT_ID ?? DEFAULT_PROJECT_ID,
    cache: {
      get: <T>(key: string) => cache.get(key) as T | null,
      set: <T>(key: string, value: T, ttl: number) => cache.set(key, value, ttl),
      invalidate: (pattern: string) => invalidateCache(pattern),
    },
    httpRequest: hacknplanRequest,
    getMetadata: (projectId: number, include?: MetadataType[]) =>
      getProjectMetadata(cache as LRUCache<ProjectMetadata>, hacknplanRequest, projectId, CACHE_TTL, include),
    invalidateMetadataCache: (projectId: number) =>
      invalidateMetadataCache(cache as LRUCache<ProjectMetadata>, projectId),
    invalidateProjectListCache: () =>
      invalidateProjectListCache(cache),
    resolveProjectId,
    resolveProjectIdFromName: (identifier: string | number | undefined) =>
      resolveProjectIdFromNameUtil(
        () => getProjectList(cache as LRUCache<any>, hacknplanRequest, CACHE_TTL),
        identifier,
        DEFAULT_PROJECT_ID
      ),
    resolveWorkItemId: (projectId: number, task: string | number) =>
      resolveWorkItemIdUtil(hacknplanRequest, projectId, task),
    resolveTagIds: (projectId: number, tags: (string | number)[]) =>
      resolveTagIdsUtil(
        (pid: number) => getProjectMetadata(cache as LRUCache<ProjectMetadata>, hacknplanRequest, pid, CACHE_TTL),
        projectId,
        tags
      ),
    resolveTagIdsWithWarnings: (projectId: number, tags: (string | number)[]) =>
      resolveTagIdsWithWarningsUtil(
        (pid: number) => getProjectMetadata(cache as LRUCache<ProjectMetadata>, hacknplanRequest, pid, CACHE_TTL),
        projectId,
        tags
      ),
    resolveCategoryId: (projectId: number, category: string | number) =>
      resolveCategoryIdUtil(
        (pid: number) => getProjectMetadata(cache as LRUCache<ProjectMetadata>, hacknplanRequest, pid, CACHE_TTL),
        projectId,
        category
      ),
    resolveImportanceLevelId: (projectId: number, level: string | number | undefined) =>
      resolveImportanceLevelIdUtil(
        (pid: number) => getProjectMetadata(cache as LRUCache<ProjectMetadata>, hacknplanRequest, pid, CACHE_TTL),
        projectId,
        level
      ),
    paginateResults,
    searchWorkItems: (projectId: number, filters: any) =>
      searchWorkItems(
        cache as any,
        hacknplanRequest,
        (pid: number) => getProjectMetadata(cache as LRUCache<ProjectMetadata>, hacknplanRequest, pid, CACHE_TTL),
        projectId,
        filters
      ),
    batchOperation: batchOperation as any,
    slimWorkItem,
    slimProject,
    slimBoard,
    setRuntimeDefaultProjectId: (projectId: number) => {
      RUNTIME_DEFAULT_PROJECT_ID = projectId;
    },
  };
}

// ============ MCP SERVER ============

const server = new Server(
  {
    name: 'hacknplan-mcp',
    version: '7.2.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

const toolRegistry = createGlobalRegistry(SLIM_MODE);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: getToolSchemas(toolRegistry),
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    const context = createToolContext();
    const result = await executeTool(toolRegistry, name, args, context, SLIM_MODE);
    return { content: [{ type: 'text', text: formatToolResult(result, name, args) }] };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Error: ${(error as Error).message}` }],
      isError: true,
    };
  }
});

// ============ MAIN ============

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  const counts = getToolCounts();
  const toolCount = SLIM_MODE ? counts.core : counts.total;
  const modeLabel = SLIM_MODE ? 'SLIM' : 'FULL';

  console.error('HacknPlan MCP server v7.2.0 running on stdio');
  console.error(`Mode: ${modeLabel} (${toolCount} tools)`);
  if (SLIM_MODE) {
    console.error('Slim mode active: 29 core tools for reduced context usage');
  }
  console.error('Pure TypeScript | Full type safety | O(1) lookup | Modular architecture');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
