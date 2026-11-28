# Backlog Safety Guide

**Critical Definitions to Prevent Data Loss**

## What is "Backlog"?

**✅ CORRECT Definition:**
- **Backlog** = Work items with **NO board/sprint assignment**
- `boardId` is `null` or `undefined`
- Items are unassigned, not scheduled for any sprint

**❌ INCORRECT Definition (DO NOT USE):**
- Items in closed sprints
- Completed items in any sprint
- All items not in the current sprint

## Why This Matters

**Previous Incident (2025-12-17):**
- Agent was asked to "clean up backlog"
- Agent misinterpreted "backlog" as "all items not in active sprint"
- **18 completed tasks from closed sprints were permanently deleted**
- **74.5 hours of historical work data lost**

**v7.2.0 Solution:** Deletion recovery system now prevents permanent data loss. All deleted items recoverable for 30 days.

## Correct Tool Usage

### Use `get_backlog` for Backlog Operations

```javascript
// ✅ CORRECT: Get true backlog (unassigned items)
const backlog = await callTool('get_backlog', {
  projectId: 123456
});

// Returns ONLY items where board === null
console.log(`True backlog: ${backlog.total} items`);
```

### Do NOT Use `list_work_items` for Backlog

```javascript
// ❌ WRONG: This includes ALL items, not just backlog
const allItems = await callTool('list_work_items', {
  projectId: 123456
});

// This includes:
// - Items in active sprints
// - Items in closed sprints (ARCHIVED WORK - DO NOT DELETE!)
// - True backlog items
```

## Safety Rules

### 1. NEVER Delete from Closed Sprints

```javascript
// ❌ FORBIDDEN
if (item.board && item.board.closingDate) {
  // This is archived work - DO NOT DELETE
  throw new Error('Cannot delete items from closed sprints');
}
```

### 2. NEVER Delete Completed Work

```javascript
// ❌ FORBIDDEN
if (item.isCompleted) {
  // This is historical data - DO NOT DELETE
  throw new Error('Cannot delete completed work items');
}
```

### 3. Always Ask Before Bulk Deletion

```javascript
// ✅ CORRECT: Confirm before deleting
const backlog = await callTool('get_backlog', { projectId });

console.log(`Found ${backlog.total} backlog items:`);
backlog.items.forEach(item => {
  console.log(`- #${item.workItemId}: ${item.title}`);
});

// ASK USER: "Delete these ${backlog.total} items? (y/n)"
// ONLY proceed if user explicitly confirms
```

### 4. Use get_backlog for Backlog Cleanup

```javascript
// ✅ CORRECT PATTERN
async function cleanupBacklog(projectId) {
  // Step 1: Get TRUE backlog (no board assignment)
  const backlog = await callTool('get_backlog', {
    projectId: projectId
  });

  // Step 2: Show user what will be affected
  console.log('Backlog items to review:');
  backlog.items.forEach(item => {
    console.log(`- #${item.workItemId}: ${item.title}`);
    console.log(`  Stage: ${item.stage.name}`);
    console.log(`  Completed: ${item.isCompleted}`);
  });

  // Step 3: Let user decide what to do
  // - Move to sprint?
  // - Delete if truly useless?
  // - Keep in backlog?
}
```

## Examples of What NOT to Delete

### Closed Sprint Items (Archived Work)

```javascript
const item = {
  workItemId: 42,
  title: 'Implement OAuth2 authentication',
  isCompleted: true,
  board: {
    boardId: 650172,
    name: 'Sprint 1: Critical Bug Fixes',
    closingDate: '2025-12-15T00:00:00'  // ← CLOSED SPRINT
  }
};

// ❌ DO NOT DELETE
// This is historical data showing what was accomplished
```

### Completed Tasks (Historical Data)

```javascript
const item = {
  workItemId: 100,
  title: 'Fix memory leak in renderer',
  isCompleted: true,  // ← COMPLETED
  loggedCost: 8,      // 8 hours of logged work
  board: {
    boardId: 650299,
    name: 'Current Sprint'
  }
};

