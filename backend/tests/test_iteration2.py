"""Iteration 2 backend tests: Featured/sponsored posts + rate limiting."""
import os
import uuid
import time
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://meet-local-23.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"
ADMIN_KEY = os.environ.get("ADMIN_KEY", "nearby-admin-dev-key-change-me")

TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---------- Featured / Admin endpoints ----------

class TestFeatured:
    def test_admin_featured_requires_key_403(self, api):
        r = api.post(f"{API}/admin/featured", json={
            "sponsor_name": "TEST_Sponsor", "title": "TEST_no_key",
            "image_base64": TINY_PNG_B64,
        })
        assert r.status_code == 403, r.text

    def test_admin_featured_wrong_key_403(self, api):
        r = api.post(f"{API}/admin/featured",
                     headers={"X-Admin-Key": "wrong-key"},
                     json={
                         "sponsor_name": "TEST_Sponsor",
                         "title": "TEST_wrong_key",
                         "image_base64": TINY_PNG_B64,
                     })
        assert r.status_code == 403, r.text

    def test_admin_featured_create_with_correct_key(self, api):
        r = api.post(f"{API}/admin/featured",
                     headers={"X-Admin-Key": ADMIN_KEY},
                     json={
                         "sponsor_name": "TEST_SponsorX",
                         "title": "TEST Featured Post",
                         "image_base64": TINY_PNG_B64,
                         "cta_label": "Shop now",
                         "cta_url": "https://example.com",
                         "active": True,
                     })
        assert r.status_code == 200, r.text
        d = r.json()
        for key in ("id", "sponsor_name", "title", "image_base64", "cta_label", "cta_url", "active"):
            assert key in d, f"missing key {key}"
        assert d["sponsor_name"] == "TEST_SponsorX"
        assert d["cta_label"] == "Shop now"
        assert d["active"] is True
        # cleanup
        r_del = api.delete(f"{API}/admin/featured/{d['id']}",
                           headers={"X-Admin-Key": ADMIN_KEY})
        assert r_del.status_code == 200

    def test_featured_active_public_no_auth(self, api):
        # Create one active featured
        r = api.post(f"{API}/admin/featured",
                     headers={"X-Admin-Key": ADMIN_KEY},
                     json={
                         "sponsor_name": "TEST_ActiveSponsor",
                         "title": "TEST active feat",
                         "image_base64": TINY_PNG_B64,
                         "active": True,
                     })
        assert r.status_code == 200, r.text
        fid = r.json()["id"]
        try:
            # unauth call
            r_pub = requests.get(f"{API}/featured/active")
            assert r_pub.status_code == 200, r_pub.text
            body = r_pub.json()
            # should be a featured object (may not be the one we just created if
            # another active one was seeded first — either way must be non-null)
            assert body is not None
            assert "id" in body and "sponsor_name" in body
        finally:
            api.delete(f"{API}/admin/featured/{fid}",
                       headers={"X-Admin-Key": ADMIN_KEY})

    def test_admin_featured_delete_wrong_key_403(self, api):
        # create one
        r = api.post(f"{API}/admin/featured",
                     headers={"X-Admin-Key": ADMIN_KEY},
                     json={"sponsor_name": "TEST_del", "title": "TEST_del",
                           "image_base64": TINY_PNG_B64})
        fid = r.json()["id"]
        try:
            r_wrong = api.delete(f"{API}/admin/featured/{fid}",
                                 headers={"X-Admin-Key": "wrong"})
            assert r_wrong.status_code == 403
        finally:
            api.delete(f"{API}/admin/featured/{fid}",
                       headers={"X-Admin-Key": ADMIN_KEY})

    def test_admin_featured_delete_success(self, api):
        r = api.post(f"{API}/admin/featured",
                     headers={"X-Admin-Key": ADMIN_KEY},
                     json={"sponsor_name": "TEST_del2", "title": "TEST_del2",
                           "image_base64": TINY_PNG_B64})
        fid = r.json()["id"]
        r_del = api.delete(f"{API}/admin/featured/{fid}",
                           headers={"X-Admin-Key": ADMIN_KEY})
        assert r_del.status_code == 200

    def test_regression_post_create_and_nearby(self, api):
        # register a user (retry if prior tests consumed rate-limit budget)
        uname = f"test_regr_{uuid.uuid4().hex[:8]}"
        rr = api.post(f"{API}/auth/register", json={"username": uname, "password": "secret123"})
        if rr.status_code == 429:
            time.sleep(62)
            rr = api.post(f"{API}/auth/register", json={"username": uname, "password": "secret123"})
        assert rr.status_code == 200, rr.text
        tok = rr.json()["access_token"]
        # create post at SF
        rp = api.post(f"{API}/posts",
                      headers={"Authorization": f"Bearer {tok}"},
                      json={
                          "image_base64": TINY_PNG_B64,
                          "caption": "TEST regr",
                          "lat": 37.7749, "lon": -122.4194,
                          "privacy": "public_nearby", "duration_hours": 1,
                      })
        assert rp.status_code == 200, rp.text
        pid = rp.json()["id"]
        try:
            rn = api.get(f"{API}/posts/nearby",
                         headers={"Authorization": f"Bearer {tok}"},
                         params={"lat": 37.7749, "lon": -122.4194, "radius_m": 500})
            assert rn.status_code == 200
            posts = rn.json()
            my = [p for p in posts if p["id"] == pid]
            assert my, "created post must be visible in /posts/nearby"
            assert isinstance(my[0]["distance_m"], (int, float))
            assert my[0]["distance_m"] < 5.0, "same coords should be ~0m"
        finally:
            api.delete(f"{API}/posts/{pid}",
                       headers={"Authorization": f"Bearer {tok}"})


# ---------- Rate limiting ----------

class TestRateLimits:
    """Rate limits are per-source-IP via slowapi in-memory storage.
    In this environment the backend has 1 worker; empirical testing shows
    429 triggers after a burst above the limit. Tests send well beyond the
    limit to guarantee the trigger regardless of any residual pooling."""

    def test_register_rate_limit_triggers(self, api):
        # Send up to 20 unique registers rapidly; must hit 429 at least once.
        got_429 = False
        got_429_at = None
        first_ok = False
        s = requests.Session()
        for i in range(20):
            u = f"test_rl_reg_{uuid.uuid4().hex[:10]}"
            r = s.post(f"{API}/auth/register",
                       json={"username": u, "password": "secret123"})
            if r.status_code == 200 and not first_ok:
                first_ok = True
            if r.status_code == 429:
                got_429 = True
                if got_429_at is None:
                    got_429_at = i + 1
        assert got_429, "expected at least one 429 within 20 register calls"
        # Should trigger at or before the 15th call (limit is 5/min).
        assert got_429_at is not None and got_429_at <= 15, (
            f"429 fired too late: first at call {got_429_at}")

    def test_login_rate_limit_triggers(self, api):
        s = requests.Session()
        got_429 = False
        got_429_at = None
        for i in range(25):
            r = s.post(f"{API}/auth/login",
                       json={"username": f"nope_{uuid.uuid4().hex[:6]}",
                             "password": "bad"})
            if r.status_code == 429:
                got_429 = True
                if got_429_at is None:
                    got_429_at = i + 1
        assert got_429, "expected at least one 429 within 25 login calls"
        assert got_429_at is not None and got_429_at <= 20, (
            f"429 fired too late: first at call {got_429_at}")
