"""Backend API tests for Nearby app (Emergent Google OAuth)."""
import os
import time
import uuid
from datetime import datetime, timezone, timedelta

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
from pathlib import Path

load_dotenv(Path(__file__).parent.parent / ".env")

BASE_URL = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") if os.environ.get("REACT_APP_BACKEND_URL") else None
if not BASE_URL:
    # fallback: read frontend/.env
    fe_env = Path("/app/frontend/.env")
    for line in fe_env.read_text().splitlines():
        if line.startswith("REACT_APP_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
            break

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]


@pytest.fixture(scope="session")
def db():
    client = MongoClient(MONGO_URL)
    yield client[DB_NAME]
    client.close()


@pytest.fixture(scope="session")
def seeded_session(db):
    user_id = f"test-user-{uuid.uuid4().hex[:8]}"
    session_token = f"TEST_session_{uuid.uuid4().hex}"
    email = f"test.user.{uuid.uuid4().hex[:6]}@example.com"
    db.users.insert_one({
        "user_id": user_id,
        "email": email,
        "name": "Test User",
        "picture": "https://via.placeholder.com/150",
        "created_at": datetime.now(timezone.utc),
    })
    db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })
    yield {"user_id": user_id, "session_token": session_token, "email": email}
    db.users.delete_one({"user_id": user_id})
    db.user_sessions.delete_many({"session_token": session_token})


class TestPublicEndpoints:
    def test_root_returns_json(self):
        r = requests.get(f"{BASE_URL}/api/")
        assert r.status_code == 200
        assert "application/json" in r.headers.get("content-type", "")
        assert r.json() == {"message": "Nearby API is live"}

    def test_discover_returns_4_spots(self):
        r = requests.get(f"{BASE_URL}/api/discover")
        assert r.status_code == 200
        data = r.json()
        assert "spots" in data
        assert len(data["spots"]) == 4
        for s in data["spots"]:
            assert "id" in s and "name" in s and "image" in s


class TestAuthNegative:
    def test_me_without_auth_returns_401_json(self):
        r = requests.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401
        assert "application/json" in r.headers.get("content-type", "")
        assert r.json().get("detail") == "Not authenticated"

    def test_register_legacy_returns_410_json(self):
        r = requests.post(f"{BASE_URL}/api/auth/register",
                          json={"username": "foo", "password": "bar"})
        assert r.status_code == 410
        assert "application/json" in r.headers.get("content-type", "")
        body = r.json()
        assert "detail" in body
        assert "Google" in body["detail"] or "google" in body["detail"].lower()

    def test_session_invalid_id_returns_401_json(self):
        r = requests.post(f"{BASE_URL}/api/auth/session",
                          json={"session_id": "invalid-does-not-exist-xyz"})
        assert r.status_code == 401
        assert "application/json" in r.headers.get("content-type", "")
        assert "detail" in r.json()


class TestAuthGated:
    def test_me_with_bearer_token(self, seeded_session):
        r = requests.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {seeded_session['session_token']}"}
        )
        assert r.status_code == 200
        data = r.json()
        assert data["user_id"] == seeded_session["user_id"]
        assert data["email"] == seeded_session["email"]
        assert data["name"] == "Test User"

    def test_me_with_cookie(self, seeded_session):
        r = requests.get(
            f"{BASE_URL}/api/auth/me",
            cookies={"session_token": seeded_session["session_token"]}
        )
        assert r.status_code == 200
        assert r.json()["user_id"] == seeded_session["user_id"]

    def test_logout_clears_session(self, db):
        # create disposable session
        user_id = f"test-user-{uuid.uuid4().hex[:8]}"
        token = f"TEST_logout_{uuid.uuid4().hex}"
        db.users.insert_one({"user_id": user_id, "email": f"lo_{uuid.uuid4().hex[:6]}@x.com", "name": "L", "created_at": datetime.now(timezone.utc)})
        db.user_sessions.insert_one({
            "user_id": user_id, "session_token": token,
            "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
            "created_at": datetime.now(timezone.utc),
        })
        try:
            r = requests.post(f"{BASE_URL}/api/auth/logout",
                              headers={"Authorization": f"Bearer {token}"})
            assert r.status_code == 200
            assert r.json().get("ok") is True
            # session should be gone
            assert db.user_sessions.find_one({"session_token": token}) is None
        finally:
            db.users.delete_one({"user_id": user_id})
            db.user_sessions.delete_many({"session_token": token})


