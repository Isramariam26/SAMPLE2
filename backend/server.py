from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header, Query, Request
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import math
import uuid
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
from datetime import datetime, timedelta, timezone
import jwt
from passlib.context import CryptContext
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALGO = "HS256"
JWT_EXPIRE_DAYS = int(os.environ.get('JWT_EXPIRE_DAYS', '30'))
ADMIN_KEY = os.environ.get('ADMIN_KEY', 'nearby-admin-dev-key-change-me')

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

limiter = Limiter(key_func=get_remote_address)

app = FastAPI()
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ============ Models ============

class RegisterInput(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=6, max_length=128)
    display_name: Optional[str] = None


class LoginInput(BaseModel):
    username: str
    password: str


class UserPublic(BaseModel):
    id: str
    username: str
    display_name: str
    avatar_base64: Optional[str] = None


class ProfileUpdate(BaseModel):
    display_name: Optional[str] = None
    avatar_base64: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class PostCreate(BaseModel):
    image_base64: str
    caption: Optional[str] = ""
    lat: float
    lon: float
    privacy: Literal["public_nearby", "friends_only", "just_me"]
    duration_hours: Literal[1, 4, 12, 24]


class PostPublic(BaseModel):
    id: str
    user_id: str
    username: str
    display_name: str
    avatar_base64: Optional[str] = None
    image_base64: str
    caption: str
    lat: float
    lon: float
    privacy: str
    created_at: str
    expires_at: str
    distance_m: float
    is_mine: bool


class FriendPublic(BaseModel):
    id: str
    username: str
    display_name: str
    avatar_base64: Optional[str] = None
    friends_since: str


class FeaturedCreate(BaseModel):
    sponsor_name: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=120)
    image_base64: str
    cta_label: Optional[str] = "Learn more"
    cta_url: Optional[str] = None
    active: bool = True


class FeaturedPublic(BaseModel):
    id: str
    sponsor_name: str
    title: str
    image_base64: str
    cta_label: str
    cta_url: Optional[str] = None
    active: bool


# ============ Helpers ============

def hash_password(p: str) -> str:
    return pwd_context.hash(p)


def verify_password(p: str, h: str) -> bool:
    try:
        return pwd_context.verify(p, h)
    except Exception:
        return False


def make_token(user_id: str, username: str) -> str:
    now = datetime.now(timezone.utc)
    claims = {
        "sub": user_id,
        "username": username,
        "iat": now,
        "exp": now + timedelta(days=JWT_EXPIRE_DAYS),
    }
    return jwt.encode(claims, JWT_SECRET, algorithm=JWT_ALGO)


async def current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = authorization[7:].strip()
    try:
        claims = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": claims.get("sub")}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def to_user_public(u: dict) -> dict:
    return {
        "id": u["id"],
        "username": u["username"],
        "display_name": u.get("display_name") or u["username"],
        "avatar_base64": u.get("avatar_base64"),
    }


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
    return R * c


# ============ Routes ============

@api_router.get("/")
async def root():
    return {"message": "Nearby API"}


@api_router.post("/auth/register", response_model=TokenResponse)
@limiter.limit("5/minute")
async def register(request: Request, body: RegisterInput):
    username = body.username.lower().strip()
    existing = await db.users.find_one({"username": username})
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken")
    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id,
        "username": username,
        "display_name": body.display_name or username,
        "password_hash": hash_password(body.password),
        "avatar_base64": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(doc)
    token = make_token(user_id, username)
    return {"access_token": token, "token_type": "bearer", "user": to_user_public(doc)}


