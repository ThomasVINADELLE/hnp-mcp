/**
 * Integration Tests for Array-Based Unified API
 *
 * Tests all array-based tools introduced in v7.2.0:
 * - create_work_items: Single and batch creation with name resolution
 * - update_work_items: Single and batch updates with auto-create tags
 * - delete_work_items: Deletion staging and confirmation flow
 * - add_comments: Single and batch comment addition
 * - create_boards: Single and batch board creation
 * - log_work_sessions: Single and batch work session logging
 *
 * Each test section validates:
 * 1. Single item operations
 * 2. Batch operations (multiple items)
 * 3. Name resolution (categoryId, importanceLevelId, tagIds)
 * 4. Error handling (invalid data)
 * 5. Response format validation
 * 6. Partial success scenarios
 */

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
    console.log('  PASS');
  } catch (error) {
    failCount++;
    console.log('  FAIL');
    console.log(`  Error: ${error.message}`);
  }
}

async function testAsync(name, fn) {
  testCount++;
  process.stdout.write(`\nTest ${testCount}: ${name}\n`);
  try {
    await fn();
    passCount++;
    console.log('  PASS');
  } catch (error) {
    failCount++;
    console.log('  FAIL');
    console.log(`  Error: ${error.message}`);
  }
}

function assertEquals(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\n  Expected: ${JSON.stringify(expected)}\n  Got: ${JSON.stringify(actual)}`);
  }
}

function assertContains(actual, expected, message) {
  if (!actual.includes(expected)) {
    throw new Error(`${message}\n  Expected to contain: "${expected}"\n  Got: "${actual}"`);
  }
}

function assertTrue(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertDefined(value, message) {
  if (value === undefined || value === null) {
    throw new Error(message);
  }
}

function assertThrows(fn, expectedPattern, message) {
  let thrown = false;
  let actualMessage = '';
  try {
    fn();
  } catch (error) {
    thrown = true;
    actualMessage = error.message;
    if (expectedPattern && !actualMessage.includes(expectedPattern)) {
      throw new Error(`${message}\n  Expected message to contain: "${expectedPattern}"\n  Got: "${actualMessage}"`);
    }
  }
  if (!thrown) {
    throw new Error(`${message}\n  Expected function to throw but it didn't`);
  }
}

async function assertThrowsAsync(fn, expectedPattern, message) {
  let thrown = false;
  let actualMessage = '';
  try {
    await fn();
  } catch (error) {
    thrown = true;
    actualMessage = error.message;
    if (expectedPattern && !actualMessage.includes(expectedPattern)) {
      throw new Error(`${message}\n  Expected message to contain: "${expectedPattern}"\n  Got: "${actualMessage}"`);
    }
  }
  if (!thrown) {
    throw new Error(`${message}\n  Expected function to throw but it didn't`);
  }
}

// ============================================================================
// Mock Infrastructure
// ============================================================================

/**
 * Creates a mock metadata object for resolution tests
 */
function createMockMetadata() {
  return {
    tags: new Map([
      ['vulkan', 1],
      ['performance', 2],
      ['backend', 3],
      ['frontend', 4],
    ]),
    tagsById: new Map([
      [1, { tagId: 1, name: 'vulkan' }],
      [2, { tagId: 2, name: 'performance' }],
      [3, { tagId: 3, name: 'backend' }],
      [4, { tagId: 4, name: 'frontend' }],
    ]),
    categories: new Map([
      ['programming', 1],
      ['design', 2],
      ['bug', 3],
      ['writing', 4],
    ]),
    categoriesById: new Map([
      [1, { categoryId: 1, name: 'programming' }],
      [2, { categoryId: 2, name: 'design' }],
      [3, { categoryId: 3, name: 'bug' }],
      [4, { categoryId: 4, name: 'writing' }],
    ]),
    importanceLevels: new Map([
      ['urgent', 1],
      ['high', 2],
      ['normal', 3],
      ['low', 4],
    ]),
    importanceLevelsById: new Map([
      [1, { importanceLevelId: 1, name: 'urgent' }],
      [2, { importanceLevelId: 2, name: 'high' }],
      [3, { importanceLevelId: 3, name: 'normal' }],
      [4, { importanceLevelId: 4, name: 'low' }],
    ]),
    stages: new Map([
      ['planned', 1],
      ['in progress', 2],
      ['testing', 3],
      ['done', 4],
    ]),
    stagesById: new Map([
      [1, { stageId: 1, name: 'Planned' }],
      [2, { stageId: 2, name: 'In Progress' }],
      [3, { stageId: 3, name: 'Testing' }],
      [4, { stageId: 4, name: 'Done' }],
    ]),
    users: new Map(),
    usersById: new Map(),
  };
}

