# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

LocalNotebook CLI is a terminal application for chatting with local files using Google Gemini and RAG (Retrieval Augmented Generation). It's a dual-language application with a Node.js/TypeScript frontend and a Python backend communicating via JSON over stdin/stdout.

## Contents
- [Development Commands](#development-commands)
- [Architecture Overview](#architecture-overview)
  - [Two-Process Communication Model](#two-process-communication-model)
  - [Critical Communication Protocol](#critical-communication-protocol)
  - [Smart Caching System](#smart-caching-system)
  - [Vector Database (LanceDB)](#vector-database-lancedb)
  - [React State Management in CLI](#react-state-management-in-cli)
- [File Organization Patterns](#file-organization-patterns)
- [Configuration Constants](#configuration-constants)
- [Common Patterns](#common-patterns)
- [Important Constraints](#important-constraints)
- [Environment Variables](#environment-variables)
- [Dependency Management](#dependency-management)

## Development Commands

### Initial Setup
```bash
npm run setup                  # Install Node.js + Python dependencies (recommended)
# OR manually:
npm install                    # Install Node.js dependencies
uv venv && uv sync            # Create venv and install Python dependencies
cp .env.example .env           # Create .env and add GOOGLE_API_KEY
```

### Running the Application
```bash
npm run dev                    # Development mode (tsx with hot reload)
npm run build                  # Build TypeScript and copy Python backend to dist/
npm start                      # Run built application
```

### Python Dependency Management
```bash
uv add package-name            # Add a new Python package
uv remove package-name         # Remove a Python package
uv sync --upgrade              # Update all Python packages
npm run setup:python           # Recreate venv and reinstall packages
npm run clean:python           # Delete .venv/ directory
```

### Debugging
```bash
# Reset vector database and cache
npm run clean                  # or: rm -rf .local-notebook/

# Test Python backend directly - type JSON manually
.venv/bin/python3 src/backend/engine.py
# Example input: {"query": "test", "files": ["README.md"]}
# Press Ctrl+D to send EOF

# Debug IPC issues - add logging in PythonBridge.ts:
# this.process.stdout?.on('data', (data: Buffer) => {
#   console.error('Raw stdout:', data.toString());
# });

# Note: LanceDB warnings during index initialization are suppressed by temporarily
# redirecting stderr in engine.py to avoid confusing users with benign messages
```

## Architecture Overview

### Two-Process Communication Model

The application runs as two separate processes that communicate via JSON over stdin/stdout:

**Node.js Frontend Process (TypeScript/Ink)**
- Renders interactive CLI using Ink (React for terminals)
- Manages user input and file selection UI
- Spawns and manages Python subprocess lifecycle
- Handles streaming response display

**Python Backend Process (LlamaIndex/Gemini)**
- Runs as a child process spawned by Node.js
- Reads JSON commands from stdin: `{"query": "...", "files": [...]}`
- Writes JSON responses to stdout: `{"token": "..."}, {"done": true}`
- Manages vector database and file indexing

### Critical Communication Protocol

**PythonBridge.ts** manages the subprocess:
- Spawns `python3 src/backend/engine.py` with piped stdio
- Buffers partial stdout lines and parses complete JSON objects
- Registers cleanup handlers (exit, SIGINT, SIGTERM) to prevent orphaned processes
- **Important**: Must use `process.exit()` after cleanup to avoid zombie processes

**JSON Message Types** (backend → frontend):
- `{"token": "text"}` - Streaming response token
- `{"done": true}` - Response complete
- `{"status": "message"}` - Indexing progress (logged to console.error, not shown to user)
- `{"error": "message"}` - Error occurred
- `{"warning": "message"}` - Non-fatal issue

**Error Handling**:
- Python stderr is captured and converted to `{"error": "..."}` format by PythonBridge
- Frontend displays errors to user via `setError()` state
- Backend errors are sent as JSON to stdout: `print(json.dumps({"error": "..."}), flush=True)`

### Smart Caching System

**cache_manager.py** implements SHA-256-based change detection:
- Stores file hashes in `.local-notebook/cache/file_hashes.json`
- Only re-indexes files when content changes
- Uses absolute paths as cache keys for consistency
- Prevents redundant API calls and improves performance

**Key behavior**: Files are indexed lazily. When a user queries with files, the backend:
1. Computes SHA-256 hash of each file
2. Compares with cached hash
3. Only calls LlamaIndex indexing for changed/new files
4. Updates cache after successful indexing

### Vector Database (LanceDB)

- Stored in `.local-notebook/index/` directory
- Table name: `"documents"` (explicitly set to avoid conflicts)
- Initialized with `LanceDBVectorStore(uri=path, table_name="documents")`
- Persists across sessions
- Uses Gemini `models/embedding-001` model for vectors

**Initialization behavior**:
- First attempts to load existing index from LanceDB table
- If table doesn't exist (fresh install), creates new empty index
- **LanceDB Warning**: On first run, LanceDB may write "Table documents doesn't exist yet" to stderr - this is benign and suppressed during initialization by temporarily redirecting stderr
- No data loss on restart - index persists in `.local-notebook/index/`
- Delete `.local-notebook/` to reset and start fresh

### React State Management in CLI

**Critical pattern in index.ts**: The useEffect hook must use functional state updates to avoid stale closures:

```typescript
// ✅ Correct - functional updates
setCurrentResponse(prev => prev + data.token);

// ❌ Wrong - creates stale closure on every response change
setCurrentResponse(currentResponse + data.token);
```

Dependencies array should only include `[bridge]`, NOT `[bridge, currentResponse]` to prevent memory leaks from accumulated event listeners.

## File Organization Patterns

### Frontend (src/frontend/)
- **index.ts**: App entry point, manages PythonBridge lifecycle and React state
- **PythonBridge.ts**: Subprocess management and JSON IPC
- **types.ts**: Shared TypeScript interfaces
- **utils.ts**: File system utilities (excluded directories/extensions)
- **components/ChatUI.tsx**: Main UI, handles @ mentions and input
- **components/FileSelector.tsx**: Interactive file picker with arrow keys

### Backend (src/backend/)
- **engine.py**: RAG pipeline entry point, reads stdin in loop
- **cache_manager.py**: File hashing and change detection

### Build Output
The build process (`npm run build`) does two things:
1. Compiles TypeScript to `dist/frontend/`
2. Copies `src/backend/` to `dist/backend/` (required for production)

Python scripts are discovered relative to `__dirname` in PythonBridge.

## Configuration Constants

### LlamaIndex Settings (engine.py)
```python
Settings.llm = GoogleGenAI(model="models/gemini-1.5-flash")
Settings.embed_model = GoogleGenAIEmbedding(model_name="models/embedding-001")
Settings.node_parser = SentenceSplitter(chunk_size=512, chunk_overlap=50)
```

### Excluded Paths (utils.ts)
Directories: `node_modules`, `.git`, `.local-notebook`, `dist`, `build`, `__pycache__`, `.venv`, `.idea`, `.vscode`

Extensions: `.pyc`, `.pyo`, `.exe`, `.dll`, `.so`, `.dylib`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.ico`, `.svg`

## Common Patterns

### Quick Reference for Common Tasks
- **Change the AI model**: See [LlamaIndex Settings](#llamaindex-settings-enginepy)
- **Add new message type**: See [Adding a New JSON Message Type](#adding-a-new-json-message-type)
- **Debug communication issues**: See [Debugging](#debugging)
- **Modify file exclusions**: Edit `EXCLUDED_DIRS` or `EXCLUDED_EXTENSIONS` in `src/frontend/utils.ts`
- **Change chunking strategy**: Modify `SentenceSplitter` parameters in `engine.py`

### Adding a New JSON Message Type
1. Add interface to `types.ts`: `BackendResponse`
2. Handle in Python by printing: `print(json.dumps({"new_type": "value"}), flush=True)`
3. Handle in frontend: Add `else if (data.new_type)` in `index.ts` bridge handler
4. **Always flush stdout** in Python for immediate delivery

### Modifying the RAG Pipeline
- LlamaIndex configuration is in `RAGEngine.__init__()` (engine.py)
- Change chunking: Modify `SentenceSplitter` parameters
- Change model: Update `Gemini(model="...")` and `GeminiEmbedding(model_name="...")`
- LanceDB table name is hardcoded as `"documents"` - changing it creates a new index

### Adding UI Components
- Follow Ink patterns: Use `<Box>` for layout, `<Text>` for content
- Handle input with `useInput` hook from Ink
- Keep components pure - state management in parent (index.ts)

## Important Constraints

1. **Python must print valid JSON only to stdout** - Logging should use stderr or be disabled
2. **Always use `flush=True`** when printing JSON in Python for immediate IPC
3. **PythonBridge cleanup handlers are critical** - Without them, Python processes become orphaned
4. **Cache invalidation is automatic** - Deleting `.local-notebook/` resets everything
5. **File paths must be absolute in cache** - Relative paths cause cache misses
6. **LanceDB requires explicit table names** - Without it, table conflicts occur
7. **Use uv for Python dependencies** - Don't use pip/conda, always use `uv add/remove/sync`
8. **Virtual environment is required** - PythonBridge looks for `.venv/` first, then falls back to system Python

## Environment Variables

- `GOOGLE_API_KEY`: Required, read by Python backend via `python-dotenv`
- Stored in `.env` (gitignored)
- Missing key causes backend to exit with JSON error message

## Dependency Management

### Python (uv)
- Uses **uv** for fast, reliable Python dependency management
- Dependencies defined in `pyproject.toml` (not requirements.txt)
- Virtual environment created in `.venv/` directory
- `uv.lock` file ensures reproducible builds (committed to git)
- PythonBridge automatically detects and uses `.venv/bin/python3` if available
- Falls back to system `python3` if no venv found

**Adding dependencies:**
```bash
uv add package-name           # Add to pyproject.toml and install
uv sync                        # Sync installed packages with lock file
```

**Runtime checks**: `check_dependencies()` in engine.py validates imports before starting. Returns clear JSON error if packages missing.

### Node.js (npm)
- Standard npm dependencies managed in `package.json`
- TypeScript compiled with `tsc`
- Uses ES modules (`"type": "module"`)

### Virtual Environment Detection

**PythonBridge.findPythonExecutable()** checks in order:
1. `.venv/bin/python3` (Unix)
2. `.venv/bin/python` (Unix)
3. `.venv/Scripts/python.exe` (Windows)
4. Falls back to `python3` (Unix) or `python` (Windows)
