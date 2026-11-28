# Board & Sprint Management

**[← Back to Index](../INDEX.md)** | **[← Projects](projects.md)** | **[Next: Work Items →](work-items.md)**

---

Boards represent sprints or iterations in HacknPlan. Manage sprint planning, tracking, and burndown metrics.

## Table of Contents

1. [list_boards](#list_boards)
2. [get_board](#get_board)
3. [create_board](#create_board)
4. [update_board](#update_board)
5. [delete_board](#delete_board)
6. [close_board / reopen_board](#close_board--reopen_board)
7. [get_board_metrics](#get_board_metrics)

---

## list_boards

List all boards/sprints for a project.

**Parameters:**
- `projectId` (number, optional): Project ID
- `offset` (number, optional): Skip first N items
- `limit` (number, optional): Max items to return (default: 50, max: 200)
- `verbosity` (string, optional): Output level - `slim` or `full`

**Returns:** `{ items, total, offset, limit, hasMore, index? }`

**Pagination Note:** Client-side pagination (API limitation). Typical projects have <50 boards, so performance impact is minimal.

**Example:**
```javascript
const boards = await callTool('list_boards', {
  projectId: 123456,
  limit: 20
});

// Filter to active boards (no closing date)
const active = boards.items.filter(b => !b.closingDate);
console.log(`${active.length} active sprints`);
```

---

## get_board

Get detailed information about a specific board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** Board object with dates, status, and configuration

**Response Fields:**
- `boardId`: Board identifier
- `name`: Sprint name
- `description`: Sprint description
- `startDate`: Sprint start date (ISO 8601)
- `endDate`: Sprint end date (ISO 8601)
- `closingDate`: When sprint was closed (null if active)
- `createdAt`: Creation timestamp

**Example:**
```javascript
const board = await callTool('get_board', {
  projectId: 123456,
  boardId: 650299
});

const isActive = !board.closingDate;
const daysRemaining = Math.ceil(
  (new Date(board.endDate) - new Date()) / (1000 * 60 * 60 * 24)
);
```

---

## create_board

Create a new board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `name` (string, required): Board name
- `description` (string, optional): Board description
- `startDate` (string, optional): Start date (ISO 8601 format)
- `endDate` (string, optional): End date (ISO 8601 format)

**Returns:** Created board object

**Example:**
```javascript
const board = await callTool('create_board', {
  projectId: 123456,
  name: 'Sprint 3: Polish and Refinement',
  description: 'API improvements and testing',
  startDate: '2025-12-17T00:00:00Z',
  endDate: '2025-12-31T23:59:59Z'
});
```

**Best Practices:**
- Use descriptive names (sprint number + goal)
- Include version or milestone in description
- Set realistic date ranges (1-4 weeks typical)
- Create next sprint before current one ends

---

## update_board

Update board name, description, or dates.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID
- `name` (string, optional): New name
- `description` (string, optional): New description
- `startDate` (string, optional): New start date
- `endDate` (string, optional): New end date

**Returns:** Updated board object

**Example:**
```javascript
// Extend sprint deadline
await callTool('update_board', {
  projectId: 123456,
  boardId: 650299,
  endDate: '2026-01-07T23:59:59Z',
  description: 'Extended for final polish'
});
```

---

## delete_board

**⚠️ DESTRUCTIVE:** Delete a board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** `{ success: boolean }`

**Warning:**
- Permanently deletes the board
- Work items assigned to this board are **not deleted** (moved to backlog)
- Cannot be undone

**Recommended Alternative:** Use `close_board` to archive instead.

---

## close_board / reopen_board

Close or reopen a board/sprint.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** `{ success: boolean }`

**Example:**
```javascript
// Archive completed sprint
await callTool('close_board', {
  projectId: 123456,
  boardId: 650299
});

// Reopen for post-sprint fixes
await callTool('reopen_board', {
  projectId: 123456,
  boardId: 650299
});
```

**Behavior:**
- **Closed boards:** Hidden from `list_boards` by default
- **HacknPlan UI:** Appear in "Closed" section
- **Work items:** Remain accessible, but board not selectable for new items
- **Metrics:** Still queryable via `get_board_metrics`

---

## get_board_metrics

Get board/sprint burndown and progress metrics.

**Parameters:**
- `projectId` (number, optional): Project ID
- `boardId` (number, required): Board ID

**Returns:** Metrics object with burndown data

**Response Fields:**
- `totalWorkItems`: Total items in sprint
- `completedWorkItems`: Completed count
- `totalEstimate`: Sum of all estimates
- `completedEstimate`: Sum of completed estimates
- `burndownData`: Array of daily progress snapshots
- `velocity`: Average completion rate

**Example:**
```javascript
const metrics = await callTool('get_board_metrics', {
  projectId: 123456,
  boardId: 650299
});

console.log(`Sprint: ${metrics.completedWorkItems}/${metrics.totalWorkItems} tasks`);
console.log(`Effort: ${metrics.completedEstimate}/${metrics.totalEstimate} hours`);

// Calculate projected completion
const remainingHours = metrics.totalEstimate - metrics.completedEstimate;
const daysToComplete = remainingHours / metrics.velocity;
```

---

## Common Patterns

### Sprint Planning

```javascript
// Create new sprint with auto-generated dates
const nextMonday = new Date();
nextMonday.setDate(nextMonday.getDate() + ((1 + 7 - nextMonday.getDay()) % 7));

const twoWeeksLater = new Date(nextMonday);
twoWeeksLater.setDate(twoWeeksLater.getDate() + 14);

await callTool('create_board', {
  projectId: 123456,
  name: `Sprint ${currentSprintNumber + 1}`,
  startDate: nextMonday.toISOString(),
  endDate: twoWeeksLater.toISOString()
});
```

### Find Active Sprint

```javascript
const boards = await callTool('list_boards', { projectId: 123456 });
const now = new Date();

const activeSprint = boards.items.find(b =>
  new Date(b.startDate) <= now &&
  new Date(b.endDate) >= now &&
  !b.closingDate
);
```

### Sprint Rollover

```javascript
// Move incomplete items to next sprint
const currentBoard = 650299;
const nextBoard = 650300;

// Get incomplete items
const items = await callTool('list_work_items', {
  projectId: 123456,
  boardId: currentBoard
});

const incomplete = items.items.filter(item => !item.isCompleted);

// Move to next sprint
await callTool('update_work_items', {
  projectId: 123456,
  items: incomplete.map(item => ({
    workItemId: item.workItemId,
    boardId: nextBoard
  }))
});
```

---

**See Also:**
- [Work Items](work-items.md) - Managing sprint tasks
- [Sprint Progress](../advanced/workflow-shortcuts.md#get_sprint_progress) - Detailed sprint analytics
- [Sprint Summary](../advanced/batch-operations.md#get_sprint_summary) - Compressed sprint status
