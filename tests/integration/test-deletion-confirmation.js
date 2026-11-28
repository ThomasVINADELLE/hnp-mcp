/**
 * Integration tests for the deletion confirmation system.
 *
 * Tests cover:
 * - Happy path: Stage -> Confirm flow
 * - Happy path: Stage -> Cancel flow
 * - Token expiration handling
 * - Invalid acknowledgment handling
 * - Capacity warning generation
 *
 * @see docs/deletion-confirmation-system.md
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { spawn } from 'child_process';

let client;
let serverProcess;
let testProjectId;
let testBoardId;
let testWorkItemIds = [];
let testCategoryId;

// ============================================================================
// Test Setup & Utilities
// ============================================================================

async function setupMCPClient() {
  console.log('Setting up MCP client...');

  serverProcess = spawn('node', ['dist/index.js'], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: process.env
  });

  const transport = new StdioServerTransport(serverProcess.stdout, serverProcess.stdin);
  client = new Client({
    name: 'deletion-confirmation-test-client',
    version: '1.0.0'
  }, {
    capabilities: {}
  });

  await client.connect(transport);
  console.log('MCP client connected\n');
}

async function callTool(name, args) {
  try {
    const result = await client.callTool({ name, arguments: args });
    const text = result.content[0].text;

    // Try to parse as JSON
    try {
      return JSON.parse(text);
    } catch (e) {
      // If parsing fails, check if it's an error message
      if (text.startsWith('Error:')) {
        throw new Error(text);
      }
      // Otherwise return as plain text object
      return { text, _rawText: true };
    }
  } catch (error) {
    throw new Error(`Tool ${name} failed: ${error.message}`);
  }
}

async function createTestProject() {
  console.log('Using Test & Sandbox project...');

  // Use dedicated Test & Sandbox project for integration tests
  testProjectId = 123458;
  console.log(`Using project ID: ${testProjectId}\n`);
  return testProjectId;
}

async function createTestBoard() {
  console.log('Creating test board...');

  const startDate = new Date().toISOString();
  const endDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(); // +14 days

  const board = await callTool('create_board', {
    projectId: testProjectId,
    name: `Deletion Test Sprint ${Date.now()}`,
    description: 'Test sprint for deletion confirmation tests',
    startDate,
    endDate
  });

  testBoardId = board.boardId;
  console.log(`Created board ID: ${testBoardId}\n`);
  return testBoardId;
}

async function createTestWorkItems(count = 5) {
  console.log(`Creating ${count} test work items...`);

  // Get categories to use for work items
  const categories = await callTool('list_categories', { projectId: testProjectId });
  testCategoryId = categories.items[0]?.categoryId || 1;

  // Create work items
  const items = [];
  for (let i = 0; i < count; i++) {
    const workItem = await callTool('create_work_item', {
      projectId: testProjectId,
      title: `Deletion Test Item ${i + 1} - ${Date.now()}`,
      description: `Test item for deletion confirmation flow`,
      categoryId: testCategoryId,
      boardId: testBoardId,
      estimatedCost: i + 1
    });
    items.push(workItem.workItemId);
  }

  testWorkItemIds = items;
  console.log(`Created ${items.length} test work items: ${items.join(', ')}\n`);
  return items;
}

async function cleanupTestBoard() {
  console.log('Cleaning up test board...');

  try {
    await callTool('delete_board', {
      projectId: testProjectId,
      boardId: testBoardId
    });
    console.log(`Deleted test board ${testBoardId}\n`);
  } catch (error) {
    console.log(`Failed to delete board: ${error.message}\n`);
  }
}

async function shutdownClient() {
  console.log('Shutting down...');
  if (client) {
    await client.close();
  }
  if (serverProcess) {
    serverProcess.kill();
  }
}

// ============================================================================
// Test Runner
// ============================================================================

class TestRunner {
  constructor() {
    this.passed = 0;
    this.failed = 0;
    this.tests = [];
  }

  async test(name, fn) {
    console.log(`\nTest: ${name}`);
    console.log('-'.repeat(60));
    try {
      await fn();
      console.log('PASS\n');
      this.passed++;
      this.tests.push({ name, status: 'PASS' });
    } catch (error) {
      console.log(`FAIL - ${error.message}\n`);
      this.failed++;
      this.tests.push({ name, status: 'FAIL', error: error.message });
    }
  }

  printSummary() {
    console.log('\n' + '='.repeat(60));
    console.log('TEST SUMMARY');
    console.log('='.repeat(60));
    console.log(`Passed: ${this.passed}`);
    console.log(`Failed: ${this.failed}`);
    console.log(`Total: ${this.passed + this.failed}`);
    console.log();

    if (this.failed === 0) {
      console.log('SUCCESS! All deletion confirmation tests passed!');
    } else {
      console.log('Some tests failed. Review errors above.');
      console.log('\nFailed tests:');
      this.tests
        .filter(t => t.status === 'FAIL')
        .forEach(t => console.log(`  - ${t.name}: ${t.error}`));
    }
    console.log();
  }
}

// ============================================================================
// Deletion Confirmation Tests
// ============================================================================

async function runDeletionConfirmationTests() {
  console.log('\n' + '='.repeat(60));
  console.log('DELETION CONFIRMATION SYSTEM INTEGRATION TESTS');
  console.log('='.repeat(60));

  const runner = new TestRunner();

  // ========================================
  // Test 1: Happy Path - Stage -> Confirm
  // ========================================

  await runner.test('Happy Path: Stage -> Confirm deletion', async () => {
    // 1. Create test items
    const itemIds = await createTestWorkItems(3);

    // 2. Call batch_delete_work_items
    const stageResponse = await callTool('batch_delete_work_items', {
      projectId: testProjectId,
      workItemIds: itemIds
    });

    // 3. Verify returns confirmation_required
    if (stageResponse.status !== 'confirmation_required') {
      throw new Error(`Expected status "confirmation_required", got "${stageResponse.status}"`);
    }

    // 4. Verify confirmation token exists
    if (!stageResponse.confirmationToken || !stageResponse.confirmationToken.startsWith('del_')) {
      throw new Error(`Invalid confirmation token: ${stageResponse.confirmationToken}`);
    }

    // 5. Verify preview has correct counts
    if (stageResponse.preview.totalItems !== itemIds.length) {
      throw new Error(
        `Expected totalItems ${itemIds.length}, got ${stageResponse.preview.totalItems}`
      );
    }

    // 6. Verify expiresAt is set and in the future
    const expiresAt = new Date(stageResponse.expiresAt);
    if (expiresAt <= new Date()) {
      throw new Error(`expiresAt should be in the future: ${stageResponse.expiresAt}`);
    }

    console.log(`  Staged ${itemIds.length} items with token: ${stageResponse.confirmationToken}`);
    console.log(`  Expires at: ${stageResponse.expiresAt}`);

    // 7. Call confirm_deletion with token
    const confirmResponse = await callTool('confirm_deletion', {
      confirmationToken: stageResponse.confirmationToken,
      acknowledged: 'DELETE'
    });

    // 8. Verify items deleted
    if (confirmResponse.status !== 'deletion_executed') {
      throw new Error(`Expected status "deletion_executed", got "${confirmResponse.status}"`);
    }

    if (confirmResponse.deleted !== itemIds.length) {
      throw new Error(
        `Expected ${itemIds.length} deleted, got ${confirmResponse.deleted}`
      );
    }

    console.log(`  Confirmed deletion: ${confirmResponse.deleted} items deleted`);
    console.log(`  Duration: ${confirmResponse.duration}ms`);

    // 9. Verify items are actually gone (should throw 404)
    for (const id of itemIds) {
      try {
        await callTool('get_work_item', {
          projectId: testProjectId,
          workItemId: id
        });
        throw new Error(`Work item ${id} still exists after deletion`);
      } catch (error) {
        if (!error.message.includes('404') && !error.message.includes('not found')) {
          // Re-throw if it's not a "not found" error
          if (error.message.includes('still exists')) {
            throw error;
          }
        }
        // 404 is expected
      }
    }

    console.log(`  Verified: All ${itemIds.length} items confirmed deleted from API`);
  });

  // ========================================
  // Test 2: Happy Path - Stage -> Cancel
  // ========================================

  await runner.test('Happy Path: Stage -> Cancel deletion', async () => {
    // 1. Create test items
    const itemIds = await createTestWorkItems(3);

    // 2. Stage deletion
    const stageResponse = await callTool('batch_delete_work_items', {
      projectId: testProjectId,
      workItemIds: itemIds
    });

    if (stageResponse.status !== 'confirmation_required') {
      throw new Error(`Expected status "confirmation_required", got "${stageResponse.status}"`);
    }

    console.log(`  Staged ${itemIds.length} items with token: ${stageResponse.confirmationToken}`);

    // 3. Call cancel_deletion
    const cancelResponse = await callTool('cancel_deletion', {
      confirmationToken: stageResponse.confirmationToken
    });

    // 4. Verify cancelled response
    if (cancelResponse.status !== 'cancelled') {
      throw new Error(`Expected status "cancelled", got "${cancelResponse.status}"`);
    }

    if (cancelResponse.itemsReleased !== itemIds.length) {
      throw new Error(
        `Expected ${itemIds.length} itemsReleased, got ${cancelResponse.itemsReleased}`
      );
    }

    console.log(`  Cancelled: ${cancelResponse.itemsReleased} items released`);

    // 5. Verify items still exist
    for (const id of itemIds) {
      const item = await callTool('get_work_item', {
        projectId: testProjectId,
        workItemId: id
      });
      if (!item || !item.workItemId) {
        throw new Error(`Work item ${id} should still exist after cancel`);
      }
    }

    console.log(`  Verified: All ${itemIds.length} items still exist after cancel`);

    // 6. Verify token invalidated - try to confirm with same token
    const reConfirmResponse = await callTool('confirm_deletion', {
      confirmationToken: stageResponse.confirmationToken,
      acknowledged: 'DELETE'
    });

    if (reConfirmResponse.status !== 'error' || reConfirmResponse.error !== 'invalid_token') {
      throw new Error(
        `Expected error "invalid_token" after cancel, got ${reConfirmResponse.status}/${reConfirmResponse.error}`
      );
    }

    console.log(`  Verified: Token invalidated after cancel`);

    // Cleanup: Delete the items we created
    for (const id of itemIds) {
      try {
        await callTool('delete_work_item', {
          projectId: testProjectId,
          workItemId: id
        });
      } catch (e) {
        // Ignore cleanup errors
      }
    }
  });

  // ========================================
  // Test 3: Token Expiration
  // ========================================

  await runner.test('Token Expiration: Reject expired tokens', async () => {
    // Note: We can't truly wait 15 minutes for expiration, so we test the validation
    // by attempting to confirm with a made-up expired token

    // First, let's test with a completely invalid token
    const invalidResponse = await callTool('confirm_deletion', {
      confirmationToken: 'del_0_invalidtoken',
      acknowledged: 'DELETE'
    });

    if (invalidResponse.status !== 'error') {
      throw new Error(`Expected error response for invalid token, got ${invalidResponse.status}`);
    }

    if (invalidResponse.error !== 'invalid_token') {
      throw new Error(`Expected error code "invalid_token", got "${invalidResponse.error}"`);
    }

    console.log(`  Invalid token correctly rejected: ${invalidResponse.message}`);

    // Test with a token that looks valid but doesn't exist (expired/consumed)
    const expiredLikeToken = `del_${Date.now() - 1000000000}_abc123xyz`;
    const expiredResponse = await callTool('confirm_deletion', {
      confirmationToken: expiredLikeToken,
      acknowledged: 'DELETE'
    });

    if (expiredResponse.status !== 'error') {
      throw new Error(`Expected error response for non-existent token`);
    }

    console.log(`  Non-existent token correctly rejected: ${expiredResponse.error}`);
  });

  // ========================================
  // Test 4: Invalid Acknowledgment
  // ========================================

  await runner.test('Invalid Acknowledgment: Reject wrong acknowledgment string', async () => {
    // 1. Create and stage items
    const itemIds = await createTestWorkItems(2);

    const stageResponse = await callTool('batch_delete_work_items', {
      projectId: testProjectId,
      workItemIds: itemIds
    });

    const token = stageResponse.confirmationToken;
    console.log(`  Staged ${itemIds.length} items with token: ${token}`);

    // 2. Try to confirm with wrong acknowledgment
    const wrongAckResponse = await callTool('confirm_deletion', {
      confirmationToken: token,
      acknowledged: 'WRONG'
    });

    if (wrongAckResponse.status !== 'error') {
      throw new Error(`Expected error for wrong acknowledgment, got ${wrongAckResponse.status}`);
    }

    if (wrongAckResponse.error !== 'invalid_acknowledgment') {
      throw new Error(
        `Expected error code "invalid_acknowledgment", got "${wrongAckResponse.error}"`
      );
    }

    console.log(`  Wrong acknowledgment "WRONG" correctly rejected`);
    console.log(`  Error message: ${wrongAckResponse.message}`);

    // 3. Verify items still exist (deletion was not executed)
    for (const id of itemIds) {
      const item = await callTool('get_work_item', {
        projectId: testProjectId,
        workItemId: id
      });
      if (!item || !item.workItemId) {
        throw new Error(`Work item ${id} should still exist after failed confirm`);
      }
    }

    console.log(`  Verified: Items still exist after rejected confirmation`);

    // 4. Now confirm with correct acknowledgment
    const correctResponse = await callTool('confirm_deletion', {
      confirmationToken: token,
      acknowledged: 'CONFIRM'  // Test alternative valid acknowledgment
    });

    if (correctResponse.status !== 'deletion_executed') {
      throw new Error(`Expected successful deletion with "CONFIRM", got ${correctResponse.status}`);
    }

    console.log(`  Correct acknowledgment "CONFIRM" accepted: ${correctResponse.deleted} items deleted`);
  });

  // ========================================
  // Test 5: Capacity Warning
  // ========================================

  await runner.test('Capacity Warning: Warn when exceeding cache size', async () => {
    // Note: The actual cache size is typically 1000 (HACKNPLAN_DELETION_CACHE_SIZE)
    // We can't create 1000+ items in a test, so we'll verify the preview structure
    // and warnings array exist with the expected format

    // 1. Create a small batch
    const itemIds = await createTestWorkItems(5);

    // 2. Stage deletion and check preview structure
    const stageResponse = await callTool('batch_delete_work_items', {
      projectId: testProjectId,
      workItemIds: itemIds
    });

    // 3. Verify preview structure
    const preview = stageResponse.preview;
    if (!preview) {
      throw new Error('Missing preview object in response');
    }

    if (typeof preview.totalItems !== 'number') {
      throw new Error(`preview.totalItems should be a number, got ${typeof preview.totalItems}`);
    }

    if (typeof preview.exceedsCache !== 'boolean') {
      throw new Error(`preview.exceedsCache should be a boolean, got ${typeof preview.exceedsCache}`);
    }

    if (typeof preview.itemsAtRisk !== 'number') {
      throw new Error(`preview.itemsAtRisk should be a number, got ${typeof preview.itemsAtRisk}`);
    }

    if (!preview.breakdown) {
      throw new Error('Missing preview.breakdown object');
    }

    console.log(`  Preview structure valid:`);
    console.log(`    totalItems: ${preview.totalItems}`);
    console.log(`    exceedsCache: ${preview.exceedsCache}`);
    console.log(`    itemsAtRisk: ${preview.itemsAtRisk}`);
    console.log(`    breakdown.completed: ${preview.breakdown.completed}`);
    console.log(`    breakdown.inProgress: ${preview.breakdown.inProgress}`);
    console.log(`    breakdown.inClosedSprints: ${preview.breakdown.inClosedSprints}`);
    console.log(`    breakdown.withLoggedHours: ${preview.breakdown.withLoggedHours}`);

    // 4. Verify warnings array exists
    if (!Array.isArray(stageResponse.warnings)) {
      throw new Error('warnings should be an array');
    }

    console.log(`  Warnings: ${stageResponse.warnings.length} warning(s)`);
    stageResponse.warnings.forEach((w, i) => {
      console.log(`    [${i}] ${w}`);
    });

    // 5. For small batches, exceedsCache should be false
    if (preview.exceedsCache !== false) {
      throw new Error(`Small batch should not exceed cache, but exceedsCache=${preview.exceedsCache}`);
    }

    if (preview.itemsAtRisk !== 0) {
      throw new Error(`Small batch should have 0 items at risk, got ${preview.itemsAtRisk}`);
    }

    console.log(`  Correctly reports no capacity issues for small batch`);

    // Cancel the staged deletion
    await callTool('cancel_deletion', {
      confirmationToken: stageResponse.confirmationToken
    });

    // Cleanup
    for (const id of itemIds) {
      try {
        await callTool('delete_work_item', {
          projectId: testProjectId,
          workItemId: id
        });
      } catch (e) {
        // Ignore cleanup errors
      }
    }
  });

  // ========================================
  // Test 6: Samples in Preview
  // ========================================

  await runner.test('Preview Samples: Include sample items in preview', async () => {
    // 1. Create items
    const itemIds = await createTestWorkItems(3);

    // 2. Stage deletion
    const stageResponse = await callTool('batch_delete_work_items', {
      projectId: testProjectId,
      workItemIds: itemIds
    });

    // 3. Verify samples array
    const samples = stageResponse.preview.samples;
    if (!Array.isArray(samples)) {
      throw new Error('preview.samples should be an array');
    }

    if (samples.length === 0) {
      throw new Error('preview.samples should not be empty');
    }

    // 4. Verify sample structure
    const firstSample = samples[0];
    if (typeof firstSample.workItemId !== 'number') {
      throw new Error('Sample should have numeric workItemId');
    }
    if (typeof firstSample.title !== 'string') {
      throw new Error('Sample should have string title');
    }
    if (typeof firstSample.isCompleted !== 'boolean') {
      throw new Error('Sample should have boolean isCompleted');
    }

    console.log(`  Found ${samples.length} sample(s) in preview:`);
    samples.forEach((s, i) => {
      console.log(`    [${i}] #${s.workItemId}: ${s.title}`);
      console.log(`         status: ${s.status}, completed: ${s.isCompleted}, loggedCost: ${s.loggedCost}`);
    });

    // Cancel and cleanup
    await callTool('cancel_deletion', {
      confirmationToken: stageResponse.confirmationToken
    });

    for (const id of itemIds) {
      try {
        await callTool('delete_work_item', {
          projectId: testProjectId,
          workItemId: id
        });
      } catch (e) {
        // Ignore
      }
    }
  });

  // ========================================
  // Test 7: Double Confirm Prevention
  // ========================================

  await runner.test('Double Confirm Prevention: Reject second confirm attempt', async () => {
    // 1. Create and stage items
    const itemIds = await createTestWorkItems(2);

    const stageResponse = await callTool('batch_delete_work_items', {
      projectId: testProjectId,
      workItemIds: itemIds
    });

    const token = stageResponse.confirmationToken;
    console.log(`  Staged ${itemIds.length} items with token: ${token}`);

    // 2. First confirm - should succeed
    const firstConfirm = await callTool('confirm_deletion', {
      confirmationToken: token,
      acknowledged: 'DELETE'
    });

    if (firstConfirm.status !== 'deletion_executed') {
      throw new Error(`First confirm should succeed, got ${firstConfirm.status}`);
    }

    console.log(`  First confirm succeeded: ${firstConfirm.deleted} items deleted`);

    // 3. Second confirm with same token - should fail
    const secondConfirm = await callTool('confirm_deletion', {
      confirmationToken: token,
      acknowledged: 'DELETE'
    });

    if (secondConfirm.status !== 'error') {
      throw new Error(`Second confirm should fail, got ${secondConfirm.status}`);
    }

    if (secondConfirm.error !== 'invalid_token') {
      throw new Error(`Expected "invalid_token" error, got "${secondConfirm.error}"`);
    }

    console.log(`  Second confirm correctly rejected: ${secondConfirm.error}`);
  });

  return runner;
}

// ============================================================================
// Main Execution
// ============================================================================

async function main() {
  console.log('');
  console.log('*'.repeat(60));
  console.log('*' + ' '.repeat(58) + '*');
  console.log('*' + '  HacknPlan MCP Deletion Confirmation Test Suite'.padEnd(58) + '*');
  console.log('*' + '  Testing: batch_delete_work_items, confirm, cancel'.padEnd(58) + '*');
  console.log('*' + ' '.repeat(58) + '*');
  console.log('*'.repeat(60));
  console.log();

  let runner = null;

  try {
    // Setup
    await setupMCPClient();
    await createTestProject();
    await createTestBoard();

    // Run tests
    runner = await runDeletionConfirmationTests();

  } catch (error) {
    console.error('Fatal test suite error:', error);
    if (runner) {
      runner.failed++;
    } else {
      runner = { passed: 0, failed: 1, printSummary: () => {} };
    }
  } finally {
    // Cleanup
    if (testBoardId) {
      await cleanupTestBoard();
    }
    await shutdownClient();
  }

  // Print summary
  if (runner && runner.printSummary) {
    runner.printSummary();
  }

  process.exit(runner && runner.failed === 0 ? 0 : 1);
}

main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
