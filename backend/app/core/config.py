from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env files."""

    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "SAVERA"
    app_env: str = "development"
    app_debug: bool = True
    enable_demo_profiles: bool = True
    api_v1_prefix: str = "/api/v1"
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:8081",
            "http://127.0.0.1:8081",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
            "http://localhost:19006",
            "http://10.0.2.2:8081",
        ]
    )

    # Security & JWT
    jwt_secret_key: str = "dev-insecure-change-in-production-savera-secret-key-64chars-min"
    data_encryption_key: str = ""
    security_headers_enabled: bool = True
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30
    email_verification_expire_hours: int = 24
    password_reset_expire_minutes: int = 30

    # Database
    database_url: str = "postgresql+asyncpg://savera:savera_dev_password@127.0.0.1:5432/savera"

    # Redis & Rate limiting
    redis_url: str = "redis://127.0.0.1:6379/0"
    rate_limit_enabled: bool = True

    # Storage
    storage_backend: str = "local"
    local_upload_dir: Path = BACKEND_DIR / "uploads"
    max_avatar_upload_bytes: int = 5 * 1024 * 1024
    max_attachment_upload_bytes: int = 25 * 1024 * 1024

    # Email / SMTP
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = "no-reply@savera.app"
    smtp_use_tls: bool = True
    allow_dev_email_log: bool = True

    # Google OAuth
    google_oauth_client_ids: Annotated[list[str], NoDecode] = Field(default_factory=list)

    # WebRTC STUN / TURN
    stun_url: str = "stun:stun.l.google.com:19302"
    turn_url: str = ""
    turn_username: str = ""
    turn_password: str = ""

    # AI Pipeline provider selection (Phase 2 MT + Phase 5 Voice)
    model_cache_dir: Path = BACKEND_DIR / ".model_cache"
    vad_provider: str = "silero"
    stt_provider: str = "faster_whisper"
    stt_model_size: str = "base"
    mt_provider: str = "nllb"
    mt_model_name: str = "facebook/nllb-200-distilled-600M"
    tts_provider: str = "piper"
    ai_device: str = "cpu"

    @field_validator("cors_origins", "google_oauth_client_ids", mode="before")
    @classmethod
    def _parse_csv_or_list(cls, value: object) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in stripped.split(",") if item.strip()]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        return []

    @property
    def sync_database_url(self) -> str:
        """Convert async DB URL to a synchronous driver URL for Alembic migrations."""
        if self.database_url.startswith("postgresql+asyncpg://"):
            return self.database_url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
        if self.database_url.startswith("sqlite+aiosqlite://"):
            return self.database_url.replace("sqlite+aiosqlite://", "sqlite://", 1)
        return self.database_url

    def validate_production_secrets(self) -> None:
        """Fail fast in production if insecure default JWT or encryption keys are configured."""
        if self.app_env != "production":
            return
        if "dev-insecure" in self.jwt_secret_key or len(self.jwt_secret_key) < 32:
            raise RuntimeError("Production JWT_SECRET_KEY must be set to a strong >=32-char secret.")
        if not self.data_encryption_key or len(self.data_encryption_key) < 32:
            raise RuntimeError(
                "Production DATA_ENCRYPTION_KEY must be set to a strong >=32-char secret."
            )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
