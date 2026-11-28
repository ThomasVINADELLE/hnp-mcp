/**
 * Comprehensive unit tests for name resolution utilities
 *
 * Tests all resolution functions with edge cases:
 * - Valid IDs (should pass through)
 * - Valid names (should resolve to IDs)
 * - Invalid IDs (should throw with helpful error)
 * - Invalid names (should throw with list command suggestion)
 * - Duplicate names (ambiguous match error)
 * - Empty strings (should reject)
 * - Case insensitivity (should work)
 * - Special characters in names
 * - Mixed arrays (IDs + names for tags)
 */

import {
  resolveTagIds,
  resolveCategoryId,
  resolveImportanceLevelId,
  resolveProjectId,
  resolveWorkItemId,
  resolveProjectIdFromName
} from '../../dist/utils/resolution.js';

// ============================================================================
// Test Utilities
// ============================================================================

let testCount = 0;
let passCount = 0;
let failCount = 0;

function test(name, fn) {
  testCount++;
  process.stdout.write(`\nTest ${testCount}: ${name}\n`);
  try {
    fn();
    passCount++;
    console.log('  ✅ PASS');
  } catch (error) {
    failCount++;
    console.log('  ❌ FAIL');
    console.log(`  Error: ${error.message}`);
    if (error.stack) {
      console.log(`  Stack: ${error.stack.split('\n').slice(1, 3).join('\n')}`);
    }
  }
}

async function testAsync(name, fn) {
  testCount++;
  process.stdout.write(`\nTest ${testCount}: ${name}\n`);
  try {
    await fn();
    passCount++;
    console.log('  ✅ PASS');
  } catch (error) {
    failCount++;
    console.log('  ❌ FAIL');
    console.log(`  Error: ${error.message}`);
    if (error.stack) {
      console.log(`  Stack: ${error.stack.split('\n').slice(1, 3).join('\n')}`);
    }
  }
}

function assertEquals(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\n  Expected: ${JSON.stringify(expected)}\n  Got: ${JSON.stringify(actual)}`);
  }
}

function assertThrows(fn, expectedMessagePattern, message) {
  let thrown = false;
  let actualMessage = '';
  try {
    fn();
  } catch (error) {
    thrown = true;
    actualMessage = error.message;
    if (expectedMessagePattern && !actualMessage.includes(expectedMessagePattern)) {
      throw new Error(`${message}\n  Expected message to contain: "${expectedMessagePattern}"\n  Got: "${actualMessage}"`);
    }
  }
  if (!thrown) {
    throw new Error(`${message}\n  Expected function to throw but it didn't`);
  }
}

async function assertThrowsAsync(fn, expectedMessagePattern, message) {
  let thrown = false;
  let actualMessage = '';
  try {
    await fn();
  } catch (error) {
    thrown = true;
    actualMessage = error.message;
    if (expectedMessagePattern && !actualMessage.includes(expectedMessagePattern)) {
      throw new Error(`${message}\n  Expected message to contain: "${expectedMessagePattern}"\n  Got: "${actualMessage}"`);
    }
  }
  if (!thrown) {
    throw new Error(`${message}\n  Expected function to throw but it didn't`);
  }
}

// ============================================================================
// Mock Data & Helpers
// ============================================================================

/**
 * Creates a mock metadata object with configurable data
 */
function createMockMetadata(config = {}) {
  const {
    tags = [
      { tagId: 1, name: 'vulkan' },
      { tagId: 2, name: 'performance' },
      { tagId: 3, name: 'bug-fix' },
      { tagId: 4, name: 'special!@#chars' }
    ],
    categories = [
      { categoryId: 10, name: 'programming' },
      { categoryId: 11, name: 'design' },
      { categoryId: 12, name: 'UPPERCASE' }
    ],
    importanceLevels = [
      { importanceLevelId: 20, name: 'urgent' },
      { importanceLevelId: 21, name: 'high' },
      { importanceLevelId: 22, name: 'normal' },
      { importanceLevelId: 23, name: 'low' }
    ]
  } = config;

  const tagsMap = new Map();
  const tagsByIdMap = new Map();
  tags.forEach(tag => {
    tagsMap.set(tag.name.toLowerCase(), tag.tagId);
    tagsByIdMap.set(tag.tagId, tag);
  });

  const categoriesMap = new Map();
  const categoriesByIdMap = new Map();
  categories.forEach(cat => {
    categoriesMap.set(cat.name.toLowerCase(), cat.categoryId);
    categoriesByIdMap.set(cat.categoryId, cat);
  });

  const importanceLevelsMap = new Map();
  const importanceLevelsByIdMap = new Map();
  importanceLevels.forEach(level => {
    importanceLevelsMap.set(level.name.toLowerCase(), level.importanceLevelId);
    importanceLevelsByIdMap.set(level.importanceLevelId, level);
  });

  return {
    tags: tagsMap,
    tagsById: tagsByIdMap,
    categories: categoriesMap,
    categoriesById: categoriesByIdMap,
    importanceLevels: importanceLevelsMap,
    importanceLevelsById: importanceLevelsByIdMap,
    users: new Map(),
    usersById: new Map(),
    stages: new Map(),
    stagesById: new Map()
  };
}

