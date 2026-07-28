import motor.motor_asyncio
from beanie import init_beanie
from app.config import MONGO_URL, DB_NAME
from app.models.griller import GrillerSession
from app.models.audit import AgentAuditLog

client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URL)

async def init_db():
    # Initialize Beanie with GrillerSession and AgentAuditLog document models
    await init_beanie(
        database=client[DB_NAME],
        document_models=[GrillerSession, AgentAuditLog],
    )
