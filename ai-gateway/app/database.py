import logging
from contextlib import contextmanager
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import DATABASE_URL

logger = logging.getLogger("ai_gateway.database")

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

_DB_AVAILABLE = False


def init_db() -> bool:
    """Create AI Gateway PostgreSQL tables if the database is reachable."""
    global _DB_AVAILABLE
    try:
        from app import models  # noqa: F401
        Base.metadata.create_all(bind=engine)
        _DB_AVAILABLE = True
        logger.info("PostgreSQL tables initialized for ai-gateway.")
        return True
    except Exception as exc:
        _DB_AVAILABLE = False
        logger.warning("PostgreSQL unavailable at startup (%s); running without DB persistence.", exc)
        return False


def is_db_available() -> bool:
    return _DB_AVAILABLE


@contextmanager
def get_db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