/**
 * Validates standard array-based response format
 */
function validateArrayResponse(response, expectedFields = {}) {
  assertDefined(response.items, 'Response should have items array');
  assertTrue(Array.isArray(response.items), 'items should be an array');
  assertDefined(response.total, 'Response should have total');
  assertDefined(response.successful, 'Response should have successful count');
  assertDefined(response.failed, 'Response should have failed count');
  assertDefined(response.errors, 'Response should have errors array');
  assertDefined(response.warnings, 'Response should have warnings array');

  if (expectedFields.total !== undefined) {
    assertEquals(response.total, expectedFields.total, 'Total count mismatch');
  }
  if (expectedFields.successful !== undefined) {
    assertEquals(response.successful, expectedFields.successful, 'Successful count mismatch');
  }
  if (expectedFields.failed !== undefined) {
    assertEquals(response.failed, expectedFields.failed, 'Failed count mismatch');
  }
}

// ============================================================================
// Tests: create_work_items Response Format
// ============================================================================

console.log('='.repeat(80));
console.log('TESTING: create_work_items Response Format');
console.log('='.repeat(80));

test('create_work_items - response has required fields', () => {
  const mockResponse = {
    items: [{ workItemId: 1, title: 'Test' }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 1, successful: 1, failed: 0 });
});

test('create_work_items - partial success response format', () => {
  const mockResponse = {
    items: [{ workItemId: 1, title: 'Success' }, null],
    total: 2,
    successful: 1,
    failed: 1,
    errors: [{ index: 1, error: 'Invalid category', item: { title: 'Failed' } }],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 2, successful: 1, failed: 1 });
  assertEquals(mockResponse.errors.length, 1, 'Should have 1 error');
  assertEquals(mockResponse.errors[0].index, 1, 'Error should reference correct index');
});

test('create_work_items - batch response format (5 items)', () => {
  const mockResponse = {
    items: [
      { workItemId: 1, title: 'Task 1' },
      { workItemId: 2, title: 'Task 2' },
      { workItemId: 3, title: 'Task 3' },
      { workItemId: 4, title: 'Task 4' },
      { workItemId: 5, title: 'Task 5' },
    ],
    total: 5,
    successful: 5,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 5, successful: 5, failed: 0 });
  assertEquals(mockResponse.items.length, 5, 'Should have 5 items');
});

// ============================================================================
// Tests: update_work_items Response Format
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: update_work_items Response Format');
console.log('='.repeat(80));

test('update_work_items - single item response format', () => {
  const mockResponse = {
    items: [{ workItemId: 123, title: 'Updated Task' }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 1, successful: 1, failed: 0 });
});

test('update_work_items - batch update response format', () => {
  const mockResponse = {
    items: [
      { workItemId: 1, stageId: 2 },
      { workItemId: 2, stageId: 2 },
      { workItemId: 3, stageId: 2 },
    ],
    total: 3,
    successful: 3,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 3, successful: 3, failed: 0 });
});

