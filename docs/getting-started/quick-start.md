# Quick Start Guide

**[← Back to Index](../INDEX.md)** | **[← Configuration](configuration.md)**

---

Get up and running with HacknPlan MCP in 5 minutes.

## Prerequisites

- ✅ [Server installed](installation.md)
- ✅ [Configuration complete](configuration.md)
- ✅ API key set in environment

---

## Environment Setup

```bash
# Set your HacknPlan API key (required)
export HACKNPLAN_API_KEY="your-api-key-here"

# Optional: Set default project to avoid passing projectId in every call
export HACKNPLAN_DEFAULT_PROJECT="123456"

# Optional: Configure deletion cache size (default: 1000)
export HACKNPLAN_DELETION_CACHE_SIZE="1000"
```

**Windows (PowerShell):**
```powershell
$env:HACKNPLAN_API_KEY="your-api-key-here"
$env:HACKNPLAN_DEFAULT_PROJECT="123456"
```

---

## Your First API Calls

### 1. List All Projects

```javascript
const projects = await callTool('list_projects', {});

// Response:
{
  items: [
    { projectId: 123456, name: "My Game Project", ... },
    { projectId: 123457, name: "Prototype", ... }
  ],
  total: 2,
  offset: 0,
  limit: 50,
  hasMore: false
}
```

### 2. Get Work Items for a Sprint

```javascript
const workItems = await callTool('list_work_items', {
  projectId: 123456,
  boardId: 650299  // Optional: filter by sprint/board
});

// Response: Array of work items with details
```

### 3. Create a New Task

```javascript
const newTask = await callTool('create_work_items', {
  projectId: 123456,
  items: [{
    title: 'Implement user authentication',
    categoryId: 'programming',  // Supports name resolution!
    estimatedCost: 8,
    boardId: 650299,
    tagIds: ['backend', 'security']  // Tag names auto-resolved
  }]
});

// Response: { items: [...], created: 1, failed: 0 }
```

---

## Common Workflows

### Workflow 1: Start Working on a Task

```javascript
// 1. Find your tasks
const myTasks = await callTool('get_my_current_tasks', {
  projectId: 123456
});

// 2. Start a task (auto-starts time tracking)
await callTool('start_task', {
  workItemId: 12345,
  comment: "Starting backend implementation"
});

// 3. Work on the task...

// 4. Complete the task (auto-logs elapsed time)
await callTool('complete_task', {
  workItemId: 12345,
  comment: "Authentication flow complete, tests passing"
});
```

**Time tracking is automatic!** See [Automatic Time Tracking Guide](../features/time-tracking.md).

### Workflow 2: Batch Create Subtasks

```javascript
// Create multiple related tasks at once
await callTool('create_work_items', {
  projectId: 123456,
  items: [
    {
      title: 'Design authentication schema',
      categoryId: 'design',
      estimatedCost: 3,
      boardId: 650299
    },
    {
      title: 'Implement login endpoint',
      categoryId: 'programming',
      estimatedCost: 5,
      boardId: 650299
    },
    {
      title: 'Write authentication tests',
      categoryId: 'programming',
      estimatedCost: 4,
      boardId: 650299
    }
  ]
});
```

See [Array-Based API Guide](../features/array-api.md) for batch operations.

### Workflow 3: Search and Filter Tasks

```javascript
// Find all high-priority backend tasks
const urgentTasks = await callTool('search_work_items', {
  projectId: 123456,
  importanceLevels: ['urgent', 'high'],  // Name resolution
  tags: ['backend'],
  isCompleted: false
});
```

---

## Name Resolution Magic

The MCP supports **string names** instead of numeric IDs for:

### Categories
```javascript
categoryId: 'programming'  // Instead of categoryId: 1
// Supported: 'programming', 'design', 'writing', 'ideas', 'bug'
```

### Importance Levels
```javascript
importanceLevelId: 'high'  // Instead of importanceLevelId: 2
// Supported: 'urgent', 'high', 'normal', 'low'
```

### Tags
```javascript
tagIds: ['backend', 'security', 'urgent']  // Instead of [1, 5, 8]
// Auto-creates tags if they don't exist (when updating work items)
```

---

## Error Handling

### Invalid Project ID

```javascript
// ❌ Wrong project ID
await callTool('list_work_items', { projectId: 99999 });

// ✅ Server response includes helpful suggestions:
{
  error: "Project not found: 99999",
  availableProjects: [
    { projectId: 123456, name: "My Game Project" },
    { projectId: 123457, name: "Prototype" }
  ],
  suggestion: "Use one of these project IDs or set HACKNPLAN_DEFAULT_PROJECT"
}
```

### Missing Required Fields

```javascript
// ❌ Missing required fields
await callTool('create_work_items', {
  items: [{ title: 'New task' }]  // Missing categoryId
});

// ✅ Validation error with details:
{
  error: "Validation failed for item 0: categoryId is required"
}
```

---

## Next Steps

### Core Features
- **[Work Items Guide](../core-api/work-items.md)** - Complete CRUD operations
- **[Project Management](../core-api/projects.md)** - Managing projects and configuration
- **[Boards & Sprints](../core-api/boards.md)** - Sprint planning and management

### Advanced Features
- **[Automatic Time Tracking](../features/time-tracking.md)** - Zero-effort time logging
- **[Deletion Safety](../features/deletion-safety.md)** - Recovery and confirmation system
- **[Slim Mode](../features/slim-mode.md)** - Optimize context usage (71% reduction)
- **[Batch Operations](../advanced/batch-operations.md)** - Efficient multi-item updates

### Reference
- **[Common Patterns](../reference/common-patterns.md)** - Recipes for common tasks
- **[Error Handling](../reference/error-handling.md)** - Dealing with errors
- **[Best Practices](../reference/best-practices.md)** - Tips and recommendations

---

**See Also:**
- [Full API Reference](../core-api/) - All available tools
- [Usage Examples](../reference/common-patterns.md) - Real-world examples
- [Troubleshooting](../reference/error-handling.md) - Common issues and solutions
