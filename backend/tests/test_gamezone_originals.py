"""Gamezone Originals: money rules, zip checks, uploads/review, votes, sales, promo minutes and
settling a session. No network/DB."""

import asyncio
import io
import os
import unittest
import zipfile
from datetime import datetime, timedelta, timezone

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:1")
os.environ.setdefault("DB_NAME", "productify_test")
os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("ADMIN_EMAIL", "admin@example.com")
os.environ.setdefault("ADMIN_PASSWORD", "x")

from fastapi.testclient import TestClient  # noqa: E402

import server  # noqa: E402
from gamezone import originals as gzo  # noqa: E402

_MISSING = object()


def _get(doc, key):
    cur = doc
    for part in key.split("."):
        if not isinstance(cur, dict) or part not in cur:
            return _MISSING
        cur = cur[part]
    return cur


def _match(doc, query):
    for k, v in query.items():
        have = _get(doc, k)
        have = None if have is _MISSING else have
        if isinstance(v, dict) and any(op.startswith("$") for op in v):
            if "$in" in v and have not in v["$in"]:
                return False
            if "$ne" in v and have == v["$ne"]:
                return False
            if "$gte" in v and (have is None or have < v["$gte"]):
                return False
        elif have != v:
            return False
    return True


def _set(doc, key, value):
    parts = key.split(".")
    for part in parts[:-1]:
        doc = doc.setdefault(part, {})
    doc[parts[-1]] = value


class _Cursor:
    def __init__(self, rows):
        self.rows = rows

    def sort(self, *a, **k):
        return self

    async def to_list(self, n):
        return [dict(r) for r in self.rows[:n]]


class _Coll:
    def __init__(self, rows=None):
        self.rows = rows or []

    async def find_one(self, query, projection=None, sort=None):
        rows = [r for r in self.rows if _match(r, query)]
        if sort:
            rows.sort(key=lambda r: r.get(sort[0][0]) or "", reverse=sort[0][1] < 0)
        return dict(rows[0]) if rows else None

    def find(self, query, projection=None):
        return _Cursor([r for r in self.rows if _match(r, query)])

    async def insert_one(self, doc):
        self.rows.append(dict(doc))

    async def count_documents(self, query):
        return sum(1 for r in self.rows if _match(r, query))

    async def delete_one(self, query):
        for i, r in enumerate(self.rows):
            if _match(r, query):
                del self.rows[i]
                return

    async def update_one(self, query, update, upsert=False):
        for r in self.rows:
            if _match(r, query):
                for k, v in update.get("$set", {}).items():
                    _set(r, k, v)
                for k, v in update.get("$inc", {}).items():
                    cur = _get(r, k)
                    _set(r, k, (0 if cur is _MISSING else cur) + v)
                return type("R", (), {"modified_count": 1})()
        if upsert:
            self.rows.append({**query, **update.get("$set", {})})
        return type("R", (), {"modified_count": 0})()


class _DB:
    def __init__(self):
        for name in ("originals", "original_votes", "original_purchases", "original_promo_claims", "original_reports",
                     "originals_ledger", "originals_settings", "original_creators", "instances", "gz_bad_machines"):
            setattr(self, name, _Coll())
        self.users = _Coll([
            {"id": "dev", "name": "Dev", "email": "d@example.com", "email_verified": True, "compute_credits": 20.0},
            {"id": "p1", "name": "Player", "email": "p@example.com", "email_verified": True, "compute_credits": 5.0},
            {"id": "p0", "name": "Broke", "email": "b@example.com", "email_verified": True, "compute_credits": 0.0},
        ])


def _game(**kw):
    g = {"id": "og-1", "slug": "star-garden", "title": "Star Garden", "tagline": "", "description": "A calm game about stars.",
         "genre": "Puzzle", "tags": [], "developer_id": "dev", "developer_name": "Dev", "status": "approved",
         "builds": {"windows": {"key": "originals/og-1/builds/windows-a.zip", "exe": "Star/Star.exe", "size": 10}},
         "cover_key": "originals/og-1/media/0123456789abcdef.png", "screenshot_keys": [],
         "likes": 0, "dislikes": 0, "play_seconds": 0, "plays": 0, "promo_minutes": 0, "promo_balance": 0.0,
         "monetized": False, "price": 0.0, "approved_at": "2026-12-03T00:00:00+00:00"}
    g.update(kw)
    return g


ALL_CHECKED = {k: True for k in server.REVIEW_CHECKS}


def _zip(files: dict) -> io.BytesIO:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    buf.seek(0)
    return buf


