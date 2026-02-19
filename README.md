# LocalNotebook CLI

A terminal application to chat with local files using Google Gemini and RAG (Retrieval Augmented Generation).

## Features

- **Interactive CLI Chat Interface**: Built with Ink (React for CLI)
- **File Mention System**: Use `@` to select and include files in your queries
- **Smart Caching**: Only re-indexes files that have changed (SHA-256 hash tracking)
- **Streaming Responses**: Real-time response streaming from Gemini 2.0 Flash Experimental
- **Vector Search**: Powered by LlamaIndex and LanceDB
- **Persistent Index**: Stores embeddings in `.local-notebook/` for fast queries

## Architecture

```
┌─────────────────┐         JSON via stdin/stdout         ┌──────────────────┐
│   Node.js CLI   │ ◄──────────────────────────────────►  │  Python Backend  │
│  (TypeScript)   │                                       │   (LlamaIndex)   │
│                 │                                       │                  │
│  • Ink UI       │                                       │  • Gemini 1.5    │
│  • @ mentions   │                                       │  • LanceDB       │
│  • Streaming    │                                       │  • File hashing  │
└─────────────────┘                                       └──────────────────┘
```

## Installation

### Prerequisites

- Node.js 18+ and npm
- Python 3.9+
- [uv](https://docs.astral.sh/uv/) - Fast Python package manager
- Google AI API Key ([Get one here](https://makersuite.google.com/app/apikey))

Install uv if you haven't already:
```bash
# macOS/Linux
curl -LsSf https://astral.sh/uv/install.sh | sh

# Windows
powershell -c "irm https://astral.sh/uv/install.ps1 | iex"
```

### Setup

**Quick setup (recommended):**
```bash
npm run setup
cp .env.example .env
# Edit .env and add your GOOGLE_API_KEY
```

**Manual setup:**

1. **Install Node.js dependencies:**
   ```bash
   npm install
   ```

2. **Create Python virtual environment and install dependencies:**
   ```bash
   uv venv           # Create .venv virtual environment
   uv sync           # Install dependencies from pyproject.toml
   ```

3. **Create `.env` file:**
   ```bash
   cp .env.example .env
   ```

   Edit `.env` and add your Google API key:
   ```
   GOOGLE_API_KEY=your_actual_api_key_here
   ```

4. **Build the TypeScript code:**
   ```bash
   npm run build
   ```

## Usage

### Start the application:

```bash
npm run dev
```

Or after building:

```bash
npm start
```

### How to use:

1. **Type a message** to ask questions about your files
2. **Press `@`** to open the file selector
   - Use arrow keys to navigate
   - Press Enter to select a file
   - Press Esc to cancel
3. **Press Enter** to send your query
4. **Press Ctrl+C** to exit

### Example workflow:

```
You: @
[File selector appears]
Select: src/backend/engine.py

You: Explain how the caching system works in this file
Assistant: [Streams response based on the content of engine.py]
```

## Project Structure

```
.
├── .local-notebook/           # Hidden folder (gitignored)
│   ├── cache/
│   │   └── file_hashes.json  # SHA-256 hashes for change detection
│   └── index/                 # LanceDB vector store
│
├── src/
│   ├── frontend/              # Node.js + TypeScript + Ink
│   │   ├── components/
│   │   │   ├── ChatUI.tsx    # Main chat interface
│   │   │   └── FileSelector.tsx  # File picker for @ mentions
│   │   ├── PythonBridge.ts   # Subprocess communication
│   │   ├── utils.ts           # File system utilities
│   │   ├── types.ts           # TypeScript types
│   │   └── index.ts           # Entry point
│   │
│   └── backend/               # Python + LlamaIndex
│       ├── engine.py          # Main RAG engine
│       └── cache_manager.py   # File hash management
│
├── .env                       # API keys (create from .env.example)
├── .env.example              # Template
├── .python-version           # Python version specification
├── package.json              # Node.js dependencies
├── pyproject.toml            # Python dependencies (managed by uv)
├── uv.lock                   # Locked Python dependency versions
└── tsconfig.json             # TypeScript config
```

## How It Works

### Backend (Python)

1. **Cache Manager** (`cache_manager.py`):
   - Computes SHA-256 hashes of files
   - Stores hashes in `.local-notebook/cache/file_hashes.json`
   - Detects which files have changed since last indexing

2. **RAG Engine** (`engine.py`):
   - Receives JSON input: `{"query": "...", "files": ["..."]}`
   - Checks cache and only re-indexes changed files
   - Uses LlamaIndex to:
     - Parse documents with `SimpleDirectoryReader`
     - Chunk with `SentenceSplitter` (512 tokens, 50 overlap)
     - Embed with Gemini `text-embedding-004`
     - Store in LanceDB vector database
   - Queries using Gemini 2.0 Flash Experimental
   - Streams response tokens as JSON: `{"token": "..."}`

### Frontend (Node.js)

1. **PythonBridge** (`PythonBridge.ts`):
   - Spawns Python subprocess
   - Sends JSON payloads via stdin
   - Receives streaming JSON responses via stdout

2. **ChatUI** (`ChatUI.tsx`):
   - Displays chat history
   - Handles user input
   - Triggers file selector on `@`
   - Shows streaming responses in real-time

3. **FileSelector** (`FileSelector.tsx`):
   - Scans current directory (excluding node_modules, .git, etc.)
   - Provides interactive file picker
   - Returns selected file path

## Configuration

### Excluded Directories

The file selector automatically excludes:
- `node_modules`, `.git`, `.local-notebook`
- `dist`, `build`, `__pycache__`
- `.venv`, `venv`, `.idea`, `.vscode`

### Excluded File Types

Binary and image files are excluded:
- `.pyc`, `.pyo`, `.exe`, `.dll`, `.so`
- `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`

Modify these in `src/frontend/utils.ts` if needed.

## Troubleshooting

### "GOOGLE_API_KEY not found"
Create a `.env` file with your API key:
```bash
echo "GOOGLE_API_KEY=your_key_here" > .env
```

### "Python process exited with code 1"
Check that the virtual environment exists and dependencies are installed:
```bash
uv venv && uv sync
```

Or use the npm script:
```bash
npm run setup:python
```

### "Module not found" errors
Rebuild the TypeScript code:
```bash
npm run build
```

### LanceDB errors
Delete the index and cache to start fresh:
```bash
rm -rf .local-notebook/
```

## Development

### Run in development mode with hot reload:
```bash
npm run dev
```

### Build for production:
```bash
npm run build
npm start
```

### Clean build artifacts:
```bash
npm run clean        # Remove dist/ and .local-notebook/
npm run clean:python # Remove .venv/ virtual environment
```

### Manage Python dependencies:
```bash
# Add a new package
uv add package-name

# Remove a package
uv remove package-name

# Update all packages
uv sync --upgrade
```

## Technology Stack

- **Frontend**: Node.js, TypeScript, Ink, ink-text-input, ink-select-input
- **Backend**: Python, LlamaIndex, Google Gemini 2.0 Flash Experimental, LanceDB
- **Embeddings**: Gemini text-embedding-004
- **Storage**: LanceDB (vector database), JSON (cache)

## License

MIT

## Contributing

Contributions welcome! Please feel free to submit a Pull Request.