// ❌ DO NOT DELETE
// This tracks time spent and what was delivered
```

## What CAN Be Deleted

Only delete items that are:
1. **In the backlog** (no board assignment)
2. **Never started** (no logged time)
3. **Truly obsolete** (duplicate, mistake, no longer relevant)
4. **User explicitly confirms deletion**

```javascript
const item = {
  workItemId: 200,
  title: 'Test task - please delete',
  isCompleted: false,
  loggedCost: 0,
  board: null,  // ← NO BOARD = TRUE BACKLOG
  stage: { name: 'Planned' }
};

// ✅ CAN be deleted IF:
// - User confirms it's not needed
// - It was created by mistake
// - It's a duplicate
```

## Verification Checklist

Before ANY deletion, verify:

- [ ] Item has NO board assignment (`item.board === null`)
- [ ] Item is NOT completed (`item.isCompleted === false`)
- [ ] Item has NO logged time (`item.loggedCost === 0`)
- [ ] User has explicitly confirmed deletion
- [ ] Deletion is logged (what was deleted, why, when, by whom)

## Recovery

**There is NO recovery mechanism in HacknPlan.**

Once deleted:
- Item is permanently removed
- All comments lost
- All time tracking lost
- All history lost
- **NO UNDO, NO RESTORE, NO BACKUP**

## Agent Rules

When implementing agents that handle backlog:

1. **Use `get_backlog` tool exclusively** for backlog operations
2. **Never delete without explicit user confirmation**
3. **Log all deletions** with justification
4. **Treat closed sprints as read-only archives**
5. **Treat completed items as historical records**

## Summary

| Item Type | Board Status | Completed | Action |
|-----------|--------------|-----------|--------|
| Backlog item | No board | No | Can delete (with confirmation) |
| Backlog item | No board | Yes | DO NOT DELETE (why is it completed?) |
| Sprint item | Active sprint | No | DO NOT DELETE (it's assigned work) |
| Sprint item | Active sprint | Yes | DO NOT DELETE (it's a deliverable) |
| Sprint item | Closed sprint | Either | **NEVER DELETE** (it's archived history) |

**Remember:** "Backlog" means "no board assignment", not "old work".

---

## Deletion Confirmation System

**NEW in v7.1.0:** All bulk deletions now require explicit confirmation.

### Overview

The `batch_delete_work_items` tool no longer deletes items immediately. Instead, it:

1. **Stages** the deletion request with a 15-minute timeout
2. **Generates** a preview with warnings about risky deletions
3. **Requires** explicit confirmation via `confirm_deletion` tool
4. **Allows** cancellation via `cancel_deletion` tool

This mandatory confirmation flow prevents accidental data loss.

### How It Works

```javascript
// Step 1: Request deletion (items are NOT deleted yet)
const response = await callTool('batch_delete_work_items', {
  projectId: 123456,
  workItemIds: [42, 43, 44]
});

// Response includes preview and warnings
// response.status === "confirmation_required"
// response.confirmationToken === "del_1734469200000_abc123"
// response.warnings === ["800 completed items...", ...]

// Step 2a: Confirm to actually delete
await callTool('confirm_deletion', {
  confirmationToken: response.confirmationToken,
  acknowledged: 'DELETE'  // or 'CONFIRM'
});

