#!/usr/bin/env python3
"""
HacknPlan MCP with Tool Search - Python Example

Demonstrates using the HacknPlan MCP server with Claude API tool search feature.
This reduces initial context consumption from ~72K tokens to ~8.7K tokens.

Requirements:
    pip install anthropic

Environment:
    ANTHROPIC_API_KEY=your_anthropic_key
    HACKNPLAN_API_KEY=your_hacknplan_key
    HACKNPLAN_DEFAULT_PROJECT=123  # Optional
"""

import os
import anthropic
from typing import List, Dict, Any

# Configuration
HACKNPLAN_MCP_PATH = "C:/path/to/hnp-mcp/dist/index.js"  # Update to your path
DEFAULT_PROJECT_ID = os.getenv("HACKNPLAN_DEFAULT_PROJECT", "123")

# Tool loading strategy: Keep only frequently used tools immediately available
ALWAYS_LOADED_TOOLS = [
    # Core work item operations (most common)
    "list_work_items_slim",
    "get_work_item",
    "create_work_item",
    "update_work_item",
    "get_my_current_tasks",

    # Essential project/board navigation
    "list_projects_slim",
    "list_boards_slim",
    "get_project",
]


def create_mcp_tool_config() -> List[Dict[str, Any]]:
    """
    Create tool configuration with tool search enabled.

    Uses regex-based tool search with deferred loading for 88/96 tools.
    Only 8 core tools are loaded immediately, saving ~85% of initial tokens.
    """
    return [
        # Enable regex-based tool search
        {
            "type": "tool_search_tool_regex_20251119",
            "name": "tool_search_tool_regex"
        },
        # Configure HacknPlan MCP toolset with deferred loading
        {
            "type": "mcp_toolset",
            "mcp_server_name": "hacknplan",
            "default_config": {
                "defer_loading": True  # Defer all tools by default
            },
            "configs": {
                # Override: Keep frequently used tools immediately available
                tool_name: {"defer_loading": False}
                for tool_name in ALWAYS_LOADED_TOOLS
            }
        }
    ]


def create_client_with_mcp() -> anthropic.Anthropic:
    """Create Anthropic client with MCP server configuration."""
    return anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))


