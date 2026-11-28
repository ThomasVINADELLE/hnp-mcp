/**
 * Comprehensive integration test for Bug #22 fixes
 * Creates a test project, populates it with test data, verifies fixes, then cleans up
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { spawn } from 'child_process';

let client;
let serverProcess;
let testProjectId;
let testBoardId;
let testWorkItemIds = [];

async function setupMCPClient() {
  console.log('🔧 Setting up MCP client...');

  serverProcess = spawn('node', ['dist/index.js'], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: process.env
  });

  const transport = new StdioServerTransport(serverProcess.stdout, serverProcess.stdin);
  client = new Client({
    name: 'integration-test-client',
    version: '1.0.0'
  }, {
    capabilities: {}
  });

  await client.connect(transport);
  console.log('✅ MCP client connected\n');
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
  console.log('📋 Creating test project...');

  const project = await callTool('create_project', {
    name: `Bug22Test_${Date.now()}`,
    description: 'Temporary test project for Bug #22 verification'
  });

  testProjectId = project.projectId;
  console.log(`✅ Created project ID: ${testProjectId}\n`);
  return testProjectId;
}

async function createTestBoard() {
  console.log('📅 Creating test board...');

  const startDate = new Date().toISOString();
  const endDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(); // +14 days

  const board = await callTool('create_board', {
    projectId: testProjectId,
    name: 'Test Sprint',
    description: 'Test sprint for Bug #22',
    startDate,
    endDate
  });

  testBoardId = board.boardId;
  console.log(`✅ Created board ID: ${testBoardId}\n`);
  return testBoardId;
}

async function createTestWorkItems() {
  console.log('📝 Creating test work items...');

  // Get categories to use for work items
  const categories = await callTool('list_categories', { projectId: testProjectId });
  const categoryId = categories.items[0]?.categoryId || 1;

  // Create multiple work items to test array handling
  const workItems = await callTool('batch_create_work_items', {
    projectId: testProjectId,
    workItems: [
      {
        title: 'Test Task 1 - API Response Handling',
        description: 'Testing array response handling',
        categoryId,
        boardId: testBoardId,
        estimatedCost: 5
      },
      {
        title: 'Test Task 2 - Pagination Support',
        description: 'Testing paginated response handling',
        categoryId,
        boardId: testBoardId,
        estimatedCost: 3
      },
      {
        title: 'Test Task 3 - Mixed Responses',
        description: 'Testing mixed array/object responses',
        categoryId,
        boardId: testBoardId,
        estimatedCost: 8
      },
      {
        title: 'Test Task 4 - Blocked',
        description: 'Testing blocked items',
        categoryId,
        boardId: testBoardId,
        estimatedCost: 2
      }
    ]
  });

  testWorkItemIds = workItems.created.map(item => item.workItemId);
  console.log(`✅ Created ${testWorkItemIds.length} work items\n`);
  return testWorkItemIds;
}

async function assignWorkItemsToMe() {
  console.log('👤 Assigning work items to current user...');

  const user = await callTool('get_current_user', {});
  const userId = user.userId || user.id;

  for (const workItemId of testWorkItemIds.slice(0, 2)) {
    await callTool('assign_work_item_to_me', {
      projectId: testProjectId,
      workItemId
    });
  }

  console.log(`✅ Assigned ${testWorkItemIds.slice(0, 2).length} items to user ${userId}\n`);
}

async function runBugFixTests() {
  console.log('═'.repeat(60));
  console.log('🧪 TESTING BUG #22 FIXES');
  console.log('═'.repeat(60));
  console.log();

  const results = {
    passed: 0,
    failed: 0,
    tests: []
  };

  // Test 1: get_my_current_tasks (Bug #22 - queries.ts line 344)
  console.log('Test 1: get_my_current_tasks');
  try {
    const result = await callTool('get_my_current_tasks', {
      projectId: testProjectId
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Returned ${result.total} tasks (expected 2)`);
      console.log(`   byStage: ${JSON.stringify(result.byStage)}`);
      console.log(`   totalEstimate: ${result.totalEstimate}h`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 2: get_my_tasks (utilities.ts line 172)
  console.log('Test 2: get_my_tasks');
  try {
    const result = await callTool('get_my_tasks', {
      projectId: testProjectId
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Returned ${result.total} tasks`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 3: get_incomplete_tasks (utilities.ts line 189)
  console.log('Test 3: get_incomplete_tasks');
  try {
    const result = await callTool('get_incomplete_tasks', {
      projectId: testProjectId
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Returned ${result.total} incomplete tasks (expected 4)`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 4: get_blockers (queries.ts line 450)
  console.log('Test 4: get_blockers');
  try {
    const result = await callTool('get_blockers', {
      projectId: testProjectId
    });

    if (result.blockedItems && Array.isArray(result.blockedItems) && typeof result.totalBlockedItems === 'number') {
      console.log(`✅ PASS - Found ${result.totalBlockedItems} blocked items`);
      console.log(`   Source: ${result.source}`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 5: list_work_items (work-items.ts line 112)
  console.log('Test 5: list_work_items');
  try {
    const result = await callTool('list_work_items', {
      projectId: testProjectId,
      limit: 10
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Returned ${result.items.length} of ${result.total} items (expected 4)`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 6: list_work_items_slim (advanced.ts line 169)
  console.log('Test 6: list_work_items_slim');
  try {
    const result = await callTool('list_work_items_slim', {
      projectId: testProjectId
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Returned ${result.items.length} slim items`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 7: get_active_sprint_overview (utilities.ts line 209)
  console.log('Test 7: get_active_sprint_overview');
  try {
    const result = await callTool('get_active_sprint_overview', {
      projectId: testProjectId
    });

    if (result.boards && Array.isArray(result.boards) && typeof result.totalActiveSprints === 'number') {
      console.log(`✅ PASS - Found ${result.totalActiveSprints} active sprint(s)`);
      if (result.boards[0]) {
        console.log(`   Sprint: ${result.boards[0].name} (${result.boards[0].totalTasks} tasks)`);
      }
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 8: get_sprint_summary (Bug #4 - advanced.ts line 385)
  console.log('Test 8: get_sprint_summary');
  try {
    const result = await callTool('get_sprint_summary', {
      projectId: testProjectId,
      boardId: testBoardId
    });

    if (typeof result.totalTasks === 'number' && typeof result.completedTasks === 'number') {
      console.log(`✅ PASS - Sprint: ${result.boardName}`);
      console.log(`   Tasks: ${result.completedTasks}/${result.totalTasks} complete`);
      console.log(`   Estimate: ${result.completedEstimate}h/${result.totalEstimate}h`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 9: list_boards (boards.ts line 60)
  console.log('Test 9: list_boards');
  try {
    const result = await callTool('list_boards', {
      projectId: testProjectId
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Found ${result.total} board(s)`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  // Test 10: list_categories (configuration.ts line 169)
  console.log('Test 10: list_categories');
  try {
    const result = await callTool('list_categories', {
      projectId: testProjectId
    });

    if (result.items && Array.isArray(result.items) && typeof result.total === 'number') {
      console.log(`✅ PASS - Found ${result.total} categories`);
      results.passed++;
    } else {
      throw new Error('Invalid response structure');
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
  }
  console.log();

  return results;
}

async function cleanupTestProject() {
  console.log('🧹 Cleaning up test project...');

  try {
    await callTool('delete_project', {
      projectId: testProjectId
    });
    console.log(`✅ Deleted test project ${testProjectId}\n`);
  } catch (error) {
    console.log(`⚠️  Failed to delete project: ${error.message}\n`);
  }
}

async function shutdownClient() {
  console.log('👋 Shutting down...');
  if (client) {
    await client.close();
  }
  if (serverProcess) {
    serverProcess.kill();
  }
}

async function main() {
  console.log('╔' + '═'.repeat(58) + '╗');
  console.log('║' + ' '.repeat(58) + '║');
  console.log('║' + '  HacknPlan MCP Bug #22 Integration Test Suite'.padEnd(58) + '║');
  console.log('║' + '  Array/Paginated Response Handling Verification'.padEnd(58) + '║');
  console.log('║' + ' '.repeat(58) + '║');
  console.log('╚' + '═'.repeat(58) + '╝');
  console.log();

  let results = { passed: 0, failed: 0 };

  try {
    // Setup
    await setupMCPClient();
    await createTestProject();
    await createTestBoard();
    await createTestWorkItems();
    await assignWorkItemsToMe();

    // Run tests
    results = await runBugFixTests();

    // Summary
    console.log('═'.repeat(60));
    console.log('📊 TEST SUMMARY');
    console.log('═'.repeat(60));
    console.log(`✅ Passed: ${results.passed}/10`);
    console.log(`❌ Failed: ${results.failed}/10`);
    console.log();

    if (results.failed === 0) {
      console.log('🎉 SUCCESS! All Bug #22 fixes verified!');
      console.log('   Array/paginated response handling works correctly across all tools.');
    } else {
      console.log('⚠️  Some tests failed. Review errors above.');
    }
    console.log();

  } catch (error) {
    console.error('❌ Test suite error:', error);
    results.failed++;
  } finally {
    // Cleanup
    if (testProjectId) {
      await cleanupTestProject();
    }
    await shutdownClient();
  }

  process.exit(results.failed > 0 ? 1 : 0);
}

main().catch(error => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});
