/**
 * Comprehensive integration tests for workflow shortcut functions
 * Tests: start_task, complete_task, create_subtask
 *
 * Tests cover:
 * - Name resolution (task names vs IDs)
 * - Stage transitions (start_task moves to In Progress)
 * - Time logging (complete_task logs hours)
 * - Comment adding (both shortcuts can add comments)
 * - Subtask creation and parent linking
 * - Error scenarios (invalid IDs, duplicate names, etc.)
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { spawn } from 'child_process';

let client;
let serverProcess;
let testProjectId;
let testBoardId;
let testWorkItemIds = [];
let testParentStoryId;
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
    name: 'workflow-test-client',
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
    name: `Test Sprint ${Date.now()}`,
    description: 'Test sprint for workflow shortcuts',
    startDate,
    endDate
  });

  testBoardId = board.boardId;
  console.log(`Created board ID: ${testBoardId}\n`);
  return testBoardId;
}

async function setupTestData() {
  console.log('Setting up test work items...');

  // Get categories to use for work items
  const categories = await callTool('list_categories', { projectId: testProjectId });
  testCategoryId = categories.items[0]?.categoryId || 1;

  // Create a parent user story
  const parentStory = await callTool('create_work_item', {
    projectId: testProjectId,
    title: 'Parent User Story - Feature Implementation',
    description: 'Parent story for testing subtask creation',
    categoryId: testCategoryId,
    boardId: testBoardId,
    isStory: true,
    estimatedCost: 20
  });

  testParentStoryId = parentStory.workItemId;
  console.log(`Created parent story ID: ${testParentStoryId}`);

  // Create test work items
  const workItem1 = await callTool('create_work_item', {
    projectId: testProjectId,
    title: 'Task for Name Resolution Test',
    description: 'Testing name resolution in workflows',
    categoryId: testCategoryId,
    boardId: testBoardId,
    estimatedCost: 5
  });

  const workItem2 = await callTool('create_work_item', {
    projectId: testProjectId,
    title: 'Task for Time Logging Test',
    description: 'Testing time logging in complete_task',
    categoryId: testCategoryId,
    boardId: testBoardId,
    estimatedCost: 3
  });

  const workItem3 = await callTool('create_work_item', {
    projectId: testProjectId,
    title: 'Task for Comment Test',
    description: 'Testing comment addition in workflows',
    categoryId: testCategoryId,
    boardId: testBoardId,
    estimatedCost: 2
  });

  testWorkItemIds = [workItem1.workItemId, workItem2.workItemId, workItem3.workItemId];
  console.log(`Created ${testWorkItemIds.length} test work items\n`);
}

async function cleanupTestProject() {
  console.log('Cleaning up test artifacts...');

  // Clean up test board and work items, but not the project itself
  // (we're using an existing project, not creating a temporary one)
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
      console.log('SUCCESS! All workflow shortcut tests passed!');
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
// Workflow Shortcut Tests
// ============================================================================

async function runWorkflowTests() {
  console.log('\n' + '='.repeat(60));
  console.log('WORKFLOW SHORTCUT INTEGRATION TESTS');
  console.log('='.repeat(60));

  const runner = new TestRunner();

  // ========================================
  // start_task tests
  // ========================================

  await runner.test('start_task: Move task to In Progress by ID', async () => {
    const result = await callTool('start_task', {
      projectId: testProjectId,
      workItemId: testWorkItemIds[0]
    });

    if (!result.success) {
      throw new Error('start_task did not return success');
    }
    if (!result.stage || !result.stage.name.toLowerCase().includes('in progress')) {
      throw new Error(`Expected "In Progress" stage, got: ${result.stage?.name}`);
    }
    if (!result.workItem) {
      throw new Error('start_task did not return workItem');
    }

    console.log(`  Task moved to stage: ${result.stage.name} (ID: ${result.stage.stageId})`);
  });

  await runner.test('start_task: Move task to In Progress by name', async () => {
    const result = await callTool('start_task', {
      projectId: testProjectId,
      workItemId: 'Task for Name Resolution Test'
    });

    if (!result.success) {
      throw new Error('start_task did not return success');
    }
    if (!result.stage || !result.stage.name.toLowerCase().includes('in progress')) {
      throw new Error(`Expected "In Progress" stage, got: ${result.stage?.name}`);
    }

    console.log(`  Resolved task by name to ID: ${result.workItem.workItemId}`);
    console.log(`  Task moved to stage: ${result.stage.name}`);
  });

  await runner.test('start_task: Add comment when starting task', async () => {
    const result = await callTool('start_task', {
      projectId: testProjectId,
      workItemId: testWorkItemIds[1],
      comment: 'Starting work on time logging test'
    });

    if (!result.success) {
      throw new Error('start_task did not return success');
    }
    if (!result.comment || !result.comment.commentId) {
      throw new Error('start_task did not add comment');
    }

    console.log(`  Comment added with ID: ${result.comment.commentId}`);
    console.log(`  Task moved to stage: ${result.stage.name}`);
  });

  await runner.test('start_task: Error on invalid task ID', async () => {
    try {
      await callTool('start_task', {
        projectId: testProjectId,
        workItemId: 999999
      });
      throw new Error('Should have thrown error for invalid task ID');
    } catch (error) {
      if (!error.message.includes('999999') && !error.message.includes('not found')) {
        throw new Error(`Expected "not found" error, got: ${error.message}`);
      }
      console.log(`  Correctly rejected invalid task ID`);
    }
  });

  await runner.test('start_task: Error on nonexistent task name', async () => {
    try {
      await callTool('start_task', {
        projectId: testProjectId,
        workItemId: 'Nonexistent Task Name That Does Not Exist'
      });
      throw new Error('Should have thrown error for nonexistent task name');
    } catch (error) {
      if (!error.message.includes('not found') && !error.message.includes('No matches')) {
        throw new Error(`Expected "not found" error, got: ${error.message}`);
      }
      console.log(`  Correctly rejected nonexistent task name`);
    }
  });

  // ========================================
  // complete_task tests
  // ========================================

  await runner.test('complete_task: Complete task by ID', async () => {
    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: testWorkItemIds[0]
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    if (!result.workItem.isCompleted) {
      throw new Error('Task was not marked as completed');
    }

    console.log(`  Task ${result.workItem.workItemId} marked as completed`);
  });

  await runner.test('complete_task: Complete task by name', async () => {
    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: 'Task for Time Logging Test'
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    if (!result.workItem.isCompleted) {
      throw new Error('Task was not marked as completed');
    }

    console.log(`  Resolved task by name to ID: ${result.workItem.workItemId}`);
    console.log(`  Task marked as completed`);
  });

  await runner.test('complete_task: Complete task with time logging', async () => {
    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: testWorkItemIds[1],
      hoursWorked: 3.5
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    if (!result.workSession) {
      throw new Error('complete_task did not log work session');
    }
    if (result.workSession.hours !== 3.5) {
      throw new Error(`Expected 3.5 hours logged, got: ${result.workSession.hours}`);
    }

    console.log(`  Task completed with ${result.workSession.hours}h logged`);
    console.log(`  Work session date: ${result.workSession.date}`);
  });

  await runner.test('complete_task: Complete task with comment', async () => {
    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: testWorkItemIds[2],
      comment: 'Finished implementing the feature. All tests passing.'
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    if (!result.comment || !result.comment.commentId) {
      throw new Error('complete_task did not add comment');
    }

    console.log(`  Task completed with comment ID: ${result.comment.commentId}`);
  });

  await runner.test('complete_task: Complete task with time and comment', async () => {
    // Create a fresh task for this test
    const freshTask = await callTool('create_work_item', {
      projectId: testProjectId,
      title: 'Task for Combined Test',
      categoryId: testCategoryId,
      boardId: testBoardId,
      estimatedCost: 4
    });

    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: freshTask.workItemId,
      hoursWorked: 4,
      comment: 'Completed task with 4 hours of work'
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    if (!result.workSession || result.workSession.hours !== 4) {
      throw new Error('Work session not logged correctly');
    }
    if (!result.comment) {
      throw new Error('Comment not added');
    }

    console.log(`  Task completed with ${result.workSession.hours}h logged and comment`);
  });

  await runner.test('complete_task: Error on invalid task ID', async () => {
    try {
      await callTool('complete_task', {
        projectId: testProjectId,
        workItemId: 999999
      });
      throw new Error('Should have thrown error for invalid task ID');
    } catch (error) {
      if (!error.message.includes('999999') && !error.message.includes('not found')) {
        throw new Error(`Expected "not found" error, got: ${error.message}`);
      }
      console.log(`  Correctly rejected invalid task ID`);
    }
  });

  await runner.test('complete_task: Handle zero hours gracefully', async () => {
    // Create a fresh task
    const freshTask = await callTool('create_work_item', {
      projectId: testProjectId,
      title: 'Task for Zero Hours Test',
      categoryId: testCategoryId,
      boardId: testBoardId,
      estimatedCost: 1
    });

    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: freshTask.workItemId,
      hoursWorked: 0
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    // Should not create work session for 0 hours
    if (result.workSession) {
      throw new Error('Should not log work session for 0 hours');
    }

    console.log(`  Task completed without work session (0 hours is ignored)`);
  });

  await runner.test('complete_task: Handle empty comment gracefully', async () => {
    // Create a fresh task
    const freshTask = await callTool('create_work_item', {
      projectId: testProjectId,
      title: 'Task for Empty Comment Test',
      categoryId: testCategoryId,
      boardId: testBoardId,
      estimatedCost: 1
    });

    const result = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: freshTask.workItemId,
      comment: ''
    });

    if (!result.success) {
      throw new Error('complete_task did not return success');
    }
    // Empty comment should not be added
    if (result.comment) {
      throw new Error('Should not add empty comment');
    }

    console.log(`  Task completed without comment (empty comment ignored)`);
  });

  // ========================================
  // create_subtask tests
  // ========================================

  await runner.test('create_subtask: Create subtask with minimal fields', async () => {
    const result = await callTool('create_subtask', {
      projectId: testProjectId,
      parentWorkItemId: testParentStoryId,
      title: 'Subtask 1 - Minimal Fields',
      categoryId: testCategoryId
    });

    if (!result.workItemId) {
      throw new Error('create_subtask did not return workItemId');
    }
    if (result.parentStoryId !== testParentStoryId) {
      throw new Error(`Expected parent ID ${testParentStoryId}, got: ${result.parentStoryId}`);
    }
    if (!result.parentStoryTitle) {
      throw new Error('create_subtask did not return parent title');
    }

    console.log(`  Created subtask ID: ${result.workItemId}`);
    console.log(`  Linked to parent: ${result.parentStoryTitle}`);
  });

  await runner.test('create_subtask: Create subtask with all fields', async () => {
    const result = await callTool('create_subtask', {
      projectId: testProjectId,
      parentWorkItemId: testParentStoryId,
      title: 'Subtask 2 - All Fields',
      categoryId: testCategoryId,
      description: 'Detailed description of the subtask',
      estimatedCost: 8,
      boardId: testBoardId
    });

    if (!result.workItemId) {
      throw new Error('create_subtask did not return workItemId');
    }
    if (result.estimatedCost !== 8) {
      throw new Error(`Expected estimatedCost 8, got: ${result.estimatedCost}`);
    }
    if (result.description !== 'Detailed description of the subtask') {
      throw new Error('Description not set correctly');
    }

    console.log(`  Created subtask ID: ${result.workItemId}`);
    console.log(`  Estimated cost: ${result.estimatedCost}h`);
    console.log(`  Board ID: ${result.boardId}`);
  });

  await runner.test('create_subtask: Inherit board from parent', async () => {
    const result = await callTool('create_subtask', {
      projectId: testProjectId,
      parentWorkItemId: testParentStoryId,
      title: 'Subtask 3 - Inherited Board',
      categoryId: testCategoryId
      // Note: boardId not specified - should inherit from parent
    });

    if (!result.workItemId) {
      throw new Error('create_subtask did not return workItemId');
    }
    if (result.boardId !== testBoardId) {
      throw new Error(`Expected inherited board ID ${testBoardId}, got: ${result.boardId}`);
    }
    if (!result._inheritedBoard) {
      throw new Error('_inheritedBoard flag not set');
    }

    console.log(`  Created subtask ID: ${result.workItemId}`);
    console.log(`  Inherited board ID: ${result.boardId} from parent`);
  });

  await runner.test('create_subtask: Category name resolution', async () => {
    // Get a category name to test resolution
    const categories = await callTool('list_categories', { projectId: testProjectId });
    const categoryName = categories.items[0]?.name || 'programming';

    const result = await callTool('create_subtask', {
      projectId: testProjectId,
      parentWorkItemId: testParentStoryId,
      title: 'Subtask 4 - Category Name Resolution',
      categoryId: categoryName // Use name instead of ID
    });

    if (!result.workItemId) {
      throw new Error('create_subtask did not return workItemId');
    }

    console.log(`  Created subtask ID: ${result.workItemId}`);
    console.log(`  Resolved category name "${categoryName}" to ID: ${result.categoryId}`);
  });

  await runner.test('create_subtask: Error on invalid parent ID', async () => {
    try {
      await callTool('create_subtask', {
        projectId: testProjectId,
        parentWorkItemId: 999999,
        title: 'Invalid Parent Subtask',
        categoryId: testCategoryId
      });
      throw new Error('Should have thrown error for invalid parent ID');
    } catch (error) {
      if (!error.message.includes('999999') && !error.message.includes('not found')) {
        throw new Error(`Expected "not found" error, got: ${error.message}`);
      }
      console.log(`  Correctly rejected invalid parent ID`);
    }
  });

  await runner.test('create_subtask: Error on missing required fields', async () => {
    try {
      await callTool('create_subtask', {
        projectId: testProjectId,
        parentWorkItemId: testParentStoryId
        // Missing: title and categoryId (required fields)
      });
      throw new Error('Should have thrown error for missing required fields');
    } catch (error) {
      if (!error.message.includes('title') && !error.message.includes('required')) {
        throw new Error(`Expected "required" error, got: ${error.message}`);
      }
      console.log(`  Correctly rejected missing required fields`);
    }
  });

  // ========================================
  // Edge cases and complex scenarios
  // ========================================

  await runner.test('Complex: Create subtask, start it, complete it with time', async () => {
    // Create subtask
    const subtask = await callTool('create_subtask', {
      projectId: testProjectId,
      parentWorkItemId: testParentStoryId,
      title: 'Subtask for Complex Workflow',
      categoryId: testCategoryId,
      estimatedCost: 5
    });

    console.log(`  Created subtask ID: ${subtask.workItemId}`);

    // Start the subtask
    const started = await callTool('start_task', {
      projectId: testProjectId,
      workItemId: subtask.workItemId,
      comment: 'Starting work on complex workflow subtask'
    });

    if (!started.success || !started.comment) {
      throw new Error('Failed to start subtask with comment');
    }
    console.log(`  Started subtask, moved to: ${started.stage.name}`);

    // Complete the subtask with time logging
    const completed = await callTool('complete_task', {
      projectId: testProjectId,
      workItemId: subtask.workItemId,
      hoursWorked: 5,
      comment: 'Completed complex workflow subtask'
    });

    if (!completed.success || !completed.workSession || !completed.comment) {
      throw new Error('Failed to complete subtask with time and comment');
    }
    console.log(`  Completed subtask with ${completed.workSession.hours}h logged`);
  });

  await runner.test('Complex: Multiple subtasks workflow', async () => {
    // Create parent story
    const parentStory = await callTool('create_work_item', {
      projectId: testProjectId,
      title: 'Feature with Multiple Subtasks',
      categoryId: testCategoryId,
      boardId: testBoardId,
      isStory: true,
      estimatedCost: 30
    });

    console.log(`  Created parent story ID: ${parentStory.workItemId}`);

    // Create multiple subtasks
    const subtaskTitles = [
      'Subtask A - Database Schema',
      'Subtask B - API Endpoints',
      'Subtask C - Frontend UI'
    ];

    for (const title of subtaskTitles) {
      const subtask = await callTool('create_subtask', {
        projectId: testProjectId,
        parentWorkItemId: parentStory.workItemId,
        title,
        categoryId: testCategoryId,
        estimatedCost: 10
      });
      console.log(`  Created subtask: ${title} (ID: ${subtask.workItemId})`);
    }

    // Verify by listing work items
    const workItems = await callTool('list_work_items', {
      projectId: testProjectId,
      limit: 50
    });

    const createdSubtasks = workItems.items.filter(item =>
      item.parentStoryId === parentStory.workItemId
    );

    if (createdSubtasks.length !== 3) {
      throw new Error(`Expected 3 subtasks, found: ${createdSubtasks.length}`);
    }

    console.log(`  Verified: ${createdSubtasks.length} subtasks linked to parent`);
  });

  return runner;
}

// ============================================================================
// Main Execution
// ============================================================================

async function main() {
  console.log('');
  console.log('╔' + '═'.repeat(58) + '╗');
  console.log('║' + ' '.repeat(58) + '║');
  console.log('║' + '  HacknPlan MCP Workflow Shortcuts Test Suite'.padEnd(58) + '║');
  console.log('║' + '  Testing: start_task, complete_task, create_subtask'.padEnd(58) + '║');
  console.log('║' + ' '.repeat(58) + '║');
  console.log('╚' + '═'.repeat(58) + '╝');
  console.log();

  let runner = null;

  try {
    // Setup
    await setupMCPClient();
    await createTestProject();
    await createTestBoard();
    await setupTestData();

    // Run tests
    runner = await runWorkflowTests();

  } catch (error) {
    console.error('Fatal test suite error:', error);
    if (runner) {
      runner.failed++;
    } else {
      runner = { passed: 0, failed: 1 };
    }
  } finally {
    // Cleanup
    if (testProjectId) {
      await cleanupTestProject();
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
