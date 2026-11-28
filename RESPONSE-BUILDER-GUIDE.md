# ResponseBuilder Guide

## Overview

The ResponseBuilder provides structured warning/error/info messaging for MCP tool responses, improving UX when resolution issues occur (unknown tags, default project usage, invalid IDs, etc.).

## Architecture

```
User → MCP Tool Call
  ↓
executeTool() creates ResponseBuilder
  ↓
resolveToolArgs() adds resolution messages (default project, unknown tags)
  ↓
Tool handler executes (optionally adds more messages)
  ↓
Response returned (raw data OR structured data+messages)
```

## Automatic Messages

These messages are added automatically during argument resolution:

### 1. Default Project Usage (INFO)

```json
{
  "severity": "info",
  "message": "Using default project ID: 123",
  "details": { "projectId": 123 }
}
```

**Triggers**: When `projectId` is undefined and `HACKNPLAN_DEFAULT_PROJECT` is set

### 2. Unknown Tags (WARNING)

```json
{
  "severity": "warning",
  "message": "Unknown tag: vulkan-typo. Add the tag to your project first, then update this task manually to include it.",
  "details": { "unknownTag": "vulkan-typo" }
}
```

**Triggers**: When tag names don't exist in project metadata
**Behavior**: Unknown tags are filtered out, valid tags proceed

## Handler Usage (Optional)

Handlers can optionally use ResponseBuilder to add custom messages:

### Example 1: Add Warning in Handler

```typescript
export const createWorkItem: ToolDefinition<CreateWorkItemArgs> = {
  name: 'create_work_item',
  handler: async (args, ctx) => {
    // Your logic here
    const result = await ctx.httpRequest(...);

    // Add custom warning
    if (ctx.responseBuilder) {
      ctx.responseBuilder.warning(
        'Task created without assignee',
        { workItemId: result.workItemId }
      );
      ctx.responseBuilder.setData(result);
      return ctx.responseBuilder.build();
    }

    return result; // Backward compatible if no builder
  },
};
```

### Example 2: Multiple Messages

```typescript
handler: async (args, ctx) => {
  const builder = ctx.responseBuilder;

  if (!builder) return regularResponse;

  // Info message
  builder.info('Using cached metadata');

  // Warning
  if (missingFields.length > 0) {
    builder.warning(
      `Missing optional fields: ${missingFields.join(', ')}`,
      { missingFields }
    );
  }

  // Error (operation still succeeds but with caveats)
  if (partialFailure) {
    builder.error('Some items failed to process', { failed: failedIds });
  }

  // Set result data
  builder.setData(successfulResults);

  return builder.build();
}
```

## Response Format

### Without Messages (Backward Compatible)

```json
{
  "workItemId": 456,
  "title": "New Task",
  "categoryId": 1
}
```

### With Messages (Structured)

```json
{
  "data": {
    "workItemId": 456,
    "title": "New Task",
    "categoryId": 1
  },
  "messages": [
    {
      "severity": "info",
      "message": "Using default project ID: 123",
      "details": { "projectId": 123 }
    },
    {
      "severity": "warning",
      "message": "Unknown tag: perf-typo. Add the tag to your project first...",
      "details": { "unknownTag": "perf-typo" }
    }
  ],
  "_meta": {
    "hasWarnings": true,
    "hasErrors": false,
    "messageCount": 2
  }
}
```

## Helper Functions

Pre-built message creators in `src/utils/response-builder.ts`:

```typescript
import {
  createUnknownTagWarning,
  createDefaultProjectInfo,
  createInvalidProjectError,
  createUnknownCategoryWarning,
  createUnknownImportanceWarning
} from '../utils/response-builder.js';

// Usage
builder.add(
  ...createUnknownTagWarning(['typo1', 'typo2'])
);
```

## When to Use ResponseBuilder in Handlers

**Use when**:
- Operation succeeds but with caveats (partial success, fallbacks used)
- User should be informed about automatic decisions (defaults, filtering)
- Warnings about future breaking changes
- Deprecation notices

**Don't use for**:
- Fatal errors (throw exceptions instead)
- Debug information (use logging)
- Success confirmations (implied by successful response)

## Message Severity Levels

| Level | Use Case | Example |
|-------|----------|---------|
| `info` | Informational, no action needed | "Using default project" |
| `warning` | Potential issue, operation continues | "Unknown tags filtered" |
| `error` | Operation partially failed but didn't abort | "3 of 10 items failed" |

## Testing with ResponseBuilder

```typescript
test('should warn about unknown tags', async () => {
  const builder = new ResponseBuilder();
  const context = { ...baseContext, responseBuilder: builder };

  const result = await tool.handler(
    { tagIds: ['valid', 'invalid'] },
    context
  );

  const structured = result as StructuredResponse;
  assert(structured.messages);
  assert(structured.messages.some(m =>
    m.severity === 'warning' &&
    m.message.includes('invalid')
  ));
});
```

## Migration Path

1. **Phase 1** (Current): Auto-messages for resolution (default project, unknown tags)
2. **Phase 2**: Add builder usage to high-value handlers (create_work_item, batch operations)
3. **Phase 3**: Enhanced error messages (invalid project with available list)
4. **Phase 4**: Deprecation warnings, migration guides

## Future Enhancements

- Project not found → List available projects
- Unknown category → List available categories
- Unknown importance → List available levels
- Invalid board → List available boards
- Batch operation failures → Detailed per-item status
- Rate limit warnings → Suggest retry timing
