import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app.api.auth import router as auth_router

try:
    Base.metadata.create_all(bind=engine)
    print("PostgreSQL tables initialized successfully!")
    
    # Seed Developer Bypass User & Admin Operator User
    def seed_dev_user():
        from app.database import SessionLocal
        from app.models.user import User
        from app.api.auth import hash_password
        db = SessionLocal()
        try:
            dev = db.query(User).filter(User.email == "dev@founderhq.com").first()
            if not dev:
                dev_user = User(
                    name="Dev Innovator",
                    email="dev@founderhq.com",
                    hashed_password=hash_password("password123"),
                    role="admin",
                    is_verified=True,
                    vetting_badge=True
                )
                db.add(dev_user)
                db.commit()
                print("Seeded Dev Bypass User: dev@founderhq.com / password123")
            else:
                if dev.role != "admin":
                    dev.role = "admin"
                    dev.is_verified = True
                    dev.vetting_badge = True
                    db.commit()
                    print("Updated existing dev user to Admin role!")

            # Seed operator admin user matching UI hint credentials
            gourav = db.query(User).filter(User.email == "gouravbirwaz@gmail.com").first()
            if not gourav:
                gourav_user = User(
                    name="Gourav Birwaz",
                    email="gouravbirwaz@gmail.com",
                    hashed_password=hash_password("Gourav@123"),
                    role="admin",
                    is_verified=True,
                    vetting_badge=True
                )
                db.add(gourav_user)
                db.commit()
                print("Seeded Gourav Admin User: gouravbirwaz@gmail.com / Gourav@123")
            else:
                gourav.role = "admin"
                gourav.hashed_password = hash_password("Gourav@123")
                gourav.is_verified = True
                gourav.vetting_badge = True
                db.commit()
                print("Updated Gourav Admin User credentials and Admin role!")
        except Exception as e:
            print(f"Failed to seed users: {e}")
        finally:
            db.close()
            
    seed_dev_user()
except Exception as e:
    print(f"Failed to initialize PostgreSQL tables: {e}")

app = FastAPI(
    title="FounderHQ Core & Auth Service",
    description="Microservice responsible for identity and transactional records (PostgreSQL)",
    version="1.0.0"
)

# Enable CORS
is_prod = os.getenv("ENVIRONMENT") == "production"
allowed_origins_str = os.getenv("ALLOWED_ORIGINS", "https://unengaged-slatier-anibal.ngrok-free.dev,http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001,https://founder-hq.vercel.app")
allowed_origins = [origin.strip() for origin in allowed_origins_str.split(",") if origin.strip()]

if is_prod:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex="https?://.*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

# Include Auth API
for prefix in ["/server/api/v1", "/api/v1"]:
    app.include_router(auth_router, prefix=prefix)

@app.get("/")
def root():
    return {
        "service": "FounderHQ Core & Auth Service",
        "status": "online",
        "database": "PostgreSQL",
        "docs": "/docs"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8001, reload=True)
