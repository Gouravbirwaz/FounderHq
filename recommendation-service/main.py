import os
import sys
import json
import uuid
import time
import threading
import pika
import torch
import redis
import hashlib
from typing import Optional
from fastapi import FastAPI, HTTPException, APIRouter
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer
from sqlalchemy import create_engine, text
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/founderhq")
RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")

# Initialize Redis client
try:
    redis_client = redis.from_url(REDIS_URL, decode_responses=True)
    print(f"✅ Redis client initialized successfully with URL: {REDIS_URL}")
except Exception as redis_err:
    print(f"⚠️ Warning: Failed to initialize Redis client: {redis_err}")
    redis_client = None


def invalidate_recommendation_cache(user_id: Optional[str] = None):
    """
    Invalidates cached recommendation keys.
    If user_id is provided, invalidates user-specific caches and any user matching keys.
    Otherwise, invalidates all lead/search recommendation caches.
    """
    if redis_client is None:
        return
    try:
        if user_id:
            # Invalidate specific user matches
            keys_to_delete = [
                f"recommendation:users:{user_id}",
                f"recommendation:leads:{user_id}"
            ]
            for key in keys_to_delete:
                redis_client.delete(key)
            # Also clear any cached search queries for this user
            for key in redis_client.scan_iter(f"recommendation:search-leads:{user_id}:*"):
                redis_client.delete(key)
            # Clear cached news matching keys for this user
            for key in redis_client.scan_iter(f"news-match:{user_id}:*"):
                redis_client.delete(key)
            # Since this user's profile changed, other users' recommendations (which might contain this user) should be invalidated
            for key in redis_client.scan_iter("recommendation:users:*"):
                redis_client.delete(key)
            print(f"🧹 [Redis Invalidation] Cleared cached recommendation keys for user: {user_id}")
        else:
            # Global invalidation for leads (e.g., lead added, updated, or deleted)
            count = 0
            for pattern in ["recommendation:leads:*", "recommendation:search-leads:*"]:
                for key in redis_client.scan_iter(pattern):
                    redis_client.delete(key)
                    count += 1
            print(f"🧹 [Redis Invalidation] Cleared all {count} lead-related cached keys.")
    except Exception as e:
        print(f"⚠️ [Redis Invalidation] Failed to invalidate cache keys: {e}")

# Initialize FastAPI
app = FastAPI(title="FounderHQ Recommendation & NLP Search Microservice")

# Initialize SentenceTransformer
device = "cuda" if torch.cuda.is_available() else "cpu"
print(f"Initializing SentenceTransformer model 'all-MiniLM-L6-v2' on device: {device}...")
model = SentenceTransformer("all-MiniLM-L6-v2", device=device)
print("SentenceTransformer model loaded successfully.")

# Setup SQLAlchemy engine
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=300
)

# ── Helper: Embedding and zero padding ──────────────────────────────────────────
def get_embedding_1536(text_to_embed: str) -> list:
    """Generates 384-dimensional embedding and pads it to 1536 dimensions with zeros."""
    if not text_to_embed or not text_to_embed.strip():
        return [0.0] * 1536
    
    # Generate 384-dimensional embedding
    emb_384 = model.encode(text_to_embed).tolist()
    
    # Zero-pad to 1536 to match pgvector schema
    padded_emb = emb_384 + [0.0] * (1536 - len(emb_384))
    return padded_emb

