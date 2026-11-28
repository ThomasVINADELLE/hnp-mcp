# Caching & Performance

**[← Back to Index](../INDEX.md)**

---

Understanding the caching system for optimal performance and reduced API calls.

## Overview

The HacknPlan MCP server implements a multi-layer caching system:
- **LRU Cache** - 1000-entry in-memory cache with 5-minute TTL
- **Persistent Caches** - Time tracking, deletion recovery
- **Automatic Invalidation** - Write operations clear relevant cache entries

**Impact:** Reduces API calls by ~80% for typical workflows.

---

## Cache Architecture

### 1. LRU Cache (In-Memory)

**Capacity:** 1000 entries
**TTL:** 5 minutes
**Eviction:** Least Recently Used (LRU)

**What's Cached:**
- ✅ All GET requests (`list_*`, `get_*`)
- ✅ Project metadata (stages, categories, tags, users)
- ✅ Work item queries
- ✅ Board and milestone data

**What's NOT Cached:**
- ❌ Write operations (create, update, delete)
- ❌ Search results (too dynamic)
- ❌ Time-sensitive data

**Example:**
```javascript
// First call - hits API
const tasks1 = await callTool('list_work_items', { projectId: 123456 });
// Response time: ~500ms

// Second call (within 5 min) - hits cache
const tasks2 = await callTool('list_work_items', { projectId: 123456 });
// Response time: ~10ms (50x faster!)
```

---

### 2. Persistent Caches

**Time Tracking Cache:**
- **Location:** `.cache/time-tracking.json`
- **Capacity:** 500 entries (configurable)
- **TTL:** 7 days (active), 30 days (completed)
- **Purpose:** Track work sessions across server restarts

See [Automatic Time Tracking](../features/time-tracking.md) for details.

**Deletion Recovery Cache:**
- **Location:** `.cache/deletion-backup.json`
- **Capacity:** 1000 entries (configurable)
- **TTL:** 30 days
- **Purpose:** Enable recovery of deleted work items

See [Deletion Safety](../features/deletion-safety.md) for details.

---

## Cache Invalidation

### Automatic Invalidation

Write operations automatically invalidate relevant cache entries:

```javascript
// Update work item
await callTool('update_work_items', {
  items: [{ workItemId: 123, stageId: 2 }]
});
// Invalidates:
// - /projects/123456/workitems
// - /projects/123456/workitems/123
// - /projects/123456/boards/650299/workitems (if board changed)
```

**Invalidation Patterns:**
| Operation | Invalidated Cache Keys |
|-----------|----------------------|
| Create work item | `/projects/{id}/workitems`, `/projects/{id}/boards/{boardId}/workitems` |
| Update work item | `/projects/{id}/workitems`, `/projects/{id}/workitems/{itemId}` |
| Delete work item | `/projects/{id}/workitems`, related board caches |
| Create tag | `/projects/{id}/tags` |
| Update metadata | `/projects/{id}/{metadataType}` |

---

### Manual Cache Management

**Clear all cache:**
```javascript
await callTool('clear_cache', {});
// Clears entire LRU cache
```

**Clear by pattern:**
```javascript
// Clear project-specific cache
await callTool('clear_cache', {
  pattern: '/projects/123456'
});

// Clear only work items
await callTool('clear_cache', {
  pattern: '/workitems'
});
```

**When to manually clear:**
- After bulk external changes (via HacknPlan UI)
- When cache seems stale
- Testing/debugging scenarios

---

## Performance Optimization

### 1. Use Slim Mode

Reduce response sizes by 60% with slim output:

```bash
# Environment variable
HACKNPLAN_OUTPUT_VERBOSITY=slim
```

```javascript
// Per-request override
const tasks = await callTool('list_work_items', {
  projectId: 123456,
  verbosity: 'slim'  // Minimal fields + index
});
```

See [Slim Mode Guide](../features/slim-mode.md) for details.

---

### 2. Batch Related Operations

**❌ Bad - Multiple API calls:**
```javascript
for (const id of [123, 124, 125]) {
  await callTool('update_work_items', {
    items: [{ workItemId: id, stageId: 2 }]
  });
}
// 3 API calls, 3 cache invalidations
```

**✅ Good - Single API call:**
```javascript
await callTool('update_work_items', {
  items: [
    { workItemId: 123, stageId: 2 },
    { workItemId: 124, stageId: 2 },
    { workItemId: 125, stageId: 2 }
  ]
});
// 1 API call, 1 cache invalidation
```

---

### 3. Cache Metadata Locally

**Load once, use repeatedly:**
```javascript
// Load on startup
const metadata = {
  stages: await callTool('list_stages', { projectId }),
  categories: await callTool('list_categories', { projectId }),
  tags: await callTool('list_tags', { projectId }),
  users: await callTool('list_users', { projectId })
};

// Use cached data
const stageMap = Object.fromEntries(
  metadata.stages.items.map(s => [s.name, s.stageId])
);

const inProgressId = stageMap['In Progress'];
// No API call needed!
```

