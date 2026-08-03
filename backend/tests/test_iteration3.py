"""Iteration 3 backend tests: ratings, image upload, create spot, file serve."""
import io
import os
import uuid
import struct
import zlib
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).parent.parent / ".env")

BASE_URL = None
fe_env = Path("/app/frontend/.env")
for line in fe_env.read_text().splitlines():
    if line.startswith("REACT_APP_BACKEND_URL="):
        BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
        break

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]


def _make_png(width=2, height=2):
    """Return raw bytes for a valid tiny PNG."""
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data
                + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)  # 8-bit RGB
    raw = b""
    for _ in range(height):
        raw += b"\x00" + b"\xff\x00\x00" * width  # filter byte + red pixels
    idat = zlib.compress(raw)
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


@pytest.fixture(scope="session")
def db():
    c = MongoClient(MONGO_URL)
    yield c[DB_NAME]
    c.close()


@pytest.fixture(scope="function")
def seeded_session(db):
    user_id = f"test-user-{uuid.uuid4().hex[:8]}"
    token = f"TEST_i3_{uuid.uuid4().hex}"
    email = f"i3.{uuid.uuid4().hex[:6]}@example.com"
    db.users.insert_one({
        "user_id": user_id, "email": email, "name": "Iter3 User",
        "picture": "https://via.placeholder.com/150",
        "created_at": datetime.now(timezone.utc),
    })
    db.user_sessions.insert_one({
        "user_id": user_id, "session_token": token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
        "created_at": datetime.now(timezone.utc),
    })
    yield {"user_id": user_id, "session_token": token, "email": email}
    # Cleanup
    db.users.delete_one({"user_id": user_id})
    db.user_sessions.delete_many({"session_token": token})
    db.ratings.delete_many({"user_id": user_id})
    db.spot_checkins.delete_many({"user_id": user_id})
    db.saved_spots.delete_many({"user_id": user_id})
    for u in db.uploads.find({"user_id": user_id}, {"storage_path": 1, "_id": 0}):
        pass
    db.uploads.delete_many({"user_id": user_id})
    db.user_spots.delete_many({"created_by": user_id})


# ---------- Discover rating fields ----------
class TestDiscoverRatings:
    def test_defaults_unauth(self):
        r = requests.get(f"{BASE_URL}/api/discover")
        assert r.status_code == 200
        for s in r.json()["spots"]:
            assert "rating" in s and "has_checked_in" in s
            assert s["has_checked_in"] is False
            rating = s["rating"]
            assert rating["my_rating"] is None
            # defaults are 0 for unrated spots
            if rating["count"] == 0:
                assert rating["avg"] == 0 or rating["avg"] == 0.0


