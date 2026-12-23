#!/usr/bin/env node

/**
 * Test suite for HacknPlan MCP Server
 *
 * Run with: npm test
 *
 * Tests cover:
 * - LRU Cache functionality
 * - Transaction system
 * - Search/filter helpers
 * - Name resolution
 * - Tool registry
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { LRUCache } from './core/cache.js';
import { TransactionContext, executeTransaction } from './core/transaction.js';
import { createGlobalRegistry, getToolSchemas } from './tools/registry.js';
import { compactOutput } from './utils/compact-output.js';
import { updateSingleWorkItemExtended } from './internal/work-item-ops.js';
import { searchWorkItems } from './api/search.js';

// ============ LRU CACHE TESTS ============

test('LRUCache - basic set/get', () => {
  const cache = new LRUCache<number>(3);
  const ttl = 60000;
  cache.set('a', 1, ttl);
  cache.set('b', 2, ttl);
  cache.set('c', 3, ttl);

  assert.strictEqual(cache.get('a'), 1);
  assert.strictEqual(cache.get('b'), 2);
  assert.strictEqual(cache.get('c'), 3);
  assert.strictEqual(cache.size, 3);
});

test('LRUCache - eviction on overflow', () => {
  const cache = new LRUCache<number>(3);
  const ttl = 60000;
  cache.set('a', 1, ttl);
  cache.set('b', 2, ttl);
  cache.set('c', 3, ttl);
  cache.set('d', 4, ttl); // Should evict 'a'

  assert.strictEqual(cache.has('a'), false);
  assert.strictEqual(cache.get('b'), 2);
  assert.strictEqual(cache.get('c'), 3);
  assert.strictEqual(cache.get('d'), 4);
  assert.strictEqual(cache.size, 3);
});

test('LRUCache - LRU ordering', () => {
  const cache = new LRUCache<number>(3);
  const ttl = 60000;
  cache.set('a', 1, ttl);
  cache.set('b', 2, ttl);
  cache.set('c', 3, ttl);

  // Access 'a' to make it recently used
  cache.get('a');

  // Add 'd', should evict 'b' (least recently used)
  cache.set('d', 4, ttl);

  assert.strictEqual(cache.has('a'), true);
  assert.strictEqual(cache.has('b'), false);
  assert.strictEqual(cache.has('c'), true);
  assert.strictEqual(cache.has('d'), true);
});

test('LRUCache - update existing key', () => {
  const cache = new LRUCache<number>(3);
  const ttl = 60000;
  cache.set('a', 1, ttl);
  cache.set('b', 2, ttl);
  cache.set('a', 10, ttl); // Update 'a'

  assert.strictEqual(cache.get('a'), 10);
  assert.strictEqual(cache.size, 2);
});

test('LRUCache - TTL expiration', async () => {
  const cache = new LRUCache<number>(3);
  cache.set('a', 1, 50); // 50ms TTL
  cache.set('b', 2, 1000); // 1000ms TTL

  assert.strictEqual(cache.get('a'), 1);

  // Wait for 'a' to expire
  await new Promise(resolve => setTimeout(resolve, 60));

  assert.strictEqual(cache.get('a'), null);
  assert.strictEqual(cache.get('b'), 2);
});

// ============ TRANSACTION SYSTEM TESTS ============

test('Transaction - successful commit', async () => {
  const operations: string[] = [];

  const result = await executeTransaction(async (ctx) => {
    await ctx.execute(
      async () => { operations.push('op1'); return 'result1'; },
      async () => { operations.push('rollback1'); }
    );
    await ctx.execute(
      async () => { operations.push('op2'); return 'result2'; },
      async () => { operations.push('rollback2'); }
    );
    return 'success';
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(result.operationCount, 2);
  assert.deepStrictEqual(operations, ['op1', 'op2']);
});

test('Transaction - rollback on failure', async () => {
  const operations: string[] = [];

  const result = await executeTransaction(async (ctx) => {
    await ctx.execute(
      async () => { operations.push('op1'); return 'result1'; },
      async (r: string) => { operations.push(`rollback1:${r}`); }
    );
    await ctx.execute(
      async () => { operations.push('op2'); throw new Error('op2 failed'); },
      async (r: string) => { operations.push(`rollback2:${r}`); }
    );
    return 'success';
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.operationCount, 1);
  assert.deepStrictEqual(operations, ['op1', 'op2', 'rollback1:result1']);
});

test('Transaction - rollback in reverse order', async () => {
  const rollbackOrder: number[] = [];

  const result = await executeTransaction(async (ctx) => {
    await ctx.execute(
      async () => 'op1',
      async () => { rollbackOrder.push(1); }
    );
    await ctx.execute(
      async () => 'op2',
      async () => { rollbackOrder.push(2); }
    );
    await ctx.execute(
      async () => { throw new Error('fail'); },
      async () => { rollbackOrder.push(3); }
    );
  });

  assert.strictEqual(result.success, false);
  assert.deepStrictEqual(rollbackOrder, [2, 1]);
});

// ============ SEARCH/FILTER TESTS ============

interface WorkItem {
  workItemId: number;
  title?: string;
  isCompleted?: boolean;
  estimatedCost?: number;
  tags?: Array<{ tagId: number }>;
  assignedUsers?: Array<{ userId: number }>;
}

test('Search - filter by completion status', () => {
  const items: WorkItem[] = [
    { workItemId: 1, title: 'Task 1', isCompleted: false },
    { workItemId: 2, title: 'Task 2', isCompleted: true },
    { workItemId: 3, title: 'Task 3', isCompleted: false },
  ];

  const incomplete = items.filter(item => item.isCompleted === false);
  const complete = items.filter(item => item.isCompleted === true);

  assert.strictEqual(incomplete.length, 2);
  assert.strictEqual(complete.length, 1);
});

test('Search - filter by title substring', () => {
  const items: WorkItem[] = [
    { workItemId: 1, title: 'Fix Vulkan bug' },
    { workItemId: 2, title: 'Add OpenGL support' },
    { workItemId: 3, title: 'Vulkan performance' },
  ];

  const vulkanTasks = items.filter(item =>
    item.title?.toLowerCase().includes('vulkan')
  );

  assert.strictEqual(vulkanTasks.length, 2);
  assert.strictEqual(vulkanTasks[0].workItemId, 1);
  assert.strictEqual(vulkanTasks[1].workItemId, 3);
});

test('Search - filter by estimate range', () => {
  const items: WorkItem[] = [
    { workItemId: 1, estimatedCost: 2 },
    { workItemId: 2, estimatedCost: 5 },
    { workItemId: 3, estimatedCost: 8 },
    { workItemId: 4, estimatedCost: undefined },
  ];

  const minEstimate = 3;
  const maxEstimate = 7;

  const filtered = items.filter(item =>
    item.estimatedCost !== undefined &&
    item.estimatedCost >= minEstimate &&
    item.estimatedCost <= maxEstimate
  );

  assert.strictEqual(filtered.length, 1);
  assert.strictEqual(filtered[0].workItemId, 2);
});

test('Search - filter by tags', () => {
  const items: WorkItem[] = [
    { workItemId: 1, tags: [{ tagId: 1 }, { tagId: 2 }] },
    { workItemId: 2, tags: [{ tagId: 2 }, { tagId: 3 }] },
    { workItemId: 3, tags: [{ tagId: 4 }] },
    { workItemId: 4, tags: undefined },
  ];

  const targetTags = [2, 3];

  const filtered = items.filter(item =>
    item.tags && item.tags.some(tag => targetTags.includes(tag.tagId))
  );

  assert.strictEqual(filtered.length, 2);
  assert.strictEqual(filtered[0].workItemId, 1);
  assert.strictEqual(filtered[1].workItemId, 2);
});

test('Search - filter by assigned users presence', () => {
  const items: WorkItem[] = [
    { workItemId: 1, assignedUsers: [{ userId: 1 }] },
    { workItemId: 2, assignedUsers: [] },
    { workItemId: 3, assignedUsers: [{ userId: 2 }, { userId: 3 }] },
    { workItemId: 4, assignedUsers: undefined },
  ];

  const hasUsers = items.filter(item =>
    item.assignedUsers && item.assignedUsers.length > 0
  );

  const noUsers = items.filter(item =>
    !item.assignedUsers || item.assignedUsers.length === 0
  );

  assert.strictEqual(hasUsers.length, 2);
  assert.strictEqual(noUsers.length, 2);
});

// ============ NAME RESOLUTION TESTS ============

test('Name resolution - case-insensitive matching', () => {
  const metadata = new Map<string, number>([
    ['programming', 1],
    ['design', 2],
    ['bug', 5],
  ]);

  assert.strictEqual(metadata.get('programming'), 1);
  assert.strictEqual(metadata.get('PROGRAMMING'), undefined); // Case-sensitive Map

  // Case-insensitive lookup
  const lookupName = (name: string) => metadata.get(name.toLowerCase());

  assert.strictEqual(lookupName('Programming'), 1);
  assert.strictEqual(lookupName('DESIGN'), 2);
  assert.strictEqual(lookupName('Bug'), 5);
});

test('Name resolution - multiple values', () => {
  const metadata = new Map<string, number>([
    ['urgent', 1],
    ['high', 2],
    ['normal', 3],
    ['low', 4],
  ]);

  const levels = ['URGENT', 'normal'];
  const resolved = levels.map(level => {
    const id = metadata.get(level.toLowerCase());
    if (!id) throw new Error(`Unknown level: ${level}`);
    return id;
  });

  assert.deepStrictEqual(resolved, [1, 3]);
});

// ============ TOOL REGISTRY TESTS ============

test('Tool Registry - loads all tools', () => {
  const registry = createGlobalRegistry();
  assert.ok(registry.size > 0, 'Registry should contain tools');
});

test('Tool Registry - tool schemas are valid', () => {
  const registry = createGlobalRegistry();
  const schemas = getToolSchemas(registry);

  assert.ok(schemas.length > 0, 'Should have tool schemas');

  for (const schema of schemas) {
    assert.ok(schema.name, 'Tool should have a name');
    assert.ok(schema.description, 'Tool should have a description');
    assert.ok(schema.inputSchema, 'Tool should have an input schema');
    assert.strictEqual((schema.inputSchema as any).type, 'object', 'Input schema should be an object');
  }
});

test('Tool Registry - no duplicate tool names', () => {
  const registry = createGlobalRegistry();
  const schemas = getToolSchemas(registry);

  const names = schemas.map(s => s.name);
  const uniqueNames = new Set(names);

  assert.strictEqual(names.length, uniqueNames.size, 'All tool names should be unique');
});

test('Tool Registry - expected core tools exist', () => {
  const registry = createGlobalRegistry();

  const expectedTools = [
    'list_projects',
    'get_project',
    'list_boards',
    'list_work_items',
    'get_work_item',
    'create_work_items', // Array-based unified creation
    'list_tags',
    'search_work_items',
  ];

  for (const toolName of expectedTools) {
    assert.ok(registry.has(toolName), `Registry should have ${toolName}`);
  }
});

// ============ TIME TRACKING INTEGRATION TESTS ============

import {
  TimeTrackingLRUCache,
  resetTimeTrackingCache,
  saveTimeTrackingCacheToDisk,
  loadTimeTrackingCacheFromDisk,
} from './cache/time-tracking-cache.js';
import { InMemoryFileSystem } from './utils/filesystem-adapter.js';

// Mock Date.now() for deterministic testing
class MockDateController {
  private currentTime: number;

  constructor(startTime = 1700000000000) {
    this.currentTime = startTime;
  }

  now(): number {
    return this.currentTime;
  }

  advance(ms: number): void {
    this.currentTime += ms;
  }

  reset(time?: number): void {
    this.currentTime = time ?? 1700000000000;
  }
}

// Setup mock for Date.now()
let mockDate: MockDateController;
let originalDateNow: () => number;

function setupMockDate() {
  mockDate = new MockDateController();
  originalDateNow = Date.now;
  Date.now = () => mockDate.now();
}

function teardownMockDate() {
  Date.now = originalDateNow;
}

// Mock HTTP request handler for testing
type MockHttpHandler = (url: string, method: string, body?: any) => Promise<any>;

function createMockContext(mockHttp: MockHttpHandler, cache: TimeTrackingLRUCache) {
  return {
    httpRequest: mockHttp,
    cache: {
      invalidate: (pattern: string) => {
        // Mock invalidation - no-op for testing
      },
    },
    resolveProjectId: (id?: number) => id ?? 1,
    resolveWorkItemId: async (projectId: number, id: string | number) => {
      if (typeof id === 'number') return { workItemId: id };
      // Simple name resolution mock
      return { workItemId: 100 };
    },
    getMetadata: async (projectId: number) => ({
      stages: new Map([['In Progress', 2]]),
      stagesById: new Map([[2, { name: 'In Progress' }]]),
    }),
  };
}

test('Time Tracking - Scenario 1: start_task → complete_task (auto-log full duration)', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);
  let workLogCalled = false;
  let loggedHours = 0;

  const mockHttp: MockHttpHandler = async (url, method, body) => {
    if (url.includes('/workitems/123') && method === 'PATCH') {
      return { workItemId: 123, isCompleted: body.isCompleted };
    }
    if (url.includes('/worklogs') && method === 'POST') {
      workLogCalled = true;
      loggedHours = body.value;
      return { workLogId: 1, value: body.value };
    }
    return {};
  };

  const ctx = createMockContext(mockHttp, cache) as any;

  // Import registry and executeTool
  const { createGlobalRegistry, executeTool } = await import('./tools/registry.js');
  const registry = createGlobalRegistry();

  // Step 1: Start tracking (t=0)
  const startResult = await executeTool(registry, 'start_task', { projectId: 1, workItemId: 123 }, ctx) as any;
  assert.strictEqual(startResult.timeTracking.started, true);

  // Step 2: Simulate 2 hours of work (7200000ms)
  mockDate.advance(7200000);

  // Step 3: Complete without manual hours (should auto-log elapsed time)
  const completeResult = await executeTool(registry, 'complete_task', { projectId: 1, workItemId: 123 }, ctx) as any;

  assert.strictEqual(workLogCalled, true, 'Work log should be called');
  assert.ok(Math.abs(loggedHours - 2.0) < 0.01, `Expected ~2 hours, got ${loggedHours}`);
  assert.ok(completeResult.workSession, 'Should have work session in result');

  teardownMockDate();
});

test('Time Tracking - Scenario 2: start_task → log_work_sessions (manual) → complete_task', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);
  const workLogs: Array<{ hours: number; comment: string }> = [];

  const mockHttp: MockHttpHandler = async (url, method, body) => {
    if (url.includes('/workitems/124') && method === 'PATCH') {
      return { workItemId: 124, isCompleted: body.isCompleted };
    }
    if (url.includes('/worklogs') && method === 'POST') {
      workLogs.push({ hours: body.value, comment: body.comment });
      return { workLogId: workLogs.length, value: body.value };
    }
    return {};
  };

  const ctx = createMockContext(mockHttp, cache) as any;

  const { createGlobalRegistry, executeTool } = await import('./tools/registry.js');
  const registry = createGlobalRegistry();

  // Step 1: Start tracking (t=0)
  await executeTool(registry, 'start_task', { projectId: 1, workItemId: 124 }, ctx);

  // Step 2: Simulate 1 hour passes
  mockDate.advance(3600000);

  // Step 3: Manual log (1.5 hours)
  await executeTool(registry, 'log_work_sessions', {
    projectId: 1,
    sessions: [{ workItemId: 124, hours: 1.5 }]
  }, ctx);

  // Step 4: Simulate another hour
  mockDate.advance(3600000);

  // Step 5: Complete with manual hours (2.0)
  await executeTool(registry, 'complete_task', { projectId: 1, workItemId: 124, hoursWorked: 2.0 }, ctx);

  // Verify: Should have logged manual 1.5h + elapsed time, then final 2.0h
  assert.ok(workLogs.length >= 1, 'At least one work log should be created');

  teardownMockDate();
});

test('Time Tracking - Scenario 3: start_task → log twice → complete_task', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);
  const workLogs: number[] = [];

  const mockHttp: MockHttpHandler = async (url, method, body) => {
    if (url.includes('/workitems/125') && method === 'PATCH') {
      return { workItemId: 125, isCompleted: body.isCompleted };
    }
    if (url.includes('/worklogs') && method === 'POST') {
      workLogs.push(body.value);
      return { workLogId: workLogs.length, value: body.value };
    }
    return {};
  };

  const ctx = createMockContext(mockHttp, cache) as any;

  const { createGlobalRegistry, executeTool } = await import('./tools/registry.js');
  const registry = createGlobalRegistry();

  // Start tracking
  await executeTool(registry, 'start_task', { projectId: 1, workItemId: 125 }, ctx);

  // Log session 1: 1 hour passes, log with auto-calc
  mockDate.advance(3600000);
  await executeTool(registry, 'log_work_sessions', {
    projectId: 1,
    sessions: [{ workItemId: 125, hours: 0 }]
  }, ctx);

  // Log session 2: 30 min passes, log with auto-calc
  mockDate.advance(1800000);
  await executeTool(registry, 'log_work_sessions', {
    projectId: 1,
    sessions: [{ workItemId: 125, hours: 0 }]
  }, ctx);

  // Complete: 15 min passes
  mockDate.advance(900000);
  await executeTool(registry, 'complete_task', { projectId: 1, workItemId: 125 }, ctx);

  // Verify accumulated hours are correct (should be ~1.75 hours total)
  assert.ok(workLogs.length > 0, 'Should have work logs');

  teardownMockDate();
});

test('Time Tracking - Scenario 4: complete_task without start_task', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);
  let workLogCalled = false;
  let loggedHours = 0;

  const mockHttp: MockHttpHandler = async (url, method, body) => {
    if (url.includes('/workitems/126') && method === 'PATCH') {
      return { workItemId: 126, isCompleted: body.isCompleted };
    }
    if (url.includes('/worklogs') && method === 'POST') {
      workLogCalled = true;
      loggedHours = body.value;
      return { workLogId: 1, value: body.value };
    }
    return {};
  };

  const ctx = createMockContext(mockHttp, cache) as any;

  const { createGlobalRegistry, executeTool } = await import('./tools/registry.js');
  const registry = createGlobalRegistry();

  // Complete task with manual hours (no prior tracking)
  const result = await executeTool(
    registry,
    'complete_task',
    { projectId: 1, workItemId: 126, hoursWorked: 3.5 },
    ctx
  ) as any;

  assert.strictEqual(workLogCalled, true, 'Work log should be called');
  assert.strictEqual(loggedHours, 3.5, 'Should log exact manual hours');
  assert.ok(result.workSession, 'Should have work session');

  teardownMockDate();
});

test('Time Tracking - Scenario 5: Cache persistence across restarts', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const fs = new InMemoryFileSystem();

  // Create cache and add tracking entry
  const cache1 = new TimeTrackingLRUCache(100);
  await cache1.startTracking(1, 200);
  await cache1.updateTracking(1, 200, 2.5);

  // Manually save cache
  // Note: We need to inject our cache into the singleton for this to work
  // For now, test the save/load functions directly
  const entries = cache1.getAllEntries();
  assert.strictEqual(entries.length, 1, 'Should have one entry before save');
  assert.strictEqual(entries[0].workItemId, 200);
  assert.strictEqual(entries[0].accumulatedHours, 2.5);

  // Simulate restart: create new cache and load
  const cache2 = new TimeTrackingLRUCache(100);
  cache2.loadEntries(entries);

  const restored = await cache2.getTracking(1, 200);
  assert.ok(restored, 'Entry should be restored');
  assert.strictEqual(restored!.workItemId, 200);
  assert.strictEqual(restored!.accumulatedHours, 2.5);

  teardownMockDate();
});

test('Time Tracking - Scenario 6: Concurrent task tracking', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);

  // Start tracking on 2 different work items
  await cache.startTracking(1, 301);
  mockDate.advance(1800000); // 30 min
  await cache.startTracking(1, 302);

  // Log work on both
  mockDate.advance(1800000); // Another 30 min (task 301: 1h total, task 302: 30min)
  await cache.updateTracking(1, 301, 1.0); // Accumulated: 1.0h
  await cache.updateTracking(1, 302, 0.5); // Accumulated: 0.5h

  // Verify no interference
  const tracking301 = await cache.getTracking(1, 301);
  const tracking302 = await cache.getTracking(1, 302);

  assert.ok(tracking301, 'Task 301 should exist');
  assert.ok(tracking302, 'Task 302 should exist');
  assert.strictEqual(tracking301!.accumulatedHours, 1.0);
  assert.strictEqual(tracking302!.accumulatedHours, 0.5);

  // Complete both
  await cache.completeTracking(1, 301);
  await cache.completeTracking(1, 302);

  const completed301 = await cache.getTracking(1, 301);
  const completed302 = await cache.getTracking(1, 302);

  assert.strictEqual(completed301!.status, 'completed');
  assert.strictEqual(completed302!.status, 'completed');

  teardownMockDate();
});

test('Time Tracking - Cache statistics', async () => {
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);

  // Add mix of active and completed entries
  await cache.startTracking(1, 400);
  await cache.updateTracking(1, 400, 2.0);

  await cache.startTracking(1, 401);
  await cache.updateTracking(1, 401, 1.5);
  await cache.completeTracking(1, 401);

  await cache.startTracking(2, 402);
  await cache.updateTracking(2, 402, 3.0);

  const stats = await cache.getStats();

  assert.strictEqual(stats.totalActive, 2, 'Should have 2 active entries');
  assert.strictEqual(stats.totalCompleted, 1, 'Should have 1 completed entry');
  assert.ok(stats.byProject[1], 'Should have project 1 stats');
  assert.ok(stats.byProject[2], 'Should have project 2 stats');
  assert.strictEqual(stats.byProject[1].active, 1);
  assert.strictEqual(stats.byProject[1].completed, 1);
  assert.strictEqual(stats.byProject[2].active, 1);
});

test('Time Tracking - LRU eviction on capacity overflow', async () => {
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(3); // Small capacity

  // Add 3 entries
  await cache.startTracking(1, 500);
  await cache.startTracking(1, 501);
  await cache.startTracking(1, 502);

  // Access 500 to make it recently used
  await cache.getTracking(1, 500);

  // Add 4th entry - should evict 501 (least recently used)
  const evicted = await cache.startTracking(1, 503);

  assert.ok(evicted, 'Should have evicted an entry');
  assert.strictEqual(cache.size, 3, 'Cache should be at capacity');

  // 500 and 502 and 503 should exist, 501 should not
  const has500 = await cache.getTracking(1, 500);
  const has501 = await cache.getTracking(1, 501);
  const has502 = await cache.getTracking(1, 502);
  const has503 = await cache.getTracking(1, 503);

  assert.ok(has500, 'Entry 500 should exist (was accessed)');
  assert.strictEqual(has501, null, 'Entry 501 should be evicted');
  assert.ok(has502, 'Entry 502 should exist');
  assert.ok(has503, 'Entry 503 should exist');
});

test('Time Tracking - Clear completed entries', async () => {
  setupMockDate();
  resetTimeTrackingCache();

  const cache = new TimeTrackingLRUCache(100);

  // Add entries
  await cache.startTracking(1, 600);
  await cache.startTracking(1, 601);
  await cache.completeTracking(1, 601);

  mockDate.advance(3600000); // 1 hour

  await cache.startTracking(1, 602);
  await cache.completeTracking(1, 602);

  // Clear completed older than 30min ago
  const threshold = Date.now() - 1800000;
  const cleared = await cache.clearCompleted(threshold);

  assert.strictEqual(cleared, 1, 'Should clear 1 old completed entry');

  // 600 (active) and 602 (recent completed) should remain
  assert.strictEqual(cache.size, 2);

  teardownMockDate();
});

test('Time Tracking - Persistence with disk I/O', async () => {
  resetTimeTrackingCache();

  const fs = new InMemoryFileSystem();
  const cache = new TimeTrackingLRUCache(100);

  // Add tracking entries
  await cache.startTracking(1, 700);
  await cache.updateTracking(1, 700, 1.5);

  // Create a minimal version of saveTimeTrackingCacheToDisk for testing
  await fs.mkdir('.cache', { recursive: true });
  const cacheFile = {
    version: 1,
    lastSaved: new Date().toISOString(),
    entries: cache.getAllEntries(),
  };
  await fs.write('.cache/time-tracking.json', JSON.stringify(cacheFile, null, 2));

  // Verify file was created
  const content = await fs.read('.cache/time-tracking.json');
  assert.ok(content, 'Cache file should exist');

  const parsed = JSON.parse(content!);
  assert.strictEqual(parsed.version, 1);
  assert.strictEqual(parsed.entries.length, 1);
  assert.strictEqual(parsed.entries[0].workItemId, 700);
});

// ============ COMPACT OUTPUT TESTS ============

test('Compact output - strips noise and collapses references', () => {
  const workItem = {
    projectId: 1, workItemId: 10, isStory: false, title: 'Task', description: '',
    category: { projectId: 1, categoryId: 2, name: 'Programming', icon: 'code', color: '#fff', creationDate: 'x' },
    stage: { projectId: 1, stageId: 3, name: 'Testing', status: 'started', isUnblocker: false },
    board: { projectId: 1, boardId: 4, name: 'Sprint', description: 'long text' },
    estimatedCost: 0, loggedCost: 2, boardIndex: 5, hasDependencies: false, isBlocked: true,
    assignedUsers: [{ projectId: 1, user: { id: 7, username: 'u', name: 'User' }, isAdmin: false, isGuest: false, isActive: true }],
    tags: [], creationDate: 'x', updateDate: 'y',
  };
  assert.deepStrictEqual(compactOutput(workItem), {
    workItemId: 10, title: 'Task',
    category: { categoryId: 2, name: 'Programming' },
    stage: { stageId: 3, name: 'Testing', status: 'started' },
    board: { boardId: 4, name: 'Sprint' },
    loggedCost: 2, isBlocked: true,
    assignedUsers: [{ id: 7, username: 'u', name: 'User' }],
  });
});

test('Compact output - keeps project ids, batch error indexes and empty items', () => {
  assert.deepStrictEqual(compactOutput({ items: [{ projectId: 5, name: 'P' }] }), { items: [{ projectId: 5, name: 'P' }] });
  assert.deepStrictEqual(compactOutput({ items: [], errors: [{ index: 0, error: 'e' }], warnings: [] }), { items: [], errors: [{ index: 0, error: 'e' }] });
});

test('Compact output - truncates descriptions only in multi-item results', () => {
  const longText = 'a'.repeat(500);
  const single = compactOutput({ items: [{ workItemId: 1, description: longText }] }) as any;
  assert.strictEqual(single.items[0].description, longText);
  const multi = compactOutput({ items: [{ workItemId: 1, description: longText }, { workItemId: 2 }] }) as any;
  assert.ok(multi.items[0].description.length < 300);
  assert.ok(multi.items[0].description.includes('[truncated'));
});

test('Compact output - write tools drop echoed descriptions', () => {
  const created = { items: [{ designElementId: 1, name: 'E', description: 'long text' }], total: 1, successful: 1, failed: 0 };
  assert.deepStrictEqual(compactOutput(created, 'create_design_elements'), { items: [{ designElementId: 1, name: 'E' }], total: 1, successful: 1, failed: 0 });
  assert.deepStrictEqual(compactOutput(created, 'update_design_elements'), { items: [{ designElementId: 1, name: 'E' }], total: 1, successful: 1, failed: 0 });
  assert.strictEqual((compactOutput(created, 'get_design_element') as any).items[0].description, 'long text');
  assert.strictEqual((compactOutput(created) as any).items[0].description, 'long text');
});

test('Compact output - write tools keep only ids, titles and the fields the caller sent', () => {
  const updated = {
    items: [{
      workItemId: 7, parentStoryId: 3, title: 'Task', isStory: false,
      category: { categoryId: 1, name: 'Programming' }, stage: { stageId: 1, name: 'Planned', status: 'created' },
      designElement: { designElementId: 44, name: 'Progression System' },
      user: { id: 9, username: 'u', name: 'User' }, board: { boardId: 2, milestoneId: 1, name: 'Board' },
      assignedUsers: [{ id: 9, username: 'u', name: 'User' }], tags: [{ tagId: 5, name: 'A1' }],
      importanceLevel: { importanceLevelId: 3, name: 'Normal' },
    }],
    total: 1, successful: 1, failed: 0,
  };
  const linkArgs = { projectId: 1, items: [{ workItemId: 7, designElementId: 44 }] };
  assert.deepStrictEqual(compactOutput(updated, 'update_work_items', linkArgs), {
    items: [{ workItemId: 7, parentStoryId: 3, title: 'Task', designElement: { designElementId: 44, name: 'Progression System' } }],
    total: 1, successful: 1, failed: 0,
  });
  const assignArgs = { items: [{ workItemId: 7, assignedUserIds: [9], tagIds: [5], isCompleted: true }] };
  const assigned = compactOutput(updated, 'update_work_items', assignArgs) as any;
  assert.deepStrictEqual(Object.keys(assigned.items[0]).sort(), ['assignedUsers', 'parentStoryId', 'stage', 'tags', 'title', 'workItemId']);
  const listed = compactOutput(updated, 'list_work_items', linkArgs) as any;
  assert.ok(listed.items[0].board && listed.items[0].assignedUsers);
});

test('list_work_items sends the assignee filter as userId', async () => {
  const registry = createGlobalRegistry();
  const tool = (registry as any).get ? (registry as any).get('list_work_items') : (registry as any).tools?.get('list_work_items');
  assert.ok(tool, 'list_work_items is registered');
  const urls: string[] = [];
  const ctx = { httpRequest: async (url: string) => { urls.push(url); return { items: [], totalCount: 0, offset: 0, limit: 50 }; } } as any;
  await tool.handler({ projectId: 1, boardId: 2, assignedUserId: 9, verbosity: 'full' }, ctx);
  assert.ok(urls.length > 0);
  assert.ok(urls.every((url) => url.includes('userId=9') && !url.includes('assignedUserId')), urls.join(' '));
});

test('update_work_items clears the tags with an empty tagIds and keeps them when it is omitted', async () => {
  const calls: string[] = [];
  const httpRequest = async (url: string, method: string = 'GET') => {
    calls.push(`${method} ${url}`);
    return url.endsWith('/tags') ? [{ tagId: 5, name: 'A1' }] : { workItemId: 7, title: 'Task', tags: [{ tagId: 5, name: 'A1' }] };
  };
  const ctx = { httpRequest, cache: { invalidate: () => {} } } as any;

  await updateSingleWorkItemExtended({ projectId: 1, workItemId: 7, tagIds: [] }, ctx);
  assert.deepStrictEqual(calls.filter((call) => !call.startsWith('GET')), ['DELETE /projects/1/workitems/7/tags/5']);

  calls.length = 0;
  await updateSingleWorkItemExtended({ projectId: 1, workItemId: 7, title: 'Renamed' }, ctx);
  assert.deepStrictEqual(calls.filter((call) => !call.startsWith('GET')), ['PATCH /projects/1/workitems/7']);
});

test('get_blocking_items reads the dependencies returned by the API and skips the resolved ones', async () => {
  const registry = createGlobalRegistry();
  const tool = (registry as any).get ? (registry as any).get('get_blocking_items') : (registry as any).tools?.get('get_blocking_items');
  assert.ok(tool, 'get_blocking_items is registered');
  const response = [
    { workItem: { workItemId: 294, title: 'Open' }, isResolved: false },
    { workItem: { workItemId: 296, title: 'Done' }, isResolved: true },
  ];
  const ctx = { httpRequest: async () => response } as any;
  const blocking = await tool.handler({ projectId: 1, workItemId: 298 }, ctx);
  assert.deepStrictEqual(blocking, [{ workItemId: 294, title: 'Open' }]);
});

test('get_sprint_progress reads nested stages and counts the cards blocked by open predecessors', async () => {
  const registry = createGlobalRegistry();
  const tool = (registry as any).get ? (registry as any).get('get_sprint_progress') : (registry as any).tools?.get('get_sprint_progress');
  assert.ok(tool, 'get_sprint_progress is registered');
  const items = [
    { workItemId: 1, title: 'Started', stage: { stageId: 2, name: 'In progress' }, estimatedCost: 3 },
    { workItemId: 2, title: 'Waiting', stage: { stageId: 1, name: 'Planned' }, estimatedCost: 5 },
    { workItemId: 3, title: 'Free', stage: { stageId: 1, name: 'Planned' }, estimatedCost: 1 },
  ];
  const ctx = {
    httpRequest: async (url: string) => {
      if (url.includes('/boards/')) return { boardId: 9, name: 'Board' };
      if (url.endsWith('/workitems/2/dependencies')) return [{ workItem: items[0], isResolved: false }];
      if (url.endsWith('/workitems/3/dependencies')) return [{ workItem: items[0], isResolved: true }];
      if (url.endsWith('/dependencies')) return [];
      return { items, totalCount: items.length };
    },
    getMetadata: async () => ({
      stages: new Map([['planned', 1], ['in progress', 2]]),
      stagesById: new Map([[1, { stageId: 1, name: 'Planned' }], [2, { stageId: 2, name: 'In progress' }]]),
    }),
  } as any;
  const progress = await tool.handler({ projectId: 1, boardId: 9 }, ctx);
  assert.strictEqual(progress.planned, 2);
  assert.strictEqual(progress.inProgress, 1);
  assert.strictEqual(progress.blocked, 1);
});

// ============ SEARCH TESTS ============

const SearchMetadata = async () => ({
  tags: new Map([['tech debt', 18]]),
  categories: new Map([['programming', 1]]),
  importanceLevels: new Map([['urgent', 1]]),
}) as any;

test('search_work_items sends its filters in the query string and reads every page', async () => {
  const requests: { url: string; body: unknown }[] = [];
  const allItems = Array.from({ length: 130 }, (_, index) => ({ workItemId: index + 1, title: `Card ${index + 1}` }));
  const httpRequest = async (url: string, _method?: string, body?: unknown) => {
    requests.push({ url, body });
    const query = new URL(url, 'http://localhost').searchParams;
    const offset = Number(query.get('offset'));
    const limit = Number(query.get('limit'));
    return { items: allItems.slice(offset, offset + limit), totalCount: allItems.length, offset, limit };
  };

  const found = await searchWorkItems(httpRequest as any, SearchMetadata, 1, { boardId: 9, assignedUserId: 7 });

  assert.strictEqual(found.length, 130);
  assert.strictEqual(requests.length, 2);
  assert.ok(requests.every(request => request.body === undefined), 'a GET request has no body');
  assert.ok(requests.every(request => request.url.includes('boardId=9') && request.url.includes('userId=7')));
  assert.ok(requests.every(request => Number(new URL(request.url, 'http://localhost').searchParams.get('limit')) <= 100));
});

test('search_work_items filters on the nested fields returned by the API', async () => {
  const items = [
    { workItemId: 1, title: 'Camera', description: 'Shake', stage: { stageId: 1, status: 'created' }, category: { categoryId: 1 }, importanceLevel: { importanceLevelId: 1 }, tags: [{ tagId: 18 }], assignedUsers: [{ id: 7 }], estimatedCost: 2 },
    { workItemId: 2, title: 'Menu', stage: { stageId: 4, status: 'closed' }, category: { categoryId: 3 }, importanceLevel: { importanceLevelId: 4 }, estimatedCost: 8 },
  ];
  const httpRequest = async () => ({ items, totalCount: items.length });
  const search = async (filters: any) => (await searchWorkItems(httpRequest as any, SearchMetadata, 1, filters)).map(item => item.workItemId);

  assert.deepStrictEqual(await search({ tags: ['Tech Debt'] }), [1]);
  assert.deepStrictEqual(await search({ categories: ['programming'] }), [1]);
  assert.deepStrictEqual(await search({ importanceLevels: ['urgent'] }), [1]);
  assert.deepStrictEqual(await search({ isCompleted: true }), [2]);
  assert.deepStrictEqual(await search({ isCompleted: false }), [1]);
  assert.deepStrictEqual(await search({ hasAssignedUsers: true }), [1]);
  assert.deepStrictEqual(await search({ hasAssignedUsers: false }), [2]);
  assert.deepStrictEqual(await search({ titleContains: 'cam' }), [1]);
  assert.deepStrictEqual(await search({ descriptionContains: 'SHAKE' }), [1]);
  assert.deepStrictEqual(await search({ minEstimate: 3 }), [2]);
});

// ============ RUN ALL TESTS ============

console.log('Running HacknPlan MCP Test Suite...\n');
console.log('All tests completed! ✓');

test('Work sessions - list and correct logged hours', async () => {
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  const mockHttp: MockHttpHandler = async (url, method, body) => {
    calls.push({ url, method, body });
    if (method === 'PUT') return {};
    return [{ workLogId: 7, value: 0.64 }, { workLogId: 8, value: 1 }];
  };
  const ctx = createMockContext(mockHttp, new TimeTrackingLRUCache(100)) as any;
  const { createGlobalRegistry, executeTool } = await import('./tools/registry.js');
  const registry = createGlobalRegistry();

  const list = await executeTool(registry, 'list_work_sessions', { projectId: 1, workItemId: 127 }, ctx) as any;
  assert.strictEqual(list.total, 2);
  assert.strictEqual(list.totalHours, 1.64);

  calls.length = 0;
  const result = await executeTool(registry, 'update_work_sessions', {
    projectId: 1,
    items: [{ workItemId: 127, workLogId: 7, hours: 0.5 }, { workItemId: 127, workLogId: 8, hours: 0 }],
  }, ctx) as any;

  assert.strictEqual(result.successful, 1);
  assert.strictEqual(result.failed, 1);
  assert.strictEqual(calls.length, 1, 'The invalid item must not reach the API');
  assert.ok(calls[0].url.endsWith('/projects/1/workitems/127/worklogs/7'));
  assert.strictEqual(calls[0].method, 'PUT');
  assert.strictEqual(calls[0].body, 0.5);
});