/**
 * Mock getMetadata function
 */
function createMockGetMetadata(metadata) {
  return async (projectId) => {
    if (projectId === 404) {
      throw new Error('Project not found');
    }
    return metadata;
  };
}

/**
 * Mock HTTP request function for work item resolution
 */
function createMockHttpRequest(workItems = []) {
  return async (endpoint) => {
    // Handle single work item fetch
    const singleMatch = endpoint.match(/\/projects\/(\d+)\/workitems\/(\d+)$/);
    if (singleMatch) {
      const workItemId = parseInt(singleMatch[2]);
      const item = workItems.find(w => w.workItemId === workItemId);
      if (!item) {
        const error = new Error('Not found');
        error.status = 404;
        throw error;
      }
      return item;
    }

    // Handle work items list
    const listMatch = endpoint.match(/\/projects\/(\d+)\/workitems$/);
    if (listMatch) {
      return workItems;
    }

    throw new Error('Unknown endpoint');
  };
}

/**
 * Mock project list getter
 */
function createMockProjectList(projects = []) {
  return async () => projects;
}

// ============================================================================
// Tests: resolveTagIds
// ============================================================================

console.log('═'.repeat(80));
console.log('TESTING: resolveTagIds');
console.log('═'.repeat(80));

await testAsync('resolveTagIds - valid name resolves to ID', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, ['vulkan']);
  assertEquals(result, [1], 'Should resolve "vulkan" to ID 1');
});

await testAsync('resolveTagIds - multiple valid names resolve to IDs', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, ['vulkan', 'performance']);
  assertEquals(result, [1, 2], 'Should resolve both tag names');
});

await testAsync('resolveTagIds - valid numeric ID passes through', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, [1]);
  assertEquals(result, [1], 'Should pass through valid numeric ID');
});

await testAsync('resolveTagIds - mixed names and IDs', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, ['vulkan', 2, 'bug-fix']);
  assertEquals(result, [1, 2, 3], 'Should handle mixed array of names and IDs');
});

await testAsync('resolveTagIds - case insensitive name matching', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, ['VULKAN', 'Performance', 'BUG-FIX']);
  assertEquals(result, [1, 2, 3], 'Should match names case-insensitively');
});

await testAsync('resolveTagIds - special characters in tag name', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, ['special!@#chars']);
  assertEquals(result, [4], 'Should handle special characters in tag names');
});

await testAsync('resolveTagIds - invalid tag name throws with helpful error', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  await assertThrowsAsync(
    async () => await resolveTagIds(getMetadata, 123, ['nonexistent']),
    'Unknown tag: "nonexistent". Use list_tags',
    'Should throw error with list_tags suggestion'
  );
});

await testAsync('resolveTagIds - invalid numeric ID throws with helpful error', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  await assertThrowsAsync(
    async () => await resolveTagIds(getMetadata, 123, [999]),
    'Invalid tag ID: 999. Use list_tags',
    'Should throw error for invalid numeric ID'
  );
});

await testAsync('resolveTagIds - empty array returns empty array', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, []);
  assertEquals(result, [], 'Should handle empty array');
});

// ============================================================================
// Tests: resolveCategoryId
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TESTING: resolveCategoryId');
console.log('═'.repeat(80));

await testAsync('resolveCategoryId - valid name resolves to ID', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveCategoryId(getMetadata, 123, 'programming');
  assertEquals(result, 10, 'Should resolve "programming" to ID 10');
});

await testAsync('resolveCategoryId - valid numeric ID passes through', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveCategoryId(getMetadata, 123, 10);
  assertEquals(result, 10, 'Should pass through valid numeric ID');
});

