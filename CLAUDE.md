# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

HacknPlan MCP Server - A Model Context Protocol server providing a pure API wrapper for the HacknPlan project management API. Enables AI assistants to manage game development projects, sprints, tasks, and design documents.

**Version**: 7.2.0
**Language**: 100% TypeScript (ESM modules)
**Runtime**: Node.js 18+

## Build & Development Commands

```bash
npm install          # Install dependencies
npm run build        # Compile TypeScript to dist/
npm run watch        # Auto-rebuild on changes
npm run dev          # Development mode with tsx (hot reload)
npm test             # Build and run all tests
npm run clean        # Remove dist/ directory
```

### Testing

Tests use Node.js built-in test runner. Run `npm test` which builds first then executes:
- `dist/index.test.js` - Unit tests (cache, transactions, search, batching)
- `dist/tool-integration.test.js` - Integration tests for tool workflows

Additional integration tests are available in `tests/integration/`:
- Test files: `test-*.js` (deletion, name resolution, workflow shortcuts, etc.)
- Test fixtures: `tests/fixtures/` (sample data files)
- Test scripts: `tests/scripts/` (setup and runner scripts)

### Running the Server

```bash
# Direct execution (requires HACKNPLAN_API_KEY env var)
HACKNPLAN_API_KEY=your-key node dist/index.js

# With Claude Code
claude mcp add hacknplan -s user -e HACKNPLAN_API_KEY=key -- node /path/to/dist/index.js
```

## Architecture

### Module Organization

```
src/
├── index.ts              # MCP server entry point, HTTP client, main server setup
├── api/                  # API-layer utilities
│   ├── metadata.ts       # Project metadata caching (stages, categories, tags)
│   ├── search.ts         # Multi-criteria work item search
│   └── templates.ts      # Work item templates (bug-report, feature, research)
├── core/                 # Infrastructure
│   ├── cache.ts          # LRU cache with TTL support
│   ├── client.ts         # HTTP client helpers (used by some modules)
│   └── transaction.ts    # Atomic operations with rollback
├── cache/                # Specialized caches
│   ├── staging-cache.ts      # 2-step deletion confirmation staging
│   ├── recovery-cache.ts     # Persistent LRU cache for deleted item recovery
│   └── time-tracking-cache.ts # Automatic work session time tracking
├── tools/                # MCP tool implementations (one file per domain)
│   ├── registry.ts       # Tool registration system with duplicate detection
│   ├── types.ts          # ToolDefinition, ToolContext, ToolRegistry types
│   ├── projects.ts       # Project CRUD + metrics
│   ├── boards.ts         # Sprint/board management
│   ├── work-items.ts     # Tasks/bugs/features CRUD
│   ├── deletion-confirmation.ts  # Batch delete staging/confirmation
│   ├── deletion-recovery.ts      # Recovery cache management tools
│   ├── advanced.ts       # Slim variants, batch ops, summaries
│   └── ...               # Other domain tools
├── types/                # Type definitions
│   ├── hacknplan.ts      # HacknPlan API types
│   ├── deletion.ts       # Deletion staging types
│   └── recovery.ts       # Recovery cache types
└── utils/                # Shared utilities
    ├── batch.ts          # Generic batch operation wrapper
    ├── pagination.ts     # Pagination helpers
    ├── resolution.ts     # ID/name resolution (tag names → IDs)
    ├── validation.ts     # Input validation
    └── errors.ts         # Error handling utilities
```

### Key Architectural Patterns

**Tool Registry Pattern**: All tools are defined as `ToolDefinition` objects with name, description, inputSchema (Zod), and handler. Registered via `createToolRegistry()` in `tools/registry.ts`. This eliminates code duplication and ensures consistent tool handling.

**LRU Cache System**: `core/cache.ts` implements a 1000-entry LRU cache with 5-minute TTL. All GET requests are cached. Write operations invalidate relevant cache entries.

