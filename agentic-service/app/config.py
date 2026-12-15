import os

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
AI_GATEWAY_URL = os.getenv("AI_GATEWAY_URL", "http://ai-gateway:8006").rstrip("/")
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.getenv("DB_NAME", "founderhq")
RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
JWT_SECRET = os.getenv("JWT_SECRET", "founderhq-super-secret-key-2024")
SERVICE_PORT = int(os.getenv("SERVICE_PORT", "8004"))
