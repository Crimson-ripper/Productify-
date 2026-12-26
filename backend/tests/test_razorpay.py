"""Razorpay credit packs: order creation and signature verification (no network)."""
import asyncio
import hashlib
import hmac
import json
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

import server  # noqa: E402
from tests.test_gamezone_node_sessions import _Coll, _Cursor  # noqa: E402

SECRET, HOOK_SECRET = "test_secret_value", "hook_secret_value"


def _hit(doc, query):
    """Mongo's rules for the operators the payment code uses, including $ne / equality on a list field."""
    for k, v in query.items():
        have = doc.get(k)
        same = lambda x: x in have if isinstance(have, list) else have == x
        if not isinstance(v, dict):
            if not same(v):
                return False
            continue
        if ("$in" in v and have not in v["$in"]) or ("$ne" in v and same(v["$ne"])):
            return False
        if ("$gte" in v and not have >= v["$gte"]) or ("$lte" in v and not have <= v["$lte"]) or ("$gt" in v and not have > v["$gt"]):
            return False
    return True


class _PayColl(_Coll):
    async def find_one(self, query, projection=None):
        return next((dict(r) for r in self.rows if _hit(r, query)), None)

    def find(self, query, projection=None):
        return _Cursor([r for r in self.rows if _hit(r, query)])

    async def update_one(self, query, update):
        for r in self.rows:
            if _hit(r, query):
                r.update(update.get("$set", {}))
                for k, v in update.get("$inc", {}).items():
                    r[k] = r.get(k, 0) + v
                for k, v in update.get("$addToSet", {}).items():
                    r[k] = r.get(k, []) + ([v] if v not in r.get(k, []) else [])
                return type("R", (), {"modified_count": 1})()
        return type("R", (), {"modified_count": 0})()


class _DB:
    def __init__(self):
        self.users = _PayColl([{"id": "u1", "name": "Ana", "email": "ana@example.com", "compute_credits": 1.0}])
        self.payment_transactions = _PayColl()
        self.credit_ledger = _Coll()
        self.instances = _Coll()


class _Resp:
    def __init__(self, status, body):
        self.status_code, self._body, self.text = status, body, str(body)

    def json(self):
        return self._body


class _Http:
    """Stands in for httpx.AsyncClient; records the order request."""
    calls, reply = [], _Resp(200, {"id": "order_T1", "amount": 0, "currency": "INR"})
    gets, payments = [], _Resp(200, {"items": []})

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

    async def get(self, url, auth=None):
        _Http.gets.append(url)
        return _Http.payments


