/**
 * Comprehensive HTTP Status Code Humanization Middleware
 * Transforms all HTTP status codes (200-599) into human-friendly messages
 * with context-specific explanations and actionable guidance.
 *
 * Part of Phase 2: UX Polish (Task #141)
 */

// ============================================================================
// Types & Interfaces
// ============================================================================

/**
 * Context extracted from HTTP request for error enrichment
 */
export interface RequestContext {
  /** Entity type being accessed (work item, project, board, etc.) */
  entityType?: string;
  /** Entity ID from URL */
  entityId?: string | number;
  /** Current project ID context */
  projectId?: number;
  /** HTTP method */
  method: string;
  /** API endpoint */
  endpoint: string;
  /** Request body (for debugging 400 errors) */
  requestBody?: unknown;
  /** Required fields (for 400 errors) */
  requiredFields?: string[];
  /** Current API request rate */
  requestsPerMinute?: number;
}

/**
 * Structured humanized error response
 */
export interface HumanizedError {
  /** Short error title */
  error: string;
  /** Detailed explanation of what happened */
  message: string;
  /** Why this error occurred (possible reasons) */
  possibleReasons?: string[];
  /** What to do about it (actionable solutions) */
  solutions?: string[];
  /** Debug information (request details) */
  debugInfo?: unknown;
  /** Indicates server-side issue (not user's fault) */
  notYourFault?: boolean;
  /** Retry delay for rate limits */
  retryAfter?: string;
  /** HTTP status code */
  status: number;
}

/**
 * Structured humanized success response
 */
export interface HumanizedSuccess {
  /** Success flag */
  success: true;
  /** Success message */
  message?: string;
  /** HTTP status code */
  status: number;
  /** Response data */
  data?: unknown;
}

// ============================================================================
// Entity Type Extraction
// ============================================================================

/**
 * Infer entity type from URL endpoint
 *
 * @example
 * inferEntityType('/projects/123/workitems/456') => 'work item'
 * inferEntityType('/projects/123') => 'project'
 * inferEntityType('/boards/456') => 'board'
 */
export function inferEntityType(endpoint: string): string {
  const patterns: Array<[RegExp, string]> = [
    [/\/workitems(?:\/|$)/i, 'work item'],
    [/\/projects(?:\/|$)/i, 'project'],
    [/\/boards(?:\/|$)/i, 'board'],
    [/\/designelements(?:\/|$)/i, 'design element'],
    [/\/milestones(?:\/|$)/i, 'milestone'],
    [/\/comments(?:\/|$)/i, 'comment'],
    [/\/users(?:\/|$)/i, 'user'],
    [/\/stages(?:\/|$)/i, 'stage'],
    [/\/categories(?:\/|$)/i, 'category'],
    [/\/tags(?:\/|$)/i, 'tag'],
    [/\/worksessions(?:\/|$)/i, 'work session'],
    [/\/dependencies(?:\/|$)/i, 'dependency'],
  ];

  for (const [pattern, type] of patterns) {
    if (pattern.test(endpoint)) {
      return type;
    }
  }

  return 'resource';
}

/**
 * Extract entity ID from URL endpoint
 *
 * @example
 * extractEntityId('/projects/123/workitems/456') => '456'
 * extractEntityId('/projects/123') => '123'
 */
export function extractEntityId(endpoint: string): string | undefined {
  // Match trailing numeric ID: /resource/123 or /resource1/456/resource2/789
  const patterns = [
    /\/(\d+)$/,                    // Matches: /projects/123
    /\/(\d+)\/[^\/]+$/,            // Matches: /projects/123/workitems
    /\/(\d+)\/[^\/]+\/(\d+)$/,     // Matches: /projects/123/workitems/456
  ];

  for (const pattern of patterns) {
    const match = endpoint.match(pattern);
    if (match) {
      // Return the last matched group (entity ID)
      return match[match.length - 1];
    }
  }

  return undefined;
}

// ============================================================================
// Success Code Handlers (2xx)
// ============================================================================

function humanize200(data: unknown, context: RequestContext): HumanizedSuccess {
  return {
    success: true,
    status: 200,
    data,
  };
}

function humanize201(data: unknown, context: RequestContext): HumanizedSuccess {
  const entityType = context.entityType || 'resource';
  return {
    success: true,
    message: `${entityType.charAt(0).toUpperCase() + entityType.slice(1)} created successfully`,
    status: 201,
    data,
  };
}

function humanize204(context: RequestContext): HumanizedSuccess {
  const entityType = context.entityType || 'resource';
  const operation = context.method === 'DELETE' ? 'deleted' : 'updated';
  return {
    success: true,
    message: `${entityType.charAt(0).toUpperCase() + entityType.slice(1)} ${operation} successfully (no content)`,
    status: 204,
  };
}

