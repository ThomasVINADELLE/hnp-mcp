/**
 * Input validation utilities for create/update operations
 * Validates data before API calls to provide clear error messages early
 */

// ============================================================================
// Type Definitions
// ============================================================================

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export interface ValidationRule<T = any> {
  field: keyof T | string;
  validate: (value: any, allValues?: T) => string | null;
}

// ============================================================================
// Common Validation Functions
// ============================================================================

/**
 * Validate required field is present and not empty
 */
export function validateRequired(fieldName: string, value: any): string | null {
  if (value === undefined || value === null) {
    return `${fieldName} is required`;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return `${fieldName} cannot be empty`;
  }
  return null;
}

/**
 * Validate string length constraints
 */
export function validateStringLength(
  fieldName: string,
  value: any,
  options: { min?: number; max?: number }
): string | null {
  if (typeof value !== 'string') {
    return null; // Only validate strings
  }

  const trimmed = value.trim();
  if (options.min !== undefined && trimmed.length < options.min) {
    return `${fieldName} must be at least ${options.min} characters (got ${trimmed.length})`;
  }
  if (options.max !== undefined && trimmed.length > options.max) {
    return `${fieldName} must be at most ${options.max} characters (got ${trimmed.length})`;
  }
  return null;
}

/**
 * Validate positive number
 */
export function validatePositiveNumber(fieldName: string, value: any): string | null {
  if (value === undefined || value === null) {
    return null; // Optional field
  }
  if (typeof value !== 'number' || isNaN(value)) {
    return `${fieldName} must be a number`;
  }
  if (value < 0) {
    return `${fieldName} must be positive (got ${value})`;
  }
  return null;
}

/**
 * Validate integer (no decimals)
 */
export function validateInteger(fieldName: string, value: any): string | null {
  if (value === undefined || value === null) {
    return null; // Optional field
  }
  if (typeof value !== 'number' || isNaN(value)) {
    return `${fieldName} must be a number`;
  }
  if (!Number.isInteger(value)) {
    return `${fieldName} must be an integer (got ${value})`;
  }
  return null;
}

/**
 * Validate array is not empty
 */
export function validateNonEmptyArray(fieldName: string, value: any): string | null {
  if (!Array.isArray(value)) {
    return `${fieldName} must be an array`;
  }
  if (value.length === 0) {
    return `${fieldName} cannot be empty`;
  }
  return null;
}

/**
 * Validate date format (ISO 8601)
 */
export function validateISODate(fieldName: string, value: any): string | null {
  if (value === undefined || value === null) {
    return null; // Optional field
  }
  if (typeof value !== 'string') {
    return `${fieldName} must be a string`;
  }

  const isoDateRegex = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?)?$/;
  if (!isoDateRegex.test(value)) {
    return `${fieldName} must be in ISO 8601 format (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss.sssZ)`;
  }

  // Validate date is actually parseable
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) {
    return `${fieldName} is not a valid date`;
  }

  return null;
}

/**
 * Validate enum value
 */
export function validateEnum<T extends string | number>(
  fieldName: string,
  value: any,
  allowedValues: T[]
): string | null {
  if (value === undefined || value === null) {
    return null; // Optional field
  }
  if (!allowedValues.includes(value)) {
    return `${fieldName} must be one of: ${allowedValues.join(', ')} (got ${value})`;
  }
  return null;
}

// ============================================================================
// Entity-Specific Validators
// ============================================================================

/**
 * Validate work item creation arguments
 */