**Name Resolution**: Users can pass string names (e.g., `category: "programming"`) instead of numeric IDs. `utils/resolution.ts` handles case-insensitive resolution using cached metadata.

**Deletion Recovery**: v7.2.0 adds a persistent recovery system. Deleted items stored in `.cache/deletion-backup.json` before deletion, recoverable for 30 days via `recover_deleted_items`.

**Automatic Time Tracking**: v7.1.0+ tracks work sessions automatically. When you call `start_task`, the server records the start timestamp in `.cache/time-tracking.json`. When you call `complete_task` without `hoursWorked`, elapsed time is automatically calculated and logged to HacknPlan. Session limit: 4 hours (configurable via `MAX_AUTO_LOG_HOURS`). Persists across server restarts.

### Tool Context

All tool handlers receive a `ToolContext` object containing:
- `httpRequest<T>()` - Make HacknPlan API calls
- `getCacheKey()` - Generate cache keys
- `invalidateCache()` - Clear cache by pattern
- `cache` - Direct LRU cache access
- Resolution helpers: `resolveTagIds`, `resolveCategoryId`, etc.

## Important Conventions

### Adding New Tools

1. Create handler in appropriate `tools/*.ts` file
2. Export as part of `*Tools` array (e.g., `projectTools`)
3. Define Zod schema for input validation
4. Use `ToolDefinition` type structure
5. Registry auto-discovers via imports in `registry.ts`

### API Response Handling

- Use `httpRequest<T>()` from context for all API calls
- 204 responses return `null`
- Retry logic handles 429 (rate limit) and 5xx with exponential backoff
- 60-second timeout on all requests

### Cache Invalidation

After write operations, invalidate specific patterns:
```typescript
ctx.invalidateCache(`projects/${projectId}/workitems`);
```

### Error Handling

Wrap operations in try-catch, return structured errors:
```typescript
return { content: [{ type: 'text', text: JSON.stringify({ error: e.message }) }] };
```

## Deletion Safety (v7.2.0)

**Critical**: All deletions go through recovery system. Two modes:

1. **Default Mode**: `delete_work_item` works directly but stores item in recovery cache first
2. **Strict Mode** (`HACKNPLAN_REQUIRE_DELETE_CONFIRMATION=true`): All deletions require 2-step confirmation via `batch_delete_work_items` + `confirm_deletion`

Recovery cache persists to `.cache/deletion-backup.json` and survives server restarts.

## Environment Variables

- `HACKNPLAN_API_KEY` (required) - API key from HacknPlan settings
  - **Security**: Must be set as environment variable only
  - CLI arguments (e.g., `--api-key=...`) are rejected to prevent exposure in process listings
- `HACKNPLAN_DEFAULT_PROJECT` - Default project ID when not specified
- `HACKNPLAN_DELETION_CACHE_SIZE` - Recovery cache capacity (default: 1000)
- `HACKNPLAN_REQUIRE_DELETE_CONFIRMATION` - Enforce 2-step delete (default: false)

## Project Structure

```
hacknplan-mcp/
├── src/                    # TypeScript source code
│   ├── index.ts           # MCP server entry point
│   ├── api/               # API utilities (metadata, search, templates)
│   ├── cache/             # Specialized caches (staging, recovery)
│   ├── core/              # Infrastructure (cache, client, transaction)
│   ├── tools/             # MCP tool implementations
│   ├── types/             # Type definitions
│   └── utils/             # Shared utilities
├── tests/                  # Test files
│   ├── integration/       # Integration test scripts
│   ├── fixtures/          # Test data files
│   └── scripts/           # Test runner scripts
├── archive/               # Archived documentation
│   └── 2025-12-18/       # Timestamped archives
├── .cache/                # Runtime cache (gitignored)
├── dist/                  # Compiled output (gitignored)
├── README.md              # Main documentation
├── API-REFERENCE.md       # Complete API reference
├── BACKLOG-SAFETY-GUIDE.md # Deletion safety guide
└── CLAUDE.md              # This file
```