class RulesTests(unittest.TestCase):
    def test_sale_split_is_90_10(self):
        self.assertEqual(gzo.split_sale(10), (9.0, 1.0))

    def test_settle_promo_then_player_then_share(self):
        s = gzo.settle(cost=0.80, promo_reserved=0.30, monetized=True, play_share=0.05)
        self.assertEqual((s["promo_cost"], s["player_cost"], s["promo_refund"]), (0.30, 0.50, 0.0))
        self.assertEqual(s["dev_play_share"], 0.025)
        short = gzo.settle(cost=0.10, promo_reserved=0.30, monetized=False, play_share=0.05)
        self.assertEqual((short["promo_cost"], short["player_cost"], short["promo_refund"], short["dev_play_share"]), (0.10, 0.0, 0.20, 0.0))

    def test_monetize_needs_100_hours(self):
        self.assertFalse(gzo.can_monetize(99.9 * 3600))
        self.assertTrue(gzo.can_monetize(100 * 3600))

    def test_exe_path_stays_inside(self):
        self.assertEqual(gzo.clean_exe_path("\\Game\\./Game.exe"), "Game/Game.exe")
        for bad in ("", "../x.exe", "a/../../b"):
            with self.assertRaises(ValueError):
                gzo.clean_exe_path(bad)

    def test_inspect_zip_over_range_reads(self):
        data = _zip({"Star/Star.exe": b"MZ" + b"x" * 100, "Star/data.pak": b"y" * 50}).getvalue()
        reads = []

        def fetch(a, b):
            reads.append((a, b))
            return data[a:b + 1]

        info = gzo.inspect_zip(io.BufferedReader(gzo.RangeReader(len(data), fetch)), "Star/Star.exe", "windows")
        self.assertTrue(info["ok"] and info["exe_found"])
        self.assertEqual(info["programs"], ["Star/Star.exe"])
        missing = gzo.inspect_zip(_zip({"a.txt": b"1"}), "Star/Star.exe", "windows")
        self.assertFalse(missing["ok"])
        with self.assertRaises(ValueError):
            gzo.inspect_zip(io.BytesIO(b"not a zip"), "x", "linux")

    def test_share_links_and_pages(self):
        self.assertEqual(gzo.direct_link("https://pixeldrain.com/u/Ab12Cd"), "https://pixeldrain.com/api/file/Ab12Cd?download")
        self.assertTrue(gzo.direct_link("https://1drv.ms/u/s!AbC").startswith("https://api.onedrive.com/v1.0/shares/u!"))
        with self.assertRaises(ValueError):
            gzo.direct_link("https://gofile.io/d/xyz")
        mf = '<a class="input popsok" aria-label="Download file" href="https://download1234.mediafire.com/abc/x/Game.rar">Download</a>'
        self.assertEqual(gzo.resolve_page("https://www.mediafire.com/file/x/Game.rar/file", mf), "https://download1234.mediafire.com/abc/x/Game.rar")
        gd = ('<form id="download-form" action="https://drive.usercontent.google.com/download" method="get">'
              '<input type="hidden" name="id" value="FILEID"><input type="hidden" name="confirm" value="t">'
              '<input type="hidden" name="uuid" value="u-1"></form>')
        self.assertEqual(gzo.resolve_page("https://drive.usercontent.google.com/download?id=FILEID", gd),
                         "https://drive.usercontent.google.com/download?id=FILEID&confirm=t&uuid=u-1")
        self.assertEqual(gzo.resolve_page("https://example.com/x", "<html>ads</html>"), "")
        self.assertIn("Copy link address", gzo.page_error("https://example.com/x"))
        self.assertIn("support@productifynow.com", gzo.TOO_BIG)

    def test_archive_kinds_and_7z_listing(self):
        self.assertEqual([gzo.archive_kind(h) for h in (b"PK\x03\x04..", b"7z\xbc\xaf\x27\x1c", b"Rar!\x1a\x07\x01", b"<html>")],
                         ["zip", "7z", "rar", ""])
        import py7zr
        buf = io.BytesIO()
        with py7zr.SevenZipFile(buf, "w") as z:
            z.writestr(b"MZ" + b"x" * 64, "Star/Star.exe")
            z.writestr(b"MZ", "Star/UnityCrashHandler64.exe")
            z.writestr(b"d" * 10, "Star/data.pak")
        buf.seek(0)
        info = gzo.inspect_zip(buf, "", "windows", "7z")
        self.assertEqual(info["programs"], ["Star/Star.exe", "Star/UnityCrashHandler64.exe"])
        self.assertFalse(info["ok"])
        self.assertIn("Pick the file that starts the game.", info["warnings"])

    def test_prepare_script_unpacks_7z_and_rar(self):
        sc = gzo.prepare_script("https://r2.example/b", "windows", "G/G.exe")
        self.assertIn("377abcaf271c) KIND=7z", sc)
        self.assertIn('unar -q -f -D -o "$D"', sc)

    def test_prepare_script_quotes_and_proton(self):
        win = gzo.prepare_script("https://r2.example/b.zip?X-Amz=1&y=2", "windows", "My Game/Run It.exe")
        self.assertIn("'https://r2.example/b.zip?X-Amz=1&y=2'", win)
        self.assertIn("'My Game/Run It.exe'", win)
        self.assertIn("umu-run ''", win)
        self.assertTrue(win.rstrip().endswith("echo GZ_ORIGINAL_READY"))
        self.assertNotIn("umu", gzo.prepare_script("https://x/b.zip", "linux", "game.x86_64").split("gamezone-original <<")[0])


class _Base(unittest.TestCase):
    user = {"id": "p1", "name": "Player", "role": "buyer", "email_verified": True}

    def setUp(self):
        self.db = _DB()
        self._orig = (server.db, server.spawn, server.generate_r2_presigned_upload, server._r2_size)
        server.db = self.db
        server.spawn = lambda coro: coro.close()
        server.generate_r2_presigned_upload = lambda key, ctype, expires_in=0, bucket="": f"https://r2.example/{key}?sig"
        server._r2_size = lambda key: 1234
        server.app.dependency_overrides[server.current_user] = lambda: self.user
        server.app.dependency_overrides[server.optional_user] = lambda: self.user
        self.c = TestClient(server.app)

    def tearDown(self):
        server.db, server.spawn, server.generate_r2_presigned_upload, server._r2_size = self._orig
        server.app.dependency_overrides.clear()

    def as_user(self, uid, role="buyer"):
        self.user = {"id": uid, "name": uid, "role": role, "email_verified": True}