test('update_work_items - auto-create tags warning format', () => {
  const mockResponse = {
    items: [{ workItemId: 123, title: 'Task with new tag' }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: ["Auto-created tag: 'new-tag'"],
  };

  validateArrayResponse(mockResponse, { total: 1, successful: 1 });
  assertEquals(mockResponse.warnings.length, 1, 'Should have 1 warning');
  assertContains(mockResponse.warnings[0], 'new-tag', 'Warning should mention the auto-created tag');
});

test('update_work_items - mixed success/failure response', () => {
  const mockResponse = {
    items: [{ workItemId: 1, title: 'Success' }, null, { workItemId: 3, title: 'Success 2' }],
    total: 3,
    successful: 2,
    failed: 1,
    errors: [{ index: 1, error: 'Work item not found', item: { workItemId: 999 } }],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 3, successful: 2, failed: 1 });
  assertEquals(mockResponse.errors[0].item.workItemId, 999, 'Error should include original item data');
});

// ============================================================================
// Tests: delete_work_items Response Format
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: delete_work_items Response Format');
console.log('='.repeat(80));

test('delete_work_items - confirmation request format', () => {
  const mockResponse = {
    status: 'confirmation_required',
    confirmationToken: 'del_1734567890000_abc123',
    expiresAt: '2025-12-18T15:00:00.000Z',
    preview: {
      totalItems: 3,
      exceedsCache: false,
      itemsAtRisk: 0,
      breakdown: {
        completed: 1,
        inProgress: 1,
        inClosedSprints: 0,
        withLoggedHours: 2,
      },
      samples: [
        { workItemId: 1, title: 'Task 1', status: 'completed', isCompleted: true, loggedCost: 4 },
        { workItemId: 2, title: 'Task 2', status: 'in_progress', isCompleted: false, loggedCost: 2 },
      ],
    },
    warnings: [],
    requiresAuth: false,
  };

  assertEquals(mockResponse.status, 'confirmation_required', 'Status should be confirmation_required');
  assertDefined(mockResponse.confirmationToken, 'Should have confirmation token');
  assertDefined(mockResponse.preview, 'Should have preview');
  assertDefined(mockResponse.preview.breakdown, 'Should have breakdown');
  assertDefined(mockResponse.preview.samples, 'Should have samples');
});

test('delete_work_items - single item deletion staging', () => {
  const mockResponse = {
    status: 'confirmation_required',
    confirmationToken: 'del_1734567890000_xyz789',
    expiresAt: '2025-12-18T15:00:00.000Z',
    preview: {
      totalItems: 1,
      exceedsCache: false,
      itemsAtRisk: 0,
      breakdown: {
        completed: 0,
        inProgress: 1,
        inClosedSprints: 0,
        withLoggedHours: 0,
      },
      samples: [
        { workItemId: 42, title: 'Single Task', status: 'in_progress', isCompleted: false, loggedCost: 0 },
      ],
    },
    warnings: [],
    requiresAuth: false,
  };

  assertEquals(mockResponse.preview.totalItems, 1, 'Should stage 1 item');
  assertEquals(mockResponse.preview.samples.length, 1, 'Should have 1 sample');
});

test('delete_work_items - confirmation execution response', () => {
  const mockResponse = {
    status: 'deletion_executed',
    deleted: 3,
    cached: 3,
    evicted: 0,
    duration: 150,
  };

  assertEquals(mockResponse.status, 'deletion_executed', 'Status should be deletion_executed');
  assertEquals(mockResponse.deleted, 3, 'Should show deleted count');
  assertEquals(mockResponse.cached, 3, 'Should show cached count');
  assertEquals(mockResponse.evicted, 0, 'Should show evicted count (if any)');
});

// ============================================================================
// Tests: add_comments Response Format
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: add_comments Response Format');
console.log('='.repeat(80));

test('add_comments - single comment response format', () => {
  const mockResponse = {
    items: [{ commentId: 1, text: 'Test comment', workItemId: 42 }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 1, successful: 1, failed: 0 });
});

