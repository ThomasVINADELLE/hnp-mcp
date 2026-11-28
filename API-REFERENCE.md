# HacknPlan MCP API Reference

**Version:** 7.2.0
**Last Updated:** December 18, 2025

Complete reference documentation for all HacknPlan Model Context Protocol (MCP) tools.

## Version History

- **v7.2.0** (2025-12-18) - Deletion recovery system, cache export/import, security hardening
- **v7.1.0** (2025-12-15) - Automatic time tracking, workflow shortcuts (start_task, complete_task)
- **v7.0.0** (2025-12-12) - Initial public release

## Table of Contents

1. [Quick Start](#quick-start)
2. [Project Management](#project-management)
3. [Board & Sprint Management](#board--sprint-management)
4. [Work Items](#work-items)
5. [Comments](#comments)
6. [Milestones](#milestones)
7. [Design Elements](#design-elements)
8. [Metadata & Configuration](#metadata--configuration)
9. [Utility Tools](#utility-tools)
10. [Workflow Shortcuts](#workflow-shortcuts)
11. [Automatic Time Tracking](#automatic-time-tracking)
12. [Advanced Features](#advanced-features)
13. [Deletion Recovery Tools](#deletion-recovery-tools)
14. [File Attachments](#file-attachments)
15. [Common Patterns](#common-patterns)
16. [Error Handling](#error-handling)

---

## Quick Start

### Environment Setup

```bash
# Set your HacknPlan API key (required)
export HACKNPLAN_API_KEY="your-api-key-here"

# Optional: Set default project to avoid passing projectId in every call
export HACKNPLAN_DEFAULT_PROJECT="123456"

# Optional: Configure deletion cache size (default: 1000)
# Used by deletion confirmation system to warn when deletions exceed capacity
export HACKNPLAN_DELETION_CACHE_SIZE="1000"
```

### Basic Usage

```javascript
// List all projects
const projects = await callTool('list_projects', {});

// Get work items for a project
const workItems = await callTool('list_work_items', {
  projectId: 123456,
  boardId: 650299  // Optional: filter by sprint/board
});

// Create a new work item
const newItem = await callTool('create_work_item', {
  projectId: 123456,
  title: 'Implement user authentication',
  categoryId: 'programming',  // Supports name resolution
  estimatedCost: 8,
  boardId: 650299
});
```

---

## Project Management

### list_projects

List all projects accessible with your API key.

**Parameters:**
- `offset` (number, optional): Skip first N items (default: 0)
- `limit` (number, optional): Max items to return (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

**Note**: Client-side pagination (API limitation). Full dataset fetched and sliced locally. Cache (5min TTL) mitigates performance impact for typical dataset sizes (<100 projects).

**Example:**
```javascript
const result = await callTool('list_projects', { limit: 10 });
console.log(`Found ${result.total} projects`);
```

### get_project

Get detailed information about a specific project.

**Parameters:**
- `projectId` (number, optional): Project ID (uses HACKNPLAN_DEFAULT_PROJECT if omitted)

**Returns:** Project object with full configuration

**Example:**
```javascript
const project = await callTool('get_project', { projectId: 123456 });
console.log(project.name, project.costMetric, project.hoursPerDay);
```

### create_project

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

**Note:** Creates project with sensible defaults:
- Cost metric: hours
- Hours per day: 8
- All modules enabled (workItems, gameDesignModel, calendar, etc.)

### update_project

Update project name or description.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, optional): New project name
- `description` (string, optional): New description

**Returns:** Updated project object

### delete_project

**⚠️ DESTRUCTIVE:** Permanently delete a project.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** `{ success: boolean }`

### close_project / reopen_project

Close or reopen a project.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** `{ success: boolean }`

### get_project_metrics

Get project completion statistics.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** Metrics object with completion data

---

## Board & Sprint Management

Boards represent sprints or iterations in HacknPlan.

### list_boards

List all boards/sprints for a project.

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Skip first N items
- `limit` (number, optional): Max items to return (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

**Note**: Client-side pagination (API limitation). Typical projects have <50 boards.

**Example:**
```javascript
const boards = await callTool('list_boards', {
  projectId: 123456,
  limit: 20
});

// Filter to active boards
const active = boards.items.filter(b => !b.closingDate);
```

### get_board

Get detailed information about a specific board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** Board object with dates, status, and configuration

### create_board

Create a new board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Board name
- `description` (string, optional): Board description
- `startDate` (string, optional): Start date (ISO format)
- `endDate` (string, optional): End date (ISO format)

**Returns:** Created board object

**Example:**
```javascript
const board = await callTool('create_board', {
  projectId: 123456,
  name: 'Sprint 3: Polish and Refinement',
  description: 'API improvements and testing',
  startDate: '2025-12-17T00:00:00',
  endDate: '2025-12-31T00:00:00'
});
```

### update_board

Update board name, description, or dates.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID
- `name` (string, optional): New name
- `description` (string, optional): New description
- `startDate` (string, optional): New start date
- `endDate` (string, optional): New end date

**Returns:** Updated board object

### delete_board

**⚠️ DESTRUCTIVE:** Delete a board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** `{ success: boolean }`

### close_board / reopen_board

Close or reopen a board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** `{ success: boolean }`

**Note:** Closed boards are filtered from `list_boards` by default. They appear in HacknPlan UI's "Closed" section.

### get_board_metrics

Get board/sprint burndown and progress metrics.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** Metrics object with burndown data

---

## Work Items

Work items are tasks, user stories, bugs, and other trackable units.

### list_work_items

List work items with optional filters.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, optional): Filter by board/sprint
- `stageId` (number, optional): Filter by workflow stage
- `assignedUserId` (number, optional): Filter by assigned user
- `categoryId` (number, optional): Filter by category
- `milestoneId` (number, optional): Filter by milestone
- `tagId` (number, optional): Filter by tag
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

**Note**: Client-side pagination. For server-side pagination with advanced filtering, use `search_work_items`.

**Example:**
```javascript
// Get all programming tasks in current sprint
const tasks = await callTool('list_work_items', {
  projectId: 123456,
  boardId: 650299,
  categoryId: 1  // Programming
});

// Get incomplete tasks assigned to me
const myTasks = await callTool('get_my_current_tasks', {
  projectId: 123456,
  includeCompleted: false
});
```

### get_work_item

Get detailed information about a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID

**Returns:** Work item object with full details

### create_work_item

Create a new work item with full metadata support and name resolution.

**Parameters:**
- `projectId` (number, optional): Project ID
- `title` (string, required): Work item title
- `description` (string, optional): Description/details
- `categoryId` (number|string, required): Category ID or name ('programming', 'design', 'writing', 'ideas', 'bug')
- `estimatedCost` (number, optional): Estimated hours/points
- `importanceLevelId` (number|string, optional): Priority ID or name ('urgent', 'high', 'normal', 'low')
- `boardId` (number, optional): Assign to board/sprint
- `stageId` (number, optional): Initial workflow stage
- `milestoneId` (number, optional): Assign to milestone
- `designElementId` (number, optional): Link to design element
- `parentStoryId` (number, optional): Parent user story ID
- `assignedUserIds` (number[], optional): User IDs to assign
- `tagIds` (number[]|string[], optional): Tag IDs or names

**Returns:** Created work item object

**Example with name resolution:**
```javascript
const workItem = await callTool('create_work_item', {
  projectId: 123456,
  title: 'Implement OAuth2 authentication',
  description: '## Requirements\n- Support GitHub and Google providers\n- JWT token handling',
  categoryId: 'programming',  // Name resolution!
  importanceLevelId: 'high',   // Name resolution!
  tagIds: ['backend', 'security'],  // Name resolution!
  estimatedCost: 12,
  boardId: 650299
});
```

### update_work_item

Update work item properties.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `title` (string, optional): New title
- `description` (string, optional): New description
- `estimatedCost` (number, optional): Update estimate
- `importanceLevelId` (number, optional): Change priority
- `boardId` (number, optional): Move to different board
- `stageId` (number, optional): Move to different stage
- `milestoneId` (number, optional): Assign/reassign milestone
- `isCompleted` (boolean, optional): Mark as completed
- `tagIds` (number[], optional): Replace tags

**Returns:** Updated work item object

### delete_work_item

Delete a work item with automatic recovery cache storage.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID

**Returns:** `{ success: boolean }`

**Recovery Behavior:**
- **Default mode (`HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=false`):** Item is stored in recovery cache before deletion. Can be recovered using `recover_deleted_items`.
- **Strict mode (`HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true`):** Single delete is disabled. Must use `batch_delete_work_items` + `confirm_deletion` 2-step flow instead.

**Example:**
```typescript
// Delete with recovery (default)
await delete_work_item({ projectId: 123456, workItemId: 123 });

// Later, if needed:
await recover_deleted_items({ projectId: 123456, workItemIds: [123] });
```

**Note:** Deleted items can be recovered for up to 30 days (cache TTL). After TTL expires or if cache is full (LRU eviction), recovery is not possible.

### assign_work_item / unassign_work_item

Assign or unassign users to/from a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `userIds` (number[], required): Array of user IDs

**Returns:** Updated work item object

### set_work_item_tags / add_work_item_tag / remove_work_item_tag

Manage work item tags.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `tagIds` (number[], required for set): Tag IDs (replaces all)
- `tagId` (number, required for add/remove): Single tag ID

**Returns:** Updated work item object

### set_work_item_parent

Link a work item as a subtask to a parent user story.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `parentStoryId` (number, required): Parent story ID (null to remove)

**Returns:** Updated work item object

### set_work_item_design_element

Link a work item to a design element (game design document).

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `designElementId` (number, required): Design element ID (null to remove)

**Returns:** Updated work item object

### Work Item Dependencies

Manage "blocks" relationships between work items.

#### add_work_item_dependency

Create a dependency: successor depends on predecessor.

**Parameters:**
- `projectId` (number, optional): Project ID
- `successorId` (number, required): Work item that depends on another
- `predecessorId` (number, required): Work item that must complete first

#### remove_work_item_dependency

Remove a dependency relationship.

**Parameters:** Same as `add_work_item_dependency`

#### list_work_item_dependencies

Get all dependencies for a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID

**Returns:** `{ predecessors: [], successors: [] }`

---

## Comments

### list_comments

List comments on a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### add_comment

Add a comment to a work item (supports markdown).

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `text` (string, required): Comment text

**Returns:** Created comment object

**Example:**
```javascript
await callTool('add_comment', {
  projectId: 123456,
  workItemId: 42,
  text: '## Update\n\nCompleted initial implementation. Ready for review.\n\n- [x] Core functionality\n- [x] Unit tests\n- [ ] Integration tests'
});
```

### update_comment

Update an existing comment.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `commentId` (number, required): Comment ID
- `text` (string, required): New comment text

**Returns:** Updated comment object

### delete_comment

Delete a comment.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `commentId` (number, required): Comment ID

**Returns:** `{ success: boolean }`

---

## Milestones

### list_milestones

List project milestones.

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### get_milestone

Get milestone details.

**Parameters:**
- `projectId` (number, optional): Project ID
- `milestoneId` (number, required): Milestone ID

**Returns:** Milestone object

### create_milestone

Create a new milestone.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Milestone name
- `description` (string, optional): Description
- `dueDate` (string, optional): Due date (ISO format)

**Returns:** Created milestone object

### update_milestone

Update milestone properties.

**Parameters:**
- `projectId` (number, optional): Project ID
- `milestoneId` (number, required): Milestone ID
- `name` (string, optional): New name
- `description` (string, optional): New description
- `dueDate` (string, optional): New due date

**Returns:** Updated milestone object

### delete_milestone

Delete a milestone.

**Parameters:**
- `projectId` (number, optional): Project ID
- `milestoneId` (number, required): Milestone ID

**Returns:** `{ success: boolean }`

### close_milestone / reopen_milestone

Close or reopen a milestone.

**Parameters:**
- `projectId` (number, optional): Project ID
- `milestoneId` (number, required): Milestone ID

**Returns:** `{ success: boolean }`

---

## Design Elements

Design elements represent game design documents (GDD) entries like characters, items, levels, etc.

### list_design_element_types

List available design element types (Character, Item, Level, etc.).

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### create_design_element_type

Create a new design element type.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Type name
- `color` (string, optional): Hex color code
- `icon` (string, optional): Icon name

**Returns:** Created type object

### list_design_elements

List design elements (GDD entries).

**Parameters:**
- `projectId` (number, optional): Project ID
- `typeId` (number, optional): Filter by element type
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### get_design_element

Get design element details.

**Parameters:**
- `projectId` (number, optional): Project ID
- `designElementId` (number, required): Design element ID

**Returns:** Design element object

### create_design_element

Create a new design element (GDD entry).

**Parameters:**
- `projectId` (number, optional): Project ID
- `typeId` (number, required): Design element type ID
- `name` (string, required): Element name
- `description` (string, optional): Description (supports markdown)

**Returns:** Created design element object

### update_design_element

Update design element properties.

**Parameters:**
- `projectId` (number, optional): Project ID
- `designElementId` (number, required): Design element ID
- `name` (string, optional): New name
- `description` (string, optional): New description

**Returns:** Updated design element object

### delete_design_element

Delete a design element.

**Parameters:**
- `projectId` (number, optional): Project ID
- `designElementId` (number, required): Design element ID

**Returns:** `{ success: boolean }`

---

## Metadata & Configuration

### list_stages

List workflow stages (Planned, In Progress, Testing, Completed, etc.).

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### create_stage / update_stage / delete_stage

Manage custom workflow stages.

### list_categories

List work item categories (Task, Bug, Feature, User Story, etc.).

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### create_category

Create a custom category.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Category name
- `color` (string, optional): Hex color code
- `icon` (string, optional): Icon name

**Returns:** Created category object

### list_tags

List project tags.

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### create_tag

Create a new tag.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Tag name
- `color` (string, optional): Hex color code

**Returns:** Created tag object

### list_importance_levels

List priority/importance levels (Urgent, High, Normal, Low).

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### list_users

List users in a project.

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

### get_current_user

Get current authenticated user information.

**Parameters:** None

**Returns:** User object

---

## Utility Tools

### get_my_tasks

Get work items assigned to the current user.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, optional): Filter by board/sprint

**Returns:** `{ items, total }`

### get_my_current_tasks

Get current user's assigned tasks with aggregated statistics.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, optional): Filter by specific sprint
- `includeCompleted` (boolean, optional): Include completed tasks (default: false)

**Returns:** `{ items, statistics, total }`

**Statistics include:**
- Breakdown by stage
- Breakdown by priority
- Total estimate

**Example:**
```javascript
const result = await callTool('get_my_current_tasks', {
  projectId: 123456,
  includeCompleted: false
});

console.log(`You have ${result.total} active tasks`);
console.log(`In Progress: ${result.statistics.byStage['In Progress']}`);
console.log(`Total estimate: ${result.statistics.totalEstimate} hours`);
```

### get_incomplete_tasks

Get all incomplete work items for a project or board.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, optional): Filter by board/sprint

**Returns:** `{ items, total }`

### get_backlog

Get TRUE backlog items - work items with NO board/sprint assignment.

**⚠️ IMPORTANT:** This returns ONLY unassigned items. Items in closed sprints are NOT backlog - they are archived historical work.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** `{ items, total, note }`

**Example:**
```javascript
// Get true backlog (unassigned items only)
const backlog = await callTool('get_backlog', {
  projectId: 123456
});

console.log(`True backlog: ${backlog.total} items`);
console.log(`Note: ${backlog.note}`);

// Review each backlog item
backlog.items.forEach(item => {
  console.log(`#${item.workItemId}: ${item.title}`);
  console.log(`  Stage: ${item.stage.name}`);
  console.log(`  Completed: ${item.isCompleted}`);
});
```

**Safety Note:** Use this tool for backlog cleanup operations. Never delete items from closed sprints or completed work. See [BACKLOG-SAFETY-GUIDE.md](./BACKLOG-SAFETY-GUIDE.md) for details.

### get_active_sprint_overview

Get overview of currently active (open) sprints with task counts.

**Parameters:**
- `projectId` (number, optional): Project ID

**Returns:** `{ boards, totalActiveSprints }`

Each board includes:
- `boardId`, `name`, `startDate`, `endDate`
- `totalTasks`, `completedTasks`, `progress` (percentage)

**Example:**
```javascript
const overview = await callTool('get_active_sprint_overview', {
  projectId: 123456
});

overview.boards.forEach(board => {
  console.log(`${board.name}: ${board.progress}% complete`);
});
```

### get_sprint_progress

Get comprehensive sprint progress metrics including burndown chart and hour tracking.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board/sprint ID

**Returns:** Rich progress data with:
- Burndown chart data
- Dependency graph
- Hour tracking breakdown
- Completion trends

### get_blockers

Analyze dependency graphs to identify blocking work items.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number|string, optional): Analyze specific work item (ID or title)
- `includeIndirect` (boolean, optional): Include transitive dependencies (default: false)
- `useFallbackParser` (boolean, optional): Use description parser if premium API unavailable (default: true)

**Returns:** Blocked items with dependency analysis

---

## Workflow Shortcuts

Convenience functions that combine multiple operations.

### start_task

Move a task to "In Progress" stage with optional comment. **Automatically starts time tracking session** for auto-logging hours on completion.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number|string, required): Work item ID or name (supports name resolution!)
- `stageId` (number, optional): Override "In Progress" stage (auto-detects if not provided)
- `comment` (string, optional): Add comment when starting

**Returns:** `{ workItem, stage, success, comment? }`

**Automatic Time Tracking:**
- Records session start timestamp in `.cache/time-tracking.json`
- When you later call `complete_task` without `hoursWorked`, elapsed time is automatically calculated and logged
- Session persists across server restarts

**Example:**
```javascript
// By ID
await callTool('start_task', {
  projectId: 123456,
  workItemId: 42,
  comment: 'Starting work on authentication system'
});
// ✅ Time tracking session started

// By name (name resolution!)
await callTool('start_task', {
  workItemId: 'Implement OAuth2 authentication'
});
// ✅ Time tracking session started
```

### complete_task

Complete a task in one call with optional time logging and comment. **Automatically calculates and logs elapsed time** if task was started with `start_task`.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number|string, required): Work item ID or name
- `moveToStage` (number, optional): Stage to move to (defaults to current stage)
- `hoursWorked` (number, optional): Hours to log (overrides auto-calculated time)
- `comment` (string, optional): Completion comment

**Returns:** `{ workItem, success, workSession?, comment? }`

**Automatic Time Tracking:**
- If task was started with `start_task`, elapsed time is automatically calculated from session start
- If `hoursWorked` is provided, manual value is used instead (no auto-calculation)
- Maximum auto-logged time: 4 hours (configurable via `MAX_AUTO_LOG_HOURS`)
- If session exceeds limit, must manually specify `hoursWorked`

**Example:**
```javascript
// Automatic time logging (if started with start_task)
await callTool('complete_task', {
  projectId: 123456,
  workItemId: 42,
  comment: '## Completed\n\nAll tests passing. Ready for deployment.'
});
// ✅ Automatically logs elapsed time since start_task

// Manual time override
await callTool('complete_task', {
  projectId: 123456,
  workItemId: 42,
  hoursWorked: 8, // Explicit hours, bypasses auto-tracking
  comment: '## Completed\n\nAll tests passing. Ready for deployment.'
});
// ✅ Logs exactly 8 hours
```

### create_subtask

Create a subtask linked to a parent user story in a single call.

**Parameters:**
- `projectId` (number, optional): Project ID
- `parentWorkItemId` (number, required): Parent user story ID
- `title` (string, required): Subtask title
- `categoryId` (number|string, required): Category ID or name
- `description` (string, optional): Description
- `estimatedCost` (number, optional): Estimated hours
- `importanceLevelId` (number|string, optional): Priority ID or name
- `boardId` (number, optional): Board ID (inherits from parent if not specified)
- `assignedUserIds` (number[], optional): User IDs to assign
- `tagIds` (number[]|string[], optional): Tag IDs or names

**Returns:** Created subtask with parent link

**Example:**
```javascript
await callTool('create_subtask', {
  projectId: 123456,
  parentWorkItemId: 42,  // Parent user story
  title: 'Design database schema',
  categoryId: 'programming',
  estimatedCost: 4,
  tagIds: ['backend', 'database']
});
```

### log_work_session

Log time spent on a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `hours` (number, required): Hours worked
- `date` (string, optional): Date in ISO format (default: today)
- `description` (string, optional): Work session description

**Returns:** Work session object

---

## Automatic Time Tracking

**Introduced in v7.1.0** - Automatically track work session duration and log hours without manual intervention.

### Overview

The HacknPlan MCP server automatically tracks time spent on tasks when you use [`start_task`](#start_task) and [`complete_task`](#complete_task). No manual time logging required—just start working and complete the task when done.

**Key Features:**
- 🕒 **Automatic Duration Tracking** - Records start time, calculates elapsed time on completion
- 💾 **Persistent Storage** - Sessions survive server restarts via `.cache/time-tracking.json`
- 🔒 **Session Limits** - 4-hour maximum for automatic logging (configurable)
- 📊 **Accumulated Hours** - Supports multiple work sessions on the same task
- ⚡ **Zero Configuration** - Works automatically when using workflow shortcuts

### How It Works

#### 1. Start Tracking

When you call [`start_task`](#start_task), the server:
1. Records the current timestamp (`Date.now()`) in the time tracking cache
2. Persists the entry to `.cache/time-tracking.json` (survives restarts)
3. Marks the session as `'active'`

```javascript
await callTool('start_task', {
  workItemId: 123,
  comment: 'Starting implementation of user authentication'
});
// ✅ Time tracking session started at 2025-12-21T10:30:00Z
```

**Behind the scenes:**
```json
{
  "version": 1,
  "lastSaved": "2025-12-21T10:30:00.000Z",
  "entries": [
    {
      "projectId": 123456,
      "workItemId": 123,
      "startedAtMs": 1734781800000,
      "lastActivityAtMs": 1734781800000,
      "accumulatedHours": 0,
      "status": "active"
    }
  ]
}
```

#### 2. Work on Task

The tracking session remains active while you work. The cache:
- Persists to disk every 100ms after changes (debounced)
- Performs periodic saves every 5 minutes
- Survives server restarts (auto-loads on first access)
- Has 7-day TTL for active entries

#### 3. Complete and Auto-Log

When you call [`complete_task`](#complete_task) **without** `hoursWorked`:
1. Retrieves the active session from cache
2. Calculates elapsed time: `Date.now() - startedAtMs`
3. Converts to hours: `elapsedMs / 3600000`
4. **Checks 4-hour limit** (configurable via `MAX_AUTO_LOG_HOURS`)
5. If within limit: automatically logs the hours to HacknPlan
6. If exceeded: returns warning, requires manual `hoursWorked`

```javascript
// Scenario: 2.5 hours elapsed since start_task
await callTool('complete_task', {
  workItemId: 123,
  comment: 'Authentication complete, all tests passing'
});

// Response:
{
  "workItem": { ... },
  "workSession": {
    "hours": 2.5,
    "date": "2025-12-21"
  },
  "timeTracking": {
    "autoLogged": true,
    "hours": 2.5,
    "elapsedMs": 9000000,
    "elapsedFormatted": "2h 30m"
  },
  "success": true
}
// ✅ Automatically logged 2.5h to HacknPlan
```

### Configuration

#### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `MAX_AUTO_LOG_HOURS` | `4` | Maximum hours for automatic logging. Sessions exceeding this require manual `hoursWorked` parameter. |
| `HACKNPLAN_TIME_TRACKING_CACHE_SIZE` | `500` | Maximum number of tracked sessions in cache (LRU eviction). |

**Example:**
```bash
# Increase auto-log limit to 8 hours
export MAX_AUTO_LOG_HOURS=8

# Increase cache capacity to 1000 entries
export HACKNPLAN_TIME_TRACKING_CACHE_SIZE=1000

# Start server
node dist/index.js
```

#### Cache Persistence

- **Location**: `.cache/time-tracking.json` (relative to server working directory)
- **Format**: JSON with schema version for future migrations
- **Write Strategy**: Atomic writes (`.tmp` → rename) for crash safety
- **Auto-Save**: Debounced 100ms after modifications
- **Periodic Save**: Every 5 minutes (prevents data loss during light activity)
- **Load Strategy**: Non-blocking on first cache access

#### TTL (Time to Live)

| Status | TTL | Purpose |
|--------|-----|---------|
| Active | 7 days | Allows resuming long-running tasks |
| Completed | 30 days | Keeps history for reports/auditing |

Expired entries are automatically removed when accessed.

### Usage Examples

#### Basic Workflow

```javascript
// 1. Start working on a task
await callTool('start_task', {
  workItemId: 'Implement password reset',
  comment: 'Starting implementation using bcrypt + nodemailer'
});
// ✅ Session started

// ... work on the task for 3 hours ...

// 2. Complete the task (auto-logs 3 hours)
await callTool('complete_task', {
  workItemId: 'Implement password reset',
  comment: 'Password reset complete. Email delivery verified in dev/staging.'
});
// ✅ Automatically logged 3h
```

#### Manual Time Override

Use `hoursWorked` to bypass auto-tracking and specify exact hours:

```javascript
// Scenario: Long session (>4h) or need specific hours
await callTool('complete_task', {
  workItemId: 123,
  hoursWorked: 6.5,  // Override auto-calculation
  comment: 'Complex refactoring completed'
});
// ✅ Logs exactly 6.5h (ignores tracked session)
```

#### Multiple Sessions (Accumulated Hours)

The cache supports multiple work sessions on the same task:

```javascript
// Day 1: Work for 2 hours
await callTool('start_task', { workItemId: 123 });
// ... 2 hours later ...
await callTool('complete_task', { workItemId: 123 });
// ✅ Logged 2h

// Day 2: Resume work for another 3 hours
await callTool('start_task', { workItemId: 123 });  // Reactivates entry
// ... 3 hours later ...
await callTool('complete_task', { workItemId: 123 });
// ✅ Logged 3h (total: 5h across both sessions)
```

**Note:** Accumulated hours are tracked in the cache entry's `accumulatedHours` field but each `complete_task` only logs the current session duration.

#### Session Exceeds Limit

```javascript
// Scenario: Started task, worked for 5 hours (exceeds 4h limit)
await callTool('complete_task', {
  workItemId: 123
  // No hoursWorked parameter
});

// Response:
{
  "workItem": { "isCompleted": true, ... },
  "timeTracking": {
    "autoLogged": false,
    "elapsedMs": 18000000,
    "elapsedFormatted": "5h 0m",
    "limitExceeded": true,
    "warning": "Elapsed time 5h 0m exceeds 4h limit. Task completed without auto-logging hours. Use log_work_session with explicit hours to log this session."
  },
  "success": true
}
// ⚠️ Task completed but NO hours logged (manual log required)
```

**Fix:**
```javascript
// Manually log the hours
await callTool('log_work_session', {
  workItemId: 123,
  hours: 5,
  description: 'Complex bug investigation and fix'
});
```

### Edge Cases & Behavior

#### 1. `start_task` Called Multiple Times

**Behavior:** Resets the session timer to current time.

```javascript
await callTool('start_task', { workItemId: 123 });  // Started at 10:00 AM

// ... user interruption ...

await callTool('start_task', { workItemId: 123 });  // Restarted at 2:00 PM
// ✅ Previous session discarded, new start time is 2:00 PM
```

**Use Case:** Handling interruptions or switching context.

#### 2. `complete_task` Without Prior `start_task`

**Behavior:** No auto-logging occurs (no error thrown).

```javascript
// Never called start_task
await callTool('complete_task', {
  workItemId: 123,
  comment: 'Task completed'
  // No hoursWorked
});

// Response:
{
  "workItem": { "isCompleted": true, ... },
  "timeTracking": {
    "autoLogged": false
    // No hours, no warning
  },
  "success": true
}
// ✅ Task completed, but no hours logged
```

**Fix:** Either call `start_task` first, or provide manual `hoursWorked`.

#### 3. Server Restart Mid-Session

**Behavior:** Session persists and resumes after restart.

```javascript
// Before restart:
await callTool('start_task', { workItemId: 123 });  // 10:00 AM

// *** Server crashes and restarts at 10:30 AM ***

// After restart:
await callTool('complete_task', { workItemId: 123 });  // 11:00 AM
// ✅ Auto-logs 1h (elapsed time from original start at 10:00 AM)
```

**Implementation:** Cache auto-loads from `.cache/time-tracking.json` on first access.

#### 4. Cache Eviction (LRU)

**Behavior:** Least recently used entries evicted when cache reaches capacity.

- **Capacity:** 500 entries by default (`HACKNPLAN_TIME_TRACKING_CACHE_SIZE`)
- **Eviction:** Oldest entry (first in Map iteration order)
- **Warning:** No warning logged for evicted entries

**Mitigation:**
- Increase `HACKNPLAN_TIME_TRACKING_CACHE_SIZE` for larger teams
- Complete tasks regularly to free up cache space
- Eviction primarily affects very old or inactive entries

#### 5. Time Zone Considerations

**Behavior:** All timestamps use UTC milliseconds (`Date.now()`).

- `startedAtMs`: UTC timestamp when session started
- `lastActivityAtMs`: UTC timestamp of last activity
- Work log date: Server's local date when `complete_task` called

**Example:**
```javascript
// Server in PST (UTC-8), task started at 5:00 PM local time
await callTool('start_task', { workItemId: 123 });
// Stores: startedAtMs = 1734825600000 (2025-12-21T01:00:00Z UTC)

// Completed next day at 9:00 AM local time (4h elapsed)
await callTool('complete_task', { workItemId: 123 });
// Logs: 4h on date 2025-12-21 (server local date)
```

### Best Practices

#### 1. When to Use Auto-Tracking vs Manual Hours

**Use Auto-Tracking (no `hoursWorked`):**
- ✅ Focused work sessions under 4 hours
- ✅ Uninterrupted task completion
- ✅ Real-time tracking for accurate hours
- ✅ Simple "start → work → complete" workflows

**Use Manual Hours (explicit `hoursWorked`):**
- ✅ Sessions exceeding 4 hours
- ✅ Multi-day tasks with scattered work
- ✅ Retrospective time logging (completing tasks from memory)
- ✅ Batch completions where exact hours are known

#### 2. Handling Interrupted Work

**Option A:** Restart the session
```javascript
// Started at 10 AM, interrupted at 11 AM
await callTool('start_task', { workItemId: 123 });  // Resets timer
// Resume at 2 PM
await callTool('start_task', { workItemId: 123 });  // Resets again
// Complete at 4 PM
await callTool('complete_task', { workItemId: 123 });
// ✅ Logs 2h (only counts 2 PM → 4 PM)
```

**Option B:** Complete and restart
```javascript
// First session: 10 AM - 11 AM
await callTool('complete_task', { workItemId: 123 });  // Logs 1h

// Second session: 2 PM - 4 PM
await callTool('start_task', { workItemId: 123 });
await callTool('complete_task', { workItemId: 123 });  // Logs 2h
```

#### 3. Multi-Day Tasks

**Recommended:** Complete and restart each day for accurate daily tracking.

```javascript
// Day 1
await callTool('start_task', { workItemId: 123 });
// ... work for 3 hours ...
await callTool('complete_task', { workItemId: 123 });  // Logs 3h on Day 1

// Day 2
await callTool('start_task', { workItemId: 123 });
// ... work for 4 hours ...
await callTool('complete_task', { workItemId: 123 });  // Logs 4h on Day 2

// Day 3
await callTool('start_task', { workItemId: 123 });
// ... work for 2 hours ...
await callTool('complete_task', {
  workItemId: 123,
  moveToStage: 4  // Move to "Complete" stage
});  // Logs 2h on Day 3, marks task complete
```

**Benefit:** Accurate per-day time logs, better reporting.

#### 4. Session Management Tips

- **Check active sessions:** Use [`get_my_current_tasks`](#get_my_current_tasks) to see tasks with active tracking
- **Avoid multiple active sessions:** Complete or abandon old sessions before starting new ones
- **Use comments:** Add context when starting/completing tasks for better work history
- **Monitor limits:** If frequently hitting 4h limit, consider increasing `MAX_AUTO_LOG_HOURS`

#### 5. Cache Maintenance

The cache is self-maintaining, but you can monitor it:

- **Active entries expire after 7 days** - Long-running tasks should be completed regularly
- **Completed entries expire after 30 days** - Historical data eventually purges
- **LRU eviction at capacity** - Increase `HACKNPLAN_TIME_TRACKING_CACHE_SIZE` for larger teams

**No manual cleanup required** - the cache handles expiration and eviction automatically.

### Troubleshooting

| Issue | Cause | Solution |
|-------|-------|----------|
| Hours not logged on `complete_task` | No prior `start_task` call | Call `start_task` before working, or provide `hoursWorked` |
| "Exceeds 4h limit" warning | Session longer than `MAX_AUTO_LOG_HOURS` | Increase env var or use manual `hoursWorked` parameter |
| Session lost after restart | Disk write failure (ENOSPC, permissions) | Check `.cache/` directory permissions and disk space |
| Incorrect elapsed time | Multiple `start_task` calls reset timer | Use single `start_task` per session, or track time externally |
| Cache file corrupted | Server crash during write | File auto-backed up (`.corrupt-<timestamp>`), cache starts fresh |

### Implementation Details

For developers integrating or debugging:

**Source Files:**
- `src/cache/time-tracking-cache.ts` - LRU cache with persistence (lines 1-802)
- `src/types/time-tracking.ts` - Type definitions and constants (lines 1-65)
- `src/tools/workflow.ts` - `start_task` and `complete_task` handlers (lines 83-543)

**Key Functions:**
- `getOrCreateTimeTrackingCache()` - Singleton cache access (line 733)
- `startTracking(projectId, workItemId)` - Records session start (line 176)
- `getTracking(projectId, workItemId)` - Retrieves active session (line 250)
- `completeTracking(projectId, workItemId)` - Marks session complete (line 326)

**Cache Schema:**
```typescript
interface TimeTrackingEntry {
  projectId: number;
  workItemId: number;
  startedAtMs: number;          // Date.now() when session started
  lastActivityAtMs: number;     // Updated on each activity
  accumulatedHours: number;     // Sum of logged hours across sessions
  status: 'active' | 'completed';
}
```

**Persistence Strategy:**
- Atomic writes: `.cache/time-tracking.json.tmp` → rename to `.cache/time-tracking.json`
- Debounced auto-save: 100ms after modifications
- Periodic save: Every 5 minutes
- Crash recovery: Auto-loads on server start

---

## Array-Based Unified API (v7.2.0+)

Version 7.2.0 introduces a unified array-based API that replaces separate single-item and batch tools with a single interface that accepts arrays. This simplifies the API surface and provides consistent response formats.

### Benefits

- **Unified Interface**: One tool handles both single and batch operations
- **Consistent Response Format**: All tools return `{ items, total, successful, failed, errors, warnings }`
- **Auto-Create Tags**: Update operations can auto-create tags by name if they don't exist
- **73% Context Reduction**: Use slim mode for optimal token efficiency
- **Partial Success Handling**: Individual failures don't block other items

### create_work_items

Create one or more work items in a single call.

**Parameters:**
- `projectId` (number, optional): Project ID (defaults to HACKNPLAN_DEFAULT_PROJECT)
- `items` (array, required): Array of work items to create (1-100 items)
  - `title` (string, required): Work item title
  - `categoryId` (number|string, required): Category ID or name ('programming', 'design', 'bug', etc.)
  - `description` (string, optional): Description/details
  - `importanceLevelId` (number|string, optional): Priority ID or name ('urgent', 'high', 'normal', 'low')
  - `tagIds` (array of number|string, optional): Tag IDs or names
  - `boardId` (number, optional): Assign to board/sprint
  - `estimatedCost` (number, optional): Estimated hours/points
  - `assignedUserIds` (number[], optional): User IDs to assign

**Response:**
```json
{
  "items": [
    { "workItemId": 1, "title": "Task 1", ... },
    { "workItemId": 2, "title": "Task 2", ... }
  ],
  "total": 2,
  "successful": 2,
  "failed": 0,
  "errors": [],
  "warnings": []
}
```

**Examples:**
```javascript
// Single item (array with one element)
await callTool('create_work_items', {
  items: [{ title: 'My Task', categoryId: 'programming' }]
});

// Batch creation with name resolution
await callTool('create_work_items', {
  projectId: 123456,
  items: [
    { title: 'Backend API', categoryId: 'programming', tagIds: ['vulkan', 'performance'] },
    { title: 'UI Bug', categoryId: 'bug', importanceLevelId: 'high' },
    { title: 'Design Review', categoryId: 'design', estimatedCost: 4 }
  ]
});
```

### update_work_items

Update one or more work items in a single call. Supports auto-creating tags by name.

**Parameters:**
- `projectId` (number, optional): Project ID
- `items` (array, required): Array of work item updates (1-100 items)
  - `workItemId` (number, required): Work item ID to update
  - `title` (string, optional): New title
  - `description` (string, optional): New description
  - `stageId` (number, optional): Move to stage
  - `boardId` (number, optional): Move to board
  - `isCompleted` (boolean, optional): Mark as completed
  - `tagIds` (array of number|string, optional): Replace tags (auto-creates unknown names)
  - `assignedUserIds` (number[], optional): Replace assigned users
  - `parentStoryId` (number, optional): Set parent story

**Response:**
```json
{
  "items": [
    { "workItemId": 123, "title": "Updated Task", ... }
  ],
  "total": 1,
  "successful": 1,
  "failed": 0,
  "errors": [],
  "warnings": ["Auto-created tag: 'new-tag'"]
}
```

**Examples:**
```javascript
// Single update
await callTool('update_work_items', {
  items: [{ workItemId: 123, stageId: 2 }]
});

// Batch update with auto-create tags
await callTool('update_work_items', {
  items: [
    { workItemId: 123, tagIds: ['vulkan', 'new-feature'], stageId: 3 },
    { workItemId: 124, isCompleted: true },
    { workItemId: 125, boardId: 650300, assignedUserIds: [1, 2] }
  ]
});
```

**Note:** Unknown tag names in `tagIds` are automatically created if auto-create is enabled. A warning is added to the response when tags are auto-created.

### delete_work_items

Delete one or more work items (requires confirmation). Stages items for deletion and returns a confirmation token.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemIds` (number[], required): Array of work item IDs to delete (1-100 items)

**Response (Confirmation Request):**
```json
{
  "status": "confirmation_required",
  "confirmationToken": "del_1734567890000_abc123",
  "expiresAt": "2025-12-18T15:00:00.000Z",
  "preview": {
    "totalItems": 3,
    "exceedsCache": false,
    "itemsAtRisk": 0,
    "breakdown": {
      "completed": 1,
      "inProgress": 1,
      "inClosedSprints": 0,
      "withLoggedHours": 2
    },
    "samples": [
      { "workItemId": 1, "title": "Task 1", "status": "completed" }
    ]
  },
  "warnings": [],
  "requiresAuth": false
}
```

**Example:**
```javascript
// Stage deletion
const staged = await callTool('delete_work_items', {
  workItemIds: [123, 124, 125]
});

// Confirm deletion
const result = await callTool('confirm_deletion', {
  confirmationToken: staged.confirmationToken,
  acknowledged: 'DELETE'
});

// Or cancel
await callTool('cancel_deletion', {
  confirmationToken: staged.confirmationToken
});
```

### add_comments

Add one or more comments to work items in a single call.

**Parameters:**
- `projectId` (number, optional): Project ID
- `comments` (array, required): Array of comments to add (1-100 items)
  - `workItemId` (number, required): Work item ID to add comment to
  - `text` (string, required): Comment text (supports markdown)

**Response:**
```json
{
  "items": [
    { "commentId": 1, "text": "Comment text", "workItemId": 42 }
  ],
  "total": 1,
  "successful": 1,
  "failed": 0,
  "errors": [],
  "warnings": []
}
```

**Example:**
```javascript
// Add comments to multiple work items
await callTool('add_comments', {
  comments: [
    { workItemId: 123, text: '## Progress\n\nCompleted phase 1' },
    { workItemId: 124, text: 'Blocked by dependency on #123' },
    { workItemId: 125, text: 'Ready for review' }
  ]
});
```

### create_boards

Create one or more boards/sprints in a single call.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boards` (array, required): Array of boards to create (1-100 items)
  - `name` (string, required): Board name
  - `description` (string, optional): Board description
  - `startDate` (string, optional): Start date (ISO format)
  - `endDate` (string, optional): End date (ISO format)

**Response:**
```json
{
  "items": [
    { "boardId": 1, "name": "Sprint 1", "startDate": "2025-01-01" }
  ],
  "total": 1,
  "successful": 1,
  "failed": 0,
  "errors": [],
  "warnings": []
}
```

**Example:**
```javascript
// Create multiple sprints at once
await callTool('create_boards', {
  boards: [
    { name: 'Sprint 1', startDate: '2025-01-01', endDate: '2025-01-14' },
    { name: 'Sprint 2', startDate: '2025-01-15', endDate: '2025-01-28' },
    { name: 'Sprint 3', startDate: '2025-01-29', endDate: '2025-02-11' }
  ]
});
```

### log_work_sessions

Log work time for one or more work items in a single call.

**Parameters:**
- `projectId` (number, optional): Project ID
- `sessions` (array, required): Array of work sessions to log (1-100 items)
  - `workItemId` (number, required): Work item ID
  - `hours` (number, required): Hours worked (must be > 0)
  - `description` (string, optional): Work session description
  - `date` (string, optional): Date in ISO format (default: today)

**Response:**
```json
{
  "items": [
    { "workItemId": 42, "hours": 2.5 }
  ],
  "total": 1,
  "successful": 1,
  "failed": 0,
  "totalHours": 2.5,
  "errors": [],
  "warnings": []
}
```

**Example:**
```javascript
// Log time across multiple tasks
await callTool('log_work_sessions', {
  sessions: [
    { workItemId: 123, hours: 2, description: 'Backend implementation' },
    { workItemId: 124, hours: 1.5, description: 'Code review' },
    { workItemId: 125, hours: 0.5, description: 'Bug fix' }
  ]
});
// Response: { totalHours: 4 }
```

**Note:** This tool does not include automatic time tracking integration. Use `log_work_session` (singular) for time tracking with start/complete workflow.

### Error Handling in Array-Based Tools

All array-based tools return a consistent error format:

```json
{
  "items": [
    { "workItemId": 1, "title": "Success" },
    null,
    { "workItemId": 3, "title": "Success" }
  ],
  "total": 3,
  "successful": 2,
  "failed": 1,
  "errors": [
    {
      "index": 1,
      "error": "Invalid category: 'nonexistent'",
      "item": { "title": "Failed Task", "categoryId": "nonexistent" }
    }
  ],
  "warnings": []
}
```

**Error Object Fields:**
- `index`: Position in the original input array (0-based)
- `error`: Error message
- `item`: Original input item that failed (for debugging)

**Partial Success:**
- Successful items are returned in the `items` array at their original positions
- Failed items have `null` at their position in the `items` array
- `successful + failed = total`

---

## Advanced Features

### Batch Operations

Perform multiple operations in a single call for efficiency.

#### batch_create_work_items

Create multiple work items at once.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItems` (object[], required): Array of work item specifications

**Returns:** Array of created work items

**Example:**
```javascript
await callTool('batch_create_work_items', {
  projectId: 123456,
  workItems: [
    {
      title: 'Design API endpoints',
      categoryId: 'design',
      estimatedCost: 4
    },
    {
      title: 'Implement authentication',
      categoryId: 'programming',
      estimatedCost: 8
    },
    {
      title: 'Write API documentation',
      categoryId: 'writing',
      estimatedCost: 3
    }
  ]
});
```

#### batch_update_work_items

Update multiple work items at once (change stage, board, completion status).

**Parameters:**
- `projectId` (number, optional): Project ID
- `updates` (object[], required): Array of updates

**Example:**
```javascript
// Move all items to Testing stage
await callTool('batch_update_work_items', {
  projectId: 123456,
  updates: [
    { workItemId: 42, stageId: 3 },
    { workItemId: 43, stageId: 3 },
    { workItemId: 44, stageId: 3 }
  ]
});
```

#### batch_delete_work_items

**BREAKING CHANGE (v7.1.0):** Now requires a two-step confirmation flow. Items are staged for deletion and must be explicitly confirmed before permanent removal.

Stages work items for deletion and returns a confirmation request.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemIds` (number[], required): Array of work item IDs to delete

**Returns:** `ConfirmationRequestResponse`
```typescript
{
  status: "confirmation_required";
  confirmationToken: string;      // Token for confirm/cancel
  expiresAt: string;              // ISO timestamp (15 min from now)
  preview: {
    totalItems: number;
    exceedsCache: boolean;        // True if count > recovery cache size
    itemsAtRisk: number;          // Items that won't fit in recovery cache
    breakdown: {
      completed: number;
      inProgress: number;
      inClosedSprints: number;
      withLoggedHours: number;
    };
    samples: Array<{              // Up to 5 sample items
      workItemId: number;
      title: string;
      status: string;
      isCompleted: boolean;
      loggedCost: number;
    }>;
  };
  warnings: string[];             // Warning messages
  requiresAuth?: boolean;         // Reserved for future 2FA
}
```

**Example:**
```javascript
// Step 1: Stage deletion (no items deleted yet)
const response = await callTool('batch_delete_work_items', {
  projectId: 123456,
  workItemIds: [42, 43, 44, 45, 46]
});

// Step 2: Review warnings and preview
console.log(`Staging ${response.preview.totalItems} items for deletion`);
response.warnings.forEach(w => console.log(w));

// Step 3: Confirm or cancel
if (userConfirms) {
  const result = await callTool('confirm_deletion', {
    confirmationToken: response.confirmationToken,
    acknowledged: 'DELETE'
  });
  console.log(`Deleted ${result.deleted} items`);
} else {
  await callTool('cancel_deletion', {
    confirmationToken: response.confirmationToken
  });
  console.log('Deletion cancelled');
}
```

#### confirm_deletion

Execute a staged deletion after user confirmation.

**Parameters:**
- `confirmationToken` (string, required): Token from `batch_delete_work_items`
- `acknowledged` (string, required): Must be `"DELETE"` or `"CONFIRM"` to proceed
- `authCode` (string, optional): Reserved for future 2FA support

**Returns (Success):**
```typescript
{
  status: "deletion_executed";
  deleted: number;    // Items successfully deleted
  cached: number;     // Items cached for recovery
  evicted: number;    // Items evicted from cache (unrecoverable)
  duration: number;   // Operation time in milliseconds
}
```

**Returns (Error):**
```typescript
{
  status: "error";
  error: "invalid_token" | "expired" | "invalid_auth" | "invalid_acknowledgment";
  message: string;
}
```

**Error Codes:**
| Code | Description |
|------|-------------|
| `invalid_token` | Token not found or already used |
| `expired` | Token has expired (15-minute timeout) |
| `invalid_acknowledgment` | Must be "DELETE" or "CONFIRM" |
| `invalid_auth` | Invalid 2FA code (future feature) |

**Example:**
```javascript
const result = await callTool('confirm_deletion', {
  confirmationToken: 'del_1734469200000_abc123',
  acknowledged: 'DELETE'
});

if (result.status === 'deletion_executed') {
  console.log(`Deleted ${result.deleted} items in ${result.duration}ms`);
  if (result.evicted > 0) {
    console.warn(`Warning: ${result.evicted} items cannot be recovered`);
  }
} else {
  console.error(`Error: ${result.error} - ${result.message}`);
}
```

#### cancel_deletion

Cancel a staged deletion and release items from the confirmation queue.

**Parameters:**
- `confirmationToken` (string, required): Token from `batch_delete_work_items`

**Returns (Success):**
```typescript
{
  status: "cancelled";
  itemsReleased: number;  // Number of items released from staging
}
```

**Returns (Error):**
```typescript
{
  status: "error";
  error: "invalid_token";
  message: string;
}
```

**Example:**
```javascript
const result = await callTool('cancel_deletion', {
  confirmationToken: 'del_1734469200000_abc123'
});

if (result.status === 'cancelled') {
  console.log(`Released ${result.itemsReleased} items from staging`);
} else {
  console.error(`Error: ${result.message}`);
}
```

#### batch_assign_tags

Assign tags to multiple work items at once.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemIds` (number[], required): Work item IDs
- `tagIds` (number[]|string[], required): Tag IDs or names (supports name resolution!)

---

## Deletion Recovery Tools

Recovery tools for restoring deleted work items from the recovery cache. Items are automatically cached when deleted via `confirm_deletion` and can be recovered within the retention window (30 days).

### recover_deleted_items

Restore deleted work items from the recovery cache. Creates new work items (cannot restore to original IDs due to API limitation).

**Parameters:**
- `workItemIds` (number[], required): Array of work item IDs to recover
- `projectId` (number, optional): Project ID (uses default if not specified)

**Returns:**
```json
{
  "status": "success" | "partial" | "error",
  "recovered": 3,
  "failed": 1,
  "results": [
    {
      "originalId": 123,
      "newId": 456,
      "success": true,
      "message": "Recovered to new work item #456"
    }
  ]
}
```

**Error Cases:**
- `not_in_cache`: Item not found in recovery cache
- `already_recovered`: Item was already recovered on {timestamp}
- `item_locked`: Item is currently being deleted
- `api_error`: Failed to create work item

**Example:**
```typescript
const result = await recover_deleted_items({
  workItemIds: [123, 124, 125],
  projectId: 123456
});
```

---

### get_deletion_cache_stats

View recovery cache statistics including capacity, entries by project/status, and age ranges.

**Parameters:**
- `projectId` (number, optional): Filter stats for specific project

**Returns:**
```json
{
  "totalEntries": 150,
  "capacity": 1000,
  "utilizationPercent": 15,
  "oldestEntry": "2025-01-15T10:30:00Z",
  "newestEntry": "2025-12-18T14:20:00Z",
  "entriesByProject": {
    "123456": 150
  },
  "entriesByStatus": {
    "pending_deletion": 5,
    "deleted": 145
  },
  "pendingDeletions": 5,
  "deletedItems": 145,
  "recoveredItems": 20
}
```

---

### clear_deletion_cache

Clear recovery cache entries. Requires safety confirmation. **WARNING:** This removes recovery capability for deleted items.

**Parameters:**
- `acknowledged` (string, required): Must be "CLEAR" to proceed
- `projectId` (number, optional): Only clear entries for this project

**Returns:**
```json
{
  "status": "cleared" | "cancelled",
  "entriesRemoved": 150,
  "message": "Cleared all 150 entries"
}
```

**Example:**
```typescript
const result = await clear_deletion_cache({
  acknowledged: "CLEAR",
  projectId: 123456  // Optional: project-specific clear
});
```

---

### export_deletion_cache

Export recovery cache to JSON file. Useful for backup or migration.

**Parameters:**
- `filePath` (string, required): Absolute path for export file
- `projectId` (number, optional): Only export entries for this project

**Returns:**
```json
{
  "status": "success" | "empty",
  "exported": 150,
  "filePath": "/path/to/backup.json",
  "message": "Exported 150 entries"
}
```

**Example:**
```typescript
const result = await export_deletion_cache({
  filePath: "/backups/recovery-2025-12-18.json",
  projectId: 123456  // Optional: project-specific export
});
```

---

### import_deletion_cache

Import recovery cache from JSON file. Supports merge (add to existing) or replace (clear then import) modes.

**Parameters:**
- `filePath` (string, required): Absolute path to import file
- `mode` ("merge" | "replace", required): Import mode

**Returns:**
```json
{
  "status": "success",
  "imported": 150,
  "skipped": 5,
  "warnings": [
    "Duplicate entry 123456-123 - using most recent"
  ]
}
```

**Example:**
```typescript
// Merge mode: add to existing cache
const result = await import_deletion_cache({
  filePath: "/backups/recovery-2025-12-18.json",
  mode: "merge"
});

// Replace mode: clear cache first
const result = await import_deletion_cache({
  filePath: "/backups/recovery-2025-12-18.json",
  mode: "replace"
});
```

---

## Recovery Cache Configuration

**Environment Variable:**
```bash
HACKNPLAN_DELETION_CACHE_SIZE=1000  # Default capacity for recovery cache
```

The recovery cache uses the same environment variable as the staging cache for consistent behavior. When the cache reaches capacity, the least recently accessed items are evicted (LRU).

**Recovery Cache Behavior:**
- **Persistent storage:** `.cache/deletion-backup.json` (automatically created)
- **TTL:** 30 days (entries older than 30 days are automatically removed)
- **Crash resilience:** Items are stored with `pending_deletion` status before API deletion
- **Auto-load:** Cache is loaded from disk on server startup

**Recovery Workflow:**
```
1. Delete items via batch_delete_work_items + confirm_deletion
2. Items stored in recovery cache with full metadata
3. If needed, use recover_deleted_items to restore
4. Recovered items get new IDs (original IDs cannot be restored)
5. Recovery note added to description with original ID and timestamp
```

#### batch_log_work

Log work sessions for multiple work items.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItems` (object[], required): Array of `{ workItemId, hours, description? }`

### Search and Queries

#### search_work_items

Advanced search with multiple filter criteria.

**Parameters:**
- `projectId` (number, optional): Project ID
- `titleContains` (string, optional): Filter by title substring
- `descriptionContains` (string, optional): Filter by description substring
- `categories` (array, optional): Category names or IDs
- `importanceLevels` (array, optional): Importance level names or IDs
- `tags` (array, optional): Tag names or IDs
- `hasAssignedUsers` (boolean, optional): Filter by assignment status
- `isCompleted` (boolean, optional): Filter by completion status
- `minEstimate` (number, optional): Minimum estimated cost
- `maxEstimate` (number, optional): Maximum estimated cost
- `boardId` (number, optional): Filter by board
- `stageId` (number, optional): Filter by stage
- `milestoneId` (number, optional): Filter by milestone
- `assignedUserId` (number, optional): Filter by assigned user

**Returns:** Array of matching work items

**Example:**
```javascript
// Find all high-priority backend tasks with estimates > 5 hours
const tasks = await callTool('search_work_items', {
  projectId: 123456,
  categories: ['programming'],
  tags: ['backend'],
  importanceLevels: ['high', 'urgent'],
  minEstimate: 5,
  isCompleted: false
});
```

### Slim Variants

Token-optimized variants that return minimal data:

- `list_projects_slim` - Projects with only id/name
- `list_boards_slim` - Boards with only id/name/dates
- `list_work_items_slim` - Work items with reduced fields

Use these when you only need basic information to reduce token usage.

### Templates

#### list_templates

List available work item templates.

#### create_from_template

Create work items from a template with variable substitution.

**Parameters:**
- `projectId` (number, optional): Project ID
- `templateName` (string, required): Template name
- `boardId` (number, optional): Board to add items to
- `variables` (object, optional): Template variables

### Cache Management

#### clear_cache

Clear cached metadata (tags, categories, etc.).

**Parameters:**
- `pattern` (string, optional): Cache key pattern (e.g., `/projects/123`)

---

## File Attachments

Upload and manage file attachments on work items.

### list_attachments

List file attachments for a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 20, max: 100)

**Returns:** `{ items, total, offset, limit, hasMore }`

### upload_attachment

Upload a file to a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `filePath` (string, required): Local file path to upload
- `description` (string, optional): File description

**Returns:** Created attachment object

### download_attachment

Download an attachment to local disk.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `attachmentId` (number, required): Attachment ID
- `savePath` (string, required): Local path to save file
- `overwrite` (boolean, optional): Overwrite existing file (default: false)

**Returns:** `{ success: boolean, path: string }`

### get_attachment

Get attachment metadata and download URL.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `attachmentId` (number, required): Attachment ID

**Returns:** Attachment object with download URL

### delete_attachment

Delete a file attachment.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `attachmentId` (number, required): Attachment ID

**Returns:** `{ success: boolean }`

### set_attachment_as_card_picture

Set an image attachment as the work item card thumbnail.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `attachmentId` (number, required): Image attachment ID

**Returns:** `{ success: boolean }`

---

## Common Patterns

### Pattern 1: Create Feature with Subtasks

```javascript
// 1. Create parent user story
const story = await callTool('create_work_item', {
  projectId: 123456,
  title: 'User Authentication System',
  categoryId: 'User story',
  description: 'Complete authentication with OAuth2 and JWT',
  estimatedCost: 40,
  boardId: 650299
});

// 2. Create subtasks
const subtasks = await callTool('batch_create_work_items', {
  projectId: 123456,
  workItems: [
    {
      title: 'Design database schema',
      categoryId: 'programming',
      estimatedCost: 4,
      parentStoryId: story.workItemId
    },
    {
      title: 'Implement OAuth2 flow',
      categoryId: 'programming',
      estimatedCost: 12,
      parentStoryId: story.workItemId
    },
    {
      title: 'Add JWT token handling',
      categoryId: 'programming',
      estimatedCost: 8,
      parentStoryId: story.workItemId
    },
    {
      title: 'Write authentication tests',
      categoryId: 'programming',
      estimatedCost: 6,
      parentStoryId: story.workItemId
    },
    {
      title: 'Document API endpoints',
      categoryId: 'writing',
      estimatedCost: 3,
      parentStoryId: story.workItemId
    }
  ]
});
```

### Pattern 2: Sprint Setup

```javascript
// 1. Create sprint
const sprint = await callTool('create_board', {
  projectId: 123456,
  name: 'Sprint 4: Authentication & Security',
  startDate: '2026-01-01T00:00:00',
  endDate: '2026-01-14T00:00:00'
});

// 2. Create milestone
const milestone = await callTool('create_milestone', {
  projectId: 123456,
  name: 'Q1 2026 Release',
  dueDate: '2026-03-31T00:00:00'
});

// 3. Get work items from backlog
const backlog = await callTool('list_work_items', {
  projectId: 123456,
  stageId: 1  // Planned/Backlog
});

// 4. Move selected items to sprint
await callTool('batch_update_work_items', {
  projectId: 123456,
  updates: backlog.items.slice(0, 10).map(item => ({
    workItemId: item.workItemId,
    boardId: sprint.boardId,
    milestoneId: milestone.milestoneId
  }))
});
```

### Pattern 3: Daily Standup Report

```javascript
// Get your current work
const myTasks = await callTool('get_my_current_tasks', {
  projectId: 123456,
  includeCompleted: false
});

// Group by stage
const report = {
  inProgress: myTasks.items.filter(t => t.stage.name === 'In Progress'),
  testing: myTasks.items.filter(t => t.stage.name === 'Testing'),
  blocked: myTasks.items.filter(t => t.isBlocked)
};

console.log('## Daily Standup Report');
console.log(`\n### In Progress (${report.inProgress.length})`);
report.inProgress.forEach(task => {
  console.log(`- #${task.workItemId}: ${task.title}`);
});

console.log(`\n### Testing (${report.testing.length})`);
report.testing.forEach(task => {
  console.log(`- #${task.workItemId}: ${task.title}`);
});

if (report.blocked.length > 0) {
  console.log(`\n### Blocked (${report.blocked.length})`);
  report.blocked.forEach(task => {
    console.log(`- #${task.workItemId}: ${task.title}`);
  });
}
```

### Pattern 4: Complete Task Workflow

```javascript
// 1. Start task
await callTool('start_task', {
  workItemId: 'Implement OAuth2 authentication',
  comment: 'Starting implementation. Will use passport.js library.'
});

// 2. Add progress comments
await callTool('add_comment', {
  workItemId: 42,
  text: '## Progress Update\n- [x] Set up passport.js\n- [x] Configure GitHub strategy\n- [ ] Add token refresh logic'
});

// 3. Complete with time logging
await callTool('complete_task', {
  workItemId: 42,
  hoursWorked: 12,
  comment: '## Completed\n\nOAuth2 authentication fully implemented.\n\n**Tested:**\n- GitHub login\n- Google login\n- Token refresh\n- Logout\n\nAll tests passing. Ready for code review.'
});
```

### Pattern 5: Dependency Management

```javascript
// Define task dependencies
const tasks = {
  schema: 10,    // Design database schema
  api: 11,       // Implement API endpoints
  ui: 12,        // Build UI components
  tests: 13      // Write tests
};

// API depends on schema
await callTool('add_work_item_dependency', {
  successorId: tasks.api,
  predecessorId: tasks.schema
});

// UI depends on API
await callTool('add_work_item_dependency', {
  successorId: tasks.ui,
  predecessorId: tasks.api
});

// Tests depend on UI
await callTool('add_work_item_dependency', {
  successorId: tasks.tests,
  predecessorId: tasks.ui
});

// Check what's blocking work
const blockers = await callTool('get_blockers', {
  projectId: 123456,
  includeIndirect: true
});

console.log('Blocked tasks:', blockers.items.map(b => b.title));
```

### Pagination Limitations

**Introduced in v7.2.0** - Documentation of HacknPlan API pagination constraints and MCP server workarounds.

#### Known Limitations

##### 1. Inaccurate `total` Field

**Issue:** HacknPlan API's `total` field returns the count of items in the **current page**, not the total count across all pages.

**Example:**
```javascript
// First page request
const page1 = await callTool('list_work_items', {
  projectId: 123456,
  offset: 0,
  limit: 50
});
// Response: { items: [...50 items], total: 50, offset: 0, limit: 50 }
// ⚠️ total: 50 is the page size, NOT the total count

// Second page request
const page2 = await callTool('list_work_items', {
  projectId: 123456,
  offset: 50,
  limit: 50
});
// Response: { items: [...30 items], total: 30, offset: 50, limit: 50 }
// ⚠️ total: 30 is the number of items on this page
```

**Workaround:** MCP server uses `hasMore` flag based on page fullness:
- If `items.length >= limit`: more pages exist (`hasMore: true`)
- If `items.length < limit`: last page reached (`hasMore: false`)

**Source:** [src/utils/pagination.ts:138-139](src/utils/pagination.ts#L138-L139)

##### 2. Maximum Page Size: 100 Items

**Issue:** HacknPlan API enforces a maximum `limit` of 100 items per request.

**Example:**
```javascript
// Requesting 200 items per page
const result = await callTool('list_work_items', {
  projectId: 123456,
  limit: 200  // Requested
});
// ⚠️ API silently caps to 100 items maximum
// Response: { items: [...100 items], limit: 100 }
```

**Workaround:** MCP server defaults to safe limits:
- Auto-fetch mode: 100 items/page (maximum allowed)
- Manual mode: 50 items/page (default)

**Source:** [src/utils/pagination.ts:94](src/utils/pagination.ts#L94)

##### 3. Search Result Safety Limit: 10,000 Items

**Issue:** `search_work_items` imposes a 50-page limit (50 pages × 200 items/page = 10,000 items maximum) to prevent runaway queries.

**Example:**
```javascript
// Searching a large project with 15,000 work items
const results = await callTool('search_work_items', {
  projectId: 123456
  // No filters specified
});
// ⚠️ Warning: Hit pagination limit (50 pages, 10000 items). Results may be incomplete.
// Response: { items: [...10000 items] }
```

**Workaround:** Add filters to narrow the search:
```javascript
// Better: Use filters to reduce result set
const results = await callTool('search_work_items', {
  projectId: 123456,
  boardId: 650299,           // Filter by sprint
  stageId: 2,                 // Filter by stage
  categories: ['programming'] // Filter by category
});
// Returns fewer items within safety limit
```

**Source:** [src/api/search.ts:67-82](src/api/search.ts#L67-L82)

##### 4. No Global Offset Stability

**Issue:** HacknPlan API does not guarantee stable offsets across requests. Items may shift if concurrent modifications occur (new items added, items deleted).

**Example:**
```javascript
// Request page 1
const page1 = await callTool('list_work_items', {
  projectId: 123456,
  offset: 0,
  limit: 50
});
// Items 0-49

// Another user creates 5 new work items...

// Request page 2
const page2 = await callTool('list_work_items', {
  projectId: 123456,
  offset: 50,
  limit: 50
});
// ⚠️ May include duplicates or miss items due to offset shift
```

**Mitigation:**
- Use auto-fetch mode (no offset/limit) for complete data snapshots
- Complete multi-page requests quickly to minimize concurrent changes
- Use `boardId` or `stageId` filters to reduce result set volatility

#### Recommended Pagination Strategies

##### Strategy 1: Auto-Fetch (Default)

Omit `offset` and `limit` parameters to fetch all items automatically:

```javascript
// Fetches all items across all pages automatically
const allItems = await callTool('list_work_items', {
  projectId: 123456
});
// Returns: { items: T[], total, offset, limit, hasMore }
// Server handles pagination internally
```

**Use when:**
- ✅ Result set is reasonably sized (<1000 items)
- ✅ Need complete data snapshot
- ✅ Prefer simplicity over memory efficiency

**Limitations:**
- May use significant memory for large result sets
- Longer initial latency (multiple API requests)

##### Strategy 2: Manual Pagination

Specify `offset` and `limit` for explicit page control:

```javascript
// Fetch first page
let offset = 0;
const limit = 50;
let hasMore = true;

while (hasMore) {
  const page = await callTool('list_work_items', {
    projectId: 123456,
    offset,
    limit
  });

  console.log(`Page ${offset / limit + 1}: ${page.items.length} items`);

  hasMore = page.hasMore;
  offset += limit;
}
```

**Use when:**
- ✅ Result set is very large (>1000 items)
- ✅ Need to process items incrementally
- ✅ Memory constraints or streaming requirements

**Limitations:**
- More complex code
- Offset stability issues with concurrent modifications

##### Strategy 3: Filtered Queries

Use filters to reduce result set size:

```javascript
// Instead of fetching all work items...
const allItems = await callTool('list_work_items', {
  projectId: 123456
  // May return thousands of items
});

// Use filters to narrow the scope
const activeItems = await callTool('search_work_items', {
  projectId: 123456,
  boardId: 650299,        // Current sprint only
  isCompleted: false,     // Exclude completed
  assignedUserId: 654321  // My tasks only
});
// Returns smaller, more relevant result set
```

**Use when:**
- ✅ Only need subset of items
- ✅ Know specific criteria (sprint, user, stage, etc.)
- ✅ Want to avoid pagination entirely

**Benefits:**
- Fewer API requests
- Faster response times
- Avoids pagination limits

#### Slim Mode for Large Result Sets

Use `verbosity: 'slim'` to reduce token usage:

```javascript
// Full verbosity (default) - includes all fields
const fullItems = await callTool('list_work_items', {
  projectId: 123456,
  verbosity: 'full'
});
// Returns complete objects with all fields

// Slim verbosity - minimal fields + quick-access index
const slimItems = await callTool('list_work_items', {
  projectId: 123456,
  verbosity: 'slim'
});
// Returns: {
//   items: [
//     { workItemId, title, categoryName, stageName, estimatedCost, assignedUsers }
//   ],
//   index: [[id, title], ...],  // All items (not just current page)
//   total, offset, limit, hasMore
// }
```

**Token Savings:** ~73% reduction in response size

See [Slim Mode documentation](README.md#slim-mode) for details.

#### Troubleshooting

| Issue | Cause | Solution |
|-------|-------|----------|
| `total` doesn't match expected count | API returns page count, not global total | Use `hasMore` flag instead of `total` |
| More than 100 items requested but only 100 returned | API maximum page size enforced | Use auto-fetch mode or loop manually |
| Search returns warning about incomplete results | Hit 10,000 item safety limit | Add filters to narrow search scope |
| Duplicate items across pages | Concurrent modifications shifted offsets | Use auto-fetch mode or add filters |
| Out of memory on large queries | Too many items loaded at once | Use manual pagination with smaller pages |

---

## Error Handling

All tools use enhanced error handling with actionable suggestions.

### Error Types

1. **HacknPlanAPIError** - API returned error response
   - Status codes: 400, 401, 403, 404, 429, 500-599
   - Includes suggestion for resolution

2. **ValidationError** - Input validation failed
   - Lists all validation errors
   - Provides field-specific guidance

3. **EntityNotFoundError** - Entity (project, work item, etc.) not found
   - Suggests command to list available entities
   - Includes additional context

4. **AmbiguousMatchError** - Multiple entities match search term
   - Lists all matching entities
   - Suggests using exact name or ID

5. **ConfigurationError** - Missing required configuration
   - Explains what's missing
   - Suggests how to fix

### Retry Logic

All HTTP requests automatically retry on transient failures:
- **Rate limits (429)**: Exponential backoff, max 3 retries
- **Server errors (5xx)**: Exponential backoff, max 3 retries
- **Network errors**: Automatic retry with backoff
- **Backoff timing**: 1s → 2s → 4s (max 10s)

### Example Error Handling

```javascript
try {
  const result = await callTool('create_work_item', {
    projectId: 123456,
    title: 'My Task'
    // Missing required field: categoryId
  });
} catch (error) {
  if (error.name === 'ValidationError') {
    console.log('Validation failed:');
    // Output: categoryId is required

  } else if (error.name === 'EntityNotFoundError') {
    console.log(error.message);
    console.log('Suggestion:', error.suggestion);

  } else if (error.status === 429) {
    console.log('Rate limited. Request will retry automatically.');

  } else {
    console.error('Unexpected error:', error);
  }
}
```

---

## Best Practices

1. **Use Name Resolution**: Pass strings instead of numeric IDs for categories, importance levels, and tags
   ```javascript
   categoryId: 'programming'  // instead of 1
   importanceLevelId: 'high'  // instead of 2
   tagIds: ['backend', 'api'] // instead of [5, 8]
   ```

2. **Set Default Project**: Use `HACKNPLAN_DEFAULT_PROJECT` to avoid passing `projectId` repeatedly

3. **Use Workflow Shortcuts**: `start_task`, `complete_task`, `create_subtask` combine multiple operations

4. **Batch Operations**: Use batch tools for multiple related changes to reduce API calls

5. **Use Slim Variants**: For lists where you only need id/name, use `*_slim` tools to save tokens

6. **Leverage Pagination**: Use `offset`/`limit` for large datasets

7. **Cache Awareness**: Metadata is cached for 5 minutes. Clear cache if you need fresh data immediately

8. **Error Handling**: Always check for validation errors before API errors

9. **Dependencies**: Use `get_blockers` to identify what's blocking progress

10. **Time Tracking**: Log work sessions regularly with `log_work_session` or `complete_task`

---

**End of API Reference**

For issues, questions, or contributions:
- GitHub: https://github.com/ThomasVINADELLE/hnp-mcp
- HacknPlan API: https://app.hacknplan.com/api/v0/docs
