"""Gamezone Originals (2026-12-03): indie games uploaded by developers, played through Gamezone.

Rules decided with the founder (CLAUDE.md decisions log, 2026-12-03):
- Anyone signed in can upload; nothing is public until an admin approves it after the automatic checks.
- Builds: a .zip per platform (Windows and/or Linux) plus the path of the file to start inside it.
- Ratings: like / dislike, one vote per player who has played (or bought) the game; not the developer.
- Play: a normal Gamezone session; the VM downloads the build before billing starts and Sunshine's
  "Original" app starts it (Linux natively, Windows through Proton via umu-launcher).
- Promo: the developer deposits credits into a game's promo balance and picks 15, 20 or 30 free
  minutes per visitor (once per visitor per game); that GPU time is charged to the deposit.
- Money (2026-12-05): a paid game sells from day one (developer gets 90% of each sale). Separately, after
  players (not its developer) have played it 100 hours in total, the developer can turn on a play-time
  share: 0.1% of what players pay while playing it (admin setting). Earnings are recorded in a ledger;
  payouts are held until the legal/payment review is done.

Pure helpers only (no DB, no network) so they are easy to test.
"""

import io
import re
import shlex
import zipfile
import zlib
from urllib.parse import urlsplit

PLATFORMS = ("windows", "linux")
MAX_BUILD_BYTES = 50 * 1024 ** 3         # 2026-12-05: big builds upload in parts (multipart)
# 2026-12-16: bigger games go through the team (VM disk and review time), not the self-serve upload.
TOO_BIG = ("Builds can be up to 50 GB. If your game is bigger, contact the Productify team at "
           "support@productifynow.com and we'll help you get it on Gamezone.")
MULTIPART_MIN = 512 * 1024 ** 2          # builds above this upload in parts; smaller ones in one PUT
PART_SIZE = 128 * 1024 ** 2              # 50 GB = 400 parts (R2 allows 10,000)
MAX_UNPACKED_BYTES = 100 * 1024 ** 3     # the VM disk is 200 GB (zip + unpacked + system); stops zip bombs

# Dependencies a developer can tick (2026-12-05). Windows: winetricks verbs installed into the Proton prefix
# (through umu-run) before billing starts. Linux: Ubuntu packages from this list only.
WIN_DEPS = {
    "vcrun2022": "Visual C++ 2015-2022 runtime",
    "d3dx9": "DirectX 9 (June 2010) runtime",
    "d3dcompiler_47": "DirectX shader compiler 47",
    "dotnet48": ".NET Framework 4.8",
    "dotnetdesktop6": ".NET 6 Desktop Runtime",
    "dotnetdesktop8": ".NET 8 Desktop Runtime",
    "xna40": "XNA Framework 4.0",
    "physx": "PhysX (older games)",
}
LINUX_DEPS = {
    "libsdl2-2.0-0": "SDL 2", "libsdl2-mixer-2.0-0": "SDL 2 mixer", "libsdl2-image-2.0-0": "SDL 2 image",
    "libsdl2-ttf-2.0-0": "SDL 2 TTF", "libopenal1": "OpenAL", "libvulkan1": "Vulkan loader", "libgtk-3-0": "GTK 3",
    "libglu1-mesa": "GLU", "libxss1": "XScreenSaver", "libpulse0": "PulseAudio client", "mono-runtime": "Mono",
    "default-jre-headless": "Java runtime", "libgdiplus": "GDI+ for Mono",
}


def clean_deps(platform: str, deps) -> list:
    allowed = WIN_DEPS if platform == "windows" else LINUX_DEPS
    out = sorted({d for d in (deps or []) if isinstance(d, str)})
    bad = [d for d in out if d not in allowed]
    if bad:
        raise ValueError(f"Not on the list for {platform}: {', '.join(bad)}")
    return out