# ── Background RabbitMQ Consumers ──────────────────────────────────────────────
def leads_consumer_worker():
    print("Starting RabbitMQ Leads Consumer Thread...")
    delay = 5
    while True:
        try:
            parameters = pika.URLParameters(RABBITMQ_URL)
            connection = pika.BlockingConnection(parameters)
            channel = connection.channel()

            channel.exchange_declare(exchange="recommendation.exchange", exchange_type="direct", durable=True)
            channel.queue_declare(queue="recommendation_leads_queue", durable=True)
            channel.queue_bind(exchange="recommendation.exchange", queue="recommendation_leads_queue", routing_key="lead_created")
            channel.queue_bind(exchange="recommendation.exchange", queue="recommendation_leads_queue", routing_key="lead_deleted")

            def callback(ch, method, properties, body):
                try:
                    payload = json.loads(body)
                    routing_key = method.routing_key
                    
                    if routing_key == "lead_deleted":
                        lead_id = payload.get("lead_id")
                        print(f"Received lead_deleted event for lead: {lead_id}")
                        invalidate_recommendation_cache()
                        ch.basic_ack(delivery_tag=method.delivery_tag)
                        return

                    lead_id = payload.get("lead_id")
                    text_content = payload.get("text", "")
                    
                    if not lead_id:
                        print("Skipping event: Missing lead_id")
                        ch.basic_ack(delivery_tag=method.delivery_tag)
                        return

                    print(f"Received lead_created event for lead: {lead_id}")
                    
                    # Compute SHA-256 hash of the content text to check if it actually changed
                    new_hash = hashlib.sha256(text_content.encode("utf-8")).hexdigest() if text_content else ""
                    
                    with engine.begin() as conn:
                        res = conn.execute(
                            text("SELECT embedding, content_hash FROM leads WHERE id = :lead_id"),
                            {"lead_id": lead_id}
                        ).fetchone()
                        
                        existing_emb = res[0] if res else None
                        existing_hash = res[1] if res else None
                        
                        if existing_emb and existing_hash == new_hash:
                            print(f"Skipping embedding calculation for lead {lead_id}: Content unchanged.")
                        else:
                            print(f"Content changed or missing embedding for lead {lead_id}. Computing...")
                            emb = get_embedding_1536(text_content)
                            conn.execute(
                                text("UPDATE leads SET embedding = :emb, content_hash = :hash WHERE id = :lead_id"),
                                {"emb": str(emb), "hash": new_hash, "lead_id": lead_id}
                            )
                            # Invalidate cached recommendations (since leads updated)
                            invalidate_recommendation_cache()
                            print(f"Successfully computed and saved embedding for lead: {lead_id}")
                except Exception as ex:
                    print(f"Error processing lead event: {ex}")
                finally:
                    ch.basic_ack(delivery_tag=method.delivery_tag)

            channel.basic_consume(queue="recommendation_leads_queue", on_message_callback=callback)
            print("Leads Consumer listening on 'recommendation_leads_queue'...")
            delay = 5  # reset delay on successful connection
            channel.start_consuming()
        except Exception as e:
            print(f"Leads Consumer connection lost. Reconnecting in {delay}s... Error: {e}")
            time.sleep(delay)
            delay = min(delay * 2, 60)

def users_consumer_worker():
    print("Starting RabbitMQ Users Consumer Thread...")
    delay = 5
    while True:
        try:
            parameters = pika.URLParameters(RABBITMQ_URL)
            connection = pika.BlockingConnection(parameters)
            channel = connection.channel()

            channel.exchange_declare(exchange="recommendation.exchange", exchange_type="direct", durable=True)
            channel.queue_declare(queue="recommendation_users_queue", durable=True)
            channel.queue_bind(exchange="recommendation.exchange", queue="recommendation_users_queue", routing_key="user_updated")

            def callback(ch, method, properties, body):
                try:
                    payload = json.loads(body)
                    user_id = payload.get("user_id")
                    text_content = payload.get("text", "")
                    
                    if not user_id:
                        print("Skipping event: Missing user_id")
                        ch.basic_ack(delivery_tag=method.delivery_tag)
                        return

                    print(f"Received user_updated event for user: {user_id}")
                    
                    # Compute SHA-256 hash of the content text to check if it actually changed
                    new_hash = hashlib.sha256(text_content.encode("utf-8")).hexdigest() if text_content else ""
                    user_uuid = uuid.UUID(user_id)
                    
                    with engine.begin() as conn:
                        res = conn.execute(
                            text("SELECT embedding, content_hash FROM users WHERE id = :user_id"),
                            {"user_id": user_uuid}
                        ).fetchone()
                        
                        existing_emb = res[0] if res else None
                        existing_hash = res[1] if res else None
                        
                        if existing_emb and existing_hash == new_hash:
                            print(f"Skipping embedding calculation for user {user_id}: Content unchanged.")
                        else:
                            print(f"Content changed or missing embedding for user {user_id}. Computing...")
                            emb = get_embedding_1536(text_content)
                            conn.execute(
                                text("UPDATE users SET embedding = :emb, content_hash = :hash WHERE id = :user_id"),
                                {"emb": str(emb), "hash": new_hash, "user_id": user_uuid}
                            )
                            # Invalidate cached recommendations (since user profile updated)
                            invalidate_recommendation_cache(user_id=str(user_id))
                            print(f"Successfully computed and saved embedding for user: {user_id}")
                except Exception as ex:
                    print(f"Error processing user event: {ex}")
                finally:
                    ch.basic_ack(delivery_tag=method.delivery_tag)

            channel.basic_consume(queue="recommendation_users_queue", on_message_callback=callback)
            print("Users Consumer listening on 'recommendation_users_queue'...")
            delay = 5  # reset delay on successful connection
            channel.start_consuming()
        except Exception as e:
            print(f"Users Consumer connection lost. Reconnecting in {delay}s... Error: {e}")
            time.sleep(delay)
            delay = min(delay * 2, 60)

