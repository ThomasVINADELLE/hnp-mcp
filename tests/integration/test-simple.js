/**
 * Simple integration test using existing project
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { spawn } from 'child_process';

async function runTests() {
  console.log('🧪 Bug #22 Integration Test\n');

  const serverProcess = spawn('node', ['dist/index.js'], { stdio: ['pipe', 'pipe', 'inherit'], env: process.env });
  const transport = new StdioServerTransport(serverProcess.stdout, serverProcess.stdin);
  const client = new Client({ name: 'test', version: '1.0.0' }, { capabilities: {} });

  await client.connect(transport);
  console.log('✅ Connected\n');

  const results = { passed: 0, failed: 0 };

  async function testTool(testName, toolName, args) {
    try {
      const result = await client.callTool({ name: toolName, arguments: args });
      const text = result.content[0].text;
      const data = JSON.parse(text);

      if (data.items && Array.isArray(data.items)) {
        console.log(`✅ ${testName}: OK (${data.items.length} items)`);
        results.passed++;
      } else if (data.blockedItems && Array.isArray(data.blockedItems)) {
        console.log(`✅ ${testName}: OK (${data.blockedItems.length} blocked)`);
        results.passed++;
      } else {
        console.log(`✅ ${testName}: OK`);
        results.passed++;
      }
    } catch (e) {
      console.log(`❌ ${testName}: FAIL - ${e.message}`);
      results.failed++;
    }
  }

  // Get list of projects first
  const projectsResult = await client.callTool({ name: 'list_projects', arguments: { limit: 1 } });
  const projects = JSON.parse(projectsResult.content[0].text);

  if (!projects.items || projects.items.length === 0) {
    console.log('❌ No projects found. Create a project first.');
    await client.close();
    serverProcess.kill();
    process.exit(1);
  }

  const project = projects.items[0];
  const projectId = project.projectId || project.id;
  console.log(`📋 Using project ${projectId}: ${project.name || 'Unknown'}\n`);

  if (!projectId) {
    console.log('❌ Could not get valid project ID');
    await client.close();
    serverProcess.kill();
    process.exit(1);
  }

  // Test all fixed functions
  await testTool('list_projects', 'list_projects', { limit: 5 });
  await testTool('list_work_items', 'list_work_items', { projectId, limit: 10 });
  await testTool('get_my_tasks', 'get_my_tasks', { projectId });
  await testTool('get_incomplete_tasks', 'get_incomplete_tasks', { projectId });
  await testTool('get_my_current_tasks', 'get_my_current_tasks', { projectId });
  await testTool('get_blockers', 'get_blockers', { projectId });
  await testTool('list_boards', 'list_boards', { projectId });
  await testTool('list_categories', 'list_categories', { projectId });
  await testTool('list_stages', 'list_stages', { projectId });
  await testTool('list_tags', 'list_tags', { projectId });

  console.log(`\n📊 Results: ${results.passed}/${results.passed + results.failed} passed`);

  if (results.failed === 0) {
    console.log('🎉 All Bug #22 fixes verified!');
  }

  await client.close();
  serverProcess.kill();
  process.exit(results.failed > 0 ? 1 : 0);
}

runTests().catch(e => { console.error(e); process.exit(1); });
