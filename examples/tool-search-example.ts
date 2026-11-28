#!/usr/bin/env node
/**
 * HacknPlan MCP with Tool Search - TypeScript Example
 *
 * Demonstrates using the HacknPlan MCP server with Claude API tool search feature.
 * This reduces initial context consumption from ~72K tokens to ~8.7K tokens.
 *
 * Requirements:
 *   npm install @anthropic-ai/sdk
 *
 * Environment:
 *   ANTHROPIC_API_KEY=your_anthropic_key
 *   HACKNPLAN_API_KEY=your_hacknplan_key
 *   HACKNPLAN_DEFAULT_PROJECT=123  # Optional
 */

import Anthropic from "@anthropic-ai/sdk";

// Configuration
const HACKNPLAN_MCP_PATH = "C:/path/to/hnp-mcp/dist/index.js"; // Update to your path
const DEFAULT_PROJECT_ID = process.env.HACKNPLAN_DEFAULT_PROJECT || "123";

// Tool loading strategy: Keep only frequently used tools immediately available
const ALWAYS_LOADED_TOOLS = [
  // Core work item operations (most common)
  "list_work_items_slim",
  "get_work_item",
  "create_work_item",
  "update_work_item",
  "get_my_current_tasks",

  // Essential project/board navigation
  "list_projects_slim",
  "list_boards_slim",
  "get_project",
];

interface MCPToolConfig {
  type: string;
  name?: string;
  mcp_server_name?: string;
  default_config?: {
    defer_loading: boolean;
  };
  configs?: Record<string, { defer_loading: boolean }>;
}

/**
 * Create tool configuration with tool search enabled.
 *
 * Uses regex-based tool search with deferred loading for 88/96 tools.
 * Only 8 core tools are loaded immediately, saving ~85% of initial tokens.
 */
function createMCPToolConfig(): MCPToolConfig[] {
  return [
    // Enable regex-based tool search
    {
      type: "tool_search_tool_regex_20251119",
      name: "tool_search_tool_regex"
    },
    // Configure HacknPlan MCP toolset with deferred loading
    {
      type: "mcp_toolset",
      mcp_server_name: "hacknplan",
      default_config: {
        defer_loading: true  // Defer all tools by default
      },
      configs: Object.fromEntries(
        ALWAYS_LOADED_TOOLS.map(toolName => [
          toolName,
          { defer_loading: false }
        ])
      )
    }
  ];
}

/**
 * Example 1: Basic query using always-loaded tools.
 *
 * This will use list_work_items_slim or get_my_current_tasks without tool search.
 */
async function exampleBasicQuery() {
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY
  });

  const response = await client.beta.messages.create({
    model: "claude-sonnet-4-5-20250929",
    betas: ["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
    max_tokens: 2048,
    mcp_servers: [
      {
        type: "stdio",
        name: "hacknplan",
        command: "node",
        args: [HACKNPLAN_MCP_PATH],
        env: {
          HACKNPLAN_API_KEY: process.env.HACKNPLAN_API_KEY!,
          HACKNPLAN_DEFAULT_PROJECT: DEFAULT_PROJECT_ID
        }
      }
    ],
    tools: createMCPToolConfig() as any,
    messages: [
      {
        role: "user",
        content: "Show me all my current tasks"
      }
    ]
  });

  console.log("=== Example 1: Basic Query ===");
  console.log("Response:", JSON.stringify(response.content, null, 2));
  console.log("Token usage:", response.usage);
  console.log();

  return response;
}

/**
 * Example 2: Query requiring tool search.
 *
 * Claude will search for and discover deferred tools like:
 * - search_work_items (advanced filtering)
 * - get_blockers (dependency analysis)
 * - batch_create_work_items (bulk operations)
 */
