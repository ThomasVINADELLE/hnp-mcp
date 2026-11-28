/**
 * Performance warning detection and generation
 *
 * Analyzes API responses for performance concerns and generates
 * actionable warnings with optimization suggestions.
 */

/**
 * Check performance and log warning to console if needed.
 * This is a convenience wrapper for tool handlers.
 *
 * @param data - API response data
 * @param endpoint - API endpoint called
 * @param requestArgs - Request arguments (filters, pagination, etc.)
 */
export function checkPerformanceAndWarn(
  data: unknown,
  endpoint: string,
  requestArgs: Record<string, unknown>
): void {
  const warning = detectPerformanceIssues(data, endpoint, requestArgs);
  if (warning) {
    const formatted = formatPerformanceWarning(warning);
    console.warn('\n' + formatted + '\n');
  }
}

export interface PerformanceWarning {
  type: 'large_result_set' | 'unfiltered_query' | 'missing_pagination' | 'slow_response';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  metrics: {
    itemCount?: number;
    responseSize?: string;
    responseTime?: number;
    filtersUsed?: string[];
    paginationUsed?: boolean;
  };
  suggestions: string[];
  impact: string;
}

/**
 * Detect performance issues in API responses
 */
export function detectPerformanceIssues(
  data: unknown,
  endpoint: string,
  requestArgs: Record<string, unknown>,
  responseTime?: number
): PerformanceWarning | null {
  // Only analyze list endpoints (GET requests that return arrays/paginated data)
  if (!endpoint.includes('/workitems') &&
      !endpoint.includes('/projects') &&
      !endpoint.includes('/boards') &&
      !endpoint.includes('/comments')) {
    return null;
  }

  // Extract items array from response
  let items: unknown[] = [];
  let totalCount: number | undefined;

  if (Array.isArray(data)) {
    items = data;
  } else if (data && typeof data === 'object') {
    const responseObj = data as Record<string, unknown>;
    if (Array.isArray(responseObj.items)) {
      items = responseObj.items;
      totalCount = typeof responseObj.total === 'number' ? responseObj.total : undefined;
    }
  }

  // Skip if no items returned
  if (items.length === 0) {
    return null;
  }

  // Calculate response size (rough estimate)
  const responseSize = calculateResponseSize(data);
  const responseSizeMB = responseSize / (1024 * 1024);

  // Check what filters were used
  const filtersUsed = detectFilters(requestArgs);
  const paginationUsed = 'limit' in requestArgs || 'offset' in requestArgs;

  // Detect large result set (>500 items OR >1MB response)
  if (items.length > 500 || responseSizeMB > 1) {
    return generateLargeResultSetWarning(
      items.length,
      responseSizeMB,
      filtersUsed,
      paginationUsed,
      endpoint,
      totalCount
    );
  }

  // Detect unfiltered query with available filters
  if (items.length > 100 && filtersUsed.length === 0 && !paginationUsed) {
    return generateUnfilteredQueryWarning(
      items.length,
      endpoint
    );
  }

  // Detect slow response time (if provided)
  if (responseTime && responseTime > 5000) { // 5+ seconds
    return generateSlowResponseWarning(
      responseTime,
      items.length,
      responseSizeMB
    );
  }

  return null;
}

/**
 * Generate warning for large result sets
 */
function generateLargeResultSetWarning(
  itemCount: number,
  responseSizeMB: number,
  filtersUsed: string[],
  paginationUsed: boolean,
  endpoint: string,
  totalCount?: number
): PerformanceWarning {
  const suggestions: string[] = [];

  // Suggest pagination if not used
  if (!paginationUsed) {
    suggestions.push(
      'Add pagination: { limit: 100, offset: 0 } to reduce data transfer',
      'Use offset and limit to fetch data in chunks'
    );
  }

  // Suggest filters based on endpoint
  if (endpoint.includes('/workitems')) {
    if (!filtersUsed.includes('boardId')) {
      suggestions.push('Add boardId filter to query current sprint only');
    }
    if (!filtersUsed.includes('stageId')) {
      suggestions.push('Add stageId filter to query by workflow stage');
    }
    if (!filtersUsed.includes('categoryId')) {
      suggestions.push('Add categoryId filter to query by task type');
    }
    if (!filtersUsed.includes('assignedUserId')) {
      suggestions.push('Add assignedUserId filter to query specific user tasks');
    }
  }

  // Suggest slim mode if not using filters
  if (filtersUsed.length === 0) {
    suggestions.push(
      'Enable slim mode: { verbosity: "slim" } for compact responses (80% reduction)',
      'Consider using search_work_items with specific filters instead of list_work_items'
    );
  }

  // Suggest caching
  suggestions.push(
    'Results are cached for 5 minutes - repeated queries are free',
    'Consider fetching once and storing locally if data won\'t change'
  );

  const severity: 'warning' | 'critical' = itemCount > 1000 || responseSizeMB > 2 ? 'critical' : 'warning';

  return {
    type: 'large_result_set',
    severity,
    message: `Query returned ${itemCount} items (${responseSizeMB.toFixed(2)} MB). ${
      totalCount ? `Total available: ${totalCount}. ` : ''
    }Consider using filters to reduce data transfer.`,
    metrics: {
      itemCount,
      responseSize: `${responseSizeMB.toFixed(2)} MB`,
      filtersUsed,
      paginationUsed
    },
    suggestions,
    impact: severity === 'critical'
      ? 'High token usage and slow response times. May exceed MCP context limits.'
      : 'Moderate token usage. Filtering would improve performance.'
  };
}

