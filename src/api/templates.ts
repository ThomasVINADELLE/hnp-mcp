/**
 * Work item template system with placeholder expansion.
 *
 * Provides built-in templates (bug-report, feature, research-task) with
 * placeholder syntax ({title}, {description}) for rapid work item creation
 * with consistent structure.
 */

interface WorkItemTemplate {
  name: string;
  title: string;
  categoryId: string | number;
  importanceLevelId: string | number;
  tags: string[];
  description: string;
}

interface TemplateValues {
  [key: string]: string;
}

/**
 * Built-in work item templates with structured descriptions.
 *
 * Each template includes:
 * - Title format with placeholders
 * - Default categoryId and importanceLevelId (name or numeric ID)
 * - Structured markdown description template
 *
 * Available templates:
 * - `bug-report`: Bug tracking with reproduction steps
 * - `feature`: Feature requests with requirements/acceptance criteria
 * - `research-task`: Research tasks with goals/questions/deliverables
 */
export const TEMPLATES = new Map<string, WorkItemTemplate>([
  ['bug-report', {
    name: 'bug-report',
    title: '[Bug] {title}',
    categoryId: 'bug',
    importanceLevelId: 'high',
    tags: [],
    description: `## Bug Description
{description}

## Steps to Reproduce
1.
2.
3.

## Expected Behavior


## Actual Behavior


## Environment
- Platform:
- Version: `
  }],

  ['feature', {
    name: 'feature',
    title: '[Feature] {title}',
    categoryId: 'programming',
    importanceLevelId: 'normal',
    tags: [],
    description: `## Summary
{description}

## Requirements
- [ ]
- [ ]

## Acceptance Criteria
- [ ]
- [ ] `
  }],

  ['research-task', {
    name: 'research-task',
    title: '[Research] {title}',
    categoryId: 'ideas',
    importanceLevelId: 'normal',
    tags: [],
    description: `## Research Goal
{description}

## Questions to Answer
-
-

## Resources
-

## Deliverables
- `
  }]
]);

/**
 * Expand template placeholders with user-provided values.
 *
 * Replaces `{placeholder}` syntax in title and description with corresponding
 * values from the `values` object. Unmatched placeholders are left as-is.
 *
 * @param template - Template to expand
 * @param values - Key-value pairs for placeholder substitution
 * @returns New template with placeholders replaced
 *
 * @example
 * ```typescript
 * const template = getTemplate('bug-report');
 * const expanded = expandTemplate(template, {
 *   title: 'Crash on startup',
 *   description: 'Application crashes when launched without GPU'
 * });
 * // expanded.title: "[Bug] Crash on startup"
 * // expanded.description: "## Bug Description\nApplication crashes when..."
 * ```
 */
export function expandTemplate(
  template: WorkItemTemplate,
  values: TemplateValues
): WorkItemTemplate {
  const expanded = { ...template };

  // Expand placeholders in title and description
  if (expanded.title) {
    expanded.title = expanded.title.replace(/\{(\w+)\}/g, (match, key) => values[key] || match);
  }
  if (expanded.description) {
    expanded.description = expanded.description.replace(/\{(\w+)\}/g, (match, key) => values[key] || match);
  }

  return expanded;
}

/**
 * List all available templates (without full descriptions).
 *
 * Returns template metadata (name, title format, categoryId, importanceLevelId, tags)
 * excluding the full description field to reduce output size.
 *
 * @returns Array of template metadata objects
 *
 * @example
 * ```typescript
 * const templates = listTemplates();
 * // [
 * //   { name: 'bug-report', title: '[Bug] {title}', categoryId: 'bug', ... },
 * //   { name: 'feature', title: '[Feature] {title}', categoryId: 'programming', ... },
 * //   ...
 * // ]
 * ```
 */
export function listTemplates(): Array<Omit<WorkItemTemplate, 'description'>> {
  return Array.from(TEMPLATES.values()).map(t => ({
    name: t.name,
    title: t.title,
    categoryId: t.categoryId,
    importanceLevelId: t.importanceLevelId,
    tags: t.tags
  }));
}

/**
 * Get a template by name with full description.
 *
 * @param name - Template identifier ('bug-report', 'feature', 'research-task')
 * @returns Complete template object with description
 * @throws Error if template name is not found
 *
 * @example
 * ```typescript
 * const bugTemplate = getTemplate('bug-report');
 * // Returns full template including structured description
 * ```
 */
export function getTemplate(name: string): WorkItemTemplate {
  const template = TEMPLATES.get(name);
  if (!template) {
    throw new Error(`Unknown template: ${name}. Available: ${Array.from(TEMPLATES.keys()).join(', ')}`);
  }
  return template;
}
