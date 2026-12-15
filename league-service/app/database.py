from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import uuid

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.engine.url import make_url
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import get_settings

Base = declarative_base()

_SAFE_DB_NAME_RE = re.compile(r"^[A-Za-z0-9_]+$")


def create_league_engine(database_url: str | None = None) -> Engine:
    url = database_url or get_settings().database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    eng = create_engine(
        url,
        pool_pre_ping=True,
        connect_args=connect_args,
    )
    if url.startswith("sqlite"):
        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return eng


engine = create_league_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

_read_url = get_settings().database_read_url
read_engine = engine if _read_url == get_settings().database_url else create_league_engine(_read_url)
ReadSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=read_engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_read_db():
    """Read-only SQLAlchemy session routed to the PostgreSQL read replica."""
    db = ReadSessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_postgres_database_exists(database_url: str) -> None:
    """Create the target PostgreSQL database if missing (non-destructive)."""
    parsed = make_url(database_url)
    if not parsed.drivername.startswith("postgresql") or not parsed.database:
        return
    target_db = parsed.database
    if not _SAFE_DB_NAME_RE.fullmatch(target_db):
        raise ValueError(f"Unsafe database name: {target_db}")

    admin_url = parsed.set(database="postgres")
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT", pool_pre_ping=True)
    try:
        with admin_engine.connect() as conn:
            exists = conn.execute(
                text("SELECT 1 FROM pg_database WHERE datname = :db_name"),
                {"db_name": target_db},
            ).scalar()
            if not exists:
                conn.execute(text(f'CREATE DATABASE "{target_db}"'))
    finally:
        admin_engine.dispose()


def ensure_active_season(session_factory=SessionLocal) -> None:
    """Seed one initial 3-month active season if none currently exists."""
    from app.models.league import LeagueSeason

    now = datetime.now(timezone.utc)
    with session_factory() as db:
        seasons = db.query(LeagueSeason).all()
        for season in seasons:
            starts = season.starts_on if season.starts_on.tzinfo else season.starts_on.replace(tzinfo=timezone.utc)
            ends = season.ends_on if season.ends_on.tzinfo else season.ends_on.replace(tzinfo=timezone.utc)
            if starts <= now <= ends:
                return
        db.add(
            LeagueSeason(
                id=uuid.uuid4(),
                starts_on=now,
                ends_on=now + timedelta(days=90),
                credits_per_user=1000,
            )
        )
        db.commit()


def bootstrap_database(database_url: str | None = None) -> None:
    """Ensure DB exists, apply Alembic head migrations, and ensure an active season."""
    settings = get_settings()
    url = database_url or settings.database_url
    ensure_postgres_database_exists(url)

    service_root = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(service_root / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(service_root / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(alembic_cfg, "head")

    created_local_engine = url != settings.database_url
    target_engine = create_league_engine(url) if created_local_engine else engine
    try:
        target_session = (
            sessionmaker(autocommit=False, autoflush=False, bind=target_engine)
            if created_local_engine
            else SessionLocal
        )
        ensure_active_season(target_session)
    finally:
        if created_local_engine:
            target_engine.dispose()
