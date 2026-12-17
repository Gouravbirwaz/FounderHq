import os
from app.env_loader import load_project_env

load_project_env(__file__)

# ─── PostgreSQL / SQLAlchemy Setup ───────────────────────────────────────────
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/founderhq")
DATABASE_READ_URL = os.getenv("DATABASE_READ_URL", DATABASE_URL)

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

read_engine = (
    engine
    if DATABASE_READ_URL == DATABASE_URL
    else create_engine(DATABASE_READ_URL, pool_pre_ping=True, pool_recycle=300)
)
ReadSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=read_engine)
Base = declarative_base()

# Beanie / MongoDB Setup
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import motor.motor_asyncio
from pymongo import ReadPreference
from beanie import init_beanie
from app.models.poc import POC
from app.models.job import Job
from app.models.market import MarketAlert, NewsArticle
from app.models.community import CommunityPost, CommunityComment
from app.models.schedule import Schedule
from app.models.campaign import Campaign
from app.models.huddle_booking import HuddleBooking
from app.models.notification import Notification
from app.models.fundraise_application import FundraiseApplication
from app.models.fundraise_session import FundraiseSession
from app.models.pledge import Pledge
from app.models.session_watcher import SessionWatcher
from app.models.call_result import CallResult
from app.models.allocation import RoundAllocation
from app.models.deal_room import DealRoom
from app.models.vault_document import VaultDocument, VaultAuditLog, DocSendSession
from app.models.safe_agreement import SafeAgreement
from app.models.investor_update import InvestorUpdate
from app.models.rnd_dossier import RndDossier
from app.models.research_job import ResearchJob
from app.models.research_report import ResearchReport
from app.models.platform_settings import PlatformSettings
from app.models.broadcast_log import AdminBroadcastLog


def _with_local_direct_connection(uri: str) -> str:
    """Force directConnection=true for localhost URIs so host processes bypass Docker rs0 DNS names."""
    parts = urlsplit(uri)
    if parts.hostname not in {"localhost", "127.0.0.1"}:
        return uri
    query_params = dict(parse_qsl(parts.query, keep_blank_values=True))
    if "directConnection" in query_params or "replicaSet" in query_params:
        return uri
    query_params["directConnection"] = "true"
    path = parts.path or "/"
    return urlunsplit((parts.scheme, parts.netloc, path, urlencode(query_params), parts.fragment))


MONGO_URL = _with_local_direct_connection(os.getenv("MONGO_URL", "mongodb://localhost:27017"))
MONGO_READ_URL = _with_local_direct_connection(os.getenv("MONGO_READ_URL", MONGO_URL))
DB_NAME = os.getenv("DB_NAME", "founderhq")

client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URL)
read_client = (
    client
    if MONGO_READ_URL == MONGO_URL and "replicaSet=" not in MONGO_URL
    else motor.motor_asyncio.AsyncIOMotorClient(
        MONGO_READ_URL,
        read_preference=ReadPreference.SECONDARY_PREFERRED,
    )
)


def get_read_mongo_db():
    """Return Motor database handle routed to the MongoDB read replica when configured."""
    return read_client[DB_NAME]


def get_sql_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_read_sql_db():
    """SQLAlchemy session dependency routed to PostgreSQL read replica (falls back to primary)."""
    db = ReadSessionLocal()
    try:
        yield db
    finally:
        db.close()

