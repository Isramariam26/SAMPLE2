"""Backend test suite for Nearby location-based ephemeral photo app."""
import os
import time
import uuid
import pytest
import requests
from datetime import datetime, timezone
from dateutil import parser as dtparser

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://meet-local-23.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

# 1x1 transparent PNG (tiny base64 image)
TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)

SF_LAT, SF_LON = 37.7749, -122.4194
FAR_LAT, FAR_LON = 37.7830, -122.4194  # ~900m north


def _unique_username(prefix="tuser"):
    return f"TEST_{prefix}_{uuid.uuid4().hex[:10]}"


# ---------- Fixtures ----------

@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _register(api, username=None, password="secret123", display_name=None):
    username = (username or _unique_username()).lower()
    r = api.post(f"{API}/auth/register", json={
        "username": username, "password": password,
        "display_name": display_name or username,
    })
    return r, username, password


@pytest.fixture(scope="session")
def user_a(api):
    r, u, p = _register(api, prefix="a") if False else _register(api)
    assert r.status_code == 200, r.text
    d = r.json()
    return {"token": d["access_token"], "user": d["user"], "username": u, "password": p}


@pytest.fixture(scope="session")
def user_b(api):
    r, u, p = _register(api)
    assert r.status_code == 200, r.text
    d = r.json()
    return {"token": d["access_token"], "user": d["user"], "username": u, "password": p}


@pytest.fixture(scope="session")
def user_c(api):
    r, u, p = _register(api)
    assert r.status_code == 200, r.text
    d = r.json()
    return {"token": d["access_token"], "user": d["user"], "username": u, "password": p}


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# ---------- Auth tests ----------

class TestAuth:
    def test_register_returns_token_and_user(self, api):
        r, uname, _ = _register(api)
        assert r.status_code == 200, r.text
        data = r.json()
        assert "access_token" in data and data["token_type"] == "bearer"
        assert data["user"]["username"] == uname
        assert data["user"]["id"]

    def test_register_duplicate_username_409(self, api):
        r, uname, pw = _register(api)
        assert r.status_code == 200
        r2 = api.post(f"{API}/auth/register", json={"username": uname, "password": pw})
        assert r2.status_code == 409, r2.text

    def test_login_success(self, api):
        r, uname, pw = _register(api)
        assert r.status_code == 200
        r2 = api.post(f"{API}/auth/login", json={"username": uname, "password": pw})
        assert r2.status_code == 200
        d = r2.json()
        assert d["access_token"]
        assert d["user"]["username"] == uname

    def test_login_invalid_401(self, api):
        r = api.post(f"{API}/auth/login", json={"username": "nope_" + uuid.uuid4().hex[:6], "password": "badpw"})
        assert r.status_code == 401

    def test_me_with_token(self, api, user_a):
        r = api.get(f"{API}/auth/me", headers=auth(user_a["token"]))
        assert r.status_code == 200
        d = r.json()
        assert d["id"] == user_a["user"]["id"]
        assert d["username"] == user_a["username"]

    def test_me_without_token_401(self, api):
        r = api.get(f"{API}/auth/me")
        assert r.status_code == 401


# ---------- Profile ----------

class TestProfile:
    def test_update_profile(self, api, user_a):
        r = api.put(f"{API}/profile", headers=auth(user_a["token"]),
                    json={"display_name": "Alice Test", "avatar_base64": TINY_PNG_B64})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["display_name"] == "Alice Test"
        assert d["avatar_base64"] == TINY_PNG_B64
        # verify via /auth/me
        r2 = api.get(f"{API}/auth/me", headers=auth(user_a["token"]))
        assert r2.json()["display_name"] == "Alice Test"


# ---------- Posts ----------