# ---------- Rate endpoint negative & gate ----------
class TestRateEndpoint:
    def test_rate_without_auth_401(self):
        r = requests.post(f"{BASE_URL}/api/spots/spot-1/rate", json={"stars": 5})
        assert r.status_code == 401
        assert "application/json" in r.headers.get("content-type", "")

    def test_rate_without_checkin_403(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        r = requests.post(f"{BASE_URL}/api/spots/spot-1/rate", headers=h, json={"stars": 5})
        assert r.status_code == 403
        body = r.json()
        assert "detail" in body
        assert "Check in first" in body["detail"]

    def test_rate_validation_bounds(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        r0 = requests.post(f"{BASE_URL}/api/spots/spot-1/rate", headers=h, json={"stars": 0})
        assert r0.status_code == 422
        r6 = requests.post(f"{BASE_URL}/api/spots/spot-1/rate", headers=h, json={"stars": 6})
        assert r6.status_code == 422

    def test_rate_happy_path_and_reupsert(self, seeded_session, db):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        # Check in first
        rc = requests.post(f"{BASE_URL}/api/spots/spot-1/checkin", headers=h)
        assert rc.status_code == 200

        # Ensure no prior rating from this user (isolate avg by cleaning globally is unsafe).
        # Instead test the my_rating field and that avg/count includes this user.
        db.ratings.delete_many({"user_id": seeded_session["user_id"]})

        # Rate 5
        r = requests.post(f"{BASE_URL}/api/spots/spot-1/rate", headers=h, json={"stars": 5})
        assert r.status_code == 200
        body = r.json()
        assert body["ok"] is True
        assert body["rating"]["my_rating"] == 5
        assert body["rating"]["count"] >= 1

        # Rate again with 3 (upsert)
        r2 = requests.post(f"{BASE_URL}/api/spots/spot-1/rate", headers=h, json={"stars": 3})
        assert r2.status_code == 200
        body2 = r2.json()
        assert body2["rating"]["my_rating"] == 3
        # Only one rating doc per (user, spot)
        assert db.ratings.count_documents({
            "user_id": seeded_session["user_id"], "spot_id": "spot-1"
        }) == 1


# ---------- Upload image ----------
class TestUploadImage:
    def test_upload_without_auth_401(self):
        r = requests.post(
            f"{BASE_URL}/api/spots/upload-image",
            files={"file": ("x.png", _make_png(), "image/png")},
        )
        assert r.status_code == 401
        assert "application/json" in r.headers.get("content-type", "")

    def test_upload_unsupported_type_415(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        r = requests.post(
            f"{BASE_URL}/api/spots/upload-image",
            headers=h,
            files={"file": ("x.txt", b"hello", "text/plain")},
        )
        assert r.status_code == 415
        assert "application/json" in r.headers.get("content-type", "")

    def test_upload_png_and_fetch(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        png_bytes = _make_png()
        r = requests.post(
            f"{BASE_URL}/api/spots/upload-image",
            headers=h,
            files={"file": ("tiny.png", png_bytes, "image/png")},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert "path" in body and "url" in body
        assert body["url"].startswith("/api/files/nearby/spots/")

        # Serve back
        rf = requests.get(f"{BASE_URL}{body['url']}")
        assert rf.status_code == 200
        assert rf.headers.get("content-type", "").startswith("image/png")
        assert rf.content[:8] == b"\x89PNG\r\n\x1a\n"

    def test_serve_bogus_404_json(self):
        r = requests.get(f"{BASE_URL}/api/files/nope/does-not-exist.png")
        assert r.status_code == 404
        assert "application/json" in r.headers.get("content-type", "")


# ---------- Create spot ----------
class TestCreateSpot:
    def test_create_without_auth_401(self):
        r = requests.post(f"{BASE_URL}/api/spots", json={
            "name": "X", "tag": "Coffee", "lat": 48.2, "lng": 16.3,
            "blurb": "", "image": "/api/files/foo.png",
        })
        assert r.status_code == 401

    def test_create_missing_name_422(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        r = requests.post(f"{BASE_URL}/api/spots", headers=h, json={
            "tag": "Coffee", "lat": 48.2, "lng": 16.3, "blurb": "", "image": "/api/files/foo.png",
        })
        assert r.status_code == 422

    def test_end_to_end_create_checkin_rate(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        # Upload
        up = requests.post(
            f"{BASE_URL}/api/spots/upload-image", headers=h,
            files={"file": ("e2e.png", _make_png(), "image/png")},
        )
        assert up.status_code == 200
        image_url = up.json()["url"]

        # Create
        name = f"TEST Spot {uuid.uuid4().hex[:6]}"
        cr = requests.post(f"{BASE_URL}/api/spots", headers=h, json={
            "name": name, "tag": "Coffee", "lat": 48.21, "lng": 16.37,
            "blurb": "e2e", "image": image_url,
        })
        assert cr.status_code == 200, cr.text
        created = cr.json()
        assert created["name"] == name
        assert created["created_by_name"] == "Iter3 User"
        spot_id = created["id"]

        # Check-in
        rc = requests.post(f"{BASE_URL}/api/spots/{spot_id}/checkin", headers=h)
        assert rc.status_code == 200

        # Rate 5
        rr = requests.post(f"{BASE_URL}/api/spots/{spot_id}/rate", headers=h, json={"stars": 5})
        assert rr.status_code == 200
        assert rr.json()["rating"]["avg"] == 5.0
        assert rr.json()["rating"]["count"] == 1

        # Discover contains it
        d = requests.get(f"{BASE_URL}/api/discover", headers=h)
        assert d.status_code == 200
        ids = {s["id"]: s for s in d.json()["spots"]}
        assert spot_id in ids
        s = ids[spot_id]
        assert s["created_by_name"] == "Iter3 User"
        assert s["rating"]["avg"] == 5.0
        assert s["rating"]["count"] == 1
