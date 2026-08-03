from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, Cookie, Header, Depends, Query
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import math
import logging
import uuid
import httpx
from pathlib import Path
from pydantic import BaseModel
from typing import Optional, List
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


# --- Spots data (Vienna coordinates for a coherent map) ---
BASE_LAT = 48.2082
BASE_LNG = 16.3738

SPOTS = [
    {
        "id": "spot-1",
        "name": "Slow Rise Cafe",
        "lat": 48.2095,
        "lng": 16.3702,
        "tag": "Coffee",
        "image": "https://images.unsplash.com/photo-1516197370049-569c4eaba1d6?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
        "blurb": "Sourdough croissants, oat lattes, and 90s hip-hop on wax. Sunlit window seat is worth the walk.",
        "seed_visitors": [
            {"name": "Amelia", "picture": "https://i.pravatar.cc/64?img=47"},
            {"name": "Jordan", "picture": "https://i.pravatar.cc/64?img=12"},
            {"name": "Riya",   "picture": "https://i.pravatar.cc/64?img=32"},
        ],
    },
    {
        "id": "spot-2",
        "name": "The Long Table",
        "lat": 48.2064,
        "lng": 16.3782,
        "tag": "Dinner",
        "image": "https://images.unsplash.com/photo-1672305330907-8092be9161ea?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
        "blurb": "One communal table, one changing menu, one very good natural wine list.",
        "seed_visitors": [
            {"name": "Kai",   "picture": "https://i.pravatar.cc/64?img=15"},
            {"name": "Noor",  "picture": "https://i.pravatar.cc/64?img=25"},
        ],
    },
    {
        "id": "spot-3",
        "name": "Kite Park",
        "lat": 48.2131,
        "lng": 16.3651,
        "tag": "Outdoors",
        "image": "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
        "blurb": "Big lawn, small hill, endless sky. Bring a kite or borrow one from the shed by the gate.",
        "seed_visitors": [
            {"name": "Theo",  "picture": "https://i.pravatar.cc/64?img=8"},
            {"name": "Priya", "picture": "https://i.pravatar.cc/64?img=44"},
            {"name": "Sam",   "picture": "https://i.pravatar.cc/64?img=19"},
            {"name": "Lila",  "picture": "https://i.pravatar.cc/64?img=38"},
        ],
    },
    {
        "id": "spot-4",
        "name": "Neon Records",
        "lat": 48.2035,
        "lng": 16.3822,
        "tag": "Vinyl shop",
        "image": "https://images.unsplash.com/photo-1461360370896-922624d12aa1?crop=entropy&cs=srgb&fm=jpg&w=800&q=80",
        "blurb": "Deep crates of soul and disco. The owner will absolutely play the record for you first.",
        "seed_visitors": [
            {"name": "Mira",  "picture": "https://i.pravatar.cc/64?img=5"},
        ],
    },
]

SPOTS_BY_ID = {s["id"]: s for s in SPOTS}


def haversine_m(lat1, lng1, lat2, lng2):
    R = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlmb / 2) ** 2
    return int(2 * R * math.asin(math.sqrt(a)))


async def visitors_for(spot_id: str, exclude_user_id: Optional[str] = None, limit: int = 4):
    """Return recent visitors for a spot: real check-ins first, then seeded mock friends."""
    seed = list(SPOTS_BY_ID.get(spot_id, {}).get("seed_visitors", []))
    real = []
    cursor = db.spot_checkins.find({"spot_id": spot_id}, {"_id": 0}).sort("created_at", -1).limit(limit * 2)
    async for c in cursor:
        if exclude_user_id and c.get("user_id") == exclude_user_id:
            continue
        real.append({"name": c.get("name") or "Someone", "picture": c.get("picture")})
    combined = real + seed
    # Deduplicate by name
    seen, out = set(), []
    for v in combined:
        if v["name"] in seen:
            continue
        seen.add(v["name"])
        out.append(v)
        if len(out) >= limit:
            break
    return out


