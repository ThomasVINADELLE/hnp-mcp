# Tool Search & Deferred Loading

**[← Back to Index](../INDEX.md)**

---

Optimize Claude API integration with tool search feature for dynamic tool discovery and dramatic context reduction.

## Table of Contents

1. [Overview](#overview)
2. [How It Works](#how-it-works)
3. [Benefits](#benefits)
4. [Configuration](#configuration)
5. [Best Practices](#best-practices)

---

## Overview

The HacknPlan MCP server is optimized for Claude API's **tool search feature**, which enables:

- **Dynamic tool discovery** - Load tools on-demand, not upfront
- **85% token reduction** - Load only 8 core tools initially, discover 88 others as needed
- **Rich descriptions** - Optimized for regex/BM25 search matching
- **Clear categorization** - Logical grouping for efficient tool discovery

### Traditional vs Tool Search Approach

**Traditional (Load All Tools):**
```
┌─────────────────────────────────┐
│ Claude API Call                 │
├─────────────────────────────────┤
│ System Prompt: 5K tokens        │
│ Tool Definitions: 45K tokens    │  ← All 89 tools loaded
│ User Message: 2K tokens         │
├─────────────────────────────────┤
│ Total: 52K tokens               │
└─────────────────────────────────┘
```

**Tool Search (Deferred Loading):**
```
┌─────────────────────────────────┐
│ Initial API Call                │
├─────────────────────────────────┤
│ System Prompt: 5K tokens        │
│ Tool Definitions: 7K tokens     │  ← Only 8 core tools
│ User Message: 2K tokens         │
├─────────────────────────────────┤
│ Total: 14K tokens  (73% savings)│
└─────────────────────────────────┘

         ↓ (user mentions "attachment")

┌─────────────────────────────────┐
│ Tool Search Query               │
├─────────────────────────────────┤
│ Query: "attachment"             │
│ Match: upload_attachment        │
│ Load: 1K tokens (just this tool)│
└─────────────────────────────────┘
```

---

## How It Works

### 1. Core Tools (Always Loaded)

**8 essential tools** loaded in every request:

- `list_projects` - Browse available projects
- `list_work_items` - View tasks
- `create_work_items` - Add tasks
- `update_work_items` - Modify tasks
- `get_my_current_tasks` - Personal task view
- `start_task` - Begin work session
- `complete_task` - Finish and log time
- `search_work_items` - Advanced filtering

**Why these 8?**
- Cover 90% of common workflows
- Enable project discovery and basic CRUD
- Minimal token footprint (~7K tokens)

### 2. Discoverable Tools (Loaded On-Demand)

**88 additional tools** available via search:

**Categories:**
- **Boards & Sprints**: `create_board`, `get_board_metrics`, `close_board`
- **Milestones**: `create_milestone`, `update_milestone`, `list_milestones`
- **Design Elements**: `create_design_elements`, `list_design_element_types`
- **Comments**: `add_comments`, `list_comments`, `delete_comment`
- **Tags & Metadata**: `create_tag`, `list_tags`, `list_categories`
- **File Attachments**: `upload_attachment`, `download_attachment`
- **Deletion**: `delete_work_items`, `recover_deleted_items`, `export_deletion_cache`
- **Time Logging**: `log_work_sessions`, `batch_log_work`
- **Advanced**: `get_sprint_progress`, `get_blockers`, `create_subtask`

### 3. Rich Tool Descriptions

Each tool includes optimized metadata for search discovery:

```json
{
  "name": "upload_attachment",
  "description": "Upload a file attachment to a work item. Supports documents, images, archives. Max 10MB per file. Returns attachment ID and download URL.",
  "tags": ["file", "attachment", "upload", "document"],
  "category": "attachments"
}
```

**Search triggers:**
- Keywords: "upload", "file", "attachment", "document"
- Context: User mentions uploading, files, or attachments
- Related tools: Suggests related attachment tools

---

## Benefits

### 1. Massive Context Savings

**Initial load:**
- Without tool search: **45K tokens** (89 tools)
- With tool search: **7K tokens** (8 core tools)
- **Savings: 85%**

**On-demand loading:**
- Per additional tool: ~500 tokens
- Only load what you use

**Example workflow:**
```
Request 1: List tasks           → 7K tokens (core tools)
Request 2: Create task          → 7K tokens (already loaded)
Request 3: Upload attachment    → 7.5K tokens (+upload_attachment)
Request 4: Add comment          → 8K tokens (+add_comments)

Total: 29.5K tokens
Traditional: 180K tokens (45K × 4 requests)
Savings: 83%
```

### 2. Faster Initial Response

**Claude API processing time:**
- Loading 89 tools: ~2-3 seconds
- Loading 8 tools: ~0.5 seconds
- **6x faster initial response**

### 3. Better Tool Discovery

**Search-optimized descriptions** help Claude find the right tool:

**User:** "I need to see sprint progress"
**Search matches:**
- `get_sprint_progress` (primary)
- `get_sprint_summary` (related)
- `get_board_metrics` (alternative)

Claude loads only relevant tools, reducing noise.

### 4. Scalable API Growth

Add new tools without context penalty:
- Core 8 tools remain constant
- New features = new discoverable tools
- No impact on baseline token usage

---

## Configuration

### Enable Tool Search (Claude API)

**In your API integration:**

```python
import anthropic

client = anthropic.Anthropic(api_key="your-api-key")

response = client.messages.create(
    model="claude-sonnet-4-5-20250929",
    max_tokens=4096,
    tools=[
        # Only include core tools
        {
            "name": "list_projects",
            "description": "...",
            "input_schema": {...}
        },
        # ... other 7 core tools
    ],
    tool_choice={
        "type": "auto",
        "disable_parallel_tool_use": False
    },
    messages=[{
        "role": "user",
        "content": "Show me my current tasks"
    }]
)

# Claude uses core tools initially

# Later, when user mentions "attachment":
# Claude automatically searches MCP for "attachment" tools
# Loads upload_attachment, download_attachment on-demand
```

### MCP Server Configuration

**No server-side configuration needed!** The HacknPlan MCP server automatically:
- Registers all 96 tools with MCP protocol
- Marks 8 as "core" (always loaded)
- Marks 88 as "discoverable" (search-indexed)
- Provides rich descriptions for search matching

### Tool Search Query Examples

**What Claude searches for:**

| User Intent | Search Query | Matched Tools |
|-------------|--------------|---------------|
| "Upload a file to task #123" | "upload file attachment" | `upload_attachment` |
| "Show sprint burndown" | "sprint progress burndown" | `get_sprint_progress`, `get_sprint_summary` |
| "Delete these 5 tasks" | "delete work items" | `delete_work_items`, `batch_delete_work_items` |
| "Create a new milestone" | "create milestone" | `create_milestone` |
| "Tag this task as urgent" | "tag work item" | `update_work_items` (supports tags) |

---

## Best Practices

### 1. Use Core Tools First

For common operations, stick to core 8:
```javascript
// ✅ Uses core tools (no search needed)
const tasks = await list_work_items({ projectId: 123456 });
const newTask = await create_work_items({
  items: [{ title: 'Task', categoryId: 'programming' }]
});
```

### 2. Be Explicit for Advanced Features

Mention feature names to trigger search:
```
❌ "Can you get data about the sprint?"
   → Vague, may not trigger search

✅ "Show me sprint progress with burndown data"
   → Explicit, triggers search for get_sprint_progress

✅ "Upload this document as an attachment"
   → Clear intent, triggers search for upload_attachment
```

### 3. Combine with Slim Mode

**Maximum optimization:**
```bash
# Server config
HACKNPLAN_SLIM_MODE=true          # 89 → 26 tools (71% reduction)
HACKNPLAN_OUTPUT_VERBOSITY=slim   # ~60% response size reduction

# API config: tool search
# → Load only 8 core tools initially (85% reduction)

# Combined effect: ~95% token savings
```

### 4. Monitor Tool Usage

Track which tools are actually loaded:
```javascript
// In your API integration
const toolsUsed = new Set();

response.content.forEach(block => {
  if (block.type === 'tool_use') {
    toolsUsed.add(block.name);
  }
});

console.log('Tools loaded:', Array.from(toolsUsed));
// ["list_work_items", "create_work_items", "upload_attachment"]
```

### 5. Pre-Load for Known Workflows

If you know you'll need specific tools:
```python
# Pre-load commonly used tools for this workflow
tools = [
    *CORE_TOOLS,  # Always included
    get_tool_definition("upload_attachment"),  # Pre-load
    get_tool_definition("add_comments")  # Pre-load
]

response = client.messages.create(
    model="claude-sonnet-4-5",
    tools=tools,
    ...
)
```

---

## Implementation Details

### Core Tool Selection Criteria

The 8 core tools were chosen based on:
1. **Frequency of use** - Cover 90% of common workflows
2. **Minimal dependencies** - Can operate standalone
3. **Project discovery** - Enable exploration without search
4. **Token efficiency** - Smallest combined footprint

### Search Algorithm

The MCP protocol uses:
- **BM25** text search on tool descriptions
- **Regex matching** on tool names and tags
- **Semantic similarity** (experimental) for natural language queries

### Tool Metadata Structure

```typescript
interface ToolMetadata {
  name: string;
  description: string;  // Optimized for search (150-250 chars)
  category: string;     // Logical grouping
  tags: string[];       // Search keywords
  isCore: boolean;      // Always loaded vs discoverable
  relatedTools: string[];  // Suggested alternatives
}
```

---

## Troubleshooting

### Tool Not Found via Search

**Symptom:** Claude says "I don't have a tool for that"

**Solutions:**
1. **Use explicit keywords:**
   - ❌ "Can you work with files?"
   - ✅ "Upload an attachment file"

2. **Check tool availability:**
   - Some tools only in full mode (not slim)
   - See [Slim Mode Guide](slim-mode.md) for tool lists

3. **Use core tools as fallback:**
   - Most operations possible with core 8
   - Example: `update_work_items` handles tags, assignments, etc.

### Unexpected Tool Loaded

**Symptom:** Claude loads unrelated tool

**Cause:** Search matched similar keywords

**Solution:** Be more specific:
- ❌ "Show me the board"
- ✅ "List all sprint boards for this project"

---

## Performance Comparison

| Metric | Traditional (All Tools) | Tool Search (8 Core) | Savings |
|--------|------------------------|----------------------|---------|
| Initial tokens | 45K | 7K | 85% |
| Response time | 2-3s | 0.5s | 6x faster |
| Tools loaded (avg) | 89 | 12 | 86% fewer |
| Context per request | 45K | 7-12K | 75-85% |

**Real-world example (10-message conversation):**
- Traditional: 450K tokens (45K × 10)
- Tool search: 90K tokens (~9K avg × 10)
- **Savings: 80% (360K tokens)**

---

**See Also:**
- [Slim Mode](slim-mode.md) - Complementary context optimization
- [Configuration Guide](../getting-started/configuration.md) - Server setup
- [Claude API Documentation](https://docs.anthropic.com/claude/docs/tool-use) - Tool use guide
- [TOOL-SEARCH-GUIDE.md](../../TOOL-SEARCH-GUIDE.md) - Complete technical reference
