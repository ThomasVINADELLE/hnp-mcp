/**
 * Tool handler registry system for MCP tool management.
 *
 * Provides centralized registration, lookup, and execution of MCP tools
 * with duplicate name detection and type-safe handlers.
 */

import type { ToolDefinition, ToolRegistry, ToolContext } from './types.js';
import type { APIResponse, HacknPlanProject } from '../types/hacknplan.js';
import { projectTools } from './projects.js';
import { boardTools } from './boards.js';
import { milestoneTools } from './milestones.js';
import { workItemTools } from './work-items.js';
import { commentTools } from './comments.js';
import { subTaskTools } from './subtasks.js';
import { designElementTools } from './design-elements.js';
import { configurationTools } from './configuration.js';
import { advancedTools } from './advanced.js';
import { utilityTools } from './utilities.js';
import * as attachmentTools from './attachments.js';
import { workflowTools } from './workflow.js';
import { queryTools } from './queries.js';
import { confirmationTools } from './deletion-confirmation.js';
import { recoveryTools } from './deletion-recovery.js';

/**
 * Create tool registry from tool definitions with duplicate detection.
 *
 * Builds a Map-based registry from an array of tool definitions, enforcing
 * unique tool names. Throws on duplicate names to prevent registration conflicts.
 *
 * @param tools - Array of tool definitions to register
 * @returns Map-based tool registry
 * @throws Error if duplicate tool name detected
 *
 * @example
 * ```typescript
 * const registry = createToolRegistry([
 *   { name: 'get_project', description: '...', inputSchema: {...}, handler: ... },
 *   { name: 'list_projects', description: '...', inputSchema: {...}, handler: ... }
 * ]);
 * ```
 */
export function createToolRegistry(tools: ToolDefinition[]): ToolRegistry {
  const registry: ToolRegistry = new Map();

  for (const tool of tools) {
    if (registry.has(tool.name)) {
      throw new Error(`Duplicate tool name: ${tool.name}`);
    }
    registry.set(tool.name, tool);
  }

  return registry;
}

/**
 * Get all tool schemas for MCP ListTools response.
 *
 * Extracts tool metadata (name, description, inputSchema) from the registry
 * for MCP protocol ListTools handler. Strips handler functions and internal state.
 *
 * @param registry - Tool registry
 * @returns Array of tool schemas for MCP ListTools response
 *
 * @example
 * ```typescript
 * const schemas = getToolSchemas(registry);
 * // Returns: [{ name: 'get_project', description: '...', inputSchema: {...} }, ...]
 * ```
 */
export function getToolSchemas(registry: ToolRegistry): Array<{
  name: string;
  description: string;
  inputSchema: unknown;
}> {
  return Array.from(registry.values()).map(tool => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }));
}

/**
 * Execute a tool handler by name with type-safe result casting.
 *
 * Looks up tool by name in registry and invokes handler with provided arguments
 * and context. Throws if tool name not found.
 *
 * @param registry - Tool registry
 * @param toolName - Tool name to execute
 * @param args - Tool arguments (validated against inputSchema by MCP)
 * @param context - Tool execution context with services
 * @returns Promise resolving to tool result
 * @throws Error if tool name not found
 *
 * @example
 * ```typescript
 * const result = await executeTool<Project>(
 *   registry,
 *   'get_project',
 *   { projectId: 123 },
 *   context
 * );
 * ```
 */
export async function executeTool<TResult = unknown>(
  registry: ToolRegistry,
  toolName: string,
  args: unknown,
  context: ToolContext,
  isSlimMode: boolean = false
): Promise<TResult> {
  const tool = registry.get(toolName);

  if (!tool) {
    // Check if tool exists in full mode but not in slim mode
    if (isSlimMode) {
      const allTools = getAllTools();
      const toolExistsInFull = allTools.some(t => t.name === toolName);

      if (toolExistsInFull) {
        throw new Error(
          `Tool "${toolName}" is not available in slim mode (26 core tools).\n\n` +
          `This tool requires full mode (89 tools). To enable it:\n\n` +
          `1. Stop the MCP server\n` +
          `2. Update your configuration:\n` +
          `   claude mcp add hacknplan -s user \\\n` +
          `     -e HACKNPLAN_API_KEY=your-key \\\n` +
          `     -e HACKNPLAN_SLIM_MODE=false \\\n` +
          `     -- node /path/to/hacknplan-mcp/dist/index.js\n\n` +
          `Or remove HACKNPLAN_SLIM_MODE to use full mode by default.\n\n` +
          `Core tools: Projects, boards, work items, design elements, queries, workflow shortcuts.\n` +
          `Full tools: +Attachments, batch operations, metadata management, advanced features.`
        );
      }
    }

    throw new Error(`Unknown tool: ${toolName}`);
  }

  // Create fresh ResponseBuilder for this tool execution
  const { ResponseBuilder } = await import('../utils/response-builder.js');
  const responseBuilder = new ResponseBuilder();

  // Create enhanced context with ResponseBuilder
  const enhancedContext = {
    ...context,
    responseBuilder,
  };

  // Pre-process args: resolve all common arguments (projectId, categoryId, tagIds, etc.)
  const { resolvedArgs, messages } = await resolveToolArgs(args, enhancedContext, tool);

  // Add resolution messages to builder
  for (const msg of messages) {
    responseBuilder.add(msg.severity, msg.message, msg.details);
  }

  // Execute handler with resolved args and enhanced context
  const result = await tool.handler(resolvedArgs, enhancedContext) as TResult;

  // If handler didn't use responseBuilder, return result as-is
  // If it did, responseBuilder.build() will be called by handler
  return result;
}

