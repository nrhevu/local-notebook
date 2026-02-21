/**
 * Bridge for communicating with the Python backend via subprocess
 */
import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import { QueryPayload, BackendResponse } from './types.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class PythonBridge {
  private process: ChildProcess | null = null;
  private onDataCallback: ((data: BackendResponse) => void) | null = null;
  private buffer: string = '';
  // Track if we've sent a structured error via stdout to avoid duplicate error messages on exit
  private hasReportedStdoutError: boolean = false;

  constructor() {
    this.startPythonProcess();
    this.registerCleanupHandlers();
  }

  /**
   * Find Python executable, preferring virtual environment
   */
  private findPythonExecutable(): string {
    // Get project root (assuming we're in dist/frontend or src/frontend)
    const projectRoot = path.resolve(__dirname, '..', '..');

    // Check for virtual environment Python (uv creates .venv)
    const venvPaths = [
      path.join(projectRoot, '.venv', 'bin', 'python3'),      // Unix
      path.join(projectRoot, '.venv', 'bin', 'python'),       // Unix
      path.join(projectRoot, '.venv', 'Scripts', 'python.exe'), // Windows
    ];

    for (const venvPath of venvPaths) {
      if (fs.existsSync(venvPath)) {
        return venvPath;
      }
    }

    // Fall back to system Python
    return process.platform === 'win32' ? 'python' : 'python3';
  }

  /**
   * Check if stderr message is a known benign warning that should be ignored.
   *
   * Defense-in-depth: Python suppresses stderr during initialization, but some
   * warnings may leak through due to buffering or async I/O. This provides
   * a second layer of filtering.
   */
  private isBenignStderrMessage(errorStr: string): boolean {
    const benignPatterns: (string | RegExp)[] = [
      // LanceDB/lance library messages about missing tables/datasets - expected on first run
      /table .+ doesn't exist/i,
      /table not found/i,
      /no existing dataset/i,
      // Python INFO logs (format: "timestamp - INFO - message")
      /- INFO -/,
      // Python WARNING logs from specific libraries we know are benign
      /WARNING:llama_index/i,
      // Rust lance library warnings (format: "[timestamp WARN lance::module] message")
      /WARN\s+lance/i,
      // HTTP request logging from httpx/httpcore
      /HTTP Request: (GET|POST|PUT|DELETE|PATCH)/i,
    ];

    return benignPatterns.some(pattern => {
      if (pattern instanceof RegExp) {
        return pattern.test(errorStr);
      }
      // String pattern - case-insensitive substring match
      return errorStr.toLowerCase().includes(pattern.toLowerCase());
    });
  }

  private parseStderrMessage(errorStr: string): BackendResponse | null {
    // Filter out known benign messages from libraries
    if (this.isBenignStderrMessage(errorStr)) {
      return null;  // Signal to caller that this should be ignored
    }

    try {
      const errorObj = JSON.parse(errorStr);

      // Structured error from our Python code - preserve structure
      if (errorObj.error) {
        return {
          error: errorObj.error,
          traceback: errorObj.traceback  // Keep separate for optional display
        };
      }

      // JSON but not our error format - pass through
      return { error: errorStr };
    } catch {
      // Not JSON - raw stderr from libraries
      return { error: errorStr };
    }
  }

  private registerCleanupHandlers(): void {
    // Register cleanup handlers for process exit to prevent orphaned Python processes
    process.on('exit', () => this.close());
    process.on('SIGINT', () => {
      this.close();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      this.close();
      process.exit(0);
    });
  }

  private startPythonProcess(): void {
    const scriptPath = path.join(__dirname, '..', 'backend', 'engine.py');
    const pythonExecutable = this.findPythonExecutable();

    console.error('[Python Bridge] Starting Python process');
    console.error(`  Python: ${pythonExecutable}`);
    console.error(`  Script: ${scriptPath}`);

    // Spawn Python process from virtual environment
    // Set RUST_LOG=error to suppress INFO/WARN logs from lance (Rust library used by LanceDB)
    this.process = spawn(pythonExecutable, [scriptPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, RUST_LOG: 'error' },
    });

    // Handle stdout
    this.process.stdout?.on('data', (data: Buffer) => {
      this.buffer += data.toString();
      const lines = this.buffer.split('\n');

      // Process all complete lines
      for (let i = 0; i < lines.length - 1; i++) {
        const line = lines[i].trim();
        if (line) {
          try {
            const parsed = JSON.parse(line);
            if (this.onDataCallback) {
              if (parsed.error) {
                this.hasReportedStdoutError = true;
              }
              this.onDataCallback(parsed);
            }
          } catch (e) {
            // Ignore parse errors
          }
        }
      }

      // Keep the last incomplete line in buffer
      this.buffer = lines[lines.length - 1];
    });

    // Handle stderr - capture any genuine errors or warnings
    this.process.stderr?.on('data', (data: Buffer) => {
      const errorStr = data.toString();

      // Parse stderr - returns null for benign messages that should be ignored
      const parsed = this.parseStderrMessage(errorStr);

      if (parsed === null) {
        // Benign message (e.g., LanceDB "table doesn't exist" warning)
        // Log it for debugging but don't treat as error
        console.error('[Python stderr - ignored]', errorStr.trim());
        return;
      }

      // Log to console for debugging
      console.error('━━━ [Python stderr] ━━━');
      console.error(errorStr);

      // Forward to callback
      if (this.onDataCallback) {
        this.onDataCallback(parsed);
      }
    });

    // Handle process exit
    this.process.on('exit', (code, signal) => {
      const exitInfo = signal ? `signal ${signal}` : `code ${code}`;

      console.error(`[Python Process Exit] ${exitInfo}`);

      // Only show generic error if we haven't sent a structured error via stdout
      // stderr errors are logged to console but structured stdout errors are more informative for users
      if (code !== 0 && !this.hasReportedStdoutError && this.onDataCallback) {
        this.onDataCallback({
          error: `Python process exited with ${exitInfo}.\n\nTroubleshooting:\n- Run 'npm run setup' to install dependencies\n- Check if GOOGLE_API_KEY is set in .env\n- Look for errors in the terminal output above`
        });
      }
    });
  }

  public sendQuery(payload: QueryPayload): void {
    if (this.process && this.process.stdin) {
      this.process.stdin.write(JSON.stringify(payload) + '\n');
    }
  }

  public onData(callback: (data: BackendResponse) => void): void {
    this.onDataCallback = callback;
  }

  public close(): void {
    if (this.process) {
      this.process.kill('SIGTERM');
      this.process = null;
    }
  }
}