await testAsync('resolveCategoryId - case insensitive matching', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveCategoryId(getMetadata, 123, 'PROGRAMMING');
  assertEquals(result, 10, 'Should match case-insensitively');
});

await testAsync('resolveCategoryId - uppercase category name', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveCategoryId(getMetadata, 123, 'uppercase');
  assertEquals(result, 12, 'Should match UPPERCASE category');
});

await testAsync('resolveCategoryId - invalid category name throws with helpful error', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  try {
    await resolveCategoryId(getMetadata, 123, 'nonexistent');
    throw new Error('Should have thrown error');
  } catch (error) {
    // Enhanced error format from Phase 2 (#107)
    if (!error.message.includes('Unknown category: "nonexistent"')) {
      throw new Error(`Expected "Unknown category" in message, got: ${error.message}`);
    }
    if (!error.message.includes('Available categories in project #123:')) {
      throw new Error(`Expected available categories list, got: ${error.message}`);
    }
    if (!error.message.includes('"programming"')) {
      throw new Error(`Expected category options in error, got: ${error.message}`);
    }
  }
});

await testAsync('resolveCategoryId - invalid numeric ID throws with helpful error', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  await assertThrowsAsync(
    async () => await resolveCategoryId(getMetadata, 123, 999),
    'Invalid category ID: 999. Use list_categories',
    'Should throw error for invalid numeric ID'
  );
});

// ============================================================================
// Tests: resolveImportanceLevelId
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TESTING: resolveImportanceLevelId');
console.log('═'.repeat(80));

await testAsync('resolveImportanceLevelId - valid name resolves to ID', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveImportanceLevelId(getMetadata, 123, 'urgent');
  assertEquals(result, 20, 'Should resolve "urgent" to ID 20');
});

await testAsync('resolveImportanceLevelId - all standard levels work', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const urgent = await resolveImportanceLevelId(getMetadata, 123, 'urgent');
  const high = await resolveImportanceLevelId(getMetadata, 123, 'high');
  const normal = await resolveImportanceLevelId(getMetadata, 123, 'normal');
  const low = await resolveImportanceLevelId(getMetadata, 123, 'low');

  assertEquals([urgent, high, normal, low], [20, 21, 22, 23], 'Should resolve all standard levels');
});

await testAsync('resolveImportanceLevelId - valid numeric ID passes through', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveImportanceLevelId(getMetadata, 123, 20);
  assertEquals(result, 20, 'Should pass through valid numeric ID');
});

await testAsync('resolveImportanceLevelId - case insensitive matching', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveImportanceLevelId(getMetadata, 123, 'URGENT');
  assertEquals(result, 20, 'Should match case-insensitively');
});

await testAsync('resolveImportanceLevelId - invalid level throws with helpful error', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  try {
    await resolveImportanceLevelId(getMetadata, 123, 'super-urgent');
    throw new Error('Should have thrown error');
  } catch (error) {
    // Enhanced error format from Phase 2 (#114)
    if (!error.message.includes('Unknown importance level: "super-urgent"')) {
      throw new Error(`Expected "Unknown importance level" in message, got: ${error.message}`);
    }
    if (!error.message.includes('Available importance levels in project #123:')) {
      throw new Error(`Expected available levels list, got: ${error.message}`);
    }
    if (!error.message.includes('"urgent"') || !error.message.includes('"high"')) {
      throw new Error(`Expected level options in error, got: ${error.message}`);
    }
  }
});

await testAsync('resolveImportanceLevelId - invalid numeric ID throws with helpful error', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  await assertThrowsAsync(
    async () => await resolveImportanceLevelId(getMetadata, 123, 999),
    'Invalid importance level ID: 999',
    'Should throw error for invalid numeric ID'
  );
});

// ============================================================================
// Tests: resolveProjectId
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TESTING: resolveProjectId');
console.log('═'.repeat(80));

test('resolveProjectId - provided ID takes precedence', () => {
  const result = resolveProjectId(123, 456);
  assertEquals(result, 123, 'Should use provided ID over default');
});

test('resolveProjectId - falls back to default when no ID provided', () => {
  const result = resolveProjectId(undefined, 456);
  assertEquals(result, 456, 'Should use default when no ID provided');
});