MAX_IMAGE_BYTES = 8 * 1024 ** 2
MAX_SCREENSHOTS = 6
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
PROMO_MINUTES = (15, 20, 30)
MONETIZE_HOURS = 100
SALE_DEV_SHARE = 0.90
DEFAULT_PLAY_SHARE = 0.001   # 0.1% of what players pay while playing (2026-12-05)
MAX_PRICE = 100.0                        # credits (1 credit = US$1)
APP_NAME = "Original"                    # Sunshine app in the kiosk's apps.json
GAME_DIR = "/home/player/original"
STATUSES = ("draft", "pending_review", "approved", "rejected", "removed")


def slugify(title: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (title or "").lower()).strip("-")
    return s[:60].strip("-") or "game"


# Creator pages (2027-01-01). Game addresses can't take the words these pages use.
RESERVED_SLUGS = {"all", "creators", "studio", "review", "my-page", "approvals"}
CREATOR_PATTERNS = ("stars", "waves", "bricks", "checks")
CREATOR_COLORS = ("#ffd3cb", "#ff7d5c", "#ffc648", "#c8f04c", "#2fc7a4", "#8fd8ff", "#a893ff")


def creator_look(user_id: str) -> tuple:
    """A starting colour and pattern for a new page: always the same for the same person."""
    n = zlib.crc32(user_id.encode())
    return CREATOR_COLORS[n % len(CREATOR_COLORS)], CREATOR_PATTERNS[n // 7 % len(CREATOR_PATTERNS)]


def clean_link(url: str) -> str:
    """A web address a creator may show: http(s) only, no sign-in part ("example.com" becomes https)."""
    url = url.strip()
    if "://" not in url:
        url = "https://" + url
    try:
        u = urlsplit(url)
        host, _ = u.hostname or "", u.port
    except ValueError:
        u, host = urlsplit(""), ""
    if (len(url) > 200 or re.search(r"[\s<>\"'\\]", url) or u.scheme.lower() not in ("http", "https") or "@" in u.netloc
            or not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]", host)):
        raise ValueError("Links must be web addresses, like https://example.com")
    return url


def money(x: float) -> float:
    return round(float(x or 0), 4)


def split_sale(price: float) -> tuple:
    """(developer share, platform share) of a sale."""
    dev = round(float(price) * SALE_DEV_SHARE, 4)
    return dev, round(float(price) - dev, 4)


def promo_reserve(hourly_price: float, minutes: int) -> float:
    """Credits to set aside from a game's promo balance for one visitor's free minutes."""
    return money(float(hourly_price) * minutes / 60.0)


def player_cost(cost: float, promo_reserved: float) -> float:
    """What the player pays of a session's cost so far: the promo covers the first part."""
    return money(max(0.0, float(cost) - min(float(cost), float(promo_reserved or 0))))


def settle(cost: float, promo_reserved: float, monetized: bool, play_share: float) -> dict:
    """Split a finished session's cost: promo part (from the deposit), player part, the developer's
    play-time share (of the player part only, and only once the game earns) and the unused reserve."""
    cost = money(cost)
    promo = money(min(cost, float(promo_reserved or 0)))
    player = money(cost - promo)
    return {"promo_cost": promo, "player_cost": player,
            "promo_refund": money(float(promo_reserved or 0) - promo),
            "dev_play_share": money(player * play_share) if monetized else 0.0}


def can_monetize(play_seconds: float) -> bool:
    return float(play_seconds or 0) >= MONETIZE_HOURS * 3600


def clean_exe_path(path: str) -> str:
    """A relative path inside the zip, with forward slashes and no way out of the game folder."""
    p = (path or "").strip().replace("\\", "/").lstrip("/")
    parts = [x for x in p.split("/") if x not in ("", ".")]
    if not parts or any(x == ".." for x in parts) or len(p) > 300:
        raise ValueError("Give the path of the file that starts the game, inside the zip (e.g. MyGame/MyGame.exe).")
    return "/".join(parts)


class RangeReader(io.RawIOBase):
    """A read-only, seekable file over ranged reads (fetch(start, end_inclusive) -> bytes), so zipfile
    can read a large archive's directory from R2 without downloading all of it."""

    def __init__(self, size: int, fetch):
        self.size, self.fetch, self.pos = int(size), fetch, 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        self.pos = {0: offset, 1: self.pos + offset, 2: self.size + offset}[whence]
        return self.pos

    def read(self, n=-1):
        if self.pos >= self.size:
            return b""
        end = self.size - 1 if n is None or n < 0 else min(self.size - 1, self.pos + n - 1)
        data = self.fetch(self.pos, end)
        self.pos += len(data)
        return data

    def readinto(self, b):
        data = self.read(len(b))
        b[:len(data)] = data
        return len(data)


EXEC_SUFFIXES = (".exe", ".x86_64", ".x86", ".sh", ".appimage", ".bat")


def inspect_zip(fileobj, exe_path: str, platform: str, kind: str = "zip") -> dict:
    """What an admin needs to review a build: size unpacked, whether the start file exists, the
    programs inside, and warnings. Raises ValueError when the file isn't a usable archive.
    `kind` is zip, 7z or rar (2026-12-16); exe_path may be empty until the developer picks it."""
    entries = list_archive(fileobj, kind)
    names = {n.replace("\\", "/").rstrip("/") for n, _, _ in entries}
    unpacked = sum(sz for _, sz, d in entries if not d)
    warnings = []
    if any(n.startswith("/") or ".." in n.replace("\\", "/").split("/") for n, _, _ in entries):
        warnings.append("Some paths point outside the game folder; they won't be unpacked.")
    if unpacked > MAX_UNPACKED_BYTES:
        warnings.append(f"Unpacks to {unpacked / 1024 ** 3:.1f} GB, over the {MAX_UNPACKED_BYTES // 1024 ** 3} GB limit.")
    exe_found = bool(exe_path) and exe_path in names
    if not exe_path:
        warnings.append("Pick the file that starts the game.")
    elif not exe_found:
        warnings.append(f"The start file {exe_path!r} isn't in the build.")
    if exe_path and platform == "windows" and not exe_path.lower().endswith((".exe", ".bat")):
        warnings.append("A Windows build should start with an .exe file.")
    programs = pick_programs(names, platform)
    return {"files": len(entries), "unpacked_bytes": unpacked, "exe_found": exe_found,
            "programs": programs, "warnings": warnings, "kind": kind,
            "ok": exe_found and unpacked <= MAX_UNPACKED_BYTES}


# Helpers, crash reporters and installers that are never the file that starts the game.
_NOT_THE_GAME = re.compile(r"(crash|report|unins|setup|install|redist|vc_?redist|dxsetup|directx|dotnet|ue4prereq|"
                           r"prereq|easyanticheat|battleye|launcherhelper|helper|updater|cefprocess|subprocess)", re.I)


def pick_programs(names, platform: str) -> list:
    """Files that could start the game, most likely first: right type for the platform, not a helper,
    then the shallowest path (the main .exe usually sits at the top of the folder)."""
    want = (".exe", ".bat") if platform == "windows" else (".x86_64", ".x86", ".sh", ".appimage", "")
    cands = [n for n in names if n.lower().endswith(EXEC_SUFFIXES) and (platform != "windows" or n.lower().endswith(want))]
    cands.sort(key=lambda n: (bool(_NOT_THE_GAME.search(n.rsplit("/", 1)[-1])), n.count("/"), len(n), n.lower()))
    return cands[:50]


UMU_VERSION = "1.4.4"
UMU_URL = f"https://github.com/Open-Wine-Components/umu-launcher/releases/download/{UMU_VERSION}/umu-launcher-{UMU_VERSION}-zipapp.tar"


def prepare_script(download_url: str, platform: str, exe_path: str, deps=()) -> str:
    """Root shell script run over SSH on a ready VM: download and unpack the build for the player,
    note how to start it, install the ticked dependencies, and for Windows builds install umu-launcher and
    warm up Proton (so the first start isn't a long black screen). Prints GZ_ORIGINAL_READY at the end."""
    exe = clean_exe_path(exe_path)
    deps = clean_deps(platform, deps)
    q = shlex.quote
    lines = [
        "set -e",
        f"D={GAME_DIR}",
        'rm -rf "$D" && mkdir -p "$D"',
        f"curl -fsSL --retry 5 --retry-all-errors -o /tmp/gz-build {q(download_url)}",
        # 2026-12-16: .7z and .rar builds too; the first bytes say which (the link has no file name).
        "KIND=$(head -c 6 /tmp/gz-build | od -An -tx1 | tr -d ' \\n')",
        'case "$KIND" in 504b*) KIND=zip ;; 377abcaf271c) KIND=7z ;; 526172211a07) KIND=rar ;; *) echo "The build is not a .zip, .7z or .rar file"; exit 1 ;; esac',
        'if [ "$KIND" = zip ]; then mv /tmp/gz-build /tmp/gz-build.zip',
        # Python's zipfile (always present) instead of unzip; skips entries that would escape the folder.
        "python3 - \"$D\" <<'PY'\n"
        "import os, sys, zipfile\n"
        "root = os.path.realpath(sys.argv[1])\n"
        "with zipfile.ZipFile('/tmp/gz-build.zip') as z:\n"
        "    for i in z.infolist():\n"
        "        dest = os.path.realpath(os.path.join(root, i.filename))\n"
        "        if dest == root or not dest.startswith(root + os.sep):\n"
        "            continue\n"
        "        z.extract(i, root)\n"
        "        mode = (i.external_attr >> 16) & 0o777\n"
        "        if mode and not i.is_dir():\n"
        "            os.chmod(dest, mode | 0o600)\n"
        "PY",
        "else",
        # unar (The Unarchiver) unpacks 7z and RAR5 and never writes outside the target folder.
        "  command -v unar >/dev/null || { systemctl stop unattended-upgrades apt-daily.service apt-daily-upgrade.service 2>/dev/null; "
        "DEBIAN_FRONTEND=noninteractive timeout 900 apt-get -o DPkg::Lock::Timeout=600 install -y -qq unar >/tmp/gz-unar.log 2>&1 || "
        "{ timeout 600 apt-get -o DPkg::Lock::Timeout=600 update -qq >/dev/null 2>&1; DEBIAN_FRONTEND=noninteractive timeout 900 "
        "apt-get -o DPkg::Lock::Timeout=600 install -y -qq unar >/tmp/gz-unar.log 2>&1; } || { echo 'Installing unar failed:'; tail -3 /tmp/gz-unar.log; exit 1; }; }",
        '  mv /tmp/gz-build "/tmp/gz-build.$KIND" && unar -q -f -D -o "$D" "/tmp/gz-build.$KIND" || { echo "Unpacking the build failed"; exit 1; }',
        "fi",
        "rm -f /tmp/gz-build /tmp/gz-build.zip /tmp/gz-build.7z /tmp/gz-build.rar",
        f"printf '%s\\n' {q(platform)} > \"$D/.gz-platform\"",
        f"printf '%s\\n' {q(exe)} > \"$D/.gz-exe\"",
        f'chmod +x "$D"/{q(exe)} || true',
        'chown -R player:player "$D"',
        f"cat > /usr/local/bin/gamezone-original <<'GZEOF'\n{LAUNCH_SCRIPT}GZEOF",
        "chmod 755 /usr/local/bin/gamezone-original",
        # Sunshine's "Original" app: Vast kiosks have it; E2E images (2026-12-05) may not. Add it and restart the
        # kiosk once (before anyone connects) so Sunshine reads the new app list.
        "ADDED=$(python3 - <<'PY'\n"
        "import json\n"
        "p = '/home/player/.config/sunshine/apps.json'\n"
        "d = json.load(open(p))\n"
        "if not any(a.get('name') == 'Original' for a in d['apps']):\n"
        f"    d['apps'].append({{'name': '{APP_NAME}', 'working-dir': '/home/player', 'cmd': '/usr/local/bin/gamezone-original'}})\n"
        "    json.dump(d, open(p, 'w'))\n"
        "    print('APP_ADDED')\n"
        "PY\n"
        ")",
        'if [ "$ADDED" = APP_ADDED ]; then chown player:player /home/player/.config/sunshine/apps.json; '
        "(systemctl restart gamezone-kiosk 2>/dev/null || { pkill -x sunshine; sleep 3; systemctl restart display-manager; }); "  # E2E: kiosk unit; Vast: autologin session
        "for i in $(seq 1 60); do ss -lnt 2>/dev/null | grep -q ':47989 ' && pgrep -x sunshine >/dev/null && break; sleep 2; done; sleep 5; fi",
    ]
    if platform == "windows":
        lines += [
            "if [ ! -x /opt/umu/umu-run ]; then",
            "  mkdir -p /opt/umu",
            f"  curl -fsSL --retry 3 {q(UMU_URL)} | tar -x -C /opt/umu --strip-components=1",
            "  ln -sf /opt/umu/umu-run /usr/local/bin/umu-run",
            "fi",
            # 2026-12-03 test: the zipapp unpacks as 0744, so the player couldn't run it.
            "chmod 755 /opt/umu /opt/umu/umu-run",
            # Downloads UMU-Proton and creates the prefix now, before the player is billed. umu-run "" only
            # builds the prefix (it then exits 1: nothing to start); run from the player's home (2026-12-03 test:
            # from /root it couldn't resolve its own paths).
            "(cd /home/player && sudo -u player -H env GAMEID=umu-default WINEPREFIX=/home/player/.gz-prefix "
            "timeout 900 /usr/local/bin/umu-run '' >/tmp/gz-proton-warmup.log 2>&1) || true",
            'test -d /home/player/.gz-prefix/drive_c/windows/system32 || { echo "Proton setup failed:"; tail -5 /tmp/gz-proton-warmup.log; exit 1; }',
        ]
        if deps:  # runtimes the developer ticked, into the same prefix the game uses
            lines.append("(cd /home/player && sudo -u player -H env GAMEID=umu-default WINEPREFIX=/home/player/.gz-prefix "
                         f"timeout 1800 /usr/local/bin/umu-run winetricks -q {' '.join(deps)} >/tmp/gz-deps.log 2>&1) || "
                         '{ echo "Installing the game\'s dependencies failed:"; tail -5 /tmp/gz-deps.log; exit 1; }')
    elif deps:
        # Only what's missing; fresh VMs often run unattended-upgrades, which holds the dpkg lock (2026-12-05
        # Vast test), so stop it and wait for the lock on every attempt.
        lines += [
            f"MISSING=$(for p in {' '.join(deps)}; do dpkg -s $p >/dev/null 2>&1 || echo $p; done)",
            'if [ -n "$MISSING" ]; then',
            "  systemctl stop unattended-upgrades apt-daily.service apt-daily-upgrade.service 2>/dev/null || true",
            "  export DEBIAN_FRONTEND=noninteractive",
            "  timeout 1200 apt-get -o DPkg::Lock::Timeout=600 install -y -qq $MISSING >/tmp/gz-deps.log 2>&1 || "
            "{ timeout 600 apt-get -o DPkg::Lock::Timeout=600 update -qq >/dev/null 2>&1; "
            "timeout 1200 apt-get -o DPkg::Lock::Timeout=600 install -y -qq $MISSING >/tmp/gz-deps.log 2>&1; } || "
            "{ echo 'Installing the dependencies failed:'; tail -5 /tmp/gz-deps.log; exit 1; }",
            "fi",
        ]
    lines.append("echo GZ_ORIGINAL_READY")
    return "\n".join(lines) + "\n"


# Written by prepare_script as /usr/local/bin/gamezone-original; the kiosk's apps.json lists it.
LAUNCH_SCRIPT = f"""#!/bin/bash
# Starts the Gamezone Original the backend unpacked into {GAME_DIR} (Sunshine app "{APP_NAME}").
D={GAME_DIR}
[ -f "$D/.gz-exe" ] || exit 1
P=$(head -1 "$D/.gz-platform"); EXE=$(head -1 "$D/.gz-exe")
cd "$(dirname "$D/$EXE")"
if [ "$P" = linux ]; then
  exec "$D/$EXE"
fi
export GAMEID=umu-default WINEPREFIX=/home/player/.gz-prefix
exec /usr/local/bin/umu-run "$D/$EXE"
"""


# ---- Builds from a link or a public GitHub repository (2026-12-03) ----
import hashlib as _hashlib  # noqa: E402
import hmac as _hmac  # noqa: E402
import ipaddress as _ip  # noqa: E402
import socket as _socket  # noqa: E402
import base64 as _b64  # noqa: E402
from html import unescape as _unescape  # noqa: E402
from urllib.parse import urlparse as _urlparse, parse_qs as _parse_qs, urlencode as _urlencode  # noqa: E402

REPO_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}")


