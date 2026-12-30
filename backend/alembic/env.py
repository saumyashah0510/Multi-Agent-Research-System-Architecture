"""Alembic migration environment for Scholaris (Neon PostgreSQL + pgvector)."""

import os
import sys
from logging.config import fileConfig
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from alembic import context
from sqlalchemy import engine_from_config, pool

# Ensure `backend/` is importable so `app.*` resolves regardless of CWD
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.models  # noqa: E402, F401 - register all ORM models on Base.metadata
from app.core.config import settings  # noqa: E402
from app.db.base import Base  # noqa: E402

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def get_sync_database_url() -> str:
    """Normalize DATABASE_URL into a psycopg3 SQLAlchemy URL for Alembic migrations."""
    raw_url = os.getenv("DATABASE_URL") or settings.DATABASE_URL
    if not raw_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Configure your Neon PostgreSQL URL in the root .env file."
        )

    if raw_url.startswith("postgresql+asyncpg://"):
        url = raw_url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
    elif raw_url.startswith("postgresql://"):
        url = raw_url.replace("postgresql://", "postgresql+psycopg://", 1)
    elif raw_url.startswith("postgres://"):
        url = raw_url.replace("postgres://", "postgresql+psycopg://", 1)
    else:
        url = raw_url

    parts = urlsplit(url)
    query = []
    for key, value in parse_qsl(parts.query, keep_blank_values=True):
        # Map asyncpg's ?ssl=require back to libpq/psycopg's ?sslmode=require
        query.append(("sslmode" if key == "ssl" else key, value))
    return urlunsplit(parts._replace(query=urlencode(query)))


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (generates SQL without connecting to DB)."""
    url = get_sync_database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode against PostgreSQL."""
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = get_sync_database_url()

    connectable = engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
