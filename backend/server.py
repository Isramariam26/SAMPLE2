from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, Cookie, Header, Depends, Query, UploadFile, File, Form
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import math
import logging
import uuid
import httpx
import requests
from pathlib import Path
from pydantic import BaseModel, Field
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

# --- Object storage (Emergent) ---
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = os.environ.get("APP_NAME", "nearby")
_storage_key: Optional[str] = None


def init_storage() -> Optional[str]:
    global _storage_key
    if _storage_key:
        return _storage_key
    if not EMERGENT_KEY:
        return None
    try:
        r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
        r.raise_for_status()
        _storage_key = r.json()["storage_key"]
        return _storage_key
    except Exception as e:
        logging.getLogger(__name__).error(f"Storage init failed: {e}")
        return None


def put_object(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    if not key:
        raise HTTPException(status_code=503, detail="Object storage is not configured")
    r = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data,
        timeout=120,
    )
    if r.status_code == 403:
        # storage_key expired — reset and retry once
        globals()["_storage_key"] = None
        key = init_storage()
        r = requests.put(
            f"{STORAGE_URL}/objects/{path}",
            headers={"X-Storage-Key": key, "Content-Type": content_type},
            data=data,
            timeout=120,
        )
    r.raise_for_status()
    return r.json()


def get_object(path: str):
    key = init_storage()
    if not key:
        raise HTTPException(status_code=503, detail="Object storage is not configured")
    r = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key},
        timeout=60,
    )
    if r.status_code == 404:
        raise HTTPException(status_code=404, detail="File not found")
    r.raise_for_status()
    return r.content, r.headers.get("Content-Type", "application/octet-stream")


# Create the main app without a prefix
app = FastAPI()


@app.on_event("startup")
async def _startup():
    try:
        init_storage()
    except Exception as e:
        logging.getLogger(__name__).warning(f"Storage init at startup skipped: {e}")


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


async def load_user_spots() -> List[dict]:
    """Fetch user-created spots from Mongo, normalized to the same shape as seed SPOTS."""
    out = []
    async for s in db.user_spots.find({}, {"_id": 0}).sort("created_at", -1):
        out.append({
            "id": s["id"],
            "name": s["name"],
            "lat": s["lat"],
            "lng": s["lng"],
            "tag": s.get("tag", "Spot"),
            "image": s["image"],  # relative /api/files/... or full URL
            "blurb": s.get("blurb", ""),
            "seed_visitors": [],
            "created_by": s.get("created_by"),
            "created_by_name": s.get("created_by_name"),
        })
    return out


async def get_spot_by_id(spot_id: str) -> Optional[dict]:
    if spot_id in SPOTS_BY_ID:
        return SPOTS_BY_ID[spot_id]
    s = await db.user_spots.find_one({"id": spot_id}, {"_id": 0})
    if not s:
        return None
    return {
        "id": s["id"],
        "name": s["name"],
        "lat": s["lat"],
        "lng": s["lng"],
        "tag": s.get("tag", "Spot"),
        "image": s["image"],
        "blurb": s.get("blurb", ""),
        "seed_visitors": [],
        "created_by": s.get("created_by"),
        "created_by_name": s.get("created_by_name"),
    }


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


async def ratings_for(spot_id: str, user_id: Optional[str] = None):
    """Return {avg, count, my_rating} for a spot."""
    pipeline = [
        {"$match": {"spot_id": spot_id}},
        {"$group": {"_id": "$spot_id", "avg": {"$avg": "$stars"}, "count": {"$sum": 1}}},
    ]
    agg = await db.ratings.aggregate(pipeline).to_list(length=1)
    stats = agg[0] if agg else {"avg": 0, "count": 0}
    my = None
    if user_id:
        doc = await db.ratings.find_one({"spot_id": spot_id, "user_id": user_id}, {"_id": 0, "stars": 1})
        if doc:
            my = doc["stars"]
    return {
        "avg": round(stats["avg"], 2) if stats.get("count") else 0.0,
        "count": stats.get("count", 0),
        "my_rating": my,
    }


async def has_checked_in(user_id: str, spot_id: str) -> bool:
    doc = await db.spot_checkins.find_one({"user_id": user_id, "spot_id": spot_id}, {"_id": 1})
    return doc is not None