def direct_link(url: str) -> str:
    """Turn common share links into direct downloads (Dropbox, Google Drive); others pass through."""
    u = (url or "").strip()
    p = _urlparse(u)
    if p.scheme not in ("https", "http") or not p.hostname:
        raise ValueError("Paste a full link starting with https://")
    host = p.hostname.lower()
    if host.endswith("dropbox.com"):
        q = _parse_qs(p.query)
        q["dl"] = ["1"]
        return p._replace(query=_urlencode(q, doseq=True)).geturl()
    if host == "drive.google.com":
        m = re.search(r"/file/d/([A-Za-z0-9_-]{10,})", p.path) or re.search(r"[?&]id=([A-Za-z0-9_-]{10,})", u)
        if m:
            return f"https://drive.usercontent.google.com/download?id={m.group(1)}&export=download&confirm=t"
    if host == "pixeldrain.com":                                    # 2026-12-16: share page -> file API
        m = re.match(r"/(?:u|api/file)/([A-Za-z0-9]{4,})", p.path)
        if m:
            return f"https://pixeldrain.com/api/file/{m.group(1)}?download"
    if host in ("1drv.ms", "onedrive.live.com") or host.endswith(".sharepoint.com") and "/:" in p.path:
        token = _b64.urlsafe_b64encode(u.encode()).decode().rstrip("=")   # OneDrive "shares" API
        return f"https://api.onedrive.com/v1.0/shares/u!{token}/root/content"
    if host in UNSUPPORTED_HOSTS or any(host.endswith("." + h) for h in UNSUPPORTED_HOSTS):
        raise ValueError(UNSUPPORTED_HOSTS[next(h for h in UNSUPPORTED_HOSTS if host == h or host.endswith("." + h))])
    return u