export function validateWorkItemCreate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required fields
  const titleError = validateRequired('title', args.title);
  if (titleError) errors.push(titleError);

  const categoryError = validateRequired('categoryId', args.categoryId);
  if (categoryError) errors.push(categoryError);

  // String length validations
  if (args.title) {
    const lengthError = validateStringLength('title', args.title, { min: 1, max: 500 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description) {
    const lengthError = validateStringLength('description', args.description, { max: 10000 });
    if (lengthError) errors.push(lengthError);
  }

  // Numeric validations
  const costError = validatePositiveNumber('estimatedCost', args.estimatedCost);
  if (costError) errors.push(costError);

  const boardError = validatePositiveNumber('boardId', args.boardId);
  if (boardError) errors.push(boardError);

  const stageError = validatePositiveNumber('stageId', args.stageId);
  if (stageError) errors.push(stageError);

  const milestoneError = validatePositiveNumber('milestoneId', args.milestoneId);
  if (milestoneError) errors.push(milestoneError);

  // Array validations
  if (args.assignedUserIds !== undefined) {
    const arrayError = validateNonEmptyArray('assignedUserIds', args.assignedUserIds);
    if (arrayError) errors.push(arrayError);
  }

  if (args.tagIds !== undefined) {
    const arrayError = validateNonEmptyArray('tagIds', args.tagIds);
    if (arrayError) errors.push(arrayError);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate work item update arguments
 */
export function validateWorkItemUpdate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required field
  const idError = validateRequired('workItemId', args.workItemId);
  if (idError) errors.push(idError);

  const integerError = validateInteger('workItemId', args.workItemId);
  if (integerError) errors.push(integerError);

  // At least one field to update
  const updateFields = ['title', 'description', 'stageId', 'boardId', 'milestoneId',
                        'importanceLevelId', 'estimatedCost', 'isCompleted', 'tagIds'];
  const hasUpdate = updateFields.some(field => args[field] !== undefined);
  if (!hasUpdate) {
    errors.push('At least one field must be provided to update');
  }

  // String length validations
  if (args.title !== undefined) {
    const lengthError = validateStringLength('title', args.title, { min: 1, max: 500 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description !== undefined) {
    const lengthError = validateStringLength('description', args.description, { max: 10000 });
    if (lengthError) errors.push(lengthError);
  }

  // Numeric validations
  const costError = validatePositiveNumber('estimatedCost', args.estimatedCost);
  if (costError) errors.push(costError);

  return { valid: errors.length === 0, errors };
}

/**
 * Validate extended work item update arguments (with setter operations)
 */
export function validateWorkItemUpdateExtended(args: any): ValidationResult {
  const errors: string[] = [];

  // Required field
  const idError = validateRequired('workItemId', args.workItemId);
  if (idError) errors.push(idError);

  const integerError = validateInteger('workItemId', args.workItemId);
  if (integerError) errors.push(integerError);

  // At least one field to update (extended set includes setter operations)
  const updateFields = [
    'title', 'description', 'stageId', 'boardId', 'milestoneId',
    'importanceLevelId', 'estimatedCost', 'isCompleted', 'tagIds',
    'categoryId', 'assignedUserIds', 'parentStoryId', 'designElementId',
    'removeFromBoard', 'removeParentStory', 'removeDesignElement'
  ];
  const hasUpdate = updateFields.some(field => args[field] !== undefined);
  if (!hasUpdate) {
    errors.push('At least one field must be provided to update');
  }

  // String length validations
  if (args.title !== undefined) {
    const lengthError = validateStringLength('title', args.title, { min: 1, max: 500 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description !== undefined) {
    const lengthError = validateStringLength('description', args.description, { max: 10000 });
    if (lengthError) errors.push(lengthError);
  }

  // Numeric validations
  const costError = validatePositiveNumber('estimatedCost', args.estimatedCost);
  if (costError) errors.push(costError);

  return { valid: errors.length === 0, errors };
}

/**
 * Validate board creation arguments
 */
export function validateBoardCreate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required field
  const nameError = validateRequired('name', args.name);
  if (nameError) errors.push(nameError);

  // String length
  if (args.name) {
    const lengthError = validateStringLength('name', args.name, { min: 1, max: 200 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description) {
    const lengthError = validateStringLength('description', args.description, { max: 5000 });
    if (lengthError) errors.push(lengthError);
  }

  // Date validations
  if (args.startDate) {
    const dateError = validateISODate('startDate', args.startDate);
    if (dateError) errors.push(dateError);
  }

  if (args.endDate) {
    const dateError = validateISODate('endDate', args.endDate);
    if (dateError) errors.push(dateError);
  }

  // Date range validation
  if (args.startDate && args.endDate) {
    const start = new Date(args.startDate);
    const end = new Date(args.endDate);
    if (start >= end) {
      errors.push('endDate must be after startDate');
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate project creation arguments
 */
export function validateProjectCreate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required field
  const nameError = validateRequired('name', args.name);
  if (nameError) errors.push(nameError);

  // String length
  if (args.name) {
    const lengthError = validateStringLength('name', args.name, { min: 1, max: 200 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description) {
    const lengthError = validateStringLength('description', args.description, { max: 5000 });
    if (lengthError) errors.push(lengthError);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate comment creation arguments
 */
export function validateCommentCreate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required fields
  const workItemError = validateRequired('workItemId', args.workItemId);
  if (workItemError) errors.push(workItemError);

  const textError = validateRequired('text', args.text);
  if (textError) errors.push(textError);

  // String length
  if (args.text) {
    const lengthError = validateStringLength('text', args.text, { min: 1, max: 10000 });
    if (lengthError) errors.push(lengthError);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate milestone creation arguments
 */
export function validateMilestoneCreate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required field
  const nameError = validateRequired('name', args.name);
  if (nameError) errors.push(nameError);

  // String length
  if (args.name) {
    const lengthError = validateStringLength('name', args.name, { min: 1, max: 200 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description) {
    const lengthError = validateStringLength('description', args.description, { max: 5000 });
    if (lengthError) errors.push(lengthError);
  }

  // Date validation
  if (args.dueDate) {
    const dateError = validateISODate('dueDate', args.dueDate);
    if (dateError) errors.push(dateError);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate design element creation arguments
 */
export function validateDesignElementCreate(args: any): ValidationResult {
  const errors: string[] = [];

  // Required fields
  const typeError = validateRequired('typeId', args.typeId);
  if (typeError) errors.push(typeError);

  const nameError = validateRequired('name', args.name);
  if (nameError) errors.push(nameError);

  // String length
  if (args.name) {
    const lengthError = validateStringLength('name', args.name, { min: 1, max: 200 });
    if (lengthError) errors.push(lengthError);
  }

  if (args.description) {
    const lengthError = validateStringLength('description', args.description, { max: 10000 });
    if (lengthError) errors.push(lengthError);
  }

  return { valid: errors.length === 0, errors };
}

// ============================================================================
// Generic Validation Runner
// ============================================================================

/**
 * Run multiple validation rules and collect errors
 */
export function validate<T>(
  data: T,
  rules: ValidationRule<T>[]
): ValidationResult {
  const errors: string[] = [];

  for (const rule of rules) {
    const value = (data as any)[rule.field];
    const error = rule.validate(value, data);
    if (error) {
      errors.push(error);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Throw error if validation fails
 */
export function assertValid(result: ValidationResult, operationName: string): void {
  if (!result.valid) {
    const errorMessage = [
      `Validation failed for ${operationName}:`,
      ...result.errors.map(e => `  - ${e}`)
    ].join('\n');
    throw new Error(errorMessage);
  }
}
