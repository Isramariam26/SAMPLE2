from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, Cookie, Header
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import httpx
from pathlib import Path
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"
SESSION_DURATION_DAYS = 7

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# --- Models ---
class SessionRequest(BaseModel):
    session_id: str


class UserOut(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None


class RegisterRequest(BaseModel):
    username: str
    password: str


# --- Helpers ---
async def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
) -> Optional[dict]:
    """Return user dict or None. Cookie takes precedence, then Authorization: Bearer."""
    token = session_token
    if not token and authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
    if not token:
        return None

    session_doc = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session_doc:
        return None

    expires_at = session_doc.get("expires_at")
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at and expires_at < datetime.now(timezone.utc):
        return None

    user_doc = await db.users.find_one({"user_id": session_doc["user_id"]}, {"_id": 0})
    return user_doc


# --- Routes ---
@api_router.get("/")
async def root():
    return {"message": "Nearby API is live"}


@api_router.post("/auth/session")
async def create_session(payload: SessionRequest, response: Response):
    """Exchange session_id (from Emergent OAuth redirect) for a persistent session_token."""
    async with httpx.AsyncClient(timeout=15.0) as http:
        try:
            r = await http.get(
                EMERGENT_SESSION_URL,
                headers={"X-Session-ID": payload.session_id},
            )
        except httpx.HTTPError as e:
            raise HTTPException(status_code=502, detail=f"Auth provider unreachable: {e}")

    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid or expired session_id")

    data = r.json()
    email = data.get("email")
    name = data.get("name")
    picture = data.get("picture")
    session_token = data.get("session_token")
    if not email or not session_token:
        raise HTTPException(status_code=502, detail="Auth provider returned incomplete data")

    # Upsert user
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"name": name, "picture": picture, "last_login_at": datetime.now(timezone.utc).isoformat()}},
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id,
            "email": email,
            "name": name,
            "picture": picture,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "last_login_at": datetime.now(timezone.utc).isoformat(),
        })

    # Store session
    expires_at = datetime.now(timezone.utc) + timedelta(days=SESSION_DURATION_DAYS)
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc),
    })

    # Set httpOnly cookie
    response.set_cookie(
        key="session_token",
        value=session_token,
        max_age=SESSION_DURATION_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=True,
        samesite="none",
        path="/",
    )

    return {
        "user": {"user_id": user_id, "email": email, "name": name, "picture": picture},
    }


@api_router.get("/auth/me")
async def get_me(request: Request, authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None)):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "picture": user.get("picture"),
    }


@api_router.post("/auth/logout")
async def logout(response: Response, authorization: Optional[str] = Header(default=None), session_token: Optional[str] = Cookie(default=None)):
    token = session_token
    if not token and authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
    if token:
        await db.user_sessions.delete_many({"session_token": token})
    response.delete_cookie("session_token", path="/", samesite="none", secure=True)
    return {"ok": True}


@api_router.post("/auth/register")
async def register(payload: RegisterRequest):
    """Legacy signup endpoint. Nearby uses Google Sign-In (Emergent-managed).
    This route returns proper JSON (never HTML) so the frontend never chokes
    on `<!DOCTYPE ` when parsing the response.
    """
    raise HTTPException(
        status_code=410,
        detail="Username/password signup is disabled. Use Google sign-in via /api/auth/session.",
    )


# Nearby discovery feed (public placeholder data)
@api_router.get("/discover")
async def discover():
    return {
        "spots": [
            {
                "id": "spot-1",
                "name": "Slow Rise Cafe",
                "distance_m": 220,
                "tag": "Coffee",
                "image": "https://images.unsplash.com/photo-1516197370049-569c4eaba1d6?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
            },
            {
                "id": "spot-2",
                "name": "The Long Table",
                "distance_m": 540,
                "tag": "Dinner",
                "image": "https://images.unsplash.com/photo-1672305330907-8092be9161ea?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
            },
            {
                "id": "spot-3",
                "name": "Kite Park",
                "distance_m": 780,
                "tag": "Outdoors",
                "image": "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
            },
            {
                "id": "spot-4",
                "name": "Neon Records",
                "distance_m": 1100,
                "tag": "Vinyl shop",
                "image": "https://images.unsplash.com/photo-1461360370896-922624d12aa1?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
            },
        ]
    }


# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
