"""Credit store: custom amounts, gifts and codes (no network)."""
import asyncio
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:1")
os.environ.setdefault("DB_NAME", "productify_test")
os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("ADMIN_EMAIL", "admin@example.com")
os.environ.setdefault("ADMIN_PASSWORD", "x")

from fastapi.testclient import TestClient  # noqa: E402

import credit_store as cs  # noqa: E402
import server  # noqa: E402
from tests import test_razorpay as rz  # noqa: E402


class _Coll(rz._PayColl):
    """Adds $not (used by the gift lock) to the payment tests' Mongo stand-in."""

    def _rows(self, query):
        plain = {k: v for k, v in query.items() if not (isinstance(v, dict) and "$not" in v)}
        nots = {k: v["$not"] for k, v in query.items() if isinstance(v, dict) and "$not" in v}
        return [r for r in self.rows if rz._hit(r, plain) and not any(k in r and rz._hit(r, {k: v}) for k, v in nots.items())]

    async def update_one(self, query, update):
        hit = self._rows(query)
        if not hit:
            return type("R", (), {"modified_count": 0})()
        return await rz._PayColl([hit[0]]).update_one({}, update)


class _DB:
    def __init__(self):
        self.users = _Coll([
            {"id": "u1", "name": "Ana", "email": "ana@example.com", "compute_credits": 22.0},
            {"id": "u2", "name": "Ben", "email": "ben@example.com", "compute_credits": 0.0},
            {"id": "u3", "name": "New", "email": "new@example.com", "compute_credits": 0.0, "password_hash": "x", "email_verified": False},
            {"id": "u4", "name": "Bad", "email": "bad@example.com", "compute_credits": 0.0, "banned": True}])
        self.credit_ledger = _Coll([{"user_id": "u1", "delta": 2.0, "kind": "free", "at": "1"}, {"user_id": "u1", "delta": 20.0, "kind": "purchase", "at": "2"}])
        self.payment_transactions, self.instances = _Coll(), _Coll()
        self.credit_gifts, self.credit_codes, self.credit_code_misses = _Coll(), _Coll(), _Coll()


class RuleTests(unittest.TestCase):
    def test_only_bought_credits_count(self):
        e = lambda kind, delta: {"kind": kind, "delta": delta}
        self.assertEqual(cs.bought_left([e("free", 2), e("gift_in", 10), e("code", 3)]), 0)
        self.assertEqual(cs.bought_left([e("free", 2), e("purchase", 21), e("rental", -5)]), 18)      # free is spent first
        self.assertEqual(cs.bought_left([e("free", 2), e("purchase", 20), e("gift_out", -5)]), 15)    # a gift comes out of bought
        self.assertEqual(cs.bought_left([e("purchase", 20), e("gamezone", -20), e("gift_in", 20)]), 0)  # spent, then given some: can't pass on
        self.assertEqual(cs.bought_left([e("gamezone", -3), e("purchase", 5)]), 5)                    # history started mid-way

    def test_custom_amounts(self):
        self.assertEqual(cs.custom_pack(35)["credits"], 35)
        for bad in (4, 501, 0, -5, None, True, 5.5, "20"):
            with self.assertRaises(ValueError):
                cs.custom_pack(bad)

    def test_codes_and_messages(self):
        self.assertEqual(cs.clean_code(" welcome 3 "), "WELCOME3")
        for bad in ("", "ab", "a$b$c", "x" * 31):
            with self.assertRaises(ValueError):
                cs.clean_code(bad)
        self.assertEqual(cs.clean_message("  Enjoy\n the weekend! "), "Enjoy the weekend!")
        for bad in ("see https://x.y", "go to www.x", "free at evil.com now"):
            with self.assertRaises(ValueError):
                cs.clean_message(bad)