# Start consumers on startup
@app.on_event("startup")
def startup_event():
    # Verify/create HNSW indexes
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS leads_embedding_hnsw_idx ON leads USING hnsw (embedding vector_cosine_ops)"))
            conn.execute(text("CREATE INDEX IF NOT EXISTS users_embedding_hnsw_idx ON users USING hnsw (embedding vector_cosine_ops)"))
            print("✅ pgvector HNSW indexes verified/created successfully.")
    except Exception as idx_err:
        print(f"⚠️ pgvector HNSW index verification skipped/failed: {idx_err}")

    # Start consumer threads
    t_leads = threading.Thread(target=leads_consumer_worker, daemon=True)
    t_users = threading.Thread(target=users_consumer_worker, daemon=True)
    t_leads.start()
    t_users.start()

# ── API Models ─────────────────────────────────────────────────────────────────
class SearchQuery(BaseModel):
    query: Optional[str] = None
    description: Optional[str] = None
    limit: int = 5
    user_id: Optional[str] = None
    page: int = 1
    page_size: int = 20
    role: Optional[str] = None
    industry: Optional[str] = None
    location: Optional[str] = None
    stage: Optional[str] = None

class MatchRequest(BaseModel):
    id: str
    limit: int = 5
    page: int = 1
    page_size: int = 20
    role: Optional[str] = None
    industry: Optional[str] = None
    location: Optional[str] = None
    stage: Optional[str] = None

# Helper for pagination and in-memory filtering of cached recommendations
def filter_and_paginate_results(results: list, payload: BaseModel) -> list:
    filtered = []
    
    # Extract query parameters safely
    p_role = getattr(payload, "role", None)
    p_industry = getattr(payload, "industry", None)
    p_location = getattr(payload, "location", None)
    p_stage = getattr(payload, "stage", None)
    p_page = getattr(payload, "page", 1)
    p_page_size = getattr(payload, "page_size", 20)

    for item in results:
        # Filter by role
        if p_role:
            item_role = item.get("role")
            if not item_role or item_role.lower() != p_role.lower():
                continue
        # Filter by industry
        if p_industry:
            item_ind = item.get("industry") or ""
            # If item contains a list of interests, check that too
            item_interests = item.get("interests")
            if isinstance(item_interests, list):
                item_ind += " " + " ".join(item_interests)
            if p_industry.lower() not in item_ind.lower():
                continue
        # Filter by location
        if p_location:
            item_loc = item.get("location") or item.get("country") or ""
            if not item_loc or p_location.lower() not in item_loc.lower():
                continue
        # Filter by stage
        if p_stage:
            item_stage = item.get("stage") or item.get("startup_stage") or ""
            if not item_stage or p_stage.lower() not in item_stage.lower():
                continue
        
        filtered.append(item)
        
    start_idx = (p_page - 1) * p_page_size
    end_idx = start_idx + p_page_size
    return filtered[start_idx:end_idx]

# ── API Endpoints ──────────────────────────────────────────────────────────────
router = APIRouter()

@router.get("/health")
def health():
    return {
        "status": "healthy",
        "device": device,
        "cuda_available": torch.cuda.is_available()
    }