# ---- Iteration 2: Discover, Spot detail, Save flow, Check-in ----
class TestDiscoverIter2:
    def test_discover_fields_and_defaults(self):
        r = requests.get(f"{BASE_URL}/api/discover")
        assert r.status_code == 200
        data = r.json()
        assert data["origin"]["using_user_location"] is False
        for s in data["spots"]:
            for k in ["id", "name", "tag", "image", "blurb", "lat", "lng", "distance_m", "visitors", "saved"]:
                assert k in s, f"missing {k}"
            assert s["saved"] is False  # unauth default
            assert isinstance(s["visitors"], list)
            assert len(s["visitors"]) >= 1  # seeded

    def test_discover_with_user_location(self):
        r = requests.get(f"{BASE_URL}/api/discover", params={"lat": 48.21, "lng": 16.37})
        assert r.status_code == 200
        data = r.json()
        assert data["origin"]["using_user_location"] is True
        assert data["origin"]["lat"] == 48.21
        assert data["origin"]["lng"] == 16.37
        # Distances should be recomputed (values change vs base)
        assert all("distance_m" in s for s in data["spots"])


class TestSpotDetail:
    def test_get_spot_public(self):
        r = requests.get(f"{BASE_URL}/api/spots/spot-1")
        assert r.status_code == 200
        assert "application/json" in r.headers.get("content-type", "")
        data = r.json()
        assert data["id"] == "spot-1"
        assert data["name"] == "Slow Rise Cafe"
        assert len(data["visitors"]) >= 1

    def test_get_spot_not_found_json(self):
        r = requests.get(f"{BASE_URL}/api/spots/does-not-exist")
        assert r.status_code == 404
        assert "application/json" in r.headers.get("content-type", "")
        assert "detail" in r.json()


class TestSaveFlow:
    def test_save_unsave_and_list(self, seeded_session, db):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        # cleanup any prior state
        db.saved_spots.delete_many({"user_id": seeded_session["user_id"]})

        # Save spot-2
        r = requests.post(f"{BASE_URL}/api/spots/spot-2/save", headers=h)
        assert r.status_code == 200
        assert r.json() == {"saved": True, "spot_id": "spot-2"}

        # List contains spot-2
        r = requests.get(f"{BASE_URL}/api/spots/saved/list", headers=h)
        assert r.status_code == 200
        ids = [s["id"] for s in r.json()["spots"]]
        assert "spot-2" in ids

        # Unsave
        r = requests.delete(f"{BASE_URL}/api/spots/spot-2/save", headers=h)
        assert r.status_code == 200
        assert r.json() == {"saved": False, "spot_id": "spot-2"}

        # List empty for this user
        r = requests.get(f"{BASE_URL}/api/spots/saved/list", headers=h)
        assert r.status_code == 200
        assert r.json()["spots"] == []

    def test_save_without_auth_401(self):
        r = requests.post(f"{BASE_URL}/api/spots/spot-1/save")
        assert r.status_code == 401
        assert "application/json" in r.headers.get("content-type", "")

    def test_save_unknown_spot_404(self, seeded_session):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        r = requests.post(f"{BASE_URL}/api/spots/nope/save", headers=h)
        assert r.status_code == 404
        assert "application/json" in r.headers.get("content-type", "")


class TestCheckin:
    def test_checkin_inserts_doc(self, seeded_session, db):
        h = {"Authorization": f"Bearer {seeded_session['session_token']}"}
        before = db.spot_checkins.count_documents({"user_id": seeded_session["user_id"], "spot_id": "spot-1"})
        r = requests.post(f"{BASE_URL}/api/spots/spot-1/checkin", headers=h)
        assert r.status_code == 200
        assert r.json() == {"checked_in": True, "spot_id": "spot-1"}
        after = db.spot_checkins.count_documents({"user_id": seeded_session["user_id"], "spot_id": "spot-1"})
        assert after == before + 1
        # cleanup
        db.spot_checkins.delete_many({"user_id": seeded_session["user_id"]})

    def test_checkin_unauth_401(self):
        r = requests.post(f"{BASE_URL}/api/spots/spot-1/checkin")
        assert r.status_code == 401
