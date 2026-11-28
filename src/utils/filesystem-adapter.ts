import fs from 'fs/promises';
import path from 'path';

/**
 * Abstraction for filesystem operations to enable testing
 */
export interface FileSystemAdapter {
  read(filePath: string): Promise<string | null>;
  write(filePath: string, content: string): Promise<void>;
  exists(filePath: string): Promise<boolean>;
  mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  unlink(filePath: string): Promise<void>;
}

/**
 * Real filesystem implementation (wraps fs/promises)
 */
export class RealFileSystem implements FileSystemAdapter {
  async read(filePath: string): Promise<string | null> {
    try {
      return await fs.readFile(filePath, 'utf-8');
    } catch (err: any) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  async write(filePath: string, content: string): Promise<void> {
    await fs.writeFile(filePath, content, 'utf-8');
  }

  async exists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<void> {
    await fs.mkdir(dirPath, options);
  }

  async rename(oldPath: string, newPath: string): Promise<void> {
    await fs.rename(oldPath, newPath);
  }

  async unlink(filePath: string): Promise<void> {
    await fs.unlink(filePath);
  }
}

/**
 * In-memory filesystem for testing (no real disk I/O)
 */
export class InMemoryFileSystem implements FileSystemAdapter {
  private files = new Map<string, string>();
  private directories = new Set<string>();
  public failNextOperation: string | null = null; // For failure injection

  async read(filePath: string): Promise<string | null> {
    if (this.failNextOperation === 'read') {
      this.failNextOperation = null;
      throw new Error('ENOENT: no such file or directory');
    }
    return this.files.get(filePath) ?? null;
  }

  async write(filePath: string, content: string): Promise<void> {
    if (this.failNextOperation === 'write') {
      this.failNextOperation = null;
      throw new Error('ENOSPC: no space left on device');
    }
    const dir = path.dirname(filePath);
    if (!this.directories.has(dir) && dir !== '.') {
      throw new Error(`ENOENT: directory does not exist: ${dir}`);
    }
    this.files.set(filePath, content);
  }

  async exists(filePath: string): Promise<boolean> {
    return this.files.has(filePath) || this.directories.has(filePath);
  }

  async mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<void> {
    if (options?.recursive) {
      // Create all parent directories
      const parts = dirPath.split(path.sep);
      let current = '';
      for (const part of parts) {
        current = current ? path.join(current, part) : part;
        this.directories.add(current);
      }
    } else {
      if (this.directories.has(dirPath)) {
        throw new Error(`EEXIST: directory already exists: ${dirPath}`);
      }
      this.directories.add(dirPath);
    }
  }

  async rename(oldPath: string, newPath: string): Promise<void> {
    const content = this.files.get(oldPath);
    if (content === undefined) {
      throw new Error(`ENOENT: no such file: ${oldPath}`);
    }
    this.files.delete(oldPath);
    this.files.set(newPath, content);
  }

  async unlink(filePath: string): Promise<void> {
    if (!this.files.has(filePath)) {
      throw new Error(`ENOENT: no such file: ${filePath}`);
    }
    this.files.delete(filePath);
  }

  // Test utilities
  clear(): void {
    this.files.clear();
    this.directories.clear();
  }

  getFiles(): Map<string, string> {
    return new Map(this.files);
  }

  injectFailure(operation: 'read' | 'write'): void {
    this.failNextOperation = operation;
  }
}

// Default export for production use
export const defaultFileSystem: FileSystemAdapter = new RealFileSystem();
