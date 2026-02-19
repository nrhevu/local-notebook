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

    // Spawn Python process from virtual environment
    this.process = spawn(pythonExecutable, [scriptPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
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

    // Handle stderr
    this.process.stderr?.on('data', (data: Buffer) => {
      const errorStr = data.toString();
      console.error('[Python Error]', errorStr); // Log Detailed error to terminal
      if (this.onDataCallback) {
        this.onDataCallback({
          error: errorStr
        });
      }
    });

    // Handle process exit
    this.process.on('exit', (code) => {
      if (code !== 0 && this.onDataCallback) {
        this.onDataCallback({
          error: `Python process exited with code ${code}`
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