def serialize_spot(s: dict, user_lat: Optional[float], user_lng: Optional[float]) -> dict:
    lat, lng = s["lat"], s["lng"]
    ref_lat = user_lat if user_lat is not None else BASE_LAT
    ref_lng = user_lng if user_lng is not None else BASE_LNG
    return {
        "id": s["id"],
        "name": s["name"],
        "tag": s["tag"],
        "image": s["image"],
        "blurb": s.get("blurb", ""),
        "lat": lat,
        "lng": lng,
        "distance_m": haversine_m(ref_lat, ref_lng, lat, lng),
        "created_by_name": s.get("created_by_name"),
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
    user_id = (user or {}).get("user_id")

    saved_ids = set()
    checkin_ids = set()
    if user_id:
        async for row in db.saved_spots.find({"user_id": user_id}, {"_id": 0, "spot_id": 1}):
            saved_ids.add(row["spot_id"])
        async for row in db.spot_checkins.find({"user_id": user_id}, {"_id": 0, "spot_id": 1}):
            checkin_ids.add(row["spot_id"])

    all_spots = SPOTS + await load_user_spots()

    spots_out = []
    for s in all_spots:
        payload = serialize_spot(s, lat, lng)
        payload["visitors"] = await visitors_for(s["id"], exclude_user_id=user_id)
        payload["saved"] = s["id"] in saved_ids
        payload["has_checked_in"] = s["id"] in checkin_ids
        payload["rating"] = await ratings_for(s["id"], user_id)
        spots_out.append(payload)

    spots_out.sort(key=lambda x: x["distance_m"])
    return {
        "spots": spots_out,
        "origin": {"lat": lat or BASE_LAT, "lng": lng or BASE_LNG, "using_user_location": lat is not None and lng is not None},
    }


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
        s = await get_spot_by_id(row["spot_id"])
        if not s:
            continue
        payload = serialize_spot(s, None, None)
        payload["saved"] = True
        payload["visitors"] = await visitors_for(s["id"], exclude_user_id=user["user_id"])
        payload["has_checked_in"] = await has_checked_in(user["user_id"], s["id"])
        payload["rating"] = await ratings_for(s["id"], user["user_id"])
        saved.append(payload)
    return {"spots": saved}


@api_router.get("/spots/{spot_id}")
async def get_spot(
    spot_id: str,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    request: Request = None,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    """Public spot detail — used by share links, no auth required."""
    s = await get_spot_by_id(spot_id)
    if not s:
        raise HTTPException(status_code=404, detail="Spot not found")
    user = await get_current_user(request, authorization, session_token) if request else None
    user_id = (user or {}).get("user_id")
    payload = serialize_spot(s, lat, lng)
    payload["visitors"] = await visitors_for(spot_id)
    payload["rating"] = await ratings_for(spot_id, user_id)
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
    s = await get_spot_by_id(spot_id)
    if not s:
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
    s = await get_spot_by_id(spot_id)
    if not s:
        raise HTTPException(status_code=404, detail="Spot not found")
    await db.spot_checkins.insert_one({
        "user_id": user["user_id"],
        "name": user.get("name") or "Someone",
        "picture": user.get("picture"),
        "spot_id": spot_id,
        "created_at": datetime.now(timezone.utc),
    })
    return {"checked_in": True, "spot_id": spot_id}


# --- Ratings ---
class RatingRequest(BaseModel):
    stars: int = Field(ge=1, le=5)


@api_router.post("/spots/{spot_id}/rate")
async def rate_spot(
    spot_id: str,
    payload: RatingRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    s = await get_spot_by_id(spot_id)
    if not s:
        raise HTTPException(status_code=404, detail="Spot not found")
    if not await has_checked_in(user["user_id"], spot_id):
        raise HTTPException(status_code=403, detail="Check in first to rate this spot")
    await db.ratings.update_one(
        {"user_id": user["user_id"], "spot_id": spot_id},
        {"$set": {
            "user_id": user["user_id"],
            "spot_id": spot_id,
            "stars": payload.stars,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }},
        upsert=True,
    )
    stats = await ratings_for(spot_id, user["user_id"])
    return {"ok": True, "rating": stats}


# --- Add Your Spot: image upload + create ---
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


@api_router.post("/spots/upload-image")
async def upload_spot_image(
    request: Request,
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    ctype = (file.content_type or "").lower()
    if ctype not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=415, detail=f"Unsupported image type: {ctype}")
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image is larger than 5 MB")
    ext = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[ctype]
    path = f"{APP_NAME}/spots/{user['user_id']}/{uuid.uuid4().hex}.{ext}"
    result = put_object(path, data, ctype)
    # Record file for soft-delete + reverse lookup
    await db.uploads.insert_one({
        "storage_path": result["path"],
        "user_id": user["user_id"],
        "content_type": ctype,
        "size": result.get("size", len(data)),
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    # Return a relative API URL that the frontend can prefix with REACT_APP_BACKEND_URL
    return {"path": result["path"], "url": f"/api/files/{result['path']}"}


class CreateSpotRequest(BaseModel):
    name: str
    tag: str = "Spot"
    lat: float
    lng: float
    blurb: str = ""
    image: str  # relative /api/files/... or full URL


@api_router.post("/spots")
async def create_spot(
    payload: CreateSpotRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    session_token: Optional[str] = Cookie(default=None),
):
    user = await get_current_user(request, authorization, session_token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Name is required")
    if not payload.image:
        raise HTTPException(status_code=422, detail="Image is required")
    spot_id = f"spot_{uuid.uuid4().hex[:10]}"
    doc = {
        "id": spot_id,
        "name": name[:80],
        "tag": (payload.tag or "Spot")[:40],
        "lat": payload.lat,
        "lng": payload.lng,
        "blurb": (payload.blurb or "")[:400],
        "image": payload.image,
        "created_by": user["user_id"],
        "created_by_name": user.get("name") or "Someone",
        "created_at": datetime.now(timezone.utc),
    }
    await db.user_spots.insert_one(doc)
    s = await get_spot_by_id(spot_id)
    out = serialize_spot(s, None, None)
    out["visitors"] = []
    out["saved"] = False
    out["has_checked_in"] = False
    out["rating"] = {"avg": 0.0, "count": 0, "my_rating": None}
    return out


@api_router.get("/files/{path:path}")
async def serve_file(path: str):
    """Public file serve — spots' images are public discovery data."""
    record = await db.uploads.find_one({"storage_path": path, "is_deleted": False}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=404, detail="File not found")
    data, ctype = get_object(path)
    return Response(content=data, media_type=record.get("content_type") or ctype, headers={"Cache-Control": "public, max-age=86400"})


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