class StoreTests(unittest.TestCase):
    def setUp(self):
        self.db = _DB()
        self._orig = (server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET, server.spawn)
        server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET = self.db, "rzp_test_x", rz.SECRET
        self.mail = []
        server.spawn = lambda coro: (self.mail.append(coro), coro.close())
        self.login("u1")
        self.c, self.n = TestClient(server.app), 0

    def tearDown(self):
        server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET, server.spawn = self._orig
        server.app.dependency_overrides.clear()

    def login(self, uid, **over):
        server.app.dependency_overrides[server.current_user] = lambda: {**next(u for u in self.db.users.rows if u["id"] == uid), **over}

    def bal(self, uid):
        return next(u for u in self.db.users.rows if u["id"] == uid)["compute_credits"]

    def gift(self, credits=5, to="ben@example.com", rid=None, **k):
        self.n += 1
        return self.c.post("/api/credits/gift", json={"to": to, "credits": credits, "request_id": rid or f"request-{self.n}", **k})

    def test_custom_order_is_priced_by_the_server(self):
        rz._Http.calls, rz._Http.reply = [], rz._Resp(200, {"id": "order_C", "amount": 0, "currency": "INR"})
        with mock.patch.object(server.httpx, "AsyncClient", rz._Http):
            r = self.c.post("/api/payments/razorpay/order", json={"plan_id": "custom", "amount_usd": 35})
            self.assertEqual((r.status_code, self.db.payment_transactions.rows[0]["credits"]), (200, 35), r.text)
            for bad in ({"amount_usd": 4}, {"amount_usd": 501}, {}):
                self.assertEqual(self.c.post("/api/payments/razorpay/order", json={"plan_id": "custom", **bad}).status_code, 400)
        self.assertEqual(len(rz._Http.calls), 1)

    def test_store_view(self):
        s = self.c.get("/api/credits/store").json()
        self.assertEqual([p["price_usd"] for p in s["packs"]], [5, 10, 20, 50, 100])
        self.assertTrue(all(p["inr"] > p["price_usd"] for p in s["packs"]))
        self.assertFalse(any(p["available"] for p in s["monthly_plans"]))
        self.assertEqual((s["gift"]["giftable"], s["gift"]["sent_today"]), (20.0, 0))

    def test_gift_moves_credits_once(self):
        r = self.gift(5, rid="same-request", message="Have fun")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(self.gift(5, rid="same-request").status_code, 200)            # double click
        self.assertEqual((self.bal("u1"), self.bal("u2"), len(self.mail)), (17.0, 5.0, 1))
        self.assertEqual([(e["kind"], e["delta"]) for e in self.db.credit_ledger.rows[2:]], [("gift_out", -5.0), ("gift_in", 5.0)])
        self.assertEqual(self.db.credit_ledger.rows[-1]["label"], "Gift from Ana: Have fun")
        self.login("u2")                                                              # a gift can't be passed on
        self.assertEqual(self.gift(1, to="ana@example.com").status_code, 402)

    def test_gift_limits(self):
        for n in (0, -5, 51):
            self.assertEqual(self.gift(n).status_code, 400)
        self.assertEqual(self.gift(21).status_code, 402)                              # 20 bought + 2 free
        self.assertEqual(self.gift(5, to="ana@example.com").status_code, 400)          # yourself
        for to in ("nobody@example.com", "new@example.com", "bad@example.com"):        # unknown, unverified, banned
            self.assertEqual(self.gift(5, to=to).status_code, 404)
        self.assertEqual(self.gift(5, message="win at evil.com").status_code, 400)
        self.db.users.rows[0]["compute_credits"] = 300.0
        self.db.credit_ledger.rows.append({"user_id": "u1", "delta": 280.0, "kind": "purchase", "at": "3"})
        self.assertEqual([self.gift(50).status_code for _ in range(3)], [200, 200, 429])
        self.assertEqual((self.bal("u1"), self.bal("u2")), (200.0, 100.0))

    def test_credits_in_use_cannot_be_gifted(self):
        with mock.patch.object(server, "spendable_credits", mock.AsyncMock(return_value=3.0)):
            self.assertEqual(self.gift(5).status_code, 402)
            self.assertEqual(self.gift(3).status_code, 200)

    def test_lock_blocks_a_second_gift_and_is_released(self):
        self.db.users.rows[0]["gift_lock"] = (datetime.now(timezone.utc) + timedelta(seconds=20)).isoformat()
        self.assertEqual(self.gift(5).status_code, 409)
        self.db.users.rows[0]["gift_lock"] = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()
        self.assertEqual(self.gift(5).status_code, 200)
        self.assertEqual(self.gift(50).status_code, 402)                              # a refusal releases it too
        self.assertEqual(self.gift(5).status_code, 200)

    def test_interrupted_gifts_are_finished_or_cancelled(self):
        g = {"from_id": "u1", "from_name": "Ana", "to_id": "u2", "to_email": "ben@example.com", "credits": 4, "message": "", "status": "started", "at": "2026-01-01"}
        self.db.credit_gifts.rows += [{**g, "id": "debited"}, {**g, "id": "not-debited"}]
        self.db.users.rows[0]["gifts_out"] = ["debited"]
        asyncio.run(server.finish_stuck_gifts())
        asyncio.run(server.finish_stuck_gifts())
        self.assertEqual((self.bal("u2"), [r["status"] for r in self.db.credit_gifts.rows]), (4.0, ["done", "cancelled"]))

    def redeem(self, code="welcome3"):
        return self.c.post("/api/credits/redeem", json={"code": code})

    def make(self, **over):
        self.login("u1", role="admin")
        r = self.c.post("/api/admin/credit-codes", json={"code": "welcome3", "credits": 3, "uses": 1, **over})
        self.login("u1")
        return r

    def test_code_works_once_and_runs_out(self):
        self.assertEqual(self.make().status_code, 200)
        self.assertEqual(self.make().status_code, 409)                                # names aren't reused
        self.assertEqual((self.redeem().status_code, self.bal("u1")), (200, 25.0))
        self.assertEqual((self.redeem().status_code, self.bal("u1")), (409, 25.0))
        self.login("u2")
        self.assertEqual((self.redeem().status_code, self.bal("u2")), (410, 0.0))

    def test_stopped_expired_and_guessed_codes(self):
        self.make(uses=5)
        self.db.credit_codes.rows[0]["expires_at"] = "2020-01-01"
        self.assertEqual(self.redeem().status_code, 404)
        self.db.credit_codes.rows[0]["expires_at"] = "2999-01-01"
        self.login("u1", role="admin")
        self.assertEqual(self.c.post("/api/admin/credit-codes/WELCOME3/stop").status_code, 200)
        self.login("u1")
        self.assertEqual(self.redeem().status_code, 404)
        self.assertEqual([self.redeem(f"guess{i}").status_code for i in range(9)], [404] * 8 + [429])
        self.assertEqual(self.bal("u1"), 22.0)

    def test_only_full_admins_manage_codes(self):
        for role in ("buyer", "sub-admin"):
            self.login("u1", role=role)
            self.assertEqual(self.c.get("/api/admin/credit-codes").status_code, 403)
            self.assertEqual(self.c.post("/api/admin/credit-codes", json={"code": "abcd", "credits": 3, "uses": 1}).status_code, 403)
            self.assertEqual(self.c.post("/api/admin/credit-codes/ABCD/stop").status_code, 403)


if __name__ == "__main__":
    unittest.main()
