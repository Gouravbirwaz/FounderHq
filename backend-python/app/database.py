import os
from pathlib import Path
from dotenv import load_dotenv

# Load env variables first
for parent in [Path(__file__).resolve()] + list(Path(__file__).resolve().parents):
    env_path = parent / ".env"
    if env_path.exists():
        load_dotenv(dotenv_path=env_path)
        break

# ─── PostgreSQL / SQLAlchemy Setup ───────────────────────────────────────────
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/founderhq")

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Beanie / MongoDB Setup
import motor.motor_asyncio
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

MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.getenv("DB_NAME", "founderhq")

client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URL)

def get_sql_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

async def init_db():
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
            ResearchJob, ResearchReport
        ],
    )
    
    # Dynamically import SQL models to avoid circular imports and register them with Base
    from app.models.user import User
    from app.models.lead import Lead
    from app.models.subscription import Subscription
    from app.models.transaction import Transaction
    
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

    # Seed developer bypass user if it doesn't exist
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