def sign(order_id, payment_id, secret=SECRET):
    return hmac.new(secret.encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()


class RazorpayTests(unittest.TestCase):
    def setUp(self):
        self.db = _DB()
        self._orig = (server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET, server.RAZORPAY_WEBHOOK_SECRET)
        server.RAZORPAY_WEBHOOK_SECRET = HOOK_SECRET
        server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET = self.db, "rzp_test_x", SECRET
        server.app.dependency_overrides[server.current_user] = lambda: {"id": "u1", "name": "Ana", "email": "ana@example.com"}
        _Http.calls, _Http.reply = [], _Resp(200, {"id": "order_T1", "amount": 0, "currency": "INR"})
        _Http.gets, _Http.payments = [], _Resp(200, {"items": []})
        self.patch = mock.patch.object(server.httpx, "AsyncClient", _Http)
        self.patch.start()
        self.c = TestClient(server.app)

    def tearDown(self):
        self.patch.stop()
        server.db, server.RAZORPAY_KEY_ID, server.RAZORPAY_KEY_SECRET, server.RAZORPAY_WEBHOOK_SECRET = self._orig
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


    def pay(self):
        self.order()
        return self.c.post("/api/payments/razorpay/verify", json={
            "razorpay_order_id": "order_T1", "razorpay_payment_id": "pay_1", "razorpay_signature": sign("order_T1", "pay_1")})

    # ---- paid, but the browser never came back (2026-12-26) ----
    def payment(self, **over):
        tx = self.db.payment_transactions.rows[0]
        return {"id": "pay_1", "order_id": "order_T1", "status": "captured", "currency": "INR", "amount": round(tx["amount"] * 100),
                "amount_refunded": 0, **over}

    def hook(self, pay, event="payment.captured", secret=HOOK_SECRET):
        raw = json.dumps({"event": event, "payload": {"payment": {"entity": pay}}}).encode()
        return self.c.post("/api/payments/razorpay/webhook", content=raw, headers={
            "X-Razorpay-Signature": hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()})

    def balance(self):
        return self.db.users.rows[0]["compute_credits"]

    def test_webhook_credits_once_across_all_routes(self):
        self.order()
        self.assertEqual(self.hook(self.payment()).status_code, 200)
        self.assertEqual(self.balance(), 22.0)
        self.hook(self.payment())                                        # Razorpay sends it again
        self.hook(self.payment(), "order.paid")                          # and as a second event
        r = self.c.post("/api/payments/razorpay/verify", json={          # and the browser turns up late
            "razorpay_order_id": "order_T1", "razorpay_payment_id": "pay_1", "razorpay_signature": sign("order_T1", "pay_1")})
        self.assertEqual((r.status_code, self.balance(), len(self.db.credit_ledger.rows)), (200, 22.0, 1))
        self.assertEqual(self.db.payment_transactions.rows[0]["payment_status"], "paid")

    def test_webhook_refuses_what_it_should(self):
        self.order()
        self.assertEqual(self.hook(self.payment(), secret=SECRET).status_code, 400)          # signed with the wrong secret
        self.assertEqual(self.c.post("/api/payments/razorpay/webhook", content=b"{}").status_code, 400)
        for pay in (self.payment(amount=100), self.payment(currency="USD"), self.payment(status="authorized"),
                    self.payment(status="failed"), self.payment(order_id="order_other"), self.payment(amount_refunded=5)):
            self.assertEqual(self.hook(pay).status_code, 200)
        self.hook(self.payment(), "payment.failed")
        self.assertEqual((self.balance(), self.db.payment_transactions.rows[0]["payment_status"]), (1.0, "pending"))
        server.RAZORPAY_WEBHOOK_SECRET = ""
        self.assertEqual(self.hook(self.payment()).status_code, 503)

    def reconcile(self, minutes):
        return asyncio.run(server.reconcile_razorpay_orders(datetime.now(timezone.utc) + timedelta(minutes=minutes)))

    def test_check_of_unfinished_orders_credits_a_paid_one(self):
        self.order()
        _Http.payments = _Resp(200, {"items": [self.payment(id="pay_0", status="failed"), self.payment()]})
        self.assertEqual((self.reconcile(1), _Http.gets), (0, []))       # too fresh: the browser may still be paying
        self.assertEqual((self.reconcile(10), self.balance()), (1, 22.0))
        self.assertEqual((self.reconcile(20), self.balance(), len(_Http.gets)), (0, 22.0, 1))  # settled, not asked again

    def test_check_leaves_unpaid_and_old_orders_alone(self):
        self.order()
        self.assertEqual((self.reconcile(10), self.balance()), (0, 1.0))
        _Http.payments = _Resp(500, {})
        self.assertEqual(self.reconcile(10), 0)
        _Http.payments = _Resp(200, {"items": [self.payment()]})
        self.assertEqual((self.reconcile(4 * 24 * 60), self.balance()), (0, 1.0))

    def test_crash_after_crediting_does_not_credit_again(self):
        self.order()
        self.db.users.rows[0].update(compute_credits=22.0, credited_orders=["order_T1"])  # credited, order not yet marked
        self.hook(self.payment())
        self.assertEqual((self.balance(), self.db.payment_transactions.rows[0]["payment_status"]), (22.0, "paid"))

    def test_purchase_shows_in_history(self):
        self.pay()
        h = self.c.get("/api/credits/history").json()
        self.assertEqual([(e["kind"], e["delta"], e["balance_after"]) for e in h["entries"]], [("purchase", 21.0, 22.0)])
        self.assertEqual(h["payments"][0]["payment_status"], "paid")

    def admin(self, role="admin"):
        server.app.dependency_overrides[server.current_user] = lambda: {"id": "a1", "email": "boss@example.com", "role": role}

    def test_admin_sees_payments_and_totals(self):
        self.pay()
        self.assertEqual(self.c.get("/api/admin/payments").status_code, 403)    # ordinary user
        self.admin()
        r = self.c.get("/api/admin/payments").json()
        self.assertEqual((r["mode"], r["payments"][0]["email"], r["totals"]["all"]["count"]), ("test", "ana@example.com", 1))
        self.assertEqual(r["totals"]["all"]["credits"], 21.0)

    def test_admin_adjustment_is_logged_and_guarded(self):
        self.admin("sub-admin")
        self.assertEqual(self.c.post("/api/admin/credits/adjust", json={"email": "ana@example.com", "amount": 5, "reason": "x y"}).status_code, 403)
        self.admin()
        adj = lambda amount, reason="goodwill": self.c.post("/api/admin/credits/adjust", json={"email": "ana@example.com", "amount": amount, "reason": reason})
        self.assertEqual(adj(5, "").status_code, 400)          # reason required
        self.assertEqual(adj(-50).status_code, 400)            # can't go negative
        r = adj(5)
        self.assertEqual((r.status_code, r.json()["compute_credits"]), (200, 6.0), r.text)
        self.assertEqual(self.db.credit_ledger.rows[-1]["label"], "Adjusted by Productify: goodwill")
        self.assertEqual(self.c.get("/api/admin/credits/u1").json()["entries"][0]["delta"], 5.0)


    def test_balance_is_live_while_a_machine_runs(self):
        b = self.c.get("/api/credits/balance").json()
        self.assertEqual((b["compute_credits"], b["live_credits"], b["running"]), (1.0, 1.0, 0))
        with mock.patch.object(server, "spendable_credits", mock.AsyncMock(return_value=0.6)):
            self.db.instances.rows.append({"id": "i1", "user_id": "u1", "status": "running"})
            b = self.c.get("/api/credits/balance").json()
        self.assertEqual((b["compute_credits"], b["live_credits"], b["running"]), (1.0, 0.6, 1))


if __name__ == "__main__":
    unittest.main()