// ============================================================================
// Client Error Handlers (4xx)
// ============================================================================

function humanize400(responseText: string, context: RequestContext): HumanizedError {
  const entityType = context.entityType || 'resource';

  return {
    error: 'Invalid request',
    message: `The request to ${context.method} ${entityType} has invalid or malformed parameters`,
    possibleReasons: [
      'Missing required fields',
      'Invalid field format or type',
      'Field value out of acceptable range',
      'Malformed JSON in request body',
    ],
    solutions: [
      context.requiredFields?.length
        ? `Check required fields: ${context.requiredFields.join(', ')}`
        : 'Verify all required fields are provided',
      'Validate field types match API expectations',
      'Check HacknPlan API documentation for this endpoint',
      responseText ? `API response: ${responseText}` : undefined,
    ].filter(Boolean) as string[],
    debugInfo: context.requestBody,
    status: 400,
  };
}

function humanize401(context: RequestContext): HumanizedError {
  return {
    error: 'Authentication failed',
    message: 'API key is invalid, expired, or not provided',
    possibleReasons: [
      'HACKNPLAN_API_KEY environment variable not set',
      'API key has been revoked in HacknPlan settings',
      'API key format is incorrect (should start with "sk_")',
      'API key has expired',
    ],
    solutions: [
      'Verify HACKNPLAN_API_KEY is set: echo $HACKNPLAN_API_KEY',
      'Check API key in HacknPlan account settings',
      'Generate new API key if current one is invalid',
      'Restart MCP server after updating environment variable',
      'Format: export HACKNPLAN_API_KEY="sk_your_key_here"',
    ],
    status: 401,
  };
}

function humanize403(context: RequestContext): HumanizedError {
  const entityType = context.entityType || 'resource';
  const projectId = context.projectId;

  return {
    error: 'Permission denied',
    message: `You don't have permission to ${context.method} this ${entityType}`,
    possibleReasons: [
      'API key has read-only access (trying to write/delete)',
      `${entityType} belongs to a different user`,
      projectId ? `Not a member of project #${projectId}` : 'Not a member of this project',
      'Insufficient role permissions in HacknPlan',
    ],
    solutions: [
      'Check API key permissions in HacknPlan account settings',
      projectId ? `Verify you're a member of project #${projectId}` : 'Verify project membership',
      'Contact project admin to grant necessary permissions',
      'Use a different API key with appropriate access',
    ],
    status: 403,
  };
}

function humanize404(context: RequestContext): HumanizedError {
  const entityType = context.entityType || 'resource';
  const entityId = context.entityId;
  const projectId = context.projectId;

  const idDisplay = entityId ? ` #${entityId}` : '';
  const projectDisplay = projectId ? ` in project #${projectId}` : '';

  return {
    error: `${entityType.charAt(0).toUpperCase() + entityType.slice(1)}${idDisplay} not found`,
    message: `The requested ${entityType}${idDisplay} does not exist${projectDisplay}`,
    possibleReasons: [
      `${entityType.charAt(0).toUpperCase() + entityType.slice(1)} was deleted`,
      projectId
        ? `${entityType.charAt(0).toUpperCase() + entityType.slice(1)} doesn't exist in project #${projectId}`
        : `${entityType.charAt(0).toUpperCase() + entityType.slice(1)} doesn't exist`,
      'Wrong project ID',
      entityId ? `Typo in ${entityType} ID` : 'Invalid ID',
    ],
    solutions: [
      `Use list_${entityType.replace(' ', '_')}s to see available ${entityType}s`,
      'Verify project ID with list_projects',
      `Check if ${entityType} was recently deleted (use recovery tools if available)`,
      entityId ? `Double-check ${entityType} ID: ${entityId}` : 'Verify the ID is correct',
    ],
    status: 404,
  };
}

function humanize409(responseText: string, context: RequestContext): HumanizedError {
  const entityType = context.entityType || 'resource';

  return {
    error: 'Conflict detected',
    message: `The ${entityType} has been modified by another user or process`,
    possibleReasons: [
      'Another user edited this resource simultaneously',
      'Duplicate key or unique constraint violation',
      'Resource is locked by another operation',
      'Circular dependency detected',
    ],
    solutions: [
      `Refresh the ${entityType} data and try again`,
      'Resolve conflicts manually before retrying',
      'Use a different resource name/identifier',
      responseText ? `Details: ${responseText}` : 'Check the error details for specific conflict info',
    ],
    status: 409,
  };
}