def serialize_spot(s: dict, user_lat: Optional[float], user_lng: Optional[float]) -> dict:
    lat, lng = s["lat"], s["lng"]
    ref_lat = user_lat if user_lat is not None else BASE_LAT
    ref_lng = user_lng if user_lng is not None else BASE_LNG
    return {
        "id": s["id"],
        "name": s["name"],
        "tag": s["tag"],
        "image": s["image"],
        "blurb": s["blurb"],
        "lat": lat,
        "lng": lng,
        "distance_m": haversine_m(ref_lat, ref_lng, lat, lng),
    }


# --- Nearby discovery feed ---
@api_router.get("/discover")
async def discover(
    lat: Optional[float] = Query(default=None),
    lng: Optional[float] = Query(default=None),
    request: Request = None,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token) if request else None
    saved_ids = set()
    if user:
        async for row in db.saved_spots.find({"user_id": user["user_id"]}, {"_id": 0, "spot_id": 1}):
            saved_ids.add(row["spot_id"])

    spots_out = []
    for s in SPOTS:
        payload = serialize_spot(s, lat, lng)
        payload["visitors"] = await visitors_for(s["id"], exclude_user_id=(user or {}).get("user_id"))
        payload["saved"] = s["id"] in saved_ids
        spots_out.append(payload)

    spots_out.sort(key=lambda x: x["distance_m"])
    return {"spots": spots_out, "origin": {"lat": lat or BASE_LAT, "lng": lng or BASE_LNG, "using_user_location": lat is not None and lng is not None}}


@api_router.get("/spots/{spot_id}")
async def get_spot(spot_id: str, lat: Optional[float] = None, lng: Optional[float] = None):
    """Public spot detail — used by share links, no auth required."""
    s = SPOTS_BY_ID.get(spot_id)
    if not s:
        raise HTTPException(status_code=404, detail="Spot not found")
    payload = serialize_spot(s, lat, lng)
    payload["visitors"] = await visitors_for(spot_id)
    return payload


# --- Save / unsave ---
@api_router.post("/spots/{spot_id}/save")
async def save_spot(
    spot_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if spot_id not in SPOTS_BY_ID:
        raise HTTPException(status_code=404, detail="Spot not found")
    await db.saved_spots.update_one(
        {"user_id": user["user_id"], "spot_id": spot_id},
        {"$set": {"user_id": user["user_id"], "spot_id": spot_id, "saved_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return {"saved": True, "spot_id": spot_id}


@api_router.delete("/spots/{spot_id}/save")
async def unsave_spot(
    spot_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    await db.saved_spots.delete_many({"user_id": user["user_id"], "spot_id": spot_id})
    return {"saved": False, "spot_id": spot_id}


@api_router.get("/spots/saved/list")
async def list_saved(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    saved = []
    async for row in db.saved_spots.find({"user_id": user["user_id"]}, {"_id": 0}).sort("saved_at", -1):
        s = SPOTS_BY_ID.get(row["spot_id"])
        if not s:
            continue
        payload = serialize_spot(s, None, None)
        payload["saved"] = True
        payload["visitors"] = await visitors_for(s["id"], exclude_user_id=user["user_id"])
        saved.append(payload)
    return {"spots": saved}


# --- Check-in (Friend Pins) ---
@api_router.post("/spots/{spot_id}/checkin")
async def checkin_spot(
    spot_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if spot_id not in SPOTS_BY_ID:
        raise HTTPException(status_code=404, detail="Spot not found")
    await db.spot_checkins.insert_one({
        "user_id": user["user_id"],
        "name": user.get("name") or "Someone",
        "picture": user.get("picture"),
        "spot_id": spot_id,
        "created_at": datetime.now(timezone.utc),
    })
    return {"checked_in": True, "spot_id": spot_id}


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
