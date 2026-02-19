"""Cache manager for tracking file changes using SHA-256 hashes."""
import hashlib
import json
import os
from pathlib import Path
from typing import Dict, List, Set


class CacheManager:
    """Manages file hashes to detect changes and optimize indexing."""

    def __init__(self, cache_dir: str = ".local-notebook/cache"):
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.cache_file = self.cache_dir / "file_hashes.json"
        self.cache: Dict[str, str] = self._load_cache()

    def _load_cache(self) -> Dict[str, str]:
        """Load existing cache from disk."""
        if self.cache_file.exists():
            try:
                with open(self.cache_file, 'r') as f:
                    return json.load(f)
            except (json.JSONDecodeError, IOError):
                return {}
        return {}

    def _save_cache(self) -> None:
        """Save cache to disk."""
        with open(self.cache_file, 'w') as f:
            json.dump(self.cache, f, indent=2)

    def compute_file_hash(self, file_path: str) -> str:
        """Compute SHA-256 hash of a file."""
        sha256_hash = hashlib.sha256()
        try:
            with open(file_path, "rb") as f:
                # Read file in chunks to handle large files
                for byte_block in iter(lambda: f.read(4096), b""):
                    sha256_hash.update(byte_block)
            return sha256_hash.hexdigest()
        except IOError as e:
            print(f"Error reading file {file_path}: {e}")
            return ""

    def has_file_changed(self, file_path: str) -> bool:
        """Check if a file has changed since last indexing."""
        current_hash = self.compute_file_hash(file_path)
        if not current_hash:
            return False

        # Get absolute path for consistent cache keys
        abs_path = str(Path(file_path).resolve())
        cached_hash = self.cache.get(abs_path)

        # File is new or changed
        return cached_hash != current_hash

    def update_file_hash(self, file_path: str) -> None:
        """Update the hash for a file in the cache."""
        current_hash = self.compute_file_hash(file_path)
        if current_hash:
            abs_path = str(Path(file_path).resolve())
            self.cache[abs_path] = current_hash
            self._save_cache()

    def get_changed_files(self, file_paths: List[str]) -> List[str]:
        """Get list of files that have changed or are new."""
        changed_files = []
        for file_path in file_paths:
            if os.path.exists(file_path) and self.has_file_changed(file_path):
                changed_files.append(file_path)
        return changed_files

    def update_files(self, file_paths: List[str]) -> None:
        """Update hashes for multiple files."""
        for file_path in file_paths:
            if os.path.exists(file_path):
                self.update_file_hash(file_path)