@router.post("/search-leads")
def search_leads(payload: SearchQuery):
    """Semantic NLP search to find matching leads by keywords or description, with Redis caching, filtering, and pagination."""
    try:
        query_text = payload.query or payload.description or ""
        if not query_text.strip():
            raise HTTPException(status_code=400, detail="Search query or description is required")

        # 1. Hashing query for cache lookup
        query_hash = hashlib.sha256(query_text.strip().lower().encode("utf-8")).hexdigest()
        cache_key = f"recommendation:search-leads:{payload.user_id or 'anon'}:{query_hash}"
        
        cached_data = None
        if redis_client:
            try:
                cached_data = redis_client.get(cache_key)
            except Exception as cache_err:
                print(f"⚠️ Redis read error: {cache_err}")
                
        if cached_data:
            print(f"⚡ Serving search-leads query '{query_text}' from Redis cache.")
            results = json.loads(cached_data)
        else:
            print(f"🔍 Cache miss. Querying pgvector for search-leads query '{query_text}'...")
            query_vector = get_embedding_1536(query_text)
            results = []
            with engine.connect() as conn:
                query_str = """
                    SELECT id, name, company, industry, sub_industry, problem_statement, solution, pitch_summary, country, startup_stage,
                           (embedding <=> :query_vector) as distance
                    FROM leads
                    WHERE embedding IS NOT NULL
                """
                params = {"query_vector": str(query_vector), "limit": 200} # Fetch Top 200 candidates
                if payload.user_id:
                    query_str += " AND user_id = :user_id"
                    params["user_id"] = payload.user_id
                
                query_str += " ORDER BY distance ASC LIMIT :limit"
                
                res = conn.execute(text(query_str), params)
                for row in res:
                    results.append({
                        "id": row[0],
                        "name": row[1],
                        "company": row[2],
                        "industry": row[3],
                        "sub_industry": row[4],
                        "problem_statement": row[5],
                        "solution": row[6],
                        "pitch_summary": row[7],
                        "location": row[8],
                        "stage": row[9],
                        "score": round(1 - float(row[10]), 4) if row[10] is not None else 0.0
                    })
            
            if redis_client:
                try:
                    redis_client.setex(cache_key, 3600, json.dumps(results)) # TTL 1 hour
                except Exception as cache_err:
                    print(f"⚠️ Redis write error: {cache_err}")
                    
        # Apply in-memory filters and pagination
        return filter_and_paginate_results(results, payload)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/search-users")
def search_users(payload: SearchQuery):
    """Semantic NLP search to find matching users by keywords or bio/interests, with Redis caching, filtering, and pagination."""
    try:
        query_hash = hashlib.sha256(payload.query.strip().lower().encode("utf-8")).hexdigest()
        cache_key = f"recommendation:search-users:{query_hash}"
        
        cached_data = None
        if redis_client:
            try:
                cached_data = redis_client.get(cache_key)
            except Exception as cache_err:
                print(f"⚠️ Redis read error: {cache_err}")
                
        if cached_data:
            print(f"⚡ Serving search-users query '{payload.query}' from Redis cache.")
            results = json.loads(cached_data)
        else:
            print(f"🔍 Cache miss. Querying pgvector for search-users query '{payload.query}'...")
            query_vector = get_embedding_1536(payload.query)
            results = []
            with engine.connect() as conn:
                query = text("""
                    SELECT id, name, email, role, company, bio, interests, looking_for, reg_country,
                           (embedding <=> :query_vector) as distance
                    FROM users
                    WHERE embedding IS NOT NULL
                    ORDER BY distance ASC
                    LIMIT 200
                """)
                res = conn.execute(query, {"query_vector": str(query_vector)})
                for row in res:
                    results.append({
                        "id": str(row[0]),
                        "name": row[1],
                        "email": row[2],
                        "role": row[3],
                        "company": row[4],
                        "bio": row[5],
                        "interests": row[6],
                        "looking_for": row[7],
                        "location": row[8],
                        "score": round(1 - float(row[9]), 4) if row[9] is not None else 0.0
                    })
            
            if redis_client:
                try:
                    redis_client.setex(cache_key, 3600, json.dumps(results))
                except Exception as cache_err:
                    print(f"⚠️ Redis write error: {cache_err}")
                    
        return filter_and_paginate_results(results, payload)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/match-user-leads")
