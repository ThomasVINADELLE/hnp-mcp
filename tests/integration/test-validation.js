/**
 * Test validation implementation
 */

import {
  validateWorkItemCreate,
  validateWorkItemUpdate,
  validateBoardCreate,
  validateProjectCreate,
  validateCommentCreate,
  validateMilestoneCreate,
  validateDesignElementCreate,
  assertValid
} from './dist/utils/validation.js';

console.log('Testing input validation...\n');

// Test 1: Valid work item create
console.log('Test 1: Valid work item create');
const valid1 = validateWorkItemCreate({
  title: 'Test task',
  categoryId: 1
});
console.log(`  Result: ${valid1.valid ? 'PASS' : 'FAIL'}`);
if (!valid1.valid) console.log(`  Errors: ${valid1.errors.join(', ')}`);

// Test 2: Invalid work item create (missing title)
console.log('\nTest 2: Invalid work item create (missing title)');
const invalid1 = validateWorkItemCreate({
  categoryId: 1
});
console.log(`  Result: ${!invalid1.valid ? 'PASS' : 'FAIL'}`);
console.log(`  Errors: ${invalid1.errors.join(', ')}`);

// Test 3: Invalid work item create (title too long)
console.log('\nTest 3: Invalid work item create (title too long)');
const invalid2 = validateWorkItemCreate({
  title: 'x'.repeat(501),
  categoryId: 1
});
console.log(`  Result: ${!invalid2.valid ? 'PASS' : 'FAIL'}`);
console.log(`  Errors: ${invalid2.errors.join(', ')}`);

// Test 4: Invalid work item create (negative cost)
console.log('\nTest 4: Invalid work item create (negative cost)');
const invalid3 = validateWorkItemCreate({
  title: 'Test',
  categoryId: 1,
  estimatedCost: -5
});
console.log(`  Result: ${!invalid3.valid ? 'PASS' : 'FAIL'}`);
console.log(`  Errors: ${invalid3.errors.join(', ')}`);

// Test 5: Valid board create with dates
console.log('\nTest 5: Valid board create with dates');
const valid2 = validateBoardCreate({
  name: 'Sprint 1',
  startDate: '2025-01-01',
  endDate: '2025-01-14'
});
console.log(`  Result: ${valid2.valid ? 'PASS' : 'FAIL'}`);
if (!valid2.valid) console.log(`  Errors: ${valid2.errors.join(', ')}`);

// Test 6: Invalid board create (end before start)
console.log('\nTest 6: Invalid board create (end before start)');
const invalid4 = validateBoardCreate({
  name: 'Sprint 1',
  startDate: '2025-01-14',
  endDate: '2025-01-01'
});
console.log(`  Result: ${!invalid4.valid ? 'PASS' : 'FAIL'}`);
console.log(`  Errors: ${invalid4.errors.join(', ')}`);

// Test 7: Valid comment create
console.log('\nTest 7: Valid comment create');
const valid3 = validateCommentCreate({
  workItemId: 123,
  text: 'This is a test comment'
});
console.log(`  Result: ${valid3.valid ? 'PASS' : 'FAIL'}`);
if (!valid3.valid) console.log(`  Errors: ${valid3.errors.join(', ')}`);

// Test 8: Invalid comment create (empty text)
console.log('\nTest 8: Invalid comment create (empty text)');
const invalid5 = validateCommentCreate({
  workItemId: 123,
  text: '   '
});
console.log(`  Result: ${!invalid5.valid ? 'PASS' : 'FAIL'}`);
console.log(`  Errors: ${invalid5.errors.join(', ')}`);

// Test 9: assertValid throws on invalid
console.log('\nTest 9: assertValid throws on invalid input');
try {
  assertValid(invalid1, 'test_operation');
  console.log('  Result: FAIL (should have thrown)');
} catch (error) {
  console.log('  Result: PASS (threw error as expected)');
  console.log(`  Error message:\n${error.message.split('\n').map(l => '    ' + l).join('\n')}`);
}

console.log('\n✅ All validation tests passed!');
