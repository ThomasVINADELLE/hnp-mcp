# Deprecation Warning System

> **HacknPlan MCP** | [← Back to Reference](../INDEX.md#reference)

---

## Overview

The deprecation warning system provides structured warnings when users call tools with deprecated parameters. This system helps maintain backward compatibility while guiding users toward modern API patterns.

**Version:** Introduced in v7.3.0 (Phase 2)

---

## How It Works

### 1. Detection

When a tool is called, the registry's `resolveToolArgs()` function checks if:
- The tool has `deprecatedParams` metadata
- Any provided arguments match deprecated parameter names

### 2. Warning Generation

If a deprecated parameter is detected, the system generates a structured warning with:
- Parameter name and tool name
- Deprecation timeline (deprecatedSince → removalVersion)
- Migration guidance
- Automatic value migration (if configured)

### 3. Auto-Migration

Tools can optionally provide `autoMigrate` functions that automatically transform deprecated parameter values into their modern equivalents.

---

## Adding Deprecations to Tools

### Step 1: Define Deprecation Metadata

In your tool definition file (e.g., `src/tools/work-items.ts`):

```typescript
import type { ToolDefinition, DeprecatedParameter } from './types.js';

const myTool: ToolDefinition = {
  name: 'my_tool',
  description: '...',
  inputSchema: {
    type: 'object',
    properties: {
      // Include BOTH old and new parameters in schema for backward compatibility
      oldParam: { type: 'string', description: '[DEPRECATED] Use newParam instead' },
      newParam: { type: 'string', description: 'New parameter name' }
    }
  },
  deprecatedParams: [
    {
      name: 'oldParam',
      replacedBy: 'newParam',
      deprecatedSince: 'v7.2.0',
      removalVersion: 'v8.0.0',
      migrationGuide: 'Rename oldParam to newParam in your tool calls',
      autoMigrate: (oldValue) => ({ paramName: 'newParam', value: oldValue })
    }
  ],
  handler: async (args, ctx) => {
    // Handler receives args with auto-migrated values
    // args.oldParam will be removed
    // args.newParam will contain the migrated value
    ...
  }
};
```

### Step 2: Update inputSchema

**Important:** Keep deprecated parameters in `inputSchema` for backward compatibility. Mark them as deprecated in descriptions:

```typescript
inputSchema: {
  properties: {
    priority: {
      type: 'string',
      description: '[DEPRECATED since v7.0.0] Use importanceLevelId instead. Will be removed in v8.0.0'
    },
    importanceLevelId: {
      type: ['string', 'number'],
      description: 'Importance level ID or name (e.g., "urgent", "high", "normal", "low")'
    }
  }
}
```

### Step 3: Test Warning Output

Call the tool with the deprecated parameter:

```bash
# This will trigger a deprecation warning
my_tool({ oldParam: "value" })

# Warning output:
{
  "severity": "warning",
  "message": "Parameter 'oldParam' is deprecated in tool 'my_tool'\nDeprecated since: v7.2.0\nWill be removed in: v8.0.0\n\nMigration: Rename oldParam to newParam in your tool calls\n\nUse 'newParam' instead\n\n✓ Auto-migrated to 'newParam': \"value\"",
  "details": {
    "deprecatedParameter": "oldParam",
    "replacedBy": "newParam",
    "deprecatedSince": "v7.2.0",
    "removalVersion": "v8.0.0",
    "providedValue": "value"
  }
}
```

---

## Deprecation Types

### Type 1: Parameter Rename

**Use case:** Parameter renamed for clarity

```typescript
{
  name: 'assignedUserId',  // Old name
  replacedBy: 'userId',    // New name
  deprecatedSince: 'v7.0.0',
  removalVersion: 'v8.0.0',
  migrationGuide: 'Rename assignedUserId to userId',
  autoMigrate: (oldValue) => ({ paramName: 'userId', value: oldValue })
}
```

### Type 2: Parameter Type Change

**Use case:** Parameter changed from singular to array

```typescript
{
  name: 'tagId',           // Old singular
  replacedBy: 'tagIds',    // New array
  deprecatedSince: 'v6.0.0',
  removalVersion: 'v7.0.0',
  migrationGuide: 'Wrap single tag ID in array: tagId: 5 → tagIds: [5]',
  autoMigrate: (oldValue) => ({
    paramName: 'tagIds',
    value: Array.isArray(oldValue) ? oldValue : [oldValue]
  })
}
```

### Type 3: Parameter Removal

**Use case:** Parameter no longer needed

```typescript
{
  name: 'legacyFlag',
  // No replacedBy - parameter is being removed entirely
  deprecatedSince: 'v7.1.0',
  removalVersion: 'v8.0.0',
  migrationGuide: 'This parameter is no longer used. Remove it from your tool calls.',
  // No autoMigrate - simply warn the user
}
```

### Type 4: Complex Migration

**Use case:** Value transformation required

```typescript
{
  name: 'priority',
  replacedBy: 'importanceLevelId',
  deprecatedSince: 'v7.0.0',
  removalVersion: 'v8.0.0',
  migrationGuide: 'Map priority strings to importance level IDs: "critical" → "urgent", "high" → "high", etc.',
  autoMigrate: (oldValue) => {
    // Map old priority strings to new importance level names
    const mapping: Record<string, string> = {
      'critical': 'urgent',
      'high': 'high',
      'medium': 'normal',
      'low': 'low'
    };
    const newValue = typeof oldValue === 'string' ? mapping[oldValue] || oldValue : oldValue;
    return { paramName: 'importanceLevelId', value: newValue };
  }
}
```

---

## Warning Message Format

Deprecation warnings follow this structure:

```typescript
{
  severity: 'warning',
  message: string,  // Multi-line formatted warning
  details: {
    deprecatedParameter: string,
    replacedBy?: string,
    deprecatedSince: string,
    removalVersion: string,
    providedValue: unknown
  }
}
```

**Example warning message:**
```
Parameter 'priority' is deprecated in tool 'create_work_item'
Deprecated since: v7.0.0
Will be removed in: v8.0.0

Migration: Use importanceLevelId instead. Map values: "critical" → "urgent", "high" → "high"

Use 'importanceLevelId' instead

✓ Auto-migrated to 'importanceLevelId': "urgent"
```

---

## Best Practices

### 1. **Gradual Deprecation Timeline**
- Deprecate in version N
- Remove in version N+1 (major) or N+2 (minor)
- Give users at least 3-6 months to migrate

### 2. **Clear Migration Guidance**
- Explain exactly what to change
- Provide before/after examples
- Link to updated documentation

### 3. **Auto-Migration When Possible**
- Implement `autoMigrate` for simple renames
- Let users continue using old parameters during deprecation period
- Ensure auto-migration is safe and predictable

### 4. **Schema Annotations**
- Mark deprecated parameters with `[DEPRECATED]` in descriptions
- Include deprecation version and replacement in description
- Keep deprecated parameters in schema until removal version

### 5. **Communication**
- Document deprecations in CHANGELOG.md
- Update API-REFERENCE.md with migration notes
- Consider GitHub issue/discussion for major deprecations

---

## Deprecation Checklist

When deprecating a parameter:

- [ ] Add `DeprecatedParameter` entry to tool's `deprecatedParams` array
- [ ] Keep parameter in `inputSchema` with `[DEPRECATED]` tag
- [ ] Implement `autoMigrate` function (if simple transformation)
- [ ] Update tool handler to work with both old and new parameters
- [ ] Document in CHANGELOG.md
- [ ] Update API-REFERENCE.md with migration guide
- [ ] Test warning appears correctly
- [ ] Set removal timeline (version + date)
- [ ] Schedule actual parameter removal for target version

---

## Implementation Details

### Registry Integration

Deprecation checking happens in `src/tools/registry.ts` → `resolveToolArgs()`:

```typescript
// STEP 0: Check for deprecated parameters (runs before other resolution)
if (tool.deprecatedParams && tool.deprecatedParams.length > 0) {
  for (const deprecatedParam of tool.deprecatedParams) {
    if (deprecatedParam.name in argsObj) {
      // Generate warning
      // Auto-migrate if configured
      // Add warning to messages array
    }
  }
}
```

**Processing order:**
1. Deprecation warnings (STEP 0)
2. Project ID resolution (STEP 1)
3. Category/Importance resolution (STEP 2-3)
4. Tag ID resolution (STEP 4)
5. Handler execution

### Type Definitions

See `src/tools/types.ts`:

```typescript
export interface DeprecatedParameter {
  name: string;
  replacedBy?: string;
  deprecatedSince: string;
  removalVersion: string;
  migrationGuide: string;
  autoMigrate?: (oldValue: unknown) => { paramName: string; value: unknown };
}

export interface ToolDefinition {
  ...
  deprecatedParams?: DeprecatedParameter[];
}
```

---

## Related

- [Error Handling](./error-handling.md) - Structured error format
- [API Reference](../../API-REFERENCE.md) - All tool schemas
- [CHANGELOG](../../CHANGELOG.md) - Deprecation timeline

---

*Last Updated: 2025-12-21*