test('resolveProjectId - throws when neither provided nor default', () => {
  assertThrows(
    () => resolveProjectId(undefined, null),
    'projectId required but not provided and HACKNPLAN_DEFAULT_PROJECT is not set',
    'Should throw ConfigurationError'
  );
});

test('resolveProjectId - handles null provided ID', () => {
  const result = resolveProjectId(null, 456);
  assertEquals(result, 456, 'Should treat null as undefined and use default');
});

test('resolveProjectId - zero is a valid project ID', () => {
  const result = resolveProjectId(0, 456);
  assertEquals(result, 0, 'Should accept 0 as valid project ID');
});

// ============================================================================
// Tests: resolveWorkItemId
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TESTING: resolveWorkItemId');
console.log('═'.repeat(80));

await testAsync('resolveWorkItemId - valid numeric ID resolves', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix authentication bug' },
    { workItemId: 101, title: 'Add dark mode' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  const result = await resolveWorkItemId(httpRequest, 123, 100);
  assertEquals(result.workItemId, 100, 'Should resolve numeric ID');
  assertEquals(result.matchType, 'id', 'Should indicate ID match');
});

await testAsync('resolveWorkItemId - invalid numeric ID throws with helpful error', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix authentication bug' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  await assertThrowsAsync(
    async () => await resolveWorkItemId(httpRequest, 123, 999),
    'Work item #999 not found in project 123',
    'Should throw error for non-existent work item ID'
  );
});

await testAsync('resolveWorkItemId - exact title match (case-insensitive)', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix authentication bug' },
    { workItemId: 101, title: 'Add dark mode' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  const result = await resolveWorkItemId(httpRequest, 123, 'fix authentication bug');
  assertEquals(result.workItemId, 100, 'Should match exact title case-insensitively');
  assertEquals(result.matchType, 'exact', 'Should indicate exact match');
});

await testAsync('resolveWorkItemId - substring match when no exact match', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix authentication bug' },
    { workItemId: 101, title: 'Add dark mode' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  const result = await resolveWorkItemId(httpRequest, 123, 'authentication');
  assertEquals(result.workItemId, 100, 'Should match by substring');
  assertEquals(result.matchType, 'substring', 'Should indicate substring match');
});

await testAsync('resolveWorkItemId - empty string throws helpful error', async () => {
  const workItems = [];
  const httpRequest = createMockHttpRequest(workItems);

  await assertThrowsAsync(
    async () => await resolveWorkItemId(httpRequest, 123, ''),
    'Work item name cannot be empty',
    'Should reject empty string'
  );
});

await testAsync('resolveWorkItemId - whitespace-only string throws helpful error', async () => {
  const workItems = [];
  const httpRequest = createMockHttpRequest(workItems);

  await assertThrowsAsync(
    async () => await resolveWorkItemId(httpRequest, 123, '   '),
    'Work item name cannot be empty',
    'Should reject whitespace-only string'
  );
});

await testAsync('resolveWorkItemId - no match throws EntityNotFoundError', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix authentication bug' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  try {
    await resolveWorkItemId(httpRequest, 123, 'nonexistent');
    throw new Error('Should have thrown EntityNotFoundError');
  } catch (error) {
    if (!error.message.includes('Work item not found')) {
      throw new Error(`Expected "Work item not found" in message, got: ${error.message}`);
    }
    if (!error.suggestion || !error.suggestion.includes('list_work_items')) {
      throw new Error(`Expected "list_work_items" in suggestion, got: ${error.suggestion}`);
    }
  }
});

await testAsync('resolveWorkItemId - multiple exact matches throws AmbiguousMatchError', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix bug' },
    { workItemId: 101, title: 'Fix Bug' }  // Same name, different case
  ];
  const httpRequest = createMockHttpRequest(workItems);

  await assertThrowsAsync(
    async () => await resolveWorkItemId(httpRequest, 123, 'fix bug'),
    'Multiple work items match',
    'Should throw ambiguous match error for duplicate titles'
  );
});

await testAsync('resolveWorkItemId - multiple substring matches throws AmbiguousMatchError', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix authentication bug' },
    { workItemId: 101, title: 'Fix validation bug' },
    { workItemId: 102, title: 'Fix parsing bug' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  await assertThrowsAsync(
    async () => await resolveWorkItemId(httpRequest, 123, 'bug'),
    'Multiple work items match',
    'Should throw ambiguous match error for multiple substring matches'
  );
});

