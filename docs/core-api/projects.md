# Project Management

**[← Back to Index](../INDEX.md)** | **[Next: Boards & Sprints →](boards.md)**

---

Manage HacknPlan projects - create, configure, and track project-level metrics.

## Table of Contents

1. [list_projects](#list_projects)
2. [get_project](#get_project)
3. [create_project](#create_project)
4. [update_project](#update_project)
5. [delete_project](#delete_project)
6. [close_project / reopen_project](#close_project--reopen_project)
7. [get_project_metrics](#get_project_metrics)

---

## list_projects

List all projects accessible with your API key.

**Parameters:**
- `offset` (number, optional): Skip first N items (default: 0)
- `limit` (number, optional): Max items to return (default: 50, max: 200)
- `verbosity` (string, optional): Output level - `slim` or `full` (default: global setting)

**Returns:** `{ items, total, offset, limit, hasMore, index? }`

**Pagination Note:** Client-side pagination (API limitation). Full dataset fetched and sliced locally. Cache (5min TTL) mitigates performance impact for typical dataset sizes (<100 projects).

**Example:**
```javascript
const result = await callTool('list_projects', { limit: 10 });
console.log(`Found ${result.total} projects`);

// Slim mode includes index for quick lookups
if (result.index) {
  console.log('Available projects:', result.index);
  // [[123456, "My Game"], [123457, "Prototype"]]
}
```

---

## get_project

Get detailed information about a specific project.

**Parameters:**
- `projectId` (number, optional): Project ID (uses `HACKNPLAN_DEFAULT_PROJECT` if omitted)

**Returns:** Project object with full configuration

**Example:**
```javascript
const project = await callTool('get_project', { projectId: 123456 });
console.log(project.name, project.costMetric, project.hoursPerDay);
// Output: "My Game Project", "hours", 8
```

---

## create_project

Create a new project with default configuration.

**Parameters:**
- `name` (string, required): Project name
- `description` (string, optional): Project description

**Returns:** Created project object

**Example:**
```javascript
const project = await callTool('create_project', {
  name: 'My New Project',
  description: 'Development project for Q1 2025'
});
```

**Default Configuration:**
- **Cost metric:** hours
- **Hours per day:** 8
- **Modules enabled:** All (workItems, gameDesignModel, calendar, etc.)

**Post-Creation Setup:**
After creating a project, you may want to:
1. Create default boards (sprints)
2. Configure workflow stages
3. Set up categories and tags
4. Add team members

---

## update_project

Update project name or description.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, optional): New project name
- `description` (string, optional): New description

**Returns:** Updated project object

**Example:**
```javascript
await callTool('update_project', {
  projectId: 123456,
  name: 'My Game - v2.0',
  description: 'Updated scope for version 2'
});
```

---

## delete_project

**⚠️ DESTRUCTIVE:** Permanently delete a project.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** `{ success: boolean }`

**Warning:** This action:
- **Cannot be undone** - No recovery system for projects
- Deletes all work items, boards, design elements, and configuration
- Removes all user assignments and permissions
- Should be used with extreme caution

**Recommended Alternative:** Use `close_project` instead to archive without deletion.

---

## close_project / reopen_project

Close or reopen a project.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** `{ success: boolean }`

**Example:**
```javascript
// Archive completed project
await callTool('close_project', { projectId: 123456 });

// Reactivate for maintenance work
await callTool('reopen_project', { projectId: 123456 });
```

**Behavior:**
- **Closed projects:** Hidden from active project lists but data preserved
- **Reopen:** Full access restored immediately
- **Use case:** Archive completed projects without deletion

---

## get_project_metrics

Get project completion statistics and burndown data.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** Metrics object with completion data

**Response Fields:**
- `totalWorkItems`: Total number of work items
- `completedWorkItems`: Completed count
- `totalEstimate`: Sum of all estimates
- `completedEstimate`: Sum of completed estimates
- `completionPercentage`: Percentage complete by count
- `estimateCompletionPercentage`: Percentage complete by effort

**Example:**
```javascript
const metrics = await callTool('get_project_metrics', {
  projectId: 123456
});

console.log(`Project is ${metrics.completionPercentage}% complete`);
console.log(`Effort: ${metrics.completedEstimate}/${metrics.totalEstimate} hours`);
```

---

## Common Patterns

### Setting Default Project

Avoid passing `projectId` repeatedly:

```bash
# Environment variable
export HACKNPLAN_DEFAULT_PROJECT="123456"

# Or project-scoped .mcp.json
echo '{"HACKNPLAN_DEFAULT_PROJECT": 123456}' > .mcp.json
```

### Project Discovery

```javascript
// List all projects to find ID
const projects = await callTool('list_projects', { verbosity: 'slim' });

// Slim mode returns [id, name] index
projects.index.forEach(([id, name]) => {
  console.log(`${id}: ${name}`);
});
```

### Multi-Project Workflows

```javascript
// Compare metrics across projects
const projectIds = [123456, 123457, 230956];
const metrics = await Promise.all(
  projectIds.map(id => callTool('get_project_metrics', { projectId: id }))
);

// Find project with highest completion
const best = metrics.reduce((max, m) =>
  m.completionPercentage > max.completionPercentage ? m : max
);
```

---

**See Also:**
- [Boards & Sprints](boards.md) - Managing project iterations
- [Work Items](work-items.md) - Creating and tracking tasks
- [Configuration Guide](../getting-started/configuration.md) - Setting default project
