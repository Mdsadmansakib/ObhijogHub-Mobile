from functools import lru_cache
from pathlib import Path

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    # Blank means the Docker database from docker-compose.yml. Any PostgreSQL URL works here.
    database_url: str = ""
    postgres_password: str = "change-me-local-only"
    identity_key_base64: str = ""
    evidence_key_base64: str = ""
    phone_hmac_key_base64: str = ""
    dev_otp_enabled: bool = False
    # How long a sign-in lasts. Staff see other people's cases, so theirs ends after a working day.
    citizen_session_days: int = 30
    staff_session_hours: int = 12
    frontend_origin: str = "http://localhost:8081"
    frontend_origins: str = ""
    police_pilot_enabled: bool = False
    evidence_storage_dir: str = "storage/evidence"
    identity_document_storage_dir: str = "storage/identity-documents"
    # Database storage is the safe portable default for read-only/serverless filesystems.
    # Local development explicitly opts into file mode through .env.example.
    identity_document_storage_mode: str = "database"
    tesseract_cmd: str = ""
    # The requirements report asks for reporting without an account and without a National ID.
    # Both checks the web API enforces are kept as switches, off by default here.
    require_citizen_login: bool = False
    require_identity_verification: bool = False
    reports_per_device_per_day: int = 5
    # Minutes between automatic escalation and retention sweeps; 0 turns the background task off.
    automation_interval_minutes: int = 5
    # Header in which a trusted proxy gives the visitor's own address, for example
    # CF-Connecting-IP behind Cloudflare. Blank anywhere else: a visitor could then invent it.
    client_ip_header: str = ""
    ml_service_url: str = ""
    ml_internal_token: str = ""
    # The requirements report says no National ID is ever collected; the web project allows it for
    # signed-in people. Off follows the report.
    national_id_enabled: bool = False
    # RFC 3161 timestamp authority, for example http://timestamp.digicert.com. Only a hash is sent.
    timestamp_url: str = ""
    # ClamAV daemon. Required for uploads outside development.
    clamav_host: str = ""
    clamav_port: int = 3310
    # Any SMS gateway with an HTTP API. {phone} and {text} in the body are filled in.
    sms_url: str = ""
    sms_body: str = ""
    sms_headers: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    # Optional "Connect your Page" module: a reviewed Meta app and this API's public https address.
    facebook_app_id: str = ""
    facebook_app_secret: str = ""
    public_api_url: str = ""
    facebook_graph_version: str = "v25.0"
    exposure_key_base64: str = ""
    exposure_hmac_key_base64: str = ""
    xon_base_url: str = "https://api.xposedornot.com"
    xon_email_check_enabled: bool = True
    xon_email_check_details: bool = True
    xon_email_daily_limit: int = 80
    xon_email_hourly_limit: int = 20
    xon_email_per_second_limit: int = 1
    xon_domain_monitoring_enabled: bool = False
    xon_continuous_monitoring_enabled: bool = False
    xon_domain_api_key: str = ""
    xon_platform_api_key: str = ""
    # Optional help chatbot. Providers are tried in this order; one without a key is skipped.
    # With no key at all the assistant gives written answers only.
    chat_providers: str = "groq,gemini"
    chat_groq_api_key: str = ""
    chat_groq_model: str = ""
    chat_gemini_api_key: str = ""
    chat_gemini_model: str = ""
    chat_per_minute_limit: int = 20
    chat_daily_limit: int = 500
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env", extra="ignore"
    )

    @model_validator(mode="after")
    def use_docker_database(self) -> "Settings":
        if not self.database_url:
            self.database_url = (
                f"postgresql+psycopg://obhijoghub_mobile:{self.postgres_password}"
                "@localhost:5433/obhijoghub_mobile"
            )
        return self

    @field_validator("database_url", mode="before")
    @classmethod
    def use_psycopg3_driver(cls, value: str) -> str:
        """Normalize provider URLs for the installed Psycopg 3 SQLAlchemy driver."""
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+psycopg://", 1)
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        return value

    def allowed_frontend_origins(self) -> list[str]:
        """Return a deduplicated exact-origin allowlist; wildcards are never accepted."""
        values = [self.frontend_origin, *self.frontend_origins.split(",")]
        return list(dict.fromkeys(value.strip().rstrip("/") for value in values if value.strip()))


@lru_cache
def settings() -> Settings:
    return Settings()