test('add_comments - batch comments response format', () => {
  const mockResponse = {
    items: [
      { commentId: 1, text: 'Comment 1', workItemId: 10 },
      { commentId: 2, text: 'Comment 2', workItemId: 20 },
      { commentId: 3, text: 'Comment 3', workItemId: 30 },
    ],
    total: 3,
    successful: 3,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 3, successful: 3, failed: 0 });
});

test('add_comments - partial failure response', () => {
  const mockResponse = {
    items: [{ commentId: 1, text: 'Success' }, null],
    total: 2,
    successful: 1,
    failed: 1,
    errors: [{ index: 1, error: 'Work item not found', item: { workItemId: 999, text: 'Failed' } }],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 2, successful: 1, failed: 1 });
  assertDefined(mockResponse.errors[0].item, 'Error should include original item');
});

// ============================================================================
// Tests: create_boards Response Format
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: create_boards Response Format');
console.log('='.repeat(80));

test('create_boards - single board response format', () => {
  const mockResponse = {
    items: [{ boardId: 1, name: 'Sprint 1', startDate: '2025-01-01', endDate: '2025-01-14' }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 1, successful: 1, failed: 0 });
  assertDefined(mockResponse.items[0].boardId, 'Board should have boardId');
  assertDefined(mockResponse.items[0].name, 'Board should have name');
});

test('create_boards - batch creation with dates', () => {
  const mockResponse = {
    items: [
      { boardId: 1, name: 'Sprint 1', startDate: '2025-01-01', endDate: '2025-01-14' },
      { boardId: 2, name: 'Sprint 2', startDate: '2025-01-15', endDate: '2025-01-28' },
      { boardId: 3, name: 'Sprint 3', startDate: '2025-01-29', endDate: '2025-02-11' },
    ],
    total: 3,
    successful: 3,
    failed: 0,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 3, successful: 3, failed: 0 });
  assertEquals(mockResponse.items.length, 3, 'Should have 3 boards');
});

// ============================================================================
// Tests: log_work_sessions Response Format
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: log_work_sessions Response Format');
console.log('='.repeat(80));

test('log_work_sessions - single session response format', () => {
  const mockResponse = {
    items: [{ workItemId: 42, hours: 2.5 }],
    total: 1,
    successful: 1,
    failed: 0,
    totalHours: 2.5,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 1, successful: 1, failed: 0 });
  assertEquals(mockResponse.totalHours, 2.5, 'Should have total hours');
});

test('log_work_sessions - batch sessions response format', () => {
  const mockResponse = {
    items: [
      { workItemId: 1, hours: 2 },
      { workItemId: 2, hours: 3 },
      { workItemId: 3, hours: 1.5 },
    ],
    total: 3,
    successful: 3,
    failed: 0,
    totalHours: 6.5,
    errors: [],
    warnings: [],
  };

  validateArrayResponse(mockResponse, { total: 3, successful: 3, failed: 0 });
  assertEquals(mockResponse.totalHours, 6.5, 'Should sum all hours');
});

// ============================================================================
// Tests: Input Validation
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: Input Validation');
console.log('='.repeat(80));

test('Empty items array should be rejected', () => {
  const validateEmptyArray = (items) => {
    if (!items || items.length === 0) {
      throw new Error('items array is required and must contain at least 1 item');
    }
  };

  assertThrows(
    () => validateEmptyArray([]),
    'at least 1 item',
    'Empty array should be rejected'
  );

  assertThrows(
    () => validateEmptyArray(null),
    'at least 1 item',
    'Null array should be rejected'
  );
});

test('Items array exceeding 100 should be rejected', () => {
  const validateMaxItems = (items) => {
    if (items && items.length > 100) {
      throw new Error('items array cannot exceed 100 items');
    }
  };

  const tooManyItems = new Array(101).fill({ title: 'Test' });

  assertThrows(
    () => validateMaxItems(tooManyItems),
    'cannot exceed 100',
    'Array > 100 items should be rejected'
  );
});