def match_user_leads(payload: MatchRequest):
    """Matches users to relevant leads based on user profile interest embeddings, with Redis caching, filtering, and pagination."""
    try:
        user_uuid = uuid.UUID(payload.id)
        cache_key = f"recommendation:leads:{payload.id}"
        
        cached_data = None
        if redis_client:
            try:
                cached_data = redis_client.get(cache_key)
            except Exception as cache_err:
                print(f"⚠️ Redis read error: {cache_err}")
                
        if cached_data:
            print(f"⚡ Serving lead matches for user {payload.id} from Redis cache.")
            results = json.loads(cached_data)
        else:
            print(f"🔍 Cache miss. Querying pgvector lead matches for user {payload.id}...")
            
            # 1. Fetch user's embedding
            user_vector = None
            with engine.connect() as conn:
                res = conn.execute(text("SELECT embedding, name, company, role, bio, interests, looking_for FROM users WHERE id = :user_id"), {"user_id": user_uuid}).fetchone()
                if not res:
                    raise HTTPException(status_code=404, detail="User not found")
                user_vector = res[0]
                
                # If user does not have embedding, calculate it on-the-fly and save it
                if not user_vector:
                    interests_str = " ".join(res[5]) if res[5] else ""
                    looking_str = " ".join(res[6]) if res[6] else ""
                    profile_text = " ".join(filter(None, [res[1], res[2], res[3], res[4], interests_str, looking_str]))
                    print(f"Generating missing embedding for user: {payload.id} on-the-fly...")
                    user_vector = get_embedding_1536(profile_text)
                    with engine.begin() as save_conn:
                           save_conn.execute(text("UPDATE users SET embedding = :emb WHERE id = :user_id"), {"emb": str(user_vector), "user_id": user_uuid})
            
            # 2. Query matching leads (fetch up to 200 candidates)
            results = []
            with engine.connect() as conn:
                query = text("""
                    SELECT id, name, company, industry, sub_industry, problem_statement, solution, pitch_summary, country, startup_stage,
                           (embedding <=> :user_vector) as distance
                    FROM leads
                    WHERE embedding IS NOT NULL
                    ORDER BY distance ASC
                    LIMIT 200
                """)
                res = conn.execute(query, {"user_vector": str(user_vector)})
                for row in res:
                    results.append({
                        "id": row[0],
                        "name": row[1],
                        "company": row[2],
                        "industry": row[3],
                        "sub_industry": row[4],
                        "problem_statement": row[5],
                        "solution": row[6],
                        "pitch_summary": row[7],
                        "location": row[8],
                        "stage": row[9],
                        "score": round(1 - float(row[10]), 4) if row[10] is not None else 0.0
                    })
            
            if redis_client:
                try:
                    redis_client.setex(cache_key, 3600, json.dumps(results))
                except Exception as cache_err:
                    print(f"⚠️ Redis write error: {cache_err}")
                    
        return filter_and_paginate_results(results, payload)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid user UUID format")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/match-lead-users")
def match_lead_users(payload: MatchRequest):
    """Matches a lead to relevant users based on lead details embedding, with Redis caching, filtering, and pagination."""
    try:
        cache_key = f"recommendation:lead-users:{payload.id}"
        
        cached_data = None
        if redis_client:
            try:
                cached_data = redis_client.get(cache_key)
            except Exception as cache_err:
                print(f"⚠️ Redis read error: {cache_err}")
                
        if cached_data:
            print(f"⚡ Serving user matches for lead {payload.id} from Redis cache.")
            results = json.loads(cached_data)
        else:
            print(f"🔍 Cache miss. Querying pgvector user matches for lead {payload.id}...")
            
            # 1. Fetch lead's embedding
            lead_vector = None
            with engine.connect() as conn:
                res = conn.execute(text("SELECT embedding, name, company, industry, sub_industry, problem_statement, solution, pitch_summary, details FROM leads WHERE id = :lead_id"), {"lead_id": payload.id}).fetchone()
                if not res:
                    raise HTTPException(status_code=404, detail="Lead not found")
                lead_vector = res[0]
                
                # If lead does not have embedding, calculate it on-the-fly and save it
                if not lead_vector:
                    profile_text = " ".join(filter(None, [res[1], res[2], res[3], res[4], res[5], res[6], res[7], res[8]]))
                    print(f"Generating missing embedding for lead: {payload.id} on-the-fly...")
                    lead_vector = get_embedding_1536(profile_text)
                    with engine.begin() as save_conn:
                        save_conn.execute(text("UPDATE leads SET embedding = :emb WHERE id = :lead_id"), {"emb": str(lead_vector), "lead_id": payload.id})
            
            # 2. Query matching users
            results = []
            with engine.connect() as conn:
                query = text("""
                    SELECT id, name, email, role, company, bio, interests, looking_for, reg_country,
                           (embedding <=> :lead_vector) as distance
                    FROM users
                    WHERE embedding IS NOT NULL
                    ORDER BY distance ASC
                    LIMIT 200
                """)
                res = conn.execute(query, {"lead_vector": str(lead_vector)})
                for row in res:
                    results.append({
                        "id": str(row[0]),
                        "name": row[1],
                        "email": row[2],
                        "role": row[3],
                        "company": row[4],
                        "bio": row[5],
                        "interests": row[6],
                        "looking_for": row[7],
                        "location": row[8],
                        "score": round(1 - float(row[9]), 4) if row[9] is not None else 0.0
                    })
            
            if redis_client:
                try:
                    redis_client.setex(cache_key, 3600, json.dumps(results))
                except Exception as cache_err:
                    print(f"⚠️ Redis write error: {cache_err}")
                    
        return filter_and_paginate_results(results, payload)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/match-users")