function humanize422(responseText: string, context: RequestContext): HumanizedError {
  const entityType = context.entityType || 'resource';

  return {
    error: 'Validation failed',
    message: `The request data for ${entityType} is semantically invalid`,
    possibleReasons: [
      'Invalid enum values (category, importance level, stage, etc.)',
      'Referenced entity doesn\'t exist (parent story, milestone, etc.)',
      'Business logic validation failed',
      'Invalid state transition',
    ],
    solutions: [
      'Check that enum values exist in this project (use list_categories, list_stages, etc.)',
      'Verify referenced entities exist (parentStoryId, milestoneId, boardId)',
      'Use name resolution instead of numeric IDs (categoryId: "programming")',
      responseText ? `API response: ${responseText}` : 'Review the validation error details',
    ],
    status: 422,
  };
}

function humanize429(retryAfter: string | null, context: RequestContext): HumanizedError {
  const currentRate = context.requestsPerMinute || 'unknown';

  return {
    error: 'Rate limit exceeded',
    message: 'Too many requests to HacknPlan API - please slow down',
    possibleReasons: [
      'Exceeded 60 requests per minute limit',
      'Burst of simultaneous requests',
      'Multiple MCP instances using same API key',
    ],
    solutions: [
      `Wait ${retryAfter || '60 seconds'} before retrying (automatic retry in progress)`,
      'Enable caching: HACKNPLAN_CACHE=true (reduces API calls by 80%)',
      'Use batch operations: create_work_items instead of multiple create_work_item calls',
      'Use filters to reduce query size',
      'Spread requests over time instead of bursts',
    ],
    retryAfter: retryAfter || '60 seconds',
    status: 429,
  };
}

// ============================================================================
// Server Error Handlers (5xx)
// ============================================================================

function humanize500(context: RequestContext): HumanizedError {
  return {
    error: 'Internal server error',
    message: 'HacknPlan API encountered an internal error',
    possibleReasons: [
      'Bug in HacknPlan server code',
      'Database error on HacknPlan side',
      'Unexpected condition in API processing',
    ],
    solutions: [
      'Retry in a few seconds (automatic retry in progress)',
      'Check HacknPlan status page: https://status.hacknplan.com',
      'If error persists, report to HacknPlan support with request details',
      'Try alternative approach if available',
    ],
    notYourFault: true,
    status: 500,
  };
}

function humanize502(context: RequestContext): HumanizedError {
  return {
    error: 'Bad gateway',
    message: 'HacknPlan API gateway error - upstream server failed',
    possibleReasons: [
      'HacknPlan load balancer issue',
      'Backend server unavailable',
      'Network routing problem',
    ],
    solutions: [
      'Retry in a few seconds (automatic retry in progress)',
      'Check your internet connection',
      'Check HacknPlan status page: https://status.hacknplan.com',
      'Contact HacknPlan support if persistent',
    ],
    notYourFault: true,
    status: 502,
  };
}

function humanize503(context: RequestContext): HumanizedError {
  return {
    error: 'Service unavailable',
    message: 'HacknPlan is temporarily unavailable',
    possibleReasons: [
      'Scheduled maintenance in progress',
      'Server overload or capacity issues',
      'Deployment in progress',
    ],
    solutions: [
      'Wait 5-10 minutes and try again',
      'Check HacknPlan status page for maintenance notices',
      'Check HacknPlan social media for updates',
      'Retry automatically after delay',
    ],
    notYourFault: true,
    status: 503,
  };
}

function humanize504(context: RequestContext): HumanizedError {
  return {
    error: 'Gateway timeout',
    message: 'HacknPlan API gateway timeout - request took too long',
    possibleReasons: [
      'Large dataset processing timeout',
      'Complex query taking too long',
      'Backend server overloaded',
    ],
    solutions: [
      'Reduce query scope (add filters, pagination)',
      'Break large operations into smaller batches',
      'Retry with smaller dataset',
      'Contact HacknPlan support if querying normal amounts of data',
    ],
    notYourFault: true,
    status: 504,
  };
}

// ============================================================================
// Network Error Handlers
// ============================================================================

function humanizeTimeout(context: RequestContext, timeoutMs: number): HumanizedError {
  return {
    error: 'Request timeout',
    message: `Request to ${context.method} ${context.endpoint} timed out after ${timeoutMs / 1000} seconds`,
    possibleReasons: [
      'Slow internet connection',
      'Large dataset being transferred',
      'HacknPlan server slow to respond',
      'Network routing issues',
    ],
    solutions: [
      'Check your internet connection speed',
      'Reduce query scope (use filters, limit result size)',
      'Try again during off-peak hours',
      'Use pagination for large datasets',
      'Contact support if timeout persists with small queries',
    ],
    status: 0, // No HTTP status for timeout
  };
}