/**
 * Resolve common arguments before passing to tool handlers.
 * Centralizes all ID/name resolution in one place.
 *
 * Handles:
 * - projectId: Uses HACKNPLAN_DEFAULT_PROJECT env var if undefined
 * - categoryId: Resolves string names like "programming" → numeric ID
 * - importanceLevelId: Resolves string names like "urgent" → numeric ID
 * - tagIds: Resolves string names like ["vulkan", "performance"] → numeric IDs
 *
 * @returns Resolved arguments and any warning/info messages from resolution
 */
async function resolveToolArgs(
  args: unknown,
  context: ToolContext,
  tool: ToolDefinition
): Promise<{ resolvedArgs: unknown;
messages: Array<{ severity: 'info' | 'warning' | 'error'; message: string; details?: Record<string, unknown> }> }> {
  const messages: Array<{ severity: 'info' | 'warning' | 'error'; message: string; details?: Record<string, unknown> }> = [];

  if (!args || typeof args !== 'object') {
    return { resolvedArgs: args, messages };
  }

  const argsObj = args as Record<string, unknown>;
  const resolved = { ...argsObj };

  // ============================================================================
  // STEP 0: Check for deprecated parameters
  // ============================================================================
  if (tool.deprecatedParams && tool.deprecatedParams.length > 0) {
    for (const deprecatedParam of tool.deprecatedParams) {
      if (deprecatedParam.name in argsObj) {
        const oldValue = argsObj[deprecatedParam.name];

        // Build deprecation warning message
        const warningLines: string[] = [
          `Parameter '${deprecatedParam.name}' is deprecated in tool '${tool.name}'`,
          `Deprecated since: ${deprecatedParam.deprecatedSince}`,
          `Will be removed in: ${deprecatedParam.removalVersion}`,
          '',
          `Migration: ${deprecatedParam.migrationGuide}`
        ];

        // If there's a replacement parameter, mention it
        if (deprecatedParam.replacedBy) {
          warningLines.push('', `Use '${deprecatedParam.replacedBy}' instead`);
        }

        // Auto-migrate if migration function provided
        if (deprecatedParam.autoMigrate) {
          try {
            const migrated = deprecatedParam.autoMigrate(oldValue);
            resolved[migrated.paramName] = migrated.value;
            // Remove old parameter after migration
            delete resolved[deprecatedParam.name];

            warningLines.push('', `✓ Auto-migrated to '${migrated.paramName}': ${JSON.stringify(migrated.value)}`);
          } catch (error) {
            warningLines.push('', `⚠ Auto-migration failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        }

        messages.push({
          severity: 'warning',
          message: warningLines.join('\n'),
          details: {
            deprecatedParameter: deprecatedParam.name,
            replacedBy: deprecatedParam.replacedBy,
            deprecatedSince: deprecatedParam.deprecatedSince,
            removalVersion: deprecatedParam.removalVersion,
            providedValue: oldValue
          }
        });
      }
    }
  }

  // 1. Resolve projectId (required for subsequent resolutions)
  // Check if tool schema has projectId property - if so, ensure it's resolved even if not provided
  const hasProjectIdInSchema = 'projectId' in (tool.inputSchema.properties || {});
  if (hasProjectIdInSchema || 'projectId' in argsObj) {
    const originalId = argsObj.projectId as number | undefined;

    try {
      resolved.projectId = context.resolveProjectId(originalId);

      // Add info message if using default project
      if (originalId === undefined && context.defaultProjectId !== null) {
        messages.push({
          severity: 'info',
          message: `Using default project ID: ${context.defaultProjectId}`,
          details: { projectId: context.defaultProjectId }
        });
      }
    } catch (error) {
      // Fetch available projects to help user
      let availableProjects: Array<{ id: number; name: string }> = [];
      try {
        const projectsResponse = await context.httpRequest<APIResponse<HacknPlanProject>>('/projects');
        const projects = Array.isArray(projectsResponse) ? projectsResponse : (projectsResponse.items || []);
        availableProjects = projects.map((p: any) => ({ id: p.id, name: p.name }));
      } catch {
        // If fetching projects fails, continue without the list
      }

      messages.push({
        severity: 'error',
        message: originalId !== undefined
          ? `Project ${originalId} not found or inaccessible`
          : 'projectId required but not provided and HACKNPLAN_DEFAULT_PROJECT is not set',
        details: {
          providedProjectId: originalId,
          availableProjects: availableProjects.length > 0 ? availableProjects : undefined,
          suggestion: availableProjects.length > 0
            ? 'Use one of the available project IDs listed above, or set HACKNPLAN_DEFAULT_PROJECT environment variable'
            : 'Set HACKNPLAN_DEFAULT_PROJECT environment variable or provide a valid projectId'
        }
      });

      // Re-throw to stop execution
      throw error;
    }
  }

  // 2. Resolve categoryId (string name → numeric ID)
  if ('categoryId' in argsObj && typeof argsObj.categoryId === 'string' && resolved.projectId) {
    resolved.categoryId = await context.resolveCategoryId(
      resolved.projectId as number,
      argsObj.categoryId
    );
  }

  // 3. Resolve importanceLevelId (string name → numeric ID)
  if ('importanceLevelId' in argsObj && typeof argsObj.importanceLevelId === 'string' && resolved.projectId) {
    resolved.importanceLevelId = await context.resolveImportanceLevelId(
      resolved.projectId as number,
      argsObj.importanceLevelId
    );
  }

  // 4. Resolve tagIds (string names → numeric IDs) with graceful error handling
  if ('tagIds' in argsObj && Array.isArray(argsObj.tagIds) && resolved.projectId) {
    // Check if any tags are strings
    const hasStringTags = argsObj.tagIds.some(tag => typeof tag === 'string');
    if (hasStringTags) {
      const { validIds, warnings } = await context.resolveTagIdsWithWarnings(
        resolved.projectId as number,
        argsObj.tagIds as (string | number)[]
      );
      resolved.tagIds = validIds;

      // Add warnings about unknown tags
      for (const warning of warnings) {
        messages.push({
          severity: 'warning',
          message: `${warning}. Add the tag to your project first, then update this task manually to include it.`,
          details: { unknownTag: warning.replace('Unknown tag: ', '') }
        });
      }
    }
  }

  return { resolvedArgs: resolved, messages };
}

/**
 * Get all available tools from all modules.
 *
 * @returns Array of all tool definitions
 */
function getAllTools(): ToolDefinition[] {
  return [
    ...projectTools,
    ...boardTools,
    ...milestoneTools,
    ...workItemTools,
    ...commentTools,
    ...subTaskTools,
    ...designElementTools,
    ...configurationTools,
    ...advancedTools,
    ...utilityTools,
    ...workflowTools,
    ...queryTools,
    ...Object.values(attachmentTools),
    ...confirmationTools,
    ...recoveryTools,
  ];
}

/**
 * Create global tool registry by combining all tool modules.
 *
 * Aggregates tools from all domain modules (projects, boards, milestones,
 * work items, comments, design elements, configuration, advanced, utilities,
 * workflow, attachments, queries, confirmation, recovery) into a single unified registry.
 *
 * @param slimMode - If true, only expose core tools (29 tools). Default: false (all tools).
 * @returns Tool registry with either 29 core tools (slim mode) or all tools (full mode)
 *
 * @example
 * ```typescript
 * // Full mode (default): all tools
 * const registry = createGlobalRegistry();
 *
 * // Slim mode: 29 core tools for reduced context usage
 * const slimRegistry = createGlobalRegistry(true);
 * ```
 */
export function createGlobalRegistry(slimMode: boolean = false): ToolRegistry {
  const allTools = getAllTools();

  if (slimMode) {
    // Filter to only core tools (mode === 'core')
    const coreTools = allTools.filter(t => t.mode === 'core');
    return createToolRegistry(coreTools);
  }

  // Full mode: all tools
  return createToolRegistry(allTools);
}

/**
 * Get tool count statistics.
 *
 * @returns Object with total tools and core tools count
 */
export function getToolCounts(): { total: number; core: number } {
  const allTools = getAllTools();
  const coreTools = allTools.filter(t => t.mode === 'core');
  return {
    total: allTools.length,
    core: coreTools.length,
  };
}
