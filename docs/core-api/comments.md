# Comments

**[← Back to Index](../INDEX.md)** | **[← Work Items](work-items.md)** | **[Next: Milestones →](milestones.md)**

---

Add, update, and manage comments on work items. Supports markdown formatting.

## Table of Contents

1. [list_comments](#list_comments)
2. [add_comment](#add_comment)
3. [update_comment](#update_comment)
4. [delete_comment](#delete_comment)

---

## list_comments

List comments on a work item.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `offset` (number, optional): Pagination offset
- `limit` (number, optional): Max items (default: 50, max: 200)

**Returns:** `{ items, total, offset, limit, hasMore }`

**Response Fields (per comment):**
- `commentId`: Comment identifier
- `text`: Comment content (markdown)
- `userId`: Author user ID
- `createdAt`: Creation timestamp
- `updatedAt`: Last update timestamp

**Example:**
```javascript
const comments = await callTool('list_comments', {
  projectId: 123456,
  workItemId: 42
});

comments.items.forEach(c => {
  console.log(`[${c.createdAt}] User ${c.userId}: ${c.text}`);
});
```

---

## add_comment

Add a comment to a work item (supports markdown).

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `text` (string, required): Comment text (markdown supported)

**Returns:** Created comment object

**Markdown Support:**
- **Headings:** `## Heading`
- **Lists:** `- Item` or `1. Item`
- **Checkboxes:** `- [ ] Todo` or `- [x] Done`
- **Links:** `[Text](url)`
- **Code:** `` `code` `` or ` ```block``` `
- **Emphasis:** `*italic*`, `**bold**`

**Example:**
```javascript
await callTool('add_comment', {
  projectId: 123456,
  workItemId: 42,
  text: `## Update

Completed initial implementation. Ready for review.

**Progress:**
- [x] Core functionality
- [x] Unit tests
- [ ] Integration tests

See [\`AuthService.ts:125\`](https://github.com/.../AuthService.ts#L125) for details.`
});
```

**Common Use Cases:**
- **Status updates:** Progress on task
- **Blockers:** Documenting issues encountered
- **Code references:** Linking to commits or files
- **Review feedback:** Code review comments
- **Time logging notes:** Manual time entry context

---

## update_comment

Update an existing comment.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `commentId` (number, required): Comment ID
- `text` (string, required): New comment text

**Returns:** Updated comment object

**Example:**
```javascript
// Fix typo in previous comment
await callTool('update_comment', {
  projectId: 123456,
  workItemId: 42,
  commentId: 789,
  text: 'Updated comment text with correction'
});
```

**Note:** HacknPlan tracks edit history. `updatedAt` timestamp reflects latest change.

---

## delete_comment

Delete a comment.

**Parameters:**
- `projectId` (number, optional): Project ID
- `workItemId` (number, required): Work item ID
- `commentId` (number, required): Comment ID

**Returns:** `{ success: boolean }`

**Warning:** Comment deletion is **permanent** and cannot be undone. No recovery system exists for comments.

**Example:**
```javascript
await callTool('delete_comment', {
  projectId: 123456,
  workItemId: 42,
  commentId: 789
});
```

---

## Common Patterns

### Add Comment When Completing Task

```javascript
// Combine with complete_task workflow
await callTool('complete_task', {
  workItemId: 12345,
  comment: 'Authentication flow complete, tests passing',
  hoursWorked: 4.5
});

// This automatically adds a comment + logs time + marks complete
```

See [Workflow Shortcuts](../advanced/workflow-shortcuts.md#complete_task) for details.

### Thread-Style Updates

```javascript
// Regular status updates on long-running task
const updateTemplate = (day, progress) => `
**Day ${day} Update**

Progress: ${progress}%
- Working on: [current task]
- Blockers: [any blockers]
- Next: [next steps]
`;

await callTool('add_comment', {
  projectId: 123456,
  workItemId: 12345,
  text: updateTemplate(3, 75)
});
```

### Code Review Feedback

```javascript
await callTool('add_comment', {
  projectId: 123456,
  workItemId: 12345,
  text: `## Code Review

**File:** \`src/auth/AuthService.ts\`

**Issues:**
1. Line 125: Missing null check on \`user\` object
2. Line 140: Hardcoded API endpoint - use config instead
3. Line 200: Exception not logged

**Suggestions:**
- Add unit test for edge case at line 125
- Extract magic strings to constants

**Verdict:** Request changes`
});
```

### Linking Comments to External Resources

```javascript
await callTool('add_comment', {
  projectId: 123456,
  workItemId: 12345,
  text: `## Deployment Notes

**Build:** [Jenkins #1234](https://jenkins.example.com/build/1234)
**PR:** [#567](https://github.com/org/repo/pull/567)
**Docs:** [API Changes](https://docs.example.com/api-v2)

Deployed to staging at 2025-12-21 14:30 UTC`
});
```

---

## Best Practices

### When to Use Comments

✅ **Do use comments for:**
- Status updates and progress tracking
- Documenting blockers and solutions
- Code review feedback
- Deployment notes and version tracking
- External resource references (PRs, docs, builds)

❌ **Don't use comments for:**
- Work item descriptions (use `description` field instead)
- Task breakdowns (create subtasks instead)
- Permanent documentation (use design elements or wiki)

### Comment Formatting Tips

**Use headings** for structure:
```markdown
## Section
Content here
```

**Use checkboxes** for task lists:
```markdown
- [x] Completed
- [ ] In progress
```

**Link to code** for context:
```markdown
See [`AuthService.ts:125`](https://github.com/.../file.ts#L125)
```

**Include timestamps** for time-sensitive info:
```markdown
**Updated:** 2025-12-21 14:30 UTC
```

---

**See Also:**
- [Work Items](work-items.md) - Managing tasks
- [Workflow Shortcuts](../advanced/workflow-shortcuts.md) - `complete_task` with comments
- [Time Tracking](../features/time-tracking.md) - Logging work with context