function humanizeDNSError(context: RequestContext): HumanizedError {
  return {
    error: 'DNS resolution failed',
    message: 'Cannot resolve api.hacknplan.com hostname',
    possibleReasons: [
      'No internet connection',
      'DNS server issues',
      'Firewall blocking DNS queries',
      'Incorrect DNS configuration',
    ],
    solutions: [
      'Check internet connection',
      'Try ping api.hacknplan.com to verify connectivity',
      'Check DNS server configuration',
      'Try different DNS server (e.g., 8.8.8.8)',
      'Check firewall settings',
    ],
    status: 0,
  };
}

function humanizeConnectionRefused(context: RequestContext): HumanizedError {
  return {
    error: 'Connection refused',
    message: 'Cannot connect to HacknPlan API server',
    possibleReasons: [
      'HacknPlan server is down',
      'Firewall blocking outbound HTTPS',
      'Network routing issue',
      'VPN or proxy misconfiguration',
    ],
    solutions: [
      'Check HacknPlan status page: https://status.hacknplan.com',
      'Verify firewall allows HTTPS (port 443) to api.hacknplan.com',
      'Check VPN/proxy settings',
      'Try from different network',
    ],
    status: 0,
  };
}

// ============================================================================
// Main Humanization Function
// ============================================================================

/**
 * Humanize HTTP response with context-aware messages
 *
 * @param status - HTTP status code
 * @param data - Response data (for success) or error text (for errors)
 * @param context - Request context for entity-specific messages
 * @param responseHeaders - HTTP response headers (for Retry-After, etc.)
 * @returns Humanized success or error object
 */
export function humanizeHttpResponse(
  status: number,
  data: unknown,
  context: RequestContext,
  responseHeaders?: Headers
): HumanizedSuccess | HumanizedError {
  // Extract entity context from endpoint if not provided
  if (!context.entityType) {
    context.entityType = inferEntityType(context.endpoint);
  }
  if (!context.entityId) {
    context.entityId = extractEntityId(context.endpoint);
  }

  // Success codes (2xx)
  if (status >= 200 && status < 300) {
    switch (status) {
      case 200:
        return humanize200(data, context);
      case 201:
        return humanize201(data, context);
      case 204:
        return humanize204(context);
      default:
        return { success: true, status, data };
    }
  }

  // Client errors (4xx)
  if (status >= 400 && status < 500) {
    const responseText = typeof data === 'string' ? data : JSON.stringify(data);
    const retryAfter = responseHeaders?.get('Retry-After') || null;

    switch (status) {
      case 400:
        return humanize400(responseText, context);
      case 401:
        return humanize401(context);
      case 403:
        return humanize403(context);
      case 404:
        return humanize404(context);
      case 409:
        return humanize409(responseText, context);
      case 422:
        return humanize422(responseText, context);
      case 429:
        return humanize429(retryAfter, context);
      default:
        return {
          error: `HTTP ${status}`,
          message: `Unexpected client error: ${responseText}`,
          status,
        };
    }
  }

  // Server errors (5xx)
  if (status >= 500 && status < 600) {
    switch (status) {
      case 500:
        return humanize500(context);
      case 502:
        return humanize502(context);
      case 503:
        return humanize503(context);
      case 504:
        return humanize504(context);
      default:
        return {
          error: 'Server error',
          message: `HacknPlan server error ${status}`,
          solutions: [
            'Retry in a few seconds',
            'Check HacknPlan status page',
            'Contact support if persistent',
          ],
          notYourFault: true,
          status,
        };
    }
  }

  // Unknown status code
  return {
    error: `Unknown status ${status}`,
    message: 'Received unexpected HTTP status code',
    status,
  };
}

/**
 * Humanize network errors (timeout, DNS, connection refused)
 *
 * @param error - Network error object
 * @param context - Request context
 * @param timeoutMs - Timeout duration in milliseconds (for timeout errors)
 * @returns Humanized error object
 */
export function humanizeNetworkError(
  error: Error,
  context: RequestContext,
  timeoutMs?: number
): HumanizedError {
  const errorName = error.name.toLowerCase();
  const errorMessage = error.message.toLowerCase();

  // Timeout
  if (errorName === 'aborterror' || errorMessage.includes('timeout')) {
    return humanizeTimeout(context, timeoutMs || 60000);
  }

  // DNS failure
  if (errorMessage.includes('getaddrinfo') || errorMessage.includes('enotfound')) {
    return humanizeDNSError(context);
  }

  // Connection refused
  if (errorMessage.includes('econnrefused') || errorMessage.includes('connection refused')) {
    return humanizeConnectionRefused(context);
  }

  // Generic network error
  return {
    error: 'Network error',
    message: `Network error during ${context.method} ${context.endpoint}: ${error.message}`,
    possibleReasons: [
      'Internet connection lost',
      'Network routing issue',
      'Firewall blocking request',
    ],
    solutions: [
      'Check internet connection',
      'Retry the operation',
      'Check firewall/proxy settings',
    ],
    status: 0,
  };
}