# Hosts we can't download from on the developer's behalf, with what to do instead (2026-12-16).
UNSUPPORTED_HOSTS = {
    "mega.nz": "MEGA encrypts files in the browser, so we can't download them. Use Google Drive, Dropbox, OneDrive, "
               "MediaFire, Pixeldrain or a direct link instead.",
    "gofile.io": "Gofile only lets signed-in browsers download. Use Google Drive, Dropbox, OneDrive, MediaFire, "
                 "Pixeldrain or a direct link instead.",
}


def resolve_page(url: str, html: str) -> str:
    """When a share link answers with a web page instead of the file, find the real file link in that page
    (MediaFire's download button, Google Drive's 'can't scan large files' confirmation). '' if there is none."""
    host = (_urlparse(url).hostname or "").lower()
    if host.endswith("mediafire.com"):
        m = re.search(r'href="(https://download\d*\.mediafire\.com/[^"]+)"', html)
        return _unescape(m.group(1)) if m else ""
    if host.endswith("google.com") or host.endswith("googleusercontent.com"):
        form = re.search(r'<form[^>]+id="download-form"[^>]+action="([^"]+)"(.*?)</form>', html, re.S)
        if form:
            fields = dict(re.findall(r'name="([^"]+)"\s+value="([^"]*)"', form.group(2)))
            return _unescape(form.group(1)) + "?" + _urlencode(fields)
    return ""


