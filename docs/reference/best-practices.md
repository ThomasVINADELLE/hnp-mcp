# Best Practices

**[← Back to Index](../INDEX.md)**

---

Recommendations for optimal use of the HacknPlan MCP server.

## Quick Reference

1. **[Use Name Resolution](#1-use-name-resolution)** - Strings instead of numeric IDs
2. **[Set Default Project](#2-set-default-project)** - Avoid passing projectId repeatedly
3. **[Use Workflow Shortcuts](#3-use-workflow-shortcuts)** - Combine multiple operations
4. **[Batch Operations](#4-batch-operations)** - Reduce API calls
5. **[Use Slim Variants](#5-use-slim-variants)** - Save tokens
6. **[Leverage Caching](#6-leverage-caching)** - Performance optimization
7. **[Handle Errors](#7-handle-errors)** - Graceful degradation
8. **[Track Dependencies](#8-track-dependencies)** - Identify blockers
9. **[Log Time Regularly](#9-log-time-regularly)** - Accurate time tracking
10. **[Validate Inputs](#10-validate-inputs)** - Prevent errors

---

## 1. Use Name Resolution

**❌ Bad - Magic numbers:**
```javascript
await callTool('create_work_items', {
  items: [{
    title: 'Fix bug',
    categoryId: 5,              // What is 5?
    importanceLevelId: 1,       // What is 1?
    tagIds: [8, 12, 15]         // What are these?
  }]
});
```

**✅ Good - Readable names:**
```javascript
await callTool('create_work_items', {
  items: [{
    title: 'Fix bug',
    categoryId: 'bug',          // Clear!
    importanceLevelId: 'urgent', // Clear!
    tagIds: ['backend', 'security', 'critical']  // Clear!
  }]
});
```

**Supported name resolution:**
- Categories: `'programming'`, `'design'`, `'writing'`, `'ideas'`, `'bug'`
- Importance: `'urgent'`, `'high'`, `'normal'`, `'low'`
- Tags: Any tag name (auto-creates if doesn't exist in `update_work_items`)

---

## 2. Set Default Project

**❌ Bad - Repetitive:**
```javascript
await callTool('list_work_items', { projectId: 123456 });
await callTool('create_work_items', { projectId: 123456, items: [...] });
await callTool('get_board', { projectId: 123456, boardId: 650299 });
```

**✅ Good - Use default:**
```bash
# Environment variable
export HACKNPLAN_DEFAULT_PROJECT=123456

# Or .mcp.json in working directory
echo '{"HACKNPLAN_DEFAULT_PROJECT": 123456}' > .mcp.json
```

```javascript
// No projectId needed!
await callTool('list_work_items', {});
await callTool('create_work_items', { items: [...] });
await callTool('get_board', { boardId: 650299 });
```

---

## 3. Use Workflow Shortcuts

**❌ Bad - Multiple operations:**
```javascript
// Start task manually
await callTool('update_work_items', {
  items: [{ workItemId: 123, stageId: 2 }]
});

// Add comment separately
await callTool('add_comments', {
  comments: [{ workItemId: 123, text: 'Started work' }]
});

// Track time manually
const startTime = Date.now();
// ... work ...
const elapsed = (Date.now() - startTime) / 3600000;

// Log time separately
await callTool('log_work_sessions', {
  sessions: [{ workItemId: 123, hours: elapsed }]
});

// Mark complete separately
await callTool('update_work_items', {
  items: [{ workItemId: 123, isCompleted: true }]
});
```

**✅ Good - Use shortcuts:**
```javascript
// Start with automatic time tracking
await callTool('start_task', {
  workItemId: 123,
  comment: 'Started work'
});

// ... work ...

// Complete with auto-logged time
await callTool('complete_task', {
  workItemId: 123,
  comment: 'Completed'
});
// ✅ 4 operations → 2 operations, automatic time tracking
```

**Available shortcuts:**
- `start_task` - Move to "In Progress" + start time tracking
- `complete_task` - Mark complete + log time + add comment
- `create_subtask` - Create + link to parent + inherit board

---

## 4. Batch Operations

**❌ Bad - Loop API calls:**
```javascript
for (const id of [123, 124, 125, 126, 127]) {
  await callTool('update_work_items', {
    items: [{ workItemId: id, stageId: 3 }]
  });
}
// 5 API calls, slow
```

**✅ Good - Single batch call:**
```javascript
await callTool('update_work_items', {
  items: [123, 124, 125, 126, 127].map(id => ({
    workItemId: id,
    stageId: 3
  }))
});
// 1 API call, fast
```

**Batch-capable tools:**
- `create_work_items` (1-100 items)
- `update_work_items` (1-100 items)
- `delete_work_items` (1-100 items)
- `add_comments` (1-100 comments)
- `create_boards` (1-100 boards)
- `log_work_sessions` (1-100 sessions)

---

## 5. Use Slim Variants

**❌ Bad - Full output for simple lookup:**
```javascript
const tasks = await callTool('list_work_items', {
  projectId: 123456
});
// Returns complete objects with all fields (~45K tokens)

const targetId = tasks.items.find(t => t.title.includes('OAuth')).workItemId;
```

**✅ Good - Slim output with index:**
```javascript
const tasks = await callTool('list_work_items', {
  projectId: 123456,
  verbosity: 'slim'
});
// Returns minimal fields + index (~15K tokens, 67% savings)

const targetId = tasks.index.find(([id, title]) =>
  title.includes('OAuth')
)?.[0];
```

**When to use slim:**
- ✅ Large result sets (>50 items)
- ✅ ID lookup operations
- ✅ Filtering/searching client-side
- ✅ Displaying lists (not details)

**When to use full:**
- ✅ Small result sets (<10 items)
- ✅ Need all fields immediately
- ✅ Single-item queries

---

## 6. Leverage Caching

**❌ Bad - Redundant queries:**
```javascript
// Query 1
const tasks1 = await callTool('list_work_items', { projectId: 123456 });

// ... do some work ...

// Query 2 (same data!)
const tasks2 = await callTool('list_work_items', { projectId: 123456 });
```

**✅ Good - Cache locally:**
```javascript
// Query once
const tasks = await callTool('list_work_items', { projectId: 123456 });

// Cache client-side
const taskCache = {
  data: tasks,
  timestamp: Date.now(),
  ttl: 5 * 60 * 1000  // 5 minutes
};

// Reuse cached data
function getTasks() {
  if (Date.now() - taskCache.timestamp < taskCache.ttl) {
    return taskCache.data;  // Use cache
  }

  // Refresh if expired
  return callTool('list_work_items', { projectId: 123456 });
}
```

**Server-side caching:**
- ✅ Automatic 5-minute cache for all GET requests
- ✅ Transparent - no configuration needed
- ✅ Invalidated on write operations

See [Caching Guide](../advanced/caching.md) for details.

---

## 7. Handle Errors

**❌ Bad - Unhandled errors:**
```javascript
const result = await callTool('get_work_item', { workItemId: 99999 });
// Crashes if item doesn't exist
```

**✅ Good - Graceful degradation:**
```javascript
try {
  const result = await callTool('get_work_item', { workItemId: 99999 });
  return result;

} catch (error) {
  if (error.status === 404) {
    console.log('Work item not found (may be deleted)');
    return null;
  }

  throw error;  // Re-throw other errors
}
```

**Best practices:**
- Always use try-catch for API calls
- Check error types/status codes
- Provide fallback behavior
- Log errors for debugging

See [Error Handling Guide](error-handling.md) for patterns.

---

## 8. Track Dependencies

**❌ Bad - Manual dependency tracking:**
```javascript
// Comment-based tracking (fragile)
const task = {
  title: 'Deploy to production',
  description: 'Blocked by: #123, #124, #125'  // Manual, error-prone
};
```

**✅ Good - Use dependency API:**
```javascript
// Create explicit dependencies
await callTool('add_work_item_dependency', {
  successorId: 200,   // Deploy to production
  predecessorId: 123  // Pass all tests
});

// Query blockers programmatically
const blockers = await callTool('get_blockers', {
  workItemId: 200,
  includeIndirect: true
});

// Automated critical path analysis
console.log('Critical path:');
blockers.chain.forEach(step => {
  console.log(`  - ${step.title}`);
});
```

**Benefits:**
- Automatic blocker detection
- Critical path analysis
- Transitive dependency tracking
- Prevents circular dependencies

---

## 9. Log Time Regularly

**❌ Bad - Retrospective time logging:**
```javascript
// End of week: guess hours spent
await callTool('log_work_sessions', {
  sessions: [
    { workItemId: 123, hours: 8, date: '2025-12-18' },  // Guess
    { workItemId: 124, hours: 6, date: '2025-12-19' },  // Guess
    { workItemId: 125, hours: 4, date: '2025-12-20' }   // Guess
  ]
});
```

**✅ Good - Automatic tracking:**
```javascript
// Daily: use automatic time tracking
await callTool('start_task', { workItemId: 123 });
// ... work for 3 hours ...
await callTool('complete_task', { workItemId: 123 });
// ✅ Automatically logged 3h (accurate)
```

**Best practices:**
- Use `start_task` + `complete_task` for automatic tracking
- Complete tasks daily for accurate per-day logs
- Manual `hoursWorked` only when needed (>4h sessions)
- Never guess hours - use automatic tracking

See [Time Tracking Guide](../features/time-tracking.md).

---

## 10. Validate Inputs

**❌ Bad - No validation:**
```javascript
// User input directly to API
await callTool('create_work_items', {
  items: [userInput]  // May be invalid!
});
```

**✅ Good - Validate first:**
```javascript
function validateWorkItem(item) {
  const errors = [];

  if (!item.title || item.title.length === 0) {
    errors.push('title is required');
  }

  if (!item.categoryId) {
    errors.push('categoryId is required');
  }

  if (item.estimatedCost && item.estimatedCost < 0) {
    errors.push('estimatedCost must be positive');
  }

  return errors;
}

// Validate before API call
const errors = validateWorkItem(userInput);
if (errors.length > 0) {
  console.error('Validation errors:', errors);
  return;  // Don't call API
}

// Only call API if valid
await callTool('create_work_items', {
  items: [userInput]
});
```

---

## Performance Optimization

### Combine Related Queries

**❌ Bad:**
```javascript
const projects = await callTool('list_projects', {});
const stages = await callTool('list_stages', { projectId });
const categories = await callTool('list_categories', { projectId });
const tags = await callTool('list_tags', { projectId });
// 4 sequential API calls
```

**✅ Good:**
```javascript
// Parallel queries
const [projects, stages, categories, tags] = await Promise.all([
  callTool('list_projects', {}),
  callTool('list_stages', { projectId }),
  callTool('list_categories', { projectId }),
  callTool('list_tags', { projectId })
]);
// 4 parallel API calls (4x faster)
```

---

### Filter Client-Side

**❌ Bad:**
```javascript
const programming = await callTool('search_work_items', { categories: ['programming'] });
const design = await callTool('search_work_items', { categories: ['design'] });
const bugs = await callTool('search_work_items', { categories: ['bug'] });
// 3 API calls
```

**✅ Good:**
```javascript
const all = await callTool('list_work_items', {});
// 1 API call, then filter locally:

const programming = all.items.filter(t => t.categoryName === 'Programming');
const design = all.items.filter(t => t.categoryName === 'Design');
const bugs = all.items.filter(t => t.categoryName === 'Bug');
```

---

## Security

### API Key Protection

**❌ Bad:**
```bash
# Exposed in command line (visible in ps/top)
node server.js --api-key=sk_hacknplan_abc123...
```

**✅ Good:**
```bash
# Environment variable (not visible in process list)
export HACKNPLAN_API_KEY=sk_hacknplan_abc123...
node server.js
```

**Best practices:**
- ✅ Use environment variables
- ✅ Never commit API keys to git
- ✅ Use `.env` files (gitignored)
- ✅ Rotate keys periodically

---

### Deletion Safety

**❌ Bad:**
```javascript
// Direct deletion without review
await callTool('delete_work_items', { workItemIds: oldTasks });
```

**✅ Good:**
```javascript
// Stage, review, confirm
const staged = await callTool('delete_work_items', {
  workItemIds: oldTasks
});

console.log('Review items to delete:');
staged.preview.samples.forEach(item => {
  console.log(`  - ${item.title} (${item.status})`);
});

// User confirms (in real app)
const confirmed = await getUserConfirmation();

if (confirmed) {
  await callTool('confirm_deletion', {
    confirmationToken: staged.confirmationToken,
    acknowledged: 'DELETE'
  });
}
```

See [Deletion Safety Guide](../features/deletion-safety.md).

---

## Documentation

### Use Markdown in Descriptions

**❌ Bad:**
```javascript
description: 'Requirements: OAuth2 GitHub and Google. Testing: Unit tests and E2E tests.'
```

**✅ Good:**
```javascript
description: `## Requirements
- OAuth2 support (GitHub + Google)
- JWT token handling
- Refresh token flow

## Testing
- Unit tests for auth logic
- E2E tests for full flow

## Acceptance Criteria
- [x] GitHub login works
- [x] Google login works
- [ ] Token refresh implemented`
```

**Benefits:**
- ✅ Rendered nicely in HacknPlan UI
- ✅ Structured and scannable
- ✅ Supports checklists, links, code blocks

---

**See Also:**
- [Common Patterns](common-patterns.md) - Real-world recipes
- [Error Handling](error-handling.md) - Error prevention
- [Caching Guide](../advanced/caching.md) - Performance optimization
- [Time Tracking](../features/time-tracking.md) - Automatic time logging
