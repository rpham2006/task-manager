"""Settings read from environment variables, so nothing private lives in the code."""

import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

# Next to the backend folder, so it does not matter where the server is started.
DEFAULT_DATABASE_URL = f"sqlite:///{Path(__file__).resolve().parent.parent / 'tasks.db'}"


@dataclass(frozen=True)
class Settings:
    database_url: str
    frontend_dir: Path | None = None  # built website to serve; None means API only


def normalize_database_url(url: str) -> str:
    """Hosts hand out `postgres://...`; SQLAlchemy needs the psycopg driver named."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def default_frontend_dir() -> Path | None:
    built = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    return built if built.is_dir() else None


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    env = os.environ if env is None else env
    return Settings(
        database_url=normalize_database_url(env.get("DATABASE_URL", DEFAULT_DATABASE_URL)),
        frontend_dir=Path(env["FRONTEND_DIR"]) if env.get("FRONTEND_DIR") else default_frontend_dir(),
    )