---

### 4. Leverage Cache TTL

**Avoid redundant queries within 5 minutes:**
```javascript
// First query
const tasks = await callTool('list_work_items', { projectId: 123456 });
// API call: ~500ms

// Do some work...

// Query again (within 5 min)
const updated = await callTool('list_work_items', { projectId: 123456 });
// Cache hit: ~10ms
```

---

## Pagination Performance

**HacknPlan API Limitation:** No true server-side pagination for work items.

**MCP Workaround:** Client-side pagination with caching:
1. First request fetches all items (cached for 5 min)
2. Subsequent page requests use cached data
3. Dramatically faster pagination within TTL window

**Example:**
```javascript
// Page 1 - fetches all items, caches result
const page1 = await callTool('list_work_items', {
  projectId: 123456,
  limit: 50,
  offset: 0
});
// API call: ~800ms (131 items fetched)

// Page 2 - uses cached data
const page2 = await callTool('list_work_items', {
  projectId: 123456,
  limit: 50,
  offset: 50
});
// Cache hit: ~5ms

// Page 3 - still cached
const page3 = await callTool('list_work_items', {
  projectId: 123456,
  limit: 50,
  offset: 100
});
// Cache hit: ~5ms
```

See [Pagination Limitations](../reference/common-patterns.md#pagination) for details.

---

## Monitoring Cache Performance

### Check Cache Stats

```javascript
// Not directly exposed, but observable via timing
const start = Date.now();
const result = await callTool('list_work_items', { projectId: 123456 });
const elapsed = Date.now() - start;

if (elapsed < 50) {
  console.log('Cache hit (fast response)');
} else {
  console.log('Cache miss or API call');
}
```

### Cache Health Indicators

**Good cache performance:**
- ✅ Repeated queries <50ms
- ✅ Metadata queries <20ms
- ✅ No cache invalidation loops

**Poor cache performance:**
- ❌ All queries >500ms (cache disabled?)
- ❌ Frequent invalidations (excessive writes)
- ❌ Memory issues (cache too large?)

---

## Best Practices

### 1. Design for Cache-Friendly Workflows

**✅ Good - Query once, process locally:**
```javascript
const allTasks = await callTool('list_work_items', { projectId });

// Client-side filtering (no API calls)
const highPriority = allTasks.items.filter(t => t.importanceLevelId === 1);
const inProgress = allTasks.items.filter(t => t.stageId === 2);
const myTasks = allTasks.items.filter(t => t.assignedUserIds.includes(myUserId));
```

**❌ Bad - Separate queries:**
```javascript
const highPriority = await callTool('search_work_items', { importanceLevels: ['urgent'] });
const inProgress = await callTool('search_work_items', { stageId: 2 });
const myTasks = await callTool('search_work_items', { assignedUserId: myUserId });
// 3 API calls!
```

---

### 2. Minimize Cache Invalidation

**Group related writes:**
```javascript
// ❌ Bad - invalidates cache 3 times
await callTool('update_work_items', { items: [{ workItemId: 123, stageId: 2 }] });
await callTool('update_work_items', { items: [{ workItemId: 124, stageId: 2 }] });
await callTool('update_work_items', { items: [{ workItemId: 125, stageId: 2 }] });

// ✅ Good - invalidates once
await callTool('update_work_items', {
  items: [
    { workItemId: 123, stageId: 2 },
    { workItemId: 124, stageId: 2 },
    { workItemId: 125, stageId: 2 }
  ]
});
```

---

### 3. Refresh Stale Data

**After external changes:**
```javascript
// User makes changes in HacknPlan UI

// Clear cache to fetch fresh data
await callTool('clear_cache', { pattern: '/projects/123456' });

// Next query gets fresh data
const fresh = await callTool('list_work_items', { projectId: 123456 });
```

---

## Troubleshooting

### Cache Not Working

**Symptoms:** All requests slow (~500ms+)

**Causes:**
1. Server restarted (cache cleared)
2. Different parameters (cache key mismatch)
3. TTL expired (>5 minutes since last query)

**Solution:** Normal behavior - first request after restart/TTL will be slow.

---

### Stale Cache Data

**Symptoms:** Changes not reflected in queries

**Cause:** Cache invalidation missed or external changes

**Solution:**
```javascript
await callTool('clear_cache', {});
const fresh = await callTool('list_work_items', { projectId });
```

---

### Memory Issues

**Symptoms:** Server slow or crashing

**Cause:** Cache too large (>1000 entries with large payloads)

**Solution:** Cache automatically evicts via LRU. Check for memory leaks elsewhere.

---

**See Also:**
- [Slim Mode](../features/slim-mode.md) - Reduce response sizes
- [Batch Operations](batch-operations.md) - Efficient multi-item operations
- [Best Practices](../reference/best-practices.md) - Performance tips
