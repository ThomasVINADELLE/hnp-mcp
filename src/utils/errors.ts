/**
 * Enhanced error utilities for better user experience
 * Provides contextual error messages with suggestions and actionable guidance
 */

// ============================================================================
// Error Classes
// ============================================================================

/**
 * Enhanced API error with HTTP context and suggestions
 */
export class EnhancedAPIError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly endpoint: string,
    public readonly method: string,
    public readonly suggestion?: string
  ) {
    super(message);
    this.name = 'EnhancedAPIError';
  }

  toString(): string {
    const parts = [
      `${this.name}: ${this.message}`,
      `  Endpoint: ${this.method} ${this.endpoint}`,
      `  Status: ${this.status}`
    ];
    if (this.suggestion) {
      parts.push(`  Suggestion: ${this.suggestion}`);
    }
    return parts.join('\n');
  }
}

/**
 * Error for missing or invalid configuration
 */
export class ConfigurationError extends Error {
  constructor(
    message: string,
    public readonly configKey: string,
    public readonly suggestion: string
  ) {
    super(message);
    this.name = 'ConfigurationError';
  }

  toString(): string {
    return [
      `${this.name}: ${this.message}`,
      `  Config: ${this.configKey}`,
      `  Suggestion: ${this.suggestion}`
    ].join('\n');
  }
}

/**
 * Error for entity not found with search suggestions
 */
export class EntityNotFoundError extends Error {
  constructor(
    message: string,
    public readonly entityType: string,
    public readonly identifier: string | number,
    public readonly suggestion: string
  ) {
    super(message);
    this.name = 'EntityNotFoundError';
  }

  toString(): string {
    return [
      `${this.name}: ${this.message}`,
      `  Type: ${this.entityType}`,
      `  Searched for: ${this.identifier}`,
      `  Suggestion: ${this.suggestion}`
    ].join('\n');
  }
}

// ============================================================================
// Error Message Enhancers
// ============================================================================

/**
 * Enhance HTTP error with context and suggestions
 */
export function enhanceHTTPError(
  status: number,
  endpoint: string,
  method: string,
  responseText: string
): EnhancedAPIError {
  let message = `HacknPlan API error ${status}`;
  let suggestion: string | undefined;

  // Add response text if available
  if (responseText) {
    message += `: ${responseText}`;
  }

  // Provide specific suggestions based on status code
  switch (status) {
    case 400:
      suggestion = 'Check that all required fields are provided and have valid values. Use validation to catch issues early.';
      break;
    case 401:
      suggestion = 'Verify your HACKNPLAN_API_KEY environment variable is set correctly. Get your API key from HacknPlan settings.';
      break;
    case 403:
      suggestion = 'You don\'t have permission to access this resource. Check your HacknPlan project permissions.';
      break;
    case 404:
      suggestion = 'The requested resource doesn\'t exist. Verify the ID is correct and the entity hasn\'t been deleted.';
      break;
    case 409:
      suggestion = 'Conflict detected. The resource may have been modified by another user. Refresh and try again.';
      break;
    case 422:
      suggestion = 'The request data is invalid. Check that enum values (category, importance, etc.) are valid for this project.';
      break;
    case 429:
      suggestion = 'Rate limit exceeded. Wait a few seconds and try again. Consider adding retry logic with exponential backoff.';
      break;
    case 500:
    case 502:
    case 503:
    case 504:
      suggestion = 'HacknPlan server error. Wait a moment and try again. If it persists, check HacknPlan status.';
      break;
    default:
      suggestion = 'Check the HacknPlan API documentation for this endpoint.';
  }

  return new EnhancedAPIError(message, status, endpoint, method, suggestion);
}

/**
 * Enhance "not found" errors with search suggestions
 */
export function enhanceNotFoundError(
  entityType: string,
  identifier: string | number,
  listCommand: string,
  additionalContext?: string
): EntityNotFoundError {
  const message = `${entityType} not found: ${identifier}`;
  let suggestion = `Use ${listCommand} to see available ${entityType}s`;

  if (additionalContext) {
    suggestion += `. ${additionalContext}`;
  }

  return new EntityNotFoundError(message, entityType, identifier, suggestion);
}

/**
 * Enhance project not found errors with available projects list
 */
export function enhanceProjectNotFoundError(
  projectId: number,
  availableProjects: Array<{ id: number; name: string }>
): EntityNotFoundError {
  const message = `Project not found: ${projectId}`;

  let suggestion = 'Available projects:\n';
  if (availableProjects.length === 0) {
    suggestion += '  (no projects found - check API key permissions)';
  } else {
    suggestion += availableProjects
      .map(p => `  ${p.id} - ${p.name}`)
      .join('\n');
    suggestion += '\n\nUse one of these project IDs or names, or update HACKNPLAN_DEFAULT_PROJECT';
  }

  return new EntityNotFoundError(message, 'Project', projectId, suggestion);
}

/**
 * Enhance validation errors with field-specific guidance
 */
export function enhanceValidationError(
  operation: string,
  errors: string[]
): Error {
  const message = [
    `Validation failed for ${operation}:`,
    ...errors.map(e => `  • ${e}`)
  ].join('\n');

  const error = new Error(message);
  error.name = 'ValidationError';
  return error;
}

/**
 * Enhance configuration errors with setup instructions
 */