/**
 * Generate warning for unfiltered queries
 */
function generateUnfilteredQueryWarning(
  itemCount: number,
  endpoint: string
): PerformanceWarning {
  const suggestions: string[] = [
    'Add filters to reduce result set (boardId, stageId, categoryId, assignedUserId)',
    'Use search_work_items for complex filter combinations',
    'Enable slim mode for compact responses: { verbosity: "slim" }'
  ];

  return {
    type: 'unfiltered_query',
    severity: 'info',
    message: `Query returned ${itemCount} items without filters. Adding filters would improve performance.`,
    metrics: {
      itemCount,
      filtersUsed: [],
      paginationUsed: false
    },
    suggestions,
    impact: 'Fetching more data than needed. Filtering reduces token usage and response time.'
  };
}

/**
 * Generate warning for slow responses
 */
function generateSlowResponseWarning(
  responseTime: number,
  itemCount: number,
  responseSizeMB: number
): PerformanceWarning {
  const responseSeconds = (responseTime / 1000).toFixed(1);

  return {
    type: 'slow_response',
    severity: 'warning',
    message: `Request took ${responseSeconds}s to complete (${itemCount} items, ${responseSizeMB.toFixed(2)} MB).`,
    metrics: {
      responseTime,
      itemCount,
      responseSize: `${responseSizeMB.toFixed(2)} MB`
    },
    suggestions: [
      'Add pagination to reduce response size',
      'Use filters to query only needed items',
      'Enable caching (results cached for 5 minutes)',
      'Consider using slim mode for smaller payloads'
    ],
    impact: 'Slow responses increase wait time and may indicate network or server issues.'
  };
}

/**
 * Detect what filters were used in request
 */
function detectFilters(args: Record<string, unknown>): string[] {
  const filterKeys = [
    'boardId',
    'stageId',
    'categoryId',
    'milestoneId',
    'assignedUserId',
    'tagId',
    'tags',
    'categories',
    'importanceLevels',
    'isCompleted'
  ];

  return filterKeys.filter(key => key in args && args[key] !== undefined);
}

/**
 * Calculate rough response size in bytes
 */
function calculateResponseSize(data: unknown): number {
  try {
    return JSON.stringify(data).length;
  } catch {
    return 0;
  }
}

/**
 * Format performance warning for display
 */
export function formatPerformanceWarning(warning: PerformanceWarning): string {
  const lines: string[] = [
    `⚠️  Performance ${warning.severity.toUpperCase()}: ${warning.message}`,
    ''
  ];

  if (warning.metrics.itemCount) {
    lines.push(`📊 Metrics:`);
    lines.push(`   Items: ${warning.metrics.itemCount}`);
    if (warning.metrics.responseSize) {
      lines.push(`   Size: ${warning.metrics.responseSize}`);
    }
    if (warning.metrics.responseTime) {
      lines.push(`   Time: ${(warning.metrics.responseTime / 1000).toFixed(1)}s`);
    }
    if (warning.metrics.filtersUsed && warning.metrics.filtersUsed.length > 0) {
      lines.push(`   Filters: ${warning.metrics.filtersUsed.join(', ')}`);
    } else {
      lines.push(`   Filters: none`);
    }
    if (warning.metrics.paginationUsed !== undefined) {
      lines.push(`   Pagination: ${warning.metrics.paginationUsed ? 'yes' : 'no'}`);
    }
    lines.push('');
  }

  lines.push(`💡 Suggestions:`);
  warning.suggestions.forEach((suggestion, i) => {
    lines.push(`   ${i + 1}. ${suggestion}`);
  });
  lines.push('');

  lines.push(`📉 Impact: ${warning.impact}`);

  return lines.join('\n');
}