await testAsync('resolveWorkItemId - exact match preferred over substring', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix bug in authentication' },
    { workItemId: 101, title: 'bug' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  const result = await resolveWorkItemId(httpRequest, 123, 'bug');
  assertEquals(result.workItemId, 101, 'Should prefer exact match over substring');
  assertEquals(result.matchType, 'exact', 'Should indicate exact match');
});

await testAsync('resolveWorkItemId - special characters in title', async () => {
  const workItems = [
    { workItemId: 100, title: 'Fix bug: authentication [CRITICAL]' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  const result = await resolveWorkItemId(httpRequest, 123, 'authentication [CRITICAL]');
  assertEquals(result.workItemId, 100, 'Should handle special characters');
});

// ============================================================================
// Tests: resolveProjectIdFromName
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TESTING: resolveProjectIdFromName');
console.log('═'.repeat(80));

await testAsync('resolveProjectIdFromName - numeric ID passes through', async () => {
  const projects = [];
  const getProjectList = createMockProjectList(projects);

  const result = await resolveProjectIdFromName(getProjectList, 123, null);
  assertEquals(result, 123, 'Should pass through numeric ID');
});

await testAsync('resolveProjectIdFromName - undefined falls back to default', async () => {
  const projects = [];
  const getProjectList = createMockProjectList(projects);

  const result = await resolveProjectIdFromName(getProjectList, undefined, 456);
  assertEquals(result, 456, 'Should use default when undefined');
});

await testAsync('resolveProjectIdFromName - exact name match', async () => {
  const projects = [
    { projectId: 100, name: 'Example Engine' },
    { projectId: 101, name: 'Test Project' }
  ];
  const getProjectList = createMockProjectList(projects);

  const result = await resolveProjectIdFromName(getProjectList, 'Example Engine', null);
  assertEquals(result, 100, 'Should match exact project name');
});

await testAsync('resolveProjectIdFromName - case insensitive exact match', async () => {
  const projects = [
    { projectId: 100, name: 'Example Engine' }
  ];
  const getProjectList = createMockProjectList(projects);

  const result = await resolveProjectIdFromName(getProjectList, 'example engine', null);
  assertEquals(result, 100, 'Should match case-insensitively');
});

await testAsync('resolveProjectIdFromName - partial name match', async () => {
  const projects = [
    { projectId: 100, name: 'Example Engine Project' }
  ];
  const getProjectList = createMockProjectList(projects);

  const result = await resolveProjectIdFromName(getProjectList, 'EXAMPLE', null);
  assertEquals(result, 100, 'Should match partial name');
});

await testAsync('resolveProjectIdFromName - empty string throws helpful error', async () => {
  const projects = [];
  const getProjectList = createMockProjectList(projects);

  await assertThrowsAsync(
    async () => await resolveProjectIdFromName(getProjectList, '', null),
    'Project name cannot be empty',
    'Should reject empty string'
  );
});

await testAsync('resolveProjectIdFromName - whitespace-only string throws helpful error', async () => {
  const projects = [];
  const getProjectList = createMockProjectList(projects);

  await assertThrowsAsync(
    async () => await resolveProjectIdFromName(getProjectList, '   ', null),
    'Project name cannot be empty',
    'Should reject whitespace-only string'
  );
});

await testAsync('resolveProjectIdFromName - no default and no identifier throws helpful error', async () => {
  const projects = [];
  const getProjectList = createMockProjectList(projects);

  await assertThrowsAsync(
    async () => await resolveProjectIdFromName(getProjectList, undefined, null),
    'projectId required. Provide project name, ID, or set HACKNPLAN_DEFAULT_PROJECT',
    'Should provide helpful error when no project specified'
  );
});

await testAsync('resolveProjectIdFromName - unknown project name throws with available list', async () => {
  const projects = [
    { projectId: 100, name: 'Project A' },
    { projectId: 101, name: 'Project B' }
  ];
  const getProjectList = createMockProjectList(projects);

  await assertThrowsAsync(
    async () => await resolveProjectIdFromName(getProjectList, 'Unknown', null),
    'Unknown project: "Unknown". Available projects:',
    'Should list available projects'
  );
});

await testAsync('resolveProjectIdFromName - multiple partial matches throws ambiguous error', async () => {
  const projects = [
    { projectId: 100, name: 'Test Project Alpha' },
    { projectId: 101, name: 'Test Project Beta' }
  ];
  const getProjectList = createMockProjectList(projects);

  await assertThrowsAsync(
    async () => await resolveProjectIdFromName(getProjectList, 'Test', null),
    'Ambiguous project name "Test" matches multiple projects',
    'Should throw ambiguous match error'
  );
});

await testAsync('resolveProjectIdFromName - exact match preferred over partial', async () => {
  const projects = [
    { projectId: 100, name: 'Test' },
    { projectId: 101, name: 'Test Project' }
  ];
  const getProjectList = createMockProjectList(projects);

  const result = await resolveProjectIdFromName(getProjectList, 'test', null);
  assertEquals(result, 100, 'Should prefer exact match over partial');
});

// ============================================================================
// Edge Cases & Integration Tests
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TESTING: Edge Cases & Integration');
console.log('═'.repeat(80));

await testAsync('Edge case: Tag name with leading/trailing whitespace', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  // Note: Current implementation doesn't trim input, but compares lowercase
  // This test documents current behavior
  await assertThrowsAsync(
    async () => await resolveTagIds(getMetadata, 123, ['  vulkan  ']),
    'Unknown tag',
    'Whitespace in tag name is not auto-trimmed (expected behavior)'
  );
});

await testAsync('Edge case: Work item title trimming', async () => {
  const workItems = [
    { workItemId: 100, title: 'Test' }
  ];
  const httpRequest = createMockHttpRequest(workItems);

  // Title search DOES trim the search term
  const result = await resolveWorkItemId(httpRequest, 123, '  Test  ');
  assertEquals(result.workItemId, 100, 'Work item search should trim whitespace');
});

await testAsync('Edge case: Empty tag array', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, []);
  assertEquals(result, [], 'Empty array should return empty array');
});