class StudioTests(_Base):
    def test_upload_flow_and_review(self):
        self.as_user("dev")
        g = self.c.post("/api/originals", json={"title": "Star Garden", "description": "A calm game about growing stars."}).json()["game"]
        self.assertEqual((g["status"], g["slug"]), ("draft", "star-garden"))
        self.assertEqual(self.c.post(f"/api/originals/{g['id']}/submit").status_code, 400)  # no cover or build yet
        up = self.c.post(f"/api/originals/{g['id']}/upload", json={"kind": "windows", "filename": "star.zip", "size": 10}).json()
        self.assertTrue(up["key"].startswith(f"originals/{g['id']}/builds/windows-"))
        bad = self.c.post(f"/api/originals/{g['id']}/files", json={"kind": "windows", "key": up["key"], "exe": "../evil.exe"})
        self.assertEqual(bad.status_code, 400)
        self.c.post(f"/api/originals/{g['id']}/files", json={"kind": "windows", "key": up["key"], "exe": "Star/Star.exe"})
        img = self.c.post(f"/api/originals/{g['id']}/upload", json={"kind": "cover", "filename": "c.png", "size": 10, "content_type": "image/png"}).json()
        self.c.post(f"/api/originals/{g['id']}/files", json={"kind": "cover", "key": img["key"]})
        self.assertEqual(self.c.post(f"/api/originals/{g['id']}/submit").status_code, 400)  # no minimum system yet
        bad = self.c.put(f"/api/originals/{g['id']}/requirements", json={"gpu_tier": "gtx480", "ram_gb": 16, "cpu_cores": 4, "disk_gb": 10})
        self.assertEqual(bad.status_code, 400)
        self.c.put(f"/api/originals/{g['id']}/requirements", json={"gpu_tier": "rtx3070", "vram_gb": 8, "ram_gb": 16, "cpu_cores": 6, "disk_gb": 12})
        self.assertEqual(self.c.post(f"/api/originals/{g['id']}/submit").json()["game"]["status"], "pending_review")
        self.assertEqual(self.c.get("/api/originals").json()["games"], [])  # not public before approval
        self.assertEqual(self.c.post(f"/api/admin/originals/{g['id']}/review", json={"action": "approve", "checklist": ALL_CHECKED}).status_code, 403)
        self.as_user("admin", role="admin")  # after a test session, the admin approves a higher minimum
        self.c.post(f"/api/admin/originals/{g['id']}/review", json={"action": "approve", "checklist": ALL_CHECKED, "machine_req": {
            "gpu_tier": "rtx3080", "vram_gb": 10, "ram_gb": 32, "cpu_cores": 8, "disk_gb": 12}})
        live = self.c.get("/api/originals").json()["games"]
        self.assertEqual([x["slug"] for x in live], ["star-garden"])
        self.assertEqual(live[0]["machine_req"]["gpu_tier"], "rtx3080")
        self.assertTrue(live[0]["runs_on"].startswith("RTX 3080 / RTX 4070 class or better"))
        self.as_user("dev")  # an edit to a live game waits as an update; the live version stays
        upd = self.c.put(f"/api/originals/{g['id']}", json={"title": "Star Garden", "description": "Now with comets and more stars."}).json()["game"]
        self.assertTrue(upd["has_update"])
        self.assertEqual(upd["description"], "Now with comets and more stars.")
        live = self.c.get("/api/originals").json()["games"]
        self.assertEqual(live[0]["description"], "A calm game about growing stars.")
        self.assertEqual(self.c.post(f"/api/originals/{g['id']}/submit").json()["game"]["update_status"], "pending_review")
        self.as_user("admin", role="admin")
        queue = self.c.get("/api/admin/originals").json()["games"]
        self.assertTrue(queue[0]["is_update"])
        self.c.post(f"/api/admin/originals/{g['id']}/review", json={"action": "approve", "checklist": ALL_CHECKED})
        live = self.c.get("/api/originals").json()["games"]
        self.assertEqual(live[0]["description"], "Now with comets and more stars.")
        self.assertIsNone(self.db.originals.rows[0]["pending"])

    def test_others_cannot_edit(self):
        self.db.originals.rows.append(_game())
        self.assertEqual(self.c.put("/api/originals/og-1", json={"title": "Mine now"}).status_code, 404)

    def test_price_any_time_share_after_100_hours(self):
        self.db.originals.rows.append(_game(play_seconds=50 * 3600))
        self.as_user("dev")
        self.assertEqual(self.c.post("/api/originals/og-1/price", json={"price": 4}).json()["game"]["price"], 4.0)  # day one
        self.assertEqual(self.c.post("/api/originals/og-1/monetize").status_code, 409)  # play-time share: not yet
        self.db.originals.rows[0]["play_seconds"] = 100 * 3600
        self.assertTrue(self.c.post("/api/originals/og-1/monetize").json()["game"]["monetized"])

    def test_default_share_is_a_tenth_of_a_percent(self):
        self.assertEqual(gzo.DEFAULT_PLAY_SHARE, 0.001)
        self.as_user("admin", role="admin")
        self.assertEqual(self.c.get("/api/admin/originals").json()["settings"]["play_share_pct"], 0.1)

    def test_promo_deposit_and_withdraw(self):
        self.db.originals.rows.append(_game())
        self.as_user("dev")
        self.assertEqual(self.c.post("/api/originals/og-1/promo", json={"minutes": 25}).status_code, 400)
        self.c.post("/api/originals/og-1/promo", json={"minutes": 20})
        g = self.c.post("/api/originals/og-1/promo/deposit", json={"amount": 5}).json()["game"]
        self.assertEqual((g["promo_minutes"], g["promo_balance"]), (20, 5.0))
        self.assertEqual(self.db.users.rows[0]["compute_credits"], 15.0)
        self.assertEqual(self.c.post("/api/originals/og-1/promo/withdraw", json={"amount": 6}).status_code, 409)
        self.c.post("/api/originals/og-1/promo/withdraw", json={"amount": 2})
        self.assertEqual(self.db.users.rows[0]["compute_credits"], 17.0)


class PlayerTests(_Base):
    def test_vote_needs_a_session_and_counts_once(self):
        self.db.originals.rows.append(_game())
        self.assertEqual(self.c.post("/api/originals/og-1/vote", json={"value": 1}).status_code, 403)
        self.db.instances.rows.append({"id": "gs-1", "original_id": "og-1", "user_id": "p1", "started_at": "2026-12-03T00:00:00+00:00"})
        self.c.post("/api/originals/og-1/vote", json={"value": 1})
        self.c.post("/api/originals/og-1/vote", json={"value": 1})
        self.assertEqual((self.db.originals.rows[0]["likes"], self.db.originals.rows[0]["dislikes"]), (1, 0))
        r = self.c.post("/api/originals/og-1/vote", json={"value": -1}).json()
        self.assertEqual((r["likes"], r["dislikes"]), (0, 1))
        self.as_user("dev")
        self.assertEqual(self.c.post("/api/originals/og-1/vote", json={"value": 1}).status_code, 403)

    def test_buy_paid_game_records_held_90_percent(self):
        self.db.originals.rows.append(_game(price=4.0))  # not monetized: sales work from day one
        self.assertFalse(self.c.get("/api/originals/star-garden").json()["viewer"]["owned"])
        self.assertTrue(self.c.post("/api/originals/og-1/buy").json()["owned"])
        self.assertEqual(self.db.users.rows[1]["compute_credits"], 1.0)
        sale = self.db.originals_ledger.rows[0]
        self.assertEqual((sale["type"], sale["amount"], sale["status"], sale["developer_id"]), ("sale", 3.6, "held", "dev"))
        self.c.post("/api/originals/og-1/buy")  # already owned: no second charge
        self.assertEqual(self.db.users.rows[1]["compute_credits"], 1.0)
        self.assertTrue(self.c.get("/api/originals/star-garden").json()["viewer"]["owned"])