class TestPosts:
    def test_create_post_expiry_matches_duration(self, api, user_a):
        r = api.post(f"{API}/posts", headers=auth(user_a["token"]), json={
            "image_base64": TINY_PNG_B64, "caption": "TEST_hello",
            "lat": SF_LAT, "lon": SF_LON, "privacy": "public_nearby",
            "duration_hours": 4,
        })
        assert r.status_code == 200, r.text
        d = r.json()
        created = dtparser.isoparse(d["created_at"])
        expires = dtparser.isoparse(d["expires_at"])
        delta = (expires - created).total_seconds()
        assert abs(delta - 4 * 3600) < 5, f"expected ~14400s, got {delta}"
        assert d["privacy"] == "public_nearby"
        assert d["is_mine"] is True
        # cleanup
        api.delete(f"{API}/posts/{d['id']}", headers=auth(user_a["token"]))

    def test_create_post_invalid_duration_422(self, api, user_a):
        r = api.post(f"{API}/posts", headers=auth(user_a["token"]), json={
            "image_base64": TINY_PNG_B64, "caption": "x",
            "lat": SF_LAT, "lon": SF_LON, "privacy": "public_nearby",
            "duration_hours": 5,  # invalid
        })
        assert r.status_code == 422

    def test_posts_mine_returns_only_own(self, api, user_a, user_b):
        # user_a creates post
        rA = api.post(f"{API}/posts", headers=auth(user_a["token"]), json={
            "image_base64": TINY_PNG_B64, "caption": "TEST_mine_A",
            "lat": SF_LAT, "lon": SF_LON, "privacy": "public_nearby",
            "duration_hours": 1,
        })
        assert rA.status_code == 200
        pid_a = rA.json()["id"]
        # user_b's /posts/mine should not contain pid_a
        rB = api.get(f"{API}/posts/mine", headers=auth(user_b["token"]))
        assert rB.status_code == 200
        assert all(p["id"] != pid_a for p in rB.json())
        # user_a's /posts/mine contains it
        rAmine = api.get(f"{API}/posts/mine", headers=auth(user_a["token"]))
        assert any(p["id"] == pid_a for p in rAmine.json())
        # cleanup
        api.delete(f"{API}/posts/{pid_a}", headers=auth(user_a["token"]))

    def test_delete_others_post_404(self, api, user_a, user_b):
        r = api.post(f"{API}/posts", headers=auth(user_a["token"]), json={
            "image_base64": TINY_PNG_B64, "caption": "TEST_delme",
            "lat": SF_LAT, "lon": SF_LON, "privacy": "public_nearby",
            "duration_hours": 1,
        })
        pid = r.json()["id"]
        # B tries to delete A's post -> 404
        r2 = api.delete(f"{API}/posts/{pid}", headers=auth(user_b["token"]))
        assert r2.status_code == 404
        # A cleans up
        r3 = api.delete(f"{API}/posts/{pid}", headers=auth(user_a["token"]))
        assert r3.status_code == 200


# ---------- Friends ----------

class TestFriends:
    def test_search_users_excludes_self(self, api, user_a):
        # search by prefix "test_" which should match many TEST_ prefixed users
        r = api.get(f"{API}/users/search", headers=auth(user_a["token"]), params={"q": "test_"})
        assert r.status_code == 200
        ids = [u["id"] for u in r.json()]
        assert user_a["user"]["id"] not in ids

    def test_add_self_400(self, api, user_a):
        r = api.post(f"{API}/friends/{user_a['user']['id']}", headers=auth(user_a["token"]))
        assert r.status_code == 400

    def test_add_unknown_404(self, api, user_a):
        r = api.post(f"{API}/friends/{uuid.uuid4()}", headers=auth(user_a["token"]))
        assert r.status_code == 404

    def test_add_friend_bidirectional(self, api, user_a, user_b):
        r = api.post(f"{API}/friends/{user_b['user']['id']}", headers=auth(user_a["token"]))
        assert r.status_code == 200
        # A's friends contains B
        rA = api.get(f"{API}/friends", headers=auth(user_a["token"]))
        assert any(f["id"] == user_b["user"]["id"] for f in rA.json())
        # B's friends contains A (bidirectional)
        rB = api.get(f"{API}/friends", headers=auth(user_b["token"]))
        assert any(f["id"] == user_a["user"]["id"] for f in rB.json())

    def test_remove_friend_bidirectional(self, api, user_a, user_b):
        # first ensure friendship
        api.post(f"{API}/friends/{user_b['user']['id']}", headers=auth(user_a["token"]))
        r = api.delete(f"{API}/friends/{user_b['user']['id']}", headers=auth(user_a["token"]))
        assert r.status_code == 200
        rA = api.get(f"{API}/friends", headers=auth(user_a["token"]))
        assert all(f["id"] != user_b["user"]["id"] for f in rA.json())
        rB = api.get(f"{API}/friends", headers=auth(user_b["token"]))
        assert all(f["id"] != user_a["user"]["id"] for f in rB.json())


# ---------- Feed privacy & distance ----------