@api_router.post("/auth/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(request: Request, body: LoginInput):
    username = body.username.lower().strip()
    user = await db.users.find_one({"username": username}, {"_id": 0})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    token = make_token(user["id"], user["username"])
    return {"access_token": token, "token_type": "bearer", "user": to_user_public(user)}


@api_router.get("/auth/me", response_model=UserPublic)
async def me(user: dict = Depends(current_user)):
    return to_user_public(user)


@api_router.put("/profile", response_model=UserPublic)
async def update_profile(body: ProfileUpdate, user: dict = Depends(current_user)):
    update = {}
    if body.display_name is not None:
        update["display_name"] = body.display_name.strip()[:64]
    if body.avatar_base64 is not None:
        update["avatar_base64"] = body.avatar_base64
    if update:
        await db.users.update_one({"id": user["id"]}, {"$set": update})
    fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return to_user_public(fresh)


# ---- Posts ----

@api_router.post("/posts", response_model=PostPublic)
async def create_post(body: PostCreate, user: dict = Depends(current_user)):
    post_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(hours=body.duration_hours)
    doc = {
        "id": post_id,
        "user_id": user["id"],
        "image_base64": body.image_base64,
        "caption": (body.caption or "").strip()[:280],
        "lat": body.lat,
        "lon": body.lon,
        "location": {"type": "Point", "coordinates": [body.lon, body.lat]},
        "privacy": body.privacy,
        "created_at": now.isoformat(),
        "expires_at": expires_at.isoformat(),
    }
    await db.posts.insert_one(doc)
    return {
        "id": post_id,
        "user_id": user["id"],
        "username": user["username"],
        "display_name": user.get("display_name") or user["username"],
        "avatar_base64": user.get("avatar_base64"),
        "image_base64": body.image_base64,
        "caption": doc["caption"],
        "lat": body.lat,
        "lon": body.lon,
        "privacy": body.privacy,
        "created_at": doc["created_at"],
        "expires_at": doc["expires_at"],
        "distance_m": 0.0,
        "is_mine": True,
    }


@api_router.get("/posts/nearby", response_model=List[PostPublic])
async def nearby(
    lat: float = Query(...),
    lon: float = Query(...),
    radius_m: int = Query(500),
    user: dict = Depends(current_user),
):
    now_iso = datetime.now(timezone.utc).isoformat()
    # Fetch friend IDs
    friend_ids = await db.friendships.distinct("friend_id", {"user_id": user["id"]})
    friend_id_set = set(friend_ids)

    # Fetch non-expired posts
    cursor = db.posts.find({"expires_at": {"$gt": now_iso}}, {"_id": 0})
    posts = await cursor.to_list(length=5000)

    # Filter by radius & privacy
    results = []
    user_cache = {}
    for p in posts:
        dist = haversine_m(lat, lon, p["lat"], p["lon"])
        is_mine = p["user_id"] == user["id"]
        is_friend = p["user_id"] in friend_id_set
        # Privacy filter
        privacy = p["privacy"]
        if privacy == "just_me" and not is_mine:
            continue
        if privacy == "friends_only" and not (is_mine or is_friend):
            continue
        if privacy == "public_nearby" and dist > radius_m and not is_mine:
            continue
        # Also apply radius to friends_only unless mine
        if privacy == "friends_only" and not is_mine and dist > radius_m:
            continue

        # Load user info
        if p["user_id"] not in user_cache:
            u = await db.users.find_one({"id": p["user_id"]}, {"_id": 0, "password_hash": 0})
            user_cache[p["user_id"]] = u or {}
        u = user_cache[p["user_id"]]

        results.append({
            "id": p["id"],
            "user_id": p["user_id"],
            "username": u.get("username", "unknown"),
            "display_name": u.get("display_name") or u.get("username", "unknown"),
            "avatar_base64": u.get("avatar_base64"),
            "image_base64": p["image_base64"],
            "caption": p.get("caption", ""),
            "lat": p["lat"],
            "lon": p["lon"],
            "privacy": p["privacy"],
            "created_at": p["created_at"],
            "expires_at": p["expires_at"],
            "distance_m": round(dist, 1),
            "is_mine": is_mine,
        })

    results.sort(key=lambda r: r["created_at"], reverse=True)
    return results


@api_router.get("/posts/mine", response_model=List[PostPublic])
async def my_posts(user: dict = Depends(current_user)):
    now_iso = datetime.now(timezone.utc).isoformat()
    cursor = db.posts.find(
        {"user_id": user["id"], "expires_at": {"$gt": now_iso}},
        {"_id": 0}
    ).sort("created_at", -1)
    posts = await cursor.to_list(length=200)
    results = []
    for p in posts:
        results.append({
            "id": p["id"],
            "user_id": p["user_id"],
            "username": user["username"],
            "display_name": user.get("display_name") or user["username"],
            "avatar_base64": user.get("avatar_base64"),
            "image_base64": p["image_base64"],
            "caption": p.get("caption", ""),
            "lat": p["lat"],
            "lon": p["lon"],
            "privacy": p["privacy"],
            "created_at": p["created_at"],
            "expires_at": p["expires_at"],
            "distance_m": 0.0,
            "is_mine": True,
        })
    return results


@api_router.delete("/posts/{post_id}")
async def delete_post(post_id: str, user: dict = Depends(current_user)):
    result = await db.posts.delete_one({"id": post_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Post not found")
    return {"ok": True}


# ---- Friends ----

@api_router.get("/users/search", response_model=List[UserPublic])
async def search_users(q: str = Query(..., min_length=1), user: dict = Depends(current_user)):
    q_clean = q.strip().lower()
    cursor = db.users.find(
        {
            "$or": [
                {"username": {"$regex": q_clean, "$options": "i"}},
                {"display_name": {"$regex": q_clean, "$options": "i"}},
            ],
            "id": {"$ne": user["id"]},
        },
        {"_id": 0, "password_hash": 0},
    ).limit(20)
    users = await cursor.to_list(length=20)
    return [to_user_public(u) for u in users]


@api_router.get("/friends", response_model=List[FriendPublic])
async def get_friends(user: dict = Depends(current_user)):
    cursor = db.friendships.find({"user_id": user["id"]}, {"_id": 0})
    edges = await cursor.to_list(length=500)
    results = []
    for e in edges:
        friend = await db.users.find_one(
            {"id": e["friend_id"]},
            {"_id": 0, "password_hash": 0},
        )
        if friend:
            results.append({
                "id": friend["id"],
                "username": friend["username"],
                "display_name": friend.get("display_name") or friend["username"],
                "avatar_base64": friend.get("avatar_base64"),
                "friends_since": e.get("created_at", ""),
            })
    return results


@api_router.post("/friends/{friend_id}")
async def add_friend(friend_id: str, user: dict = Depends(current_user)):
    if friend_id == user["id"]:
        raise HTTPException(status_code=400, detail="Cannot add yourself")
    friend = await db.users.find_one({"id": friend_id}, {"_id": 0, "password_hash": 0})
    if not friend:
        raise HTTPException(status_code=404, detail="User not found")
    now_iso = datetime.now(timezone.utc).isoformat()
    # Mutual add (bidirectional)
    await db.friendships.update_one(
        {"user_id": user["id"], "friend_id": friend_id},
        {"$setOnInsert": {"user_id": user["id"], "friend_id": friend_id, "created_at": now_iso}},
        upsert=True,
    )
    await db.friendships.update_one(
        {"user_id": friend_id, "friend_id": user["id"]},
        {"$setOnInsert": {"user_id": friend_id, "friend_id": user["id"], "created_at": now_iso}},
        upsert=True,
    )
    return {"ok": True}


@api_router.delete("/friends/{friend_id}")
async def remove_friend(friend_id: str, user: dict = Depends(current_user)):
    await db.friendships.delete_one({"user_id": user["id"], "friend_id": friend_id})
    await db.friendships.delete_one({"user_id": friend_id, "friend_id": user["id"]})
    return {"ok": True}


# ---- Featured / Sponsored ----

def require_admin(x_admin_key: Optional[str] = Header(default=None)) -> bool:
    if not x_admin_key or x_admin_key != ADMIN_KEY:
        raise HTTPException(status_code=403, detail="Admin key required")
    return True


def to_featured_public(f: dict) -> dict:
    return {
        "id": f["id"],
        "sponsor_name": f["sponsor_name"],
        "title": f["title"],
        "image_base64": f["image_base64"],
        "cta_label": f.get("cta_label") or "Learn more",
        "cta_url": f.get("cta_url"),
        "active": f.get("active", True),
    }


@api_router.get("/featured/active", response_model=Optional[FeaturedPublic])
async def active_featured():
    """Public: one active featured/sponsored post to render at top of the feed."""
    doc = await db.featured_posts.find_one({"active": True}, {"_id": 0})
    if not doc:
        return None
    return to_featured_public(doc)


@api_router.post("/admin/featured", response_model=FeaturedPublic, dependencies=[Depends(require_admin)])
async def create_featured(body: FeaturedCreate):
    fid = str(uuid.uuid4())
    doc = {
        "id": fid,
        "sponsor_name": body.sponsor_name.strip(),
        "title": body.title.strip(),
        "image_base64": body.image_base64,
        "cta_label": (body.cta_label or "Learn more").strip()[:32],
        "cta_url": (body.cta_url or "").strip() or None,
        "active": bool(body.active),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.featured_posts.insert_one(doc)
    return to_featured_public(doc)


@api_router.get("/admin/featured", response_model=List[FeaturedPublic], dependencies=[Depends(require_admin)])
async def list_featured():
    cursor = db.featured_posts.find({}, {"_id": 0}).sort("created_at", -1)
    docs = await cursor.to_list(length=200)
    return [to_featured_public(d) for d in docs]


@api_router.delete("/admin/featured/{featured_id}", dependencies=[Depends(require_admin)])
async def delete_featured(featured_id: str):
    result = await db.featured_posts.delete_one({"id": featured_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Not found")
    return {"ok": True}


# Include the router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    await db.users.create_index("username", unique=True)
    await db.users.create_index("id", unique=True)
    await db.posts.create_index("expires_at")
    await db.posts.create_index("user_id")
    await db.posts.create_index([("location", "2dsphere")])
    await db.friendships.create_index([("user_id", 1), ("friend_id", 1)], unique=True)
    await db.featured_posts.create_index("active")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
