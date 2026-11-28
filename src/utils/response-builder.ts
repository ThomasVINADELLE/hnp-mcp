/**
 * Response builder for accumulating warnings, errors, and info messages
 * alongside actual API response data.
 *
 * Provides structured feedback to users about resolution issues, unknown tags,
 * invalid project IDs, etc.
 */

export type MessageSeverity = 'info' | 'warning' | 'error';

export interface ResponseMessage {
  severity: MessageSeverity;
  message: string;
  details?: Record<string, unknown>;
}

export interface StructuredResponse<T = unknown> {
  data: T;
  messages?: ResponseMessage[];
  _meta?: {
    hasWarnings: boolean;
    hasErrors: boolean;
    messageCount: number;
  };
}

/**
 * Builder for constructing structured MCP tool responses with accumulated messages.
 *
 * @example
 * ```typescript
 * const builder = new ResponseBuilder();
 * builder.warning('Unknown tags: vulkan-typo', { unknownTags: ['vulkan-typo'] });
 * builder.info('Using default project: My Project (ID: 123)');
 * builder.setData({ workItemId: 456, title: 'New Task' });
 * return builder.build(); // Returns structured response with messages + data
 * ```
 */
export class ResponseBuilder<T = unknown> {
  private messages: ResponseMessage[] = [];
  private data: T | null = null;

  /**
   * Add an informational message (e.g., "Using default project")
   */
  info(message: string, details?: Record<string, unknown>): this {
    this.messages.push({ severity: 'info', message, details });
    return this;
  }

  /**
   * Add a warning message (e.g., "Unknown tags filtered out")
   */
  warning(message: string, details?: Record<string, unknown>): this {
    this.messages.push({ severity: 'warning', message, details });
    return this;
  }

  /**
   * Add an error message (e.g., "Invalid project ID")
   */
  error(message: string, details?: Record<string, unknown>): this {
    this.messages.push({ severity: 'error', message, details });
    return this;
  }

  /**
   * Add a message with custom severity
   */
  add(severity: MessageSeverity, message: string, details?: Record<string, unknown>): this {
    this.messages.push({ severity, message, details });
    return this;
  }

  /**
   * Set the response data (API response payload)
   */
  setData(data: T): this {
    this.data = data;
    return this;
  }

  /**
   * Check if any warnings have been added
   */
  hasWarnings(): boolean {
    return this.messages.some(m => m.severity === 'warning');
  }

  /**
   * Check if any errors have been added
   */
  hasErrors(): boolean {
    return this.messages.some(m => m.severity === 'error');
  }

  /**
   * Get count of messages by severity
   */
  getMessageCount(severity?: MessageSeverity): number {
    if (!severity) return this.messages.length;
    return this.messages.filter(m => m.severity === severity).length;
  }

  /**
   * Build the final structured response.
   * If no messages, returns just the data for backward compatibility.
   * If messages exist, returns structured format with data + messages + meta.
   */
  build(): T | StructuredResponse<T> {
    // No messages: return raw data for backward compatibility
    if (this.messages.length === 0) {
      return this.data as T;
    }

    // Has messages: return structured response
    return {
      data: this.data,
      messages: this.messages,
      _meta: {
        hasWarnings: this.hasWarnings(),
        hasErrors: this.hasErrors(),
        messageCount: this.messages.length,
      },
    } as StructuredResponse<T>;
  }

  /**
   * Build as JSON string (useful for MCP text responses)
   */
  buildAsJson(): string {
    return JSON.stringify(this.build(), null, 2);
  }

  /**
   * Clear all messages but keep data
   */
  clearMessages(): this {
    this.messages = [];
    return this;
  }

  /**
   * Reset builder completely
   */
  reset(): this {
    this.messages = [];
    this.data = null;
    return this;
  }
}

/**
 * Helper functions for common message patterns
 */

export function createUnknownTagWarning(unknownTags: string[]): ResponseMessage {
  return {
    severity: 'warning',
    message: `Unknown tags filtered out: ${unknownTags.join(', ')}. Add them to the project first, then update this task manually.`,
    details: { unknownTags },
  };
}

export function createDefaultProjectInfo(projectId: number, projectName: string): ResponseMessage {
  return {
    severity: 'info',
    message: `Using default project: ${projectName} (ID: ${projectId})`,
    details: { projectId, projectName },
  };
}

export function createInvalidProjectError(
  invalidId: number,
  availableProjects: Array<{ id: number; name: string }>
): ResponseMessage {
  return {
    severity: 'error',
    message: `Project ${invalidId} not found. Available projects: ${availableProjects.map(p => `${p.name} (${p.id})`).join(', ')}`,
    details: {
      invalidProjectId: invalidId,
      availableProjects,
    },
  };
}

export function createUnknownCategoryWarning(categoryName: string, availableCategories: string[]): ResponseMessage {
  return {
    severity: 'warning',
    message: `Unknown category: "${categoryName}". Available: ${availableCategories.join(', ')}`,
    details: { categoryName, availableCategories },
  };
}

export function createUnknownImportanceWarning(
  levelName: string,
  availableLevels: string[]
): ResponseMessage {
  return {
    severity: 'warning',
    message: `Unknown importance level: "${levelName}". Available: ${availableLevels.join(', ')}`,
    details: { levelName, availableLevels },
  };
}
