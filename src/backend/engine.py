"""RAG engine for indexing and querying local files using LlamaIndex + Gemini + LanceDB."""

import json
import logging
import os
import sys
import traceback
from pathlib import Path
from typing import List, Optional

# Suppress INFO and WARNING logs from libraries - these go to stderr and confuse the frontend.
# Only show ERROR and above from these chatty libraries.
# Set root logger to ERROR to catch any library that doesn't use named loggers.
logging.basicConfig(level=logging.ERROR)
logging.getLogger("httpx").setLevel(logging.ERROR)
logging.getLogger("httpcore").setLevel(logging.ERROR)
logging.getLogger("llama_index").setLevel(logging.ERROR)
logging.getLogger("llama_index.vector_stores.lancedb").setLevel(logging.ERROR)
logging.getLogger("google.genai").setLevel(logging.ERROR)
logging.getLogger("google.ai").setLevel(logging.ERROR)
logging.getLogger("google_genai").setLevel(logging.ERROR)
logging.getLogger("lancedb").setLevel(logging.ERROR)


def check_dependencies():
    """Check if all required dependencies are installed."""
    missing = []

    try:
        from dotenv import load_dotenv
    except ImportError:
        missing.append("python-dotenv")

    try:
        from llama_index.core import Settings
    except ImportError:
        missing.append("llama-index")

    try:
        from llama_index.embeddings.google_genai import GoogleGenAIEmbedding
    except ImportError:
        missing.append("llama-index-embeddings-google-genai")

    try:
        from llama_index.llms.google_genai import GoogleGenAI
    except ImportError:
        missing.append("llama-index-llms-google-genai")

    try:
        from llama_index.vector_stores.lancedb import LanceDBVectorStore
    except ImportError:
        missing.append("llama-index-vector-stores-lancedb")

    try:
        import lancedb
    except ImportError:
        missing.append("lancedb")

    if missing:
        error_msg = {
            "error": f"Missing required packages: {', '.join(missing)}. Run: uv sync"
        }
        print(json.dumps(error_msg), flush=True)
        sys.exit(1)


# Check dependencies before importing
check_dependencies()

from dotenv import load_dotenv
from llama_index.core import (
    Settings,
    SimpleDirectoryReader,
    StorageContext,
    VectorStoreIndex,
)
from llama_index.core.node_parser import SentenceSplitter
from llama_index.embeddings.google_genai import GoogleGenAIEmbedding
from llama_index.llms.google_genai import GoogleGenAI
from llama_index.vector_stores.lancedb import LanceDBVectorStore

from cache_manager import CacheManager


def _is_table_not_found_error(error: Exception) -> bool:
    """
    Check if error indicates missing LanceDB table.

    Uses proper exception type checking first, with string matching
    as fallback for library compatibility.

    Args:
        error: The exception to check

    Returns:
        True if error indicates table doesn't exist
    """
    # Try proper exception type check first (LlamaIndex 0.9.0+)
    try:
        from lancedb.common import TableNotFoundError

        if isinstance(error, TableNotFoundError):
            return True
    except (ImportError, AttributeError):
        pass

    # Fallback string matching for older versions or wrapped exceptions
    error_msg = str(error).lower()
    return "doesn't exist" in error_msg or "table not found" in error_msg


def send_error(message: str, exception: Exception, raise_after: bool = True) -> None:
    """Send structured error with traceback to frontend via JSON stdout.

    Args:
        message: Context message to prepend to error
        exception: The caught exception
        raise_after: Whether to re-raise the exception after logging (default: True)
    """
    tb = traceback.format_exc()
    error_detail = {
        "error": f"{message}: {str(exception)}",
        "traceback": tb,
    }
    print(json.dumps(error_detail), flush=True)
    if raise_after:
        raise