export function enhanceConfigError(
  configKey: string,
  reason: string
): ConfigurationError {
  let suggestion: string;

  switch (configKey) {
    case 'HACKNPLAN_API_KEY':
      suggestion = 'Set environment variable: export HACKNPLAN_API_KEY="your_api_key_here" or pass --api-key flag. Get your API key from HacknPlan account settings.';
      break;
    case 'HACKNPLAN_DEFAULT_PROJECT':
      suggestion = 'Set environment variable: export HACKNPLAN_DEFAULT_PROJECT=123 where 123 is your project ID. Find project IDs with list_projects.';
      break;
    default:
      suggestion = `Set the ${configKey} environment variable or provide it as a parameter.`;
  }

  return new ConfigurationError(reason, configKey, suggestion);
}

/**
 * Enhance "multiple matches" errors with disambiguation guidance
 */
export function enhanceAmbiguousMatchError(
  entityType: string,
  searchTerm: string,
  matches: Array<{ id: number; name: string }>,
  maxShow: number = 5
): Error {
  const displayMatches = matches.slice(0, maxShow);
  const matchList = displayMatches
    .map(m => `  • #${m.id}: "${m.name}"`)
    .join('\n');

  const remaining = matches.length - maxShow;
  const suffix = remaining > 0 ? `\n  ... and ${remaining} more` : '';

  const message = [
    `Multiple ${entityType}s match "${searchTerm}":`,
    matchList + suffix,
    '',
    `Be more specific or use the numeric ID directly (e.g., ${displayMatches[0].id})`
  ].join('\n');

  const error = new Error(message);
  error.name = 'AmbiguousMatchError';
  return error;
}

/**
 * Enhance timeout errors with retry suggestions
 */
export function enhanceTimeoutError(operation: string, timeoutMs: number): Error {
  const message = [
    `Request timeout after ${timeoutMs / 1000} seconds`,
    `  Operation: ${operation}`,
    '',
    'Possible causes:',
    '  • Slow network connection',
    '  • Large dataset being processed',
    '  • HacknPlan server overload',
    '',
    'Try:',
    '  • Check your internet connection',
    '  • Reduce the scope of your query (use filters, pagination)',
    '  • Wait a moment and try again',
    '  • Increase timeout if dealing with large datasets'
  ].join('\n');

  const error = new Error(message);
  error.name = 'TimeoutError';
  return error;
}

/**
 * Enhance "empty result" warnings with query suggestions
 */
export function enhanceEmptyResultWarning(
  entityType: string,
  filters: Record<string, any>
): string {
  const filterDesc = Object.entries(filters)
    .filter(([_, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');

  const parts = [
    `No ${entityType}s found`
  ];

  if (filterDesc) {
    parts.push(`with filters: ${filterDesc}`);
  }

  const suggestions = [
    '',
    'Try:',
    '  • Remove or relax filters',
    '  • Check that the project/board/milestone exists',
    `  • Use list_${entityType}s without filters to see all items`
  ];

  return [...parts, ...suggestions].join('\n');
}

/**
 * Enhance relationship errors (dependencies, parent-child) with context
 */
export function enhanceRelationshipError(
  operation: string,
  fromEntity: { type: string; id: number },
  toEntity: { type: string; id: number },
  reason: string
): Error {
  const message = [
    `Cannot ${operation}: ${reason}`,
    `  From: ${fromEntity.type} #${fromEntity.id}`,
    `  To: ${toEntity.type} #${toEntity.id}`,
    '',
    'Common issues:',
    '  • Circular dependency (A depends on B, B depends on A)',
    '  • Entity doesn\'t exist or was deleted',
    '  • Relationship type not supported (e.g., subtask as parent)',
    '',
    'Verify both entities exist and the relationship makes sense.'
  ].join('\n');

  const error = new Error(message);
  error.name = 'RelationshipError';
  return error;
}

/**
 * Format error for display with stack trace suppression in production
 */
export function formatErrorForDisplay(error: unknown, verbose: boolean = false): string {
  if (error instanceof EnhancedAPIError ||
      error instanceof ConfigurationError ||
      error instanceof EntityNotFoundError) {
    return error.toString();
  }

  if (error instanceof Error) {
    if (verbose && error.stack) {
      return `${error.name}: ${error.message}\n\nStack trace:\n${error.stack}`;
    }
    return `${error.name}: ${error.message}`;
  }

  return `Unknown error: ${String(error)}`;
}

// ============================================================================
// Error Recovery Suggestions
// ============================================================================

/**
 * Suggest recovery actions based on error type
 */
export function suggestRecoveryActions(error: unknown): string[] {
  const suggestions: string[] = [];

  if (error instanceof EnhancedAPIError) {
    if (error.status >= 500) {
      suggestions.push('Wait a few seconds and retry the operation');
      suggestions.push('Check HacknPlan status page for ongoing issues');
    } else if (error.status === 404) {
      suggestions.push('Verify the entity ID is correct');
      suggestions.push('Check if the entity was recently deleted');
      suggestions.push('Use list commands to find the correct ID');
    } else if (error.status === 401) {
      suggestions.push('Check your HACKNPLAN_API_KEY environment variable');
      suggestions.push('Regenerate your API key in HacknPlan settings if needed');
    }
  }

  if (error instanceof EntityNotFoundError) {
    suggestions.push(error.suggestion);
  }

  if (error instanceof ConfigurationError) {
    suggestions.push(error.suggestion);
  }

  return suggestions;
}
