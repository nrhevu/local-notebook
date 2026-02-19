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
  status?: string;
  warning?: string;
  files?: string[];
  response?: string;
}