class TestFeedPrivacyAndDistance:
    def test_feed_privacy_matrix_and_distance(self, api, user_a, user_b, user_c):
        # Make A-B friends, ensure A-C not friends
        api.post(f"{API}/friends/{user_b['user']['id']}", headers=auth(user_a["token"]))
        api.delete(f"{API}/friends/{user_c['user']['id']}", headers=auth(user_a["token"]))

        # A creates three posts at SF coords
        posts = {}
        for privacy in ["public_nearby", "friends_only", "just_me"]:
            r = api.post(f"{API}/posts", headers=auth(user_a["token"]), json={
                "image_base64": TINY_PNG_B64,
                "caption": f"TEST_{privacy}",
                "lat": SF_LAT, "lon": SF_LON,
                "privacy": privacy, "duration_hours": 1,
            })
            assert r.status_code == 200, r.text
            posts[privacy] = r.json()["id"]

        try:
            # B queries nearby from same coords, radius 500 -> should see public + friends_only
            rB = api.get(f"{API}/posts/nearby", headers=auth(user_b["token"]),
                         params={"lat": SF_LAT, "lon": SF_LON, "radius_m": 500})
            assert rB.status_code == 200
            b_ids = {p["id"] for p in rB.json()}
            assert posts["public_nearby"] in b_ids, "B (friend) should see public_nearby"
            assert posts["friends_only"] in b_ids, "B (friend) should see friends_only"
            assert posts["just_me"] not in b_ids, "B should NOT see just_me"

            # C (not a friend) at same coords, radius 500 -> sees only public_nearby
            rC = api.get(f"{API}/posts/nearby", headers=auth(user_c["token"]),
                         params={"lat": SF_LAT, "lon": SF_LON, "radius_m": 500})
            assert rC.status_code == 200
            c_ids = {p["id"] for p in rC.json()}
            assert posts["public_nearby"] in c_ids
            assert posts["friends_only"] not in c_ids
            assert posts["just_me"] not in c_ids

            # A (owner) at same coords sees all three
            rA = api.get(f"{API}/posts/nearby", headers=auth(user_a["token"]),
                         params={"lat": SF_LAT, "lon": SF_LON, "radius_m": 500})
            assert rA.status_code == 200
            a_ids = {p["id"] for p in rA.json()}
            assert posts["public_nearby"] in a_ids
            assert posts["friends_only"] in a_ids
            assert posts["just_me"] in a_ids

            # distance_m present in response
            for p in rB.json():
                assert "distance_m" in p and isinstance(p["distance_m"], (int, float))

            # Distance filter: C queries from ~900m away with radius 500 -> A's public NOT visible
            rC_far = api.get(f"{API}/posts/nearby", headers=auth(user_c["token"]),
                             params={"lat": FAR_LAT, "lon": FAR_LON, "radius_m": 500})
            assert rC_far.status_code == 200
            far_ids = {p["id"] for p in rC_far.json()}
            assert posts["public_nearby"] not in far_ids, \
                "public_nearby should be filtered out when >radius away"

            # But A itself (owner) sees own post regardless of distance
            rA_far = api.get(f"{API}/posts/nearby", headers=auth(user_a["token"]),
                             params={"lat": FAR_LAT, "lon": FAR_LON, "radius_m": 500})
            far_a_ids = {p["id"] for p in rA_far.json()}
            assert posts["public_nearby"] in far_a_ids, "owner should always see own post"
        finally:
            for pid in posts.values():
                api.delete(f"{API}/posts/{pid}", headers=auth(user_a["token"]))


# ---------- Expiry handling (mine excludes expired) ----------

class TestExpiryVisibility:
    def test_expired_posts_excluded_when_manually_inserted(self, api, user_a):
        """We can't wait 1h, but we can verify that /posts/mine returns only
        posts whose expires_at > now. Since minimum duration is 1h, all created
        posts should be visible. This is a smoke check that /posts/mine works."""
        r = api.post(f"{API}/posts", headers=auth(user_a["token"]), json={
            "image_base64": TINY_PNG_B64, "caption": "TEST_expcheck",
            "lat": SF_LAT, "lon": SF_LON, "privacy": "just_me",
            "duration_hours": 1,
        })
        assert r.status_code == 200
        pid = r.json()["id"]
        try:
            r2 = api.get(f"{API}/posts/mine", headers=auth(user_a["token"]))
            assert r2.status_code == 200
            assert any(p["id"] == pid for p in r2.json())
        finally:
            api.delete(f"{API}/posts/{pid}", headers=auth(user_a["token"]))