class SessionTests(_Base):
    def _start(self, uid, **game):
        self.db.originals.rows[:] = [_game(**game)]
        self.as_user(uid)
        return asyncio.run(server.originals_start("og-1", self.user, hourly_price=1.20))

    def test_paid_game_needs_purchase_or_promo(self):
        with self.assertRaises(server.HTTPException) as e:
            self._start("p1", monetized=True, price=4.0)
        self.assertEqual(e.exception.status_code, 402)
        s = self._start("p1", monetized=True, price=4.0, promo_minutes=15, promo_balance=10.0)
        self.assertEqual((s["promo_reserved"], s["promo_only"], s["original_platform"]), (0.3, True, "windows"))
        self.assertEqual(self.db.originals.rows[0]["promo_balance"], 9.7)

    def test_free_game_promo_for_player_without_credits(self):
        s = self._start("p0", promo_minutes=30, promo_balance=0.4)  # deposit smaller than 30 minutes
        self.assertEqual((s["promo_reserved"], s["promo_only"]), (0.4, True))
        with self.assertRaises(server.HTTPException):
            self._start("p0")  # no promo, no credits
        self.assertFalse(self._start("p1", promo_minutes=15, promo_balance=5)["promo_only"])  # has credits: plays on after

    def test_promo_once_per_visitor(self):
        self.db.original_promo_claims.rows.append({"original_id": "og-1", "user_id": "p1", "session_id": "gs-0"})
        self.assertEqual(self._start("p1", promo_minutes=15, promo_balance=5)["promo_reserved"], 0.0)

    def test_finish_settles_promo_share_and_hours(self):
        self.db.originals.rows.append(_game(monetized=True, price=0.0, promo_balance=0.0))
        inst = {"id": "gs-1", "kind": "game", "provider": "node", "status": "running", "user_id": "p1",
                "original_id": "og-1", "original_developer_id": "dev", "promo_reserved": 0.30, "hourly_price": 1.2}
        self.db.instances.rows.append(dict(inst))
        now = datetime.now(timezone.utc).isoformat()
        charged = asyncio.run(server.finish_instance(inst, 3600, 1.20, now, reason="test", destroy=False))
        self.assertEqual(charged, 1.20)  # finish_instance returns the session's cost
        self.assertEqual(self.db.users.rows[1]["compute_credits"], round(5.0 - 0.90, 4))
        ledger = {r["type"]: r["amount"] for r in self.db.originals_ledger.rows}
        self.assertEqual(ledger, {"promo_play": -0.3, "play_share": 0.0009})  # 0.1% of the $0.90 the player paid
        self.assertEqual((self.db.originals.rows[0]["play_seconds"], self.db.originals.rows[0]["plays"]), (3600, 1))

    def test_developer_play_does_not_count(self):
        self.db.originals.rows.append(_game())
        inst = {"id": "gs-2", "kind": "game", "provider": "node", "status": "running", "user_id": "dev",
                "original_id": "og-1", "promo_reserved": 0.0, "hourly_price": 1.0}
        self.db.instances.rows.append(dict(inst))
        asyncio.run(server.finish_instance(inst, 1800, 0.5, datetime.now(timezone.utc).isoformat(), reason="t", destroy=False))
        self.assertEqual(self.db.originals.rows[0]["play_seconds"], 0)

    def test_promo_only_session_ends_when_minutes_are_used(self):
        start = (datetime.now(timezone.utc) - timedelta(minutes=16)).isoformat()
        self.db.originals.rows.append(_game())
        self.db.instances.rows.append({"id": "gs-3", "kind": "game", "provider": "vast", "status": "running", "user_id": "p0",
                                       "original_id": "og-1", "promo_reserved": 0.30, "promo_only": True,
                                       "hourly_price": 1.2, "started_at": start, "total_runtime_seconds": 0, "cost_accumulated": 0})
        orig = server.gamezone_idle_check
        server.gamezone_idle_check = lambda inst, now: asyncio.sleep(0)
        try:
            asyncio.run(server.gamezone_session_limit())
        finally:
            server.gamezone_idle_check = orig
        row = self.db.instances.rows[0]
        self.assertEqual((row["status"], row["end_reason"]), ("terminated", "the free play time ended"))
        self.assertEqual(self.db.users.rows[2]["compute_credits"], 0.0)  # the visitor paid nothing