class RAGEngine:
    """RAG engine for indexing and querying files."""

    def __init__(self):
        # Load environment variables
        load_dotenv()
        self.api_key = os.getenv("GOOGLE_API_KEY")
        if not self.api_key:
            raise ValueError("GOOGLE_API_KEY not found in environment variables")

        # Initialize cache manager
        self.cache_manager = CacheManager()

        # Configure LlamaIndex settings
        Settings.llm = GoogleGenAI(model="gemini-2.5-flash", api_key=self.api_key)
        Settings.embed_model = GoogleGenAIEmbedding(
            model_name="models/gemini-embedding-001", api_key=self.api_key
        )
        Settings.node_parser = SentenceSplitter(chunk_size=512, chunk_overlap=50)

        # Initialize vector store
        self.vector_store_path = ".local-notebook/index"
        Path(self.vector_store_path).mkdir(parents=True, exist_ok=True)

        # Initialize or load index
        self.index: Optional[VectorStoreIndex] = None
        self._initialize_index()

    def _initialize_index(self):
        """Initialize or load the vector store index."""
        # Temporarily redirect stderr to suppress LanceDB warnings during initialization.
        # LanceDB writes "Table documents doesn't exist yet" on first run - this is expected.
        old_stderr = sys.stderr
        sys.stderr = open(os.devnull, "w")

        try:
            # Create vector store and storage context
            self._vector_store = LanceDBVectorStore(
                uri=self.vector_store_path, table_name="documents"
            )
            self._storage_context = StorageContext.from_defaults(
                vector_store=self._vector_store
            )

            # Try to load existing index
            self.index = VectorStoreIndex.from_vector_store(
                vector_store=self._vector_store,
                storage_context=self._storage_context,
            )
            print(
                json.dumps({"status": "Index initialized"}),
                flush=True,
            )

        except Exception as e:
            # If table doesn't exist, that's expected for first run
            if _is_table_not_found_error(e):
                self.index = None
                print(
                    json.dumps(
                        {
                            "status": "No existing index found. Will create on first indexing."
                        }
                    ),
                    flush=True,
                )
            else:
                # Restore stderr before sending error so it's visible
                sys.stderr.close()
                sys.stderr = old_stderr
                send_error("Failed to initialize vector store", e)
                return  # Don't restore stderr twice

        finally:
            # Always restore stderr (unless already restored in error handler)
            if sys.stderr != old_stderr:
                sys.stderr.close()
                sys.stderr = old_stderr

    def index_files(self, file_paths: List[str]) -> None:
        """Index files that have changed or are new."""
        # Get only changed files
        changed_files = self.cache_manager.get_changed_files(file_paths)

        if not changed_files:
            print(
                json.dumps({"status": "No new or changed files to index"}), flush=True
            )
            return

        print(
            json.dumps(
                {
                    "status": f"Indexing {len(changed_files)} file(s)",
                    "files": changed_files,
                }
            ),
            flush=True,
        )

        try:
            # Load documents
            documents = []
            for file_path in changed_files:
                try:
                    # Read individual file
                    reader = SimpleDirectoryReader(input_files=[file_path])
                    docs = reader.load_data()
                    documents.extend(docs)
                except Exception as e:
                    # Send warning with traceback for debugging, but continue processing other files
                    tb = traceback.format_exc()
                    print(
                        json.dumps(
                            {
                                "warning": f"Failed to read {file_path}: {str(e)}",
                                "traceback": tb,
                            }
                        ),
                        flush=True,
                    )

            if not documents:
                print(json.dumps({"status": "No documents to index"}), flush=True)
                return

            # Update index with new documents
            if not self.index:
                # Create new index with the documents
                self.index = VectorStoreIndex(
                    nodes=[], storage_context=self._storage_context  # Start empty
                )

            # Insert documents - use from_documents for efficiency
            try:
                # If index exists, insert documents individually
                for doc in documents:
                    self.index.insert(doc)
            except Exception as insert_error:
                # If insertion fails due to missing table, create index from documents
                if _is_table_not_found_error(insert_error):
                    print(
                        json.dumps({"status": "Creating index with documents..."}),
                        flush=True,
                    )
                    # Create index from documents (more efficient than empty + insert loop)
                    self.index = VectorStoreIndex.from_documents(
                        documents, storage_context=self._storage_context
                    )
                else:
                    # Real error - propagate it
                    raise

            # Update cache after all documents are successfully inserted
            self.cache_manager.update_files(changed_files)

            print(
                json.dumps(
                    {"status": f"Successfully indexed {len(documents)} document(s)"}
                ),
                flush=True,
            )

        except Exception as e:
            send_error("Indexing failed", e)

    def query(self, query_text: str, stream: bool = True):
        """Query the indexed documents."""
        if not self.index:
            print(json.dumps({"error": "Index not initialized"}), flush=True)
            return

        try:
            # Create chat engine
            chat_engine = self.index.as_chat_engine(chat_mode="context", verbose=False)

            if stream:
                # Stream response
                response = chat_engine.stream_chat(query_text)
                for token in response.response_gen:
                    print(json.dumps({"token": token}), flush=True)
                print(json.dumps({"done": True}), flush=True)
            else:
                # Non-streaming response
                response = chat_engine.chat(query_text)
                print(json.dumps({"response": str(response)}), flush=True)

        except Exception as e:
            send_error("Query failed", e, raise_after=False)


def main():
    """Main entry point for the backend engine."""
    try:
        engine = RAGEngine()

        # Read input from stdin
        for line in sys.stdin:
            try:
                data = json.loads(line.strip())
                query = data.get("query", "")
                files = data.get("files", [])

                # Index files if provided
                if files:
                    engine.index_files(files)

                # Query if provided
                if query:
                    engine.query(query, stream=True)

            except json.JSONDecodeError:
                print(json.dumps({"error": "Invalid JSON input"}), flush=True)
            except Exception as e:
                send_error("Request processing failed", e, raise_after=False)

    except Exception as e:
        send_error("Engine initialization failed", e, raise_after=False)
        sys.exit(1)


if __name__ == "__main__":
    main()
