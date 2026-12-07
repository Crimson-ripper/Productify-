"""Razorpay credit packs: order creation and signature verification (no network)."""
import hashlib
import hmac
import os
import unittest
from unittest import mock

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:1")
os.environ.setdefault("DB_NAME", "productify_test")
os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("ADMIN_EMAIL", "admin@example.com")
os.environ.setdefault("ADMIN_PASSWORD", "x")

from fastapi.testclient import TestClient  # noqa: E402

import server  # noqa: E402
from tests.test_gamezone_node_sessions import _Coll  # noqa: E402

SECRET = "test_secret_value"


class _DB:
    def __init__(self):
        self.users = _Coll([{"id": "u1", "name": "Ana", "email": "ana@example.com", "compute_credits": 1.0}])
        self.payment_transactions = _Coll()


class _Resp:
    def __init__(self, status, body):
        self.status_code, self._body, self.text = status, body, str(body)

    def json(self):
        return self._body


class _Http:
    """Stands in for httpx.AsyncClient; records the order request."""
    calls, reply = [], _Resp(200, {"id": "order_T1", "amount": 0, "currency": "INR"})

    def __init__(self, *a, **k):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def post(self, url, auth=None, json=None):
        _Http.calls.append({"url": url, "auth": auth, "json": json})
        body = dict(_Http.reply._body)
        if _Http.reply.status_code == 200:
            body["amount"] = json["amount"]
        return _Resp(_Http.reply.status_code, body)


def sign(order_id, payment_id, secret=SECRET):
    return hmac.new(secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()


class RazorpayTests(unittest.TestCase):
    def setUp(self):
        self.db = _DB()
        self._orig = (server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET)
        server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET = self.db, "rzp_test_x", SECRET
        server.app.dependency_overrides[server.current_user] = lambda: {"id": "u1", "name": "Ana", "email": "ana@example.com"}
        _Http.calls, _Http.reply = [], _Resp(200, {"id": "order_T1", "amount": 0, "currency": "INR"})
        self.patch = mock.patch.object(server.httpx, "AsyncClient", _Http)
        self.patch.start()
        self.c = TestClient(server.app)

    def tearDown(self):
        self.patch.stop()
        server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET = self._orig
        server.app.dependency_overrides.clear()

    def order(self, plan="starter"):
        return self.c.post("/api/payments/razorpay/order", json={"plan_id": plan})

    def test_packs_are_on_sale_only_with_keys(self):
        self.assertTrue(all(p["available"] for p in self.c.get("/api/credits/plans").json()))
        server.RAZORPAY_KEY_SECRET = ""
        self.assertFalse(any(p["available"] for p in self.c.get("/api/credits/plans").json() if p["price_usd"]))
        self.assertEqual(self.order().status_code, 503)

    def test_order_is_in_rupees_and_never_exposes_the_secret(self):
        r = self.order()
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual((body["order_id"], body["currency"], body["key_id"]), ("order_T1", "INR", "rzp_test_x"))
        self.assertGreaterEqual(body["amount"], 100)
        self.assertEqual(body["amount"] % 100, 0)                       # whole rupees
        self.assertNotIn(SECRET, r.text)
        self.assertEqual(_Http.calls[0]["auth"], ("rzp_test_x", SECRET))
        self.assertEqual(self.db.payment_transactions.rows[0]["credits"], 21)

    def test_unknown_or_free_plan_is_refused(self):
        self.assertEqual(self.order("free").status_code, 400)
        self.assertEqual(self.order("nope").status_code, 400)

    def test_razorpay_errors(self):
        _Http.reply = _Resp(401, {"error": "auth"})
        self.assertEqual(self.order().status_code, 401)
        _Http.reply = _Resp(500, {"error": "boom"})
        self.assertEqual(self.order().status_code, 500)
        self.assertEqual(self.db.payment_transactions.rows, [])

    def test_valid_signature_adds_credits_once(self):
        self.order()
        data = {"razorpay_order_id": "order_T1", "razorpay_payment_id": "pay_1", "razorpay_signature": sign("order_T1", "pay_1")}
        r = self.c.post("/api/payments/razorpay/verify", json=data)
        self.assertEqual((r.status_code, r.json()["compute_credits"]), (200, 22.0), r.text)
        self.c.post("/api/payments/razorpay/verify", json=data)          # double submit
        self.assertEqual(self.db.users.rows[0]["compute_credits"], 22.0)
        self.assertEqual(self.db.payment_transactions.rows[0]["payment_status"], "paid")

    def test_bad_signature_or_missing_fields_add_nothing(self):
        self.order()
        bad = {"razorpay_order_id": "order_T1", "razorpay_payment_id": "pay_1", "razorpay_signature": sign("order_T1", "pay_1", "wrong")}
        self.assertEqual(self.c.post("/api/payments/razorpay/verify", json=bad).status_code, 400)
        self.assertEqual(self.c.post("/api/payments/razorpay/verify", json={"razorpay_order_id": "order_T1"}).status_code, 400)
        self.assertEqual(self.db.users.rows[0]["compute_credits"], 1.0)
        self.assertEqual(self.db.payment_transactions.rows[0]["payment_status"], "pending")


if __name__ == "__main__":
    unittest.main()