async function exampleSearchForAdvancedTools() {
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY
  });

  const response = await client.beta.messages.create({
    model: "claude-sonnet-4-5-20250929",
    betas: ["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
    max_tokens: 2048,
    mcp_servers: [
      {
        type: "stdio",
        name: "hacknplan",
        command: "node",
        args: [HACKNPLAN_MCP_PATH],
        env: {
          HACKNPLAN_API_KEY: process.env.HACKNPLAN_API_KEY!,
          HACKNPLAN_DEFAULT_PROJECT: DEFAULT_PROJECT_ID
        }
      }
    ],
    tools: createMCPToolConfig() as any,
    messages: [
      {
        role: "user",
        content: "Find all high-priority bugs that are blocking other tasks"
      }
    ]
  });

  console.log("=== Example 2: Tool Search for Advanced Query ===");
  console.log("Response:", JSON.stringify(response.content, null, 2));

  // Check if tool search was used
  for (const block of response.content) {
    if (block.type === "server_tool_use" && (block as any).name === "tool_search_tool_regex") {
      console.log(`✓ Tool search used with query: ${(block as any).input.query}`);
    } else if (block.type === "tool_search_tool_result") {
      const discovered = (block as any).content.tool_references.map((ref: any) => ref.tool_name);
      console.log(`✓ Discovered tools: ${discovered.join(", ")}`);
    }
  }

  console.log("Token usage:", response.usage);
  console.log();

  return response;
}

/**
 * Example 3: Attachment operations (deferred tools).
 *
 * Claude will search for attachment-related tools:
 * - upload_attachment
 * - list_attachments
 * - download_attachment
 */
async function exampleAttachmentOperations() {
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY
  });

  const response = await client.beta.messages.create({
    model: "claude-sonnet-4-5-20250929",
    betas: ["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
    max_tokens: 2048,
    mcp_servers: [
      {
        type: "stdio",
        name: "hacknplan",
        command: "node",
        args: [HACKNPLAN_MCP_PATH],
        env: {
          HACKNPLAN_API_KEY: process.env.HACKNPLAN_API_KEY!,
          HACKNPLAN_DEFAULT_PROJECT: DEFAULT_PROJECT_ID
        }
      }
    ],
    tools: createMCPToolConfig() as any,
    messages: [
      {
        role: "user",
        content: "List all attachments for work item 456"
      }
    ]
  });

  console.log("=== Example 3: Attachment Operations (Deferred) ===");
  console.log("Response:", JSON.stringify(response.content, null, 2));
  console.log("Token usage:", response.usage);
  console.log();

  return response;
}

/**
 * Example 4: Batch operations (deferred tools).
 *
 * Claude will search for batch operation tools:
 * - batch_create_work_items
 * - batch_update_work_items
 * - batch_delete_work_items
 */
async function exampleBatchOperations() {
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY
  });

  const response = await client.beta.messages.create({
    model: "claude-sonnet-4-5-20250929",
    betas: ["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
    max_tokens: 2048,
    mcp_servers: [
      {
        type: "stdio",
        name: "hacknplan",
        command: "node",
        args: [HACKNPLAN_MCP_PATH],
        env: {
          HACKNPLAN_API_KEY: process.env.HACKNPLAN_API_KEY!,
          HACKNPLAN_DEFAULT_PROJECT: DEFAULT_PROJECT_ID
        }
      }
    ],
    tools: createMCPToolConfig() as any,
    messages: [
      {
        role: "user",
        content: "Create 5 tasks for the new feature: UI design, backend API, database schema, tests, documentation"
      }
    ]
  });

  console.log("=== Example 4: Batch Operations (Deferred) ===");
  console.log("Response:", JSON.stringify(response.content, null, 2));
  console.log("Token usage:", response.usage);
  console.log();

  return response;
}

/**
 * Main entry point - Run all examples.
 */
async function main() {
  console.log("HacknPlan MCP with Tool Search Examples\n");
  console.log("Token Savings:");
  console.log("  Traditional: ~72K tokens (all 96 tools loaded)");
  console.log("  Tool Search: ~8.7K tokens (8 core tools + on-demand discovery)");
  console.log("  Reduction:   ~85%\n");

  try {
    // Example 1: Basic query (uses always-loaded tools)
    await exampleBasicQuery();

    // Example 2: Advanced search (triggers tool discovery)
    await exampleSearchForAdvancedTools();

    // Example 3: Attachments (deferred tools)
    await exampleAttachmentOperations();

    // Example 4: Batch operations (deferred tools)
    await exampleBatchOperations();

    console.log("✓ All examples completed successfully");

  } catch (error) {
    console.error("✗ Error:", error);
    if (error instanceof Error) {
      console.error(error.stack);
    }
  }
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

export {
  createMCPToolConfig,
  exampleBasicQuery,
  exampleSearchForAdvancedTools,
  exampleAttachmentOperations,
  exampleBatchOperations
};