def match_users(payload: MatchRequest):
    """Matches a user to other users based on profile embedding semantic similarity and role matching logic, with Redis caching, filtering, and pagination."""
    try:
        user_uuid = uuid.UUID(payload.id)
        cache_key = f"recommendation:users:{payload.id}"
        
        cached_data = None
        if redis_client:
            try:
                cached_data = redis_client.get(cache_key)
            except Exception as cache_err:
                print(f"⚠️ Redis read error: {cache_err}")
                
        if cached_data:
            print(f"⚡ Serving user matches for user {payload.id} from Redis cache.")
            results = json.loads(cached_data)
        else:
            print(f"🔍 Cache miss. Querying pgvector user matches for user {payload.id}...")
            
            # 1. Fetch user's embedding and role info
            user_vector = None
            user_role = None
            user_looking = []
            user_interests = []
            with engine.connect() as conn:
                res = conn.execute(text("SELECT embedding, name, company, role, bio, interests, looking_for FROM users WHERE id = :user_id"), {"user_id": user_uuid}).fetchone()
                if not res:
                    raise HTTPException(status_code=404, detail="User not found")
                
                user_vector = res[0]
                user_role = res[3]
                user_interests = res[5] or []
                user_looking = res[6] or []
                
                # If user does not have embedding, calculate it on-the-fly and save it
                if not user_vector:
                    interests_str = " ".join(user_interests) if user_interests else ""
                    looking_str = " ".join(user_looking) if user_looking else ""
                    profile_text = " ".join(filter(None, [res[1], res[2], res[3], res[4], interests_str, looking_str]))
                    print(f"Generating missing embedding for user: {payload.id} on-the-fly...")
                    user_vector = get_embedding_1536(profile_text)
                    with engine.begin() as save_conn:
                        save_conn.execute(text("UPDATE users SET embedding = :emb WHERE id = :user_id"), {"emb": str(user_vector), "user_id": user_uuid})
            
            # 2. Query matching users using cosine distance with role filtering or boosting
            results = []
            with engine.connect() as conn:
                query = text("""
                    SELECT id, name, role, interests, looking_for, reg_country,
                           (embedding <=> :user_vector) as distance
                    FROM users
                    WHERE id != :user_id AND embedding IS NOT NULL
                    LIMIT 200
                """)
                res = conn.execute(query, {"user_vector": str(user_vector), "user_id": user_uuid})
                
                for row in res:
                    u_id = str(row[0])
                    u_name = row[1]
                    u_role = row[2]
                    u_interests = row[3] or []
                    u_looking = row[4] or []
                    u_location = row[5]
                    distance = row[6]
                    
                    # Calculate semantic score: cosine similarity (1 - distance)
                    semantic_score = round(1 - float(distance), 4) if distance is not None else 0.0
                    
                    # Apply same role matching bonus or filtering
                    # Start score with semantic_score * 50
                    score = semantic_score * 50
                    
                    role_match = False
                    if user_role == "founder":
                        if u_role == "investor" and any(x.lower() == "investment" for x in user_looking):
                            role_match = True
                            score += 20
                        if u_role == "mentor" and any(x.lower() == "mentorship" for x in user_looking):
                            role_match = True
                            score += 15
                    elif user_role == "investor":
                        if u_role == "founder" and any(x.lower() == "investment" for x in u_looking):
                            role_match = True
                            score += 20
                    elif user_role == "mentor":
                        if u_role == "founder" and any(x.lower() == "mentorship" for x in u_looking):
                            role_match = True
                            score += 15
                    else:
                        role_match = True
                    
                    common_interests = list(set(user_interests) & set(u_interests))
                    score += len(common_interests) * 5
                    
                    if score > 0:
                        results.append({
                            "id": u_id,
                            "name": u_name,
                            "role": u_role,
                            "interests": u_interests,
                            "looking_for": u_looking,
                            "location": u_location,
                            "common_interests": common_interests,
                            "score": round(score, 2)
                        })
                        
            results.sort(key=lambda x: x["score"], reverse=True)
            
            if redis_client:
                try:
                    redis_client.setex(cache_key, 3600, json.dumps(results))
                except Exception as cache_err:
                    print(f"⚠️ Redis write error: {cache_err}")
                    
        return filter_and_paginate_results(results, payload)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class NewsItemInput(BaseModel):
    id: str
    text: str