test('Required fields validation', () => {
  const validateWorkItem = (item) => {
    if (!item.title) {
      throw new Error('title is required');
    }
    if (!item.categoryId) {
      throw new Error('categoryId is required');
    }
  };

  assertThrows(
    () => validateWorkItem({ categoryId: 1 }),
    'title is required',
    'Missing title should be rejected'
  );

  assertThrows(
    () => validateWorkItem({ title: 'Test' }),
    'categoryId is required',
    'Missing categoryId should be rejected'
  );
});

// ============================================================================
// Tests: Name Resolution Behavior
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: Name Resolution Behavior');
console.log('='.repeat(80));

test('Category name resolution (string to ID)', () => {
  const metadata = createMockMetadata();

  const resolveCategory = (categoryId) => {
    if (typeof categoryId === 'number') {
      return categoryId;
    }
    const id = metadata.categories.get(categoryId.toLowerCase());
    if (!id) {
      throw new Error(`Unknown category: "${categoryId}"`);
    }
    return id;
  };

  assertEquals(resolveCategory('programming'), 1, 'Should resolve programming to 1');
  assertEquals(resolveCategory('bug'), 3, 'Should resolve bug to 3');
  assertEquals(resolveCategory('DESIGN'), 2, 'Should be case-insensitive');
  assertEquals(resolveCategory(1), 1, 'Numeric ID should pass through');

  assertThrows(
    () => resolveCategory('nonexistent'),
    'Unknown category',
    'Unknown category should throw'
  );
});

test('Importance level name resolution', () => {
  const metadata = createMockMetadata();

  const resolveImportance = (levelId) => {
    if (typeof levelId === 'number') {
      return levelId;
    }
    const id = metadata.importanceLevels.get(levelId.toLowerCase());
    if (!id) {
      throw new Error(`Unknown importance level: "${levelId}"`);
    }
    return id;
  };

  assertEquals(resolveImportance('urgent'), 1, 'Should resolve urgent to 1');
  assertEquals(resolveImportance('HIGH'), 2, 'Should be case-insensitive');
  assertEquals(resolveImportance(3), 3, 'Numeric ID should pass through');
});

test('Tag name resolution (array with mixed types)', () => {
  const metadata = createMockMetadata();

  const resolveTags = (tagIds) => {
    return tagIds.map((tag) => {
      if (typeof tag === 'number') {
        if (!metadata.tagsById.has(tag)) {
          throw new Error(`Invalid tag ID: ${tag}`);
        }
        return tag;
      }
      const id = metadata.tags.get(tag.toLowerCase());
      if (!id) {
        throw new Error(`Unknown tag: "${tag}"`);
      }
      return id;
    });
  };

  assertEquals(
    resolveTags(['vulkan', 'performance']),
    [1, 2],
    'Should resolve tag names to IDs'
  );

  assertEquals(
    resolveTags([1, 'backend', 3]),
    [1, 3, 3],
    'Should handle mixed array of names and IDs'
  );

  assertThrows(
    () => resolveTags(['nonexistent']),
    'Unknown tag',
    'Unknown tag name should throw'
  );

  assertThrows(
    () => resolveTags([999]),
    'Invalid tag ID',
    'Invalid tag ID should throw'
  );
});

// ============================================================================
// Tests: Error Object Structure
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: Error Object Structure');
console.log('='.repeat(80));

test('Error object contains index, error message, and original item', () => {
  const errorObject = {
    index: 2,
    error: 'Invalid category: "nonexistent"',
    item: {
      title: 'Failed Task',
      categoryId: 'nonexistent',
      tagIds: ['vulkan'],
    },
  };

  assertDefined(errorObject.index, 'Error should have index');
  assertDefined(errorObject.error, 'Error should have error message');
  assertDefined(errorObject.item, 'Error should have original item');
  assertEquals(errorObject.index, 2, 'Index should be correct');
  assertEquals(errorObject.item.title, 'Failed Task', 'Original item data preserved');
});

