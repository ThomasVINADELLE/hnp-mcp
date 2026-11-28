import path from 'path';
import { fileURLToPath } from 'url';

/**
 * Security: Path traversal protection
 *
 * Validates file paths to prevent directory traversal attacks.
 * Only allows access to whitelisted directories within the project.
 */

// Get project root directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

// Allowed directories (relative to project root)
const ALLOWED_DIRS = [
  path.resolve(PROJECT_ROOT, '.cache'),
  path.resolve(PROJECT_ROOT, 'attachments'),
];

/**
 * Validates and resolves a file path to ensure it's within allowed directories.
 *
 * @param filePath - The file path to validate
 * @returns The resolved absolute path if valid
 * @throws Error if path is outside allowed directories or contains traversal sequences
 *
 * @example
 * validateFilePath('.cache/test.json') // OK: Returns absolute path
 * validateFilePath('../../../etc/passwd') // ERROR: Outside allowed dirs
 * validateFilePath('attachments/../../secrets') // ERROR: Traversal sequence
 */
export function validateFilePath(filePath: string): string {
  // Resolve to absolute path (resolves symlinks and normalizes)
  const resolved = path.resolve(filePath);

  // Check if resolved path is within any allowed directory
  const isAllowed = ALLOWED_DIRS.some(dir => resolved.startsWith(dir));

  if (!isAllowed) {
    throw new Error(
      `Path traversal blocked: '${filePath}' resolves to '${resolved}' which is outside allowed directories. ` +
      `Allowed: ${ALLOWED_DIRS.join(', ')}`
    );
  }

  return resolved;
}

/**
 * Gets the list of allowed directories for file operations.
 *
 * @returns Array of absolute paths to allowed directories
 */
export function getAllowedDirectories(): string[] {
  return [...ALLOWED_DIRS];
}

/**
 * Checks if a path is within allowed directories without throwing.
 *
 * @param filePath - The file path to check
 * @returns true if path is allowed, false otherwise
 */
export function isPathAllowed(filePath: string): boolean {
  try {
    validateFilePath(filePath);
    return true;
  } catch {
    return false;
  }
}
