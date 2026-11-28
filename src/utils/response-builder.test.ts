#!/usr/bin/env node

/**
 * ResponseBuilder Test Suite
 * Comprehensive tests for ResponseBuilder utility
 *
 * Run with: node dist/utils/response-builder.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert';
import {
  ResponseBuilder,
  createUnknownTagWarning,
  createDefaultProjectInfo,
  createInvalidProjectError,
  createUnknownCategoryWarning,
  createUnknownImportanceWarning,
  type ResponseMessage,
  type StructuredResponse,
} from './response-builder.js';

// ============ MESSAGE ACCUMULATION TESTS ============

test('ResponseBuilder - message accumulation', () => {
  const builder = new ResponseBuilder();

  builder.info('Info message 1');
  builder.warning('Warning message 1');
  builder.error('Error message 1');
  builder.info('Info message 2');

  const result: any = builder.build();

  assert.ok(result.messages, 'Should have messages');
  assert.strictEqual(result.messages.length, 4, 'Should have 4 messages');
  assert.strictEqual(result.messages[0].severity, 'info');
  assert.strictEqual(result.messages[1].severity, 'warning');
  assert.strictEqual(result.messages[2].severity, 'error');
  assert.strictEqual(result.messages[3].severity, 'info');

  console.log('\n✓ Message accumulation works correctly\n');
});

test('ResponseBuilder - custom severity via add()', () => {
  const builder = new ResponseBuilder();

  builder.add('info', 'Custom info');
  builder.add('warning', 'Custom warning');
  builder.add('error', 'Custom error');

  const result: any = builder.build();

  assert.strictEqual(result.messages.length, 3);
  assert.strictEqual(result.messages[0].message, 'Custom info');
  assert.strictEqual(result.messages[1].message, 'Custom warning');
  assert.strictEqual(result.messages[2].message, 'Custom error');

  console.log('\n✓ Custom severity via add() works correctly\n');
});

// ============ SEVERITY LEVEL TESTS ============

test('ResponseBuilder - hasWarnings()', () => {
  const builder = new ResponseBuilder();

  assert.strictEqual(builder.hasWarnings(), false, 'Should have no warnings initially');

  builder.info('Info message');
  assert.strictEqual(builder.hasWarnings(), false, 'Should still have no warnings');

  builder.warning('Warning message');
  assert.strictEqual(builder.hasWarnings(), true, 'Should have warnings now');

  console.log('\n✓ hasWarnings() works correctly\n');
});

test('ResponseBuilder - hasErrors()', () => {
  const builder = new ResponseBuilder();

  assert.strictEqual(builder.hasErrors(), false, 'Should have no errors initially');

  builder.warning('Warning message');
  assert.strictEqual(builder.hasErrors(), false, 'Should still have no errors');

  builder.error('Error message');
  assert.strictEqual(builder.hasErrors(), true, 'Should have errors now');

  console.log('\n✓ hasErrors() works correctly\n');
});

test('ResponseBuilder - getMessageCount()', () => {
  const builder = new ResponseBuilder();

  builder.info('Info 1');
  builder.info('Info 2');
  builder.warning('Warning 1');
  builder.error('Error 1');

  assert.strictEqual(builder.getMessageCount(), 4, 'Total count should be 4');
  assert.strictEqual(builder.getMessageCount('info'), 2, 'Info count should be 2');
  assert.strictEqual(builder.getMessageCount('warning'), 1, 'Warning count should be 1');
  assert.strictEqual(builder.getMessageCount('error'), 1, 'Error count should be 1');

  console.log('\n✓ getMessageCount() works correctly\n');
});

// ============ STRUCTURED OUTPUT TESTS ============

test('ResponseBuilder - structured output format', () => {
  const builder = new ResponseBuilder<{ id: number; name: string }>();

  builder.setData({ id: 123, name: 'Test' });
  builder.warning('Test warning');

  const result = builder.build() as StructuredResponse<{ id: number; name: string }>;

  // Verify structure
  assert.ok(result.data, 'Should have data field');
  assert.ok(result.messages, 'Should have messages field');
  assert.ok(result._meta, 'Should have _meta field');

  // Verify data
  assert.strictEqual(result.data.id, 123);
  assert.strictEqual(result.data.name, 'Test');

  // Verify meta
  assert.strictEqual(result._meta.hasWarnings, true);
  assert.strictEqual(result._meta.hasErrors, false);
  assert.strictEqual(result._meta.messageCount, 1);

  console.log('\n✓ Structured output format is correct\n');
});

test('ResponseBuilder - backward compatibility (no messages)', () => {
  const builder = new ResponseBuilder<{ id: number }>();

  builder.setData({ id: 456 });

  const result = builder.build();

  // When no messages, should return raw data (not structured response)
  assert.strictEqual(typeof result, 'object');
  assert.strictEqual((result as any).id, 456);
  assert.strictEqual((result as any).messages, undefined, 'Should not have messages field');
  assert.strictEqual((result as any)._meta, undefined, 'Should not have _meta field');

  console.log('\n✓ Backward compatibility (no messages) works correctly\n');
});

test('ResponseBuilder - buildAsJson()', () => {
  const builder = new ResponseBuilder<{ value: string }>();

  builder.setData({ value: 'test' });
  builder.info('Info message');

  const json = builder.buildAsJson();

  assert.ok(typeof json === 'string', 'Should return string');

  const parsed = JSON.parse(json);
  assert.strictEqual(parsed.data.value, 'test');
  assert.strictEqual(parsed.messages.length, 1);
  assert.strictEqual(parsed.messages[0].message, 'Info message');

  console.log('\n✓ buildAsJson() works correctly\n');
});

// ============ BUILDER STATE MANAGEMENT TESTS ============

test('ResponseBuilder - clearMessages()', () => {
  const builder = new ResponseBuilder<{ count: number }>();

  builder.setData({ count: 10 });
  builder.warning('Warning 1');
  builder.error('Error 1');

  assert.strictEqual(builder.getMessageCount(), 2);

  builder.clearMessages();

  assert.strictEqual(builder.getMessageCount(), 0, 'Messages should be cleared');

  const result = builder.build();
  assert.strictEqual((result as any).count, 10, 'Data should remain');

  console.log('\n✓ clearMessages() works correctly\n');
});

test('ResponseBuilder - reset()', () => {
  const builder = new ResponseBuilder<{ value: number }>();

  builder.setData({ value: 100 });
  builder.warning('Warning');

  builder.reset();

  assert.strictEqual(builder.getMessageCount(), 0, 'Messages should be cleared');

  const result = builder.build();
  assert.strictEqual(result, null, 'Data should be cleared');

  console.log('\n✓ reset() works correctly\n');
});

test('ResponseBuilder - chaining', () => {
  const builder = new ResponseBuilder<{ result: string }>();

  const result = builder
    .setData({ result: 'success' })
    .info('Info 1')
    .warning('Warning 1')
    .error('Error 1')
    .build();

  assert.ok((result as any).messages);
  assert.strictEqual((result as any).messages.length, 3);
  assert.strictEqual((result as any).data.result, 'success');

  console.log('\n✓ Method chaining works correctly\n');
});

// ============ HELPER FUNCTION TESTS ============

test('Helper - createUnknownTagWarning()', () => {
  const message = createUnknownTagWarning(['vulkan-typo', 'performance-typo']);

  assert.strictEqual(message.severity, 'warning');
  assert.ok(message.message.includes('vulkan-typo'));
  assert.ok(message.message.includes('performance-typo'));
  assert.ok(message.details);
  assert.deepStrictEqual(message.details.unknownTags, ['vulkan-typo', 'performance-typo']);

  console.log('\n✓ createUnknownTagWarning() works correctly\n');
});

test('Helper - createDefaultProjectInfo()', () => {
  const message = createDefaultProjectInfo(123456, 'HacknPlan MCP');

  assert.strictEqual(message.severity, 'info');
  assert.ok(message.message.includes('123456'));
  assert.ok(message.message.includes('HacknPlan MCP'));
  assert.strictEqual(message.details?.projectId, 123456);
  assert.strictEqual(message.details?.projectName, 'HacknPlan MCP');

  console.log('\n✓ createDefaultProjectInfo() works correctly\n');
});

test('Helper - createInvalidProjectError()', () => {
  const message = createInvalidProjectError(99999, [
    { id: 123456, name: 'HacknPlan MCP' },
    { id: 123457, name: 'Glue MCP' },
  ]);

  assert.strictEqual(message.severity, 'error');
  assert.ok(message.message.includes('99999'));
  assert.ok(message.message.includes('HacknPlan MCP'));
  assert.ok(message.message.includes('Glue MCP'));
  assert.strictEqual(message.details?.invalidProjectId, 99999);

  console.log('\n✓ createInvalidProjectError() works correctly\n');
});

test('Helper - createUnknownCategoryWarning()', () => {
  const message = createUnknownCategoryWarning('unknown-cat', [
    'programming',
    'design',
    'bug',
  ]);

  assert.strictEqual(message.severity, 'warning');
  assert.ok(message.message.includes('unknown-cat'));
  assert.ok(message.message.includes('programming'));
  assert.ok(message.message.includes('design'));
  assert.strictEqual(message.details?.categoryName, 'unknown-cat');

  console.log('\n✓ createUnknownCategoryWarning() works correctly\n');
});

test('Helper - createUnknownImportanceWarning()', () => {
  const message = createUnknownImportanceWarning('super-urgent', [
    'urgent',
    'high',
    'normal',
    'low',
  ]);

  assert.strictEqual(message.severity, 'warning');
  assert.ok(message.message.includes('super-urgent'));
  assert.ok(message.message.includes('urgent'));
  assert.ok(message.message.includes('high'));
  assert.strictEqual(message.details?.levelName, 'super-urgent');

  console.log('\n✓ createUnknownImportanceWarning() works correctly\n');
});

// ============ EDGE CASES ============

test('ResponseBuilder - message with details', () => {
  const builder = new ResponseBuilder();

  builder.warning('Warning with details', {
    count: 5,
    items: ['a', 'b', 'c'],
    nested: { key: 'value' },
  });

  const result: any = builder.build();

  assert.ok(result.messages[0].details);
  assert.strictEqual(result.messages[0].details.count, 5);
  assert.deepStrictEqual(result.messages[0].details.items, ['a', 'b', 'c']);
  assert.strictEqual(result.messages[0].details.nested.key, 'value');

  console.log('\n✓ Messages with details work correctly\n');
});

test('ResponseBuilder - empty builder', () => {
  const builder = new ResponseBuilder();

  const result = builder.build();

  assert.strictEqual(result, null, 'Empty builder should return null');

  console.log('\n✓ Empty builder returns null\n');
});

test('ResponseBuilder - multiple calls to setData', () => {
  const builder = new ResponseBuilder<{ value: string }>();

  builder.setData({ value: 'first' });
  builder.setData({ value: 'second' });

  const result = builder.build();

  assert.strictEqual((result as any).value, 'second', 'Should use last set data');

  console.log('\n✓ Multiple setData() calls work correctly\n');
});

// ============ RUN ALL TESTS ============

console.log('\n===========================================');
console.log('ResponseBuilder Test Suite');
console.log('===========================================\n');