def example_basic_query():
    """
    Example 1: Basic query using always-loaded tools.

    This will use list_work_items_slim or get_my_current_tasks without tool search.
    """
    client = create_client_with_mcp()

    response = client.beta.messages.create(
        model="claude-sonnet-4-5-20250929",
        betas=["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
        max_tokens=2048,
        mcp_servers=[
            {
                "type": "stdio",
                "name": "hacknplan",
                "command": "node",
                "args": [HACKNPLAN_MCP_PATH],
                "env": {
                    "HACKNPLAN_API_KEY": os.getenv("HACKNPLAN_API_KEY"),
                    "HACKNPLAN_DEFAULT_PROJECT": DEFAULT_PROJECT_ID
                }
            }
        ],
        tools=create_mcp_tool_config(),
        messages=[
            {
                "role": "user",
                "content": "Show me all my current tasks"
            }
        ]
    )

    print("=== Example 1: Basic Query ===")
    print(f"Response: {response.content}")
    print(f"Token usage: {response.usage}")
    print()

    return response


def example_search_for_advanced_tools():
    """
    Example 2: Query requiring tool search.

    Claude will search for and discover deferred tools like:
    - search_work_items (advanced filtering)
    - get_blockers (dependency analysis)
    - batch_create_work_items (bulk operations)
    """
    client = create_client_with_mcp()

    response = client.beta.messages.create(
        model="claude-sonnet-4-5-20250929",
        betas=["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
        max_tokens=2048,
        mcp_servers=[
            {
                "type": "stdio",
                "name": "hacknplan",
                "command": "node",
                "args": [HACKNPLAN_MCP_PATH],
                "env": {
                    "HACKNPLAN_API_KEY": os.getenv("HACKNPLAN_API_KEY"),
                    "HACKNPLAN_DEFAULT_PROJECT": DEFAULT_PROJECT_ID
                }
            }
        ],
        tools=create_mcp_tool_config(),
        messages=[
            {
                "role": "user",
                "content": "Find all high-priority bugs that are blocking other tasks"
            }
        ]
    )

    print("=== Example 2: Tool Search for Advanced Query ===")
    print(f"Response: {response.content}")

    # Check if tool search was used
    for block in response.content:
        if block.type == "server_tool_use" and block.name == "tool_search_tool_regex":
            print(f"✓ Tool search used with query: {block.input['query']}")
        elif block.type == "tool_search_tool_result":
            discovered = [ref.tool_name for ref in block.content.tool_references]
            print(f"✓ Discovered tools: {discovered}")

    print(f"Token usage: {response.usage}")
    print()

    return response


def example_attachment_operations():
    """
    Example 3: Attachment operations (deferred tools).

    Claude will search for attachment-related tools:
    - upload_attachment
    - list_attachments
    - download_attachment
    """
    client = create_client_with_mcp()

    response = client.beta.messages.create(
        model="claude-sonnet-4-5-20250929",
        betas=["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
        max_tokens=2048,
        mcp_servers=[
            {
                "type": "stdio",
                "name": "hacknplan",
                "command": "node",
                "args": [HACKNPLAN_MCP_PATH],
                "env": {
                    "HACKNPLAN_API_KEY": os.getenv("HACKNPLAN_API_KEY"),
                    "HACKNPLAN_DEFAULT_PROJECT": DEFAULT_PROJECT_ID
                }
            }
        ],
        tools=create_mcp_tool_config(),
        messages=[
            {
                "role": "user",
                "content": "List all attachments for work item 456"
            }
        ]
    )

    print("=== Example 3: Attachment Operations (Deferred) ===")
    print(f"Response: {response.content}")
    print(f"Token usage: {response.usage}")
    print()

    return response


def example_batch_operations():
    """
    Example 4: Batch operations (deferred tools).

    Claude will search for batch operation tools:
    - batch_create_work_items
    - batch_update_work_items
    - batch_delete_work_items
    """
    client = create_client_with_mcp()

    response = client.beta.messages.create(
        model="claude-sonnet-4-5-20250929",
        betas=["advanced-tool-use-2025-11-20", "mcp-client-2025-11-20"],
        max_tokens=2048,
        mcp_servers=[
            {
                "type": "stdio",
                "name": "hacknplan",
                "command": "node",
                "args": [HACKNPLAN_MCP_PATH],
                "env": {
                    "HACKNPLAN_API_KEY": os.getenv("HACKNPLAN_API_KEY"),
                    "HACKNPLAN_DEFAULT_PROJECT": DEFAULT_PROJECT_ID
                }
            }
        ],
        tools=create_mcp_tool_config(),
        messages=[
            {
                "role": "user",
                "content": "Create 5 tasks for the new feature: UI design, backend API, database schema, tests, documentation"
            }
        ]
    )

    print("=== Example 4: Batch Operations (Deferred) ===")
    print(f"Response: {response.content}")
    print(f"Token usage: {response.usage}")
    print()

    return response


def main():
    """Run all examples."""
    print("HacknPlan MCP with Tool Search Examples\n")
    print("Token Savings:")
    print("  Traditional: ~72K tokens (all 96 tools loaded)")
    print("  Tool Search: ~8.7K tokens (8 core tools + on-demand discovery)")
    print("  Reduction:   ~85%\n")

    try:
        # Example 1: Basic query (uses always-loaded tools)
        example_basic_query()

        # Example 2: Advanced search (triggers tool discovery)
        example_search_for_advanced_tools()

        # Example 3: Attachments (deferred tools)
        example_attachment_operations()

        # Example 4: Batch operations (deferred tools)
        example_batch_operations()

        print("✓ All examples completed successfully")

    except Exception as e:
        print(f"✗ Error: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    main()