async def init_db(seed_users: bool = True):
    # Initialize Beanie (MongoDB)
    await init_beanie(
        database=client[DB_NAME],
        document_models=[
            POC, Job, MarketAlert, NewsArticle, 
            CommunityPost, CommunityComment, Schedule, Campaign,
            HuddleBooking, Notification,
            FundraiseApplication, FundraiseSession, Pledge, SessionWatcher,
            CallResult, RoundAllocation, DealRoom, VaultDocument, VaultAuditLog,
            SafeAgreement, InvestorUpdate, DocSendSession, RndDossier,
            ResearchJob, ResearchReport, PlatformSettings, AdminBroadcastLog
        ],
    )
    
    # Dynamically import SQL models to avoid circular imports and register them with Base
    from app.models.user import User
    from app.models.company import Company
    from app.models.lead import Lead
    from app.models.subscription import Subscription
    from app.models.transaction import Transaction
    from app.models.vendor_marketplace import (
        QuoteRequest,
        QuoteRequestTarget,
        VendorProfile,
        VendorQuote,
        VendorReview,
        VendorShortlistItem,
    )
    
    # Ensure pgvector extension is enabled FIRST before creating tables with Vector columns
    from sqlalchemy import text
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            print("Verified/created 'vector' extension in PostgreSQL.")
    except Exception as ext_err:
        print(f"Note: Could not create vector extension (may already exist): {ext_err}")

    # Initialize SQLAlchemy (PostgreSQL) Tables
    Base.metadata.create_all(bind=engine)

    # Ensure interests and looking_for columns exist in users table
    try:
        with engine.begin() as conn:
            # Check if interests column exists
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='interests'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN interests JSON DEFAULT '[]'"))
                print("Added 'interests' column to users table.")
                
            # Check if looking_for column exists
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='looking_for'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN looking_for JSON DEFAULT '[]'"))
                print("Added 'looking_for' column to users table.")
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='embedding'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN embedding vector(1536)"))
                print("Added 'embedding' column to users table.")
            # Check if content_hash column exists
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='content_hash'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN content_hash VARCHAR(64)"))
                print("Added 'content_hash' column to users table.")

            # Check if is_pro column exists
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='is_pro'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN is_pro BOOLEAN DEFAULT FALSE"))
                print("Added 'is_pro' column to users table.")

            # Check if call_credits column exists
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='call_credits'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN call_credits FLOAT DEFAULT 10.0"))
                print("Added 'call_credits' column to users table.")

            # Check if fcm_token column exists
            res = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name='users' AND column_name='fcm_token'"))
            if not res.fetchone():
                conn.execute(text("ALTER TABLE users ADD COLUMN fcm_token VARCHAR(512)"))
                print("Added 'fcm_token' column to users table.")
    except Exception as db_err:
        print(f"Error checking/adding missing columns to users table: {db_err}")

    # ── Auto-migrate new columns on the leads table ──────────────────────────
    LEADS_NEW_COLUMNS = {
        "industry":          "VARCHAR(255)",
        "sub_industry":      "VARCHAR(255)",
        "startup_stage":     "VARCHAR(100)",
        "funding_required":  "VARCHAR(100)",
        "valuation":         "VARCHAR(100)",
        "business_model":    "VARCHAR(100)",
        "country":           "VARCHAR(100)",
        "target_market":     "VARCHAR(255)",
        "technology_stack":  "TEXT",
        "monthly_revenue":   "VARCHAR(100)",
        "monthly_growth":    "VARCHAR(50)",
        "active_users":      "VARCHAR(100)",
        "problem_statement": "TEXT",
        "solution":          "TEXT",
        "pitch_summary":     "TEXT",
        "website_url":       "VARCHAR(512)",
        "pitch_deck_url":    "VARCHAR(512)",
        "startup_logo_url":  "VARCHAR(512)",
        "founded_year":      "INTEGER",
        "team_size":         "INTEGER",
        "updated_at":        "TIMESTAMP",
        "embedding":         "vector(1536)",
        "content_hash":      "VARCHAR(64)",
    }
    try:
        with engine.begin() as conn:
            for col_name, col_type in LEADS_NEW_COLUMNS.items():
                res = conn.execute(text(
                    f"SELECT column_name FROM information_schema.columns "
                    f"WHERE table_name='leads' AND column_name='{col_name}'"
                ))
                if not res.fetchone():
                    conn.execute(text(f"ALTER TABLE leads ADD COLUMN {col_name} {col_type}"))
                    print(f"Added '{col_name}' column to leads table.")
    except Exception as db_err:
        print(f"Error checking/adding missing columns to leads table: {db_err}")

    # ── Create pgvector HNSW Indexes ──────────────────────────────────────────
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS leads_embedding_hnsw_idx ON leads USING hnsw (embedding vector_cosine_ops)"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS users_embedding_hnsw_idx ON users USING hnsw (embedding vector_cosine_ops)"))
            print("HNSW indexes verified/created successfully.")
    except Exception as idx_err:
        print(f"HNSW index creation failed: {idx_err}")

    # Seed developer/admin/vendor users only from the primary core backend
    if not seed_users:
        return

    from app.auth import hash_password

    dev_user = await User.find_one(User.email == "dev@founderhq.com")
    if not dev_user:
        dev = User(
            name="Dev Innovator",
            email="dev@founderhq.com",
            hashed_password=hash_password("password123"),
            role="admin",
            is_verified=True,
            vetting_badge=True,
        )
        await dev.insert()
        print("Seeded Dev Bypass User into the database!")

    # Seed operator admin user matching UI hint credentials
    gourav_user = await User.find_one(User.email == "gouravbirwaz@gmail.com")
    if not gourav_user:
        gourav = User(
            name="Gourav Birwaz",
            email="gouravbirwaz@gmail.com",
            hashed_password=hash_password("Gourav@123"),
            role="admin",
            is_verified=True,
            vetting_badge=True,
        )
        await gourav.insert()
        print("Seeded Gourav Admin User into the database!")
    else:
        gourav_user.role = "admin"
        gourav_user.hashed_password = hash_password("Gourav@123")
        await gourav_user.save()
        print("Updated Gourav Admin User credentials and role!")

    # Seed demo vendor account matching Vendor Portal login hint
    vendor_user = await User.find_one(User.email == "vendor@founderhq.com")
    if not vendor_user:
        vendor_acc = User(
            name="Apex Advisory Partner",
            email="vendor@founderhq.com",
            hashed_password=hash_password("Vendor@123"),
            role="vendor",
            phone_number="+91 98765 43210",
            company="Apex Advisory LLP",
            is_verified=True,
            vetting_badge=False,
        )
        await vendor_acc.insert()
        print("Seeded Demo Vendor User into the database!")
    else:
        vendor_user.role = "vendor"
        vendor_user.hashed_password = hash_password("Vendor@123")
        vendor_user.is_verified = True
        await vendor_user.save()
        print("Updated Demo Vendor User credentials and role!")
