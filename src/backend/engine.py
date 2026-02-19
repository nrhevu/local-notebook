"""RAG engine for indexing and querying local files using LlamaIndex + Gemini + LanceDB."""

import json
import os
import sys
from pathlib import Path
from typing import List, Optional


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
        Settings.llm = GoogleGenAI(model="gemini-2.0-flash-exp", api_key=self.api_key)
        Settings.embed_model = GoogleGenAIEmbedding(
            model_name="models/text-embedding-004", api_key=self.api_key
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
        try:
            vector_store = LanceDBVectorStore(
                uri=self.vector_store_path, table_name="documents"
            )
            storage_context = StorageContext.from_defaults(vector_store=vector_store)

            # Try to load existing index, create new one if it doesn't exist
            try:
                self.index = VectorStoreIndex.from_vector_store(
                    vector_store=vector_store, storage_context=storage_context
                )
            except Exception:
                # Create new empty index if table doesn't exist
                self.index = VectorStoreIndex(nodes=[], storage_context=storage_context)
        except Exception as e:
            print(
                json.dumps({"error": f"Failed to initialize index: {str(e)}"}),
                flush=True,
            )
            raise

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
                    print(
                        json.dumps(
                            {"warning": f"Failed to read {file_path}: {str(e)}"}
                        ),
                        flush=True,
                    )

            if not documents:
                print(json.dumps({"status": "No documents to index"}), flush=True)
                return

            # Update index with new documents
            if self.index:
                for doc in documents:
                    self.index.insert(doc)

                # Update cache
                self.cache_manager.update_files(changed_files)

                print(
                    json.dumps(
                        {"status": f"Successfully indexed {len(documents)} document(s)"}
                    ),
                    flush=True,
                )

        except Exception as e:
            print(json.dumps({"error": f"Indexing failed: {str(e)}"}), flush=True)
            raise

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
            print(json.dumps({"error": f"Query failed: {str(e)}"}), flush=True)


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
                print(json.dumps({"error": str(e)}), flush=True)

    except Exception as e:
        print(
            json.dumps({"error": f"Engine initialization failed: {str(e)}"}), flush=True
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