def page_error(url: str) -> str:
    """Plain words for 'the link gave us a web page, not the game file'."""
    host = (_urlparse(url).hostname or "").lower()
    return (f"The link on {host or 'that site'} opened a web page instead of the game file. Open the link in your browser, "
            "right-click the Download button, choose \"Copy link address\" and paste that link here. "
            "Google Drive, Dropbox, OneDrive, MediaFire and Pixeldrain share links work as they are.")


# ---- Archives (2026-12-16): .zip, .7z and .rar builds ----
ARCHIVE_EXT = {"zip": ".zip", "7z": ".7z", "rar": ".rar"}
ARCHIVE_CONTENT_TYPE = {"zip": "application/zip", "7z": "application/x-7z-compressed", "rar": "application/vnd.rar"}


def archive_kind(head: bytes) -> str:
    """'zip', '7z' or 'rar' from a file's first bytes; '' for anything else (e.g. a web page)."""
    if head.startswith(b"PK\x03\x04") or head.startswith(b"PK\x05\x06"):
        return "zip"
    if head.startswith(b"7z\xbc\xaf\x27\x1c"):
        return "7z"
    if head.startswith(b"Rar!\x1a\x07"):
        return "rar"
    return ""


def kind_of_key(key: str) -> str:
    return next((k for k, ext in ARCHIVE_EXT.items() if (key or "").lower().endswith(ext)), "zip")