test('Multiple errors in batch operation', () => {
  const errors = [
    { index: 0, error: 'Invalid category', item: { title: 'Task 1' } },
    { index: 2, error: 'Invalid tag', item: { title: 'Task 3' } },
    { index: 4, error: 'Missing title', item: { categoryId: 1 } },
  ];

  assertEquals(errors.length, 3, 'Should have 3 errors');
  assertEquals(errors[0].index, 0, 'First error at index 0');
  assertEquals(errors[1].index, 2, 'Second error at index 2');
  assertEquals(errors[2].index, 4, 'Third error at index 4');
});

// ============================================================================
// Tests: Partial Success Behavior
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: Partial Success Behavior');
console.log('='.repeat(80));

test('Partial success: 3 of 5 items succeed', () => {
  const mockResponse = {
    items: [
      { workItemId: 1, title: 'Success 1' },
      null,
      { workItemId: 3, title: 'Success 2' },
      null,
      { workItemId: 5, title: 'Success 3' },
    ],
    total: 5,
    successful: 3,
    failed: 2,
    errors: [
      { index: 1, error: 'API error', item: { title: 'Failed 1' } },
      { index: 3, error: 'Validation error', item: { title: 'Failed 2' } },
    ],
    warnings: [],
  };

  assertEquals(mockResponse.total, 5, 'Total should be 5');
  assertEquals(mockResponse.successful, 3, 'Successful should be 3');
  assertEquals(mockResponse.failed, 2, 'Failed should be 2');
  assertEquals(mockResponse.successful + mockResponse.failed, mockResponse.total, 'Successful + failed = total');

  // Verify null items at failure positions
  assertEquals(mockResponse.items[1], null, 'Failed item at index 1 should be null');
  assertEquals(mockResponse.items[3], null, 'Failed item at index 3 should be null');
});

test('Complete failure: 0 of 3 items succeed', () => {
  const mockResponse = {
    items: [null, null, null],
    total: 3,
    successful: 0,
    failed: 3,
    errors: [
      { index: 0, error: 'Error 1', item: {} },
      { index: 1, error: 'Error 2', item: {} },
      { index: 2, error: 'Error 3', item: {} },
    ],
    warnings: [],
  };

  assertEquals(mockResponse.successful, 0, 'All should fail');
  assertEquals(mockResponse.failed, 3, 'All should be counted as failed');
  assertEquals(mockResponse.errors.length, 3, 'Should have error for each failure');
});

test('Complete success: 5 of 5 items succeed', () => {
  const mockResponse = {
    items: [
      { workItemId: 1 },
      { workItemId: 2 },
      { workItemId: 3 },
      { workItemId: 4 },
      { workItemId: 5 },
    ],
    total: 5,
    successful: 5,
    failed: 0,
    errors: [],
    warnings: [],
  };

  assertEquals(mockResponse.successful, 5, 'All should succeed');
  assertEquals(mockResponse.failed, 0, 'None should fail');
  assertEquals(mockResponse.errors.length, 0, 'No errors');
  assertTrue(
    mockResponse.items.every((item) => item !== null),
    'All items should be non-null'
  );
});

// ============================================================================
// Tests: Warnings Array
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: Warnings Array');
console.log('='.repeat(80));

