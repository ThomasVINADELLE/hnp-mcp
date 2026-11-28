/**
 * Integration test to verify Bug #22 fixes work with real HacknPlan API
 * Tests the array/paginated response handling pattern
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { spawn } from 'child_process';

async function testBugFixes() {
  console.log('🧪 Testing Bug #22 fixes with real HacknPlan API...\n');

  // Get default project ID from env
  const defaultProjectId = process.env.HACKNPLAN_DEFAULT_PROJECT;
  if (!defaultProjectId) {
    console.error('❌ HACKNPLAN_DEFAULT_PROJECT not set. Please set it in .env');
    process.exit(1);
  }

  console.log(`📋 Using project ID: ${defaultProjectId}\n`);

  // Start MCP server as child process
  const serverProcess = spawn('node', ['dist/index.js'], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: process.env
  });

  // Create client
  const transport = new StdioServerTransport(serverProcess.stdout, serverProcess.stdin);
  const client = new Client({
    name: 'test-client',
    version: '1.0.0'
  }, {
    capabilities: {}
  });

  await client.connect(transport);
  console.log('✅ Connected to MCP server\n');

  const results = {
    passed: 0,
    failed: 0,
    tests: []
  };

  // Test 1: get_my_current_tasks (Bug #22 - line 344)
  console.log('Test 1: get_my_current_tasks');
  try {
    const result = await client.callTool({
      name: 'get_my_current_tasks',
      arguments: { projectId: parseInt(defaultProjectId) }
    });

    const data = JSON.parse(result.content[0].text);
    if (data.items && Array.isArray(data.items) && typeof data.total === 'number') {
      console.log(`✅ PASS - Returned ${data.total} tasks`);
      results.passed++;
      results.tests.push({ name: 'get_my_current_tasks', status: 'PASS', count: data.total });
    } else {
      console.log('❌ FAIL - Invalid response structure');
      results.failed++;
      results.tests.push({ name: 'get_my_current_tasks', status: 'FAIL', error: 'Invalid response structure' });
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
    results.tests.push({ name: 'get_my_current_tasks', status: 'FAIL', error: error.message });
  }
  console.log();

  // Test 2: get_my_tasks (Bug #22 - utilities.ts line 172)
  console.log('Test 2: get_my_tasks');
  try {
    const result = await client.callTool({
      name: 'get_my_tasks',
      arguments: { projectId: parseInt(defaultProjectId) }
    });

    const data = JSON.parse(result.content[0].text);
    if (data.items && Array.isArray(data.items) && typeof data.total === 'number') {
      console.log(`✅ PASS - Returned ${data.total} tasks`);
      results.passed++;
      results.tests.push({ name: 'get_my_tasks', status: 'PASS', count: data.total });
    } else {
      console.log('❌ FAIL - Invalid response structure');
      results.failed++;
      results.tests.push({ name: 'get_my_tasks', status: 'FAIL', error: 'Invalid response structure' });
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
    results.tests.push({ name: 'get_my_tasks', status: 'FAIL', error: error.message });
  }
  console.log();

  // Test 3: get_blockers (Bug #22 - queries.ts line 450)
  console.log('Test 3: get_blockers');
  try {
    const result = await client.callTool({
      name: 'get_blockers',
      arguments: { projectId: parseInt(defaultProjectId) }
    });

    const data = JSON.parse(result.content[0].text);
    if (data.blockedItems && Array.isArray(data.blockedItems) && typeof data.totalBlockedItems === 'number') {
      console.log(`✅ PASS - Found ${data.totalBlockedItems} blocked items`);
      results.passed++;
      results.tests.push({ name: 'get_blockers', status: 'PASS', count: data.totalBlockedItems });
    } else {
      console.log('❌ FAIL - Invalid response structure');
      results.failed++;
      results.tests.push({ name: 'get_blockers', status: 'FAIL', error: 'Invalid response structure' });
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
    results.tests.push({ name: 'get_blockers', status: 'FAIL', error: error.message });
  }
  console.log();

  // Test 4: list_work_items (work-items.ts line 112)
  console.log('Test 4: list_work_items');
  try {
    const result = await client.callTool({
      name: 'list_work_items',
      arguments: { projectId: parseInt(defaultProjectId), limit: 10 }
    });

    const data = JSON.parse(result.content[0].text);
    if (data.items && Array.isArray(data.items) && typeof data.total === 'number') {
      console.log(`✅ PASS - Returned ${data.items.length} of ${data.total} items`);
      results.passed++;
      results.tests.push({ name: 'list_work_items', status: 'PASS', count: data.total });
    } else {
      console.log('❌ FAIL - Invalid response structure');
      results.failed++;
      results.tests.push({ name: 'list_work_items', status: 'FAIL', error: 'Invalid response structure' });
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
    results.tests.push({ name: 'list_work_items', status: 'FAIL', error: error.message });
  }
  console.log();

  // Test 5: list_projects (projects.ts line 58)
  console.log('Test 5: list_projects');
  try {
    const result = await client.callTool({
      name: 'list_projects',
      arguments: { limit: 5 }
    });

    const data = JSON.parse(result.content[0].text);
    if (data.items && Array.isArray(data.items) && typeof data.total === 'number') {
      console.log(`✅ PASS - Returned ${data.items.length} of ${data.total} projects`);
      results.passed++;
      results.tests.push({ name: 'list_projects', status: 'PASS', count: data.total });
    } else {
      console.log('❌ FAIL - Invalid response structure');
      results.failed++;
      results.tests.push({ name: 'list_projects', status: 'FAIL', error: 'Invalid response structure' });
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
    results.tests.push({ name: 'list_projects', status: 'FAIL', error: error.message });
  }
  console.log();

  // Test 6: get_incomplete_tasks (utilities.ts line 189)
  console.log('Test 6: get_incomplete_tasks');
  try {
    const result = await client.callTool({
      name: 'get_incomplete_tasks',
      arguments: { projectId: parseInt(defaultProjectId) }
    });

    const data = JSON.parse(result.content[0].text);
    if (data.items && Array.isArray(data.items) && typeof data.total === 'number') {
      console.log(`✅ PASS - Returned ${data.total} incomplete tasks`);
      results.passed++;
      results.tests.push({ name: 'get_incomplete_tasks', status: 'PASS', count: data.total });
    } else {
      console.log('❌ FAIL - Invalid response structure');
      results.failed++;
      results.tests.push({ name: 'get_incomplete_tasks', status: 'FAIL', error: 'Invalid response structure' });
    }
  } catch (error) {
    console.log(`❌ FAIL - ${error.message}`);
    results.failed++;
    results.tests.push({ name: 'get_incomplete_tasks', status: 'FAIL', error: error.message });
  }
  console.log();

  // Summary
  console.log('═'.repeat(60));
  console.log('📊 TEST SUMMARY');
  console.log('═'.repeat(60));
  console.log(`✅ Passed: ${results.passed}`);
  console.log(`❌ Failed: ${results.failed}`);
  console.log(`📝 Total:  ${results.passed + results.failed}`);
  console.log();

  if (results.failed === 0) {
    console.log('🎉 All Bug #22 fixes verified! Array/paginated response handling works correctly.');
  } else {
    console.log('⚠️  Some tests failed. Review errors above.');
  }

  // Cleanup
  await client.close();
  serverProcess.kill();

  process.exit(results.failed > 0 ? 1 : 0);
}

testBugFixes().catch(error => {
  console.error('❌ Test runner error:', error);
  process.exit(1);
});
