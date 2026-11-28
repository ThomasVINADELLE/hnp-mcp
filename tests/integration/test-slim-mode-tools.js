#!/usr/bin/env node

/**
 * Test: Slim mode tool count verification
 *
 * Validates that exactly 26 tools have mode: 'core' tag and no others.
 * This ensures the slim mode exposure list is correct and consistent.
 *
 * Note: Singular tools (log_work_session, create_board, add_comment) are excluded
 * from slim mode because the corresponding array-based batch operations
 * (log_work_sessions, create_boards, add_comments) are not in slim mode either.
 * Slim mode focuses on read operations and the core array-based work item tools.
 */

import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { spawn } from 'child_process';
import * as fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// List of tools that SHOULD have mode: 'core' (26 total per spec)
const expectedCoreTools = new Set([
  // Work Items (6)
  'create_work_items', 'update_work_items', 'delete_work_items',
  'list_work_items', 'get_work_item', 'search_work_items',
  // Queries (4)
  'get_my_current_tasks', 'get_blockers', 'get_sprint_progress', 'get_sprint_summary',
  // Workflow (3)
  'start_task', 'complete_task', 'create_subtask',
  // Metadata (5)
  'list_stages', 'list_categories', 'list_tags', 'list_importance_levels', 'list_users',
  // Projects/Boards (3)
  'list_projects', 'list_boards', 'get_board',
  // Comments (1)
  'list_comments',
  // Design Elements (3)
  'list_design_elements', 'get_design_element', 'create_design_element',
  // Deletion (1)
  'recover_deleted_items',
]);

function analyzeToolFiles() {
  const srcPath = `${__dirname}/../../src/tools`;
  const files = fs.readdirSync(srcPath).filter(f => f.endsWith('.ts'));

  const toolsWithCore = new Set();
  const toolsWithoutCore = new Set();

  for (const file of files) {
    const content = fs.readFileSync(`${srcPath}/${file}`, 'utf-8');

    // Find tool definitions
    const namePattern = /name:\s*['"]([\w_]+)['"]/g;
    let match;

    while ((match = namePattern.exec(content)) !== null) {
      const toolName = match[1];
      const pos = match.index;

      // Look for mode in next 400 chars
      const section = content.substring(pos, pos + 400);
      const hasMode = /mode:\s*['"]core['"]/.test(section);

      if (hasMode) {
        toolsWithCore.add(toolName);
      } else {
        toolsWithoutCore.add(toolName);
      }
    }
  }

  return { toolsWithCore, toolsWithoutCore };
}

function runTests() {
  const { toolsWithCore, toolsWithoutCore } = analyzeToolFiles();

  let passed = 0;
  let failed = 0;

  console.log('# Slim Mode Tool Count Verification\n');

  // Test 1: Expected count
  console.log(`# Test 1: Total core tools count`);
  if (toolsWithCore.size === expectedCoreTools.size) {
    console.log(`ok 1 - Core tool count is ${toolsWithCore.size} (expected: ${expectedCoreTools.size})`);
    passed++;
  } else {
    console.log(`not ok 1 - Core tool count is ${toolsWithCore.size} (expected: ${expectedCoreTools.size})`);
    failed++;
  }

  // Test 2: All expected tools have core tag
  console.log(`\n# Test 2: All expected tools have mode: 'core' tag`);
  const missing = [];
  for (const tool of expectedCoreTools) {
    if (!toolsWithCore.has(tool)) {
      missing.push(tool);
    }
  }

  if (missing.length === 0) {
    console.log(`ok 2 - All ${expectedCoreTools.size} expected tools have mode: 'core' tag`);
    passed++;
  } else {
    console.log(`not ok 2 - ${missing.length} tools are missing mode: 'core' tag:`);
    missing.forEach(t => console.log(`  - ${t}`));
    failed++;
  }

  // Test 3: No extra tools have core tag
  console.log(`\n# Test 3: No unexpected tools have mode: 'core' tag`);
  const extra = [];
  for (const tool of toolsWithCore) {
    if (!expectedCoreTools.has(tool)) {
      extra.push(tool);
    }
  }

  if (extra.length === 0) {
    console.log(`ok 3 - No unexpected tools have mode: 'core' tag`);
    passed++;
  } else {
    console.log(`not ok 3 - ${extra.length} unexpected tools have mode: 'core' tag:`);
    extra.forEach(t => console.log(`  - ${t}`));
    failed++;
  }

  // Test 4: Verify core tags by category
  console.log(`\n# Test 4: Verify tool categories`);
  const categories = {
    'Work Items (6)': ['create_work_items', 'update_work_items', 'delete_work_items', 'list_work_items', 'get_work_item', 'search_work_items'],
    'Queries (4)': ['get_my_current_tasks', 'get_blockers', 'get_sprint_progress', 'get_sprint_summary'],
    'Workflow (3)': ['start_task', 'complete_task', 'create_subtask'],
    'Metadata (5)': ['list_stages', 'list_categories', 'list_tags', 'list_importance_levels', 'list_users'],
    'Projects/Boards (3)': ['list_projects', 'list_boards', 'get_board'],
    'Comments (1)': ['list_comments'],
    'Design Elements (3)': ['list_design_elements', 'get_design_element', 'create_design_element'],
    'Deletion (1)': ['recover_deleted_items'],
  };

  let categoryTest = 4;
  for (const [category, tools] of Object.entries(categories)) {
    const allPresent = tools.every(t => toolsWithCore.has(t));
    categoryTest++;
    if (allPresent) {
      console.log(`ok ${categoryTest} - ${category} all have mode: 'core' tag`);
      passed++;
    } else {
      const missing = tools.filter(t => !toolsWithCore.has(t));
      console.log(`not ok ${categoryTest} - ${category} missing: ${missing.join(', ')}`);
      failed++;
    }
  }

  console.log(`\n1..${categoryTest}`);
  console.log(`# tests ${categoryTest}`);
  console.log(`# pass ${passed}`);
  console.log(`# fail ${failed}`);

  process.exit(failed > 0 ? 1 : 0);
}

runTests();
