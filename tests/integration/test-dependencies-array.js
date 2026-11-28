/**
 * Integration tests for array-based dependency tools
 * Tests: add_work_item_dependencies, remove_work_item_dependencies
 */

// ============================================================================
// Test Utilities
// ============================================================================

let testCount = 0;
let passCount = 0;
let failCount = 0;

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
    console.log(`  Stack: ${error.stack}`);
  }
}

function assertEquals(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\n  Expected: ${JSON.stringify(expected)}\n  Got: ${JSON.stringify(actual)}`);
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

// ============================================================================
// Test Runner
// ============================================================================

async function callTool(toolName, args) {
  const url = `http://localhost:${process.env.MCP_SERVER_PORT || 3000}/tools/${toolName}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`HTTP ${response.status}: ${errorText}`);
  }

  const result = await response.json();
  return result;
}

// ============================================================================
// Integration Tests
// ============================================================================

const PROJECT_ID = parseInt(process.env.HACKNPLAN_DEFAULT_PROJECT || '123456');
let testWorkItems = [];

async function runTests() {
  console.log('\n========================================');
  console.log('Array-Based Dependency Tools Tests');
  console.log('========================================');

  // Test 1: Create test work items
  await testAsync('Create test work items for dependency testing', async () => {
    const response = await callTool('create_work_items', {
      projectId: PROJECT_ID,
      items: [
        {
          title: 'Dep Test - Predecessor 1 [auto-cleanup]',
          categoryId: 'programming',
          description: 'Test predecessor work item 1',
        },
        {
          title: 'Dep Test - Predecessor 2 [auto-cleanup]',
          categoryId: 'programming',
          description: 'Test predecessor work item 2',
        },
        {
          title: 'Dep Test - Successor [auto-cleanup]',
          categoryId: 'programming',
          description: 'Test successor work item that depends on predecessors',
        },
      ],
    });

    assertEquals(response.successful, 3, 'Should create 3 test work items');
    assertEquals(response.failed, 0, 'Should have no failures');
    testWorkItems = response.items;

    console.log(`  Created test work items: ${testWorkItems.map(wi => `#${wi.workItemId}`).join(', ')}`);
  });

  // Test 2: Add multiple dependencies
  await testAsync('Add multiple dependencies in single call', async () => {
    const [predecessor1, predecessor2, successor] = testWorkItems;

    const response = await callTool('add_work_item_dependencies', {
      projectId: PROJECT_ID,
      items: [
        {
          successorId: successor.workItemId,
          predecessorId: predecessor1.workItemId,
        },
        {
          successorId: successor.workItemId,
          predecessorId: predecessor2.workItemId,
        },
      ],
    });

    assertEquals(response.total, 2, 'Should process 2 dependencies');
    assertEquals(response.successful, 2, 'Should successfully add 2 dependencies');
    assertEquals(response.failed, 0, 'Should have no failures');
    assertEquals(response.errors.length, 0, 'Should have no errors');

    console.log(`  Added 2 dependencies to work item #${successor.workItemId}`);
  });

  // Test 3: Verify dependencies were created
  await testAsync('Verify dependencies were created', async () => {
    const [, , successor] = testWorkItems;

    const dependencies = await callTool('list_work_item_dependencies', {
      projectId: PROJECT_ID,
      workItemId: successor.workItemId,
    });

    assertTrue(Array.isArray(dependencies), 'Should return dependency array');
    assertEquals(dependencies.length, 2, 'Should have 2 dependencies');

    console.log(`  Verified 2 dependencies exist for work item #${successor.workItemId}`);
  });

  // Test 4: Remove multiple dependencies
  await testAsync('Remove multiple dependencies in single call', async () => {
    const [predecessor1, predecessor2, successor] = testWorkItems;

    const response = await callTool('remove_work_item_dependencies', {
      projectId: PROJECT_ID,
      items: [
        {
          successorId: successor.workItemId,
          predecessorId: predecessor1.workItemId,
        },
        {
          successorId: successor.workItemId,
          predecessorId: predecessor2.workItemId,
        },
      ],
    });

    assertEquals(response.total, 2, 'Should process 2 dependency removals');
    assertEquals(response.successful, 2, 'Should successfully remove 2 dependencies');
    assertEquals(response.failed, 0, 'Should have no failures');
    assertEquals(response.errors.length, 0, 'Should have no errors');

    console.log(`  Removed 2 dependencies from work item #${successor.workItemId}`);
  });

  // Test 5: Verify dependencies were removed
  await testAsync('Verify dependencies were removed', async () => {
    const [, , successor] = testWorkItems;

    const dependencies = await callTool('list_work_item_dependencies', {
      projectId: PROJECT_ID,
      workItemId: successor.workItemId,
    });

    assertTrue(Array.isArray(dependencies), 'Should return dependency array');
    assertEquals(dependencies.length, 0, 'Should have 0 dependencies after removal');

    console.log(`  Verified all dependencies removed from work item #${successor.workItemId}`);
  });

  // Test 6: Single dependency in array (edge case)
  await testAsync('Handle single dependency in array (edge case)', async () => {
    const [predecessor1, , successor] = testWorkItems;

    // Add single dependency
    const addResponse = await callTool('add_work_item_dependencies', {
      projectId: PROJECT_ID,
      items: [
        {
          successorId: successor.workItemId,
          predecessorId: predecessor1.workItemId,
        },
      ],
    });

    assertEquals(addResponse.successful, 1, 'Should add 1 dependency');

    // Verify
    const dependencies = await callTool('list_work_item_dependencies', {
      projectId: PROJECT_ID,
      workItemId: successor.workItemId,
    });
    assertEquals(dependencies.length, 1, 'Should have 1 dependency');

    // Remove single dependency
    const removeResponse = await callTool('remove_work_item_dependencies', {
      projectId: PROJECT_ID,
      items: [
        {
          successorId: successor.workItemId,
          predecessorId: predecessor1.workItemId,
        },
      ],
    });

    assertEquals(removeResponse.successful, 1, 'Should remove 1 dependency');

    console.log(`  Single-item array operations work correctly`);
  });

  // Test 7: Partial failures
  await testAsync('Handle partial failures gracefully', async () => {
    const [predecessor1, , successor] = testWorkItems;

    // Try to add one valid and one invalid dependency
    const response = await callTool('add_work_item_dependencies', {
      projectId: PROJECT_ID,
      items: [
        {
          successorId: successor.workItemId,
          predecessorId: predecessor1.workItemId,
        },
        {
          successorId: successor.workItemId,
          predecessorId: 999999, // Invalid predecessor ID
        },
      ],
    });

    assertEquals(response.total, 2, 'Should process 2 items');
    assertEquals(response.successful, 1, 'Should succeed for valid dependency');
    assertEquals(response.failed, 1, 'Should fail for invalid dependency');
    assertEquals(response.errors.length, 1, 'Should report 1 error');
    assertEquals(response.errors[0].index, 1, 'Error should be at index 1');

    console.log(`  Partial failure handled: ${response.successful} success, ${response.failed} failure`);

    // Cleanup: remove the successfully added dependency
    await callTool('remove_work_item_dependencies', {
      projectId: PROJECT_ID,
      items: [
        {
          successorId: successor.workItemId,
          predecessorId: predecessor1.workItemId,
        },
      ],
    });
  });

  // Test 8: Cleanup
  await testAsync('Cleanup test work items', async () => {
    const workItemIds = testWorkItems.map(wi => wi.workItemId);

    const response = await callTool('delete_work_items', {
      projectId: PROJECT_ID,
      workItemIds,
    });

    // delete_work_items uses confirmation flow
    assertDefined(response.confirmationToken, 'Should return confirmation token');
    assertEquals(response.staged, 3, 'Should stage 3 items for deletion');

    // Confirm deletion
    const confirmResponse = await callTool('confirm_deletion', {
      confirmationToken: response.confirmationToken,
      acknowledged: 'DELETE',
    });

    assertEquals(confirmResponse.deleted, 3, 'Should delete 3 work items');
    console.log(`  Cleaned up ${confirmResponse.deleted} test work items`);
  });

  // Print summary
  console.log('\n========================================');
  console.log('Test Summary');
  console.log('========================================');
  console.log(`Total: ${testCount}`);
  console.log(`Pass:  ${passCount}`);
  console.log(`Fail:  ${failCount}`);
  console.log('========================================\n');

  process.exit(failCount > 0 ? 1 : 0);
}

// Run tests if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runTests().catch(error => {
    console.error('Test runner failed:', error);
    process.exit(1);
  });
}