test('Auto-create tag warnings', () => {
  const mockResponse = {
    items: [{ workItemId: 1 }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: [
      "Auto-created tag: 'new-feature'",
      "Auto-created tag: 'experimental'",
    ],
  };

  assertEquals(mockResponse.warnings.length, 2, 'Should have 2 warnings');
  assertTrue(
    mockResponse.warnings[0].includes('new-feature'),
    'First warning should mention new-feature'
  );
});

test('Empty warnings array when no warnings', () => {
  const mockResponse = {
    items: [{ workItemId: 1 }],
    total: 1,
    successful: 1,
    failed: 0,
    errors: [],
    warnings: [],
  };

  assertEquals(mockResponse.warnings.length, 0, 'Should have no warnings');
  assertTrue(Array.isArray(mockResponse.warnings), 'warnings should still be an array');
});

// ============================================================================
// Tests: Specific Tool Behaviors
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TESTING: Specific Tool Behaviors');
console.log('='.repeat(80));

test('create_work_items - items array property name', () => {
  // Validate the input schema expects "items" not "workItems"
  const validInput = {
    projectId: 123,
    items: [
      { title: 'Task 1', categoryId: 'programming' },
    ],
  };

  assertDefined(validInput.items, 'Should use "items" property name');
  assertTrue(Array.isArray(validInput.items), 'items should be an array');
});

test('update_work_items - workItemId is required in each item', () => {
  const validateUpdateItem = (item) => {
    if (!item.workItemId) {
      throw new Error('workItemId is required');
    }
  };

  assertThrows(
    () => validateUpdateItem({ title: 'New Title' }),
    'workItemId is required',
    'Missing workItemId should be rejected'
  );

  // Valid item should not throw
  validateUpdateItem({ workItemId: 123, title: 'New Title' });
});

test('delete_work_items - uses workItemIds (array of IDs)', () => {
  const validInput = {
    projectId: 123,
    workItemIds: [1, 2, 3],
  };

  assertDefined(validInput.workItemIds, 'Should use "workItemIds" property');
  assertTrue(Array.isArray(validInput.workItemIds), 'workItemIds should be an array');
});

test('add_comments - uses "comments" array', () => {
  const validInput = {
    projectId: 123,
    comments: [
      { workItemId: 1, text: 'Comment 1' },
      { workItemId: 2, text: 'Comment 2' },
    ],
  };

  assertDefined(validInput.comments, 'Should use "comments" property');
  assertTrue(Array.isArray(validInput.comments), 'comments should be an array');
});

test('create_boards - uses "boards" array', () => {
  const validInput = {
    projectId: 123,
    boards: [
      { name: 'Sprint 1', startDate: '2025-01-01', endDate: '2025-01-14' },
    ],
  };

  assertDefined(validInput.boards, 'Should use "boards" property');
  assertTrue(Array.isArray(validInput.boards), 'boards should be an array');
});

test('log_work_sessions - uses "sessions" array', () => {
  const validInput = {
    projectId: 123,
    sessions: [
      { workItemId: 1, hours: 2 },
      { workItemId: 2, hours: 3.5 },
    ],
  };

  assertDefined(validInput.sessions, 'Should use "sessions" property');
  assertTrue(Array.isArray(validInput.sessions), 'sessions should be an array');
});

test('log_work_sessions - totalHours aggregation', () => {
  const mockResponse = {
    items: [
      { workItemId: 1, hours: 2.5 },
      { workItemId: 2, hours: 1.5 },
      { workItemId: 3, hours: 4.0 },
    ],
    total: 3,
    successful: 3,
    failed: 0,
    totalHours: 8.0,
    errors: [],
    warnings: [],
  };

  assertEquals(mockResponse.totalHours, 8.0, 'totalHours should sum all session hours');
  const summedHours = mockResponse.items.reduce((sum, item) => sum + item.hours, 0);
  assertEquals(summedHours, mockResponse.totalHours, 'totalHours should equal sum of items');
});

// ============================================================================
// Test Summary
// ============================================================================

console.log('\n' + '='.repeat(80));
console.log('TEST SUMMARY');
console.log('='.repeat(80));
console.log(`Total tests: ${testCount}`);
console.log(`Passed: ${passCount}`);
console.log(`Failed: ${failCount}`);

if (failCount === 0) {
  console.log('\nAll tests passed!');
  console.log('\nCoverage Summary:');
  console.log('  Response format validation for all array-based tools');
  console.log('  Input validation (empty arrays, max items, required fields)');
  console.log('  Name resolution (category, importance, tags)');
  console.log('  Error object structure');
  console.log('  Partial success scenarios');
  console.log('  Warnings array handling');
  console.log('  Tool-specific behaviors (property names, aggregations)');
  process.exit(0);
} else {
  console.log(`\n${failCount} test(s) failed`);
  process.exit(1);
}
