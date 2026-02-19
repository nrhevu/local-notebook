/**
 * Utility functions for file system operations
 */
import * as fs from 'fs';
import * as path from 'path';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.local-notebook',
  'dist',
  'build',
  '__pycache__',
  '.venv',
  'venv',
  '.idea',
  '.vscode'
]);

const EXCLUDED_EXTENSIONS = new Set([
  '.pyc',
  '.pyo',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.ico',
  '.svg'
]);

export function getFilesInDirectory(dirPath: string, recursive: boolean = false): string[] {
  const files: string[] = [];

  function traverse(currentPath: string): void {
    try {
      const entries = fs.readdirSync(currentPath, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(currentPath, entry.name);
        const relativePath = path.relative(dirPath, fullPath);

        // Skip excluded directories
        if (entry.isDirectory()) {
          if (!EXCLUDED_DIRS.has(entry.name) && recursive) {
            traverse(fullPath);
          }
        } else if (entry.isFile()) {
          // Skip excluded extensions
          const ext = path.extname(entry.name).toLowerCase();
          if (!EXCLUDED_EXTENSIONS.has(ext)) {
            files.push(relativePath);
          }
        }
      }
    } catch (error) {
      // Ignore permission errors
    }
  }

  traverse(dirPath);
  return files.sort();
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export function getFileInfo(filePath: string): { size: string; exists: boolean } {
  try {
    const stats = fs.statSync(filePath);
    return {
      size: formatFileSize(stats.size),
      exists: true
    };
  } catch {
    return {
      size: '0 B',
      exists: false
    };
  }
}
