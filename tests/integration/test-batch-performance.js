/**
 * Integration test for batch operation performance improvements
 * Tests concurrency limiting and request deduplication
 */

import { batchOperation } from '../../dist/utils/batch.js';

// Mock async operation with controllable delay
async function mockAPICall(item, delay = 100) {
  await new Promise(resolve => setTimeout(resolve, delay));
  return { id: item.id, processed: true };
}

// Test 1: Concurrency Limiting
console.log('\n=== Test 1: Concurrency Limiting ===');
console.log('Creating 50 items with maxConcurrent=10...');

const items50 = Array.from({ length: 50 }, (_, i) => ({ id: i + 1 }));
const startTime = Date.now();

const result1 = await batchOperation(
  items50,
  async (item) => mockAPICall(item, 50),
  'id',
  { maxConcurrent: 10, deduplicate: false }
);

const elapsed1 = Date.now() - startTime;

console.log(`Total items: ${result1.total}`);
console.log(`Successful: ${result1.successful}`);
console.log(`Failed: ${result1.failed}`);
console.log(`Elapsed: ${elapsed1}ms`);

// Expected: ~250ms (5 batches of 10 * 50ms each)
// If all ran in parallel: ~50ms
const expectedMin = 200; // Allow some variance
const expectedMax = 400;

if (elapsed1 >= expectedMin && elapsed1 <= expectedMax) {
  console.log(`✓ PASS: Concurrency limiting working (${elapsed1}ms within expected range ${expectedMin}-${expectedMax}ms)`);
} else {
  console.log(`✗ FAIL: Expected ${expectedMin}-${expectedMax}ms, got ${elapsed1}ms`);
  process.exit(1);
}

// Test 2: Request Deduplication
console.log('\n=== Test 2: Request Deduplication ===');
console.log('Creating 20 items with 10 duplicates...');

const itemsWithDupes = [
  ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1 })),
  ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1 })) // Duplicates
];

const result2 = await batchOperation(
  itemsWithDupes,
  async (item) => mockAPICall(item, 10),
  'id',
  { maxConcurrent: 20, deduplicate: true }
);

console.log(`Total items: ${result2.total}`);
console.log(`Successful: ${result2.successful}`);
console.log(`Failed: ${result2.failed}`);
console.log(`Duplicates skipped: ${result2.duplicatesSkipped ?? 0}`);

if (result2.duplicatesSkipped === 10) {
  console.log('✓ PASS: Deduplication correctly removed 10 duplicates');
} else {
  console.log(`✗ FAIL: Expected 10 duplicates skipped, got ${result2.duplicatesSkipped}`);
  process.exit(1);
}

if (result2.successful === 10) {
  console.log('✓ PASS: Only unique items processed (10/20)');
} else {
  console.log(`✗ FAIL: Expected 10 successful, got ${result2.successful}`);
  process.exit(1);
}

// Test 3: Deduplication Disabled
console.log('\n=== Test 3: Deduplication Disabled ===');
console.log('Creating 20 items with 10 duplicates, deduplication OFF...');

const result3 = await batchOperation(
  itemsWithDupes,
  async (item) => mockAPICall(item, 10),
  'id',
  { maxConcurrent: 20, deduplicate: false }
);

console.log(`Total items: ${result3.total}`);
console.log(`Successful: ${result3.successful}`);
console.log(`Duplicates skipped: ${result3.duplicatesSkipped ?? 0}`);

if (!result3.duplicatesSkipped && result3.successful === 20) {
  console.log('✓ PASS: With deduplication disabled, all 20 items processed');
} else {
  console.log(`✗ FAIL: Expected 20 successful with no deduplication, got ${result3.successful}`);
  process.exit(1);
}

// Test 4: Error Isolation with Concurrency
console.log('\n=== Test 4: Error Isolation with Concurrency ===');
console.log('Creating 15 items where items 5, 10, 15 fail...');

const items15 = Array.from({ length: 15 }, (_, i) => ({ id: i + 1 }));

const result4 = await batchOperation(
  items15,
  async (item) => {
    if (item.id % 5 === 0) {
      throw new Error(`Item ${item.id} failed`);
    }
    return mockAPICall(item, 10);
  },
  'id',
  { maxConcurrent: 5 }
);

console.log(`Total items: ${result4.total}`);
console.log(`Successful: ${result4.successful}`);
console.log(`Failed: ${result4.failed}`);

if (result4.successful === 12 && result4.failed === 3) {
  console.log('✓ PASS: Error isolation working - 12 succeeded, 3 failed');
} else {
  console.log(`✗ FAIL: Expected 12 successful, 3 failed. Got ${result4.successful} successful, ${result4.failed} failed`);
  process.exit(1);
}

// Verify failed items have error messages
const failedItems = result4.details.filter(d => !d.success);
if (failedItems.every(d => d.error && d.error.includes('failed'))) {
  console.log('✓ PASS: Failed items contain error messages');
} else {
  console.log('✗ FAIL: Some failed items missing error messages');
  process.exit(1);
}

console.log('\n=== All Tests Passed ===');
console.log('✓ Concurrency limiting prevents API overload');
console.log('✓ Request deduplication eliminates redundant operations');
console.log('✓ Error isolation prevents cascade failures');
