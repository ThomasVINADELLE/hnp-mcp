/**
 * Token-efficient formatting of tool results.
 *
 * The HacknPlan API repeats the same metadata in every object (creation dates, icons, colors,
 * per-category permissions, the project id, full board/stage/category objects, membership flags).
 * This module strips that noise from every tool result before it is sent to the model.
 *
 * Set HACKNPLAN_RAW_OUTPUT=true to get the untouched, pretty-printed API output.
 */

// Keys that never carry information useful to the model
const DROPPED_KEYS = new Set([
  'creationDate',
  'updateDate',
  'icon',
  'color',
  'displayIconOnly',
  'permissions',
  'gameDesignModelPermissions',
  'email',
  'isUnblocker',
  'creator',
  'boardIndex',
  'designElementIndex',
]);

// Numeric keys dropped when they are 0
const ZERO_DROPPED_KEYS = new Set([
  'estimatedCost',
  'loggedCost',
  'storyTasksEstimatedCost',
  'storyTasksLoggedCost',
  'totalWorkItemCount',
  'closedWorkItemCount',
]);

// Boolean keys dropped when false (absent means false)
const FALSE_DROPPED_KEYS = new Set([
  'hasDependencies',
  'isBlocked',
  'isGuest',
  'isAdmin',
  'isDefault',
  'isStory',
  'isClosed',
]);

// Boolean keys dropped when true (absent means true)
const TRUE_DROPPED_KEYS = new Set(['isActive']);

// Nested references reduced to their ids and name
const REFERENCE_KEYS = new Set([
  'category',
  'stage',
  'importanceLevel',
  'type',
  'board',
  'milestone',
  'parent',
  'parentStory',
  'designElement',
]);

const REFERENCE_KEPT_KEYS = new Set(['name', 'title', 'status']);

// Descriptions in multi-item results are cut to this many characters
const LIST_DESCRIPTION_MAX_LENGTH = 200;

// Write tools echo back the text the caller just sent: these keys are dropped from their results
const WRITE_TOOL_PREFIXES = ['create_', 'update_'];
const ECHOED_TEXT_KEYS = new Set(['description']);

interface CompactOptions {
  truncateDescriptions: boolean;
  dropEchoedText: boolean;
}

// Write results also drop every field the caller did not send, except these and the item's own numeric ids
const WRITE_IDENTITY_KEYS = new Set(['id', 'name', 'title']);

function isWriteTool(toolName: string): boolean {
  return WRITE_TOOL_PREFIXES.some((prefix) => toolName.startsWith(prefix));
}

// Request keys map to response keys: designElementId -> designElement, assignedUserIds -> assignedUsers
function toResponseKey(key: string): string {
  if (key === 'isCompleted') return 'stage';
  if (key.endsWith('Ids')) return `${key.slice(0, -3)}s`;
  if (key.endsWith('Id')) return key.slice(0, -2);
  return key;
}

// Collects the field names the caller sent, from the items array or the root arguments
function getRequestedKeys(args: unknown): Set<string> {
  const requested = new Set<string>();
  if (!isPlainObject(args)) return requested;
  const sources = Array.isArray(args.items) ? args.items.filter(isPlainObject) : [args];
  for (const source of sources) {
    for (const key of Object.keys(source)) {
      requested.add(key);
      requested.add(toResponseKey(key));
    }
  }
  return requested;
}

function keepEntityFields(value: unknown, requested: Set<string>): unknown {
  if (Array.isArray(value)) return value.map((entry) => keepEntityFields(entry, requested));
  if (!isPlainObject(value)) return value;
  const kept: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    const isIdentity = WRITE_IDENTITY_KEYS.has(key) || (isIdKey(key) && typeof entry === 'number');
    if (isIdentity || requested.has(key)) kept[key] = entry;
  }
  return kept;
}

// Batch results keep their counts, errors and warnings; only the returned entities are trimmed
function keepRequestedFields(value: unknown, requested: Set<string>): unknown {
  if (isPlainObject(value) && Array.isArray(value.items)) {
    return { ...value, items: keepEntityFields(value.items, requested) };
  }
  return keepEntityFields(value, requested);
}

