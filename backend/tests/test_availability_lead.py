import os
for k, v in {"MONGO_URL": "mongodb://127.0.0.1:1", "DB_NAME": "productify_test", "JWT_SECRET": "test-secret", "ADMIN_EMAIL": "admin@example.com", "ADMIN_PASSWORD": "x"}.items():
    os.environ.setdefault(k, v)
import pytest
pytest.importorskip("mongomock_motor")
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient
import server

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(server, "db", AsyncMongoMockClient()["t"])
    server.LEAD_RATE.clear()
    return TestClient(server.app)

def post(c, **kw):
    body = {"name": "Ana", "consent": True, **kw}
    return c.post("/api/leads/availability", json=body)

def test_needs_email_or_whatsapp(client):
    assert post(client).status_code == 422

def test_whatsapp_only(client):
    r = post(client, whatsapp="+1 555 123 4567", workload="Train a model", gpu_needed="RTX 3090 (24 GB)")
    assert r.status_code == 200

def test_bad_phone_and_email(client):
    assert post(client, whatsapp="abc").status_code == 422
    assert post(client, email="nope").status_code == 422

def test_consent_required(client):
    assert post(client, email="a@b.co", consent=False).status_code == 422
