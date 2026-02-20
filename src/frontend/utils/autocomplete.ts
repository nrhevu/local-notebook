/**
 * Autocomplete utility functions for @ file mentions
 */
import Fuse from 'fuse.js';

/**
 * Find the active @ mention at cursor position.
 * Scans backwards from cursor to find @ symbol.
 */
export function findActiveMention(
  text: string,
  cursorPosition: number
): { start: number; filterText: string } | null {
  // Work backwards from cursor to find @
  let atIndex = -1;
  for (let i = cursorPosition - 1; i >= 0; i--) {
    const char = text[i];
    // Stop if we hit whitespace (not part of mention)
    if (char === ' ' || char === '\n' || char === '\t') {
      break;
    }
    if (char === '@') {
      atIndex = i;
      break;
    }
  }

  if (atIndex === -1) return null;

  // Extract filter text (everything between @ and cursor)
  const filterText = text.slice(atIndex + 1, cursorPosition);

  return {
    start: atIndex,
    filterText
  };
}

/**
 * Parse input text to extract all @mentions.
 * Returns array of mentioned file paths that exist in validFiles.
 */
export function parseInputMentions(
  text: string,
  validFiles: Set<string>
): { cleanText: string; files: string[] } {
  const files: string[] = [];

  // Regex to find @mentions - matches @ followed by non-whitespace
  const mentionRegex = /@([^\s]+)/g;
  let match;

  while ((match = mentionRegex.exec(text)) !== null) {
    const mentionedPath = match[1];
    if (validFiles.has(mentionedPath)) {
      files.push(mentionedPath);
    }
  }

  return {
    cleanText: text,
    files: [...new Set(files)] // Deduplicate
  };
}

/**
 * Create fuzzy search instance for files.
 */
export function createFileFuzzySearch(files: string[]): Fuse<string> {
  return new Fuse(files, {
    threshold: 0.4, // Lower = stricter matching
    distance: 100,
    includeScore: true
  });
}

/**
 * Filter files using fuzzy search.
 * Pass the original files array for when query is empty.
 */
export function fuzzyFilterFiles(
  fuse: Fuse<string>,
  query: string,
  allFiles: string[],
  limit: number = 10
): string[] {
  if (!query) {
    // Return first N files when no query
    return allFiles.slice(0, limit);
  }

  const results = fuse.search(query, { limit });
  return results.map(r => r.item);
}

/**
 * Insert file at mention position in text.
 */
export function insertFileAtMention(
  text: string,
  mentionStart: number,
  cursorPosition: number,
  filePath: string
): { newText: string; newCursorPosition: number } {
  // Replace @filterText with @filePath
  const before = text.slice(0, mentionStart);
  const after = text.slice(cursorPosition);
  const newText = before + '@' + filePath + ' ' + after;
  // +1 for @, +1 for space after filepath
  const newCursorPosition = mentionStart + 1 + filePath.length + 1;

  return { newText, newCursorPosition };
}
