/**
 * Test enhanced error messages
 */

import {
  enhanceHTTPError,
  enhanceNotFoundError,
  enhanceConfigError,
  enhanceAmbiguousMatchError,
  enhanceTimeoutError,
  enhanceValidationError,
  enhanceRelationshipError,
  formatErrorForDisplay
} from './dist/utils/errors.js';

console.log('Testing enhanced error messages...\n');

// Test 1: HTTP 400 error
console.log('=== Test 1: HTTP 400 Bad Request ===');
try {
  throw enhanceHTTPError(400, '/projects/123/workitems', 'POST', 'Invalid categoryId');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 2: HTTP 401 error
console.log('\n=== Test 2: HTTP 401 Unauthorized ===');
try {
  throw enhanceHTTPError(401, '/projects', 'GET', 'Invalid API key');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 3: HTTP 404 error
console.log('\n=== Test 3: HTTP 404 Not Found ===');
try {
  throw enhanceHTTPError(404, '/projects/123/workitems/999', 'GET', 'Work item not found');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 4: HTTP 429 rate limit
console.log('\n=== Test 4: HTTP 429 Rate Limit ===');
try {
  throw enhanceHTTPError(429, '/projects/123/workitems', 'GET', 'Rate limit exceeded');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 5: HTTP 500 server error
console.log('\n=== Test 5: HTTP 500 Server Error ===');
try {
  throw enhanceHTTPError(500, '/projects', 'POST', 'Internal server error');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 6: Entity not found
console.log('\n=== Test 6: Entity Not Found ===');
try {
  throw enhanceNotFoundError('Tag', 'nonexistent-tag', 'list_tags', 'Make sure the tag exists in this project');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 7: Configuration error
console.log('\n=== Test 7: Configuration Error ===');
try {
  throw enhanceConfigError('HACKNPLAN_API_KEY', 'API key not provided');
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 8: Ambiguous match
console.log('\n=== Test 8: Ambiguous Match ===');
try {
  const matches = [
    { id: 1, name: 'Fix bug in authentication' },
    { id: 2, name: 'Fix bug in validation' },
    { id: 3, name: 'Fix bug in caching' },
    { id: 4, name: 'Fix bug in error handling' },
    { id: 5, name: 'Fix bug in parsing' },
    { id: 6, name: 'Fix bug in formatting' }
  ];
  throw enhanceAmbiguousMatchError('work item', 'Fix bug', matches);
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 9: Timeout error
console.log('\n=== Test 9: Timeout Error ===');
try {
  throw enhanceTimeoutError('GET /projects/123/workitems', 60000);
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 10: Validation error
console.log('\n=== Test 10: Validation Error ===');
try {
  const validationErrors = [
    'title is required',
    'title must be at most 500 characters (got 501)',
    'estimatedCost must be positive (got -5)'
  ];
  throw enhanceValidationError('create_work_item', validationErrors);
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

// Test 11: Relationship error
console.log('\n=== Test 11: Relationship Error ===');
try {
  throw enhanceRelationshipError(
    'add dependency',
    { type: 'work item', id: 123 },
    { type: 'work item', id: 124 },
    'Circular dependency detected'
  );
} catch (error) {
  console.log(formatErrorForDisplay(error));
}

console.log('\n✅ All error message tests completed!');
console.log('\nError messages now provide:');
console.log('  • Context about what went wrong');
console.log('  • Specific suggestions for fixing the issue');
console.log('  • Actionable next steps');
console.log('  • Better debugging information');