class MatchNewsRequest(BaseModel):
    user_id: str
    news: list[NewsItemInput]
    threshold: float = 0.35

@router.post("/match-news")
def match_news(payload: MatchNewsRequest):
    """Semantic matching of news articles to a user profile using SentenceTransformer embeddings."""
    try:
        user_uuid = uuid.UUID(payload.user_id)
        
        # 1. Fetch user's embedding
        user_vector = None
        with engine.connect() as conn:
            res = conn.execute(text("SELECT embedding, name, company, role, bio, interests, looking_for FROM users WHERE id = :user_id"), {"user_id": user_uuid}).fetchone()
            if not res:
                raise HTTPException(status_code=404, detail="User not found")
            
            user_vector_str = res[0]
            if user_vector_str:
                if isinstance(user_vector_str, str):
                    cleaned = user_vector_str.strip("[]")
                    user_vector = [float(x) for x in cleaned.split(",") if x.strip()]
                else:
                    user_vector = list(user_vector_str)
            
            if not user_vector:
                interests_str = " ".join(res[5]) if res[5] else ""
                looking_str = " ".join(res[6]) if res[6] else ""
                profile_text = " ".join(filter(None, [res[1], res[2], res[3], res[4], interests_str, looking_str]))
                
                print(f"Generating missing embedding for user: {payload.user_id} on-the-fly...")
                user_vector = get_embedding_1536(profile_text)
                with engine.begin() as save_conn:
                    save_conn.execute(text("UPDATE users SET embedding = :emb WHERE id = :user_id"), {"emb": str(user_vector), "user_id": user_uuid})
        
        # 2. Compute similarity for each news item using PyTorch
        u_tensor = torch.tensor(user_vector)
        results = []
        for item in payload.news:
            cache_key = f"news-match:{payload.user_id}:{item.id}"
            cached_score = None
            if redis_client:
                try:
                    cached_score = redis_client.get(cache_key)
                except Exception as cache_err:
                    print(f"⚠️ Redis read error: {cache_err}")

            if cached_score is not None:
                cos_sim = float(cached_score)
            else:
                item_vector = get_embedding_1536(item.text)
                item_tensor = torch.tensor(item_vector)
                
                # Compute cosine similarity
                cos_sim = torch.nn.functional.cosine_similarity(u_tensor.unsqueeze(0), item_tensor.unsqueeze(0)).item()
                
                # Cache result in Redis for 7 days (604800 seconds)
                if redis_client:
                    try:
                        redis_client.setex(cache_key, 604800, str(cos_sim))
                    except Exception as cache_err:
                        print(f"⚠️ Redis write error: {cache_err}")
            
            results.append({
                "id": item.id,
                "score": round(cos_sim, 4),
                "should_note": cos_sim >= payload.threshold
            })
            
        return results
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

# Register routers (Registered under both prefixes for seamless dev, staging, and ingress routing)
for prefix in ["/recommendation", "/server/recommendation", ""]:
    app.include_router(router, prefix=prefix)
