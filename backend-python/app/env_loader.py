"""Shared environment loader that preserves innermost .env overrides while still reading repo-root .env."""

from pathlib import Path
from dotenv import load_dotenv


def load_project_env(anchor_file: str | None = None) -> None:
    """Walk upward from anchor_file loading each .env found without overwriting closer keys."""
    start = Path(anchor_file).resolve() if anchor_file else Path(__file__).resolve()
    for parent in [start] + list(start.parents):
        env_path = parent / ".env"
        if env_path.is_file():
            load_dotenv(dotenv_path=env_path, override=False)
