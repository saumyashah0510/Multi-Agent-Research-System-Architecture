"""Core application configuration and environment variable loading.

Assignee Task (Issue #1):
- Configure BaseSettings loading project attributes and DATABASE_URL from .env file.
"""

import json
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Locate root directory .env file (4 levels up from backend/app/core/config.py)
ROOT_DIR = Path(__file__).resolve().parent.parent.parent.parent
ENV_FILE = ROOT_DIR / ".env"

# Load environment variables from root .env file
load_dotenv(dotenv_path=ENV_FILE)

_PLACEHOLDER_JWT_SECRETS = frozenset(
    {
        "",
        "<generated_secret_string>",
        "changeme",
        "your-jwt-secret",
        "secret",
    }
)


def _get_or_persist_jwt_secret() -> str:
    """Retrieve JWT secret from environment or persist a generated secret for local dev."""
    env_secret = os.getenv("JWT_SECRET_KEY")
    if env_secret and env_secret.strip() and env_secret.strip() not in _PLACEHOLDER_JWT_SECRETS:
        return env_secret.strip()

    # Persist generated secret so multi-worker dev processes share the same key
    key_file = ROOT_DIR / ".jwt.key"
    try:
        if key_file.exists():
            stored = key_file.read_text(encoding="utf-8").strip()
            if stored and len(stored) >= 32:
                return stored
        new_key = secrets.token_urlsafe(32)
        key_file.write_text(new_key, encoding="utf-8")
        return new_key
    except Exception:
        # Fallback if filesystem is read-only
        return secrets.token_urlsafe(32)


def _parse_cors_origins(raw: str) -> list[str]:
    """Parse comma-separated or JSON-array CORS origins into normalized origin URLs."""
    text = (raw or "").strip()
    if not text:
        return []
    if text.startswith("["):
        parsed = json.loads(text)
        if not isinstance(parsed, list):
            raise ValueError("CORS_ORIGINS JSON value must be a list of origin strings.")
        items = [str(item).strip().rstrip("/") for item in parsed]
    else:
        items = [item.strip().rstrip("/") for item in text.split(",")]
    return [item for item in items if item]


class Settings(BaseSettings):
    """Application settings and environment variables."""

    PROJECT_NAME: str = "Multi-Agent Academic Research Assistant"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    CORS_ORIGINS: str = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
    )
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "postgresql://postgres:postgres@localhost:5432/multi_agent_db",
    )
    REDIS_URL: str = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
    GEMINI_FALLBACK_MODELS: str = os.getenv("GEMINI_FALLBACK_MODELS", "gemini-2.5-flash")

    # LangSmith Observability & Tracing
    LANGCHAIN_TRACING_V2: str = os.getenv("LANGCHAIN_TRACING_V2", "false")
    LANGCHAIN_API_KEY: str = os.getenv("LANGCHAIN_API_KEY", "")
    LANGCHAIN_PROJECT: str = os.getenv("LANGCHAIN_PROJECT", "multi-agent-literature-review")
    LANGCHAIN_ENDPOINT: str = os.getenv("LANGCHAIN_ENDPOINT", "https://api.smith.langchain.com")

    # Optional S3-Compatible PDF Storage (AWS S3 or Neon Object Storage)
    AWS_ACCESS_KEY_ID: str = os.getenv("AWS_ACCESS_KEY_ID", "")
    AWS_SECRET_ACCESS_KEY: str = os.getenv("AWS_SECRET_ACCESS_KEY", "")
    AWS_SESSION_TOKEN: str = os.getenv("AWS_SESSION_TOKEN", "")
    AWS_ENDPOINT_URL_S3: str = os.getenv("AWS_ENDPOINT_URL_S3", "")
    AWS_REGION: str = os.getenv("AWS_REGION", "ap-south-1")
    AWS_S3_BUCKET: str = os.getenv("AWS_S3_BUCKET", "")

    # Hugging Face Hub (Authenticated weights download & high rate limits)
    HF_TOKEN: str = os.getenv("HF_TOKEN", "")

    # Groq Cloud Fallback LLM
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b")
    GROQ_FALLBACK_MODELS: str = os.getenv(
        "GROQ_FALLBACK_MODELS",
        "openai/gpt-oss-120b,openai/gpt-oss-20b",
    )

    # JWT Authentication Settings
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

    @model_validator(mode="after")
    def _validate_security_settings(self) -> "Settings":
        """Enforce explicit JWT secret and CORS origins in production."""
        origins = _parse_cors_origins(self.CORS_ORIGINS)
        if "*" in origins:
            raise ValueError(
                "CORS_ORIGINS cannot contain wildcard '*' when allow_credentials=True; "
                "specify explicit origins."
            )
        if self.is_production and not origins:
            raise ValueError(
                "CORS_ORIGINS must specify at least one explicit origin in production."
            )

        secret = (self.JWT_SECRET_KEY or "").strip()
        if self.is_production:
            if secret in _PLACEHOLDER_JWT_SECRETS or len(secret) < 32:
                raise ValueError(
                    "JWT_SECRET_KEY must be explicitly set to a strong secret "
                    "(at least 32 characters) in production."
                )
            self.JWT_SECRET_KEY = secret
        elif secret in _PLACEHOLDER_JWT_SECRETS:
            self.JWT_SECRET_KEY = _get_or_persist_jwt_secret()
        else:
            self.JWT_SECRET_KEY = secret
        return self

    @property
    def is_production(self) -> bool:
        """Return True when running in a production environment."""
        return self.ENVIRONMENT.strip().lower() in {"prod", "production"}

    @property
    def cors_origins_list(self) -> list[str]:
        """Return normalized list of explicitly allowed frontend origins."""
        return _parse_cors_origins(self.CORS_ORIGINS)

    @property
    def groq_model_candidates(self) -> list[str]:
        """Return ordered list of Groq models: primary first, followed by fallbacks."""
        primary = self.GROQ_MODEL.strip() if self.GROQ_MODEL else "openai/gpt-oss-120b"
        fallbacks = [
            m.strip()
            for m in self.GROQ_FALLBACK_MODELS.split(",")
            if m.strip() and m.strip() != primary
        ]
        return [primary] + fallbacks

    @property
    def gemini_model_candidates(self) -> list[str]:
        """Return ordered list of Gemini models: primary first, followed by fallbacks."""
        primary = self.GEMINI_MODEL.strip() if self.GEMINI_MODEL else "gemini-3.1-flash-lite"
        fallbacks = [
            m.strip()
            for m in self.GEMINI_FALLBACK_MODELS.split(",")
            if m.strip() and m.strip() != primary
        ]
        return [primary] + fallbacks

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
