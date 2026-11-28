/**
 * Project-scoped configuration utilities
 * Handles .mcp.json discovery and project ID resolution
 */

import * as fs from 'fs';
import * as path from 'path';

/**
 * Project configuration from .mcp.json
 */
export interface ProjectConfig {
  HACKNPLAN_DEFAULT_PROJECT?: number;
  HACKNPLAN_DELETION_CACHE_SIZE?: number;
  HACKNPLAN_REQUIRE_DELETE_CONFIRMATION?: boolean;
}

/**
 * Load project configuration from .mcp.json in current working directory
 *
 * @returns Project config if .mcp.json exists and is valid, null otherwise
 */
export function loadProjectConfig(): ProjectConfig | null {
  try {
    const mcpConfigPath = path.join(process.cwd(), '.mcp.json');
    if (fs.existsSync(mcpConfigPath)) {
      const content = fs.readFileSync(mcpConfigPath, 'utf-8');
      return JSON.parse(content) as ProjectConfig;
    }
  } catch (err) {
    // Silent fail - .mcp.json is optional
  }
  return null;
}

/**
 * Resolve project ID with fallback chain:
 * 1. Explicit providedId parameter
 * 2. .mcp.json in current working directory
 * 3. Environment variable HACKNPLAN_DEFAULT_PROJECT
 * 4. Throw error
 *
 * @param providedId - Explicitly provided project ID
 * @param envDefaultId - Default from HACKNPLAN_DEFAULT_PROJECT env var
 * @returns Resolved project ID
 * @throws Error if no project ID can be resolved
 */
export function resolveProjectIdWithConfig(
  providedId: number | undefined,
  envDefaultId: number | null
): number {
  // 1. Explicit parameter takes precedence
  if (providedId !== undefined && providedId !== null) {
    return providedId;
  }

  // 2. Try .mcp.json in current directory
  const projectConfig = loadProjectConfig();
  if (projectConfig?.HACKNPLAN_DEFAULT_PROJECT) {
    return projectConfig.HACKNPLAN_DEFAULT_PROJECT;
  }

  // 3. Fall back to environment variable
  if (envDefaultId !== null) {
    return envDefaultId;
  }

  // 4. No project ID found
  throw new Error(
    'projectId required. Provide it explicitly, create .mcp.json with HACKNPLAN_DEFAULT_PROJECT, or set HACKNPLAN_DEFAULT_PROJECT env var.'
  );
}

/**
 * Get project-scoped config value with fallback to environment
 *
 * @param key - Config key to lookup
 * @param envValue - Environment variable value
 * @returns Resolved config value (project config > env var > undefined)
 */
export function getConfigValue<T>(key: keyof ProjectConfig, envValue: T | undefined): T | undefined {
  const projectConfig = loadProjectConfig();
  if (projectConfig && key in projectConfig) {
    return projectConfig[key] as T;
  }
  return envValue;
}
