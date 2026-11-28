/**
 * File system utilities for attachment handling
 */
import fs from 'fs/promises';
import path from 'path';
import mime from 'mime-types';
import { validateFilePath as validatePathSecurity } from './file-validation.js';

/**
 * Read file as Buffer for multipart upload
 *
 * @param filePath - Path to file to read
 * @returns File contents as Buffer
 * @throws Error if file cannot be read
 *
 * @example
 * ```typescript
 * const buffer = await readFileAsBuffer('./screenshot.png');
 * ```
 */
export async function readFileAsBuffer(filePath: string): Promise<Buffer> {
  try {
    // Security: Validate path to prevent directory traversal
    const safePath = validatePathSecurity(filePath);
    return await fs.readFile(safePath);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Path traversal blocked')) {
      throw error; // Re-throw security errors as-is
    }
    throw new Error(`Failed to read file: ${filePath}`);
  }
}

/**
 * Get MIME type from file extension
 *
 * @param filePath - Path to file (only extension is used)
 * @returns MIME type string (defaults to 'application/octet-stream')
 *
 * @example
 * ```typescript
 * getMimeType('screenshot.png');  // 'image/png'
 * getMimeType('document.pdf');    // 'application/pdf'
 * getMimeType('unknown.xyz');     // 'application/octet-stream'
 * ```
 */
export function getMimeType(filePath: string): string {
  return mime.lookup(filePath) || 'application/octet-stream';
}

/**
 * Write Buffer to file
 *
 * @param savePath - Path where file should be saved
 * @param buffer - File contents as Buffer
 * @returns Absolute path where file was saved
 * @throws Error if file cannot be written
 *
 * @example
 * ```typescript
 * const savedPath = await writeBufferToFile('./download.pdf', buffer);
 * console.log(`Saved to: ${savedPath}`);
 * ```
 */
export async function writeBufferToFile(
  savePath: string,
  buffer: Buffer
): Promise<string> {
  try {
    // Security: Validate path to prevent directory traversal
    const safePath = validatePathSecurity(savePath);

    // Ensure parent directory exists
    await ensureDirectoryExists(path.dirname(safePath));

    await fs.writeFile(safePath, buffer);
    return safePath; // Return validated path
  } catch (error) {
    if (error instanceof Error && error.message.includes('Path traversal blocked')) {
      throw error; // Re-throw security errors as-is
    }
    throw new Error(`Failed to write file: ${savePath}`);
  }
}

/**
 * Validate that file path exists and is accessible
 *
 * @param filePath - Path to validate
 * @throws Error if file does not exist or is not accessible
 *
 * @example
 * ```typescript
 * await validateFileExists('./screenshot.png');  // OK
 * await validateFileExists('./missing.txt');      // Throws
 * ```
 */
export async function validateFileExists(filePath: string): Promise<void> {
  try {
    // Security: Validate path first
    const safePath = validatePathSecurity(filePath);
    await fs.access(safePath);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Path traversal blocked')) {
      throw error; // Re-throw security errors as-is
    }
    throw new Error(`File not found: ${filePath}`);
  }
}

/**
 * Ensure a directory exists, creating it if necessary
 *
 * @param dirPath - Directory path to ensure
 * @throws Error if directory cannot be created
 *
 * @example
 * ```typescript
 * await ensureDirectoryExists('.cache/attachments');
 * ```
 */
export async function ensureDirectoryExists(dirPath: string): Promise<void> {
  try {
    // Security: Validate path first
    const safePath = validatePathSecurity(dirPath);
    await fs.mkdir(safePath, { recursive: true });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Path traversal blocked')) {
      throw error; // Re-throw security errors as-is
    }
    throw new Error(`Failed to create directory: ${dirPath}`);
  }
}

/**
 * @deprecated Use validateFileExists instead
 */
export const validateFilePath = validateFileExists;
