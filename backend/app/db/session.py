from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings


def _connect_args(url: str) -> dict:
    # Cloud poolers in transaction mode (Supabase, Neon, PgBouncer) cannot use server-side
    # prepared statements, so psycopg must not create them.
    return {"prepare_threshold": None} if url.startswith("postgresql+psycopg") else {}


engine = create_engine(
    settings().database_url,
    pool_pre_ping=True,
    connect_args=_connect_args(settings().database_url),
)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_db():
    with SessionLocal() as db:
        yield db