await testAsync('Edge case: Very long tag name', async () => {
  const longName = 'a'.repeat(1000);
  const metadata = createMockMetadata({
    tags: [{ tagId: 1, name: longName }]
  });
  const getMetadata = createMockGetMetadata(metadata);

  const result = await resolveTagIds(getMetadata, 123, [longName]);
  assertEquals(result, [1], 'Should handle very long tag names');
});

await testAsync('Integration: Resolve multiple entity types for work item creation', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  // Simulate resolving all entities needed to create a work item
  const tagIds = await resolveTagIds(getMetadata, 123, ['vulkan', 'performance']);
  const categoryId = await resolveCategoryId(getMetadata, 123, 'programming');
  const importanceLevelId = await resolveImportanceLevelId(getMetadata, 123, 'high');

  assertEquals(tagIds, [1, 2], 'Should resolve tag IDs');
  assertEquals(categoryId, 10, 'Should resolve category ID');
  assertEquals(importanceLevelId, 21, 'Should resolve importance level ID');
});

await testAsync('Integration: Mixed ID and name resolution in tags', async () => {
  const metadata = createMockMetadata();
  const getMetadata = createMockGetMetadata(metadata);

  // Mix of numeric IDs and string names
  const result = await resolveTagIds(getMetadata, 123, [1, 'performance', 3, 'bug-fix']);
  assertEquals(result, [1, 2, 3, 3], 'Should handle mixed array (note: duplicate 3 is expected)');
});

// ============================================================================
// Test Summary
// ============================================================================

console.log('\n' + '═'.repeat(80));
console.log('TEST SUMMARY');
console.log('═'.repeat(80));
console.log(`Total tests: ${testCount}`);
console.log(`Passed: ${passCount} ✅`);
console.log(`Failed: ${failCount} ❌`);

if (failCount === 0) {
  console.log('\n🎉 All tests passed!');
  console.log('\nCoverage Summary:');
  console.log('  ✅ Valid IDs pass through');
  console.log('  ✅ Valid names resolve to IDs');
  console.log('  ✅ Invalid IDs throw with helpful errors');
  console.log('  ✅ Invalid names throw with list command suggestions');
  console.log('  ✅ Ambiguous matches detected and reported');
  console.log('  ✅ Empty strings rejected appropriately');
  console.log('  ✅ Case insensitive matching works');
  console.log('  ✅ Special characters handled');
  console.log('  ✅ Mixed arrays (IDs + names) supported');
  console.log('  ✅ Enhanced error types used correctly');
  process.exit(0);
} else {
  console.log(`\n❌ ${failCount} test(s) failed`);
  process.exit(1);
}
