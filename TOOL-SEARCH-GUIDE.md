# HacknPlan MCP Tool Search Configuration Guide

## Overview

Tool search and deferred loading is a **client-side feature** implemented in the Claude API, not in the MCP server itself. This guide shows how to configure Claude Code to use tool search with the HacknPlan MCP server.

## How Tool Search Works

1. **Server Side (MCP)**: Returns all tool definitions with rich descriptions
2. **Client Side (Claude API)**: Adds `defer_loading: true` to tools when forwarding to Claude
3. **Claude**: Uses regex/BM25 search to discover tools on-demand

## Configuration for Claude Code User Scope

### Option 1: Manual MCP Configuration

Edit your Claude Code MCP configuration to add tool search parameters:

```bash
# View current configuration
claude mcp list

# Configuration is typically in:
# Windows: %APPDATA%\.claude\mcp_config.json
# Linux/Mac: ~/.claude/mcp_config.json
```

**Note**: As of December 2025, Claude Code CLI does not yet expose configuration options for tool search. This feature is API-level and requires direct API usage.

### Option 2: API-Level Configuration (Python SDK)

```python
import anthropic

client = anthropic.Anthropic()

response = client.beta.messages.create(
    model="claude-sonnet-4-5-20250929",
    betas=["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
    max_tokens=2048,
    mcp_servers=[
        {
            "type": "stdio",
            "name": "hacknplan",
            "command": "node",
            "args": ["C:/path/to/hnp-mcp/dist/index.js"],
            "env": {
                "HACKNPLAN_API_KEY": "your-key",
                "HACKNPLAN_DEFAULT_PROJECT": "123"
            }
        }
    ],
    tools=[
        {
            "type": "tool_search_tool_regex_20251119",
            "name": "tool_search_tool_regex"
        },
        {
            "type": "mcp_toolset",
            "mcp_server_name": "hacknplan",
            "default_config": {
                "defer_loading": True  # Defer all tools by default
            },
            "configs": {
                # Keep frequently used tools immediately available
                "list_work_items": {"defer_loading": False},
                "get_work_item": {"defer_loading": False},
                "create_work_item": {"defer_loading": False},
                "update_work_item": {"defer_loading": False},
                "get_my_current_tasks": {"defer_loading": False}
            }
        }
    ],
    messages=[{"role": "user", "content": "Show my current tasks"}]
)
```

### Option 3: API-Level Configuration (TypeScript SDK)

```typescript
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const response = await client.beta.messages.create({
  model: "claude-sonnet-4-5-20250929",
  betas: ["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
  max_tokens: 2048,
  mcp_servers: [
    {
      type: "stdio",
      name: "hacknplan",
      command: "node",
      args: ["C:/path/to/hnp-mcp/dist/index.js"],
      env: {
        HACKNPLAN_API_KEY: process.env.HACKNPLAN_API_KEY,
        HACKNPLAN_DEFAULT_PROJECT: "123"
      }
    }
  ],
  tools: [
    {
      type: "tool_search_tool_regex_20251119",
      name: "tool_search_tool_regex"
    },
    {
      type: "mcp_toolset",
      mcp_server_name: "hacknplan",
      default_config: {
        defer_loading: true  // Defer all tools
      },
      configs: {
        // Keep frequently used tools immediately loaded
        list_work_items: { defer_loading: false },
        get_work_item: { defer_loading: false },
        create_work_item: { defer_loading: false },
        update_work_item: { defer_loading: false },
        get_my_current_tasks: { defer_loading: false }
      }
    }
  ],
  messages: [{ role: "user", content: "Show my current tasks" }]
});
```

## Recommended Tool Loading Strategy

Based on the 96 tools in HacknPlan MCP:

### Always Loaded (defer_loading: false)
**Work Items (Core 5)**:
- `list_work_items` / `list_work_items_slim`
- `get_work_item`
- `create_work_item`
- `update_work_item`
- `get_my_current_tasks`

**Projects & Boards (3)**:
- `list_projects_slim`
- `list_boards_slim`
- `get_project`

### Deferred (defer_loading: true)
All remaining 88 tools including:
- Advanced queries (`search_work_items`, `get_blockers`, etc.)
- Deletion management (confirmation, recovery)
- Attachments
- Comments
- Design elements
- Milestones
- Batch operations
- Time tracking
- Metadata management

## Token Savings Estimate

- **Traditional loading**: ~72K tokens (96 tools × ~750 tokens avg)
- **With tool search**: ~8.7K tokens (8 always-loaded tools)
- **Savings**: ~85% reduction in initial context

## Tool Search Patterns

Claude will use regex patterns to discover deferred tools:

### Example Patterns
```
"delete.*work.*item"     → Discovers deletion tools
"attachment.*"           → Discovers attachment tools
"batch.*create"          → Discovers batch_create_work_items
"recovery.*"             → Discovers deletion recovery tools
"comment.*"              → Discovers comment tools
"design.*element"        → Discovers design element tools
"board.*sprint"          → Discovers board/sprint tools
```

## Current Limitations

1. **CLI Support**: Claude Code CLI (as of v0.x) doesn't expose tool search configuration
2. **API Only**: Must use Claude API directly with beta headers
3. **MCP SDK**: The @modelcontextprotocol/sdk doesn't implement defer_loading (it's API-level)

## Server-Side Optimizations

The HacknPlan MCP server is already optimized for tool search:
- ✅ Clear, descriptive tool names
- ✅ Detailed descriptions with keywords
- ✅ Logical categorization (projects, boards, work items, etc.)
- ✅ Rich parameter descriptions for regex matching

## Beta Header Requirements

```
anthropic-beta: advanced-tool-use-2025-11-20,mcp-client-2025-11-20
```

## References

- [Claude API Tool Search Documentation](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool)
- [Advanced Tool Use Engineering Blog](https://www.anthropic.com/engineering/advanced-tool-use)
- [@modelcontextprotocol/sdk on npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk)

## Version Requirements

- **Claude Models**: Sonnet 4.5+, Opus 4.5+
- **MCP SDK**: v1.24.3+ (current: v1.24.3 ✓)
- **API Version**: 2023-06-01 with beta headers

## Future Development

When Claude Code CLI adds tool search support, configuration will likely be:

```bash
# Hypothetical future syntax
claude mcp add hacknplan \
  --tool-search-mode regex \
  --defer-by-default \
  --always-load "list_work_items,get_work_item,create_work_item"
```
