/**
 * Centralized debug logging utility
 *
 * Set DEBUG=true in .env to enable verbose debug logging
 */

const DEBUG = process.env.DEBUG === 'true';

export const logger = {
  /**
   * Frontend/UI debug logs (gated by DEBUG flag)
   */
  frontend: (...args: unknown[]) => {
    if (DEBUG) console.error('[App:Frontend]', ...args);
  },

  /**
   * Python bridge IPC debug logs (gated by DEBUG flag)
   */
  bridge: (...args: unknown[]) => {
    if (DEBUG) console.error('[App:Bridge]', ...args);
  },

  /**
   * Backend status messages (always visible - important for users)
   */
  backend: (...args: unknown[]) => {
    console.error('[App:Backend]', ...args);
  },

  /**
   * Error messages (always visible)
   */
  error: (...args: unknown[]) => {
    console.error('[App:Error]', ...args);
  },

  /**
   * Warning messages (always visible)
   */
  warn: (...args: unknown[]) => {
    console.error('[App:Warning]', ...args);
  },
};