def list_archive(fileobj, kind: str) -> list:
    """[(path, size, is_dir)] for a seekable archive. Only the archive's index is read, not the data."""
    if kind == "zip":
        try:
            z = zipfile.ZipFile(fileobj)
        except zipfile.BadZipFile:
            raise ValueError("The build isn't a valid .zip file.")
        return [(i.filename, i.file_size, i.is_dir()) for i in z.infolist()]
    if kind == "7z":
        import py7zr
        try:
            with py7zr.SevenZipFile(fileobj, mode="r") as z:
                return [(f.filename, int(f.uncompressed or 0), f.is_directory) for f in z.list()]
        except py7zr.exceptions.PasswordRequired:
            raise ValueError("The .7z file is password-protected. Upload it without a password.")
        except Exception as e:
            raise ValueError(f"The build isn't a valid .7z file ({type(e).__name__}).")
    if kind == "rar":
        import rarfile
        try:
            with rarfile.RarFile(fileobj) as z:
                if z.needs_password():
                    raise ValueError("The .rar file is password-protected. Upload it without a password.")
                return [(i.filename, int(i.file_size or 0), i.is_dir()) for i in z.infolist()]
        except rarfile.Error as e:
            raise ValueError(f"The build isn't a valid .rar file ({type(e).__name__}).")
    raise ValueError("Builds must be .zip, .7z or .rar files.")


