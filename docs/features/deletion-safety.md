# Deletion Safety & Recovery

**[← Back to Index](../INDEX.md)**

---

**Version 7.2.0** provides complete deletion recovery with persistent cache, crash resilience, and configurable safety modes.

## Table of Contents

1. [Overview](#overview)
2. [Safety Modes](#safety-modes)
3. [Recovery Tools](#recovery-tools)
4. [Cache Management](#cache-management)
5. [Workflows](#workflows)
6. [Best Practices](#best-practices)

---

## Overview

All work item deletions are automatically stored in a recovery cache for 30 days, enabling:

- **Undo accidental deletions** - Restore items with full metadata
- **Crash resilience** - Items stored BEFORE deletion
- **Persistent cache** - Survives server restarts
- **Configurable safety** - Choose between default or strict mode

**Key Features:**
- ✅ Automatic recovery cache for ALL deletions
- ✅ 30-day retention window
- ✅ Persistent storage (`.cache/deletion-backup.json`)
- ✅ LRU eviction (1000 entries default)
- ✅ Export/import for backup and migration
- ✅ Two safety modes: default (convenient) or strict (enforced 2-step)

---

## Safety Modes

### Default Mode: Recovery Enabled (Recommended)

**Configuration:** No environment variable needed (default)

**Behavior:**
- ✅ `delete_work_items` works directly
- ✅ Items automatically stored in recovery cache
- ✅ Can recover up to 30 days later
- ✅ `batch_delete_work_items` + `confirm_deletion` also available

**Example:**
```javascript
// Single delete with automatic recovery
await callTool('delete_work_items', {
  projectId: 123456,
  workItemIds: [123]
});

// Later, if needed (up to 30 days):
await callTool('recover_deleted_items', {
  projectId: 123456,
  workItemIds: [123]
});
```

**Batch Delete with Confirmation:**
```javascript
// Stage deletion
const staged = await callTool('batch_delete_work_items', {
  projectId: 123456,
  workItemIds: [124, 125, 126]
});

// Review staged items, then confirm
await callTool('confirm_deletion', {
  confirmationToken: staged.confirmationToken,
  acknowledged: "DELETE"
});
```

---

### Strict Mode: 2-Step Required

**Configuration:**
```bash
# In ~/.claude.json
{
  "mcpServers": {
    "hacknplan": {
      "env": {
        "HACKNPLAN_REQUIRE_DELETE_CONFIRMATION": "true"
      }
    }
  }
}
```

**Behavior:**
- ❌ `delete_work_items` throws error (requires 2-step flow)
- ✅ MUST use `batch_delete_work_items` + `confirm_deletion`
- ✅ Applies to ALL deletions (even single items)
- ✅ All deletions still recoverable

**Example:**
```javascript
// Even for 1 item, must use 2-step flow
const staged = await callTool('batch_delete_work_items', {
  projectId: 123456,
  workItemIds: [123]  // Single item
});

// Explicit confirmation required
await callTool('confirm_deletion', {
  confirmationToken: staged.confirmationToken,
  acknowledged: "DELETE"
});
```

**Use Strict Mode When:**
- Managing critical projects with no room for mistakes
- Multiple users share the MCP server
- Compliance requires audit trails for deletions
- Training new team members

---

## Recovery Tools

### recover_deleted_items

Restore deleted work items from recovery cache. Creates new work items (cannot restore original IDs).

**Parameters:**
- `workItemIds` (number[], required): Original IDs to recover
- `projectId` (number, optional): Project ID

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

**Recovery Behavior:**
- ✅ Creates new work item with fresh ID
- ✅ Preserves all metadata (title, description, tags, estimates)
- ✅ Adds recovery note to description with original ID and timestamp
- ✅ Preserves category, importance, assignments, tags
- ❌ Cannot restore original ID (HacknPlan API limitation)
- ❌ Parent/child relationships not restored (manual re-linking needed)

**Error Cases:**
| Error | Meaning |
|-------|---------|
| `not_in_cache` | Item not found in recovery cache (expired or never deleted) |
| `already_recovered` | Item was already recovered on [timestamp] |
| `item_locked` | Item is currently being deleted (try again in a moment) |
| `api_error` | Failed to create work item via HacknPlan API |

**Example:**
```javascript
const result = await callTool('recover_deleted_items', {
  projectId: 123456,
  workItemIds: [123, 124, 125]
});

console.log(`Recovered ${result.recovered} items, ${result.failed} failed`);

result.results.forEach(r => {
  if (r.success) {
    console.log(`✅ ${r.originalId} → ${r.newId}`);
  } else {
    console.log(`❌ ${r.originalId}: ${r.error}`);
  }
});
```

---

## Cache Management

### get_deletion_cache_stats

View recovery cache statistics and health.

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

**Use Cases:**
- Check cache health before major deletions
- Monitor capacity utilization
- Audit deletion activity by project
- Identify items stuck in `pending_deletion` state

**Example:**
```javascript
const stats = await callTool('get_deletion_cache_stats', {
  projectId: 123456
});

if (stats.utilizationPercent > 80) {
  console.warn('Cache nearly full - consider exporting or clearing old entries');
}

if (stats.pendingDeletions > 0) {
  console.warn(`${stats.pendingDeletions} items stuck in pending state`);
}
```

---

### export_deletion_cache

Export recovery cache to JSON file for backup or migration.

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
```javascript
// Full cache backup
await callTool('export_deletion_cache', {
  filePath: 'C:\\backups\\recovery-2025-12-21.json'
});

// Project-specific backup
await callTool('export_deletion_cache', {
  filePath: 'C:\\backups\\project-123456-backup.json',
  projectId: 123456
});
```

**Backup Strategy:**
```javascript
// Monthly backups before clearing old entries
const timestamp = new Date().toISOString().split('T')[0];
await callTool('export_deletion_cache', {
  filePath: `C:\\backups\\recovery-${timestamp}.json`
});
```

---

### import_deletion_cache

Import recovery cache from JSON file. Supports merge or replace modes.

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

**Modes:**
- **merge**: Add to existing cache (duplicates use most recent)
- **replace**: Clear cache first, then import

**Example:**
```javascript
// Merge mode: add to existing cache
await callTool('import_deletion_cache', {
  filePath: 'C:\\backups\\recovery-2025-12-18.json',
  mode: 'merge'
});

// Replace mode: restore from backup
await callTool('import_deletion_cache', {
  filePath: 'C:\\backups\\recovery-2025-12-18.json',
  mode: 'replace'
});
```

**Migration Workflow:**
```javascript
// 1. Export from old server
await callTool('export_deletion_cache', {
  filePath: 'C:\\migration\\cache-export.json'
});

// 2. Copy file to new server

// 3. Import on new server
await callTool('import_deletion_cache', {
  filePath: 'C:\\migration\\cache-export.json',
  mode: 'replace'
});
```

---

### clear_deletion_cache

Clear recovery cache entries. **DANGEROUS** - removes recovery capability.

**Parameters:**
- `acknowledged` (string, required): Must be `"CLEAR"` to proceed
- `projectId` (number, optional): Only clear entries for this project

**Returns:**
```json
{
  "status": "cleared" | "cancelled",
  "entriesRemoved": 150,
  "message": "Cleared all 150 entries"
}
```

**⚠️ Warning:** This permanently removes recovery capability. Always export first!

**Example:**
```javascript
// Export before clearing (CRITICAL!)
await callTool('export_deletion_cache', {
  filePath: 'C:\\backups\\pre-clear-backup.json'
});

// Clear entire cache
await callTool('clear_deletion_cache', {
  acknowledged: "CLEAR"
});

// Or clear specific project only
await callTool('clear_deletion_cache', {
  acknowledged: "CLEAR",
  projectId: 123456
});
```

---

## Workflows

### Accidental Deletion Recovery

```javascript
// 1. Accidentally deleted important tasks
await callTool('delete_work_items', {
  projectId: 123456,
  workItemIds: [100, 101, 102]
});

// 2. Realize mistake immediately
const result = await callTool('recover_deleted_items', {
  projectId: 123456,
  workItemIds: [100, 101, 102]
});

// 3. Tasks restored with new IDs
result.results.forEach(r => {
  console.log(`Original #${r.originalId} → New #${r.newId}`);
});
```

---

### Bulk Cleanup with Safety Net

```javascript
// 1. Export cache as backup
await callTool('export_deletion_cache', {
  filePath: 'C:\\backups\\before-cleanup.json'
});

// 2. Find completed old tasks
const oldTasks = await callTool('search_work_items', {
  projectId: 123456,
  isCompleted: true,
  boardId: 650200  // Old sprint
});

// 3. Stage deletion for review
const staged = await callTool('batch_delete_work_items', {
  projectId: 123456,
  workItemIds: oldTasks.items.map(t => t.workItemId)
});

console.log(`Staging ${staged.staged.length} items for deletion`);
staged.staged.forEach(item => {
  console.log(`- ${item.title}`);
});

// 4. Review list, then confirm
await callTool('confirm_deletion', {
  confirmationToken: staged.confirmationToken,
  acknowledged: "DELETE"
});

// 5. If mistake, recover immediately
// await recover_deleted_items({ workItemIds: [...] });
```

---

### Regular Cache Maintenance

```javascript
// Monthly maintenance script

// 1. Check cache health
const stats = await callTool('get_deletion_cache_stats');

console.log(`Cache: ${stats.utilizationPercent}% full`);
console.log(`Oldest entry: ${stats.oldestEntry}`);

// 2. Export monthly backup
const date = new Date().toISOString().split('T')[0];
await callTool('export_deletion_cache', {
  filePath: `C:\\backups\\monthly-${date}.json`
});

// 3. Clear entries older than 60 days (if needed)
// Manual implementation: export, filter JSON, re-import
```

---

## Best Practices

### When to Use Each Mode

**Default Mode:**
- ✅ Single-user development
- ✅ Trusted team members
- ✅ Need quick iteration
- ✅ Rely on 30-day safety net

**Strict Mode:**
- ✅ Production project management
- ✅ Multiple untrained users
- ✅ Compliance requirements
- ✅ No tolerance for accidents

### Cache Sizing

```bash
# Small projects (<1000 tasks total)
HACKNPLAN_DELETION_CACHE_SIZE=500

# Medium projects (1000-5000 tasks)
HACKNPLAN_DELETION_CACHE_SIZE=1000  # Default

# Large projects (>5000 tasks)
HACKNPLAN_DELETION_CACHE_SIZE=2000
```

**Capacity Planning:**
- Monitor `utilizationPercent` via `get_deletion_cache_stats`
- Export old entries before hitting capacity
- LRU eviction: oldest entries removed first when full

### Backup Strategy

```javascript
// Weekly automated backup
const backupSchedule = async () => {
  const week = new Date().toISOString().slice(0, 10);

  // Export
  await callTool('export_deletion_cache', {
    filePath: `C:\\backups\\weekly-${week}.json`
  });

  // Rotate: keep last 4 weeks
  // (Manual: delete backups older than 28 days)
};
```

### Recovery Limitations

**What's Preserved:**
- ✅ Title, description (with recovery note appended)
- ✅ Category, importance level
- ✅ Estimated cost
- ✅ Tags (by ID, not name)
- ✅ Board assignment
- ✅ Milestone assignment

**What's NOT Preserved:**
- ❌ Original work item ID
- ❌ Parent/child relationships
- ❌ Comments
- ❌ Work logs / time tracking
- ❌ File attachments
- ❌ Dependencies (blocks/blocked by)

**Post-Recovery Tasks:**
1. Update references to old ID in comments/docs
2. Re-link parent/child relationships manually
3. Verify board/milestone assignments

---

## Configuration Reference

### Environment Variables

```bash
# Cache capacity (default: 1000)
HACKNPLAN_DELETION_CACHE_SIZE=1000

# Enforce 2-step confirmation (default: false)
HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true
```

### Cache Storage

**Location:** `.cache/deletion-backup.json`

**Format:**
```json
{
  "123456-123": {
    "workItemId": 123,
    "projectId": 123456,
    "title": "Original task title",
    "description": "...",
    "categoryId": 1,
    "status": "deleted",
    "deletedAt": "2025-12-21T10:00:00Z",
    "recoveredAt": null,
    "metadata": { ... }
  }
}
```

**Automatic Behaviors:**
- Auto-loads on server startup
- Auto-saves on every change
- TTL cleanup on load (removes entries >30 days)
- LRU eviction when capacity reached

---

**See Also:**
- [BACKLOG-SAFETY-GUIDE.md](../../BACKLOG-SAFETY-GUIDE.md) - Comprehensive safety guide
- [Work Items](../core-api/work-items.md#deleting--recovery) - Deletion API reference
- [Batch Operations](../advanced/batch-operations.md) - `batch_delete_work_items` details
