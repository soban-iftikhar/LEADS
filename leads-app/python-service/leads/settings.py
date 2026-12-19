"""Environment settings, validated at first use (SPEC_00 5.2)."""

import base64
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parent.parent


def _b64_bytes(value: str, name: str, min_len: int, exact: bool = False) -> str:
    try:
        raw = base64.b64decode(value, validate=True)
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"{name} must be base64") from e
    if (exact and len(raw) != min_len) or len(raw) < min_len:
        raise ValueError(f"{name} must decode to {'exactly' if exact else 'at least'} {min_len} bytes")
    return value


def _is_local(url: str) -> bool:
    host = urlsplit(url).hostname or ""
    return host in ("localhost", "127.0.0.1") or host.endswith(".localhost")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # .env.local (developer overrides) wins over .env; real environment variables win over both.
        env_file=(SERVICE_DIR / ".env", SERVICE_DIR / ".env.local"), env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = Field(validation_alias=AliasChoices("DATABASE_URL", "POSTGRES_DSN"))
    celery_broker_url: str = "redis://127.0.0.1:6379/0"
    celery_result_backend: str = "redis://127.0.0.1:6379/1"
    celery_timezone: str = "Asia/Karachi"

    # Daily crawl (Asia/Karachi) and its window (SPEC_01 5.1)
    daily_scrape_hour: int = Field(default=2, ge=0, le=23)
    daily_scrape_minute: int = Field(default=0, ge=0, le=59)
    crawl_window_hours: int = Field(default=26, ge=1, le=24 * 14)
    daily_max_pages: int = Field(default=15, ge=1)
    crawl_log_dir: Path = SERVICE_DIR / "logs"

    # How the spiders identify themselves. One fixed identity per deployment;
    # rotating identities from one address looks like evasion and gets blocked.
    scraper_user_agent: str = (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    )
    robotstxt_obey: bool = True

    # Anti-block (leads_scraper.antiblock). Portals return 403 to plain Python TLS
    # fingerprints, so requests go out with a real browser's TLS/HTTP2 fingerprint.
    # Still one fixed identity: the impersonated browser. Empty string disables it.
    scraper_impersonate: str = "chrome"
    # Optional comma-separated proxy URLs (http://user:pass@host:port). Empty = direct.
    # On a block, the next proxy in the pool is used for the retry.
    scraper_proxy_urls: str = ""
    scraper_block_retries: int = Field(default=3, ge=0, le=10)
    scraper_block_backoff_seconds: float = Field(default=20.0, ge=0)

    # Exit tracker (leads.lifecycle): stale active listings re-checked per portal per run.
    exit_check_per_platform: int = Field(default=400, ge=1, le=5000)
    exit_check_hour: int = Field(default=14, ge=0, le=23)
    # Trained model files (leads.ml). Mount a volume here in production.
    ml_model_dir: Path = SERVICE_DIR / "models"

    @property
    def scraper_proxy_pool(self) -> list[str]:
        return [p.strip() for p in self.scraper_proxy_urls.split(",") if p.strip()]

    phone_hash_pepper: str
    phone_enc_key: str
    # Opens the API keys saved in the admin panel (Settings > API keys); the web app's value.
    secrets_enc_key: str | None = None

    olx_access_token: str | None = None
    olx_id_token: str | None = None
    olx_refresh_token: str | None = None
    ilaan_auth_token: str | None = None
    ilaan_csrf_token: str | None = None

    resend_api_key: str | None = None
    email_from: str | None = None
    admin_alert_email: str | None = None

    # Gemini writes outreach messages, reads replies and answers buyers' questions. The model name
    # comes from env, never code (DR-27). No key = messages use the templates as written and every
    # reply waits for a person in the Replies inbox.
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-flash-latest"

    # WhatsApp Cloud API (the same names as the web app). Unset = Cloud API sends are impossible, so
    # messages wait in the admin send queue for a person to send them with a wa.me link.
    whatsapp_token: str | None = None
    whatsapp_phone_number_id: str | None = None
    whatsapp_api_version: str = "v20.0"

    # Buyer site address (NEXT_PUBLIC_BUYER_URL on the web side), for property links in messages.
    buyer_site_url: str | None = Field(default=None, validation_alias=AliasChoices("BUYER_SITE_URL", "NEXT_PUBLIC_BUYER_URL"))
    # Panel address (NEXT_PUBLIC_PANEL_URL on the web side). Set it and a seller who says yes gets our
    # form at once; unset, a person sends it from the Replies inbox or Selection.
    panel_site_url: str | None = Field(default=None, validation_alias=AliasChoices("PANEL_SITE_URL", "NEXT_PUBLIC_PANEL_URL"))
    # Most outreach messages one channel may start a day (SPEC_00 3.6).
    outreach_daily_send_limit: int = Field(default=250, ge=1, le=10_000)

    # Area conversion lives in config, not code (SPEC_01 3.1).
    marla_sqft: float = 225.0
    kanal_marla: float = 20.0

    # Portal sellers' numbers are purged this many days after we last saw their ad.
    phone_purge_days: int = 60

    db_pool_min: int = 1
    db_pool_max: int = 4
    write_batch_size: int = 100

    def link_for_people(self, base: str | None, path: str) -> str | None:
        """A link for a message to a real person, or None when it isn't set or would only open on this
        computer: a worker on a laptop against the live database must never send a localhost address."""
        if not base or (_is_local(base) and not _is_local(self.database_url)):
            return None
        return f"{base.rstrip('/')}{path}"

    @field_validator("phone_hash_pepper")
    @classmethod
    def _pepper(cls, v: str) -> str:
        return _b64_bytes(v, "PHONE_HASH_PEPPER", 32)

    @field_validator("phone_enc_key")
    @classmethod
    def _enc_key(cls, v: str) -> str:
        return _b64_bytes(v, "PHONE_ENC_KEY", 32, exact=True)

    @field_validator("database_url")
    @classmethod
    def _dsn(cls, v: str) -> str:
        # Prisma-style "?schema=public" is not a libpq option.
        return v.split("?schema=")[0]


@lru_cache
def get_settings() -> Settings:
    return Settings()
