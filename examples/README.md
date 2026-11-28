# HacknPlan MCP Examples

This directory contains example scripts demonstrating advanced features of the HacknPlan MCP server.

## Tool Search Examples

These examples show how to use Claude API's tool search feature with the HacknPlan MCP server to achieve 85% token reduction.

### Python Example: [tool-search-example.py](tool-search-example.py)

**Requirements**:
```bash
pip install anthropic
```

**Environment Variables**:
```bash
export ANTHROPIC_API_KEY=your_anthropic_key
export HACKNPLAN_API_KEY=your_hacknplan_key
export HACKNPLAN_DEFAULT_PROJECT=123  # Optional
```

**Usage**:
```bash
# Update HACKNPLAN_MCP_PATH in the script first
python tool-search-example.py
```

**What It Demonstrates**:
1. Basic queries using always-loaded tools (no search needed)
2. Advanced queries triggering tool discovery (search + dynamic loading)
3. Attachment operations (deferred tools)
4. Batch operations (deferred tools)

### TypeScript Example: [tool-search-example.ts](tool-search-example.ts)

**Requirements**:
```bash
npm install @anthropic-ai/sdk
```

**Environment Variables**:
```bash
export ANTHROPIC_API_KEY=your_anthropic_key
export HACKNPLAN_API_KEY=your_hacknplan_key
export HACKNPLAN_DEFAULT_PROJECT=123  # Optional
```

**Usage**:
```bash
# Update HACKNPLAN_MCP_PATH in the script first
npx tsx tool-search-example.ts
```

**What It Demonstrates**:
Same as Python example, with TypeScript-native implementation.

## Key Concepts

### Always-Loaded Tools (8 core tools)

These tools are loaded immediately to handle 80%+ of common operations:

| Tool | Purpose |
|------|---------|
| `list_work_items_slim` | Fast task listing |
| `get_work_item` | Get task details |
| `create_work_item` | Create new tasks |
| `update_work_item` | Update tasks |
| `get_my_current_tasks` | View assigned tasks |
| `list_projects_slim` | Project navigation |
| `list_boards_slim` | Sprint/board listing |
| `get_project` | Project details |

### Deferred Tools (88 specialized tools)

These tools are discovered on-demand when needed:

**Categories**:
- **Advanced Queries**: `search_work_items`, `get_blockers`, `get_dependency_tree`
- **Batch Operations**: `batch_create_work_items`, `batch_update_work_items`, `batch_delete_work_items`
- **Attachments**: `upload_attachment`, `download_attachment`, `list_attachments`
- **Comments**: `add_comment`, `update_comment`, `delete_comment`, `list_comments`
- **Design Elements**: All design element CRUD operations
- **Deletion Management**: Confirmation and recovery tools
- **Milestones**: Milestone CRUD operations
- **Time Tracking**: `log_work_session`, `batch_log_work`
- **Dependencies**: `add_work_item_dependency`, `remove_work_item_dependency`
- **Metadata**: Categories, stages, tags, importance levels

### Tool Discovery Patterns

Claude uses regex patterns to find deferred tools:

```python
# Example search patterns Claude might use:
"attachment.*"           # Discovers: upload_attachment, list_attachments, etc.
"batch.*create"          # Discovers: batch_create_work_items
"delete.*work.*item"     # Discovers: delete_work_item, batch_delete_work_items
"comment.*"              # Discovers: add_comment, update_comment, etc.
"design.*element"        # Discovers: all design element tools
"blocker.*|blocking"     # Discovers: get_blockers, get_blocking_items
```

## Token Savings Breakdown

### Traditional Loading (96 tools)
```
Projects (9 tools)     : ~6,750 tokens
Boards (9 tools)       : ~6,750 tokens
Work Items (18 tools)  : ~13,500 tokens
Comments (4 tools)     : ~3,000 tokens
Design Elements (7)    : ~5,250 tokens
Advanced (16 tools)    : ~12,000 tokens
Utilities (6 tools)    : ~4,500 tokens
Workflow (2 tools)     : ~1,500 tokens
Queries (2 tools)      : ~1,500 tokens
Attachments (6 tools)  : ~4,500 tokens
Deletion (3 tools)     : ~2,250 tokens
Milestones (7 tools)   : ~5,250 tokens
Configuration (7)      : ~5,250 tokens
--------------------------------------
TOTAL                  : ~72,000 tokens
```

### Tool Search (8 always-loaded + search tool)
```
Search Tool (1)        : ~500 tokens
Always-Loaded (8)      : ~6,000 tokens
Deferred (88)          : ~2,200 tokens (metadata only)
--------------------------------------
TOTAL                  : ~8,700 tokens
SAVINGS                : ~63,300 tokens (85%)
```

**Deferred tools load dynamically** when Claude searches for them, adding ~750 tokens per discovered tool to the context.

## Response Analysis

### Example 1: Basic Query (No Search)
```
User: "Show my current tasks"

Tools Used: get_my_current_tasks (always loaded)
Token Usage:
  - Input: ~8,700 (initial context)
  - Output: ~500 (response)
Search: No tool search needed ✓
```

### Example 2: Advanced Query (With Search)
```
User: "Find all high-priority bugs blocking other tasks"

Step 1: Tool Search
  - Query: "search.*work.*items|priority"
  - Discovered: search_work_items

Step 2: Dependency Search
  - Query: "block.*|depend.*"
  - Discovered: get_blockers

Token Usage:
  - Input: ~8,700 (initial) + ~1,500 (2 discovered tools)
  - Output: ~800 (response)
Search: 2 searches performed ✓
```

### Example 3: Batch Operations (With Search)
```
User: "Create 5 tasks for the new feature"

Step 1: Tool Search
  - Query: "batch.*create"
  - Discovered: batch_create_work_items

Token Usage:
  - Input: ~8,700 (initial) + ~750 (1 discovered tool)
  - Output: ~600 (response)
Search: 1 search performed ✓
```

## Best Practices

1. **Always-Load Frequently Used Tools**: Keep tools you use 80%+ of the time immediately available
2. **Defer Specialized Tools**: Rare operations (attachments, batch, deletion) should be deferred
3. **Clear Tool Descriptions**: Ensure tool descriptions contain searchable keywords
4. **Monitor Token Usage**: Use `response.usage` to track savings
5. **Test Search Patterns**: Verify Claude can discover your tools with natural queries

## Troubleshooting

**Tool Not Discovered?**
- Check tool description contains relevant keywords
- Use more specific search-friendly terms in descriptions
- Consider adding tool to always-loaded set if used frequently

**Token Usage Higher Than Expected?**
- Claude may be discovering too many tools
- Refine tool categorization to reduce false positives
- Consider using BM25 search instead of regex for better semantic matching

## References

- [Tool Search Documentation](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool)
- [Advanced Tool Use Blog](https://www.anthropic.com/engineering/advanced-tool-use)
- [HacknPlan MCP Tool Search Guide](../TOOL-SEARCH-GUIDE.md)