// Step 2b: OR cancel to abort
await callTool('cancel_deletion', {
  confirmationToken: response.confirmationToken
});
```

### Handling in Agent Code

When implementing agents that handle deletion:

```javascript
async function handleDeletionRequest(projectId, itemIds) {
  // Stage the deletion
  const response = await callTool('batch_delete_work_items', {
    projectId,
    workItemIds: itemIds
  });

  // ALWAYS show warnings to user
  console.log(`\nDeletion Preview:`);
  console.log(`  Total items: ${response.preview.totalItems}`);
  console.log(`  Completed: ${response.preview.breakdown.completed}`);
  console.log(`  In closed sprints: ${response.preview.breakdown.inClosedSprints}`);

  // Show all warnings
  if (response.warnings.length > 0) {
    console.log(`\nWarnings:`);
    response.warnings.forEach(w => console.log(`  ${w}`));
  }

  // CRITICAL: Check for capacity overflow
  if (response.preview.exceedsCache) {
    console.log(`\n*** CRITICAL WARNING ***`);
    console.log(`${response.preview.itemsAtRisk} items will be PERMANENTLY UNRECOVERABLE!`);
    console.log(`Consider deleting in smaller batches.`);
  }

  // Get explicit user confirmation
  const userInput = await promptUser('Type DELETE to confirm, or anything else to cancel: ');

  if (userInput === 'DELETE') {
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
}
```

### Capacity Overflow Warning

When deleting more items than the recovery cache can hold (default: 1000):

```javascript
const response = await batch_delete_work_items({
  workItemIds: [...1500Items]
});

// response.preview.exceedsCache === true
// response.preview.itemsAtRisk === 500

// Warnings will include:
// "CRITICAL: Deleting 1500 items exceeds cache capacity (1000)"
// "500 items will be PERMANENTLY UNRECOVERABLE"
```

**Best practices for large deletions:**

1. **Export first**: Use `export_deletion_cache` to backup current cache
2. **Delete in batches**: Split into chunks smaller than cache size
3. **Increase cache**: Set `HACKNPLAN_DELETION_CACHE_SIZE` environment variable

### Token Expiration

Confirmation tokens expire after **15 minutes**. If you don't confirm or cancel within this window:

- Token becomes invalid
- Staged items are automatically released
- You must re-request the deletion

### Error Handling

```javascript
const result = await callTool('confirm_deletion', {
  confirmationToken: token,
  acknowledged: 'DELETE'
});

if (result.status === 'error') {
  switch (result.error) {
    case 'invalid_token':
      console.log('Token not found or already used');
      break;
    case 'expired':
      console.log('Token expired. Please retry the deletion request.');
      break;
    case 'invalid_acknowledgment':
      console.log('Must acknowledge with "DELETE" or "CONFIRM"');
      break;
  }
}
```

### Related Documentation

- [API Reference - Deletion Confirmation](./API-REFERENCE.md#batch_delete_work_items)
- [Architecture Document](./docs/deletion-confirmation-system.md)
- Task #43: Deletion Confirmation System

---

## Deletion Recovery (v7.2.0+)

### Recovering Deleted Items

All deletions (single + batch) are automatically stored in recovery cache:

```javascript
// Delete items (stored in cache automatically)
await delete_work_item({ projectId, workItemId: 123 });

// Or batch delete
const staged = await batch_delete_work_items({ projectId, workItemIds: [1, 2, 3] });
await confirm_deletion({ confirmationToken: staged.confirmationToken, acknowledged: "DELETE" });

// Later, recover if needed (up to 30 days)
const result = await recover_deleted_items({
  projectId,
  workItemIds: [123, 1, 2, 3]
});
console.log(`Recovered ${result.recovered} items`);
// Creates new items with recovery notes
```

### Check What's Recoverable

```javascript
const stats = await get_deletion_cache_stats({ projectId });
console.log(`Cache: ${stats.totalEntries}/${stats.capacity}`);
console.log(`Deleted items: ${stats.deletedItems}`);
console.log(`Recovered items: ${stats.recoveredItems}`);
```

### Export/Import for Backup

```javascript
// Before large deletion operation
await export_deletion_cache({
  filePath: '/backups/recovery-backup.json',
  projectId // Optional: project-specific export
});

// Later, if needed
await import_deletion_cache({
  filePath: '/backups/recovery-backup.json',
  mode: 'merge' // or 'replace'
});
```

### Strict Mode (Require Confirmation for ALL Deletions)

Set environment variable to enforce 2-step confirmation:

```bash
# In ~/.claude.json
HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true
```

With strict mode:
- ❌ `delete_work_item` disabled (throws error)
- ✅ Must use `batch_delete_work_items` + `confirm_deletion`
- ✅ All deletions still recoverable

---

**Last Updated:** 2025-12-18
**Version:** v7.2.0 - Added deletion recovery system
**Incident Reference:** 18 items deleted from closed sprints (task #1-18, #28) - now recoverable with v7.2
**Related Tasks:**
- #41: Add backlog-specific tools and safeguards
- #43: Deletion confirmation system
- #48: Deletion recovery system with LRU cache