def public_host(host: str) -> bool:
    """True only if every address the host resolves to is on the public internet (no internal
    networks, loopback or cloud metadata), so a pasted link can't reach our own systems."""
    try:
        infos = _socket.getaddrinfo(host, None)
    except OSError:
        return False
    addrs = {i[4][0] for i in infos}
    return bool(addrs) and all(_ip.ip_address(a.split("%")[0]).is_global for a in addrs)


def pick_asset(assets: list, match: str):
    """The release's .zip whose name contains `match` (case-insensitive); the only .zip if no match is given."""
    zips = [a for a in assets or [] if str(a.get("name", "")).lower().endswith(".zip")]
    if match:
        zips = [a for a in zips if match.lower() in a["name"].lower()]
    return zips[0] if len(zips) == 1 or (match and zips) else None


def github_signature_ok(secret: str, body: bytes, header: str) -> bool:
    if not secret or not header or not header.startswith("sha256="):
        return False
    want = "sha256=" + _hmac.new(secret.encode(), body, _hashlib.sha256).hexdigest()
    return _hmac.compare_digest(want, header)


def pending_key(field: str) -> str:
    """Field names of a live game's waiting update are stored with "__" for "." (Mongo keys can't hold dots)."""
    return field.replace(".", "__")


def with_pending(g: dict) -> dict:
    """The game as it will look once its waiting update is approved."""
    out = dict(g)
    out["builds"] = dict(g.get("builds") or {})
    for k, v in (g.get("pending") or {}).items():
        if k.startswith("builds__"):
            out["builds"][k[len("builds__"):]] = v
        else:
            out[k] = v
    return out