class ImportTests(_Base):
    def setUp(self):
        super().setUp()
        self._dl = (server._download_to_r2, server._github_latest, server.spawn, server._list_build)
        self.downloads = []
        server._download_to_r2 = lambda url, key, progress=None: self.downloads.append((url, key)) or (key + ".zip", 5000, "zip")
        server._list_build = lambda key, platform: {"programs": ["Game/g.sh", "Game/tools/x.sh"], "kind": "zip", "unpacked_bytes": 9, "list_error": None}
        self.jobs = []
        server.spawn = self.jobs.append

    def tearDown(self):
        server._download_to_r2, server._github_latest, server.spawn, server._list_build = self._dl
        super().tearDown()

    def run_jobs(self):
        while self.jobs:
            asyncio.run(self.jobs.pop(0))

    def test_build_from_dropbox_link(self):
        self.db.originals.rows.append(_game(status="draft", builds={}))
        self.as_user("dev")
        bad = self.c.post("/api/originals/og-1/builds/linux/link", json={"url": "ftp://x/y.zip", "exe": "g.sh"})
        self.assertEqual(bad.status_code, 400)
        r = self.c.post("/api/originals/og-1/builds/linux/link", json={"url": "https://www.dropbox.com/s/a/g.zip?dl=0", "exe": "Game/g.sh"})
        self.assertEqual(r.json()["game"]["imports"]["linux"]["state"], "running")
        self.run_jobs()
        self.assertTrue(self.downloads[0][0].endswith("dl=1"))
        g = self.db.originals.rows[0]
        self.assertEqual((g["builds"]["linux"]["exe"], g["builds"]["linux"]["size"], g["imports"]["linux"]["state"]), ("Game/g.sh", 5000, "done"))

    def test_link_failure_is_reported(self):
        def boom(url, key, progress=None):
            raise ValueError("That link didn't give a .zip file (it may be a web page). Use a direct download link.")
        server._download_to_r2 = boom
        self.db.originals.rows.append(_game(status="draft", builds={}))
        self.as_user("dev")
        self.c.post("/api/originals/og-1/builds/windows/link", json={"url": "https://example.com/page", "exe": "G.exe"})
        self.run_jobs()
        self.assertEqual(self.db.originals.rows[0]["imports"]["windows"]["state"], "failed")
        self.assertNotIn("windows", self.db.originals.rows[0]["builds"])

    def test_link_without_start_file_then_pick_from_list(self):
        self.db.originals.rows.append(_game(status="draft", builds={}))
        self.as_user("dev")
        r = self.c.post("/api/originals/og-1/builds/linux/link", json={"url": "https://pixeldrain.com/u/abcd1234"})
        self.assertEqual(r.status_code, 200)
        self.run_jobs()
        self.assertEqual(self.downloads[0][0], "https://pixeldrain.com/api/file/abcd1234?download")
        b = self.c.get("/api/originals/studio/mine").json()["games"][0]["builds"]["linux"]
        self.assertEqual((b["exe"], b["programs"][0]), ("", "Game/g.sh"))
        self.assertEqual(self.c.put("/api/originals/og-1/builds/linux/exe", json={"exe": "../x"}).status_code, 400)
        b = self.c.put("/api/originals/og-1/builds/linux/exe", json={"exe": "Game/g.sh"}).json()["game"]["builds"]["linux"]
        self.assertEqual(b["exe"], "Game/g.sh")

    def test_network_drop_is_retried(self):
        calls = []

        def flaky(url, key, progress=None):
            calls.append(url)
            if len(calls) == 1:
                raise ConnectionError("reset")
            return key + ".7z", 77, "7z"
        server._download_to_r2 = flaky
        sleep, server.asyncio.sleep = server.asyncio.sleep, (lambda s: sleep(0))
        try:
            self.db.originals.rows.append(_game(status="draft", builds={}))
            self.as_user("dev")
            self.c.post("/api/originals/og-1/builds/windows/link", json={"url": "https://example.com/g.7z", "exe": "G.exe"})
            self.run_jobs()
        finally:
            server.asyncio.sleep = sleep
        g = self.db.originals.rows[0]
        self.assertEqual((len(calls), g["imports"]["windows"]["state"], g["builds"]["windows"]["key"][-3:]), (2, "done", ".7z"))

    def test_mega_link_is_refused_with_advice(self):
        self.db.originals.rows.append(_game(status="draft", builds={}))
        self.as_user("dev")
        r = self.c.post("/api/originals/og-1/builds/windows/link", json={"url": "https://mega.nz/file/abc#key"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("MEGA", r.json()["detail"])

    def test_github_release_becomes_update_of_live_game(self):
        self.db.originals.rows.append(_game())  # live, with a Windows build
        self.as_user("dev")
        cfg = self.c.put("/api/originals/og-1/github", json={"repo": "https://github.com/kite/star-garden", "windows_match": "win",
                                                             "windows_exe": "Star/Star.exe"}).json()["game"]["github"]
        self.assertEqual(cfg["repo"], "kite/star-garden")
        server._github_latest = lambda repo: {"tag_name": "v1.2", "assets": [
            {"name": "star-win.zip", "browser_download_url": "https://github.com/kite/star-garden/releases/download/v1.2/star-win.zip"},
            {"name": "star-linux.zip", "browser_download_url": "https://x/linux.zip"}]}
        res = self.c.post("/api/originals/og-1/github/fetch").json()
        self.assertEqual((res["release"], res["started"]), ("v1.2", ["windows"]))
        self.run_jobs()
        g = self.db.originals.rows[0]
        self.assertEqual(g["builds"]["windows"]["key"], "originals/og-1/builds/windows-a.zip")  # live build untouched
        self.assertEqual(g["pending"]["builds__windows"]["tag"], "v1.2")
        self.assertEqual(g["github"]["windows_tag"], "v1.2")
        self.assertEqual(self.c.post("/api/originals/og-1/github/fetch").json()["started"], [])  # already on v1.2

    def test_webhook_needs_signature(self):
        import hashlib as h
        import hmac
        self.db.originals.rows.append(_game(github={"repo": "kite/x", "secret": "s3cret", "windows_exe": "a.exe", "windows_match": ""}))
        body = b'{"action":"published"}'
        self.assertEqual(self.c.post("/api/originals/og-1/github/hook", content=body, headers={"X-GitHub-Event": "release"}).status_code, 401)
        sig = "sha256=" + hmac.new(b"s3cret", body, h.sha256).hexdigest()
        server._github_latest = lambda repo: {"tag_name": "v2", "assets": [{"name": "x.zip", "browser_download_url": "https://x/x.zip"}]}
        r = self.c.post("/api/originals/og-1/github/hook", content=body, headers={"X-GitHub-Event": "release", "X-Hub-Signature-256": sig})
        self.assertEqual(r.json()["started"], ["windows"])


class ScanTests(unittest.TestCase):
    def test_scan_build_reads_zip_from_r2(self):
        data = _zip({"Star/Star.exe": b"MZ" + b"x" * 100}).getvalue()

        class R2:
            def head_object(self, Bucket, Key):
                return {"ContentLength": len(data)}

            def get_object(self, Bucket, Key, Range=None):
                if Range:
                    a, b = map(int, Range.split("=")[1].split("-"))
                    return {"Body": io.BytesIO(data[a:b + 1])}
                return {"Body": io.BytesIO(data)}

        orig = server.init_r2_storage
        server.init_r2_storage = lambda: R2()
        try:
            out = server._scan_build("k", "Star/Star.exe", "windows")
        finally:
            server.init_r2_storage = orig
        self.assertTrue(out["ok"])
        self.assertEqual(len(out["sha256"]), 64)


class TestCodeTests(_Base):
    """Admin test codes for an Original: the machine unpacks the game, then PG Connect opens it directly."""

    def setUp(self):
        super().setUp()
        self.as_user("admin", role="admin")
        self.jobs, self.prepared = [], []
        self._o = (server.spawn, server.gz_play.check_ready, server.gz_play.prepare_original, server.generate_r2_presigned_download)
        server.spawn = self.jobs.append
        server.gz_play.check_ready = lambda host, port: {"ready": True, "host_key": "A" * 43 + "=", "detail": ""}
        server.gz_play.prepare_original = lambda *a: self.prepared.append(a)
        server.generate_r2_presigned_download = lambda key, expires_in=0, bucket="": f"https://r2.example/{key}"
        self.db.originals.rows.append(_game(status="pending_review", dependencies={"windows": ["vcrun2022"], "linux": []}))

    def tearDown(self):
        server.spawn, server.gz_play.check_ready, server.gz_play.prepare_original, server.generate_r2_presigned_download = self._o
        super().tearDown()

    def test_original_code_sets_up_then_opens_the_game(self):
        r = self.c.post("/api/admin/gamezone/test-sessions", json={"host": "164.52.192.64", "gpu": "NVIDIA L4", "original_id": "og-1"}).json()
        self.assertEqual((r["status"], r["original_title"]), ("starting", "Star Garden"))
        asyncio.run(self.jobs.pop(0))
        host, port, url, platform, exe, deps = self.prepared[0]
        self.assertEqual((host, platform, exe, deps), ("164.52.192.64", "windows", "Star/Star.exe", ["vcrun2022"]))
        inst = self.db.instances.rows[0]
        self.assertEqual(inst["status"], "running")
        self.assertEqual(self.c.get("/api/admin/gamezone/test-sessions").json()[0]["original_title"], "Star Garden")

    def test_setup_failure_ends_the_code(self):
        def boom(*a):
            raise RuntimeError("couldn't set up the game (disk full)")
        server.gz_play.prepare_original = boom
        self.c.post("/api/admin/gamezone/test-sessions", json={"host": "164.52.192.64", "original_id": "og-1"})
        asyncio.run(self.jobs.pop(0))
        inst = self.db.instances.rows[0]
        self.assertEqual((inst["status"], inst["end_reason"]), ("terminated", "the game couldn't be set up"))

    def test_unknown_or_empty_original_refused(self):
        self.assertEqual(self.c.post("/api/admin/gamezone/test-sessions", json={"host": "164.52.192.64", "original_id": "og-x"}).status_code, 404)
        self.db.originals.rows[0]["builds"] = {}
        self.assertEqual(self.c.post("/api/admin/gamezone/test-sessions", json={"host": "164.52.192.64", "original_id": "og-1"}).status_code, 409)

    def test_prepare_script_adds_sunshine_app_when_missing(self):
        sc = gzo.prepare_script("https://x/b.zip", "linux", "G/run.sh")
        self.assertIn("'name': 'Original'", sc)
        self.assertIn("systemctl restart gamezone-kiosk", sc)


class DependencyTests(_Base):
    def test_deps_are_checked_and_installed(self):
        self.db.originals.rows.append(_game(status="draft"))
        self.as_user("dev")
        self.assertEqual(self.c.put("/api/originals/og-1/dependencies", json={"windows": ["rm -rf /"]}).status_code, 400)
        g = self.c.put("/api/originals/og-1/dependencies", json={"windows": ["vcrun2022", "dotnet48"], "linux": ["libsdl2-2.0-0"]}).json()["game"]
        self.assertEqual(g["dependencies"], {"windows": ["dotnet48", "vcrun2022"], "linux": ["libsdl2-2.0-0"]})
        win = gzo.prepare_script("https://x/b.zip", "windows", "G/g.exe", ["vcrun2022", "dotnet48"])
        self.assertIn("umu-run winetricks -q dotnet48 vcrun2022", win)
        lin = gzo.prepare_script("https://x/b.zip", "linux", "G/run.sh", ["libsdl2-2.0-0"])
        self.assertIn("for p in libsdl2-2.0-0; do dpkg -s", lin)
        self.assertIn("systemctl stop unattended-upgrades", lin)
        with self.assertRaises(ValueError):
            gzo.prepare_script("https://x/b.zip", "linux", "G/run.sh", ["vcrun2022"])


class MultipartTests(_Base):
    """Builds over 512 MB upload in parts (up to 50 GB) and can resume."""

    def setUp(self):
        super().setUp()
        calls = self.calls = []

        class R2:
            def create_multipart_upload(self, **kw):
                calls.append(("create", kw["Key"])); return {"UploadId": "up-1"}

            def generate_presigned_url(self, op, ExpiresIn, Params):
                return f"https://r2.example/{op}/{Params['PartNumber']}"

            def list_parts(self, **kw):
                return {"Parts": [{"PartNumber": 1, "ETag": '"e1"', "Size": 1}], "IsTruncated": False}

            def complete_multipart_upload(self, **kw):
                calls.append(("complete", [p["PartNumber"] for p in kw["MultipartUpload"]["Parts"]]))

        self._r2 = server.init_r2_storage
        server.init_r2_storage = lambda: R2()
        self.db.originals.rows.append(_game(status="draft", builds={}))
        self.as_user("dev")

    def tearDown(self):
        server.init_r2_storage = self._r2
        super().tearDown()

    def test_big_build_in_parts(self):
        too_big = self.c.post("/api/originals/og-1/upload", json={"kind": "windows", "filename": "g.zip", "size": 51 * 1024 ** 3})
        self.assertEqual(too_big.status_code, 413)
        r = self.c.post("/api/originals/og-1/upload", json={"kind": "windows", "filename": "g.zip", "size": 20 * 1024 ** 3}).json()
        self.assertTrue(r["multipart"])
        self.assertEqual((r["upload_id"], r["parts"]), ("up-1", 160))
        urls = self.c.post("/api/originals/og-1/upload/parts", json={"key": r["key"], "upload_id": "up-1", "numbers": [1, 2]}).json()["urls"]
        self.assertEqual(sorted(urls), ["1", "2"])
        self.assertEqual(self.c.get("/api/originals/og-1/upload/parts", params={"key": r["key"], "upload_id": "up-1"}).json()["parts"][0]["n"], 1)
        self.c.post("/api/originals/og-1/upload/complete", json={"key": r["key"], "upload_id": "up-1", "parts": [{"n": 2, "etag": "b"}, {"n": 1, "etag": "a"}]})
        self.assertEqual(self.calls[-1], ("complete", [1, 2]))
        bad = self.c.post("/api/originals/og-1/upload/parts", json={"key": "originals/og-9/builds/x.zip", "upload_id": "u", "numbers": [1]})
        self.assertEqual(bad.status_code, 400)


class AdminReviewTests(_Base):
    def setUp(self):
        super().setUp()
        self.as_user("admin", role="admin")
        self.db.originals.rows.append(_game(status="pending_review", requirements={"gpu_tier": "rtx3060", "vram_gb": 8, "ram_gb": 16, "cpu_cores": 4, "disk_gb": 10}))
        self._dl = server.generate_r2_presigned_download
        server.generate_r2_presigned_download = lambda key, expires_in=0, bucket="": f"https://r2.example/{bucket}/{key}"

    def tearDown(self):
        server.generate_r2_presigned_download = self._dl
        super().tearDown()

    def test_publish_needs_every_check(self):
        half = {"starts": True, "controls": True}
        r = self.c.post("/api/admin/originals/og-1/review", json={"action": "approve", "checklist": half})
        self.assertEqual(r.status_code, 400)
        self.assertIn("No harmful", r.json()["detail"])
        self.assertEqual(self.db.originals.rows[0]["status"], "pending_review")
        self.c.post("/api/admin/originals/og-1/review", json={"action": "approve", "checklist": ALL_CHECKED})
        g = self.db.originals.rows[0]
        self.assertEqual(g["status"], "approved")
        self.assertEqual([h["action"] for h in g["review_history"]], ["approve"])  # the blocked try isn't recorded

    def test_admin_fixes_keep_the_game_in_review(self):
        g = self.c.put("/api/admin/originals/og-1/dependencies", json={"windows": ["vcrun2022", "d3dx9"]}).json()["game"]
        self.assertEqual(g["dependencies"]["windows"], ["d3dx9", "vcrun2022"])
        self.assertEqual(g["status"], "pending_review")
        g = self.c.put("/api/admin/originals/og-1/machine-req", json={"gpu_tier": "rtx3070", "vram_gb": 8, "ram_gb": 16, "cpu_cores": 6, "disk_gb": 10}).json()["game"]
        self.assertEqual(g["machine_req"]["gpu_tier"], "rtx3070")
        self.as_user("p1")
        self.assertEqual(self.c.put("/api/admin/originals/og-1/dependencies", json={"windows": []}).status_code, 403)

    def test_download_and_detail(self):
        r = self.c.get("/api/admin/originals/og-1/builds/windows/download").json()
        self.assertIn("originals/og-1/builds/windows-a.zip", r["url"])
        d = self.c.get("/api/admin/originals/og-1").json()
        self.assertEqual(sorted(d["checks"]), sorted(server.REVIEW_CHECKS))
        self.assertIn("vcrun2022", d["rules"]["win_deps"])

    def test_admin_can_test_a_game_in_review_without_counting_play(self):
        self.db.users.rows.append({"id": "admin", "compute_credits": 5.0})
        s = asyncio.run(server.originals_start("og-1", {"id": "admin", "role": "admin"}, 1.0))
        self.assertTrue(s["original_review"])
        with self.assertRaises(server.HTTPException):  # players can't
            asyncio.run(server.originals_start("og-1", {"id": "p1", "role": "buyer"}, 1.0))
        inst = {"id": "gs-9", "kind": "game", "provider": "node", "status": "running", "user_id": "admin",
                "original_id": "og-1", "original_review": True, "hourly_price": 1.0}
        self.db.instances.rows.append(dict(inst))
        asyncio.run(server.finish_instance(inst, 3600, 1.0, "2026-12-05T00:00:00+00:00", reason="t", destroy=False))
        self.assertEqual(self.db.originals.rows[0]["play_seconds"], 0)
        self.assertEqual(self.db.originals_ledger.rows, [])
        self.assertEqual(self.db.users.rows[-1]["compute_credits"], 4.0)  # the admin pays for the machine


class CreatorPageTests(_Base):
    """Creator pages (2027-01-01): made from live games, changed only after an admin approves."""
    page = {"name": "Star Makers", "bio": "We grow stars.", "links": ["stars.example.com", ""], "color": "#a893ff", "banner": "game:og-1", "pin": "og-1"}

    def setUp(self):
        super().setUp()
        self.db.originals.rows += [_game(likes=3, dislikes=1, play_seconds=7200), _game(id="og-2", slug="hidden", title="Hidden", status="draft", approved_at=None)]

    def send(self, **kw):
        return self.c.put("/api/originals/studio/page", json={**self.page, **kw})

    def waiting(self):
        self.as_user("admin", role="admin")
        return self.c.get("/api/admin/original-pages").json()["pages"]

    def test_page_exists_for_live_games_only(self):
        rows = self.c.get("/api/originals/creators").json()["creators"]
        self.assertEqual([(c["slug"], c["name"], len(c["games"]), c["play_hours"], c["liked"]) for c in rows], [("dev", "Dev", 1, 2.0, 75)])
        self.assertNotIn("user_id", rows[0])
        self.assertEqual(self.c.get("/api/originals").json()["games"][0]["creator"], "dev")
        self.assertEqual(self.c.get("/api/originals/star-garden").json()["game"]["creator"], "dev")
        self.assertEqual(len(self.db.original_creators.rows), 1)
        self.db.originals.rows[0]["status"] = "removed"
        self.assertEqual(self.c.get("/api/originals/creators/dev").status_code, 404)

    def test_same_name_gets_its_own_address(self):
        self.db.originals.rows.append(_game(id="og-3", slug="other", developer_id="dev2"))
        self.assertEqual(sorted(c["slug"] for c in self.c.get("/api/originals/creators").json()["creators"]), ["dev", "dev-2"])

    def test_change_waits_then_goes_live(self):
        self.as_user("dev")
        r = self.send().json()
        self.assertEqual((r["page"]["pending_status"], r["page"]["edit"]["links"], r["public"]["name"]), ("waiting", ["https://stars.example.com"], "Dev"))
        self.assertEqual(self.c.get("/api/originals/creators/dev").json()["creator"]["name"], "Dev")
        self.assertEqual(self.c.get("/api/admin/original-pages").status_code, 403)
        w = self.waiting()[0]
        self.assertEqual((w["public"]["name"], w["next"]["name"], w["next"]["pin"]), ("Dev", "Star Makers", "og-1"))
        self.assertEqual(self.c.post(f"/api/admin/original-pages/{w['id']}/review", json={"action": "approve", "submitted_at": w["submitted_at"]}).status_code, 200)
        c = self.c.get("/api/originals/creators/dev").json()["creator"]  # the address stays the same
        self.assertEqual((c["name"], c["banner"], c["color"], c["games"][0]["developer_name"]), ("Star Makers", "game:og-1", "#a893ff", "Star Makers"))
        self.assertEqual(self.c.get("/api/originals").json()["games"][0]["developer_name"], "Star Makers")
        self.assertEqual(self.waiting(), [])

    def test_admin_cannot_approve_a_version_they_did_not_see(self):
        self.as_user("dev")
        self.send()
        w = self.waiting()[0]
        self.as_user("dev")
        self.send(name="Something else")
        self.as_user("admin", role="admin")
        url = f"/api/admin/original-pages/{w['id']}/review"
        self.assertEqual(self.c.post(url, json={"action": "approve", "submitted_at": w["submitted_at"]}).status_code, 409)
        self.assertEqual(self.db.original_creators.rows[0]["name"], "Dev")

    def test_send_back_and_withdraw(self):
        self.as_user("dev")
        self.send()
        w = self.waiting()[0]
        url = f"/api/admin/original-pages/{w['id']}/review"
        self.assertEqual(self.c.post(url, json={"action": "reject", "submitted_at": w["submitted_at"]}).status_code, 400)  # needs a reason
        self.c.post(url, json={"action": "reject", "notes": "Use your own art", "submitted_at": w["submitted_at"]})
        self.as_user("dev")
        p = self.c.get("/api/originals/studio/page").json()["page"]
        self.assertEqual((p["pending_status"], p["review_notes"], p["edit"]["name"]), ("returned", "Use your own art", "Star Makers"))
        self.send()
        self.assertEqual(self.c.post("/api/originals/studio/page/withdraw").json()["page"]["pending_status"], "draft")
        self.assertEqual(self.waiting(), [])

    def test_bad_input_is_refused(self):
        self.as_user("dev")
        for bad in ({"links": ["javascript:alert(1)"]}, {"links": ["ftp://a.com"]}, {"links": ["https://me:pw@a.com"]}, {"pin": "og-2"}, {"banner": "game:og-2"},
                    {"banner": "picture"}, {"banner": "nope"}, {"name": "   "}, {"avatar_key": "originals/og-1/media/0123456789abcdef.png"}):
            self.assertEqual(self.send(**bad).status_code, 400, bad)
        self.assertEqual(self.send(color="red;x").status_code, 422)
        self.as_user("p1")  # no games: no page
        self.assertIsNone(self.c.get("/api/originals/studio/page").json()["page"])
        self.assertEqual(self.send().status_code, 409)

    def test_own_pictures(self):
        self.as_user("dev")
        up = self.c.post("/api/originals/studio/page/upload", json={"size": 10, "content_type": "image/png"}).json()
        self.assertEqual(self.c.post("/api/originals/studio/page/upload", json={"size": 10, "content_type": "image/svg+xml"}).status_code, 400)
        r = self.send(banner="picture", banner_key=up["key"]).json()
        self.assertEqual(r["page"]["edit"]["banner_key"], up["key"])
        self.assertIsNone(r["public"]["banner_image"])
        server._r2_size = lambda key: 99 * 1024 ** 2
        self.assertEqual(self.send(avatar_key=up["key"].replace(up["key"][-20:], "0123456789abcdef.png")).status_code, 413)

    def test_featured_game(self):
        self.assertIsNone(self.c.get("/api/originals").json()["featured"])
        self.assertEqual(self.c.put("/api/admin/originals/featured", json={"original_id": "og-1"}).status_code, 403)
        self.as_user("admin", role="admin")
        self.assertEqual(self.c.put("/api/admin/originals/featured", json={"original_id": "og-2"}).status_code, 404)
        self.c.put("/api/admin/originals/featured", json={"original_id": "og-1"})
        self.assertEqual(self.c.get("/api/originals").json()["featured"], "og-1")
        self.assertTrue(self.c.get("/api/originals/star-garden").json()["viewer"]["featured"])

    def test_game_cannot_take_a_page_address(self):
        self.as_user("dev")
        self.assertEqual(self.c.post("/api/originals", json={"title": "Creators"}).json()["game"]["slug"], "creators-game")


class RequirementTests(unittest.TestCase):
    def test_meets(self):
        req = gzo.clean_requirements({"gpu_tier": "rtx3070", "vram_gb": 8, "ram_gb": 16, "cpu_cores": 6, "disk_gb": 20})
        ok = {"score": 135, "vram_gb": 16, "ram_gb": 32, "cpu_cores": 8}  # RTX 4060 Ti, scored below 3070 class (138)
        self.assertFalse(gzo.meets(ok, req))
        self.assertTrue(gzo.meets({**ok, "score": 170}, req))
        self.assertFalse(gzo.meets({**ok, "score": 170, "ram_gb": 8}, req))
        self.assertTrue(gzo.meets(ok, None))
        with self.assertRaises(ValueError):
            gzo.clean_requirements({"gpu_tier": "rtx3060", "disk_gb": 500})


class ReaperTests(_Base):
    def test_reaper_only_destroys_website_machines(self):
        destroyed = []
        orig = (server.vast_market.list_ours, server.vast_market.destroy)
        server.vast_market.list_ours = lambda: [{"id": 1, "label": "pfy-gs-0123456789"}, {"id": 2, "label": "pfy-comfy-ads"},
                                                {"id": 3, "label": "pfy-original-test"}, {"id": 4, "label": "pfy-inst-abcdef0123"}]
        server.vast_market.destroy = destroyed.append
        self.db.instances.rows.append({"id": "inst-abcdef0123", "status": "running"})
        try:
            asyncio.run(server.vast_reap_once())
        finally:
            server.vast_market.list_ours, server.vast_market.destroy = orig
        self.assertEqual(destroyed, [1])  # never hand-rented machines, never a running session


if __name__ == "__main__":
    unittest.main()
