# Workflow Shortcuts

**[← Back to Index](../INDEX.md)**

---

Convenience functions that combine multiple operations into single, powerful workflows.

## Table of Contents

1. [start_task](#start_task)
2. [complete_task](#complete_task)
3. [create_subtask](#create_subtask)
4. [log_work_session](#log_work_session)

---

## start_task

Move a task to "In Progress" stage with optional comment. **Automatically starts time tracking session** for auto-logging hours on completion.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number|string, required): Work item ID or name (supports name resolution!)
- `stageId` (number, optional): Override "In Progress" stage (auto-detects if not provided)
- `comment` (string, optional): Add comment when starting

**Returns:** `{ workItem, stage, success, comment?, timeTracking }`

### Automatic Time Tracking

- **Records session start** timestamp in `.cache/time-tracking.json`
- **Persists across restarts** - Cache survives server crashes
- **Auto-logs on completion** - When you call `complete_task` without `hoursWorked`, elapsed time is automatically calculated
- **4-hour limit** - Configurable via `MAX_AUTO_LOG_HOURS` environment variable

See [Automatic Time Tracking](../features/time-tracking.md) for comprehensive guide.

### Examples

**Start by ID:**
```javascript
await callTool('start_task', {
  projectId: 123456,
  workItemId: 42,
  comment: 'Starting work on authentication system'
});

// Response:
{
  workItem: { workItemId: 42, stageId: 2, ... },
  stage: { stageId: 2, name: "In Progress" },
  timeTracking: {
    started: true,
    startedAt: "2025-12-21T10:30:00Z"
  },
  success: true
}
```

**Start by name (name resolution):**
```javascript
await callTool('start_task', {
  workItemId: 'Implement OAuth2 authentication'
});
// ✅ Searches for work item by title, starts tracking
```

**Override stage:**
```javascript
await callTool('start_task', {
  workItemId: 42,
  stageId: 5,  // Custom "Active Development" stage
  comment: 'Starting implementation phase'
});
```

### Common Patterns

**Daily standup workflow:**
```javascript
// Check your current tasks
const myTasks = await callTool('get_my_current_tasks', {
  includeCompleted: false
});

// Start working on highest priority
await callTool('start_task', {
  workItemId: myTasks.items[0].workItemId,
  comment: 'Daily standup: Starting with top priority task'
});
```

**Resume after interruption:**
```javascript
// Restart the same task (resets timer)
await callTool('start_task', {
  workItemId: 42,
  comment: 'Resuming after meeting'
});
// Previous time tracking session is replaced
```

---

## complete_task

Complete a task in one call with optional time logging and comment. **Automatically calculates and logs elapsed time** if task was started with `start_task`.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number|string, required): Work item ID or name
- `moveToStage` (number, optional): Stage to move to (defaults to current stage)
- `hoursWorked` (number, optional): Hours to log (overrides auto-calculated time)
- `comment` (string, optional): Completion comment (supports markdown)

**Returns:** `{ workItem, success, workSession?, comment?, timeTracking }`

### Automatic Time Tracking

- **If started with `start_task`:** Elapsed time is automatically calculated and logged
- **If `hoursWorked` provided:** Manual value is used instead (no auto-calculation)
- **Maximum auto-log:** 4 hours (configurable via `MAX_AUTO_LOG_HOURS`)
- **Session exceeded:** If > 4 hours, must manually specify `hoursWorked`

### Examples

**Automatic time logging:**
```javascript
// Started 2.5 hours ago with start_task
await callTool('complete_task', {
  projectId: 123456,
  workItemId: 42,
  comment: '## Completed\n\nAll tests passing. Ready for deployment.'
});

// Response:
{
  workItem: { workItemId: 42, isCompleted: true, ... },
  workSession: {
    hours: 2.5,
    date: "2025-12-21"
  },
  timeTracking: {
    autoLogged: true,
    hours: 2.5,
    elapsedMs: 9000000,
    elapsedFormatted: "2h 30m"
  },
  success: true
}
// ✅ Automatically logged 2.5 hours
```

**Manual time override:**
```javascript
await callTool('complete_task', {
  projectId: 123456,
  workItemId: 42,
  hoursWorked: 8,  // Explicit hours, bypasses auto-tracking
  comment: '## Completed\n\nComplex refactoring session.'
});
// ✅ Logs exactly 8 hours
```

**Complete and move to stage:**
```javascript
await callTool('complete_task', {
  workItemId: 42,
  moveToStage: 4,  // "Done" stage
  comment: 'Feature complete and tested'
});
// ✅ Marks complete, moves to Done stage, auto-logs time
```

**Complete without time tracking:**
```javascript
// Never called start_task
await callTool('complete_task', {
  workItemId: 42,
  comment: 'Marked as complete for tracking purposes'
});
// ✅ Task completed, but NO hours logged (no active session)
```

### Common Patterns

**End-of-day workflow:**
```javascript
// Complete all in-progress tasks for the day
const myTasks = await callTool('get_my_current_tasks', {
  includeCompleted: false
});

for (const task of myTasks.items) {
  if (task.stageName === 'In Progress') {
    await callTool('complete_task', {
      workItemId: task.workItemId,
      comment: `End of day: ${new Date().toISOString().split('T')[0]}`
    });
    // Auto-logs hours for each task
  }
}
```

**Multi-day task tracking:**
```javascript
// Day 1: Work for 3 hours
await callTool('start_task', { workItemId: 123 });
// ... 3 hours later ...
await callTool('complete_task', { workItemId: 123 });  // Logs 3h

// Day 2: Work for 4 hours
await callTool('start_task', { workItemId: 123 });
// ... 4 hours later ...
await callTool('complete_task', { workItemId: 123 });  // Logs 4h

// Day 3: Final 2 hours, mark complete
await callTool('start_task', { workItemId: 123 });
// ... 2 hours later ...
await callTool('complete_task', {
  workItemId: 123,
  moveToStage: 4,  // Done
  comment: 'Feature fully implemented and tested'
});  // Logs 2h, marks complete
// Total: 9 hours logged across 3 days
```

---

## create_subtask

Create a subtask linked to a parent user story in a single call. Wraps `create_work_items` + `set_work_item_parent`.

**Parameters:**
- `projectId` (number, optional): Project ID
- `parentWorkItemId` (number, required): Parent user story ID
- `title` (string, required): Subtask title
- `categoryId` (number|string, required): Category ID or name
- `description` (string, optional): Description (markdown)
- `estimatedCost` (number, optional): Estimated hours/points
- `importanceLevelId` (number|string, optional): Priority ID or name
- `boardId` (number, optional): Board ID (inherits from parent if not specified)
- `assignedUserIds` (number[], optional): User IDs to assign
- `tagIds` (number[]|string[], optional): Tag IDs or names

**Returns:** Created subtask object with parent link

### Examples

**Basic subtask:**
```javascript
await callTool('create_subtask', {
  projectId: 123456,
  parentWorkItemId: 42,  // Parent user story
  title: 'Design database schema',
  categoryId: 'programming',
  estimatedCost: 4
});
```

**Subtask with full metadata:**
```javascript
await callTool('create_subtask', {
  parentWorkItemId: 100,  // "User Authentication" story
  title: 'Implement password hashing with bcrypt',
  categoryId: 'programming',
  description: `## Requirements
- Use bcrypt with salt rounds = 12
- Store hash in users.password_hash column
- Add unit tests for edge cases`,
  estimatedCost: 3,
  importanceLevelId: 'high',
  tagIds: ['security', 'backend'],
  assignedUserIds: [10]
});
```

**Auto-inherit board from parent:**
```javascript
// Parent story is in Sprint 3 (board 650299)
await callTool('create_subtask', {
  parentWorkItemId: 100,
  title: 'Write authentication tests',
  categoryId: 'programming'
  // boardId not specified → inherits 650299 from parent
});
```

### Common Patterns

**Break down user story:**
```javascript
const parentStoryId = 200;

const subtasks = [
  'Design API endpoints',
  'Implement backend logic',
  'Create frontend components',
  'Write integration tests',
  'Update documentation'
];

for (const title of subtasks) {
  await callTool('create_subtask', {
    parentWorkItemId: parentStoryId,
    title: title,
    categoryId: 'programming',
    estimatedCost: 4
  });
}
// Creates 5 linked subtasks under parent story
```

**Subtask hierarchy:**
```javascript
// Create parent story
const story = await callTool('create_work_items', {
  items: [{
    title: 'User Authentication System',
    categoryId: 'programming',
    estimatedCost: 20
  }]
});

const storyId = story.items[0].workItemId;

// Create subtasks
await callTool('create_subtask', {
  parentWorkItemId: storyId,
  title: 'Backend: OAuth2 integration',
  categoryId: 'programming',
  estimatedCost: 8,
  tagIds: ['backend', 'oauth']
});

await callTool('create_subtask', {
  parentWorkItemId: storyId,
  title: 'Frontend: Login UI',
  categoryId: 'design',
  estimatedCost: 6,
  tagIds: ['frontend', 'ui']
});

await callTool('create_subtask', {
  parentWorkItemId: storyId,
  title: 'Testing: E2E auth flow',
  categoryId: 'programming',
  estimatedCost: 6,
  tagIds: ['testing', 'e2e']
});
```

---

## log_work_session

Log time spent on a work item. For manual time tracking without automatic session tracking.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `hours` (number, required): Hours worked (must be > 0)
- `date` (string, optional): Date in ISO format (default: today)
- `description` (string, optional): Work session description

**Returns:** Work session object

### Examples

**Log time for today:**
```javascript
await callTool('log_work_session', {
  workItemId: 42,
  hours: 2.5,
  description: 'Implemented OAuth2 token refresh logic'
});
// ✅ Logged 2.5h for today
```

**Log time for past date:**
```javascript
await callTool('log_work_session', {
  workItemId: 42,
  hours: 4,
  date: '2025-12-20',
  description: 'Retrospective time entry for yesterday'
});
// ✅ Logged 4h for Dec 20
```

**Batch time logging:**
```javascript
// Use log_work_sessions (plural) for multiple items
await callTool('log_work_sessions', {
  sessions: [
    { workItemId: 42, hours: 2, description: 'Backend work' },
    { workItemId: 43, hours: 1.5, description: 'Code review' },
    { workItemId: 44, hours: 0.5, description: 'Bug fix' }
  ]
});
// ✅ Logged total 4h across 3 tasks
```

### When to Use

**Use `log_work_session` for:**
- ✅ Retrospective time logging (past work)
- ✅ Manual time entry when automatic tracking wasn't used
- ✅ Adjusting previously logged hours
- ✅ Logging time without changing task status

**Use `start_task` + `complete_task` for:**
- ✅ Real-time automatic time tracking
- ✅ Simple workflows (start → work → complete)
- ✅ Accurate hour calculation (no manual math)

---

## Best Practices

### 1. Consistent Workflow

**Recommended daily pattern:**
```javascript
// Morning: Start work
await start_task({ workItemId: 123 });

// Afternoon: Complete
await complete_task({
  workItemId: 123,
  comment: 'Daily progress update'
});
// ✅ Automatic time logging

// Next day: Resume
await start_task({ workItemId: 123 });
```

### 2. Use Comments Effectively

**Good comments:**
```javascript
await complete_task({
  workItemId: 42,
  comment: `## Progress
- ✅ Implemented OAuth2 flow
- ✅ Added unit tests (12 passing)
- ⏳ Integration tests pending

**Next:** Deploy to staging for QA testing`
});
```

### 3. Handle Interruptions

**Option A: Restart session (discards previous time)**
```javascript
await start_task({ workItemId: 123 });  // 10 AM
// Interrupted...
await start_task({ workItemId: 123 });  // 2 PM (resets timer)
await complete_task({ workItemId: 123 });  // 4 PM
// Logs: 2 hours (2 PM → 4 PM)
```

**Option B: Complete and restart (logs both sessions)**
```javascript
await start_task({ workItemId: 123 });  // 10 AM
await complete_task({ workItemId: 123 });  // 11 AM (logs 1h)
await start_task({ workItemId: 123 });  // 2 PM
await complete_task({ workItemId: 123 });  // 4 PM (logs 2h)
// Total: 3 hours logged
```

### 4. Subtask Organization

**Use subtasks for:**
- ✅ Breaking down large user stories
- ✅ Assigning specific pieces to different team members
- ✅ Tracking progress on complex features
- ✅ Maintaining clear parent-child relationships

**Example:**
```
User Story: "Implement Search Feature" (20h estimate)
├─ Subtask: "Design search API" (4h) → Backend dev
├─ Subtask: "Index documents for search" (6h) → Backend dev
├─ Subtask: "Create search UI components" (5h) → Frontend dev
└─ Subtask: "Write search integration tests" (5h) → QA engineer
```

---

**See Also:**
- [Automatic Time Tracking](../features/time-tracking.md) - Comprehensive time tracking guide
- [Work Items](../core-api/work-items.md) - Full work item API reference
- [Array-Based API](../features/array-api.md) - Batch operations guide