# ---- Minimum system (2026-12-05): the developer states it, an admin approves it after a test session,
# and players only see machines that meet the approved minimum. GPU classes use vast_gaming_filter's scores.
GPU_TIERS = [  # id, GPU score floor, label
    ("rtx3060", 100, "RTX 3060 class"),
    ("rtx3070", 138, "RTX 3070 / RTX 4060 Ti class"),
    ("rtx3080", 170, "RTX 3080 / RTX 4070 class"),
    ("rtx4080", 245, "RTX 4080 class"),
    ("rtx4090", 320, "RTX 4090 class"),
]
TIER_SCORE = {k: s for k, s, _ in GPU_TIERS}
TIER_LABEL = {k: label for k, _, label in GPU_TIERS}
MAX_DISK_GB = 150  # the gaming VMs have 200 GB; the rest is the system, Proton and the download
REQ_LIMITS = {"vram_gb": (0, 48), "ram_gb": (4, 256), "cpu_cores": (2, 64), "disk_gb": (1, MAX_DISK_GB)}


def clean_requirements(req: dict) -> dict:
    """Validate a minimum system: {gpu_tier, vram_gb, ram_gb, cpu_cores, disk_gb}. Raises ValueError."""
    tier = (req or {}).get("gpu_tier") or "rtx3060"
    if tier not in TIER_SCORE:
        raise ValueError("Pick one of the GPU classes.")
    out = {"gpu_tier": tier}
    for k, (lo, hi) in REQ_LIMITS.items():
        try:
            v = int((req or {}).get(k) or lo)
        except (TypeError, ValueError):
            raise ValueError(f"{k} must be a whole number.")
        if not lo <= v <= hi:
            raise ValueError(f"{k} must be between {lo} and {hi}.")
        out[k] = v
    return out


def meets(row: dict, req) -> bool:
    """Does a machine-list row (vast_play._row) meet an approved minimum? No minimum: any gaming machine."""
    if not req:
        return True
    return (float(row.get("score") or 0) >= TIER_SCORE.get(req.get("gpu_tier"), 0)
            and int(row.get("vram_gb") or 0) >= int(req.get("vram_gb") or 0)
            and int(row.get("ram_gb") or 0) >= int(req.get("ram_gb") or 0)
            and int(row.get("cpu_cores") or 0) >= int(req.get("cpu_cores") or 0))


def describe(req) -> str:
    if not req:
        return ""
    parts = [f"{TIER_LABEL.get(req.get('gpu_tier'), 'Gaming GPU')} or better"]
    if req.get("vram_gb"):
        parts.append(f"{req['vram_gb']} GB VRAM")
    parts += [f"{req.get('ram_gb')} GB RAM", f"{req.get('cpu_cores')} CPU cores", f"{req.get('disk_gb')} GB disk"]
    return ", ".join(parts)
