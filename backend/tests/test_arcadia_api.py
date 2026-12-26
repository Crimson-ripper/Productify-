"""Arcadia sign-in hand-off, stream telemetry and the low-credit flag (2026-12-07). No network/DB."""

import os
import time
import unittest

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:1")
os.environ.setdefault("DB_NAME", "productify_test")
os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("ADMIN_EMAIL", "admin@example.com")
os.environ.setdefault("ADMIN_PASSWORD", "x")

import jwt  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import server  # noqa: E402
from tests.test_gamezone_node_sessions import _Coll  # noqa: E402

PLAYER = {"id": "u1", "name": "Player", "email": "p@example.com", "role": "buyer"}
STATE = "s" * 24


class _DB:
    def __init__(self, credits=5.0):
        self.users = _Coll([{"id": "u1", "name": "Player", "email": "p@example.com", "compute_credits": credits}])
        self.instances = _Coll([{"id": "gi-1", "kind": "game", "join_code": "ABCD2345", "status": "running", "user_id": "u1",
                                 "hourly_price": 1.2, "started_at": "2026-12-07T00:00:00+00:00", "gpu": "RTX 4070"}])
        self.app_signin_codes = _Coll()
        self.gz_telemetry = _Coll()


class ArcadiaTests(unittest.TestCase):
    def setUp(self):
        self.db = _DB()
        self._orig = server.db
        server.db = self.db
        server.GZ_TELEMETRY_LAST.clear()
        server.APP_TOKEN_RATE.clear()
        self.user = dict(PLAYER)
        server.app.dependency_overrides[server.current_user] = lambda: self.user
        self.c = TestClient(server.app)

    def tearDown(self):
        server.db = self._orig
        server.app.dependency_overrides.clear()

    # --- sign-in hand-off ---
    def test_app_code_swaps_once_for_a_token(self):
        r = self.c.post("/api/auth/app-code", json={"state": STATE}).json()
        self.assertTrue(r["redirect"].startswith("productify://signin?code="))
        self.assertNotIn(r["code"], str(self.db.app_signin_codes.rows))  # only the hash is stored
        t = self.c.post("/api/auth/app-token", json={"code": r["code"], "state": STATE})
        self.assertEqual(t.status_code, 200)
        self.assertEqual(jwt.decode(t.json()["token"], server.JWT_SECRET, algorithms=["HS256"])["sub"], "u1")
        again = self.c.post("/api/auth/app-token", json={"code": r["code"], "state": STATE})
        self.assertEqual(again.status_code, 400)

    def test_app_token_needs_matching_state_and_fresh_code(self):
        code = self.c.post("/api/auth/app-code", json={"state": STATE}).json()["code"]
        self.assertEqual(self.c.post("/api/auth/app-token", json={"code": code, "state": "x" * 24}).status_code, 400)
        code = self.c.post("/api/auth/app-code", json={"state": STATE}).json()["code"]
        self.db.app_signin_codes.rows[-1]["expires"] = time.time() - 1
        self.assertEqual(self.c.post("/api/auth/app-token", json={"code": code, "state": STATE}).status_code, 400)

    def test_app_token_is_rate_limited(self):
        for _ in range(20):
            self.c.post("/api/auth/app-token", json={"code": "c" * 20, "state": STATE})
        self.assertEqual(self.c.post("/api/auth/app-token", json={"code": "c" * 20, "state": STATE}).status_code, 429)

    # --- telemetry ---
    SAMPLE = {"session_id": "gzs-1", "runtime_s": 60, "idle_s": 5, "fps": 59.8, "bitrate_kbps": 18000, "rtt_ms": 22,
              "net_drop_pct": 0.1, "decoder": "D3D11VA", "codec": "HEVC", "resolution": "1920x1080",
              "app_version": "0.2.4", "os": "Windows 10"}

    def test_telemetry_is_stored_and_rate_limited(self):
        r = self.c.post("/api/gamezone/sessions/ABCD-2345/telemetry", json=self.SAMPLE)
        self.assertEqual(r.status_code, 202)
        self.assertEqual(self.db.gz_telemetry.rows[0]["fps"], 59.8)
        self.assertEqual(self.db.instances.rows[0]["telemetry_count"], 1)
        self.assertEqual(self.c.post("/api/gamezone/sessions/ABCD2345/telemetry", json=self.SAMPLE).status_code, 429)

    def test_telemetry_only_from_the_session_owner(self):
        self.user = {"id": "u2", "role": "buyer"}
        self.assertEqual(self.c.post("/api/gamezone/sessions/ABCD2345/telemetry", json=self.SAMPLE).status_code, 403)

    def test_telemetry_rejects_unknown_fields_and_big_bodies(self):
        bad = dict(self.SAMPLE, keys="wasd")
        self.assertEqual(self.c.post("/api/gamezone/sessions/ABCD2345/telemetry", json=bad).status_code, 422)
        big = dict(self.SAMPLE, os="W" * 5000)
        self.assertIn(self.c.post("/api/gamezone/sessions/ABCD2345/telemetry", json=big).status_code, (413, 422))

    def test_telemetry_stops_at_the_cap(self):
        self.db.instances.rows[0]["telemetry_count"] = server.GZ_TELEMETRY_MAX
        r = self.c.post("/api/gamezone/sessions/ABCD2345/telemetry", json=self.SAMPLE)
        self.assertEqual(r.json()["status"], "full")
        self.assertEqual(self.db.gz_telemetry.rows, [])

    def test_admin_sees_sessions_and_samples(self):
        self.c.post("/api/gamezone/sessions/ABCD2345/telemetry", json=self.SAMPLE)
        self.assertEqual(self.c.get("/api/admin/gamezone/telemetry").status_code, 403)
        self.user = {"id": "admin", "role": "admin"}
        rows = self.c.get("/api/admin/gamezone/telemetry").json()
        self.assertEqual(rows[0]["id"], "gi-1")
        self.assertEqual(rows[0]["last"]["resolution"], "1920x1080")
        samples = self.c.get("/api/admin/gamezone/telemetry/gi-1").json()
        self.assertEqual(len(samples), 1)

    # --- low credit ---
    def test_status_flags_low_credit_and_links_to_credits(self):
        self.db.users.rows[0]["compute_credits"] = 0.2  # 10 minutes at 1.20/h
        r = self.c.get("/api/gamezone/sessions/ABCD2345/status").json()
        self.assertTrue(r["low_credit"])
        self.assertEqual(r["topup_url"], "https://play.productifynow.com/credits")


if __name__ == "__main__":
    unittest.main()