export function isRawOutputEnabled(): boolean {
  return process.env.HACKNPLAN_RAW_OUTPUT === 'true';
}

/**
 * Serializes a tool result for the model: compacted and minified, or raw and pretty-printed.
 */
export function formatToolResult(result: unknown, toolName = '', args: unknown = undefined): string {
  if (isRawOutputEnabled()) {
    return JSON.stringify(result, null, 2);
  }
  return JSON.stringify(compactOutput(result, toolName, args)) ?? 'null';
}

/**
 * Returns a compacted deep copy of a tool result.
 */
export function compactOutput(value: unknown, toolName = '', args: unknown = undefined): unknown {
  const options: CompactOptions = { truncateDescriptions: isMultiItemResult(value), dropEchoedText: isWriteTool(toolName) };
  const compacted = compactValue(value, '', options);
  return options.dropEchoedText ? keepRequestedFields(compacted, getRequestedKeys(args)) : compacted;
}

function isMultiItemResult(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 1;
  if (isPlainObject(value) && Array.isArray(value.items)) return value.items.length > 1;
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIdKey(key: string): boolean {
  return key !== 'projectId' && key.endsWith('Id');
}

function compactValue(value: unknown, parentKey: string, options: CompactOptions): unknown {
  if (Array.isArray(value)) {
    return value.map((element) => compactValue(element, parentKey, options));
  }
  if (!isPlainObject(value)) {
    return value;
  }

  // Project membership ({ projectId, user: {...}, isAdmin, ... }) becomes a flat user
  if (isPlainObject(value.user) && value.user.id !== undefined && 'isActive' in value) {
    return compactMembership(value);
  }

  if (REFERENCE_KEYS.has(parentKey)) {
    return compactReference(value);
  }

  const hasOtherId = Object.keys(value).some((key) => isIdKey(key) || key === 'id' || key === 'user');
  const compacted: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(value)) {
    if (DROPPED_KEYS.has(key)) continue;
    if (key === 'projectId' && hasOtherId) continue;
    // Design element ordering index; batch error "index" fields are kept
    if (key === 'index' && 'designElementId' in value) continue;
    if (entry === null || entry === undefined) continue;
    if (entry === '' ) continue;
    if (entry === 0 && ZERO_DROPPED_KEYS.has(key)) continue;
    if (entry === false && FALSE_DROPPED_KEYS.has(key)) continue;
    if (entry === true && TRUE_DROPPED_KEYS.has(key)) continue;
    if (Array.isArray(entry) && entry.length === 0 && key !== 'items') continue;

    if (options.dropEchoedText && ECHOED_TEXT_KEYS.has(key)) continue;

    if (key === 'description' && options.truncateDescriptions && typeof entry === 'string' && entry.length > LIST_DESCRIPTION_MAX_LENGTH) {
      compacted[key] = `${entry.slice(0, LIST_DESCRIPTION_MAX_LENGTH)}… [truncated: fetch the single item for the full text]`;
      continue;
    }

    const compactedEntry = compactValue(entry, key, options);
    if (isPlainObject(compactedEntry) && Object.keys(compactedEntry).length === 0) continue;
    compacted[key] = compactedEntry;
  }

  return compacted;
}

function compactReference(value: Record<string, unknown>): Record<string, unknown> {
  const compacted: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === null || entry === undefined || entry === '') continue;
    if (isIdKey(key) || REFERENCE_KEPT_KEYS.has(key)) {
      compacted[key] = entry;
    }
  }
  return compacted;
}

function compactMembership(value: Record<string, unknown>): Record<string, unknown> {
  const user = value.user as Record<string, unknown>;
  const compacted: Record<string, unknown> = { id: user.id };
  if (user.username !== undefined) compacted.username = user.username;
  if (user.name !== undefined) compacted.name = user.name;
  if (value.isAdmin === true) compacted.isAdmin = true;
  if (value.isGuest === true) compacted.isGuest = true;
  if (value.isActive === false) compacted.isActive = false;
  return compacted;
}
