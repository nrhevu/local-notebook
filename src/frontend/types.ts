/**
 * Type definitions for the application
 */

export interface Message {
  role: 'user' | 'assistant';
  content: string;
  files?: string[];
}

export interface FileItem {
  label: string;
  value: string;
}

export interface QueryPayload {
  query: string;
  files: string[];
}

export interface BackendResponse {
  token?: string;
  done?: boolean;
  error?: string;
  traceback?: string;  // Python traceback for debugging
  status?: string;
  warning?: string;
  files?: string[];
  response?: string;
}

// Autocomplete types
export interface MentionPosition {
  start: number;      // Index where @ appears
  filterText: string; // Text typed after @
}

export interface AutocompleteState {
  active: boolean;
  mentionStart: number;
  filterText: string;
  selectedIndex: number;
}

export interface ParsedInput {
  cleanText: string;
  files: string[];
}
