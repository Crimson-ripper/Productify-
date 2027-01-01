from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, APIRouter, HTTPException, Header, Cookie, Request, Response, UploadFile, File, Depends, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import Response as FastAPIResponse, PlainTextResponse, FileResponse, RedirectResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import DuplicateKeyError
from pydantic import BaseModel, ConfigDict, Field
from typing import Optional, List
from datetime import datetime, timezone, timedelta
import hashlib
import hmac
import math
import io
import json
import os, re, sys, time, subprocess, uuid, jwt, bcrypt, httpx, requests, logging, secrets, random, asyncio

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("productify")

ROOT_DIR = os.path.dirname(__file__)
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from node_engine import (
    node_manager,
    NodeStatus,
    utc_now,
    utc_iso,
    parse_utc,
    get_zone_info,
    slice_session_by_local_day,
    format_duration,
)
from currency_engine import (
    currency_service,
    BASE_CURRENCY,
    SUPPORTED_CURRENCIES,
    calculate_compute_earnings,
    estimate_payout,
    get_commission_rate,
)
import credit_store
import emailer
import vast_market
import gamezone.geo as pfy_geo
import machine_rules
from gamezone import vast_play as gz_play
from gamezone import originals as gzo
from gamezone import (
    GameCreateInput,
    GameUpdatePriceInput,
    GameSubmitInput,
    GameSubmissionReviewInput,
    PrivateGameUploadInput,
    PrivateGameQuoteInput,
    GamePlayLaunchInput,
    calculate_private_game_pricing,
    calculate_session_metered_cost,
    CURATED_GAMES,
)
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]
JWT_SECRET = os.environ["JWT_SECRET"]
APP_NAME = os.environ.get("APP_NAME", "productify")
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY", "")

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
storage_key = None

EMERGENT_AUTH_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "4814802603-c0vb27vmn19l3j3057v0qqf45mkll6rc.apps.googleusercontent.com")

app = FastAPI(title="Productify API")
api = APIRouter(prefix="/api")


@app.get("/health")
@api.get("/health")
async def health_check():
    """Health check endpoint for node agent reachability test and uptime monitoring."""
    return {
        "ok": True,
        "status": "healthy",
        "service": "Productify Cloud Backend",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


# ============== STORAGE (CLOUDFLARE R2 + EMERGENT FALLBACK) ==============
R2_ACCOUNT_ID = os.environ.get("R2_ACCOUNT_ID", "").strip()
R2_ACCESS_KEY_ID = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
R2_SECRET_ACCESS_KEY = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
R2_BUCKET_NAME = os.environ.get("R2_BUCKET_NAME", "").strip()
# Gamezone Originals builds and images live in their own bucket (2026-12-05); same R2 account and keys.
ORIGINALS_BUCKET = os.environ.get("ORIGINALS_R2_BUCKET", "").strip() or R2_BUCKET_NAME
R2_PUBLIC_URL = (os.environ.get("R2_PUBLIC_URL") or "").strip().rstrip("/")
R2_ENDPOINT_URL = (os.environ.get("R2_ENDPOINT_URL") or "").strip() or (f"https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com" if R2_ACCOUNT_ID else "")

r2_client = None

def init_r2_storage():
    global r2_client
    if r2_client is not None:
        return r2_client
    if R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY and R2_BUCKET_NAME and R2_ENDPOINT_URL:
        try:
            import boto3
            from botocore.config import Config
            r2_client = boto3.client(
                "s3",
                endpoint_url=R2_ENDPOINT_URL,
                aws_access_key_id=R2_ACCESS_KEY_ID,
                aws_secret_access_key=R2_SECRET_ACCESS_KEY,
                config=Config(signature_version="s3v4"),
                region_name="auto",
            )
            logger.info(f"Cloudflare R2 storage client initialized for bucket: {R2_BUCKET_NAME}")
            return r2_client
        except Exception as e:
            logger.error(f"Failed to initialize Cloudflare R2 client: {e}")
    return None


def init_storage():
    global storage_key
    if storage_key:
        return storage_key
    try:
        r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
        r.raise_for_status()
        storage_key = r.json()["storage_key"]
        logger.info("Storage initialized")
        return storage_key
    except Exception as e:
        logger.error(f"Storage init failed: {e}")
        raise


def put_object(path: str, data: bytes, content_type: str):
    r2 = init_r2_storage()
    if r2:
        try:
            r2.put_object(
                Bucket=R2_BUCKET_NAME,
                Key=path,
                Body=data,
                ContentType=content_type,
            )
            public_url = f"{R2_PUBLIC_URL}/{path}" if R2_PUBLIC_URL else f"/api/files/{path}"
            return {
                "path": path,
                "size": len(data),
                "public_url": public_url,
            }
        except Exception as e:
            logger.error(f"Cloudflare R2 put_object failed for {path}: {e}")
            # Fall back to Emergent storage if R2 fails
    key = init_storage()
    r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=120)
    r.raise_for_status()
    return r.json()


def get_object(path: str):
    r2 = init_r2_storage()
    if r2:
        try:
            res = r2.get_object(Bucket=R2_BUCKET_NAME, Key=path)
            content = res["Body"].read()
            ct = res.get("ContentType", "application/octet-stream")
            return content, ct
        except Exception as e:
            logger.warning(f"Cloudflare R2 get_object error for {path}, falling back: {e}")
    key = init_storage()
    r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    r.raise_for_status()
    return r.content, r.headers.get("Content-Type", "application/octet-stream")


def generate_r2_presigned_upload(path: str, content_type: str = "application/octet-stream", expires_in: int = 7200, bucket: str = ""):
    """Generate direct-to-R2 presigned upload URL for multi-GB game packages without buffering in server RAM."""
    r2 = init_r2_storage()
    if not r2 or not (bucket or R2_BUCKET_NAME):
        return None
    try:
        url = r2.generate_presigned_url(
            "put_object",
            Params={"Bucket": bucket or R2_BUCKET_NAME, "Key": path, "ContentType": content_type},
            ExpiresIn=expires_in,
        )
        return url
    except Exception as e:
        logger.error(f"Failed to generate R2 presigned upload URL for {path}: {e}")
        return None


def generate_r2_presigned_download(path: str, expires_in: int = 7200, bucket: str = ""):
    """Generate high-speed direct download URL for host nodes from Cloudflare R2 with zero egress fees."""
    r2 = init_r2_storage()
    if not r2 or not (bucket or R2_BUCKET_NAME):
        if R2_PUBLIC_URL and path:
            return f"{R2_PUBLIC_URL}/{path.lstrip('/')}"
        return None
    try:
        url = r2.generate_presigned_url(
            "get_object",
            Params={"Bucket": bucket or R2_BUCKET_NAME, "Key": path},
            ExpiresIn=expires_in,
        )
        return url
    except Exception as e:
        logger.error(f"Failed to generate R2 presigned download URL for {path}: {e}")
        if R2_PUBLIC_URL and path:
            return f"{R2_PUBLIC_URL}/{path.lstrip('/')}"
        return None



# ============== MODELS ==============
class AuthInput(BaseModel):
    email: str
    password: str
    name: Optional[str] = None
    surname: Optional[str] = None
    phone: Optional[str] = None
    avatar_url: Optional[str] = None
    username: Optional[str] = None
    storename: Optional[str] = None
    store_logo_url: Optional[str] = None
    role: str = "buyer"



class SessionInput(BaseModel):
    session_id: str


class GoogleAuthInput(BaseModel):
    credential: str


class ProductInput(BaseModel):
    title: str
    category: str
    description: str
    price: float
    image: str
    tags: Optional[List[str]] = []


class RentalInput(BaseModel):
    title: str
    gpu: str
    vram: str
    price: float
    location: str
    image: str
    description: Optional[str] = ""
    specs: Optional[dict] = {}
    gaming_ready: Optional[bool] = False
    hardware_signature: Optional[str] = None
    node_id: Optional[str] = None
    thermal_ceiling: Optional[int] = 75
    host_wan_ip: Optional[str] = None


class CartItemInput(BaseModel):
    id: str
    kind: str  # product | rental
    quantity: int = 1


class CheckoutInput(BaseModel):
    items: List[CartItemInput]
    provider: str  # stripe | razorpay | paypal
    origin_url: str
    region: Optional[str] = "US"


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    avatar_url: Optional[str] = None
    role: Optional[str] = None


class ConsentInput(BaseModel):
    consent_type: str  # cookies | terms | privacy | refunds | acceptable_use | marketing
    choice: str        # accepted | rejected | necessary_only | dismissed | withdrawn
    version: Optional[str] = "2026-02-20"
    anon_id: Optional[str] = None
    metadata: Optional[dict] = {}


class ReportInput(BaseModel):
    listing_id: str
    listing_kind: str  # product | rental
    reason: str        # illegal | infringing | malware | scam | csam | other
    details: Optional[str] = ""
    reporter_email: Optional[str] = None


class ReportResolveInput(BaseModel):
    decision: str  # dismiss | remove_listing
    notes: Optional[str] = ""


class PolicyVersionsInput(BaseModel):
    versions: dict  # {"terms": "2026-03-01", ...}


class SellerVerifySendCodeInput(BaseModel):
    type: str  # email | phone
    value: str


class SellerVerifyConfirmInput(BaseModel):
    type: str  # email | phone
    value: str
    code: str


class SellerActivateInput(BaseModel):
    phone: str
    username: Optional[str] = None
    storename: Optional[str] = None
    store_logo_url: Optional[str] = None
    avatar_url: Optional[str] = None
    tier: Optional[str] = "free"


class SellerRecoveryInput(BaseModel):
    recovery_type: str  # phone | email | recovery_key
    proof_code: Optional[str] = None
    password: Optional[str] = None
    new_value: str


class PayoutSettingsInput(BaseModel):
    method: str  # bank | paypal | upi
    details: dict


class PayoutWithdrawInput(BaseModel):
    amount: float


class SubscriptionInput(BaseModel):
    tier: str = "pro"


class AdminRoleUpdateInput(BaseModel):
    role: str


class AdminStatusUpdateInput(BaseModel):
    banned: bool
    reason: Optional[str] = None


class AdminPayoutDecisionInput(BaseModel):
    decision: str  # completed | rejected
    notes: Optional[str] = None


class InstanceDeployInput(BaseModel):
    rental_id: str
    template_id: str = "jupyter-pytorch"  # jupyter-pytorch | comfyui-sdxl | ollama-llm | ubuntu-base
    disk_size_gb: int = 50
    ssh_public_key: Optional[str] = None
    env_vars: Optional[dict] = None


class InstanceActionInput(BaseModel):
    action: str  # pause | resume | terminate


class InstanceExecInput(BaseModel):
    command: Optional[str] = None
    code: Optional[str] = None


class CreditTopupInput(BaseModel):
    amount: float
    provider: str = "stripe"


class HostHardwareDetectionInput(BaseModel):
    probe_token: Optional[str] = None
    manual_override: Optional[dict] = None
    real_specs: Optional[dict] = None



def public_user(u):
    return {
        "id": u.get("id"),
        "email": u["email"],
        "name": u.get("name", "Member"),
        "surname": u.get("surname", ""),
        "username": u.get("username", ""),
        "storename": u.get("storename", ""),
        "store_logo_url": u.get("store_logo_url"),
        "role": u.get("role", "buyer"),
        "avatar_url": u.get("avatar_url"),
        "phone": u.get("phone"),
        "phone_verified": u.get("phone_verified", False),
        "email_verified": not email_unverified(u),
        "seller_verified": u.get("seller_verified", False),
        "seller_tier": u.get("seller_tier", "free"),
        "payout_lock_until": u.get("payout_lock_until"),
        "compute_credits": float(u.get("compute_credits", 0.0)),
        "balance": float(u.get("balance", 0.0)),
        "banned": u.get("banned", False),
        "created_at": u.get("created_at"),
    }


def jwt_token(u):
    return jwt.encode({"sub": u["id"], "exp": datetime.now(timezone.utc) + timedelta(days=7)}, JWT_SECRET, algorithm="HS256")


# Email sign-ups can use only these until they confirm their address (Google sign-ins are already verified).
UNVERIFIED_ALLOWED = {"/api/auth/me", "/api/auth/resend-verification", "/api/auth/logout",
                      # an emailed seller code confirms the account's email too
                      "/api/seller/verify/send-code", "/api/seller/verify/confirm-code"}


def email_unverified(u: dict) -> bool:
    """Only email sign-ups made since the lock (stored with email_verified=False) must confirm first.
    Accounts from before it have no flag and stay usable; so does the seeded admin (2026-11-10)."""
    return "password_hash" in u and u.get("email_verified") is False


async def current_user(request: Request):
    u = await _signed_in_user(request)
    if email_unverified(u) and request.url.path not in UNVERIFIED_ALLOWED:
        raise HTTPException(403, "Confirm your email address first. We sent you a link when you signed up.")
    return u


async def _signed_in_user(request: Request):
    # 1) session_token cookie (Emergent Google Auth)
    session_token = request.cookies.get("session_token")
    if session_token:
        sess = await db.user_sessions.find_one({"session_token": session_token}, {"_id": 0})
        if sess:
            exp = sess.get("expires_at")
            if isinstance(exp, str):
                try:
                    exp = datetime.fromisoformat(exp)
                except Exception:
                    exp = None
            if exp and exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp and exp >= datetime.now(timezone.utc):
                u = await db.users.find_one({"id": sess["user_id"]}, {"_id": 0})
                if u:
                    if u.get("banned"):
                        raise HTTPException(403, "This account has been suspended by an administrator.")
                    return u
    # 2) Bearer JWT (email/password path)
    authz = request.headers.get("authorization")
    if authz and authz.lower().startswith("bearer "):
        token = authz[7:]
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
            u = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
            if u:
                if u.get("banned"):
                    raise HTTPException(403, "This account has been suspended by an administrator.")
                return u
        except jwt.PyJWTError:
            pass
        # Fallback: treat as session_token in header (testing agent pattern)
        sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
        if sess:
            u = await db.users.find_one({"id": sess["user_id"]}, {"_id": 0})
            if u:
                if u.get("banned"):
                    raise HTTPException(403, "This account has been suspended by an administrator.")
                return u
    raise HTTPException(401, "Please sign in to continue")


def set_session_cookie(response: Response, token: str):
    response.set_cookie(
        key="session_token",
        value=token,
        max_age=7 * 24 * 60 * 60,
        path="/",
        httponly=True,
        secure=True,
        samesite="none",
    )


# ============== AUTH ==============
@api.get("/")
async def root():
    return {"message": "Productify API ready"}


@api.post("/auth/register")
async def register(data: AuthInput, request: Request):
    email = data.email.lower().strip()
    existing = await db.users.find_one({"email": email})
    if existing and email_unverified(existing) and \
            (existing.get("email_verify") or {}).get("expires", "") < datetime.now(timezone.utc).isoformat():
        # Never confirmed and the link has expired: the address's real owner can sign up.
        await db.users.delete_one({"id": existing["id"], "email_verified": {"$ne": True}})
        existing = None
    if existing:
        raise HTTPException(409, "An account with this email already exists")
    role = data.role if data.role in ["buyer", "seller"] else "buyer"
    u = {
        "id": str(uuid.uuid4()),
        "email": email,
        "name": data.name or email.split("@")[0].title(),
        "surname": data.surname or "",
        "phone": data.phone or "",
        "avatar_url": data.avatar_url,
        "role": role,
        "password_hash": bcrypt.hashpw(data.password.encode(), bcrypt.gensalt()).decode(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    u["email_verified"] = False
    token = secrets.token_urlsafe(32)
    u["email_verify"] = {"hash": hashlib.sha256(token.encode()).hexdigest(),
                         "expires": (datetime.now(timezone.utc) + timedelta(hours=48)).isoformat()}
    await db.users.insert_one(u)
    spawn(emailer.verify_email(email, u["name"], token))  # the welcome email follows once they confirm
    # Registration implies acceptance of all currently-published policies.
    for ct in POLICY_TYPES:
        try:
            await _log_consent(user=u, data=ConsentInput(consent_type=ct, choice="accepted", metadata={"source": "register"}), request=request)
        except Exception:
            pass
    return {"user": public_user(u), "token": jwt_token(u)}


class VerifyEmailInput(BaseModel):
    token: str = Field(min_length=20, max_length=100)


@api.post("/auth/verify-email")
async def verify_email(data: VerifyEmailInput):
    h = hashlib.sha256(data.token.encode()).hexdigest()
    u = await db.users.find_one({"email_verify.hash": h})
    if not u:
        raise HTTPException(400, "This link isn't valid or was already used. Sign in and ask for a new one.")
    if (u.get("email_verify") or {}).get("expires", "") < datetime.now(timezone.utc).isoformat():
        raise HTTPException(410, "This link has expired. Sign in and ask for a new one.")
    await db.users.update_one({"id": u["id"]}, {"$set": {"email_verified": True}, "$unset": {"email_verify": ""}})
    if not u.get("email_verified"):
        spawn(emailer.welcome(u["email"], u.get("name", "there")))
    return {"ok": True, "email": u["email"]}


@api.post("/auth/resend-verification")
async def resend_verification(user=Depends(current_user)):
    if user.get("email_verified") or "password_hash" not in user:
        return {"ok": True, "already_verified": True}
    last = (user.get("email_verify") or {}).get("sent_at", "")
    if last and last > (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat():
        raise HTTPException(429, "We just sent one. Wait a couple of minutes, and check your spam folder.")
    token = secrets.token_urlsafe(32)
    await db.users.update_one({"id": user["id"]}, {"$set": {"email_verify": {
        "hash": hashlib.sha256(token.encode()).hexdigest(),
        "expires": (datetime.now(timezone.utc) + timedelta(hours=48)).isoformat(),
        "sent_at": datetime.now(timezone.utc).isoformat()}}})
    spawn(emailer.verify_email(user["email"], user.get("name", "there"), token))
    return {"ok": True}


@api.post("/auth/login")
async def login(data: AuthInput):
    u = await db.users.find_one({"email": data.email.lower().strip()})
    if not u or "password_hash" not in u or not bcrypt.checkpw(data.password.encode(), u["password_hash"].encode()):
        raise HTTPException(401, "Email or password is incorrect")
    return {"user": public_user(u), "token": jwt_token(u)}


@api.post("/auth/session")
async def create_session(data: SessionInput, response: Response, request: Request):
    """Exchange Emergent session_id for our session token, set httpOnly cookie."""
    async with httpx.AsyncClient(timeout=15.0) as http:
        r = await http.get(EMERGENT_AUTH_URL, headers={"X-Session-ID": data.session_id})
        if r.status_code != 200:
            raise HTTPException(401, "Google sign-in failed")
        info = r.json()
    email = (info.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(400, "Google account did not return an email")
    u = await db.users.find_one({"email": email})
    is_new = False
    if not u:
        is_new = True
        u = {
            "id": str(uuid.uuid4()),
            "email": email,
            "name": info.get("name") or email.split("@")[0].title(),
            "avatar_url": info.get("picture"),
            "role": "buyer",
            "auth_provider": "google",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.users.insert_one(u)
    else:
        updates = {}
        if info.get("picture") and not u.get("avatar_url"):
            updates["avatar_url"] = info["picture"]
        if updates:
            await db.users.update_one({"id": u["id"]}, {"$set": updates})
            u.update(updates)
    session_token = info.get("session_token") or uuid.uuid4().hex
    await db.user_sessions.insert_one({
        "user_id": u["id"],
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })
    set_session_cookie(response, session_token)
    if is_new:
        for ct in POLICY_TYPES:
            try:
                await _log_consent(user=u, data=ConsentInput(consent_type=ct, choice="accepted", metadata={"source": "google_signup"}), request=request)
            except Exception:
                pass
    return {"user": public_user(u)}


@api.post("/auth/google")
async def google_auth(data: GoogleAuthInput, response: Response, request: Request):
    """Direct Google Sign-In verification via Google's tokeninfo API."""
    async with httpx.AsyncClient(timeout=15.0) as http:
        r = await http.get(f"{GOOGLE_TOKENINFO_URL}?id_token={data.credential}")
        if r.status_code != 200:
            raise HTTPException(401, "Google verification failed")
        info = r.json()
    email = (info.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(400, "Google account did not return an email")
    u = await db.users.find_one({"email": email})
    is_new = False
    if not u:
        is_new = True
        u = {
            "id": str(uuid.uuid4()),
            "email": email,
            "name": info.get("name") or email.split("@")[0].title(),
            "avatar_url": info.get("picture"),
            "role": "buyer",
            "auth_provider": "google",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.users.insert_one(u)
    else:
        updates = {}
        if info.get("picture") and not u.get("avatar_url"):
            updates["avatar_url"] = info["picture"]
        if updates:
            await db.users.update_one({"id": u["id"]}, {"$set": updates})
            u.update(updates)
    session_token = uuid.uuid4().hex
    await db.user_sessions.insert_one({
        "user_id": u["id"],
        "session_token": session_token,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
        "created_at": datetime.now(timezone.utc),
    })
    set_session_cookie(response, session_token)
    if is_new:
        for ct in POLICY_TYPES:
            try:
                await _log_consent(user=u, data=ConsentInput(consent_type=ct, choice="accepted", metadata={"source": "google_signup"}), request=request)
            except Exception:
                pass
    token = jwt_token(u)
    return {"user": public_user(u), "token": token}


@api.post("/auth/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get("session_token")
    if token:
        await db.user_sessions.delete_one({"session_token": token})
    response.delete_cookie("session_token", path="/")
    return {"ok": True}


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    return public_user(user)


@api.patch("/auth/me")
async def update_me(data: ProfileUpdate, user=Depends(current_user)):
    updates = {k: v for k, v in data.model_dump(exclude_none=True).items()}
    if "role" in updates:
        requested_role = updates["role"]
        # Super-admin can assign any role
        if user.get("role") == "admin":
            if requested_role not in ["buyer", "seller", "sub-admin", "admin"]:
                raise HTTPException(400, "Invalid role specified")
        else:
            # Non-admins can only toggle between buyer and seller
            if requested_role not in ["buyer", "seller"]:
                raise HTTPException(403, "Cannot self-assign administrative roles")
    if updates:
        await db.users.update_one({"id": user["id"]}, {"$set": updates})
        user.update(updates)
    return public_user(user)


@api.post("/auth/become-seller")
async def become_seller(user=Depends(current_user)):
    """Upgrades a buyer account to seller immediately."""
    if user.get("role") in ["admin", "sub-admin"]:
        return public_user(user)
    await db.users.update_one({"id": user["id"]}, {"$set": {"role": "seller"}})
    user["role"] = "seller"
    return public_user(user)


# ============== SELLER VERIFICATION & ONBOARDING ==============
@api.post("/seller/verify/send-code")
async def seller_verify_send_code(data: SellerVerifySendCodeInput, user=Depends(current_user)):
    """Sends 6-digit OTP code to email or phone with 1:1 uniqueness check."""
    val = data.value.strip()
    if not val:
        raise HTTPException(400, f"{data.type.capitalize()} is required")
    
    if data.type == "phone":
        # Strict 1:1 check: No other seller can be bound to this phone number
        existing = await db.users.find_one({"phone": val, "seller_verified": True, "id": {"$ne": user["id"]}})
        if existing:
            raise HTTPException(409, "This phone number is already registered to another active seller account. 1 seller account can only be tied to 1 unique phone number.")
    elif data.type == "email":
        val = val.lower()
        existing = await db.users.find_one({"email": val, "seller_verified": True, "id": {"$ne": user["id"]}})
        if existing:
            raise HTTPException(409, "This email is already registered to another active seller account.")
    else:
        raise HTTPException(400, "Invalid verification type")
    if data.type == "phone":
        # 2026-11-10: there is no SMS provider yet, so phone numbers can't be verified. The number is
        # kept as a contact detail; activation needs a confirmed email instead.
        raise HTTPException(501, "Phone verification isn't available yet. Your number is saved as a contact number.")

    now = datetime.now(timezone.utc)
    prev = await db.verification_codes.find_one({"user_id": user["id"], "type": data.type, "value": val})
    sent_at = (prev or {}).get("created_at")
    if sent_at and sent_at.tzinfo is None:
        sent_at = sent_at.replace(tzinfo=timezone.utc)
    if sent_at and (now - sent_at).total_seconds() < 60 and not (prev or {}).get("verified"):
        raise HTTPException(429, "A code was just sent. Wait a minute before asking for another.")

    # 6-digit code, emailed and stored only as a hash (2026-11-10: it used to be returned to the browser).
    otp = f"{secrets.randbelow(900000) + 100000}"
    await db.verification_codes.update_one(
        {"user_id": user["id"], "type": data.type, "value": val},
        {"$set": {"code_hash": hashlib.sha256(otp.encode()).hexdigest(), "expires_at": now + timedelta(minutes=10),
                  "verified": False, "attempts": 0, "created_at": now}, "$unset": {"code": ""}},
        upsert=True
    )
    if not await emailer.seller_code(val, user.get("name", "there"), otp):
        raise HTTPException(503, "We couldn't send the email right now. Please try again in a few minutes.")
    return {"ok": True, "message": f"We emailed a 6-digit code to {val}."}


@api.post("/seller/verify/confirm-code")
async def seller_verify_confirm_code(data: SellerVerifyConfirmInput, user=Depends(current_user)):
    """Confirms 6-digit OTP code for email or phone."""
    val = data.value.strip().lower() if data.type == "email" else data.value.strip()
    record = await db.verification_codes.find_one({"user_id": user["id"], "type": data.type, "value": val})
    if not record or not record.get("code_hash"):
        raise HTTPException(400, "Invalid verification code. Please check and try again.")
    if record.get("attempts", 0) >= 5:
        raise HTTPException(429, "Too many wrong codes. Please request a new code.")
    exp = record.get("expires_at")
    if exp and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp and exp < datetime.now(timezone.utc):
        raise HTTPException(400, "Verification code has expired. Please request a new code.")
    if not secrets.compare_digest(hashlib.sha256(data.code.strip().encode()).hexdigest(), record["code_hash"]):
        await db.verification_codes.update_one({"_id": record["_id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(400, "Invalid verification code. Please check and try again.")

    await db.verification_codes.update_one({"_id": record["_id"]}, {"$set": {"verified": True}, "$unset": {"code_hash": ""}})
    if data.type == "email" and val == (user.get("email") or "").lower():
        await db.users.update_one({"id": user["id"]}, {"$set": {"email_verified": True}})
    return {"ok": True, "verified": True}


@api.get("/seller/check-username")
async def check_seller_username(username: str = Query(...), request: Request = None):
    """Live validation to ensure username is unique across all users."""
    uname = username.strip().lower()
    if len(uname) < 3:
        return {"available": False, "reason": "Username must be at least 3 characters."}
    if not uname.replace("_", "").replace("-", "").isalnum():
        return {"available": False, "reason": "Only letters, numbers, hyphens, and underscores allowed."}
    user = None
    if request:
        try:
            user = await current_user(request)
        except Exception:
            pass
    query = {"username": {"$regex": f"^{uname}$", "$options": "i"}}
    if user:
        query["id"] = {"$ne": user["id"]}
    existing = await db.users.find_one(query)
    if existing:
        return {"available": False, "reason": "This username is already taken. Please choose another."}
    return {"available": True}


@api.post("/seller/activate")
async def seller_activate(data: SellerActivateInput, user=Depends(current_user)):
    """Upgrades user to verified seller once both email and phone are verified."""
    phone = data.phone.strip()
    if not phone:
        raise HTTPException(400, "Phone number is required")
        
    existing_phone = await db.users.find_one({"phone": phone, "seller_verified": True, "id": {"$ne": user["id"]}})
    if existing_phone:
        raise HTTPException(409, "This phone number is already registered to another seller account.")
    
    # A confirmed email is required (phone numbers can't be verified yet: no SMS provider).
    email = (user.get("email") or "").lower()
    email_rec = await db.verification_codes.find_one({"user_id": user["id"], "type": "email", "value": email, "verified": True})
    email_ok = bool(email_rec) or user.get("email_verified") is True or user.get("auth_provider") == "google"
    if not email_ok:
        raise HTTPException(400, "Confirm your email address first: enter the code we emailed you.")
    phone_rec = await db.verification_codes.find_one({"user_id": user["id"], "type": "phone", "value": phone, "verified": True})
    
    # Check username uniqueness if provided
    username = (data.username or "").strip().lower()
    if username:
        if len(username) < 3:
            raise HTTPException(400, "Username must be at least 3 characters")
        existing_u = await db.users.find_one({"username": {"$regex": f"^{username}$", "$options": "i"}, "id": {"$ne": user["id"]}})
        if existing_u:
            raise HTTPException(409, "This username is already taken. Please choose another.")
    
    # Generate 24-character emergency recovery key
    recovery_key = "PROD-" + secrets.token_hex(10).upper()
    key_hash = bcrypt.hashpw(recovery_key.encode(), bcrypt.gensalt()).decode()
    
    chosen_tier = data.tier if data.tier in ["free", "plus", "pro"] else "free"
    
    updates = {
        "role": "seller",
        "seller_verified": True,
        "phone": phone,
        "phone_verified": bool(phone_rec) or bool(user.get("phone_verified")),
        "email_verified": True,  # checked above
        "recovery_key_hash": key_hash,
        "seller_tier": chosen_tier,
        "seller_activated_at": datetime.now(timezone.utc).isoformat(),
    }
    if username:
        updates["username"] = username
    if data.storename:
        updates["storename"] = data.storename.strip()
    if data.store_logo_url:
        updates["store_logo_url"] = data.store_logo_url.strip()
    if data.avatar_url:
        updates["avatar_url"] = data.avatar_url.strip()
    
    await db.users.update_one({"id": user["id"]}, {"$set": updates})
    user.update(updates)
    
    return {
        "user": public_user(user),
        "recovery_key": recovery_key,
        "message": "Congratulations! Your seller account is now active."
    }


@api.post("/seller/recovery/reset")
async def seller_recovery_reset(data: SellerRecoveryInput, user=Depends(current_user)):
    """Allows verified sellers to reset their phone or email if lost, with strict anti-fraud checks."""
    new_val = data.new_value.strip()
    if not new_val:
        raise HTTPException(400, "New phone or email is required")
        
    authenticated = False
    if data.recovery_type == "recovery_key":
        rec_hash = user.get("recovery_key_hash")
        if not rec_hash or not data.proof_code or not bcrypt.checkpw(data.proof_code.strip().encode(), rec_hash.encode()):
            raise HTTPException(403, "Invalid emergency recovery key.")
        authenticated = True
    elif data.password:
        if "password_hash" not in user or not bcrypt.checkpw(data.password.encode(), user["password_hash"].encode()):
            raise HTTPException(401, "Account password verification failed.")
        authenticated = True
    else:
        # Codes are no longer stored in plain text (2026-11-10), so only the password or recovery key works.
        raise HTTPException(403, "Confirm it's you with your account password or your recovery key.")
        
    if not authenticated:
        raise HTTPException(403, "Identity confirmation failed.")

    if "@" in new_val:
        new_val = new_val.lower()
        conflict = await db.users.find_one({"email": new_val, "seller_verified": True, "id": {"$ne": user["id"]}})
        if conflict:
            raise HTTPException(409, "This email is already in use by another verified seller.")
        field = "email"
    else:
        conflict = await db.users.find_one({"phone": new_val, "seller_verified": True, "id": {"$ne": user["id"]}})
        if conflict:
            raise HTTPException(409, "This phone number is already registered to another active seller.")
        field = "phone"
        
    lock_until = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    
    updates = {
        field: new_val,
        # The new address/number isn't proven yet: a new email must be confirmed from the link we send.
        f"{field}_verified": False,
        "payout_lock_until": lock_until,
        "last_recovery_at": datetime.now(timezone.utc).isoformat(),
    }
    
    await db.users.update_one({"id": user["id"]}, {"$set": updates})
    user.update(updates)
    if field == "email":
        token = secrets.token_urlsafe(32)
        await db.users.update_one({"id": user["id"]}, {"$set": {"email_verify": {
            "hash": hashlib.sha256(token.encode()).hexdigest(),
            "expires": (datetime.now(timezone.utc) + timedelta(hours=48)).isoformat()}}})
        spawn(emailer.verify_email(new_val, user.get("name", "there"), token))

    return {
        "user": public_user(user),
        "message": f"Successfully updated your {field}. Note: Payouts are temporarily locked for 24 hours as a security precaution.",
        "payout_lock_until": lock_until
    }


# ============== SELLER STUDIO ANALYTICS, PAYOUTS & PRO TIER ==============
@api.get("/seller/analytics")
async def seller_analytics(user=Depends(current_user)):
    """Returns analytics for Seller Studio: earnings, views, order counts, and compute hours."""
    uid = user["id"]
    my_products = await db.products.find({"seller_id": uid}, {"_id": 0}).to_list(100)
    my_rentals = await db.rentals.find({"owner_id": uid}, {"_id": 0}).to_list(100)
    
    p_ids = [p["id"] for p in my_products]
    r_ids = [r["id"] for r in my_rentals]
    all_listing_ids = set(p_ids + r_ids)
    
    orders = await db.orders.find({"items.id": {"$in": list(all_listing_ids)}}, {"_id": 0}).to_list(500)
    
    total_gross = 0.0
    items_sold_count = 0
    recent_transactions = []
    
    for o in orders:
        for it in o.get("items", []):
            if it.get("id") in all_listing_ids:
                amt = float(it.get("price", 0)) * int(it.get("quantity", 1))
                total_gross += amt
                items_sold_count += int(it.get("quantity", 1))
                recent_transactions.append({
                    "order_id": o.get("id"),
                    "item_title": it.get("title"),
                    "amount": amt,
                    "date": o.get("created_at"),
                    "kind": it.get("kind", "product")
                })
                
    recent_transactions.sort(key=lambda x: x.get("date", ""), reverse=True)
    
    withdrawals = await db.payout_requests.find({"user_id": uid, "status": "completed"}, {"_id": 0}).to_list(100)
    total_withdrawn = sum(w.get("amount", 0.0) for w in withdrawals)
    
    is_pro = user.get("seller_tier") == "pro"
    is_plus = user.get("seller_tier") == "plus"
    comm_rate = 0.0 if is_pro else (0.05 if is_plus else 0.10)
    net_earnings = round(total_gross * (1 - comm_rate), 2)
    # GPU rentals of this seller's machines, once they've ended and been charged (finish_instance),
    # minus the same platform fee finish_instance credits by. 2026-11-11: these were left out, so
    # hosts never saw or could withdraw their compute earnings.
    from currency_engine import get_commission_rate
    ended = await db.instances.find({"seller_id": uid, "status": "terminated"}, {"_id": 0, "cost_accumulated": 1}).to_list(5000)
    compute_net = round(sum(float(i.get("cost_accumulated", 0) or 0) for i in ended) * (1.0 - get_commission_rate(user.get("seller_tier"))), 2)
    net_earnings = round(net_earnings + compute_net, 2)
    available_balance = max(0.0, round(net_earnings - total_withdrawn, 2))
    
    # Real GPU hours: runtime recorded on instances that renters ran on this seller's machines.
    my_instances = await db.instances.find({"seller_id": uid}, {"_id": 0, "total_runtime_seconds": 1}).to_list(1000)
    gpu_hours = round(sum(float(i.get("total_runtime_seconds", 0) or 0) for i in my_instances) / 3600.0, 1)
    
    return {
        "total_gross": round(total_gross, 2),
        "net_earnings": net_earnings,
        "compute_net_earnings": compute_net,
        "available_balance": available_balance,
        "total_withdrawn": round(total_withdrawn, 2),
        "items_sold": items_sold_count,
        "gpu_hours": gpu_hours,
        "active_listings": len(my_products) + len(my_rentals),
        "commission_rate": comm_rate,
        "is_pro": is_pro,
        "is_plus": is_plus,
        "tier": user.get("seller_tier", "free"),
        "recent_transactions": recent_transactions[:10],
    }


@api.get("/seller/listings")
async def seller_listings(user=Depends(current_user)):
    """The signed-in seller's own products and GPU listings, including ones still awaiting review."""
    uid = user["id"]
    products = await db.products.find({"seller_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(500)
    rentals = await db.rentals.find({"owner_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(200)
    for r in rentals:
        r["is_online"] = host_tunnel_manager.is_connected(r.get("id"))
        r["pairing_code"] = pairing_code(r)
        meta = node_hub.meta.get(r["id"]) or {}
        r["live"] = meta.get("live")
        r["gpu_temp_c"] = meta.get("gpu_temp_c")
    return {"products": products, "rentals": rentals}


@api.get("/seller/payout-settings")
async def get_payout_settings(user=Depends(current_user)):
    doc = await db.seller_payout_settings.find_one({"user_id": user["id"]}, {"_id": 0})
    return doc or {"method": None, "details": {}}


@api.post("/seller/payout-settings")
async def save_payout_settings(data: PayoutSettingsInput, user=Depends(current_user)):
    if data.method not in ["bank", "paypal", "upi"]:
        raise HTTPException(400, "Supported methods are 'bank', 'paypal', or 'upi'")
    
    entry = {
        "user_id": user["id"],
        "method": data.method,
        "details": data.details,
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    await db.seller_payout_settings.update_one({"user_id": user["id"]}, {"$set": entry}, upsert=True)
    return {"ok": True, "method": data.method, "details": data.details}


@api.get("/seller/wallet")
async def get_seller_wallet(currency: Optional[str] = Query(None), user=Depends(current_user)):
    uid = user["id"]
    payout_lock_until = user.get("payout_lock_until")
    is_locked = False
    if payout_lock_until:
        try:
            exp = datetime.fromisoformat(payout_lock_until)
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp > datetime.now(timezone.utc):
                is_locked = True
        except Exception:
            pass
            
    analytics = await seller_analytics(user)
    history = await db.payout_requests.find({"user_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(100)
    settings = await db.seller_payout_settings.find_one({"user_id": uid}, {"_id": 0})
    
    preferred_currency = (currency or (settings.get("currency") if settings else None) or "USD").upper()
    if preferred_currency not in SUPPORTED_CURRENCIES:
        preferred_currency = "USD"

    avail_usd = float(analytics.get("available_balance", 0.0))
    # Pending = withdrawals requested but not yet paid out.
    pending_usd = round(sum(float(h.get("amount", 0) or 0) for h in history if h.get("status") == "processing"), 2)
    withdrawn_usd = float(analytics.get("total_withdrawn", 0.0))

    avail_local = currency_service.convert(avail_usd, "USD", preferred_currency)
    pending_local = currency_service.convert(pending_usd, "USD", preferred_currency)
    withdrawn_local = currency_service.convert(withdrawn_usd, "USD", preferred_currency)
    
    return {
        "available_balance": avail_usd,
        "pending_balance": pending_usd,
        "total_withdrawn": withdrawn_usd,
        "currency": preferred_currency,
        "exchange_rate": currency_service.rates.get(preferred_currency, 1.0),
        "available_balance_local": avail_local,
        "formatted_available_balance": currency_service.format_currency(avail_local, preferred_currency),
        "pending_balance_local": pending_local,
        "formatted_pending_balance": currency_service.format_currency(pending_local, preferred_currency),
        "total_withdrawn_local": withdrawn_local,
        "formatted_total_withdrawn": currency_service.format_currency(withdrawn_local, preferred_currency),
        "supported_currencies": list(SUPPORTED_CURRENCIES.keys()),
        "is_locked": is_locked,
        "payout_lock_until": payout_lock_until if is_locked else None,
        "payout_method": settings.get("method") if settings else None,
        "payout_details": settings.get("details") if settings else {},
        "history": history
    }


@api.post("/seller/payout-withdraw")
async def request_payout_withdraw(data: PayoutWithdrawInput, user=Depends(current_user)):
    if data.amount < 10.0:
        raise HTTPException(400, "Minimum withdrawal amount is $10.00")
        
    payout_lock_until = user.get("payout_lock_until")
    if payout_lock_until:
        try:
            exp = datetime.fromisoformat(payout_lock_until)
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if exp > datetime.now(timezone.utc):
                raise HTTPException(403, f"Withdrawals are locked until {exp.strftime('%Y-%m-%d %H:%M UTC')} due to a recent security update.")
        except HTTPException:
            raise
        except Exception:
            pass
            
    settings = await db.seller_payout_settings.find_one({"user_id": user["id"]}, {"_id": 0})
    if not settings or not settings.get("method"):
        raise HTTPException(400, "Please connect a bank account or e-wallet before requesting a withdrawal.")
        
    analytics = await seller_analytics(user)
    if data.amount > analytics["available_balance"]:
        raise HTTPException(400, f"Insufficient funds. Maximum available is ${analytics['available_balance']:.2f}")
        
    req = {
        "id": "WDR-" + secrets.token_hex(6).upper(),
        "user_id": user["id"],
        "amount": round(data.amount, 2),
        "method": settings["method"],
        "destination": settings["details"].get("account_number") or settings["details"].get("paypal_email") or settings["details"].get("upi_id") or "Connected Account",
        "status": "processing",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.payout_requests.insert_one(req)
    return {"ok": True, "withdrawal": {k: v for k, v in req.items() if k != "_id"}}


@api.get("/seller/subscription")
async def get_seller_subscription(user=Depends(current_user)):
    tier = user.get("seller_tier", "free")
    comm_rate = 0.0 if tier == "pro" else (0.05 if tier == "plus" else 0.10)
    return {
        "tier": tier,
        "is_pro": tier == "pro",
        "is_plus": tier == "plus",
        "commission_rate": comm_rate,
        "benefits": [
            "0% Marketplace Fee for Pro (5% for Plus, 10% for Free)",
            "Featured & Top-ranked algorithmic search placement",
            "Real-time live GPU hardware telemetry & node SLA monitor",
            "Instant automated bank & e-wallet payouts",
            "Verified Golden Badge & VIP Support"
        ]
    }


@api.post("/seller/subscription/upgrade")
async def upgrade_seller_subscription(data: SubscriptionInput, user=Depends(current_user)):
    tier = data.tier if data.tier in ["free", "plus", "pro"] else "free"
    # Paid plans need a real subscription charge, which doesn't exist yet. Only allow moving to Free.
    if tier != "free":
        raise HTTPException(503, "Paid plans aren't available yet: payments aren't live.")
    await db.users.update_one({"id": user["id"]}, {"$set": {"seller_tier": tier}})
    user["seller_tier"] = tier
    return {"ok": True, "tier": tier, "user": public_user(user)}


# ============== PRODUCTS & RENTALS ==============
# Digital-products marketplace (shop, sell, product orders): paused by the owner on 2026-11-26
# "until further notice". Set MARKETPLACE_ENABLED=true to bring it back. GPU rentals and machine
# hosting are not affected.
MARKETPLACE_ENABLED = os.environ.get("MARKETPLACE_ENABLED", "").strip().lower() == "true"
MARKETPLACE_PAUSED_MSG = "The shop is paused for now."


@api.get("/products")
async def products(q: str = "", category: str = "all", sort: str = "recent", min_price: float = 0, max_price: float = 100000):
    if not MARKETPLACE_ENABLED:
        return []
    query = {"approved": True, "price": {"$gte": min_price, "$lte": max_price}}
    if category != "all":
        query["category"] = category
    rows = await db.products.find(query, {"_id": 0}).to_list(200)
    if q:
        ql = q.lower()
        rows = [r for r in rows if ql in (r.get("title", "") + " " + r.get("description", "") + " " + " ".join(r.get("tags", []))).lower()]
    if sort == "price_asc":
        rows.sort(key=lambda x: x["price"])
    elif sort == "price_desc":
        rows.sort(key=lambda x: -x["price"])
    return rows


@api.get("/products/{pid}")
async def product_detail(pid: str):
    if not MARKETPLACE_ENABLED:
        raise HTTPException(404, "Product not found")
    r = await db.products.find_one({"id": pid}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Product not found")
    return r


@api.post("/products")
async def create_product(data: ProductInput, user=Depends(current_user)):
    if not MARKETPLACE_ENABLED:
        raise HTTPException(403, MARKETPLACE_PAUSED_MSG)
    if user.get("role") not in ["seller", "admin", "sub-admin"]:
        raise HTTPException(403, "Seller access required")
    item = data.model_dump() | {
        "id": str(uuid.uuid4()),
        "approved": user.get("role") in ["admin", "sub-admin"],
        "seller": user["name"],
        "seller_id": user["id"],
        "type": "digital",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.products.insert_one(item)
    return {k: v for k, v in item.items() if k != "_id"}


@api.get("/rentals")
async def rentals(q: str = "", sort: str = "recent", partners: bool = False):
    rows = await db.rentals.find({"status": "approved"}, {"_id": 0, "pairing_token": 0}).to_list(200)
    busy = {i.get("rental_id") for i in await db.instances.find({"status": {"$in": ["running", "paused"]}}, {"_id": 0, "rental_id": 1}).to_list(1000)}  # Gamezone test sessions have no rental
    for r in rows:
        add_availability(r, busy)
    if partners and partners_enabled():
        rows += [{k: v for k, v in r.items() if k not in ("offer_id", "cost")} for r in vast_market.cache.fresh()]
    if q:
        ql = q.lower()
        rows = [r for r in rows if ql in (r.get("title", "") + " " + r.get("gpu", "") + " " + r.get("description", "")).lower()]
    if sort == "price_asc":
        rows.sort(key=lambda x: x["price"])
    elif sort == "price_desc":
        rows.sort(key=lambda x: -x["price"])
    return rows


# ---------- "Notify me when a GPU is free" ----------
# rental_id is a listing id, or "any" for the first approved machine that becomes available.
MAX_WATCHES_PER_USER = 10


@api.post("/rentals/{rid}/notify")
async def watch_rental(rid: str, user=Depends(current_user)):
    if rid != "any" and not await db.rentals.find_one({"id": rid, "status": "approved"}, {"_id": 0, "id": 1}):
        raise HTTPException(404, "Machine not found")
    if not user.get("email"):
        raise HTTPException(400, "Your account has no email address")
    if await db.gpu_watches.find_one({"user_id": user["id"], "rental_id": rid}, {"_id": 0, "id": 1}):
        return {"ok": True, "already": True}
    mine = await db.gpu_watches.find({"user_id": user["id"]}, {"_id": 0, "id": 1}).to_list(MAX_WATCHES_PER_USER + 1)
    if len(mine) >= MAX_WATCHES_PER_USER:
        raise HTTPException(429, f"You can ask to be notified about up to {MAX_WATCHES_PER_USER} machines at a time.")
    await db.gpu_watches.insert_one({"id": f"gw-{uuid.uuid4().hex[:10]}", "user_id": user["id"], "email": user["email"],
                                     "rental_id": rid, "created_at": datetime.now(timezone.utc).isoformat()})
    return {"ok": True}


@api.delete("/rentals/{rid}/notify")
async def unwatch_rental(rid: str, user=Depends(current_user)):
    await db.gpu_watches.delete_many({"user_id": user["id"], "rental_id": rid})
    return {"ok": True}


async def notify_available_gpus():
    """Email each waiting user once when the machine they asked about (or any machine) is available."""
    watches = await db.gpu_watches.find({}, {"_id": 0}).to_list(5000)
    if not watches:
        return
    rows = await db.rentals.find({"status": "approved"}, {"_id": 0, "pairing_token": 0}).to_list(1000)
    busy = {i.get("rental_id") for i in await db.instances.find({"status": {"$in": ["running", "paused"]}}, {"_id": 0, "rental_id": 1}).to_list(5000)}  # Gamezone test sessions have no rental
    free = {}
    for r in rows:
        add_availability(r, busy)
        if r.get("availability") == "available":
            free[r["id"]] = r
    if not free:
        return
    first_free = next(iter(free.values()))
    for w in watches:
        r = first_free if w["rental_id"] == "any" else free.get(w["rental_id"])
        if not r:
            continue
        await db.gpu_watches.delete_many({"id": w["id"]})
        spawn(emailer.gpu_available(w["email"], r.get("gpu") or "GPU", r["id"]))


async def gpu_watch_loop():
    while True:
        await asyncio.sleep(60)
        try:
            await notify_available_gpus()
        except Exception as e:
            logger.warning(f"gpu watch loop: {e}")


@api.get("/rentals/{rid}")
async def rental_detail(rid: str):
    if rid.startswith("vast-"):
        row = vast_market.cache.get(rid)
        if not row:
            raise HTTPException(404, "This partner machine was just rented by someone else. Pick another one.")
        return {k: v for k, v in row.items() if k not in ("offer_id", "cost")}
    r = await db.rentals.find_one({"id": rid}, {"_id": 0, "pairing_token": 0})
    if not r:
        raise HTTPException(404, "Rental not found")
    busy = {i["rental_id"] for i in await db.instances.find({"rental_id": rid, "status": {"$in": ["running", "paused"]}}, {"_id": 0, "rental_id": 1}).to_list(5)}
    add_availability(r, busy)
    return r


def add_availability(r: dict, busy: set):
    """availability: available | in_use | paused | not_ready | offline -- what a renter can do right now.
    not_ready: online, but the machine says Docker isn't running, so a rental would fail (2026-11-11)."""
    rid = r.get("id")
    r["is_online"] = host_tunnel_manager.is_connected(rid)
    meta = node_hub.meta.get(rid) or {}
    r["live"] = meta.get("live")
    r["in_use"] = rid in busy
    if not r["is_online"]:
        r["availability"] = "offline"
    elif r["in_use"]:
        r["availability"] = "in_use"
    elif meta.get("live") is False:
        r["availability"] = "paused"
    elif meta.get("docker") is False and meta.get("transport") == "node-v1":
        r["availability"] = "not_ready"
    else:
        r["availability"] = "available"


@api.post("/rentals")
async def create_rental(data: RentalInput, user=Depends(current_user)):
    if user.get("role") not in ["seller", "admin", "sub-admin"]:
        raise HTTPException(403, "Seller access required")
    
    rental_id = f"r-{uuid.uuid4().hex[:10]}"
    node_id = data.node_id or f"node-{rental_id[2:]}"
    pairing_token = f"ptok_{uuid.uuid4().hex[:16]}"
    now_iso = datetime.now(timezone.utc).isoformat()

    # hardware_signature only shows the seller's browser sent specs from the local agent; it can be
    # forged, so it is a hint for the reviewer, never a reason to skip review.
    is_verified = bool(data.hardware_signature)
    status = "approved" if user.get("role") in ["admin", "sub-admin"] else "pending"

    item = data.model_dump() | {
        # Prices are set by Productify admins (2026-11-15); a host's own figure is ignored.
        **({} if user.get("role") in ["admin", "sub-admin"] else {"price": 0.0}),
        "id": rental_id,
        "node_id": node_id,
        "status": status,
        "is_verified": is_verified,
        "is_online": True,
        "owner": user["name"],
        "owner_id": user["id"],
        "pairing_token": pairing_token,
        "gaming_ready": bool(data.gaming_ready),
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    await db.rentals.insert_one(item)

    # Ensure node entry is registered in db.nodes for platform reverse tunnel & watchdog
    await db.nodes.update_one(
        {"id": node_id},
        {"$set": {
            "id": node_id,
            "rental_id": rental_id,
            "owner_id": user["id"],
            "owner_name": user["name"],
            "gpu": data.gpu,
            "vram": data.vram,
            "gaming_ready": bool(data.gaming_ready),
            "status": "ONLINE_IDLE",
            "last_heartbeat": now_iso,
            "pairing_token": pairing_token,
            "thermal_ceiling": data.thermal_ceiling or 75,
            "updated_at": now_iso,
        }},
        upsert=True
    )

    return {k: v for k, v in item.items() if k != "_id"}


# ============== SELLER MACHINES (pair first, hardware fills itself in) ==============
# Lifecycle: awaiting_pairing -> (agent connects, hardware recorded) -> paired
#            -> seller sets price -> pending (admin review) -> approved
MACHINE_EDITABLE = ("awaiting_pairing", "paired", "rejected")


def pairing_code(rental: dict) -> Optional[str]:
    """What the seller pastes into Productify Node: listing id and token in one string."""
    if rental.get("pairing_token"):
        return f"{rental['id']}.{rental['pairing_token']}"
    return None


def require_seller(user: dict):
    if user.get("role") not in ["seller", "admin", "sub-admin"]:
        raise HTTPException(403, "Seller access required")


@api.post("/seller/machines")
async def create_machine(user=Depends(current_user)):
    """Start a GPU listing with nothing but a pairing code. Hardware comes from the machine itself."""
    require_seller(user)
    waiting = await db.rentals.count_documents({"owner_id": user["id"], "status": "awaiting_pairing"})
    if waiting >= 5:
        raise HTTPException(400, "You already have 5 machines waiting to be paired. Pair or delete one first.")
    rental_id = f"r-{uuid.uuid4().hex[:10]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    item = {
        "id": rental_id,
        "node_id": "",
        "title": "",
        "gpu": "",
        "vram": "",
        "price": 0.0,
        "location": "",
        "image": "",
        "description": "",
        "specs": {},
        "status": "awaiting_pairing",
        "is_verified": False,
        "owner": user["name"],
        "owner_id": user["id"],
        "pairing_token": f"ptok_{uuid.uuid4().hex[:16]}",
        "gaming_ready": False,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    await db.rentals.insert_one(item)
    out = {k: v for k, v in item.items() if k != "_id"}
    out["pairing_code"] = pairing_code(item)
    return out


class MachinePublishInput(BaseModel):
    price: Optional[float] = None  # ignored: Productify admins set prices (2026-11-15); kept so old pages still work
    title: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=80)
    description: Optional[str] = Field(default=None, max_length=2000)


@api.post("/seller/machines/{rid}/publish")
async def publish_machine(rid: str, data: MachinePublishInput, user=Depends(current_user)):
    """Send a paired machine for review (optional title/city). Productify sets the price at review."""
    require_seller(user)
    r = await db.rentals.find_one({"id": rid, "owner_id": user["id"]}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Machine not found")
    if r.get("status") not in MACHINE_EDITABLE and r.get("status") not in ("pending", "approved"):
        raise HTTPException(400, "This machine can't be changed right now")
    if not r.get("gpu"):
        raise HTTPException(400, "Pair the machine with Productify Node first so its hardware is known.")
    if r["gpu"].startswith("CPU only") or not r.get("vram"):
        # 2026-11-10: renters book GPUs; a machine without a detected NVIDIA GPU can't be listed.
        raise HTTPException(400, "Productify Node didn't find an NVIDIA GPU on this machine. Install or update the "
                                 "NVIDIA driver, restart Productify Node, and try again once the GPU shows here.")
    checks = machine_rules.check(r)
    if not any(c["ok"] for c in checks.values()):
        need = checks["basic"]["missing"]
        raise HTTPException(400, "This machine is below Productify's minimum for any use. It needs " + ", ".join(need) + ".")
    update = {
        "uses": [u for u, c in checks.items() if c["ok"]],
        "title": (data.title or "").strip() or r.get("title") or r["gpu"],
        "location": (data.location or "").strip() or r.get("location", ""),
        "description": (data.description or "").strip() if data.description is not None else r.get("description", ""),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    # Name/city changes on a live listing stay live; anything else goes to review (where the price is set).
    update["status"] = "approved" if r.get("status") == "approved" else "pending"
    await db.rentals.update_one({"id": rid}, {"$set": update})
    return {**r, **update, "pairing_code": pairing_code(r)}


@api.delete("/seller/machines/{rid}")
async def delete_machine(rid: str, user=Depends(current_user)):
    """Remove a machine that was never published (or was rejected)."""
    require_seller(user)
    r = await db.rentals.find_one({"id": rid, "owner_id": user["id"]}, {"_id": 0, "status": 1})
    if not r:
        raise HTTPException(404, "Machine not found")
    if r.get("status") not in MACHINE_EDITABLE:
        raise HTTPException(400, "Live or in-review listings can't be deleted here; contact support.")
    await db.rentals.delete_one({"id": rid, "owner_id": user["id"]})
    node_hub.meta.pop(rid, None)
    return {"ok": True}


def vram_label(mb) -> str:
    try:
        mb = int(mb)
    except (TypeError, ValueError):
        return ""
    return f"{round(mb / 1024)} GB" if mb >= 1024 else (f"{mb} MB" if mb > 0 else "")


async def record_machine_hardware(rental_id: str, hello: dict):
    """Called when a Productify Node v2 agent says hello: store what the machine reported."""
    r = await db.rentals.find_one({"id": rental_id}, {"_id": 0, "status": 1, "title": 1, "gamezone": 1})
    if not r:
        return
    gpu = str(hello.get("gpu") or "").strip()[:80]
    specs = {
        "cpu": f"{int(hello['cpu_cores'])} cores" if isinstance(hello.get("cpu_cores"), (int, float)) else None,
        "cpu_model": str(hello.get("cpu") or "").strip()[:80] or None,
        "ram": f"{round(int(hello['ram_mb']) / 1024)} GB" if isinstance(hello.get("ram_mb"), (int, float)) and hello["ram_mb"] > 0 else None,
        "os": str(hello.get("os") or "")[:20] or None,
        "docker": bool(hello.get("docker")),
        "gpu_in_docker": bool(hello.get("gpu_in_docker")),
    }
    update = {
        "gpu": gpu or "CPU only (no NVIDIA GPU found)",
        "vram": vram_label(hello.get("vram_mb")),
        "specs": {k: v for k, v in specs.items() if v is not None},
        "node_id": str(hello.get("node_id") or "")[:64],
        "agent_version": str(hello.get("agent_version") or "")[:32],
        "hardware_reported_at": datetime.now(timezone.utc).isoformat(),
        "is_verified": True,  # reported by the paired agent, not typed by the seller
    }
    gz = hello.get("gamezone")
    if isinstance(gz, dict):  # Node 2.2+: Gamezone needs Windows Pro/Enterprise/Education + Hyper-V + GPU partitioning
        update["gamezone"] = {
            "eligible": gz.get("eligible") is True,
            "edition": str(gz.get("edition") or "")[:60],
            "hyperv": gz.get("hyperv") is True,
            "gpu_partition": gz.get("gpu_partition") is True,
            "reasons": [str(x)[:300] for x in (gz.get("reasons") or [])][:5] if isinstance(gz.get("reasons"), list) else [],
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }
    if r.get("status") == "awaiting_pairing":
        update["status"] = "paired"
    if not r.get("title"):
        update["title"] = update["gpu"]
    update["uses"] = machine_rules.uses_ok({**r, **update})
    await db.rentals.update_one({"id": rental_id}, {"$set": update})


# ============== ADMIN ==============
@api.get("/machines/requirements")
async def machine_requirements():
    return {"uses": machine_rules.public_requirements()}


@api.get("/admin/pending")
async def pending(user=Depends(current_user)):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    return await db.rentals.find({"status": "pending"}, {"_id": 0}).to_list(100)


# ---------- Machine prices: set by Productify admins (2026-11-15) ----------
# A price per GPU model (db.gpu_prices, key = e.g. "RTX 3060") plus an optional per-machine override.
class GpuPriceInput(BaseModel):
    gpu: str = Field(min_length=2, max_length=60)
    price: float = Field(gt=0, le=100)


class MachinePriceInput(BaseModel):
    price: Optional[float] = Field(default=None, gt=0, le=100)  # None = use the GPU table price


def require_admin(user: dict):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")


async def table_price(gpu: str):
    row = await db.gpu_prices.find_one({"key": machine_rules.price_key(gpu)}, {"_id": 0, "price": 1})
    return float(row["price"]) if row else None


@api.get("/admin/gpu-prices")
async def admin_gpu_prices(user=Depends(current_user)):
    require_admin(user)
    return await db.gpu_prices.find({}, {"_id": 0}).sort("key", 1).to_list(500)


@api.put("/admin/gpu-prices")
async def admin_set_gpu_price(data: GpuPriceInput, user=Depends(current_user)):
    """Set the hourly price for a GPU model; approved machines with that GPU and no override follow it."""
    require_admin(user)
    key = machine_rules.price_key(data.gpu)
    price = round(float(data.price), 2)
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.gpu_prices.update_one({"key": key}, {"$set": {"key": key, "gpu": machine_rules.short_gpu(data.gpu),
                                                          "price": price, "updated_at": now_iso, "updated_by": user["id"]}},
                                   upsert=True)
    n = 0
    for r in await db.rentals.find({"status": {"$in": ["approved", "pending"]}, "price_override": {"$ne": True}},
                                   {"_id": 0, "id": 1, "gpu": 1}).to_list(2000):
        if machine_rules.price_key(r.get("gpu") or "") == key:
            await db.rentals.update_one({"id": r["id"]}, {"$set": {"price": price, "price_source": "table"}})
            n += 1
    return {"ok": True, "key": key, "price": price, "machines_updated": n}


@api.delete("/admin/gpu-prices/{key}")
async def admin_delete_gpu_price(key: str, user=Depends(current_user)):
    require_admin(user)
    await db.gpu_prices.delete_one({"key": key.upper()})
    return {"ok": True}


@api.post("/admin/rentals/{rid}/price")
async def admin_set_machine_price(rid: str, data: MachinePriceInput, user=Depends(current_user)):
    """Override one machine's price, or (price=None) go back to its GPU's table price."""
    require_admin(user)
    r = await db.rentals.find_one({"id": rid}, {"_id": 0, "gpu": 1})
    if not r:
        raise HTTPException(404, "Machine not found")
    if data.price is None:
        price = await table_price(r.get("gpu") or "")
        if price is None:
            raise HTTPException(400, "There's no table price for this GPU yet. Add one, or set a price for this machine.")
        upd = {"price": price, "price_override": False, "price_source": "table"}
    else:
        upd = {"price": round(float(data.price), 2), "price_override": True, "price_source": "admin"}
    await db.rentals.update_one({"id": rid}, {"$set": upd})
    return {"ok": True, **upd}


@api.post("/admin/rentals/{rid}/{decision}")
async def decide(rid: str, decision: str, data: Optional[MachinePriceInput] = None, user=Depends(current_user)):
    """Approve or reject a machine. Approving needs a price: the one sent here, else the GPU table price."""
    if user.get("role") not in ["admin", "sub-admin"] or decision not in ["approved", "rejected"]:
        raise HTTPException(403, "Admin access required")
    upd = {"status": decision}
    if decision == "approved":
        r = await db.rentals.find_one({"id": rid}, {"_id": 0}) or {}
        if data and data.price:
            upd.update({"price": round(float(data.price), 2), "price_override": True, "price_source": "admin"})
        else:
            price = await table_price(r.get("gpu") or "")
            if price is None and not r.get("price_override"):
                raise HTTPException(400, f"Set a price first: there's no table price for {machine_rules.short_gpu(r.get('gpu') or '') or 'this GPU'}.")
            if price is not None and not r.get("price_override"):
                upd.update({"price": price, "price_source": "table"})
        upd["uses"] = machine_rules.uses_ok(r)
    await db.rentals.update_one({"id": rid}, {"$set": upd})
    return {"ok": True, **{k: v for k, v in upd.items() if k != "status"}}


# ============== ADMIN OPERATIONS SUITE ==============
@api.get("/admin/stats")
async def admin_stats(user=Depends(current_user)):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    
    total_users = await db.users.count_documents({})
    sellers_count = await db.users.count_documents({"role": "seller"})
    buyers_count = await db.users.count_documents({"role": "buyer"})
    staff_count = await db.users.count_documents({"role": {"$in": ["admin", "sub-admin"]}})
    
    pending_rentals = await db.rentals.count_documents({"status": "pending"})
    pending_products = await db.products.count_documents({"approved": {"$ne": True}})
    
    payout_requests = await db.payout_requests.find({"status": "processing"}, {"_id": 0, "amount": 1}).to_list(500)
    pending_payouts_count = len(payout_requests)
    pending_payouts_amount = round(sum(p.get("amount", 0.0) for p in payout_requests), 2)
    
    completed_orders = await db.orders.find({"status": "completed"}, {"_id": 0, "total": 1}).to_list(1000)
    total_gmv = round(sum(o.get("total", 0.0) for o in completed_orders), 2)
    
    open_reports = await db.abuse_reports.count_documents({"status": "open"})
    active_products = await db.products.count_documents({"approved": True})
    active_rentals = await db.rentals.count_documents({"status": "approved"})

    return {
        "total_users": total_users,
        "sellers_count": sellers_count,
        "buyers_count": buyers_count,
        "staff_count": staff_count,
        "pending_reviews_count": pending_rentals + pending_products,
        "pending_rentals_count": pending_rentals,
        "pending_products_count": pending_products,
        "pending_payouts_count": pending_payouts_count,
        "pending_payouts_amount": pending_payouts_amount,
        "total_orders_count": len(completed_orders),
        "total_gmv": total_gmv,
        "open_reports_count": open_reports,
        "active_products": active_products,
        "active_rentals": active_rentals,
    }


@api.get("/admin/users")
async def admin_list_users(
    q: str = "",
    role: str = "all",
    limit: int = 50,
    skip: int = 0,
    user=Depends(current_user)
):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    
    query = {}
    if role != "all":
        if role == "staff":
            query["role"] = {"$in": ["admin", "sub-admin"]}
        else:
            query["role"] = role
            
    if q.strip():
        rgx = {"$regex": q.strip(), "$options": "i"}
        query["$or"] = [
            {"email": rgx},
            {"name": rgx},
            {"username": rgx},
            {"phone": rgx},
            {"storename": rgx}
        ]
        
    total = await db.users.count_documents(query)
    docs = await db.users.find(query, {"_id": 0, "password_hash": 0, "recovery_key_hash": 0})\
        .sort("created_at", -1)\
        .skip(skip)\
        .limit(max(1, min(100, limit)))\
        .to_list(100)
        
    return {
        "users": [public_user(u) for u in docs],
        "total": total,
        "limit": limit,
        "skip": skip
    }


@api.patch("/admin/users/{uid}/role")
async def admin_update_user_role(
    uid: str,
    data: AdminRoleUpdateInput,
    user=Depends(current_user)
):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
        
    new_role = data.role.strip().lower()
    if new_role not in ["buyer", "seller", "sub-admin", "admin"]:
        raise HTTPException(400, "Invalid role. Allowed: buyer, seller, sub-admin, admin")
        
    # Only super-admin can assign admin or sub-admin roles
    if new_role in ["admin", "sub-admin"] and user.get("role") != "admin":
        raise HTTPException(403, "Only super-admins can assign administrative roles")
        
    target = await db.users.find_one({"id": uid})
    if not target:
        raise HTTPException(404, "User not found")
        
    # Safety check: Protect the last admin
    if target.get("role") == "admin" and new_role != "admin":
        admin_count = await db.users.count_documents({"role": "admin"})
        if admin_count <= 1:
            raise HTTPException(400, "Cannot demote the only remaining administrator.")
            
    updates = {"role": new_role}
    if new_role == "seller":
        updates["seller_verified"] = True
        
    await db.users.update_one({"id": uid}, {"$set": updates})
    target.update(updates)
    return {"ok": True, "user": public_user(target)}


@api.patch("/admin/users/{uid}/status")
async def admin_update_user_status(
    uid: str,
    data: AdminStatusUpdateInput,
    user=Depends(current_user)
):
    if user.get("role") != "admin":
        raise HTTPException(403, "Super-admin access required to change user status")
        
    target = await db.users.find_one({"id": uid})
    if not target:
        raise HTTPException(404, "User not found")
        
    if target["id"] == user["id"]:
        raise HTTPException(400, "You cannot suspend your own account.")
        
    if target.get("role") == "admin":
        raise HTTPException(400, "Cannot suspend an administrator account. Demote first.")
        
    updates = {
        "banned": data.banned,
        "ban_reason": data.reason or ("Suspended by administrator" if data.banned else None),
        "status_updated_at": datetime.now(timezone.utc).isoformat()
    }
    
    await db.users.update_one({"id": uid}, {"$set": updates})
    if data.banned:
        # Invalidate active sessions
        await db.user_sessions.delete_many({"user_id": uid})
        
    target.update(updates)
    return {"ok": True, "banned": data.banned, "user": public_user(target)}


@api.get("/admin/reviews/pending")
async def admin_pending_reviews(user=Depends(current_user)):
    """Unified queue of both digital products and GPU rentals awaiting approval."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
        
    pending_prods = await db.products.find({"approved": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    for p in pending_prods:
        p["kind"] = "product"
        
    pending_rents = await db.rentals.find({"status": "pending"}, {"_id": 0, "pairing_token": 0}).sort("created_at", -1).to_list(100)
    for r in pending_rents:
        r["kind"] = "rental"
        r["table_price"] = await table_price(r.get("gpu") or "")
        r["gpu_short"] = machine_rules.short_gpu(r.get("gpu") or "")
        r["requirements_check"] = machine_rules.check(r)
        
    all_reviews = pending_prods + pending_rents
    all_reviews.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    return all_reviews


@api.post("/admin/products/{pid}/{decision}")
async def admin_decide_product(
    pid: str,
    decision: str,
    user=Depends(current_user)
):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    if decision not in ["approved", "rejected"]:
        raise HTTPException(400, "Decision must be 'approved' or 'rejected'")
        
    target = await db.products.find_one({"id": pid})
    if not target:
        raise HTTPException(404, "Product not found")
        
    updates = {
        "approved": decision == "approved",
        "status": decision,
        "reviewed_at": datetime.now(timezone.utc).isoformat(),
        "reviewed_by": user["name"]
    }
    await db.products.update_one({"id": pid}, {"$set": updates})
    return {"ok": True, "decision": decision}


@api.get("/admin/payouts")
async def admin_list_payouts(status: str = "all", user=Depends(current_user)):
    """Fetches all seller balance withdrawal requests."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
        
    query = {}
    if status != "all":
        query["status"] = status
        
    payouts = await db.payout_requests.find(query, {"_id": 0}).sort("created_at", -1).to_list(200)
    
    # Enrich with user contact details
    user_ids = list({p["user_id"] for p in payouts if "user_id" in p})
    users_cursor = await db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "email": 1, "name": 1, "username": 1}).to_list(len(user_ids) or 1)
    user_map = {u["id"]: u for u in users_cursor}
    
    enriched = []
    for p in payouts:
        u_info = user_map.get(p.get("user_id"), {})
        enriched.append({
            **p,
            "seller_email": u_info.get("email", "Unknown"),
            "seller_name": u_info.get("name", "Unknown"),
            "seller_username": u_info.get("username", "")
        })
        
    return enriched


@api.post("/admin/payouts/{wid}/decision")
async def admin_decide_payout(
    wid: str,
    data: AdminPayoutDecisionInput,
    user=Depends(current_user)
):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    if data.decision not in ["completed", "rejected"]:
        raise HTTPException(400, "Decision must be 'completed' or 'rejected'")
        
    target = await db.payout_requests.find_one({"id": wid})
    if not target:
        raise HTTPException(404, "Payout request not found")
        
    updates = {
        "status": data.decision,
        "processed_at": datetime.now(timezone.utc).isoformat(),
        "processed_by": user["name"],
        "notes": data.notes or ""
    }
    await db.payout_requests.update_one({"id": wid}, {"$set": updates})
    return {"ok": True, "decision": data.decision}


@api.get("/admin/listings/all")
async def admin_all_listings(
    q: str = "",
    kind: str = "all",
    user=Depends(current_user)
):
    """Catalog manager allowing admins to search and inspect all items."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
        
    prods = []
    rents = []
    
    if kind in ["all", "product"]:
        prods = await db.products.find({}, {"_id": 0}).sort("created_at", -1).to_list(300)
        for p in prods:
            p["kind"] = "product"
            
    if kind in ["all", "rental"]:
        rents = await db.rentals.find({}, {"_id": 0}).sort("created_at", -1).to_list(300)
        for r in rents:
            r["kind"] = "rental"
            
    items = prods + rents
    if q.strip():
        ql = q.strip().lower()
        items = [i for i in items if ql in (i.get("title", "") + " " + i.get("description", "") + " " + i.get("seller", "") + " " + i.get("owner", "")).lower()]
        
    items.sort(key=lambda x: x.get("created_at", ""), reverse=True)
    return items


def require_staff(user: dict):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")


async def user_lookup(ids) -> dict:
    ids = [i for i in set(ids) if i]
    if not ids:
        return {}
    docs = await db.users.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "name": 1, "email": 1, "role": 1}).to_list(len(ids))
    return {u["id"]: u for u in docs}


# ---------- Leads: renter waitlist + provider applications (ROADMAP Task 4) ----------
# Public, no login. Stored in db.leads with kind "waitlist" or "provider".
# No ID documents, bank details or other sensitive data are collected (CLAUDE.md §4).

LEAD_EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
LEAD_ROLES = {"independent_dev", "startup", "research", "3d_artist", "other"}
LEAD_RATE: dict = {}  # ip -> [timestamps]; per-process, good enough for a small form


class WaitlistInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(max_length=254)
    role: str
    workload: str = Field(min_length=1, max_length=500)
    gpu_needed: str = Field(default="", max_length=200)
    frequency: str = Field(default="", max_length=100)
    region: str = Field(default="", max_length=120)
    current_provider: str = Field(default="", max_length=200)
    monthly_spend: str = Field(default="", max_length=100)
    consent: bool
    website: str = Field(default="", max_length=200)  # honeypot: humans leave it empty
    source: str = Field(default="", max_length=200)  # channel: utm_source or referrer host or "direct"
    campaign: str = Field(default="", max_length=200)


class ProviderApplicationInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    contact: str = Field(min_length=3, max_length=254)  # email or phone, as the provider prefers
    region: str = Field(min_length=1, max_length=120)
    gpu_model: str = Field(min_length=1, max_length=120)
    vram: str = Field(default="", max_length=50)
    cpu: str = Field(default="", max_length=120)
    ram: str = Field(default="", max_length=50)
    storage: str = Field(default="", max_length=100)
    os: str = Field(default="", max_length=100)
    available_hours: str = Field(default="", max_length=200)
    power_notes: str = Field(default="", max_length=1000)
    entity: str = Field(default="individual", max_length=20)
    security_concerns: str = Field(default="", max_length=1000)
    expected_compensation: str = Field(default="", max_length=200)
    setup_method: str = Field(default="", max_length=40)  # windows_app | boot_key | external_ssd | dual_boot | not_sure
    consent: bool
    website: str = Field(default="", max_length=200)
    source: str = Field(default="", max_length=200)
    campaign: str = Field(default="", max_length=200)


# Pipeline fields an admin edits (ROADMAP Task 9). Leads start as stage "new", qualification "unreviewed".
LEAD_STAGES = ["new", "contacted", "qualified", "onboarding", "active", "closed"]
LEAD_QUALIFICATION = ["unreviewed", "qualified", "not_a_fit"]
LEAD_OUTCOMES = ["", "converted", "not_interested", "no_response", "not_a_fit"]


class LeadUpdateInput(BaseModel):
    stage: Optional[str] = None
    qualification: Optional[str] = None
    owner: Optional[str] = Field(default=None, max_length=120)
    last_contact: Optional[str] = Field(default=None, max_length=40)  # ISO date
    next_action: Optional[str] = Field(default=None, max_length=500)
    outcome: Optional[str] = None
    notes: Optional[str] = Field(default=None, max_length=2000)


def lead_rate_check(request: Request):
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
    now = time.time()
    hits = [t for t in LEAD_RATE.get(ip, []) if now - t < 3600]
    if len(hits) >= 5:
        raise HTTPException(status_code=429, detail="Too many submissions. Please try again later.")
    hits.append(now)
    LEAD_RATE[ip] = hits


async def save_lead(kind: str, data: dict, request: Request):
    if data.pop("website", ""):
        return {"ok": True}  # bot filled the honeypot: pretend success, store nothing
    if not data.get("consent"):
        raise HTTPException(status_code=422, detail="Please tick the consent box.")
    lead_rate_check(request)
    doc = {
        "id": str(uuid.uuid4()),
        "kind": kind,
        **{k: v.strip() if isinstance(v, str) else v for k, v in data.items()},
        "source": (data.get("source") or "direct").strip().lower()[:200],
        "stage": "new", "qualification": "unreviewed", "owner": "", "last_contact": None,
        "next_action": "", "outcome": "", "notes": "",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.leads.insert_one(doc)
    return {"ok": True, "id": doc["id"]}


@api.post("/leads/waitlist")
async def leads_waitlist(body: WaitlistInput, request: Request):
    if not LEAD_EMAIL_RE.match(body.email.strip()):
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")
    if body.role not in LEAD_ROLES:
        raise HTTPException(status_code=422, detail="Please choose your role.")
    data = body.model_dump() if hasattr(body, "model_dump") else body.dict()
    data["email"] = data["email"].strip().lower()
    return await save_lead("waitlist", data, request)


class AvailabilityAlertInput(BaseModel):
    """Short "tell me when GPUs are available" form under the Rent compute cost calculator."""
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(default="", max_length=254)
    whatsapp: str = Field(default="", max_length=40)
    workload: str = Field(default="", max_length=500)
    gpu_needed: str = Field(default="", max_length=200)
    monthly_spend: str = Field(default="", max_length=100)  # the calculator's estimate, e.g. "$27.04 per month"
    role: str = Field(default="", max_length=40)
    frequency: str = Field(default="", max_length=100)
    region: str = Field(default="", max_length=120)
    current_provider: str = Field(default="", max_length=200)
    consent: bool
    website: str = Field(default="", max_length=200)
    source: str = Field(default="", max_length=200)
    campaign: str = Field(default="", max_length=200)


LEAD_PHONE_RE = re.compile(r"^\+?[0-9][0-9 ()-]{6,24}$")


@api.post("/leads/availability")
async def leads_availability(body: AvailabilityAlertInput, request: Request):
    """Stored as a renter waitlist lead (kind "waitlist", role "other"); WhatsApp goes in "contact"."""
    email, phone = body.email.strip().lower(), body.whatsapp.strip()
    if not email and not phone:
        raise HTTPException(status_code=422, detail="Please give an email address or a WhatsApp number.")
    if email and not LEAD_EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")
    if phone and not LEAD_PHONE_RE.match(phone):
        raise HTTPException(status_code=422, detail="Please enter a WhatsApp number with country code, e.g. +1 555 123 4567.")
    data = body.model_dump() if hasattr(body, "model_dump") else body.dict()
    data.pop("whatsapp", None)
    data.update(email=email, contact=f"WhatsApp {phone}" if phone else "", role=body.role if body.role in LEAD_ROLES else "other",
                campaign=data.get("campaign") or "rent_calculator", wants="availability_alert")
    return await save_lead("waitlist", data, request)


@api.post("/leads/provider")
async def leads_provider(body: ProviderApplicationInput, request: Request):
    if body.entity not in {"individual", "business"}:
        raise HTTPException(status_code=422, detail="Please choose individual or business.")
    data = body.model_dump() if hasattr(body, "model_dump") else body.dict()
    return await save_lead("provider", data, request)


LEAD_CSV_COLUMNS = [
    "created_at", "kind", "source", "campaign", "name", "email", "contact", "region", "role", "workload",
    "gpu_needed", "frequency", "current_provider", "monthly_spend", "gpu_model", "vram", "cpu", "ram",
    "storage", "os", "setup_method", "available_hours", "entity", "power_notes", "security_concerns", "expected_compensation",
    "qualification", "stage", "owner", "last_contact", "next_action", "outcome", "notes", "id",
]


def lead_row(d: dict) -> dict:
    # Older leads (before Task 9) used "status"; normalise so every row has the pipeline fields.
    return {**{c: "" for c in LEAD_CSV_COLUMNS}, "stage": d.get("status") or "new", "qualification": "unreviewed",
            "source": "direct", **{k: v for k, v in d.items() if k != "status"}}


async def find_leads(kind: str, stage: str, q: str):
    query = {}
    if kind in ("waitlist", "provider"):
        query["kind"] = kind
    rows = [lead_row(d) for d in await db.leads.find(query, {"_id": 0}).sort("created_at", -1).to_list(5000)]
    if stage in LEAD_STAGES:
        rows = [r for r in rows if r["stage"] == stage]
    if q.strip():
        needle = q.strip().lower()
        rows = [r for r in rows if needle in " ".join(str(r.get(c) or "") for c in LEAD_CSV_COLUMNS).lower()]
    return rows


@api.get("/admin/leads")
async def admin_leads(kind: str = "all", stage: str = "all", q: str = "", user=Depends(current_user)):
    """Renter waitlist entries and provider applications, newest first."""
    require_staff(user)
    return await find_leads(kind, stage, q)


@api.patch("/admin/leads/{lead_id}")
async def admin_update_lead(lead_id: str, body: LeadUpdateInput, user=Depends(current_user)):
    require_staff(user)
    data = body.model_dump(exclude_none=True) if hasattr(body, "model_dump") else body.dict(exclude_none=True)
    if "stage" in data and data["stage"] not in LEAD_STAGES:
        raise HTTPException(422, "Unknown stage")
    if "qualification" in data and data["qualification"] not in LEAD_QUALIFICATION:
        raise HTTPException(422, "Unknown qualification")
    if "outcome" in data and data["outcome"] not in LEAD_OUTCOMES:
        raise HTTPException(422, "Unknown outcome")
    data["updated_at"] = datetime.now(timezone.utc).isoformat()
    data["updated_by"] = user.get("email", "")
    res = await db.leads.update_one({"id": lead_id}, {"$set": data, "$unset": {"status": ""}})
    if not res.matched_count:
        raise HTTPException(404, "Lead not found")
    return lead_row(await db.leads.find_one({"id": lead_id}, {"_id": 0}))


@api.get("/admin/leads/export.csv")
async def admin_leads_csv(kind: str = "all", stage: str = "all", q: str = "", user=Depends(current_user)):
    require_staff(user)
    import csv, io
    rows = await find_leads(kind, stage, q)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(LEAD_CSV_COLUMNS)
    for r in rows:
        cells = []
        for c in LEAD_CSV_COLUMNS:
            v = "" if r.get(c) is None else str(r.get(c))
            if v[:1] in ("=", "+", "-", "@"):  # stop spreadsheet formula injection
                v = "'" + v
            cells.append(v)
        w.writerow(cells)
    name = f"productify-leads-{datetime.now(timezone.utc):%Y-%m-%d}.csv"
    return Response(content="﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})


@api.get("/admin/orders")
async def admin_orders(status: str = "all", q: str = "", limit: int = 200, user=Depends(current_user)):
    """Every order on the site, newest first, with the buyer's name and email."""
    require_staff(user)
    query = {} if status == "all" else {"status": status}
    orders = await db.orders.find(query, {"_id": 0}).sort("created_at", -1).to_list(max(1, min(1000, limit)))
    buyers = await user_lookup(o.get("user_id") for o in orders)
    out = []
    for o in orders:
        b = buyers.get(o.get("user_id"), {})
        row = {**o, "buyer_name": b.get("name", "Deleted user"), "buyer_email": b.get("email", "")}
        if q.strip():
            hay = " ".join([row["buyer_name"], row["buyer_email"], o.get("id", "")] + [it.get("title", "") for it in o.get("items", [])]).lower()
            if q.strip().lower() not in hay:
                continue
        out.append(row)
    return out


@api.get("/admin/machines")
async def admin_machines(user=Depends(current_user)):
    """Every GPU machine in any state, with owner, reported hardware and live connection status."""
    require_staff(user)
    rentals = await db.rentals.find({}, {"_id": 0, "pairing_token": 0}).sort("created_at", -1).to_list(1000)
    owners = await user_lookup(r.get("owner_id") for r in rentals)
    out = []
    for r in rentals:
        meta = node_hub.meta.get(r["id"]) or host_tunnel_manager.node_meta.get(r["id"]) or {}
        o = owners.get(r.get("owner_id"), {})
        out.append({
            **r,
            "owner_email": o.get("email", ""),
            "is_online": host_tunnel_manager.is_connected(r["id"]),
            "live": meta.get("live"),
            "jobs": meta.get("jobs"),
            "gpu_temp_c": meta.get("gpu_temp_c"),
            "last_seen": meta.get("last_seen"),
            "transport": meta.get("transport"),
        })
    return out


@api.get("/admin/instances")
async def admin_instances(status: str = "all", user=Depends(current_user)):
    """Every GPU instance renters have launched, with renter and machine owner."""
    require_staff(user)
    query = {} if status == "all" else {"status": status}
    rows = await db.instances.find(query, {"_id": 0}).sort("created_at", -1).to_list(500)
    now = datetime.now(timezone.utc)
    for inst in rows:
        total = float(inst.get("total_runtime_seconds", 0) or 0)
        if inst.get("status") == "running" and inst.get("started_at"):
            try:
                started = datetime.fromisoformat(inst["started_at"])
                if started.tzinfo is None:
                    started = started.replace(tzinfo=timezone.utc)
                total += max(0, (now - started).total_seconds())
            except Exception:
                pass
        inst["live_runtime_seconds"] = int(total)
        inst["live_cost"] = round(total / 3600.0 * float(inst.get("hourly_price", 0) or 0), 4)
    return rows


@api.get("/admin/activity")
async def admin_activity(user=Depends(current_user)):
    """Latest sign-ups, orders and listings for the admin overview."""
    require_staff(user)
    users = await db.users.find({}, {"_id": 0, "id": 1, "name": 1, "email": 1, "role": 1, "created_at": 1}).sort("created_at", -1).to_list(8)
    orders = await db.orders.find({}, {"_id": 0, "id": 1, "user_id": 1, "total": 1, "currency": 1, "status": 1, "created_at": 1, "items": 1}).sort("created_at", -1).to_list(8)
    buyers = await user_lookup(o.get("user_id") for o in orders)
    for o in orders:
        o["buyer_name"] = buyers.get(o.get("user_id"), {}).get("name", "Deleted user")
        o["titles"] = ", ".join(it.get("title", "") for it in o.pop("items", []) if it.get("title"))
    prods = await db.products.find({}, {"_id": 0, "id": 1, "title": 1, "seller": 1, "approved": 1, "created_at": 1}).sort("created_at", -1).to_list(8)
    rents = await db.rentals.find({}, {"_id": 0, "id": 1, "title": 1, "owner": 1, "status": 1, "gpu": 1, "created_at": 1}).sort("created_at", -1).to_list(8)
    listings = [{**p, "kind": "product", "who": p.get("seller"), "state": "live" if p.get("approved") else "in review"} for p in prods] + \
               [{**r, "kind": "gpu", "who": r.get("owner"), "state": r.get("status"), "title": r.get("title") or r.get("gpu") or "New machine"} for r in rents]
    listings.sort(key=lambda x: x.get("created_at", ""), reverse=True)

    week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    month_ago = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    recent_orders = await db.orders.find({"status": "completed", "created_at": {"$gte": month_ago}}, {"_id": 0, "total": 1}).to_list(5000)
    rentals_all = await db.rentals.find({}, {"_id": 0, "id": 1}).to_list(2000)
    return {
        "users": users,
        "orders": orders,
        "listings": listings[:10],
        "new_users_7d": await db.users.count_documents({"created_at": {"$gte": week_ago}}),
        "orders_30d": len(recent_orders),
        "revenue_30d": round(sum(float(o.get("total", 0) or 0) for o in recent_orders), 2),
        "machines_online": sum(1 for r in rentals_all if host_tunnel_manager.is_connected(r["id"])),
        "machines_total": len(rentals_all),
        "instances_running": await db.instances.count_documents({"status": "running"}),
    }


@api.delete("/admin/listings/{kind}/{id}")
async def admin_delete_listing(
    kind: str,
    id: str,
    user=Depends(current_user)
):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
        
    if kind == "product":
        res = await db.products.delete_one({"id": id})
    elif kind == "rental":
        res = await db.rentals.delete_one({"id": id})
    else:
        raise HTTPException(400, "Invalid kind. Must be 'product' or 'rental'")
        
    if res.deleted_count == 0:
        raise HTTPException(404, "Listing not found")
        
    return {"ok": True, "deleted_id": id, "kind": kind}


TEST_TITLE_RE = re.compile(r"\b(test|testing|demo|sample|dummy|asdf)\b", re.I)


async def demo_cleanup_candidates() -> dict:
    """Listings that look like demo or test data, each with the reason it was picked."""
    staff = await db.users.find({"role": {"$in": ["admin", "sub-admin"]}}, {"_id": 0, "id": 1}).to_list(100)
    staff_ids = {u["id"] for u in staff}

    def reason(owner_id: str, title: str) -> Optional[str]:
        if str(owner_id or "").startswith("seed-"):
            return "Built-in demo item"
        if owner_id in staff_ids:
            return "Created from an admin/staff account"
        if TEST_TITLE_RE.search(title or ""):
            return "Title looks like a test"
        return None

    out = {"products": [], "rentals": []}
    for p in await db.products.find({}, {"_id": 0}).to_list(2000):
        why = reason(p.get("seller_id"), p.get("title"))
        if why:
            out["products"].append({"id": p["id"], "title": p.get("title"), "seller": p.get("seller"), "price": p.get("price"), "reason": why})
    for r in await db.rentals.find({}, {"_id": 0}).to_list(2000):
        why = reason(r.get("owner_id"), r.get("title"))
        if why:
            out["rentals"].append({"id": r["id"], "title": r.get("title") or "(unnamed machine)", "seller": r.get("owner"), "gpu": r.get("gpu"), "status": r.get("status"), "reason": why})
    return out


@api.get("/admin/cleanup/demo")
async def admin_cleanup_preview(user=Depends(current_user)):
    """Preview: what the demo/test cleanup would delete. Deletes nothing."""
    if user.get("role") != "admin":
        raise HTTPException(403, "Only the main admin can clean up listings")
    return await demo_cleanup_candidates()


class CleanupInput(BaseModel):
    product_ids: List[str] = []
    rental_ids: List[str] = []


@api.post("/admin/cleanup/demo")
async def admin_cleanup_delete(data: CleanupInput, user=Depends(current_user)):
    """Delete the chosen listings. Only ids that the preview would list are accepted."""
    if user.get("role") != "admin":
        raise HTTPException(403, "Only the main admin can clean up listings")
    cand = await demo_cleanup_candidates()
    ok_products = {p["id"] for p in cand["products"]}
    ok_rentals = {r["id"] for r in cand["rentals"]}
    bad = [i for i in data.product_ids if i not in ok_products] + [i for i in data.rental_ids if i not in ok_rentals]
    if bad:
        raise HTTPException(400, f"These aren't demo/test listings, so they weren't deleted: {', '.join(bad[:10])}")
    p_res = await db.products.delete_many({"id": {"$in": data.product_ids}}) if data.product_ids else None
    r_res = await db.rentals.delete_many({"id": {"$in": data.rental_ids}}) if data.rental_ids else None
    if data.rental_ids:
        await db.nodes.delete_many({"rental_id": {"$in": data.rental_ids}})
        for rid in data.rental_ids:
            node_hub.meta.pop(rid, None)
    deleted = {"products": p_res.deleted_count if p_res else 0, "rentals": r_res.deleted_count if r_res else 0}
    logger.warning(f"Admin {user.get('email')} removed demo/test listings: {deleted}")
    return {"ok": True, "deleted": deleted}


# ============== UPLOADS ==============
ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp", "image/gif"}
MAX_UPLOAD = 10 * 1024 * 1024  # 10 MB


@api.post("/uploads")
async def upload(file: UploadFile = File(...), user=Depends(current_user)):
    ct = file.content_type or "application/octet-stream"
    if ct not in ALLOWED_MIME:
        raise HTTPException(400, "Only JPG, PNG, WEBP, GIF images are supported")
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File exceeds 10 MB limit")
    ext = (file.filename or "img").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "bin"
    path = f"{APP_NAME}/uploads/{user['id']}/{uuid.uuid4().hex}.{ext}"
    result = put_object(path, data, ct)
    doc = {
        "id": str(uuid.uuid4()),
        "storage_path": result["path"],
        "original_filename": file.filename,
        "content_type": ct,
        "size": result.get("size", len(data)),
        "user_id": user["id"],
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.files.insert_one(doc)
    frontend = os.environ.get("FRONTEND_URL", "").rstrip("/")
    cdn_url = result.get("public_url")
    return {
        "path": result["path"],
        "url": f"/api/files/{result['path']}",
        "cdn_url": cdn_url or f"/api/files/{result['path']}",
        "id": doc["id"],
    }


@api.get("/files/{path:path}")
async def download_file(path: str, auth: Optional[str] = Query(None)):
    # Public read for listing/avatar display; DB is source of truth
    record = await db.files.find_one({"storage_path": path, "is_deleted": False}, {"_id": 0})
    if not record:
        raise HTTPException(404, "File not found")
    data, ct = get_object(path)
    return FastAPIResponse(content=data, media_type=record.get("content_type", ct))


# ============== ORDERS & PAYMENTS ==============
@api.post("/payments/checkout")
async def create_checkout(data: CheckoutInput, user=Depends(current_user)):
    # Server-computed totals
    subtotal = 0.0
    resolved_items = []
    for it in data.items:
        if it.kind == "product" and not MARKETPLACE_ENABLED:
            raise HTTPException(403, MARKETPLACE_PAUSED_MSG)
        if it.kind == "product":
            src = await db.products.find_one({"id": it.id, "approved": True}, {"_id": 0})
        else:
            src = await db.rentals.find_one({"id": it.id, "status": "approved"}, {"_id": 0})
        if not src:
            raise HTTPException(400, f"Item not available: {it.id}")
        qty = max(1, min(50, int(it.quantity or 1)))
        line_total = float(src["price"]) * qty
        subtotal += line_total
        resolved_items.append({
            "id": src["id"], "kind": it.kind, "title": src["title"],
            "price": src["price"], "quantity": qty, "image": src.get("image"),
        })
    if subtotal <= 0:
        raise HTTPException(400, "Cart is empty")
    tax = round(subtotal * 0.05, 2)
    total = round(subtotal + tax, 2)

    provider = data.provider if data.provider in ["stripe", "razorpay", "paypal"] else "stripe"
    session_id = f"px_{uuid.uuid4().hex}"
    tx = {
        "session_id": session_id,
        "user_id": user["id"],
        "items": resolved_items,
        "subtotal": subtotal,
        "tax": tax,
        "amount": total,
        "currency": "USD" if provider != "razorpay" else "INR",
        "provider": provider,
        "region": data.region,
        "status": "initiated",
        "payment_status": "pending",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "mocked": True,
    }
    await db.payment_transactions.insert_one(tx)
    # Mocked provider — return an internal URL to our own success handler
    checkout_url = f"{data.origin_url}/payment/processing?session_id={session_id}&provider={provider}"
    return {"checkout_url": checkout_url, "session_id": session_id, "provider": provider, "amount": total, "currency": tx["currency"], "mocked": True}


@api.post("/payments/confirm/{session_id}")
async def confirm_payment(session_id: str, user=Depends(current_user)):
    """Mock confirmation — flips a pending tx to paid and creates an order."""
    tx = await db.payment_transactions.find_one({"session_id": session_id, "user_id": user["id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Transaction not found")
    if tx.get("payment_status") != "paid":
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": {"$ne": "paid"}},
            {"$set": {"status": "completed", "payment_status": "paid", "updated_at": datetime.now(timezone.utc).isoformat()}},
        )
        order = {
            "id": "PX-" + uuid.uuid4().hex[:8].upper(),
            "user_id": user["id"],
            "items": tx["items"],
            "total": tx["amount"],
            "currency": tx["currency"],
            "provider": tx["provider"],
            "session_id": session_id,
            "status": "completed",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        await db.orders.insert_one(order)
    return {"ok": True}


@api.get("/payments/status/{session_id}")
async def payment_status(session_id: str):
    tx = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if not tx:
        raise HTTPException(404, "Transaction not found")
    return {"session_id": session_id, "status": tx.get("status"), "payment_status": tx.get("payment_status"), "amount": tx.get("amount"), "currency": tx.get("currency"), "provider": tx.get("provider")}


@api.get("/orders")
async def orders(user=Depends(current_user)):
    if not MARKETPLACE_ENABLED:
        return []
    return await db.orders.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)


@api.get("/orders/{oid}")
async def order_detail(oid: str, user=Depends(current_user)):
    if not MARKETPLACE_ENABLED:
        raise HTTPException(404, "Order not found")
    o = await db.orders.find_one({"id": oid, "user_id": user["id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Order not found")
    return o


# ============== CONSENT LOGGING ==============
ALLOWED_CONSENT_TYPES = {"cookies", "terms", "privacy", "refunds", "acceptable_use", "marketing"}
ALLOWED_CONSENT_CHOICES = {"accepted", "rejected", "necessary_only", "dismissed", "withdrawn"}


async def _log_consent(*, user, data: "ConsentInput", request: Request):
    if data.consent_type not in ALLOWED_CONSENT_TYPES:
        raise HTTPException(400, "Unknown consent_type")
    if data.choice not in ALLOWED_CONSENT_CHOICES:
        raise HTTPException(400, "Unknown choice")
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"] if user else None,
        "email": user.get("email") if user else None,
        "anon_id": data.anon_id if not user else None,
        "consent_type": data.consent_type,
        "choice": data.choice,
        "version": data.version,
        "ip": ip,
        "user_agent": request.headers.get("user-agent"),
        "metadata": data.metadata or {},
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.consents.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


@api.post("/consents")
async def log_consent(data: ConsentInput, request: Request):
    """Public endpoint — logs consent for signed-in users OR anonymous visitors (via anon_id)."""
    user = None
    try:
        user = await current_user(request)
    except HTTPException:
        pass
    if not user and not data.anon_id:
        raise HTTPException(400, "anon_id required when not signed in")
    return await _log_consent(user=user, data=data, request=request)


@api.get("/consents/me")
async def my_consents(user=Depends(current_user)):
    return await db.consents.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)


@api.get("/admin/consents")
async def admin_consents(user=Depends(current_user), q: str = "", limit: int = 200):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    query = {}
    if q:
        query = {"$or": [{"email": {"$regex": q, "$options": "i"}}, {"user_id": q}, {"anon_id": q}]}
    return await db.consents.find(query, {"_id": 0}).sort("created_at", -1).to_list(max(1, min(1000, limit)))


# ============== POLICY VERSIONS & BUMP PROMPT ==============
POLICY_TYPES = ("terms", "privacy", "refunds", "acceptable_use", "cookies")


async def get_current_versions():
    doc = await db.policy_versions.find_one({"id": "current"}, {"_id": 0})
    return (doc or {}).get("versions", {})


@api.get("/policies/versions")
async def policies_versions():
    return await get_current_versions()


@api.post("/admin/policies/versions")
async def admin_set_versions(data: PolicyVersionsInput, user=Depends(current_user)):
    if user.get("role") != "admin":
        raise HTTPException(403, "Admin access required")
    versions = {k: str(v) for k, v in data.versions.items() if k in POLICY_TYPES}
    if not versions:
        raise HTTPException(400, "No valid policy versions provided")
    current = await get_current_versions()
    current.update(versions)
    await db.policy_versions.update_one(
        {"id": "current"},
        {"$set": {"id": "current", "versions": current, "updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return {"versions": current}


@api.get("/consents/status")
async def consent_status(user=Depends(current_user)):
    """Returns list of policies the user must re-accept based on the latest published versions."""
    current = await get_current_versions()
    pending = []
    for ct, ver in current.items():
        latest = await db.consents.find_one(
            {"user_id": user["id"], "consent_type": ct, "choice": "accepted"},
            {"_id": 0}, sort=[("created_at", -1)],
        )
        accepted_version = latest.get("version") if latest else None
        if accepted_version != ver:
            pending.append({"consent_type": ct, "current_version": ver, "accepted_version": accepted_version})
    return {"pending": pending, "current_versions": current}


# ============== ABUSE REPORTS ==============
ALLOWED_REPORT_REASONS = {"illegal", "infringing", "malware", "scam", "csam", "other"}
ALLOWED_REPORT_STATUS = {"open", "dismissed", "removed"}


@api.post("/reports")
async def file_report(data: ReportInput, request: Request):
    if data.listing_kind not in ("product", "rental"):
        raise HTTPException(400, "Invalid listing_kind")
    if data.reason not in ALLOWED_REPORT_REASONS:
        raise HTTPException(400, "Invalid reason")
    coll = db.products if data.listing_kind == "product" else db.rentals
    listing = await coll.find_one({"id": data.listing_id}, {"_id": 0})
    if not listing:
        raise HTTPException(404, "Listing not found")
    # Try to attribute to signed-in user (optional)
    reporter = None
    try:
        reporter = await current_user(request)
    except HTTPException:
        pass
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)
    doc = {
        "id": str(uuid.uuid4()),
        "listing_id": data.listing_id,
        "listing_kind": data.listing_kind,
        "listing_title": listing.get("title"),
        "reason": data.reason,
        "details": (data.details or "")[:2000],
        "reporter_id": reporter["id"] if reporter else None,
        "reporter_email": reporter.get("email") if reporter else (data.reporter_email or None),
        "ip": ip,
        "user_agent": request.headers.get("user-agent"),
        "status": "open",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.abuse_reports.insert_one(doc)
    # Do NOT auto-hide the listing — only mark it as under review, increment counter, and let admin decide.
    await coll.update_one(
        {"id": data.listing_id},
        {"$set": {"under_review": True, "last_reported_at": doc["created_at"]},
         "$inc": {"reports_count": 1}},
    )
    return {"id": doc["id"], "status": doc["status"]}


@api.get("/admin/reports")
async def admin_reports(user=Depends(current_user), status: str = "open", limit: int = 200):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    if status not in ALLOWED_REPORT_STATUS and status != "all":
        raise HTTPException(400, "Invalid status")
    query = {} if status == "all" else {"status": status}
    return await db.abuse_reports.find(query, {"_id": 0}).sort("created_at", -1).to_list(max(1, min(1000, limit)))


@api.post("/admin/reports/{report_id}/resolve")
async def resolve_report(report_id: str, data: ReportResolveInput, user=Depends(current_user)):
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    if data.decision not in ("dismiss", "remove_listing"):
        raise HTTPException(400, "Invalid decision")
    report = await db.abuse_reports.find_one({"id": report_id}, {"_id": 0})
    if not report:
        raise HTTPException(404, "Report not found")
    new_status = "dismissed" if data.decision == "dismiss" else "removed"
    await db.abuse_reports.update_one(
        {"id": report_id},
        {"$set": {"status": new_status, "review_notes": data.notes, "admin_id": user["id"], "resolved_at": datetime.now(timezone.utc).isoformat()}},
    )
    coll = db.products if report["listing_kind"] == "product" else db.rentals
    if data.decision == "remove_listing":
        # Take down the listing (products.approved -> False, rentals.status -> rejected)
        update = {"under_review": False, "removed_by_admin": True, "removed_reason": report["reason"]}
        if report["listing_kind"] == "product":
            update["approved"] = False
        else:
            update["status"] = "rejected"
        await coll.update_one({"id": report["listing_id"]}, {"$set": update})
    else:
        # Dismiss — clear under_review only if no other open reports remain
        remaining = await db.abuse_reports.count_documents({"listing_id": report["listing_id"], "status": "open"})
        if remaining == 0:
            await coll.update_one({"id": report["listing_id"]}, {"$set": {"under_review": False}})
    return {"status": new_status, "decision": data.decision}


@api.get("/seller/reports")
async def seller_report_history(user=Depends(current_user)):
    """Report history + counts on the current seller's listings, so they can self-correct."""
    if user.get("role") not in ("seller", "admin", "sub-admin"):
        raise HTTPException(403, "Seller access required")
    uid = user["id"]
    # Fetch this seller's listings (products via seller_id, rentals via owner_id)
    products = await db.products.find({"seller_id": uid}, {"_id": 0}).to_list(500)
    rentals = await db.rentals.find({"owner_id": uid}, {"_id": 0}).to_list(500)
    ids = [p["id"] for p in products] + [r["id"] for r in rentals]
    if not ids:
        return {"listings": [], "totals": {"open": 0, "dismissed": 0, "removed": 0, "total": 0}}
    reports = await db.abuse_reports.find({"listing_id": {"$in": ids}}, {"_id": 0, "ip": 0, "user_agent": 0, "reporter_id": 0, "reporter_email": 0}).sort("created_at", -1).to_list(2000)
    by_listing = {}
    totals = {"open": 0, "dismissed": 0, "removed": 0, "total": 0}
    for r in reports:
        totals["total"] += 1
        totals[r.get("status", "open")] = totals.get(r.get("status", "open"), 0) + 1
        entry = by_listing.setdefault(r["listing_id"], {"reasons": {}, "recent": [], "open": 0, "resolved": 0})
        entry["reasons"][r["reason"]] = entry["reasons"].get(r["reason"], 0) + 1
        if r.get("status") == "open":
            entry["open"] += 1
        else:
            entry["resolved"] += 1
        if len(entry["recent"]) < 5:
            entry["recent"].append({"reason": r["reason"], "status": r.get("status"), "details": r.get("details"), "created_at": r.get("created_at")})
    listings_out = []
    for src, kind in ((products, "product"), (rentals, "rental")):
        for l in src:
            agg = by_listing.get(l["id"])
            if not agg and (l.get("reports_count", 0) or 0) == 0:
                continue  # skip clean listings for a focused view
            listings_out.append({
                "listing_id": l["id"],
                "listing_kind": kind,
                "title": l.get("title"),
                "image": l.get("image"),
                "price": l.get("price"),
                "status": l.get("status") if kind == "rental" else ("approved" if l.get("approved") else "unapproved"),
                "under_review": bool(l.get("under_review")),
                "removed_by_admin": bool(l.get("removed_by_admin")),
                "reports_count": l.get("reports_count", 0),
                "reasons": agg["reasons"] if agg else {},
                "open": agg["open"] if agg else 0,
                "resolved": agg["resolved"] if agg else 0,
                "recent": agg["recent"] if agg else [],
            })
    # Order most-reported first
    listings_out.sort(key=lambda x: (-x["open"], -x["reports_count"]))
    return {"listings": listings_out, "totals": totals}


# ============== RENTAL WORKSPACE (file transfer for GPU service) ==============
class WorkspaceFileInput(BaseModel):
    rental_id: str
    file_id: str
    note: Optional[str] = ""


@api.post("/rentals/{rid}/workspace/files")
async def add_workspace_file(rid: str, data: WorkspaceFileInput, user=Depends(current_user)):
    rental = await db.rentals.find_one({"id": rid}, {"_id": 0})
    if not rental:
        raise HTTPException(404, "Rental not found")
    file_ref = await db.files.find_one({"id": data.file_id, "user_id": user["id"]}, {"_id": 0})
    if not file_ref:
        raise HTTPException(400, "File not found")
    entry = {
        "id": str(uuid.uuid4()),
        "rental_id": rid,
        "user_id": user["id"],
        "storage_path": file_ref["storage_path"],
        "url": f"/api/files/{file_ref['storage_path']}",
        "filename": file_ref.get("original_filename"),
        "size": file_ref.get("size"),
        "note": data.note,
        "direction": "upload",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.workspace_files.insert_one(entry)
    return {k: v for k, v in entry.items() if k != "_id"}


@api.get("/rentals/{rid}/workspace/files")
async def list_workspace_files(rid: str, user=Depends(current_user)):
    return await db.workspace_files.find({"rental_id": rid, "user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)


# ============== CLOUD GPU INSTANCES (ON-DEMAND RUNPOD/VAST.AI ENGINE) ==============

# Only what Productify Node v2 actually runs (see V2_TEMPLATES). Honesty rule 4: don't list
# workloads we can't run. JupyterLab, ComfyUI, Ollama and SSH access are not supported yet.
INSTANCE_TEMPLATES = [
    {
        "id": "jupyter-pytorch",
        "name": "PyTorch (CUDA)",
        "category": "AI development",
        "description": "Python with PyTorch and CUDA on the machine's NVIDIA GPU. Run commands from the browser terminal. JupyterLab is on the way.",
        "icon": "⚡",
        "port": None,
        "service_name": "Browser terminal",
        "docker_image": "pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime",
        "default_command": "",
    },
    {
        "id": "ubuntu-base",
        "name": "Python",
        "category": "General",
        "description": "A plain Python environment for scripts and tools. Run commands from the browser terminal.",
        "icon": "💻",
        "port": None,
        "service_name": "Browser terminal",
        "docker_image": "python",
        "default_command": "",
    },
]


# ============== REVERSE TUNNEL MANAGER ==============
class HostTunnelManager:
    """Manages persistent reverse tunnels established by host agents across NAT/firewalls."""
    def __init__(self):
        # rental_id -> active WebSocket
        self.active_tunnels: dict[str, WebSocket] = {}
        # msg_id -> asyncio.Future
        self.pending_rpcs: dict[str, asyncio.Future] = {}
        # rental_id -> metadata dict (hardware, docker status, last_seen)
        self.node_meta: dict[str, dict] = {}
        # rental_id -> list of queued RPC messages for long-polling agents
        self.poll_queues: dict[str, list] = {}

    def register_ws(self, rental_id: str, ws: WebSocket, meta: dict = None):
        self.active_tunnels[rental_id] = ws
        if meta:
            self.node_meta[rental_id] = {**meta, "last_seen": time.time(), "transport": "websocket"}
        logger.info(f"Host reverse tunnel connected for rental node {rental_id}")

    def unregister_ws(self, rental_id: str):
        self.active_tunnels.pop(rental_id, None)
        logger.info(f"Host reverse tunnel disconnected for rental node {rental_id}")

    def is_connected(self, rental_id: str) -> bool:
        if not rental_id:
            return False
        if node_hub.is_connected(rental_id) or rental_id in self.active_tunnels:
            return True
        meta = self.node_meta.get(rental_id)
        if meta and (time.time() - meta.get("last_seen", 0) < 35):
            return True
        return False

    async def send_rpc(self, rental_id: str, action: str, payload: dict, timeout: float = 25.0) -> dict:
        if node_hub.is_connected(rental_id):
            return await node_hub.legacy_rpc(rental_id, action, payload, timeout)
        msg_id = uuid.uuid4().hex
        rpc_msg = {
            "msg_id": msg_id,
            "id": msg_id,
            "action": action,
            "payload": payload,
            **payload
        }
        loop = asyncio.get_running_loop()
        fut = loop.create_future()
        fut.rental_id = rental_id
        self.pending_rpcs[msg_id] = fut

        ws = self.active_tunnels.get(rental_id)
        if ws:
            try:
                await ws.send_json(rpc_msg)
            except Exception as e:
                self.pending_rpcs.pop(msg_id, None)
                raise HTTPException(502, f"Failed to send task to host tunnel: {str(e)}")
        elif rental_id in self.poll_queues or (rental_id in self.node_meta and time.time() - self.node_meta[rental_id].get("last_seen", 0) < 35):
            if rental_id not in self.poll_queues:
                self.poll_queues[rental_id] = []
            self.poll_queues[rental_id].append(rpc_msg)
        else:
            self.pending_rpcs.pop(msg_id, None)
            raise HTTPException(503, "Host physical GPU node is currently offline (reverse tunnel not connected)")

        try:
            res = await asyncio.wait_for(fut, timeout=timeout)
            return res
        except asyncio.TimeoutError:
            self.pending_rpcs.pop(msg_id, None)
            raise HTTPException(504, f"Host node execution timed out ({timeout}s)")

    def resolve_rpc(self, msg_id: str, result: dict, rental_id: str):
        fut = self.pending_rpcs.get(msg_id)
        if not fut or getattr(fut, "rental_id", None) != rental_id:
            return  # reply for an RPC sent to a different node
        self.pending_rpcs.pop(msg_id, None)
        if not fut.done():
            fut.set_result(result)


host_tunnel_manager = HostTunnelManager()


async def is_valid_node_token(rental_id: str, token: Optional[str]) -> bool:
    """True if `token` matches the pairing token issued for this rental."""
    if not token:
        return False
    rental = await db.rentals.find_one({"id": rental_id}, {"_id": 0, "pairing_token": 1})
    expected = (rental or {}).get("pairing_token")
    return bool(expected) and secrets.compare_digest(token, expected)


async def require_node_token(rental_id: str, x_node_token: Optional[str] = Header(None)):
    """Dependency for host-agent tunnel endpoints: requires the rental's pairing token in X-Node-Token."""
    if not await is_valid_node_token(rental_id, x_node_token):
        raise HTTPException(401, "Invalid or missing node pairing token")


# ============== NODE v2 TUNNEL (/ws/node/v1, see Productify-Node v2/DESIGN.md) ==============
# Instance template -> agent template. Only these run on v2 machines; the agent
# keeps its own pinned-image allowlist and never accepts an image name.
V2_TEMPLATES = {"jupyter-pytorch": "pytorch", "ubuntu-base": "python"}
V2_EXEC_TIMEOUT_S = 60


MACHINE_ERRORS = [  # agent error text -> what a renter should read
    ("paused by its owner", "This machine is paused by its owner right now. Try another machine."),
    ("already in use", "This machine is in use by another renter. Try another machine, or try again later."),
    ("docker is not available", "This machine isn't ready to run jobs right now (Docker isn't running). Try another machine."),
    ("network isolation", "This machine can't start jobs safely right now. Try another machine."),
    ("is not running on this machine", "This instance has ended on the machine."),
]


def machine_error_is_state(err: str) -> bool:
    return any(k in (err or "") for k in ("paused by its owner", "already in use", "is not running on this machine"))


def friendly_machine_error(err: str) -> str:
    for needle, text in MACHINE_ERRORS:
        if needle in (err or ""):
            return text
    return "The machine couldn't do that right now. Please try again."


class NodeHub:
    """Connections from Productify Node v2 agents, one per rental."""

    def __init__(self):
        self.conns: dict[str, WebSocket] = {}
        self.meta: dict[str, dict] = {}
        self.pending: dict[str, asyncio.Future] = {}

    def is_connected(self, rental_id: Optional[str]) -> bool:
        return bool(rental_id) and rental_id in self.conns

    async def request(self, rental_id: str, frame: dict, timeout: float) -> dict:
        ws = self.conns.get(rental_id)
        if not ws:
            raise HTTPException(503, "The machine for this listing is offline.")
        req_id = uuid.uuid4().hex
        fut = asyncio.get_running_loop().create_future()
        fut.rental_id = rental_id
        self.pending[req_id] = fut
        try:
            await ws.send_json({**frame, "id": req_id})
            res = await asyncio.wait_for(fut, timeout=timeout)
        except asyncio.TimeoutError:
            raise HTTPException(504, "The machine didn't answer in time.")
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(502, "Lost the connection to the machine.")
        finally:
            self.pending.pop(req_id, None)
        if not res.get("ok"):
            err = res.get("error", "")
            raise HTTPException(409 if machine_error_is_state(err) else 502, friendly_machine_error(err))
        return res

    def resolve(self, rental_id: str, frame: dict):
        fut = self.pending.get(frame.get("re") or "")
        if fut and getattr(fut, "rental_id", None) == rental_id and not fut.done():
            fut.set_result(frame)

    async def legacy_rpc(self, rental_id: str, action: str, payload: dict, timeout: float) -> dict:
        """Serve the old send_rpc actions with the v2 protocol."""
        if action == "deploy_pod":
            template = V2_TEMPLATES.get(payload.get("template_id") or "")
            if not template:
                raise HTTPException(400, "This machine runs Productify Node v2, which supports the PyTorch and Ubuntu templates only.")
            res = await self.request(rental_id, {"type": "job.start", "job_id": payload["instance_id"], "template": template}, max(timeout, 300))
            return {"ok": True, "container_id": res.get("container")}
        if action == "exec":
            frame = {"type": "job.exec", "job_id": payload["instance_id"], "timeout_s": V2_EXEC_TIMEOUT_S}
            if payload.get("code"):
                frame["python"] = payload["code"]
            else:
                frame["argv"] = ["sh", "-c", payload.get("command") or ""]
            res = await self.request(rental_id, frame, V2_EXEC_TIMEOUT_S + 15)
            return {"stdout": res.get("stdout", ""), "stderr": res.get("stderr", ""), "exit_code": res.get("exit_code", 0)}
        if action == "destroy_pod":
            await self.request(rental_id, {"type": "job.stop", "job_id": payload["instance_id"]}, 90)
            return {"ok": True}
        raise HTTPException(400, f"'{action}' isn't supported on Productify Node v2 machines.")


node_hub = NodeHub()


@app.websocket("/ws/node/v1")
async def node_v1_websocket(websocket: WebSocket):
    auth = websocket.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    rental_id = websocket.headers.get("x-rental-id", "")
    if not re.fullmatch(r"r-[a-z0-9]{6,32}", rental_id or "") or not await is_valid_node_token(rental_id, token):
        await websocket.close(code=4401)  # before accept -> HTTP 403; the agent stops retrying
        return
    await websocket.accept()
    old = node_hub.conns.get(rental_id)
    node_hub.conns[rental_id] = websocket
    if old is not None:
        try:
            await old.close(code=4000)  # a newer connection for the same listing replaces it
        except Exception:
            pass
    try:
        while True:
            frame = await websocket.receive_json()
            kind = frame.get("type")
            if kind == "hello":
                allowed = ("agent_version", "node_id", "os", "gpu", "vram_mb", "cpu", "cpu_cores", "ram_mb", "docker", "gpu_in_docker", "live", "isolation", "gamezone")
                prev_seen = (node_hub.meta.get(rental_id) or {}).get("job_seen", {})  # keep across reconnects
                node_hub.meta[rental_id] = {**{k: frame.get(k) for k in allowed}, "last_seen": time.time(), "transport": "node-v1", "job_seen": prev_seen}
                await node_manager.record_heartbeat(rental_id, node_hub.meta[rental_id], transport="node-v1")
                await record_machine_hardware(rental_id, node_hub.meta[rental_id])
                spawn(reconcile_machine_jobs(rental_id, reported_job_ids(frame)))
            elif kind == "heartbeat":
                m = node_hub.meta.setdefault(rental_id, {"transport": "node-v1"})
                m.update({k: frame.get(k) for k in ("live", "jobs", "gpu_temp_c", "paused_reason")}, last_seen=time.time())
                # Productify Node newer than 2.1.0 also reports these on each heartbeat; older ones only in hello.
                m.update({k: frame[k] for k in ("docker", "gpu_in_docker") if k in frame})
                await node_manager.record_heartbeat(rental_id, m, transport="node-v1")
                spawn(reconcile_machine_jobs(rental_id, reported_job_ids(frame)))
            elif kind == "result":
                node_hub.resolve(rental_id, frame)
            elif kind == "event":
                logger.warning(f"Node {rental_id} event: {frame.get('kind')} job={frame.get('job_id')} reason={frame.get('reason')}")
                if frame.get("kind") == "job_ended" and isinstance(frame.get("job_id"), str):
                    spawn(end_instance_on_machine(rental_id, frame["job_id"], str(frame.get("reason") or "ended_on_machine")[:40]))
    except (WebSocketDisconnect, ValueError):
        pass
    except Exception as e:
        logger.warning(f"Node v1 tunnel error for {rental_id}: {e}")
    finally:
        if node_hub.conns.get(rental_id) is websocket:
            node_hub.conns.pop(rental_id, None)


_bg_tasks: set = set()


def spawn(coro):
    """Run billing work off the websocket loop, so the loop keeps reading the machine's replies."""
    t = asyncio.create_task(coro)
    _bg_tasks.add(t)
    t.add_done_callback(_bg_tasks.discard)
    return t


JOB_START_GRACE_S = 120  # a job may still be starting (image pull) and not yet listed by the agent


async def end_instance_on_machine(rental_id: str, inst_id: str, reason: str, ended_at: Optional[datetime] = None):
    """A job ended on the provider's machine (emergency stop, overheating, crash, restart):
    stop the instance and its billing at that moment."""
    inst = await db.instances.find_one({"id": inst_id, "rental_id": rental_id}, {"_id": 0})
    if not inst or inst.get("status") not in ("running", "paused"):
        return False
    end = ended_at or datetime.now(timezone.utc)
    total_sec = int(inst.get("total_runtime_seconds", 0))
    cost = float(inst.get("cost_accumulated", 0.0))
    if inst.get("status") == "running" and inst.get("started_at"):
        try:
            started = datetime.fromisoformat(inst["started_at"])
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            delta = max(0, int((end - started).total_seconds()))
            total_sec += delta
            cost += delta / 3600.0 * float(inst.get("hourly_price", 0.5) or 0)
        except Exception:
            pass
    # The container is already gone on the machine; don't ask it to destroy anything
    # (and never wait on the machine from inside its own websocket loop).
    await finish_instance(inst, total_sec, cost, end.isoformat(), reason=f"ended on machine: {reason}", destroy=False)
    logger.warning(f"Instance {inst_id} on {rental_id} ended on the machine ({reason}); billing stopped")
    return True


def reported_job_ids(frame: dict):
    """Container jobs plus the Gamezone session (Node 2.2+ reports it as game_id)."""
    ids = frame.get("job_ids")
    if not isinstance(ids, list):
        return None
    gid = frame.get("game_id")
    return ids + [gid] if isinstance(gid, str) and gid else ids


async def reconcile_machine_jobs(rental_id: str, job_ids):
    """The agent lists the jobs it runs in every hello/heartbeat. Anything we bill for that it
    no longer runs has ended: stop billing at the last time the agent listed it."""
    if not isinstance(job_ids, list):
        return  # older agent that doesn't report jobs
    now = datetime.now(timezone.utc)
    meta = node_hub.meta.setdefault(rental_id, {})
    seen = meta.setdefault("job_seen", {})
    for jid in job_ids:
        if isinstance(jid, str):
            seen[jid] = now
    active = await db.instances.find({"rental_id": rental_id, "status": {"$in": ["running", "paused"]}}, {"_id": 0}).to_list(50)
    for inst in active:
        if inst["id"] in job_ids:
            continue
        try:
            created = datetime.fromisoformat(inst.get("created_at"))
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
        except Exception:
            created = now
        if (now - created).total_seconds() < JOB_START_GRACE_S:
            continue
        await end_instance_on_machine(rental_id, inst["id"], "not_running", ended_at=seen.pop(inst["id"], None) or now)


@app.websocket("/ws/tunnel/host/{rental_id}")
async def host_tunnel_websocket(websocket: WebSocket, rental_id: str):
    """Persistent bidirectional WebSocket reverse tunnel connecting host physical GPU nodes."""
    token = websocket.headers.get("x-node-token") or websocket.query_params.get("token")
    if not await is_valid_node_token(rental_id, token):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    host_tunnel_manager.register_ws(rental_id, websocket)
    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "hello":
                host_tunnel_manager.node_meta[rental_id] = {
                    **data,
                    "last_seen": time.time(),
                    "transport": "websocket"
                }
                await node_manager.record_heartbeat(rental_id, data, transport="websocket")
                await websocket.send_json({"type": "hello_ack", "status": "connected", "rental_id": rental_id})
            elif msg_type == "rpc_reply":
                msg_id = data.get("msg_id")
                if msg_id:
                    host_tunnel_manager.resolve_rpc(msg_id, data, rental_id)
            elif msg_type == "ping":
                if rental_id in host_tunnel_manager.node_meta:
                    host_tunnel_manager.node_meta[rental_id]["last_seen"] = time.time()
                await node_manager.record_heartbeat(rental_id, data, transport="websocket")
                await websocket.send_json({"type": "pong", "time": time.time()})
    except WebSocketDisconnect:
        host_tunnel_manager.unregister_ws(rental_id)
    except Exception as e:
        logger.warning(f"Tunnel exception for node {rental_id}: {e}")
        host_tunnel_manager.unregister_ws(rental_id)


@api.get("/tunnel/host/{rental_id}/status", dependencies=[Depends(require_node_token)])
async def host_tunnel_status(rental_id: str):
    """Live connectivity status of the physical host reverse tunnel."""
    connected = host_tunnel_manager.is_connected(rental_id)
    meta = host_tunnel_manager.node_meta.get(rental_id, {})
    node_stat = node_manager.get_node_status(rental_id)
    return {
        "ok": True,
        "rental_id": rental_id,
        "tunnel_connected": connected,
        "transport": meta.get("transport", "none"),
        "docker_available": meta.get("docker_available", False),
        "docker_gpu_support": meta.get("docker_gpu_support", False),
        "last_seen": meta.get("last_seen"),
        "node_status": node_stat,
    }


@api.post("/tunnel/host/{rental_id}/poll", dependencies=[Depends(require_node_token)])
async def host_tunnel_poll(rental_id: str, payload: dict):
    """Long-poll fallback for host agents operating in environments where WebSockets are blocked."""
    host_tunnel_manager.node_meta[rental_id] = {
        **payload,
        "last_seen": time.time(),
        "transport": "long_poll"
    }
    await node_manager.record_heartbeat(rental_id, payload, transport="long_poll")
    queue = host_tunnel_manager.poll_queues.get(rental_id, [])
    messages = list(queue)
    host_tunnel_manager.poll_queues[rental_id] = []
    return {"ok": True, "messages": messages}


@api.post("/tunnel/host/{rental_id}/reply", dependencies=[Depends(require_node_token)])
async def host_tunnel_reply(rental_id: str, data: dict):
    """Submit RPC execution results from host agent."""
    msg_id = data.get("msg_id") or data.get("id")
    if msg_id:
        host_tunnel_manager.resolve_rpc(msg_id, data, rental_id)

    # Persist streaming parameters to active game session in DB if reported
    session_id = data.get("session_id") or (data.get("payload") or {}).get("session_id")
    streaming = data.get("streaming")
    if streaming and isinstance(streaming, dict) and streaming.get("ok"):
        try:
            query = {"id": session_id, "rental_id": rental_id} if session_id else {"rental_id": rental_id, "status": "running"}
            await db.game_sessions.update_one(
                query,
                {"$set": {"streaming": streaming, "status": "running"}}
            )
            logger.info(f"Persisted live streaming endpoints for session: {query}")
        except Exception as e:
            logger.warning(f"Could not persist streaming info for {rental_id}: {e}")

    return {"ok": True}


# ==============================================================================
# NODE LIFECYCLE & FLEET MANAGEMENT ENDPOINTS
# ==============================================================================

@api.get("/nodes/fleet")
async def get_node_fleet(user=Depends(current_user)):
    """Return live status of all physical compute nodes connected across the platform (admins only)."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    all_nodes = node_manager.get_all_nodes()
    online_idle = sum(1 for n in all_nodes if n.get("status") == NodeStatus.ONLINE_IDLE.value)
    in_use = sum(1 for n in all_nodes if n.get("status") == NodeStatus.IN_USE.value)
    paused = sum(1 for n in all_nodes if n.get("status") == NodeStatus.PAUSED.value)
    disconnected = sum(1 for n in all_nodes if n.get("status") == NodeStatus.DISCONNECTED.value)
    return {
        "ok": True,
        "total_nodes": len(all_nodes),
        "summary": {
            "online_idle": online_idle,
            "in_use": in_use,
            "paused": paused,
            "disconnected": disconnected,
            "active_available": online_idle + in_use,
        },
        "nodes": all_nodes,
        "server_time_utc": utc_iso(),
    }


@api.get("/nodes/{rental_id}/live-status")
async def get_node_live_status(rental_id: str):
    """Fetch real-time operational status, thermal state, and uptime for a single compute node."""
    status = node_manager.get_node_status(rental_id)
    return {
        "ok": True,
        "rental_id": rental_id,
        "data": status,
        "server_time_utc": utc_iso(),
    }


@api.get("/nodes/{rental_id}/analytics")
async def get_node_analytics(
    rental_id: str,
    days: int = Query(7, ge=1, le=90),
    timezone_name: Optional[str] = Query(None, alias="timezone")
):
    """Compute sessions analytics sliced across midnight boundaries in the host's local timezone."""
    node_rec = node_manager.nodes.get(rental_id)
    host_tz = timezone_name or (node_rec.client_timezone if node_rec else "UTC")

    cursor = db.node_compute_sessions.find({"rental_id": rental_id}).sort("started_at", -1)
    sessions = await cursor.to_list(length=500)

    daily_totals = {}
    total_billable_sec = 0.0
    total_duration_sec = 0.0

    for s in sessions:
        dur = float(s.get("duration_seconds", 0.0))
        total_duration_sec += dur
        if s.get("is_billable", False):
            total_billable_sec += dur

        try:
            start_utc = parse_utc(s.get("started_at", ""))
            end_utc = parse_utc(s.get("ended_at", ""))
            slices = slice_session_by_local_day(start_utc, end_utc, host_tz)
            for sl in slices:
                day_key = sl["local_date"]
                daily_totals[day_key] = daily_totals.get(day_key, 0.0) + sl["duration_seconds"]
        except Exception as e:
            logger.debug(f"Error slicing session: {e}")

    sorted_days = sorted(daily_totals.keys())
    breakdown = [
        {
            "local_date": d,
            "seconds": round(daily_totals[d], 2),
            "hours": round(daily_totals[d] / 3600.0, 4),
            "formatted_duration": format_duration(daily_totals[d]),
        }
        for d in sorted_days[-days:]
    ]

    return {
        "ok": True,
        "rental_id": rental_id,
        "host_timezone": host_tz,
        "period_days": days,
        "total_sessions": len(sessions),
        "total_compute_seconds": round(total_duration_sec, 2),
        "total_billable_hours": round(total_billable_sec / 3600.0, 4),
        "total_uptime_formatted": format_duration(total_duration_sec),
        "daily_breakdown": breakdown,
    }


# ==============================================================================
# CURRENCY & PAYOUT ENGINE ENDPOINTS
# ==============================================================================

@api.get("/currency/rates")
async def get_currency_rates():
    """Get live foreign exchange rates and supported currencies."""
    return {
        "ok": True,
        "data": currency_service.get_supported_currencies_meta()
    }


@api.post("/currency/sync")
async def sync_currency_rates(user=Depends(current_user)):
    """Admin/User trigger to force synchronization with external forex rate providers."""
    res = await currency_service.sync_rates()
    return res


@api.get("/seller/payout-calculator")
async def calculate_host_payout_projection(
    hours_per_day: float = Query(8.0, ge=0.0, le=24.0),
    hourly_rate_usd: float = Query(0.50, ge=0.0, le=100.0),
    currency: str = Query("USD"),
    tier: str = Query("free")
):
    """Estimate daily, weekly, and monthly earnings in chosen currency after platform fees."""
    target_currency = currency.upper()
    if target_currency not in SUPPORTED_CURRENCIES:
        target_currency = "USD"

    calc = estimate_payout(
        hours_per_day=hours_per_day,
        hourly_rate_usd=hourly_rate_usd,
        target_currency=target_currency,
        seller_tier=tier
    )
    return {
        "ok": True,
        "data": calc
    }



@api.get("/instances/templates")
async def list_instance_templates():
    return INSTANCE_TEMPLATES


@api.post("/instances/deploy")
async def deploy_instance(data: InstanceDeployInput, user=Depends(current_user)):
    if data.rental_id.startswith("vast-"):
        return await deploy_partner(data, user)
    rental = await db.rentals.find_one({"id": data.rental_id}, {"_id": 0})
    if not rental:
        raise HTTPException(404, "GPU rental node not found")

    template = next((t for t in INSTANCE_TEMPLATES if t["id"] == data.template_id), INSTANCE_TEMPLATES[0])
    use = machine_rules.use_for_template(template["id"])
    if use:
        need = machine_rules.check(rental)[use]
        if not need["ok"]:
            raise HTTPException(409, f"This machine doesn't meet the minimum for {machine_rules.USES[use]['name']} "
                                     f"(it needs {', '.join(need['missing'])}). Choose another machine.")
    if not float(rental.get("price") or 0):
        raise HTTPException(409, "This machine doesn't have a price yet, so it can't be rented.")

    base_price = float(rental.get("price"))
    disk_price = round(data.disk_size_gb * 0.0002, 4)
    hourly_price = round(base_price + disk_price, 4)

    instance_id = f"inst-{uuid.uuid4().hex[:10]}"

    # Offline machines can't be rented, and nothing is created or billed unless the
    # container actually started on the provider's machine (CLAUDE.md §5: machine health, metering).
    if not host_tunnel_manager.is_connected(rental["id"]):
        raise HTTPException(409, "This machine is offline right now. Choose another machine or try again later.")
    if await db.instances.find_one({"rental_id": rental["id"], "status": {"$in": ["running", "paused"]}}, {"_id": 0, "id": 1}):
        raise HTTPException(409, "This machine is in use by another renter. Try another machine, or try again later.")
    renter = await db.users.find_one({"id": user["id"]}) or {}
    if await spendable_credits(user["id"]) < MIN_CREDITS_TO_START:
        raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of compute credits to start an instance.")
    try:
        pod_res = await host_tunnel_manager.send_rpc(
            rental["id"],
            action="deploy_pod",
            payload={
                "instance_id": instance_id,
                "template_id": template["id"],
                "docker_image": template["docker_image"],
                "disk_size_gb": data.disk_size_gb,
                "service_name": template["service_name"],
                "web_port": template["port"],
            },
            timeout=25.0
        )
    except HTTPException as e:
        if e.status_code == 409:
            raise
        raise HTTPException(502, f"{e.detail} You haven't been charged.")
    except Exception as e:
        logger.warning(f"Deploy failed on {rental['id']}: {e}")
        raise HTTPException(502, "The machine couldn't start your container. You haven't been charged. Please try again.")
    container_id = pod_res.get("container_id")
    now_iso = datetime.now(timezone.utc).isoformat()  # billing starts once the container is up
    tunnel_connected = True
    initial_logs = [f"[{now_iso[:19]}] Container {container_id or instance_id} started on {rental.get('gpu')}."]

    doc = {
        "id": instance_id,
        "rental_id": rental["id"],
        "rental_title": rental.get("title", "GPU Compute Node"),
        "gpu": rental.get("gpu", "NVIDIA RTX 4090"),
        "vram": rental.get("vram", "24 GB"),
        "location": rental.get("location", "Frankfurt, DE"),
        "user_id": user["id"],
        "renter_name": user.get("name", "User"),
        "renter_email": user.get("email"),
        "seller_id": rental.get("owner_id", "platform"),
        "seller_name": rental.get("owner", "Host"),
        "template_id": template["id"],
        "template_name": template["name"],
        "docker_image": template["docker_image"],
        "service_name": template["service_name"],
        "web_port": template["port"],
        "ssh_port": None,  # SSH access isn't supported yet
        "host_ip": None,
        "direct_url": f"/instances/{instance_id}?tab=workspace",
        "ssh_command": None,
        "jupyter_token": uuid.uuid4().hex[:16],
        "disk_size_gb": data.disk_size_gb,
        "hourly_price": hourly_price,
        "base_price": base_price,
        "storage_price": disk_price,
        "status": "running",
        "created_at": now_iso,
        "started_at": now_iso,
        "total_runtime_seconds": 0,
        "cost_accumulated": 0.0,
        "specs": rental.get("specs", {}),
        "tunnel_connected": tunnel_connected,
        "container_id": container_id,
        "logs": initial_logs if initial_logs else None,
    }

    await db.instances.insert_one(doc)
    if user.get("email"):
        spawn(emailer.instance_started(user["email"], user.get("name", "there"), doc["gpu"], hourly_price, instance_id))
    doc_out = {k: v for k, v in doc.items() if k != "_id"}
    return doc_out


# ---------- Partner machines (Vast.ai) ----------
# The renter rents through Productify; the machine is created on Productify's Vast account.
# A Productify agent starts inside it in direct mode and connects back, so the Workspace and
# Terminal work as on Productify Node machines. Billing starts only once it's connected.
PARTNER_IMAGES = {"jupyter-pytorch": "pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime", "jupyterlab": "pytorch/pytorch:2.4.0-cuda12.4-cudnn9-runtime", "ubuntu-base": "python:3.12"}
PARTNER_DISK_GB = 40
PARTNER_START_TIMEOUT_S = 600
AGENT_URL = os.environ.get("PFY_AGENT_URL", "https://github.com/Crimson-ripper/Productify-Node/releases/download/v2.2.0-beta.1/productify-agent-linux-amd64")
BACKEND_PUBLIC_URL = os.environ.get("BACKEND_PUBLIC_URL", "https://productify-backend-65tj.onrender.com")
PARTNER_ONSTART = (
    "mkdir -p /workspace && cd /workspace && "
    "python3 -c \"import urllib.request;urllib.request.urlretrieve('{url}','/usr/local/bin/productify-agent')\" && "
    "chmod +x /usr/local/bin/productify-agent && "
    "nohup /usr/local/bin/productify-agent run --direct > /var/log/productify-agent.log 2>&1 &"
)


def partners_enabled() -> bool:
    """Partner machines are shown to renters only once PARTNERS_ENABLED=1 (after an end-to-end test)."""
    return os.environ.get("PARTNERS_ENABLED", "").strip() == "1"


@api.get("/partners/status")
async def partners_status():
    """Health of the partner-machine list (no secrets): is the key set, how many machines, how fresh."""
    c = vast_market.cache
    err = c.error.lower()
    kind = "" if not err else "no_key" if "isn't set" in err else "auth" if "401" in err or "403" in err else "network" if "reach" in err else "other"
    return {"enabled": partners_enabled(), "key_set": bool(vast_market._key()), "machines": len(c.fresh()),
            "age_s": round(time.time() - c.at) if c.at else None, "error": kind}


async def deploy_partner(data: InstanceDeployInput, user):
    if not partners_enabled() and user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(404, "GPU rental node not found")
    row = vast_market.cache.get(data.rental_id)
    if not row:
        raise HTTPException(409, "This partner machine was just rented by someone else. Pick another one.")
    renter = await db.users.find_one({"id": user["id"]}) or {}
    if await spendable_credits(user["id"]) < MIN_CREDITS_TO_START:
        raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of compute credits to start an instance.")
    if await db.instances.find_one({"user_id": user["id"], "status": "starting"}, {"_id": 0, "id": 1}):
        raise HTTPException(409, "You already have a machine starting. Wait for it to finish starting first.")
    image = PARTNER_IMAGES.get(data.template_id, PARTNER_IMAGES["jupyter-pytorch"])
    rid = f"r-{uuid.uuid4().hex[:10]}"
    token = f"ptok_{secrets.token_hex(8)}"
    instance_id = f"inst-{uuid.uuid4().hex[:10]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.rentals.insert_one({
        "id": rid, "status": "partner", "provider": "vast", "pairing_token": token, "title": row["title"],
        "gpu": row["gpu"], "vram": row["vram"], "location": row["location"], "price": row["price"],
        "owner_id": "platform", "owner": "Vast.ai partner", "specs": row.get("specs", {}), "created_at": now_iso,
    })
    env = {"PFY_RENTAL_ID": rid, "PFY_TOKEN": token, "PFY_BACKEND": BACKEND_PUBLIC_URL}
    try:
        vast_id = await asyncio.to_thread(vast_market.rent, row["offer_id"], image, PARTNER_DISK_GB, env,
                                          PARTNER_ONSTART.format(url=AGENT_URL), f"pfy-{instance_id}")
    except Exception as e:
        await db.rentals.update_one({"id": rid}, {"$set": {"status": "partner_failed"}})
        logger.warning(f"Vast rent failed for offer {row['offer_id']}: {e}")
        raise HTTPException(502, "That partner machine couldn't be started (it may have just been taken). You haven't been charged. Pick another one.")
    tmpl = next((t for t in INSTANCE_TEMPLATES if t["id"] == data.template_id), INSTANCE_TEMPLATES[0])
    doc = {
        "id": instance_id, "kind": "partner", "provider": "vast", "vast_instance_id": vast_id, "vast_cost": row["cost"],
        "rental_id": rid, "rental_title": row["title"], "gpu": row["gpu"], "vram": row["vram"], "location": row["location"],
        "user_id": user["id"], "renter_name": user.get("name", "User"), "renter_email": user.get("email"),
        "seller_id": "platform", "seller_name": "Vast.ai partner",
        "template_id": tmpl["id"], "template_name": tmpl["name"], "service_name": tmpl.get("service_name"),
        "hourly_price": row["price"], "base_price": row["price"], "storage_price": 0.0, "disk_size_gb": PARTNER_DISK_GB,
        "status": "starting", "created_at": now_iso, "started_at": None,
        "total_runtime_seconds": 0, "cost_accumulated": 0.0, "specs": row.get("specs", {}),
        "logs": [f"[{now_iso[:19]}] Starting a {row['gpu']} partner machine. This usually takes 2-5 minutes; billing starts when it's ready."],
    }
    await db.instances.insert_one(doc)
    spawn(bring_up_partner(instance_id))
    return {k: v for k, v in doc.items() if k != "_id"}


async def bring_up_partner(instance_id: str):
    """Wait for the agent inside the partner machine to connect, then start billing.
    If it never connects, destroy the machine and charge nothing."""
    inst = await db.instances.find_one({"id": instance_id}, {"_id": 0})
    if not inst:
        return
    rid, deadline = inst["rental_id"], time.time() + PARTNER_START_TIMEOUT_S
    while time.time() < deadline:
        cur = await db.instances.find_one({"id": instance_id}, {"_id": 0, "status": 1})
        if not cur or cur.get("status") != "starting":
            return  # stopped by the renter meanwhile
        if node_hub.is_connected(rid):
            try:
                await node_hub.request(rid, {"type": "job.start", "job_id": instance_id, "template": "direct"}, 60)
                now_iso = datetime.now(timezone.utc).isoformat()
                await db.instances.update_one({"id": instance_id, "status": "starting"}, {"$set": {
                    "status": "running", "started_at": now_iso, "tunnel_connected": True},
                    "$push": {"logs": f"[{now_iso[:19]}] Machine ready. Billing started."}})
                if inst.get("renter_email"):
                    spawn(emailer.instance_started(inst["renter_email"], inst.get("renter_name", "there"), inst["gpu"],
                                                   inst["hourly_price"], instance_id))
                return
            except Exception as e:
                logger.warning(f"partner {instance_id}: job.start failed: {e}")
        await asyncio.sleep(10)
    now_iso = datetime.now(timezone.utc).isoformat()
    res = await db.instances.update_one({"id": instance_id, "status": "starting"}, {"$set": {
        "status": "terminated", "terminated_at": now_iso, "end_reason": "couldn't start",
        "cost_accumulated": 0.0},
        "$push": {"logs": f"[{now_iso[:19]}] The partner machine didn't start in time. You haven't been charged."}})
    if getattr(res, "modified_count", 1):
        await destroy_partner_machine(inst)


async def destroy_partner_machine(inst: dict):
    vid = inst.get("vast_instance_id")
    if not vid:
        return
    if inst.get("kind") == "game" and inst.get("vm_host"):
        # 2026-11-22: keep a short crash/diagnostics bundle before the machine (and its logs) is gone.
        try:
            diag = await asyncio.wait_for(asyncio.to_thread(
                gz_play.collect_diagnostics, inst["vm_host"], inst["vm_ssh_port"]), timeout=45)
            await db.instances.update_one({"id": inst["id"]}, {"$set": {"diagnostics": diag}})
        except Exception as e:
            logger.warning(f"game {inst.get('id')}: couldn't collect diagnostics: {e}")
    try:
        await asyncio.to_thread(vast_market.destroy, vid)
    except Exception as e:
        logger.warning(f"couldn't destroy Vast instance {vid} ({inst.get('id')}); the reaper will retry: {e}")
    await db.rentals.update_one({"id": inst.get("rental_id")}, {"$set": {"status": "partner_ended"}})


# ---------- GPU on demand: renters order by requirements; we find and rent the machine ----------
PARTNER_TEMPLATES = [{"id": "jupyterlab", "name": "JupyterLab (PyTorch)", "category": "AI development", "service_name": "JupyterLab"}]
# Tested 2026-11-06: reachable about 20 s after the machine starts, and refuses requests without the token.
JUPYTER_ONSTART = (" pip install -q jupyterlab > /var/log/jl-install.log 2>&1 && "
                   "nohup jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root --ServerApp.token=$PFY_JUPYTER_TOKEN "
                   "--ServerApp.root_dir=/workspace > /var/log/jl.log 2>&1 &")
ORDER_TIMEOUT_S = 600          # give up (and charge nothing) after 10 minutes
ORDER_HOST_TIMEOUT_S = 240     # a single host gets 4 minutes to start our agent
ORDER_MAX_ATTEMPTS = 8         # machines actually rented and tried
ORDER_MAX_TAKEN = 40           # listings that turned out to be gone (the list can be 30 minutes old)


class GpuOrderInput(BaseModel):
    class_id: str = Field(max_length=20)
    template_id: str = Field("jupyter-pytorch", max_length=40)
    near: bool = True
    country: str = Field("", max_length=2)
    max_price: float = Field(gt=0, le=50)
    disk_gb: int = Field(PARTNER_DISK_GB, ge=20, le=200)
    preferred_offer: Optional[int] = None  # a machine picked from the nearby list, tried first


def _origin(country: str):
    return pfy_geo.COUNTRIES.get((country or "").strip().upper()[:2])


async def optional_user(request: Request):
    try:
        return await current_user(request)
    except HTTPException:
        return None


@api.get("/partners/classes")
async def partner_classes(user=Depends(optional_user)):
    """Live price ranges per GPU class for 'GPU on demand' (renter prices, our markup included)."""
    visible = partners_enabled() or (user or {}).get("role") in ["admin", "sub-admin"]
    if visible:
        await asyncio.to_thread(vast_market.cache.maybe_refresh)
    return {"enabled": visible, "classes": vast_market.class_summary(vast_market.cache.fresh_pool()) if visible else []}


NEARBY_CLICK_S = 20
NEARBY_CLICKS = {}  # ip -> last refresh click


def _nearest_countries(code: str, n: int = 5) -> list:
    here = pfy_geo.COUNTRIES.get(code)
    if not here:
        return []
    others = sorted((pfy_geo.km_between(here, pos), c) for c, pos in pfy_geo.COUNTRIES.items() if c != code)
    return [c for _, c in others[:n]]


@api.get("/partners/nearby")
async def partners_nearby(request: Request, country: str = "", country_hint: str = "", refresh: bool = False, user=Depends(optional_user)):
    """Top 10 partner machines in the visitor's country (or the nearest countries if it has none).
    Searches only on a visit; a region's list is shared for 2 minutes (longer once the quota is half used)."""
    if not (partners_enabled() or (user or {}).get("role") in ["admin", "sub-admin"]):
        return {"enabled": False, "machines": []}
    detected = (request.headers.get("cf-ipcountry") or "").upper()
    code = (country or detected or country_hint or "US").strip().upper()[:2]
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
    retry_in = 0
    if refresh:
        last = NEARBY_CLICKS.get(ip, 0)
        if time.time() - last < NEARBY_CLICK_S:
            retry_in = int(NEARBY_CLICK_S - (time.time() - last)) + 1
        else:
            NEARBY_CLICKS[ip] = time.time()
    lst = await asyncio.to_thread(vast_market.regional.get, code, [code])
    machines, fallback = vast_market.nearby_top(lst["rows"]), []
    if not machines and lst.get("at"):
        fallback = _nearest_countries(code)
        if fallback:
            lst = await asyncio.to_thread(vast_market.regional.get, f"near:{code}", fallback)
            machines = vast_market.nearby_top(lst["rows"])
    now = time.time()
    return {"enabled": True, "country": code, "detected": detected, "fallback": fallback if machines else [],
            "machines": machines, "age_s": int(now - lst["at"]) if lst.get("at") else None,
            "next_search_s": max(0, int(vast_market.budget.window() - (now - lst.get("at", 0)))),
            "retry_in": retry_in, "paused": not vast_market.budget.can_search(),
            "countries": sorted(pfy_geo.COUNTRIES)}


@api.post("/instances/order")
async def order_gpu(data: GpuOrderInput, user=Depends(current_user)):
    if not partners_enabled() and user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(404, "GPU on demand isn't available yet.")
    cls = vast_market.get_class(data.class_id)
    if not cls:
        raise HTTPException(400, "Unknown GPU class")
    renter = await db.users.find_one({"id": user["id"]}) or {}
    if await spendable_credits(user["id"]) < MIN_CREDITS_TO_START:
        raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of compute credits to start an instance.")
    if await db.instances.find_one({"user_id": user["id"], "status": {"$in": ["finding", "starting"]}}, {"_id": 0, "id": 1}):
        raise HTTPException(409, "You already have a GPU being set up. Wait for it to be ready first.")
    wants_jupyter = data.template_id == "jupyterlab"
    if not vast_market.cache.fresh_pool():
        await asyncio.to_thread(vast_market.cache.maybe_refresh, 0)
    picked = vast_market.regional.find(data.preferred_offer) if data.preferred_offer else None
    pool = vast_market.cache.fresh_pool() + ([picked] if picked else [])
    if not [r for r in vast_market.candidates(pool, cls["id"], data.max_price) if r.get("direct_ports") or not wants_jupyter]:
        raise HTTPException(409, "No machines in that class are available at or under your price cap right now. Raise the cap or try another class.")
    tmpl = next((t for t in INSTANCE_TEMPLATES + PARTNER_TEMPLATES if t["id"] == data.template_id), INSTANCE_TEMPLATES[0])
    instance_id = f"inst-{uuid.uuid4().hex[:10]}"
    rid = f"r-{uuid.uuid4().hex[:10]}"
    token = f"ptok_{secrets.token_hex(8)}"
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.rentals.insert_one({"id": rid, "status": "partner", "provider": "vast", "pairing_token": token,
                                 "title": f"{cls['name']} GPU", "owner_id": "platform", "owner": "Vast.ai partner",
                                 "created_at": now_iso})
    doc = {
        "id": instance_id, "kind": "partner", "provider": "vast", "order": True, "class_id": cls["id"],
        "max_price": round(data.max_price, 2), "near": data.near, "country": data.country.upper(),
        "preferred_offer": data.preferred_offer,
        "rental_id": rid, "rental_title": f"{cls['name']} GPU", "gpu": f"{cls['name']} GPU ({cls['vram']})",
        "vram": cls["vram"], "location": "", "user_id": user["id"], "renter_name": user.get("name", "User"),
        "renter_email": user.get("email"), "seller_id": "platform", "seller_name": "Vast.ai partner",
        "template_id": tmpl["id"], "template_name": tmpl["name"], "service_name": tmpl.get("service_name"),
        "hourly_price": None, "base_price": None, "storage_price": 0.0, "disk_size_gb": data.disk_gb,
        "status": "finding", "created_at": now_iso, "started_at": None,
        "total_runtime_seconds": 0, "cost_accumulated": 0.0,
        "logs": [f"[{now_iso[:19]}] Looking for {'an' if cls['name'][0] in 'AEIOU' else 'a'} {cls['name']} GPU at or under ${data.max_price:.2f}/h."],
    }
    await db.instances.insert_one(doc)
    spawn(order_worker(instance_id, token))
    return {k: v for k, v in doc.items() if k != "_id"}


async def _log(instance_id: str, msg: str, **fields):
    now_iso = datetime.now(timezone.utc).isoformat()
    upd = {"$push": {"logs": f"[{now_iso[:19]}] {msg}"}}
    if fields:
        upd["$set"] = fields
    # Only while the order is live: a renter's stop must never be undone.
    await db.instances.update_one({"id": instance_id, "status": {"$in": ["finding", "starting"]}}, upd)


async def order_worker(instance_id: str, token: str):
    """Try matching machines best-first until one starts our agent; then bill at its actual price."""
    inst = await db.instances.find_one({"id": instance_id}, {"_id": 0})
    if not inst:
        return
    rid, deadline, tried, vid = inst["rental_id"], time.time() + ORDER_TIMEOUT_S, set(), None
    rented, taken = 0, 0
    origin = _origin(inst.get("country")) if inst.get("near") else None
    env = {"PFY_RENTAL_ID": rid, "PFY_TOKEN": token, "PFY_BACKEND": BACKEND_PUBLIC_URL}
    image = PARTNER_IMAGES.get(inst["template_id"], PARTNER_IMAGES["jupyter-pytorch"])
    onstart = PARTNER_ONSTART.format(url=AGENT_URL)
    jupyter = inst["template_id"] == "jupyterlab"
    jupyter_token = secrets.token_hex(16) if jupyter else ""
    if jupyter:
        env.update({"PFY_JUPYTER_TOKEN": jupyter_token, "-p 8888:8888": "1"})
        onstart += JUPYTER_ONSTART

    def dist(row):
        pos = pfy_geo.locate(row.get("location", ""))
        return pfy_geo.km_between(origin, pos) if (origin and pos) else None

    async def still_wanted():
        cur = await db.instances.find_one({"id": instance_id}, {"_id": 0, "status": 1})
        return cur and cur.get("status") in ("finding", "starting")

    async def drop(v):
        try:
            await asyncio.to_thread(vast_market.destroy, v)
        except Exception as e:
            logger.warning(f"order {instance_id}: couldn't destroy {v}; the reaper will: {e}")

    try:
        while time.time() < deadline and rented < ORDER_MAX_ATTEMPTS and taken < ORDER_MAX_TAKEN:
            if not await still_wanted():
                return
            pool = vast_market.cache.fresh_pool()
            cands = [r for r in vast_market.candidates(pool, inst["class_id"], inst["max_price"], origin, dist, inst.get("near", True))
                     if r["offer_id"] not in tried and (r.get("direct_ports") or not jupyter)]
            pref = vast_market.regional.find(inst["preferred_offer"]) if inst.get("preferred_offer") else None
            if pref and pref["offer_id"] not in tried and pref["price"] <= inst["max_price"] + 1e-9 and (pref.get("direct_ports") or not jupyter):
                cands.insert(0, pref)
            if not cands:
                await asyncio.to_thread(vast_market.cache.maybe_refresh, 600)
                await asyncio.sleep(20)
                continue
            row = cands[0]
            tried.add(row["offer_id"])
            try:
                vid = await asyncio.to_thread(vast_market.rent, row["offer_id"], image, inst["disk_size_gb"], env,
                                              onstart, f"pfy-{instance_id}")
            except Exception:
                vid, taken = None, taken + 1
                await _log(instance_id, f"A {row['gpu']} was taken before we could rent it; trying another.")
                continue
            rented += 1
            if not await still_wanted():  # stopped while we were renting
                await drop(vid)
                return
            await _log(instance_id, f"Rented a {row['gpu']} in {row['location'] or 'an unknown location'}; setting it up.",
                       status="starting", vast_instance_id=vid, gpu=row["gpu"], vram=row["vram"],
                       location=row["location"], specs=row.get("specs", {}), vast_cost=row["cost"],
                       rental_title=row["title"])
            await db.rentals.update_one({"id": rid}, {"$set": {"gpu": row["gpu"], "vram": row["vram"], "location": row["location"],
                                                               "price": row["price"], "title": row["title"]}})
            host_deadline = min(deadline, time.time() + ORDER_HOST_TIMEOUT_S)
            while time.time() < host_deadline:
                if not await still_wanted():
                    await drop(vid)
                    return
                if node_hub.is_connected(rid):
                    await node_hub.request(rid, {"type": "job.start", "job_id": instance_id, "template": "direct"}, 60)
                    now_iso = datetime.now(timezone.utc).isoformat()
                    # Vast's real rate can differ from the listing. Never above the renter's cap.
                    price, jupyter_url = row["price"], None
                    try:
                        st = await asyncio.to_thread(vast_market.status, vid)
                        ports = (st.get("ports") or {}).get("8888/tcp") or []
                        if jupyter and ports and st.get("public_ipaddr"):
                            jupyter_url = f"http://{st['public_ipaddr'].strip()}:{ports[0]['HostPort']}/lab?token={jupyter_token}"
                        if st.get("dph_total"):
                            wanted = vast_market.renter_price(float(st["dph_total"]))
                            price = min(max(price, wanted), inst["max_price"])
                            if wanted > inst["max_price"]:
                                logger.warning(f"order {instance_id}: capped at ${price:.2f}/h, full price would be ${wanted:.2f}/h")
                    except Exception as e:
                        logger.warning(f"order {instance_id}: couldn't read the real rate: {e}")
                    row = {**row, "price": price}
                    res = await db.instances.update_one({"id": instance_id, "status": "starting"}, {"$set": {
                        "status": "running", "started_at": now_iso, "hourly_price": row["price"], "base_price": row["price"],
                        "tunnel_connected": True, "jupyter_url": jupyter_url},
                        "$push": {"logs": f"[{now_iso[:19]}] Ready: {row['gpu']} at ${row['price']:.2f}/h. Billing started."}})
                    if getattr(res, "modified_count", 1) and inst.get("renter_email"):
                        spawn(emailer.instance_started(inst["renter_email"], inst.get("renter_name", "there"), row["gpu"], row["price"], instance_id))
                    return
                try:
                    st = await asyncio.to_thread(vast_market.status, vid)
                    msg = (st.get("status_msg") or "").lower()
                    if "error" in msg or "failed" in msg or st.get("actual_status") in ("exited", "offline"):
                        break
                except Exception:
                    pass
                await asyncio.sleep(10)
            await _log(instance_id, f"That {row['gpu']} didn't start properly; trying another machine.", status="finding")
            await drop(vid)
            vid = None
        if await still_wanted():
            now_iso = datetime.now(timezone.utc).isoformat()
            await db.instances.update_one({"id": instance_id}, {"$set": {
                "status": "terminated", "terminated_at": now_iso, "end_reason": "no machine found", "cost_accumulated": 0.0},
                "$push": {"logs": f"[{now_iso[:19]}] Couldn't get a machine in time. You haven't been charged."}})
    except Exception as e:
        logger.warning(f"order {instance_id} failed: {e}")
        await db.instances.update_one({"id": instance_id, "status": {"$in": ["finding", "starting"]}}, {"$set": {
            "status": "terminated", "end_reason": "setup failed", "cost_accumulated": 0.0}})
        if vid:
            await drop(vid)


async def recover_partner_orders():
    """Setup runs in memory, so a backend restart ends it: close those orders with no charge
    (the renter can order again) and destroy any machine they had."""
    now_iso = datetime.now(timezone.utc).isoformat()
    for inst in await db.instances.find({"provider": "vast", "status": {"$in": ["finding", "starting"]}}, {"_id": 0}).to_list(500):
        logger.warning(f"closing partner order {inst['id']}: setup was interrupted by a restart")
        await finish_instance(inst, 0, 0.0, now_iso, reason="setup interrupted, please order again")


# Labels the website gives the machines it rents: pfy-<instance id>. Only these are ever reaped
# (2026-12-03: machines rented by hand, e.g. pfy-comfy-ads and pfy-original-test, were destroyed).
REAPABLE_LABEL = re.compile(r"pfy-((?:inst|gs)-[0-9a-f]{10})")


async def vast_reaper_loop():
    """Every 10 minutes destroy any Vast machine the website rented that no running instance needs."""
    while True:
        await asyncio.sleep(600)
        await vast_reap_once()


async def vast_reap_once():
    try:
        ours = await asyncio.to_thread(vast_market.list_ours)
        for v in ours:
            m = REAPABLE_LABEL.fullmatch(v.get("label") or "")
            if not m:
                continue  # rented by hand (tests, tools): never ours to destroy
            iid = m.group(1)
            inst = await db.instances.find_one({"id": iid}, {"_id": 0, "status": 1})
            if not inst or inst.get("status") in ("terminated", "failed"):
                logger.warning(f"reaper: destroying leftover Vast instance {v.get('id')} ({iid})")
                await asyncio.to_thread(vast_market.destroy, v["id"])
    except Exception as e:
        logger.warning(f"vast reaper: {e}")


@api.get("/instances")
async def list_instances(as_host: bool = False, user=Depends(current_user)):
    query = {"seller_id": user["id"]} if as_host else {"user_id": user["id"]}
    instances = await db.instances.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)

    now = datetime.now(timezone.utc)
    for inst in instances:
        total_sec = inst.get("total_runtime_seconds", 0)
        if inst.get("status") == "running" and inst.get("started_at"):
            try:
                started = datetime.fromisoformat(inst["started_at"])
                if started.tzinfo is None:
                    started = started.replace(tzinfo=timezone.utc)
                total_sec += max(0, int((now - started).total_seconds()))
            except Exception:
                pass
        inst["live_runtime_seconds"] = total_sec
        inst["live_cost"] = round((total_sec / 3600.0) * float(inst.get("hourly_price", 0.5) or 0), 4)

    return instances


@api.get("/instances/{inst_id}")
async def get_instance(inst_id: str, user=Depends(current_user)):
    inst = await db.instances.find_one({"id": inst_id}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "Instance not found")

    is_renter = inst.get("user_id") == user["id"]
    is_host = inst.get("seller_id") == user["id"]
    is_admin = user.get("role") in ["admin", "sub-admin"]
    if not (is_renter or is_host or is_admin):
        raise HTTPException(403, "Access denied to this instance")

    now = datetime.now(timezone.utc)
    total_sec = inst.get("total_runtime_seconds", 0)
    if inst.get("status") == "running" and inst.get("started_at"):
        try:
            started = datetime.fromisoformat(inst["started_at"])
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            total_sec += max(0, int((now - started).total_seconds()))
        except Exception:
            pass

    inst["live_runtime_seconds"] = total_sec
    inst["live_cost"] = round((total_sec / 3600.0) * float(inst.get("hourly_price", 0.5) or 0), 4)

    # No live GPU telemetry from the agent yet, so none is shown (honesty rule 2: no unmeasured numbers).
    inst["telemetry"] = None
    inst["logs"] = inst.get("logs") or []
    if not is_renter:
        inst.pop("jupyter_url", None)
    inst.pop("ssh_command", None)
    inst.pop("host_ip", None)

    rental_id = inst.get("rental_id")
    inst["tunnel_connected"] = host_tunnel_manager.is_connected(rental_id)
    inst["host_meta"] = host_tunnel_manager.node_meta.get(rental_id, {})
    if not inst.get("direct_url") or ".node.productifynow.com" in str(inst.get("direct_url", "")):
        inst["direct_url"] = f"/instances/{inst_id}?tab=workspace"

    return inst


@api.post("/instances/{inst_id}/action")
async def instance_action(inst_id: str, data: InstanceActionInput, user=Depends(current_user)):
    inst = await db.instances.find_one({"id": inst_id}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "Instance not found")

    is_renter = inst.get("user_id") == user["id"]
    is_admin = user.get("role") in ["admin", "sub-admin"]
    if not (is_renter or is_admin):
        raise HTTPException(403, "Only the instance owner can manage lifecycle state")

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    action = data.action.lower()

    if inst.get("kind") == "game" and action != "terminate":
        raise HTTPException(400, "Gamezone sessions can only be stopped.")

    current_status = inst.get("status")
    total_sec = inst.get("total_runtime_seconds", 0)
    accum_cost = inst.get("cost_accumulated", 0.0)

    if current_status == "running" and inst.get("started_at"):
        try:
            started = datetime.fromisoformat(inst["started_at"])
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            delta_sec = max(0, int((now - started).total_seconds()))
            total_sec += delta_sec
            accum_cost += (delta_sec / 3600.0) * float(inst.get("hourly_price", 0.5) or 0)
        except Exception:
            pass

    if action == "pause":
        # Pausing stopped billing while the container kept the provider's GPU busy, so it's off.
        raise HTTPException(400, "Pausing isn't available. Save any files you need, then stop the instance when you're done.")

    elif action == "resume":
        if current_status == "terminated":
            raise HTTPException(400, "Cannot resume a terminated instance")
        if not host_tunnel_manager.is_connected(inst.get("rental_id")):
            raise HTTPException(409, "This machine is offline right now.")
        renter = await db.users.find_one({"id": inst.get("user_id")}) or {}
        if float(renter.get("compute_credits", 0.0)) - accum_cost < MIN_CREDITS_TO_START:
            raise HTTPException(402, "Not enough compute credits to resume.")
        await db.instances.update_one(
            {"id": inst_id},
            {"$set": {
                "status": "running",
                "started_at": now_iso,
                "resumed_at": now_iso,
            }}
        )
        return {"ok": True, "status": "running"}

    elif action == "terminate":
        if current_status == "terminated":
            return {"ok": True, "status": "terminated", "total_runtime_seconds": total_sec, "cost_accumulated": round(accum_cost, 4)}
        final_cost = await finish_instance(inst, total_sec, accum_cost, now_iso, reason="stopped by user")
        return {"ok": True, "status": "terminated", "total_runtime_seconds": total_sec, "cost_accumulated": final_cost}
    else:
        raise HTTPException(400, f"Unsupported action: {action}")


# ---------- Credits & billing (one place for every way an instance ends) ----------
MIN_CREDITS_TO_START = 0.50   # USD of credit needed to start or resume
FREE_BETA_CREDITS = 2.00      # one-time free-tier credit per account (closed beta)
CREDIT_PLANS = [  # 1 credit = US$1. Paid packs are on sale while Razorpay is configured (credit_plans_for_sale).
    {"id": "free", "name": "Free", "price_usd": 0, "credits": FREE_BETA_CREDITS, "bonus_pct": 0, "available": True,
     "points": ["One-time $2 of credit per account", "About 4 hours on a $0.50/hr GPU", "PyTorch and Python environments"]},
    {"id": "mini", "name": "Mini", "price_usd": 5, "credits": 5, "bonus_pct": 0, "available": False,
     "points": ["$5 of credit", "Credits don't expire", "Email support"]},
    {"id": "small", "name": "Small", "price_usd": 10, "credits": 10.25, "bonus_pct": 2.5, "available": False,
     "points": ["$10.25 of credit for $10", "Credits don't expire", "Email support"]},
    {"id": "starter", "name": "Starter", "price_usd": 20, "credits": 21, "bonus_pct": 5, "available": False,
     "points": ["$21 of credit for $20", "Credits don't expire", "Email support"]},
    {"id": "builder", "name": "Builder", "price_usd": 50, "credits": 53, "bonus_pct": 6, "available": False,
     "points": ["$53 of credit for $50", "Credits don't expire", "Priority email support"]},
    {"id": "max", "name": "Max", "price_usd": 100, "credits": 108, "bonus_pct": 8, "available": False,
     "points": ["$108 of credit for $100", "Credits don't expire", "Priority email support"]},
]


async def credit_log(user_id: str, delta: float, kind: str, label: str, ref: str = "", site: str = ""):
    """One row per change to a user's compute_credits (2026-12-07). The balance itself stays on the user;
    this is the history shown on the Credits page and in the admin panel. Never blocks the caller."""
    if not user_id or not delta:
        return
    try:
        u = await db.users.find_one({"id": user_id}, {"_id": 0, "compute_credits": 1}) or {}
        await db.credit_ledger.insert_one({
            "id": f"cl-{uuid.uuid4().hex[:12]}", "user_id": user_id, "delta": round(float(delta), 4), "kind": kind,
            "label": label, "ref": ref, "site": site, "balance_after": round(float(u.get("compute_credits", 0.0)), 4),
            "at": datetime.now(timezone.utc).isoformat()})
    except Exception as e:
        logger.warning(f"credit ledger write failed for {user_id}: {e}")


async def finish_instance(inst: dict, total_sec: int, accum_cost: float, now_iso: str, reason: str, destroy: bool = True) -> float:
    """Terminate an instance exactly once: record usage, charge the renter's credits,
    credit the provider (minus platform fee) and destroy the container on the host."""
    final_cost = round(accum_cost, 4)
    res = await db.instances.update_one(
        {"id": inst["id"], "status": {"$ne": "terminated"}},  # guard against double-charging
        {"$set": {"status": "terminated", "terminated_at": now_iso, "total_runtime_seconds": total_sec,
                  "cost_accumulated": final_cost, "end_reason": reason}},
    )
    if not getattr(res, "modified_count", 1):
        return final_cost
    rental_id = inst.get("rental_id")
    if inst.get("kind") == "partner" or (inst.get("kind") == "game" and inst.get("provider") == "vast"):
        spawn(destroy_partner_machine(inst))
    if destroy and rental_id and inst.get("kind") == "game" and node_hub.is_connected(rental_id):
        try:
            await node_hub.request(rental_id, {"type": "game.stop", "job_id": inst["id"]}, 120)
        except Exception as e:
            logger.warning(f"Could not remove the Gamezone VM on host: {e}")
    elif destroy and rental_id and host_tunnel_manager.is_connected(rental_id):
        try:
            await host_tunnel_manager.send_rpc(rental_id, action="destroy_pod", payload={"instance_id": inst["id"]}, timeout=10.0)
        except Exception as e:
            logger.warning(f"Could not destroy pod on host: {e}")
    charge = final_cost
    if inst.get("original_id") and not inst.get("test_machine") and not inst.get("original_review"):  # Originals: promo, share
        try:
            charge = await originals_settle(inst, total_sec, final_cost)
        except Exception as e:
            logger.warning(f"original settle failed for {inst['id']}: {e}")
    if charge > 0:
        await db.users.update_one({"id": inst.get("user_id")}, {"$inc": {"compute_credits": -charge}})
        gz = str(inst.get("template_id") or "").startswith("gamezone")
        await credit_log(inst.get("user_id"), -charge, "gamezone" if gz else "rental",
                         ("Gamezone session" if gz else f"GPU rental · {inst.get('gpu') or 'GPU'}") + f" · {max(1, round(total_sec / 60))} min",
                         inst.get("id", ""), "play" if gz else "main")
        seller_id = inst.get("seller_id")
        seller = await db.users.find_one({"id": seller_id}) if seller_id else None
        if seller:
            from currency_engine import get_commission_rate
            fee_rate = get_commission_rate(seller.get("seller_tier"))
            await db.users.update_one({"id": seller_id}, {"$inc": {"balance": round(charge * (1.0 - fee_rate), 4)}})
    renter = await db.users.find_one({"id": inst.get("user_id")}, {"_id": 0, "email": 1, "name": 1, "compute_credits": 1})
    if renter and renter.get("email"):
        spawn(emailer.instance_stopped(renter["email"], renter.get("name", "there"), inst.get("gpu") or "GPU",
                                       total_sec, charge, reason, renter.get("compute_credits")))
    return final_cost


def _live_usage(inst: dict, now: datetime):
    """(total seconds, total cost) of an instance so far, including the current running stretch."""
    total_sec, cost = int(inst.get("total_runtime_seconds", 0)), float(inst.get("cost_accumulated", 0.0))
    if inst.get("status") == "running" and inst.get("started_at"):
        started = datetime.fromisoformat(inst["started_at"])
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        delta = max(0, int((now - started).total_seconds()))
        total_sec += delta
        cost += delta / 3600.0 * float(inst.get("hourly_price", 0.5) or 0)
    return total_sec, cost


async def spendable_credits(user_id: str) -> float:
    """Balance minus what the renter's running instances have used (charged only when they stop)."""
    renter = await db.users.find_one({"id": user_id}) or {}
    now = datetime.now(timezone.utc)
    running = await db.instances.find({"user_id": user_id, "status": "running"}, {"_id": 0}).to_list(100)
    return float(renter.get("compute_credits", 0.0)) - sum(_player_live_cost(i, _live_usage(i, now)[1]) for i in running)


CREDIT_GRACE_MINUTES = 5      # machines keep running this long after the balance reaches zero
GRACE_MIN_TOPUP_MINUTES = 30  # a top-up during the grace period must cover this much more time


def _grace_status(insts: list, remaining: float, now: datetime) -> dict:
    """Grace-period numbers for a renter's running instances (shown on the site and in PG Connect)."""
    until = min((i["credit_grace_until"] for i in insts if i.get("credit_grace_until")), default=None)
    if not until:
        return {}
    rate = sum(float(i.get("hourly_price", 0.5) or 0) for i in insts) or 0.5
    return {"grace_until": until,
            "grace_seconds_left": max(0, int((datetime.fromisoformat(until) - now).total_seconds())),
            # credits still needed so that 30 minutes are left after the grace minutes are paid for
            "min_topup": round(max(0.01, rate * GRACE_MIN_TOPUP_MINUTES / 60 - remaining), 2)}


async def enforce_credit_limits():
    """Warn renters whose credits are low; at zero give them CREDIT_GRACE_MINUTES to top up (by at
    least GRACE_MIN_TOPUP_MINUTES of time), then stop their running instances."""
    now = datetime.now(timezone.utc)
    running = await db.instances.find({"status": "running"}, {"_id": 0}).to_list(1000)
    # Never billed: Gamezone test machines. Free-minutes-only Originals end on their own (gamezone_session_limit).
    running = [i for i in running if not i.get("test_machine") and not i.get("promo_only")]
    by_user = {}
    for inst in running:
        by_user.setdefault(inst.get("user_id"), []).append(inst)
    for user_id, insts in by_user.items():
        try:
            usage = {i["id"]: _live_usage(i, now) for i in insts}
            used = sum(_player_live_cost(i, usage[i["id"]][1]) for i in insts)
            renter = await db.users.find_one({"id": user_id}) or {}
            remaining = float(renter.get("compute_credits", 0.0)) - used
            rate = sum(float(i.get("hourly_price", 0.5) or 0) for i in insts) or 0.5
            in_grace = any(i.get("credit_grace_until") for i in insts)
            if in_grace:
                if remaining >= rate * GRACE_MIN_TOPUP_MINUTES / 60:  # topped up enough: carry on
                    for inst in insts:
                        await db.instances.update_one({"id": inst["id"]}, {"$set": {"credit_grace_until": None, "low_credit_warned": False}})
                elif now >= datetime.fromisoformat(_grace_status(insts, remaining, now)["grace_until"]):
                    for inst in insts:
                        await finish_instance(inst, usage[inst["id"]][0], usage[inst["id"]][1], now.isoformat(),
                                              reason=f"credits ran out and weren't topped up within {CREDIT_GRACE_MINUTES} minutes")
            elif remaining <= 0:
                until = (now + timedelta(minutes=CREDIT_GRACE_MINUTES)).isoformat()
                for inst in insts:
                    await db.instances.update_one({"id": inst["id"]}, {"$set": {"credit_grace_until": until}})
                if renter.get("email"):
                    spawn(emailer.credits_zero(renter["email"], renter.get("name", "there"), CREDIT_GRACE_MINUTES,
                                               round(rate * GRACE_MIN_TOPUP_MINUTES / 60 - remaining, 2)))
            elif renter.get("email"):
                minutes_left = int(remaining / rate * 60)
                unwarned = [i for i in insts if not i.get("low_credit_warned")]
                if minutes_left <= 10 and unwarned:
                    for inst in unwarned:
                        await db.instances.update_one({"id": inst["id"]}, {"$set": {"low_credit_warned": True}})
                    spawn(emailer.credits_low(renter["email"], renter.get("name", "there"), remaining, max(minutes_left, 0)))
        except Exception as e:
            logger.warning(f"credit check failed for {user_id}: {e}")


async def credit_limit_loop():
    while True:
        await asyncio.sleep(60)
        try:
            await enforce_credit_limits()
            await gamezone_session_limit()
        except Exception as e:
            logger.warning(f"credit limit loop: {e}")


# ---------- Productify OS: update / rollback reports (developer feed) ----------
OS_REPORT_EVENTS = {"updated", "rolled_back", "health_failed"}


class OsReportInput(BaseModel):
    rental_id: str = Field(min_length=3, max_length=40)
    event: str = Field(max_length=30)
    version: str = Field("", max_length=60)
    from_version: str = Field("", max_length=60)
    detail: str = Field("", max_length=500)
    at: str = Field("", max_length=40)


@api.post("/os/reports")
async def os_report(data: OsReportInput, x_node_token: Optional[str] = Header(None)):
    """A Productify OS machine reports an update result. Authenticated with its pairing token."""
    if data.event not in OS_REPORT_EVENTS:
        raise HTTPException(400, "Unknown event")
    if not await is_valid_node_token(data.rental_id, x_node_token):
        raise HTTPException(401, "Invalid or missing node pairing token")
    doc = data.model_dump() | {"id": f"osr-{uuid.uuid4().hex[:10]}", "received_at": datetime.now(timezone.utc).isoformat()}
    await db.os_reports.insert_one(doc)
    if data.event != "updated":
        logger.warning(f"Productify OS {data.event} on {data.rental_id}: {data.version} ({data.detail})")
    return {"ok": True}


@api.get("/admin/os-reports")
async def admin_os_reports(event: str = "", limit: int = Query(100, ge=1, le=500), user=Depends(current_user)):
    """Developer feed: recent Productify OS update/rollback reports, newest first."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    q = {"event": event} if event else {}
    return await db.os_reports.find(q, {"_id": 0}).sort("received_at", -1).to_list(limit)


# ---------- Gamezone sessions on Productify Node machines ----------
# A session is an instance with kind="game": same billing, credit limits and end-of-job handling.
JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I


class GameSessionInput(BaseModel):
    rental_id: str = Field(min_length=3, max_length=40)


@api.post("/gamezone/node-sessions")
async def start_node_game_session(data: GameSessionInput, user=Depends(current_user)):
    """Start a Gamezone VM on an eligible Productify Node machine and return a PG Connect join code.
    Nothing is billed unless the VM actually started."""
    rental = await db.rentals.find_one({"id": data.rental_id, "status": "approved"}, {"_id": 0})
    if not rental:
        raise HTTPException(404, "Machine not found")
    gz = rental.get("gamezone") or {}
    if not gz.get("eligible"):
        raise HTTPException(409, "This machine can't host Gamezone sessions (it needs Windows Pro with Hyper-V and GPU sharing).")
    gz_need = machine_rules.check(rental)["gamezone"]
    if not gz_need["ok"]:
        raise HTTPException(409, "This machine is below Gamezone's minimum (it needs " + ", ".join(gz_need["missing"]) + ").")
    if not node_hub.is_connected(rental["id"]):
        raise HTTPException(409, "This machine is offline right now. Choose another machine or try again later.")
    if await db.instances.find_one({"rental_id": rental["id"], "status": {"$in": ["running", "paused"]}}, {"_id": 0, "id": 1}):
        raise HTTPException(409, "This machine is in use by another renter. Try another machine, or try again later.")
    renter = await db.users.find_one({"id": user["id"]}) or {}
    if await spendable_credits(user["id"]) < MIN_CREDITS_TO_START:
        raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of credits to start a session.")

    session_id = f"gs-{uuid.uuid4().hex[:10]}"
    try:
        res = await node_hub.request(rental["id"], {"type": "game.start", "job_id": session_id}, 360)
    except HTTPException as e:
        raise HTTPException(e.status_code, f"{e.detail} You haven't been charged.")
    join_code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))
    now_iso = datetime.now(timezone.utc).isoformat()  # billing starts once the VM is up
    price = float(rental.get("price", 0.60))  # TODO(pricing): Gamezone prices not decided; listing price for now
    doc = {
        "id": session_id, "kind": "game", "join_code": join_code,
        "rental_id": rental["id"], "rental_title": rental.get("title", "Gamezone machine"),
        "gpu": rental.get("gpu"), "vram": rental.get("vram"), "location": rental.get("location"),
        "user_id": user["id"], "renter_name": user.get("name", "User"), "renter_email": user.get("email"),
        "seller_id": rental.get("owner_id", "platform"), "seller_name": rental.get("owner", "Host"),
        "template_id": "gamezone-vm", "template_name": "Gamezone (Windows VM)",
        "hourly_price": price, "base_price": price, "storage_price": 0.0,
        "status": "running", "created_at": now_iso, "started_at": now_iso,
        "total_runtime_seconds": 0, "cost_accumulated": 0.0, "specs": rental.get("specs", {}),
        "vm": {k: v for k, v in (res.get("vm") or {}).items() if k in ("vm", "gpu", "cpus", "memory_gb")},
        "logs": [f"[{now_iso[:19]}] Gamezone VM started on {rental.get('gpu')}."],
    }
    await db.instances.insert_one(doc)
    return {"id": session_id, "join_code": join_code, "status": "running", "hourly_price": price,
            "connect_url": f"productify://connect?code={join_code}"}


# ---------- Gamezone play on rented Vast VMs (flow A, 2026-11-10) ----------
# The player picks a region (default: their IP's country) and a machine near them, and a launcher
# (Steam or Epic). We rent that VM with the kiosk setup; PG Connect joins it with the session code.
# Billing starts only when the VM is ready; ending the session destroys (and so wipes) the VM.
GZ_PLAY_SESSION_HOURS = 12      # hard stop, so a forgotten session can't run for days


def _inventory_origin(lat: Optional[float], lon: Optional[float], country: str):
    """Where the player is: browser coordinates if given, else their country's centre. Never stored."""
    if lat is not None and lon is not None and -90 <= lat <= 90 and -180 <= lon <= 180:
        return (lat, lon)
    return pfy_geo.COUNTRIES.get((country or "").strip().upper()[:2])


def _gz_flag_on() -> bool:
    # Lenient (2026-11-18): " 1", "True", "yes", "on" all count; quotes from copy-paste are ignored.
    return os.environ.get("GZ_PLAY_ENABLED", "").strip().strip("'\"").lower() in ("1", "true", "yes", "on")


def _gz_play_enabled(user) -> bool:
    return _gz_flag_on() or (user or {}).get("role") in ["admin", "sub-admin"]


@api.get("/gamezone/play/status")
async def gamezone_play_status():
    """Yes/no setup check for Gamezone play. Never returns any setting's value."""
    return {"flag_set": bool(os.environ.get("GZ_PLAY_ENABLED", "").strip()), "flag_on": _gz_flag_on(),
            "ssh_key_set": gz_play.ssh_key_configured(), "ssh_key_valid": gz_play.ssh_key_valid(),
            "ssh_key_fingerprint": gz_play.ssh_key_fingerprint()}


@api.get("/gamezone/play/machines")
async def gamezone_play_machines(request: Request, country: str = "", lat: Optional[float] = None,
                                 lon: Optional[float] = None, original: str = "", user=Depends(optional_user)):
    """Gaming machines near the player with their hourly price. Region defaults to the IP's country."""
    if not _gz_play_enabled(user):
        return {"enabled": False, "machines": []}
    detected = (request.headers.get("cf-ipcountry") or "").upper()
    code = (country or detected or "US").strip().upper()[:2]
    origin = _inventory_origin(lat, lon, code)
    try:
        data = await asyncio.to_thread(gz_play.machines_near, code, origin)
    except Exception as e:
        logger.warning(f"gamezone machines {code}: {e}")
        raise HTTPException(503, "Couldn't load machines right now. Try again in a minute.")
    machines, req = data["machines"], None
    if original:  # a Gamezone Original: only machines that meet its approved minimum system
        g = await db.originals.find_one({"id": original, "status": "approved"}, {"_id": 0, "machine_req": 1})
        req = (g or {}).get("machine_req")
        machines = [m for m in machines if gzo.meets(m, req)]
    return {"enabled": True, "country": code, "detected": detected, "searched": data["searched"],
            "machines": machines, "countries": sorted(pfy_geo.COUNTRIES), "machine_req": req,
            "runs_on": gzo.describe(req) if req else None,
            "launchers": [{"id": k, "name": v} for k, v in gz_play.LAUNCHERS.items()]}


class GamePlayStartInput(BaseModel):
    offer_id: int = Field(ge=1)
    launcher: str = Field("steam", pattern="^(steam|epic)$")  # default for old pages; chosen in PG Connect now
    country: str = Field("", max_length=2)
    original_id: str = Field("", max_length=20)  # a Gamezone Original to play instead of Steam/Epic


def _play_view(inst: dict) -> dict:
    now = datetime.now(timezone.utc)
    secs, cost = _live_usage(inst, now)
    out = {k: inst.get(k) for k in ("id", "status", "join_code", "gpu", "location", "launcher", "hourly_price",
                                     "created_at", "started_at", "end_reason", "setup_detail",
                                     "original_id", "original_title", "promo_only", "promo_reserved")}
    out.update({"runtime_seconds": secs, "cost": round(cost, 4),
                "connect_url": f"productify://connect?code={inst['join_code']}" if inst.get("status") == "running" else None,
                "logs": (inst.get("logs") or [])[-6:]})
    return out


@api.post("/gamezone/play")
async def gamezone_play_start(data: GamePlayStartInput, user=Depends(current_user)):
    if not _gz_play_enabled(user):
        raise HTTPException(404, "Gamezone isn't open yet.")
    if not gz_play.ssh_key_configured():
        raise HTTPException(503, "Gamezone isn't set up on this server yet.")
    if not data.original_id and await spendable_credits(user["id"]) < MIN_CREDITS_TO_START:
        raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of credits to start a session.")
    if await db.instances.find_one({"user_id": user["id"], "kind": "game", "test_machine": {"$ne": True},
                                    "status": {"$in": ["finding", "starting", "running"]}}, {"_id": 0, "id": 1}):
        raise HTTPException(409, "You already have a Gamezone session. End it before starting another.")
    row = gz_play.find_offer(data.offer_id)
    if not row:
        raise HTTPException(409, "That machine is no longer listed. Refresh the list and pick again.")
    if data.original_id:
        g_req = (await db.originals.find_one({"id": data.original_id}, {"_id": 0, "machine_req": 1}) or {}).get("machine_req")
        if not gzo.meets(row, g_req):
            raise HTTPException(409, f"That machine is below what this game needs ({gzo.describe(g_req)}). Pick another.")
    original = await originals_start(data.original_id, user, row["price"]) if data.original_id else {}
    session_id = f"gs-{uuid.uuid4().hex[:10]}"
    join_code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))
    now_iso = datetime.now(timezone.utc).isoformat()
    doc = {
        "id": session_id, "kind": "game", "provider": "vast", "join_code": join_code,
        "launcher": data.launcher, "offer_id": data.offer_id, "country": (data.country or row["country"]).upper(),
        "rental_id": None, "rental_title": f"{row['gpu']} gaming machine", "gpu": row["gpu"], "vram": f"{row['vram_gb']} GB",
        "location": row["location"], "user_id": user["id"], "renter_name": user.get("name", "User"),
        "renter_email": user.get("email"), "seller_id": "platform", "seller_name": "Vast.ai partner",
        "template_id": "gamezone-kiosk", "template_name": f"Gamezone ({gz_play.LAUNCHERS[data.launcher]})",
        "hourly_price": row["price"], "base_price": row["price"], "storage_price": 0.0,
        "status": "finding", "created_at": now_iso, "started_at": None,
        "total_runtime_seconds": 0, "cost_accumulated": 0.0,
        "logs": [f"[{now_iso[:19]}] Renting a {row['gpu']} in {row['location']} at ${row['price']:.2f}/h."],
        **original,
    }
    if original:
        doc["template_name"] = f"Gamezone Original: {original['original_title']}"
    await db.instances.insert_one(doc)
    if original.get("promo_reserved"):
        await db.original_promo_claims.insert_one({"id": f"pc-{uuid.uuid4().hex[:10]}", "original_id": original["original_id"],
                                                   "user_id": user["id"], "session_id": session_id, "at": now_iso})
    spawn(gamezone_play_worker(session_id))
    return _play_view(doc)


@api.get("/gamezone/play/current")
async def gamezone_play_current(user=Depends(current_user)):
    """The player's live session (or one that ended in the last 10 minutes), for the page to poll."""
    inst = await db.instances.find_one({"user_id": user["id"], "kind": "game", "provider": "vast"},
                                       {"_id": 0}, sort=[("created_at", -1)])
    if not inst:
        return {"session": None}
    view = _play_view(inst)
    if inst.get("status") == "running":
        left = await spendable_credits(user["id"])
        rate = float(inst.get("hourly_price") or 0) or 1
        view["credits_left"] = round(left, 2)
        view["minutes_left"] = max(0, int(left / rate * 60))
        if inst.get("promo_only"):  # an Original's free minutes, then the session ends
            used = _live_usage(inst, datetime.now(timezone.utc))[1]
            view["minutes_left"] = max(0, int((float(inst.get("promo_reserved") or 0) - used) / rate * 60))
        view["low_credit"] = view["minutes_left"] <= 10
        view.update(await credit_alert_for(user["id"]))
        view["idle_seconds_left"] = _idle_seconds_left(inst, datetime.now(timezone.utc))
    elif inst.get("status") == "terminated":
        ended = inst.get("terminated_at") or inst.get("created_at")
        if ended and (datetime.now(timezone.utc) - datetime.fromisoformat(ended)).total_seconds() > 600:
            return {"session": None}
    return {"session": view}



@api.get("/gamezone/play/history")
async def gamezone_play_history(user=Depends(current_user)):
    """The player's Gamezone sessions, newest first (up to 50), for the play site's "My sessions" page.
    `player_cost` is what the player paid (an Original's free minutes are left out); join codes only while running."""
    rows = await db.instances.find({"user_id": user["id"], "kind": "game", "test_machine": {"$ne": True}},
                                   {"_id": 0}).sort("created_at", -1).to_list(50)
    out = []
    for inst in rows:
        v = _play_view(inst)
        v.pop("logs", None)
        if inst.get("status") != "running":
            v["join_code"] = None
        v["player_cost"] = round(_player_live_cost(inst, v["cost"]), 4)
        out.append(v)
    return {"sessions": out}

async def credit_alert_for(user_id: str) -> dict:
    """Grace-period state of a renter's running instances ({} when there is none)."""
    now = datetime.now(timezone.utc)
    running = await db.instances.find({"user_id": user_id, "status": "running"}, {"_id": 0}).to_list(100)
    if not running:
        return {}
    return _grace_status(running, await spendable_credits(user_id), now)


@api.get("/credits/alert")
async def credits_alert(user=Depends(current_user)):
    """For the site-wide popup: is the renter in the zero-balance grace period?"""
    return await credit_alert_for(user["id"])


@api.get("/gamezone/sessions/{code}/status")
async def gamezone_session_status(code: str):
    """For PG Connect 0.1.9+ to show warnings over the stream. Only the session code is needed,
    and it reveals nothing beyond timers and the top-up amount."""
    code = _norm_code(code)
    inst = await db.instances.find_one({"join_code": code, "kind": "game"}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "unknown session code")
    out = {"status": inst.get("status"), "end_reason": inst.get("end_reason") if inst.get("status") == "terminated" else None}
    if inst.get("status") == "running" and not inst.get("test_machine"):  # test codes: no credit timers
        left = await spendable_credits(inst["user_id"])
        rate = float(inst.get("hourly_price") or 0) or 1
        out["minutes_left"] = max(0, int(left / rate * 60))
        out.update(await credit_alert_for(inst["user_id"]))
        out["low_credit"] = out["minutes_left"] <= GZ_LOW_CREDIT_MINUTES  # Arcadia 0.2.4+: popup over the stream
        out["topup_url"] = f"{PLAY_SITE}/credits"
    return out


@api.post("/gamezone/play/{session_id}/end")
async def gamezone_play_end(session_id: str, user=Depends(current_user)):
    inst = await db.instances.find_one({"id": session_id, "kind": "game", "user_id": user["id"]}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "Session not found")
    now = datetime.now(timezone.utc)
    if inst.get("status") in ("finding", "starting"):
        await finish_instance(inst, 0, 0.0, now.isoformat(), reason="ended by player before it was ready")
        await originals_release(inst)
    elif inst.get("status") == "running":
        secs, cost = _live_usage(inst, now)
        await finish_instance(inst, secs, cost, now.isoformat(), reason="ended by player")
    return {"session": _play_view(await db.instances.find_one({"id": session_id}, {"_id": 0}))}


async def gamezone_play_worker(session_id: str):
    """Rent the chosen VM (or the next nearest if it was taken), wait for the kiosk, then start billing."""
    inst = await db.instances.find_one({"id": session_id}, {"_id": 0})
    if not inst:
        return
    deadline, vid, machine_id = time.time() + gz_play.SETUP_TIMEOUT_S, None, None
    auth_fails = 0

    async def wanted():
        cur = await db.instances.find_one({"id": session_id}, {"_id": 0, "status": 1})
        return cur and cur.get("status") in ("finding", "starting")

    async def drop(v):
        try:
            await asyncio.to_thread(vast_market.destroy, v)
        except Exception as e:
            logger.warning(f"game {session_id}: couldn't destroy {v}; the reaper will: {e}")

    try:
        first = gz_play.find_offer(inst["offer_id"])
        listed = await asyncio.to_thread(gz_play.machines_near, inst["country"])
        req = None
        if inst.get("original_id"):  # backups must meet the game's approved minimum too
            req = (await db.originals.find_one({"id": inst["original_id"]}, {"_id": 0, "machine_req": 1}) or {}).get("machine_req")
        options = [first] + [r for r in listed["machines"] if r["offer_id"] != inst["offer_id"]
                             and r["price"] <= inst["hourly_price"] + 0.05 and gzo.meets(r, req)][:2]
        for row in [r for r in options if r]:
            if not await wanted():
                return
            try:
                vid = await asyncio.to_thread(gz_play.rent, row["offer_id"], f"pfy-{session_id}")
            except Exception:
                await _log(session_id, f"That {row['gpu']} was taken just now; trying the next nearest machine.")
                continue
            machine_id = row.get("machine_id")
            await _log(session_id, f"Rented a {row['gpu']} in {row['location']}. Setting it up (usually 5-10 minutes).",
                       status="starting", vast_instance_id=vid, gpu=row["gpu"], location=row["location"],
                       hourly_price=row["price"], base_price=row["price"], vast_machine_id=machine_id)
            break
        if not vid:
            raise RuntimeError("no machine could be rented")
        while time.time() < deadline:
            await asyncio.sleep(15)
            if not await wanted():
                await drop(vid)
                return
            try:
                st = await asyncio.to_thread(vast_market.status, vid)
            except Exception:
                continue
            msg = (st.get("status_msg") or "").lower()
            if st.get("actual_status") in ("exited", "offline") or "error" in msg:
                raise RuntimeError(f"the machine failed to start ({msg[:80]})")
            ep = gz_play.endpoints(st)
            if st.get("actual_status") != "running" or not ep:
                continue
            host, ssh_port, wg_port = ep
            try:
                ready = await asyncio.to_thread(gz_play.check_ready, host, ssh_port)
            except Exception as e:
                # 2026-11-21: this used to retry silently, so a bad server key looked like slow setup.
                if type(e).__name__ == "AuthenticationException":
                    auth_fails += 1
                    if auth_fails >= 20:  # ~5 minutes: this host never installed our SSH key (2026-11-22)
                        raise RuntimeError("the machine never accepted our SSH key")
                why = f"Can't reach the machine yet ({type(e).__name__}: {str(e)[:80]})"
                logger.warning(f"game {session_id}: readiness check failed: {why}")
                await db.instances.update_one({"id": session_id}, {"$set": {"setup_detail": why}})
                continue
            if not ready["ready"]:
                if ready["detail"]:
                    await db.instances.update_one({"id": session_id}, {"$set": {"setup_detail": ready["detail"]}})
                continue
            if inst.get("original_id"):  # unpack the game before billing starts
                await _log(session_id, f"Machine ready. Downloading {inst.get('original_title') or 'the game'} onto it.")
                g = await db.originals.find_one({"id": inst["original_id"]}, {"_id": 0}) or {}
                if inst.get("original_review"):  # admin test: the build in review (or the waiting update)
                    g = gzo.with_pending(g)
                build = (g.get("builds") or {}).get(inst.get("original_platform")) or {}
                url = generate_r2_presigned_download(build["key"], expires_in=7200, bucket=ORIGINALS_BUCKET) if build.get("key") else None
                try:
                    if not url:
                        raise RuntimeError("the game's build is missing")
                    deps = (g.get("dependencies") or {}).get(inst["original_platform"]) or []
                    await asyncio.to_thread(gz_play.prepare_original, host, ssh_port, url, inst["original_platform"], build["exe"], deps)
                except Exception as e:
                    raise OriginalSetupError(str(e)) from e
            cur = await db.instances.find_one({"id": session_id}, {"_id": 0, "hourly_price": 1})
            price = float(cur.get("hourly_price") or inst["hourly_price"])
            if st.get("dph_total"):  # Vast's real rate can differ from the listing; never below cost x markup
                price = max(price, vast_market.renter_price(float(st["dph_total"])))
            now_iso = datetime.now(timezone.utc).isoformat()
            res = await db.instances.update_one({"id": session_id, "status": "starting"}, {"$set": {
                "status": "running", "started_at": now_iso, "hourly_price": price, "base_price": price,
                "vm_host": host, "vm_ssh_port": ssh_port, "wg_port": wg_port, "wg_host_key": ready["host_key"],
                "setup_detail": None},
                "$push": {"logs": f"[{now_iso[:19]}] Ready at ${price:.2f}/h. Billing started. Open Arcadia to play."}})
            if getattr(res, "modified_count", 1) and inst.get("renter_email"):
                spawn(emailer.instance_started(inst["renter_email"], inst.get("renter_name", "there"),
                                               f"Gamezone {inst['gpu']}", price, session_id))
            return
        raise RuntimeError("setup took too long")
    except Exception as e:
        logger.warning(f"game {session_id} setup failed: {e}")
        if vid and machine_id and not isinstance(e, OriginalSetupError):
            await mark_bad_machine(machine_id, str(e)[:120])
        now_iso = datetime.now(timezone.utc).isoformat()
        await db.instances.update_one({"id": session_id, "status": {"$in": ["finding", "starting"]}}, {"$set": {
            "status": "terminated", "terminated_at": now_iso, "end_reason": "setup failed", "cost_accumulated": 0.0},
            "$push": {"logs": f"[{now_iso[:19]}] " + ("The game couldn't be set up on the machine. You haven't been charged."
                                                       if isinstance(e, OriginalSetupError) else
                                                       "We couldn't get a machine ready. You haven't been charged. Please try again.")}})
        await originals_release(inst)
        if vid:
            await drop(vid)


async def mark_bad_machine(machine_id, reason: str):
    """Leave a Vast host out of the Gamezone list after it failed a session's setup: 24 h, or 7 days
    if it failed before within 30 days (2026-11-22)."""
    now = time.time()
    doc = await db.gz_bad_machines.find_one({"machine_id": int(machine_id)}, {"_id": 0}) or {}
    recent = [t for t in doc.get("failures", []) if t > now - 30 * 86400] + [now]
    until = now + (7 * 86400 if len(recent) >= 2 else 86400)
    await db.gz_bad_machines.update_one({"machine_id": int(machine_id)}, {"$set": {
        "machine_id": int(machine_id), "failures": recent[-10:], "until": until, "reason": reason}}, upsert=True)
    gz_play.BAD_MACHINES[int(machine_id)] = until
    gz_play._lists.clear()  # drop cached lists that may still show it
    logger.warning(f"gamezone: leaving Vast machine {machine_id} out until {datetime.fromtimestamp(until, timezone.utc):%Y-%m-%d %H:%M} ({reason})")


async def load_bad_machines():
    try:
        async for d in db.gz_bad_machines.find({"until": {"$gt": time.time()}}, {"_id": 0}):
            gz_play.BAD_MACHINES[int(d["machine_id"])] = float(d["until"])
    except Exception as e:
        logger.warning(f"couldn't load the Gamezone bad-host list: {e}")


async def gamezone_session_limit():
    """End Vast game sessions after GZ_PLAY_SESSION_HOURS (called from the credit loop)."""
    now = datetime.now(timezone.utc)
    for inst in await db.instances.find({"kind": "game", "provider": "vast", "status": "running"}, {"_id": 0}).to_list(500):
        secs, cost = _live_usage(inst, now)
        if secs >= GZ_PLAY_SESSION_HOURS * 3600:
            await finish_instance(inst, secs, cost, now.isoformat(), reason=f"reached the {GZ_PLAY_SESSION_HOURS}-hour session limit")
            continue
        if inst.get("promo_only") and cost >= float(inst.get("promo_reserved") or 0):
            await finish_instance(inst, secs, cost, now.isoformat(), reason="the free play time ended")
            continue
        await gamezone_idle_check(inst, now)


GZ_IDLE_MINUTES = 10  # end a session after this long with nobody connected through PG Connect


async def gamezone_idle_check(inst: dict, now: datetime):
    """End a running game session nobody has been connected to for GZ_IDLE_MINUTES (never joined,
    or PG Connect was closed without ending the session), so it doesn't eat the player's credits."""
    if not (inst.get("vm_host") and inst.get("vm_ssh_port")):
        return
    connected = await asyncio.to_thread(gz_play.player_connected, inst["vm_host"], int(inst["vm_ssh_port"]))
    if connected is None:  # VM didn't answer: don't count it against the player
        return
    if connected:
        await db.instances.update_one({"id": inst["id"]}, {"$set": {"player_seen_at": now.isoformat()}})
        return
    since = datetime.fromisoformat(inst.get("player_seen_at") or inst.get("started_at") or now.isoformat())
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    if (now - since).total_seconds() >= GZ_IDLE_MINUTES * 60:
        secs, cost = _live_usage(inst, now)
        await finish_instance(inst, secs, cost, now.isoformat(),
                              reason=f"nobody was connected through Arcadia for {GZ_IDLE_MINUTES} minutes")


def _idle_seconds_left(inst: dict, now: datetime):
    """Seconds until the idle stop, or None while a player is connected."""
    seen = inst.get("player_seen_at")
    if seen and (now - datetime.fromisoformat(seen)).total_seconds() < 150:
        return None
    since = datetime.fromisoformat(seen or inst.get("started_at") or now.isoformat())
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    return max(0, int(GZ_IDLE_MINUTES * 60 - (now - since).total_seconds()))


# VMs that PG Connect's join flow can stream from: Vast rentals, and E2E Networks VMs made from the
# Gamezone E2E image (same layout: gamezone-wg-peer, /root/gamezone-secrets, wg0, the kiosk user).
GZ_STREAM_PROVIDERS = ("vast", "e2e")


# PG Connect's session API (contract in productify-connect docs/DESIGN.md). The session code is the
# only credential PG Connect has; pairing state lives in memory for 10 minutes.
GZ_LOW_CREDIT_MINUTES = 15
GZ_PAIRINGS = {}  # code -> {"pin", "pair_token", "session_id", "device_name", "at"}


class GzConnectInput(BaseModel):
    wireguard_public_key: str = Field("", max_length=64)
    client: dict = Field(default_factory=dict)


def _norm_code(code: str) -> str:
    code = code.strip().upper().replace("-", "")
    if not re.fullmatch(r"[A-Z0-9]{6,16}", code):
        raise HTTPException(404, "unknown session code")
    return code


@api.post("/gamezone/sessions/{code}/connect")
async def gamezone_connect(code: str, data: Optional[GzConnectInput] = None):
    """PG Connect's join call: registers its tunnel key on the VM and returns host, PIN and network."""
    code = _norm_code(code)
    inst = await db.instances.find_one({"join_code": code, "kind": "game"}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "unknown session code")
    if inst.get("status") in ("finding", "starting"):
        return JSONResponse(status_code=409, content={
            "detail": "Your gaming machine is still starting. Arcadia will keep trying.", "retry_after": 30})
    if inst.get("status") != "running":
        raise HTTPException(410, "This session has ended.")
    if inst.get("provider") not in GZ_STREAM_PROVIDERS:
        raise HTTPException(503, "Streaming from Productify Node machines isn't ready yet. Your session is running and you can stop it from the website.")
    data = data or GzConnectInput()
    try:
        await asyncio.to_thread(gz_play.add_peer, inst["vm_host"], inst["vm_ssh_port"], data.wireguard_public_key)
    except ValueError:
        raise HTTPException(400, "Arcadia didn't send a valid tunnel key. Update Arcadia and try again.")
    except Exception as e:
        logger.warning(f"game {inst['id']}: peer add failed: {e}")
        raise HTTPException(502, "Couldn't reach your gaming machine. Try again in a moment.")
    pin = f"{secrets.randbelow(10000):04d}"
    session_ref = f"gzs-{secrets.token_hex(6)}"
    pair_token = secrets.token_urlsafe(24)
    GZ_PAIRINGS[code] = {"pin": pin, "pair_token": pair_token, "session_id": session_ref,
                         "device_name": str((data.client or {}).get("device_name", ""))[:60], "at": time.time()}
    return {
        "session_id": session_ref,
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat(timespec="seconds"),
        "host": {"name": "Gamezone", "address": f"{gz_play.WG_NET}.1", "http_port": 47989},
        "pairing": {"mode": "pin", "pin": pin, "pair_token": pair_token},
        # name: what PG Connect up to 0.1.7 opens; choices: PG Connect 0.1.8+ lets the player pick and
        # switch between these inside the app (2026-11-22).
        "app": ({"name": gzo.APP_NAME, "choices": [gzo.APP_NAME]} if inst.get("original_id") else
                {"name": gz_play.LAUNCHERS.get(inst.get("launcher"), "Steam"), "choices": list(gz_play.LAUNCHERS.values())}),
        "network": gz_play.tunnel(inst["vm_host"], inst["wg_port"], inst["wg_host_key"]),
        # PG Connect 0.2.0's Session panel
        "machine": {"gpu": inst.get("gpu") or "", "location": inst.get("location") or "",
                    "hourly_price": float(inst.get("hourly_price") or 0)},
    }


class GzSessionCallInput(BaseModel):
    session_id: str = Field(max_length=40)
    pair_token: str = Field("", max_length=64)
    event: str = Field("", max_length=40)
    detail: str = Field("", max_length=300)


@api.post("/gamezone/sessions/{code}/pairing")
async def gamezone_pairing(code: str, data: GzSessionCallInput):
    code = _norm_code(code)
    p = GZ_PAIRINGS.get(code)
    if not p or p["session_id"] != data.session_id or time.time() - p["at"] > 600:
        raise HTTPException(404, "unknown session")
    if not secrets.compare_digest(data.pair_token, p["pair_token"]):
        raise HTTPException(403, "bad pair token")
    inst = await db.instances.find_one({"join_code": code, "kind": "game", "status": "running"}, {"_id": 0})
    if not inst or inst.get("provider") not in GZ_STREAM_PROVIDERS:
        raise HTTPException(410, "This session has ended.")
    spawn(asyncio.to_thread(gz_play.submit_pin, inst["vm_host"], inst["vm_ssh_port"], p["pin"], p["device_name"]))
    return JSONResponse(status_code=202, content={"status": "submitting"})


@api.post("/gamezone/sessions/{code}/events")
async def gamezone_events(code: str, data: GzSessionCallInput):
    code = _norm_code(code)
    p = GZ_PAIRINGS.get(code)
    if not p or p["session_id"] != data.session_id:
        raise HTTPException(404, "unknown session")
    logger.info(f"gamezone session event {data.event!r} {data.detail[:120]}")
    return JSONResponse(status_code=202, content={"status": "ok"})


# ---------- Arcadia sign-in and telemetry (2026-12-07) ----------
# Arcadia asks players to sign in with their Productify account. Email/password uses /auth/login; Google
# (and any signed-in browser) uses a hand-off: Arcadia opens play.../arcadia-signin?state=S, the page calls
# /auth/app-code and redirects to productify://signin?code=C&state=S, and Arcadia swaps the one-time code
# for a token at /auth/app-token. Codes live 5 minutes, work once and are stored only as a hash.
PLAY_SITE = os.environ.get("PLAY_SITE_URL", "https://play.productifynow.com").rstrip("/")
APP_CODE_TTL = 300
APP_TOKEN_RATE: dict = {}  # ip -> [timestamps]


class AppCodeInput(BaseModel):
    state: str = Field(min_length=16, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


class AppTokenInput(BaseModel):
    code: str = Field(min_length=16, max_length=64)
    state: str = Field(min_length=16, max_length=64)


@api.post("/auth/app-code")
async def auth_app_code(data: AppCodeInput, user=Depends(current_user)):
    code = secrets.token_urlsafe(24)
    await db.app_signin_codes.insert_one({
        "hash": hashlib.sha256(code.encode()).hexdigest(), "state": data.state, "user_id": user["id"],
        "expires": time.time() + APP_CODE_TTL, "used": False, "created": datetime.now(timezone.utc)})
    return {"code": code, "redirect": f"productify://signin?code={code}&state={data.state}"}


@api.post("/auth/app-token")
async def auth_app_token(data: AppTokenInput, request: Request):
    ip = request.client.host if request.client else "?"
    now = time.time()
    hits = [t for t in APP_TOKEN_RATE.get(ip, []) if now - t < 600]
    if len(hits) >= 20:
        raise HTTPException(429, "Too many sign-in attempts. Wait a few minutes.")
    APP_TOKEN_RATE[ip] = hits + [now]
    h = hashlib.sha256(data.code.encode()).hexdigest()
    res = await db.app_signin_codes.update_one({"hash": h, "used": False}, {"$set": {"used": True}})
    row = await db.app_signin_codes.find_one({"hash": h}, {"_id": 0})
    if not getattr(res, "modified_count", 0) or not row or row["expires"] < now \
            or not secrets.compare_digest(row["state"], data.state):
        raise HTTPException(400, "That sign-in link has expired. Sign in again from Arcadia.")
    u = await db.users.find_one({"id": row["user_id"]}, {"_id": 0})
    if not u or u.get("banned"):
        raise HTTPException(403, "This account can't sign in.")
    return {"user": public_user(u), "token": jwt_token(u)}


# Telemetry: compact stream samples from Arcadia while a player streams. No keystrokes or screen content,
# only counters (see the privacy policy). One sample per 20 s per session, at most 2,000 per session.
GZ_TELEMETRY_EVERY = 20
GZ_TELEMETRY_MAX = 2000
GZ_TELEMETRY_BYTES = 4096
GZ_TELEMETRY_LAST: dict = {}  # instance id -> time of the last accepted sample


class GzTelemetryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str = Field("", max_length=40)
    runtime_s: int = Field(0, ge=0, le=7 * 86400)
    idle_s: int = Field(0, ge=0, le=7 * 86400)          # seconds since the last keyboard/mouse/controller input
    fps: Optional[float] = Field(None, ge=0, le=1000)
    bitrate_kbps: Optional[float] = Field(None, ge=0, le=1_000_000)
    rtt_ms: Optional[float] = Field(None, ge=0, le=60_000)
    rtt_var_ms: Optional[float] = Field(None, ge=0, le=60_000)
    decode_ms: Optional[float] = Field(None, ge=0, le=10_000)
    net_drop_pct: Optional[float] = Field(None, ge=0, le=100)
    jitter_drop_pct: Optional[float] = Field(None, ge=0, le=100)
    decoder: str = Field("", max_length=40)
    codec: str = Field("", max_length=20)
    resolution: str = Field("", max_length=20)
    app_version: str = Field("", max_length=20)
    os: str = Field("", max_length=80)


@api.post("/gamezone/sessions/{code}/telemetry")
async def gamezone_telemetry(code: str, data: GzTelemetryInput, request: Request, user=Depends(current_user)):
    if int(request.headers.get("content-length") or 0) > GZ_TELEMETRY_BYTES:
        raise HTTPException(413, "Telemetry sample too large.")
    code = _norm_code(code)
    inst = await db.instances.find_one({"join_code": code, "kind": "game"}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "unknown session code")
    if inst.get("user_id") != user["id"] and user.get("role") not in ("admin", "sub-admin"):
        raise HTTPException(403, "This session belongs to another account.")
    now = time.time()
    if now - GZ_TELEMETRY_LAST.get(inst["id"], 0) < GZ_TELEMETRY_EVERY - 2:
        raise HTTPException(429, "Too many samples.")
    if int(inst.get("telemetry_count") or 0) >= GZ_TELEMETRY_MAX:
        return JSONResponse(status_code=202, content={"status": "full"})
    GZ_TELEMETRY_LAST[inst["id"]] = now
    sample = {k: v for k, v in data.model_dump().items() if v not in (None, "")}
    sample["at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    await db.gz_telemetry.insert_one({"instance_id": inst["id"], "user_id": user["id"], **sample,
                                      "created": datetime.now(timezone.utc)})
    await db.instances.update_one({"id": inst["id"]}, {"$set": {"telemetry_last": sample}, "$inc": {"telemetry_count": 1}})
    return JSONResponse(status_code=202, content={"status": "ok", "every": GZ_TELEMETRY_EVERY})


@api.get("/admin/gamezone/telemetry")
async def admin_gz_telemetry_sessions(user=Depends(current_user)):
    """Recent Gamezone sessions that sent Arcadia telemetry, newest first, with their latest sample."""
    require_admin(user)
    rows = await db.instances.find({"kind": "game", "telemetry_count": {"$gt": 0}}, {"_id": 0}).to_list(500)
    rows.sort(key=lambda r: (r.get("telemetry_last") or {}).get("at", ""), reverse=True)
    return [{"id": r["id"], "join_code": r.get("join_code"), "status": r.get("status"), "user_id": r.get("user_id"),
             "renter_name": r.get("renter_name", ""), "gpu": r.get("gpu", ""), "location": r.get("location", ""),
             "test_machine": bool(r.get("test_machine")), "samples": r.get("telemetry_count", 0),
             "last": r.get("telemetry_last") or {}} for r in rows[:50]]


@api.get("/admin/gamezone/telemetry/{instance_id}")
async def admin_gz_telemetry_samples(instance_id: str, user=Depends(current_user)):
    require_admin(user)
    rows = await db.gz_telemetry.find({"instance_id": instance_id}, {"_id": 0, "created": 0}).to_list(GZ_TELEMETRY_MAX)
    rows.sort(key=lambda r: r.get("at", ""))
    return rows

# ---------- Gamezone Originals (2026-12-03) ----------
# Indie games uploaded by developers, reviewed by an admin, rated with likes/dislikes and played through
# a normal Gamezone session. Rules and money split: gamezone/originals.py.
class OriginalInput(BaseModel):
    title: str = Field(min_length=2, max_length=60)
    tagline: str = Field("", max_length=120)
    description: str = Field("", max_length=4000)
    genre: str = Field("", max_length=40)
    tags: List[str] = Field(default_factory=list, max_length=8)


class OriginalUploadInput(BaseModel):
    kind: str = Field(pattern="^(windows|linux|cover|screenshot)$")
    filename: str = Field(max_length=200)
    size: int = Field(ge=1)
    content_type: str = Field("", max_length=60)


class OriginalFileInput(BaseModel):
    kind: str = Field(pattern="^(windows|linux|cover|screenshot)$")
    key: str = Field(max_length=200)
    exe: str = Field("", max_length=300)


class OriginalVoteInput(BaseModel):
    value: int = Field(ge=-1, le=1)  # 1 like, -1 dislike, 0 take the vote back


class OriginalPromoInput(BaseModel):
    minutes: int = Field(ge=0, le=30)  # 0 = off


class OriginalAmountInput(BaseModel):
    amount: float = Field(gt=0, le=1000)


class OriginalMonetizeInput(BaseModel):
    price: float = Field(ge=0, le=gzo.MAX_PRICE)


class OriginalReviewInput(BaseModel):
    action: str = Field(pattern="^(approve|reject|remove)$")
    notes: str = Field("", max_length=1000)
    # The minimum system the admin approves after testing (default: what the developer asked for).
    machine_req: Optional[dict] = None
    # 2026-12-05: what the admin checked in a test session; publishing needs every item.
    checklist: Optional[dict] = None


class OriginalDepsInput(BaseModel):
    windows: List[str] = Field(default_factory=list, max_length=20)
    linux: List[str] = Field(default_factory=list, max_length=20)


class OriginalPartsInput(BaseModel):
    key: str = Field(max_length=200)
    upload_id: str = Field(max_length=300)
    numbers: List[int] = Field(default_factory=list, max_length=100)


class OriginalCompleteInput(BaseModel):
    key: str = Field(max_length=200)
    upload_id: str = Field(max_length=300)
    parts: List[dict] = Field(default_factory=list, max_length=10000)


class OriginalRequirementsInput(BaseModel):
    gpu_tier: str = Field("rtx3060", max_length=20)
    vram_gb: int = 0
    ram_gb: int = 16
    cpu_cores: int = 4
    disk_gb: int = 20


class OriginalReportInput(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class OriginalSettingsInput(BaseModel):
    play_share_pct: float = Field(ge=0, le=50)


class OriginalSetupError(Exception):
    """The game failed to unpack on the VM: the player isn't charged and the machine isn't to blame."""


def _media_name(key: Optional[str]) -> Optional[str]:
    return key.rsplit("/", 1)[-1] if key else None


def _original_public(g: dict, creator: Optional[dict] = None) -> dict:
    out = {k: g.get(k) for k in ("id", "slug", "title", "tagline", "description", "genre", "tags", "developer_name",
                                 "promo_minutes", "monetized", "status", "approved_at")}
    out["likes"], out["dislikes"] = int(g.get("likes") or 0), int(g.get("dislikes") or 0)
    out["price"] = float(g.get("price") or 0)  # a paid game sells from day one (90% to the developer)
    out["platforms"] = [p for p in gzo.PLATFORMS if (g.get("builds") or {}).get(p)]
    out["cover"] = _media_name(g.get("cover_key"))
    out["screenshots"] = [_media_name(k) for k in g.get("screenshot_keys") or []]
    out["play_hours"] = round(float(g.get("play_seconds") or 0) / 3600, 1)
    out["plays"] = int(g.get("plays") or 0)
    out["promo_active"] = bool(g.get("promo_minutes")) and float(g.get("promo_balance") or 0) >= 0.05
    out["machine_req"] = g.get("machine_req")
    out["runs_on"] = gzo.describe(g.get("machine_req"))
    if creator:  # the public name on the creator page replaces the account's name
        out["developer_name"], out["creator"] = creator["name"], creator["slug"]
    return out


def _original_owner_view(g: dict) -> dict:
    live = g
    g = gzo.with_pending(g)
    out = _original_public(g)
    out.update({k: g.get(k) for k in ("review_notes", "created_at", "updated_at", "submitted_at", "update_status", "imports")})
    out["has_update"] = bool(live.get("pending"))
    out["requirements"] = g.get("requirements")
    out["dependencies"] = g.get("dependencies") or {}
    gh = dict(g.get("github") or {})
    out["github"] = gh or None
    out["promo_balance"] = gzo.money(g.get("promo_balance"))
    out["play_seconds"] = int(g.get("play_seconds") or 0)
    out["can_monetize"] = gzo.can_monetize(g.get("play_seconds"))
    out["hours_to_monetize"] = max(0.0, round(gzo.MONETIZE_HOURS - float(g.get("play_seconds") or 0) / 3600, 1))
    out["set_price"] = float(g.get("price") or 0)
    out["builds"] = {p: {k: b.get(k) for k in ("exe", "size", "uploaded_at", "scan", "programs", "kind", "list_error")}
                     for p, b in (g.get("builds") or {}).items() if b}
    return out


async def _originals_settings() -> dict:
    s = await db.originals_settings.find_one({"id": "main"}, {"_id": 0}) or {}
    return {"play_share_pct": float(s.get("play_share_pct", gzo.DEFAULT_PLAY_SHARE * 100))}


async def _my_original(original_id: str, user: dict) -> dict:
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    if not g or (g.get("developer_id") != user["id"] and user.get("role") not in ["admin", "sub-admin"]):
        raise HTTPException(404, "Game not found")
    return g


async def _ledger(developer_id: str, original_id: str, kind: str, amount: float, **extra):
    await db.originals_ledger.insert_one({
        "id": f"ol-{uuid.uuid4().hex[:12]}", "developer_id": developer_id, "original_id": original_id,
        "type": kind, "amount": gzo.money(amount), "at": datetime.now(timezone.utc).isoformat(), **extra})


async def _has_played(original_id: str, user_id: str) -> bool:
    return bool(await db.instances.find_one({"original_id": original_id, "user_id": user_id, "started_at": {"$ne": None}},
                                            {"_id": 0, "id": 1})
                or await db.original_purchases.find_one({"original_id": original_id, "user_id": user_id}, {"_id": 0, "id": 1}))


async def _owns_original(g: dict, user_id: str) -> bool:
    if g.get("developer_id") == user_id or float(g.get("price") or 0) <= 0:
        return True
    return bool(await db.original_purchases.find_one({"original_id": g["id"], "user_id": user_id}, {"_id": 0, "id": 1}))


def _top_score(g: dict) -> float:
    likes, dislikes = int(g.get("likes") or 0), int(g.get("dislikes") or 0)
    return (likes + 1) / (likes + dislikes + 2)  # 2 likes out of 2 doesn't beat 200 out of 210


@api.get("/originals")
async def originals_list(sort: str = "top", q: str = ""):
    games = await db.originals.find({"status": "approved"}, {"_id": 0}).to_list(500)
    if q.strip():
        needle = q.strip().lower()
        games = [g for g in games if needle in " ".join([g.get("title", ""), g.get("genre", ""), *(g.get("tags") or [])]).lower()]
    if sort == "new":
        games.sort(key=lambda g: g.get("approved_at") or "", reverse=True)
    elif sort == "played":
        games.sort(key=lambda g: float(g.get("play_seconds") or 0), reverse=True)
    else:
        games.sort(key=_top_score, reverse=True)
    creators = await _creators_of(games)
    featured = (await db.originals_settings.find_one({"id": "main"}, {"_id": 0}) or {}).get("featured_id")
    return {"games": [_original_public(g, creators.get(g.get("developer_id"))) for g in games],
            "featured": featured if any(g["id"] == featured for g in games) else None}


# ---- Creator pages (2027-01-01): every developer with a live game has a public page (/originals/creators/<slug>).
# It starts with the name their games already show; each change they send waits for an admin.

CREATOR_FIELDS = ("name", "bio", "links", "color", "banner", "avatar_key", "banner_key", "pin")


class CreatorPageInput(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    bio: str = Field("", max_length=180)
    links: List[str] = Field(default_factory=list, max_length=2)
    color: str = Field(pattern="^#[0-9a-f]{6}$")
    banner: str = Field(max_length=40)  # a pattern, "picture" or "game:<id>"
    avatar_key: Optional[str] = Field(None, max_length=200)
    banner_key: Optional[str] = Field(None, max_length=200)
    pin: Optional[str] = Field(None, max_length=40)


class CreatorUploadInput(BaseModel):
    size: int = Field(gt=0)
    content_type: str = Field(max_length=60)


class CreatorReviewInput(BaseModel):
    action: str = Field(pattern="^(approve|reject)$")
    notes: str = Field("", max_length=500)
    submitted_at: str = Field(max_length=40)  # the version the admin looked at


class OriginalFeaturedInput(BaseModel):
    original_id: Optional[str] = Field(None, max_length=40)  # None: pick the best rated by itself


async def _creator_for(user_id: str, name: str) -> dict:
    c = await db.original_creators.find_one({"user_id": user_id}, {"_id": 0})
    if c:
        return c
    name = " ".join((name or "").split())[:40] or "Developer"
    color, banner = gzo.creator_look(user_id)
    base = slug = gzo.slugify(name)
    for n in range(2, 200):
        if not await db.original_creators.find_one({"slug": slug}, {"_id": 0, "id": 1}):
            doc = {"id": f"cr-{uuid.uuid4().hex[:12]}", "user_id": user_id, "slug": slug, "name": name, "bio": "", "links": [],
                   "color": color, "banner": banner, "avatar_key": None, "banner_key": None, "pin": None, "pending": None,
                   "pending_status": None, "created_at": datetime.now(timezone.utc).isoformat()}
            try:
                await db.original_creators.insert_one(dict(doc))
                return doc
            except DuplicateKeyError:  # two requests at once: theirs may be this user's page, or just the same slug
                c = await db.original_creators.find_one({"user_id": user_id}, {"_id": 0})
                if c:
                    return c
        slug = f"{base}-{n}"
    raise HTTPException(503, "Couldn't create the creator page. Try again.")


async def _creators_of(games: list) -> dict:
    """user id -> creator page, for the developers of these games."""
    names = {g["developer_id"]: g.get("developer_name") for g in games if g.get("developer_id")}
    found = await db.original_creators.find({"user_id": {"$in": list(names)}}, {"_id": 0}).to_list(1000)
    out = {c["user_id"]: c for c in found}
    for uid, name in names.items():
        if uid not in out:
            out[uid] = await _creator_for(uid, name)
    return out


def _creator_look(c: dict, games: list) -> dict:
    """What a page shows. A banner or a pick that points at a game that isn't live any more is dropped."""
    live = {g["id"]: g for g in games if g.get("status") == "approved"}
    banner = c.get("banner") or "stars"
    if banner.startswith("game:") and not (live.get(banner[5:]) or {}).get("cover_key") or banner == "picture" and not c.get("banner_key"):
        banner = "stars"
    return {"name": c["name"], "bio": c.get("bio") or "", "links": c.get("links") or [], "color": c["color"], "banner": banner,
            "avatar": _media_name(c.get("avatar_key")), "banner_image": _media_name(c.get("banner_key")) if banner == "picture" else None,
            "pin": c.get("pin") if c.get("pin") in live else None}


def _creator_public(c: dict, games: list) -> dict:
    live = [g for g in games if g.get("status") == "approved"]
    likes, dislikes = (sum(int(g.get(k) or 0) for g in live) for k in ("likes", "dislikes"))
    return {"id": c["id"], "slug": c["slug"], **_creator_look(c, live), "games": [_original_public(g, c) for g in live],
            "play_hours": round(sum(float(g.get("play_seconds") or 0) for g in live) / 3600, 1),
            "liked": round(100 * likes / (likes + dislikes)) if likes + dislikes else None,
            "since": min((g.get("approved_at") or "" for g in live), default="") or None}


@api.get("/originals/creators")
async def originals_creators():
    games = await db.originals.find({"status": "approved"}, {"_id": 0}).to_list(500)
    creators = await _creators_of(games)
    rows = [_creator_public(c, [g for g in games if g.get("developer_id") == uid]) for uid, c in creators.items()]
    return {"creators": sorted(rows, key=lambda c: (-len(c["games"]), -c["play_hours"], c["name"].lower()))}


@api.get("/originals/creators/{slug}")
async def originals_creator(slug: str):
    c = await db.original_creators.find_one({"slug": slug}, {"_id": 0})
    games = await db.originals.find({"developer_id": c["user_id"], "status": "approved"}, {"_id": 0}).to_list(200) if c else []
    if not games:
        raise HTTPException(404, "Creator not found")
    return {"creator": _creator_public(c, sorted(games, key=lambda g: g.get("approved_at") or "", reverse=True))}


@api.get("/originals/creators/{creator_id}/media/{name}")
async def originals_creator_media(creator_id: str, name: str):
    if not re.fullmatch(r"[a-f0-9]{16}\.(jpg|png|webp)", name):
        raise HTTPException(404, "Not found")
    c = await db.original_creators.find_one({"id": creator_id}, {"_id": 0}) or {}
    p = c.get("pending") or {}
    key = next((k for k in (c.get("avatar_key"), c.get("banner_key"), p.get("avatar_key"), p.get("banner_key")) if k and k.endswith("/" + name)), None)
    url = generate_r2_presigned_download(key, expires_in=3600, bucket=ORIGINALS_BUCKET) if key else None
    if not url:
        raise HTTPException(404, "Not found")
    return RedirectResponse(url, status_code=302, headers={"Cache-Control": "public, max-age=1800"})


async def _my_creator(user: dict) -> tuple:
    games = await db.originals.find({"developer_id": user["id"]}, {"_id": 0}).to_list(200)
    games = [g for g in games if g.get("status") != "removed"]
    return (await _creator_for(user["id"], games[0].get("developer_name") or user.get("name")) if games else None), games


def _creator_owner_view(c: Optional[dict], games: list) -> dict:
    if not c:
        return {"page": None}
    edit = {**{k: c.get(k) for k in CREATOR_FIELDS}, **(c.get("pending") or {})}
    return {"page": {"id": c["id"], "slug": c["slug"], "live": any(g.get("status") == "approved" for g in games),
                     "edit": edit, "pending_status": c.get("pending_status"), "review_notes": c.get("review_notes") or ""},
            "public": _creator_public(c, games)}


@api.get("/originals/studio/page")
async def originals_my_page(user=Depends(current_user)):
    return _creator_owner_view(*await _my_creator(user))


@api.post("/originals/studio/page/upload")
async def originals_page_upload(data: CreatorUploadInput, user=Depends(current_user)):
    c, _ = await _my_creator(user)
    if not c:
        raise HTTPException(409, "Add a game first. Then you can set up your creator page.")
    ext = gzo.IMAGE_TYPES.get(data.content_type)
    if not ext:
        raise HTTPException(400, "Images must be JPG, PNG or WebP.")
    if data.size > gzo.MAX_IMAGE_BYTES:
        raise HTTPException(413, f"Images can be up to {gzo.MAX_IMAGE_BYTES // 1024 ** 2} MB.")
    key = f"originals/creators/{c['id']}/{uuid.uuid4().hex[:16]}.{ext}"
    url = generate_r2_presigned_upload(key, data.content_type, expires_in=3600, bucket=ORIGINALS_BUCKET)
    if not url:
        raise HTTPException(503, "Uploads aren't available right now. Try again later.")
    return {"upload_url": url, "key": key, "content_type": data.content_type}


@api.put("/originals/studio/page")
async def originals_page_send(data: CreatorPageInput, user=Depends(current_user)):
    """Send a new version of the page for approval. Players keep seeing the current one meanwhile."""
    c, games = await _my_creator(user)
    if not c:
        raise HTTPException(409, "Add a game first. Then you can set up your creator page.")
    new = data.model_dump()
    new["name"], new["bio"] = " ".join(data.name.split()), data.bio.strip()
    if len(new["name"]) < 2:
        raise HTTPException(400, "Your page needs a name.")
    try:
        new["links"] = [gzo.clean_link(x) for x in data.links if x.strip()]
    except ValueError as e:
        raise HTTPException(400, str(e))
    live = {g["id"]: g for g in games if g.get("status") == "approved"}
    if new["pin"] and new["pin"] not in live:
        raise HTTPException(400, "Your pick must be one of your live games.")
    if data.banner.startswith("game:"):
        if not (live.get(data.banner[5:]) or {}).get("cover_key"):
            raise HTTPException(400, "That banner must come from one of your live games.")
    elif data.banner not in (*gzo.CREATOR_PATTERNS, "picture"):
        raise HTTPException(400, "Choose a banner from the list.")
    if data.banner == "picture" and not data.banner_key:
        raise HTTPException(400, "Upload a banner picture first.")
    known = {c.get("avatar_key"), c.get("banner_key"), *((c.get("pending") or {}).get(k) for k in ("avatar_key", "banner_key"))}
    for k in ("avatar_key", "banner_key"):
        key = new[k] = new[k] or None
        if not key or key in known:
            continue
        if not re.fullmatch(rf"originals/creators/{re.escape(c['id'])}/[a-f0-9]{{16}}\.(jpg|png|webp)", key):
            raise HTTPException(400, "That picture doesn't belong to this page.")
        try:
            size = await asyncio.to_thread(_r2_size, key)
        except Exception:
            raise HTTPException(409, "The picture hasn't arrived yet. Upload it again.")
        if size > gzo.MAX_IMAGE_BYTES:
            raise HTTPException(413, f"Images can be up to {gzo.MAX_IMAGE_BYTES // 1024 ** 2} MB.")
    await db.original_creators.update_one({"id": c["id"]}, {"$set": {
        "pending": new, "pending_status": "waiting", "submitted_at": datetime.now(timezone.utc).isoformat(), "review_notes": ""}})
    return _creator_owner_view(*await _my_creator(user))


@api.post("/originals/studio/page/withdraw")
async def originals_page_withdraw(user=Depends(current_user)):
    c, games = await _my_creator(user)
    if c and c.get("pending_status") == "waiting":
        await db.original_creators.update_one({"id": c["id"], "pending_status": "waiting"}, {"$set": {"pending_status": "draft"}})
        c, games = await _my_creator(user)
    return _creator_owner_view(c, games)


@api.get("/admin/original-pages")
async def admin_creator_pages(user=Depends(current_user)):
    require_admin(user)
    out = []
    for c in await db.original_creators.find({"pending_status": "waiting"}, {"_id": 0}).sort("submitted_at", 1).to_list(100):
        games = await db.originals.find({"developer_id": c["user_id"], "status": "approved"}, {"_id": 0}).to_list(200)
        out.append({"id": c["id"], "slug": c["slug"], "submitted_at": c["submitted_at"], "public": _creator_public(c, games),
                    "next": _creator_public({**c, **c["pending"]}, games)})
    return {"pages": out}


@api.post("/admin/original-pages/{creator_id}/review")
async def admin_creator_review(creator_id: str, data: CreatorReviewInput, user=Depends(current_user)):
    require_admin(user)
    if data.action == "reject" and len(data.notes.strip()) < 3:
        raise HTTPException(400, "Say what to change, so the creator knows.")
    c = await db.original_creators.find_one({"id": creator_id}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Creator not found")
    # Only the version the admin saw: if the creator sent another one or took it back meanwhile, nothing changes.
    stale = HTTPException(409, "The creator changed this page after you opened it. Reload to see the newest version.")
    if c.get("submitted_at") != data.submitted_at:
        raise stale
    fields = {"reviewed_by": user["id"], "reviewed_at": datetime.now(timezone.utc).isoformat()}
    if data.action == "approve":
        fields.update({**(c.get("pending") or {}), "pending": None, "pending_status": None, "review_notes": ""})
    else:
        fields.update({"pending_status": "returned", "review_notes": data.notes.strip()})
    res = await db.original_creators.update_one(
        {"id": creator_id, "pending_status": "waiting", "submitted_at": data.submitted_at}, {"$set": fields})
    if not res.modified_count:
        raise stale
    return {"ok": True, "slug": c["slug"]}


@api.put("/admin/originals/featured")
async def admin_originals_featured(data: OriginalFeaturedInput, user=Depends(current_user)):
    """The large game at the top of Discover."""
    require_admin(user)
    if data.original_id and not await db.originals.find_one({"id": data.original_id, "status": "approved"}, {"_id": 0, "id": 1}):
        raise HTTPException(404, "That game isn't live.")
    await db.originals_settings.update_one({"id": "main"}, {"$set": {"id": "main", "featured_id": data.original_id}}, upsert=True)
    return {"featured": data.original_id}


@api.get("/originals/studio/mine")
async def originals_mine(user=Depends(current_user)):
    games = await db.originals.find({"developer_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    settings = await _originals_settings()
    return {"games": [_original_owner_view(g) for g in games], "settings": settings,
            "rules": {"promo_minutes": list(gzo.PROMO_MINUTES), "monetize_hours": gzo.MONETIZE_HOURS,
                      "gpu_tiers": [{"id": k, "label": label} for k, _, label in gzo.GPU_TIERS], "max_disk_gb": gzo.MAX_DISK_GB,
                      "win_deps": gzo.WIN_DEPS, "linux_deps": gzo.LINUX_DEPS,
                      "play_share_pct": settings["play_share_pct"],
                      "sale_dev_share_pct": round(gzo.SALE_DEV_SHARE * 100), "max_build_gb": gzo.MAX_BUILD_BYTES // 1024 ** 3,
                      "max_screenshots": gzo.MAX_SCREENSHOTS}}


@api.get("/originals/studio/earnings")
async def originals_earnings(user=Depends(current_user)):
    rows = await db.originals_ledger.find({"developer_id": user["id"]}, {"_id": 0}).sort("at", -1).to_list(500)
    earned = sum(r["amount"] for r in rows if r["type"] in ("sale", "play_share"))
    return {"entries": rows[:200], "earned": gzo.money(earned), "payouts": "held",
            "note": "Earnings are recorded now and paid out once payouts open, after our legal and payment review."}


@api.get("/originals/{slug}")
async def originals_detail(slug: str, user=Depends(optional_user)):
    g = await db.originals.find_one({"slug": slug}, {"_id": 0}) or await db.originals.find_one({"id": slug}, {"_id": 0})
    is_dev = bool(user and g and g.get("developer_id") == user["id"])
    is_admin = bool(user and user.get("role") in ["admin", "sub-admin"])
    if not g or (g.get("status") != "approved" and not (is_dev or is_admin)):
        raise HTTPException(404, "Game not found")
    viewer = {"signed_in": bool(user), "is_developer": is_dev}
    if user:
        vote = await db.original_votes.find_one({"original_id": g["id"], "user_id": user["id"]}, {"_id": 0})
        viewer.update({
            "vote": (vote or {}).get("value", 0),
            "can_vote": not is_dev and await _has_played(g["id"], user["id"]),
            "owned": await _owns_original(g, user["id"]),
            "promo_claimed": bool(await db.original_promo_claims.find_one({"original_id": g["id"], "user_id": user["id"]}, {"_id": 0, "id": 1})),
        })
    creator = (await _creators_of([g])).get(g.get("developer_id")) if g.get("status") == "approved" else None
    if is_admin:
        viewer["featured"] = (await db.originals_settings.find_one({"id": "main"}, {"_id": 0}) or {}).get("featured_id") == g["id"]
    return {"game": _original_public(g, creator), "viewer": viewer}


@api.get("/originals/{original_id}/media/{name}")
async def originals_media(original_id: str, name: str):
    """Covers and screenshots: a redirect to a short-lived link to the file in R2."""
    if not re.fullmatch(r"[a-f0-9]{16}\.(jpg|png|webp)", name):
        raise HTTPException(404, "Not found")
    g = await db.originals.find_one({"id": original_id}, {"_id": 0, "cover_key": 1, "screenshot_keys": 1, "pending": 1}) or {}
    p = g.get("pending") or {}
    keys = [g.get("cover_key"), *(g.get("screenshot_keys") or []), p.get("cover_key"), *(p.get("screenshot_keys") or [])]
    key = next((k for k in keys if k and k.endswith("/" + name)), None)
    url = generate_r2_presigned_download(key, expires_in=3600, bucket=ORIGINALS_BUCKET) if key else None
    if not url:
        raise HTTPException(404, "Not found")
    return RedirectResponse(url, status_code=302, headers={"Cache-Control": "public, max-age=1800"})


@api.post("/originals")
async def originals_create(data: OriginalInput, user=Depends(current_user)):
    if not user.get("email_verified") and "password_hash" in user:
        raise HTTPException(403, "Verify your email before you upload a game.")
    if await db.originals.count_documents({"developer_id": user["id"], "status": {"$in": ["draft", "pending_review"]}}) >= 5:
        raise HTTPException(429, "You have 5 games waiting already. Finish or submit those first.")
    base = gzo.slugify(data.title)
    slug, n = (f"{base}-game" if base in gzo.RESERVED_SLUGS else base), 2
    while await db.originals.find_one({"slug": slug}, {"_id": 0, "id": 1}):
        slug, n = f"{base}-{n}", n + 1
    now_iso = datetime.now(timezone.utc).isoformat()
    doc = {"id": f"og-{uuid.uuid4().hex[:10]}", "slug": slug, "title": data.title.strip(), "tagline": data.tagline.strip(),
           "description": data.description.strip(), "genre": data.genre.strip(),
           "tags": [t.strip()[:24] for t in data.tags if t.strip()][:8],
           "developer_id": user["id"], "developer_name": user.get("name") or "Developer",
           "status": "draft", "builds": {}, "cover_key": None, "screenshot_keys": [],
           "likes": 0, "dislikes": 0, "play_seconds": 0, "plays": 0, "promo_minutes": 0, "promo_balance": 0.0,
           "monetized": False, "price": 0.0, "created_at": now_iso, "updated_at": now_iso}
    await db.originals.insert_one(doc)
    return {"game": _original_owner_view(doc)}


async def _changed(g: dict, fields: dict) -> dict:
    """Save a developer's change. On a live game it waits as an update (the live version stays
    playable) until the developer submits it and an admin approves it. A game in review or rejected
    goes back to draft."""
    if g.get("status") == "removed":
        raise HTTPException(409, "This game was removed by Productify.")
    now_iso = datetime.now(timezone.utc).isoformat()
    if g.get("status") == "approved":
        pending = {**(g.get("pending") or {}), **{gzo.pending_key(k): v for k, v in fields.items()}}
        await db.originals.update_one({"id": g["id"]}, {"$set": {"pending": pending, "update_status": "draft", "updated_at": now_iso}})
        return {"game": _original_owner_view(await db.originals.find_one({"id": g["id"]}, {"_id": 0}))}
    if g.get("status") in ("rejected", "pending_review"):
        fields["status"] = "draft"
    fields["updated_at"] = now_iso
    await db.originals.update_one({"id": g["id"]}, {"$set": fields})
    return {"game": _original_owner_view(await db.originals.find_one({"id": g["id"]}, {"_id": 0}))}


@api.put("/originals/{original_id}")
async def originals_update(original_id: str, data: OriginalInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    return await _changed(g, {"title": data.title.strip(), "tagline": data.tagline.strip(),
                              "description": data.description.strip(), "genre": data.genre.strip(),
                              "tags": [t.strip()[:24] for t in data.tags if t.strip()][:8]})


@api.put("/originals/{original_id}/dependencies")
async def originals_dependencies(original_id: str, data: OriginalDepsInput, user=Depends(current_user)):
    """Runtimes the game needs; the machine installs them during setup, before billing starts."""
    g = await _my_original(original_id, user)
    try:
        deps = {"windows": gzo.clean_deps("windows", data.windows), "linux": gzo.clean_deps("linux", data.linux)}
    except ValueError as e:
        raise HTTPException(400, str(e))
    return await _changed(g, {"dependencies": deps})


@api.put("/originals/{original_id}/requirements")
async def originals_requirements(original_id: str, data: OriginalRequirementsInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    try:
        req = gzo.clean_requirements(data.model_dump())
    except ValueError as e:
        raise HTTPException(400, str(e))
    return await _changed(g, {"requirements": req})


@api.post("/originals/{original_id}/upload")
async def originals_upload_url(original_id: str, data: OriginalUploadInput, user=Depends(current_user)):
    """A direct-to-R2 upload link for a build (.zip) or an image; the browser PUTs the file there."""
    g = await _my_original(original_id, user)
    if g.get("status") == "removed":
        raise HTTPException(409, "This game was removed by Productify.")
    if data.kind in gzo.PLATFORMS:
        kind = next((k for k, ext in gzo.ARCHIVE_EXT.items() if data.filename.lower().endswith(ext)), "")
        if not kind:
            raise HTTPException(400, "Upload the build as a .zip, .7z or .rar file.")
        if data.size > gzo.MAX_BUILD_BYTES:
            raise HTTPException(413, gzo.TOO_BIG)
        key = f"originals/{g['id']}/builds/{data.kind}-{uuid.uuid4().hex[:16]}{gzo.ARCHIVE_EXT[kind]}"
        ctype = gzo.ARCHIVE_CONTENT_TYPE[kind]
        if data.size > gzo.MULTIPART_MIN:  # big build: the browser uploads it in parts and can resume
            try:
                res = await asyncio.to_thread(lambda: init_r2_storage().create_multipart_upload(
                    Bucket=ORIGINALS_BUCKET, Key=key, ContentType=ctype))
            except Exception as e:
                logger.warning(f"original {g['id']} multipart start failed: {e}")
                raise HTTPException(503, "Uploads aren't available right now. Try again later.")
            return {"multipart": True, "key": key, "upload_id": res["UploadId"], "part_size": gzo.PART_SIZE,
                    "parts": -(-data.size // gzo.PART_SIZE), "content_type": ctype}
    else:
        ext = gzo.IMAGE_TYPES.get(data.content_type)
        if not ext:
            raise HTTPException(400, "Images must be JPG, PNG or WebP.")
        if data.size > gzo.MAX_IMAGE_BYTES:
            raise HTTPException(413, f"Images can be up to {gzo.MAX_IMAGE_BYTES // 1024 ** 2} MB.")
        if data.kind == "screenshot" and len(g.get("screenshot_keys") or []) >= gzo.MAX_SCREENSHOTS:
            raise HTTPException(409, f"Up to {gzo.MAX_SCREENSHOTS} screenshots. Remove one first.")
        key, ctype = f"originals/{g['id']}/media/{uuid.uuid4().hex[:16]}.{ext}", data.content_type
    url = generate_r2_presigned_upload(key, ctype, expires_in=6 * 3600, bucket=ORIGINALS_BUCKET)
    if not url:
        raise HTTPException(503, "Uploads aren't available right now. Try again later.")
    return {"upload_url": url, "key": key, "content_type": ctype}


def _own_build_key(g: dict, key: str) -> None:
    if not key.startswith(f"originals/{g['id']}/builds/") or ".." in key:
        raise HTTPException(400, "That file doesn't belong to this game.")


@api.post("/originals/{original_id}/upload/parts")
async def originals_upload_parts(original_id: str, data: OriginalPartsInput, user=Depends(current_user)):
    """Upload links for some parts of a big build (up to 100 at a time)."""
    g = await _my_original(original_id, user)
    _own_build_key(g, data.key)
    r2 = init_r2_storage()
    urls = {}
    for n in data.numbers:
        if not 1 <= n <= 10000:
            raise HTTPException(400, "Part numbers run from 1 to 10000.")
        urls[str(n)] = r2.generate_presigned_url("upload_part", ExpiresIn=6 * 3600, Params={
            "Bucket": ORIGINALS_BUCKET, "Key": data.key, "UploadId": data.upload_id, "PartNumber": n})
    return {"urls": urls}


@api.get("/originals/{original_id}/upload/parts")
async def originals_upload_parts_done(original_id: str, key: str, upload_id: str, user=Depends(current_user)):
    """Parts already uploaded (to resume an interrupted upload)."""
    g = await _my_original(original_id, user)
    _own_build_key(g, key)

    def done():
        r2, out, marker = init_r2_storage(), [], 0
        while True:
            res = r2.list_parts(Bucket=ORIGINALS_BUCKET, Key=key, UploadId=upload_id, PartNumberMarker=marker, MaxParts=1000)
            out += [{"n": p["PartNumber"], "etag": p["ETag"], "size": p["Size"]} for p in res.get("Parts", [])]
            if not res.get("IsTruncated"):
                return out
            marker = res["NextPartNumberMarker"]
    try:
        return {"parts": await asyncio.to_thread(done)}
    except Exception:
        raise HTTPException(404, "That upload has expired. Start it again.")


@api.post("/originals/{original_id}/upload/complete")
async def originals_upload_complete(original_id: str, data: OriginalCompleteInput, user=Depends(current_user)):
    """Join the parts into one file; then record it with /files like a normal upload."""
    g = await _my_original(original_id, user)
    _own_build_key(g, data.key)
    parts = sorted(({"PartNumber": int(p["n"]), "ETag": str(p["etag"])} for p in data.parts), key=lambda p: p["PartNumber"])
    try:
        await asyncio.to_thread(lambda: init_r2_storage().complete_multipart_upload(
            Bucket=ORIGINALS_BUCKET, Key=data.key, UploadId=data.upload_id, MultipartUpload={"Parts": parts}))
    except Exception as e:
        logger.warning(f"original {g['id']} multipart complete failed: {e}")
        raise HTTPException(409, "Some parts are missing. Resume the upload to send them.")
    return {"ok": True, "key": data.key}


@api.post("/originals/{original_id}/upload/abort")
async def originals_upload_abort(original_id: str, data: OriginalPartsInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    _own_build_key(g, data.key)
    try:
        await asyncio.to_thread(lambda: init_r2_storage().abort_multipart_upload(Bucket=ORIGINALS_BUCKET, Key=data.key, UploadId=data.upload_id))
    except Exception:
        pass
    return {"ok": True}


def _r2_size(key: str) -> int:
    r2 = init_r2_storage()
    return int(r2.head_object(Bucket=ORIGINALS_BUCKET, Key=key)["ContentLength"])


@api.post("/originals/{original_id}/files")
async def originals_file_done(original_id: str, data: OriginalFileInput, user=Depends(current_user)):
    """Record an uploaded file once the browser's PUT to R2 has finished."""
    g = await _my_original(original_id, user)
    prefix = f"originals/{g['id']}/" + (f"builds/{data.kind}-" if data.kind in gzo.PLATFORMS else "media/")
    if not data.key.startswith(prefix) or ".." in data.key:
        raise HTTPException(400, "That file doesn't belong to this game.")
    exe = ""
    if data.kind in gzo.PLATFORMS and data.exe.strip():  # 2026-12-16: optional; picked from a list afterwards
        try:
            exe = gzo.clean_exe_path(data.exe)
        except ValueError as e:
            raise HTTPException(400, str(e))
    try:
        size = await asyncio.to_thread(_r2_size, data.key)
    except Exception:
        raise HTTPException(409, "The upload hasn't arrived yet. Wait for it to finish and try again.")
    if data.kind in gzo.PLATFORMS:
        build = {"key": data.key, "exe": exe, "size": size, "uploaded_at": datetime.now(timezone.utc).isoformat(), "scan": None}
        out = await _changed(g, {f"builds.{data.kind}": build})
        spawn(originals_list_programs(g["id"], data.kind, data.key))
        return out
    if data.kind == "cover":
        return await _changed(g, {"cover_key": data.key})
    keys = list(g.get("screenshot_keys") or [])
    return await _changed(g, {"screenshot_keys": (keys + [data.key])[:gzo.MAX_SCREENSHOTS] if data.key not in keys else keys})


@api.delete("/originals/{original_id}/files")
async def originals_file_remove(original_id: str, kind: str, key: str = "", user=Depends(current_user)):
    g = await _my_original(original_id, user)
    if kind in gzo.PLATFORMS:
        return await _changed(g, {f"builds.{kind}": None})
    if kind == "screenshot":
        return await _changed(g, {"screenshot_keys": [k for k in g.get("screenshot_keys") or [] if k != key]})
    raise HTTPException(400, "Unknown file kind")


def _scan_build(key: str, exe: str, platform: str) -> dict:
    """Automatic checks on a build in R2: the zip's contents, its SHA-256 and (if VIRUSTOTAL_API_KEY is
    set) VirusTotal's verdict for that hash. Only the hash goes to VirusTotal, never the file."""
    r2 = init_r2_storage()
    size = int(r2.head_object(Bucket=ORIGINALS_BUCKET, Key=key)["ContentLength"])

    def fetch(a, b):
        return r2.get_object(Bucket=ORIGINALS_BUCKET, Key=key, Range=f"bytes={a}-{b}")["Body"].read()

    out = {"at": datetime.now(timezone.utc).isoformat(), "size": size}
    try:
        out.update(gzo.inspect_zip(io.BufferedReader(gzo.RangeReader(size, fetch), buffer_size=1 << 20), exe, platform,
                                   gzo.kind_of_key(key)))
    except ValueError as e:
        out.update({"ok": False, "warnings": [str(e)]})
    h = hashlib.sha256()
    body = r2.get_object(Bucket=ORIGINALS_BUCKET, Key=key)["Body"]
    for chunk in iter(lambda: body.read(8 << 20), b""):
        h.update(chunk)
    out["sha256"] = h.hexdigest()
    vt_key = os.environ.get("VIRUSTOTAL_API_KEY", "").strip()
    if not vt_key:
        out["antivirus"] = "not checked (VIRUSTOTAL_API_KEY isn't set)"
        return out
    try:
        r = requests.get(f"https://www.virustotal.com/api/v3/files/{out['sha256']}", headers={"x-apikey": vt_key}, timeout=30)
        if r.status_code == 404:
            out["antivirus"] = "unknown to VirusTotal (a new file): check it by hand"
        else:
            stats = r.json()["data"]["attributes"]["last_analysis_stats"]
            out["antivirus"] = f"VirusTotal: {stats.get('malicious', 0)} malicious, {stats.get('suspicious', 0)} suspicious"
            if stats.get("malicious", 0) or stats.get("suspicious", 0):
                out["ok"] = False
                out.setdefault("warnings", []).append("Antivirus engines flagged this file.")
    except Exception as e:
        out["antivirus"] = f"VirusTotal check failed ({type(e).__name__})"
    return out


async def originals_scan(original_id: str):
    g = await db.originals.find_one({"id": original_id}, {"_id": 0}) or {}
    targets = [(f"builds.{p}", p, b) for p, b in (g.get("builds") or {}).items()]
    targets += [(f"pending.{k}", k[len("builds__"):], b) for k, b in (g.get("pending") or {}).items() if k.startswith("builds__")]
    for path, platform, b in targets:
        if not b or b.get("scan"):
            continue
        try:
            scan = await asyncio.to_thread(_scan_build, b["key"], b["exe"], platform)
        except Exception as e:
            scan = {"at": datetime.now(timezone.utc).isoformat(), "ok": False, "warnings": [f"The check failed ({type(e).__name__})."]}
        await db.originals.update_one({"id": original_id}, {"$set": {f"{path}.scan": scan}})


@api.post("/originals/{original_id}/submit")
async def originals_submit(original_id: str, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    now_iso = datetime.now(timezone.utc).isoformat()
    if g.get("status") == "approved":
        if not g.get("pending") or g.get("update_status") == "pending_review":
            raise HTTPException(409, "There's no change waiting to be submitted.")
        await db.originals.update_one({"id": g["id"]}, {"$set": {"update_status": "pending_review", "submitted_at": now_iso}})
        spawn(originals_scan(g["id"]))
        return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}
    if g.get("status") != "draft":
        raise HTTPException(409, "This game is already in review or live.")
    missing = [what for what, ok in (("a description of at least 20 characters", len(g.get("description") or "") >= 20),
                                     ("a cover image", g.get("cover_key")),
                                     ("a Windows or Linux build", any((g.get("builds") or {}).get(p) for p in gzo.PLATFORMS)),
                                     ("the file that starts the game for each build",
                                      all(b.get("exe") for b in (g.get("builds") or {}).values() if b)),
                                     ("the minimum system it needs", g.get("requirements"))) if not ok]
    if missing:
        raise HTTPException(400, "Add " + ", ".join(missing) + " before you submit.")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.originals.update_one({"id": g["id"]}, {"$set": {"status": "pending_review", "submitted_at": now_iso, "updated_at": now_iso}})
    spawn(originals_scan(g["id"]))
    return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}


class OriginalLinkInput(BaseModel):
    url: str = Field(min_length=8, max_length=2000)
    exe: str = Field("", max_length=300)  # 2026-12-16: optional, picked from a list after the download


class OriginalExeInput(BaseModel):
    exe: str = Field(min_length=1, max_length=300)


class OriginalGithubInput(BaseModel):
    repo: str = Field(min_length=3, max_length=140)  # owner/name, public
    windows_match: str = Field("", max_length=60)
    windows_exe: str = Field("", max_length=300)
    linux_match: str = Field("", max_length=60)
    linux_exe: str = Field("", max_length=300)


class _BuildStream(io.RawIOBase):
    """Reads a download for upload_fileobj: starts with the bytes already peeked, stops past the size
    limit and reports progress (bytes so far) about every 64 MB."""

    def __init__(self, raw, first: bytes, limit: int, progress=None):
        self.raw, self.buf, self.limit, self.size, self.progress, self.next_report = raw, first, limit, 0, progress, 64 << 20

    def readable(self):
        return True

    def read(self, n=-1):
        n = n if n and n > 0 else 1 << 20
        if self.buf:
            data, self.buf = self.buf[:n], self.buf[n:]
        else:
            data = self.raw.read(n)
        self.size += len(data)
        if self.size > self.limit:
            raise ValueError(gzo.TOO_BIG)
        if self.progress and self.size >= self.next_report:
            self.next_report += 64 << 20
            self.progress(self.size)
        return data


def _open_link(session, url: str):
    """GET with every redirect checked against private addresses; returns (open response, final URL)."""
    from urllib.parse import urljoin, urlparse
    cur = url
    for _ in range(8):
        if not gzo.public_host(urlparse(cur).hostname or ""):
            raise ValueError("That link points to a private address; use a public download link.")
        r = session.get(cur, stream=True, timeout=(15, 120), allow_redirects=False,
                        headers={"User-Agent": "Mozilla/5.0 (Productify-Gamezone/1.0)"})
        if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("Location"):
            cur = urljoin(cur, r.headers["Location"])
            r.close()
            continue
        return r, cur
    raise ValueError("The link redirected too many times.")


def _download_to_r2(url: str, key_base: str, progress=None) -> tuple:
    """Stream a public link into R2 without storing it on our server. 2026-12-16: .zip, .7z or .rar; a share
    page (MediaFire, Google Drive's large-file page) is followed to the real file. Returns (key, bytes, kind)."""
    session = requests.Session()
    for _ in range(3):                                   # the link, then at most two "download" pages
        r, final = _open_link(session, url)
        if r.status_code != 200:
            r.close()
            raise ValueError(f"The link answered with HTTP {r.status_code}. Check that it's shared publicly.")
        total = int(r.headers.get("Content-Length") or 0)
        if total > gzo.MAX_BUILD_BYTES:
            r.close()
            raise ValueError(gzo.TOO_BIG)
        r.raw.decode_content = True
        first = r.raw.read(1 << 16)
        kind = gzo.archive_kind(first)
        if kind:
            break
        page = (first + r.raw.read(2 << 20)).decode("utf-8", "replace") if b"<" in first[:2048] else ""
        r.close()
        nxt = gzo.resolve_page(final, page) if page else ""
        if not nxt:
            raise ValueError(gzo.page_error(url) if page else "That file isn't a .zip, .7z or .rar archive.")
        url = nxt
    else:
        raise ValueError(gzo.page_error(url))
    key = key_base + gzo.ARCHIVE_EXT[kind]
    if progress:
        progress(0, total)
    stream = _BuildStream(r.raw, first, gzo.MAX_BUILD_BYTES, (lambda done: progress(done, total)) if progress else None)
    init_r2_storage().upload_fileobj(stream, ORIGINALS_BUCKET, key, ExtraArgs={"ContentType": gzo.ARCHIVE_CONTENT_TYPE[kind]})
    return key, stream.size, kind


def _list_build(key: str, platform: str) -> dict:
    """The programs inside a build in R2 (reads only the archive's index), most likely start file first."""
    r2 = init_r2_storage()
    size = int(r2.head_object(Bucket=ORIGINALS_BUCKET, Key=key)["ContentLength"])

    def fetch(a, b):
        return r2.get_object(Bucket=ORIGINALS_BUCKET, Key=key, Range=f"bytes={a}-{b}")["Body"].read()
    info = gzo.inspect_zip(io.BufferedReader(gzo.RangeReader(size, fetch), buffer_size=1 << 20), "", platform, gzo.kind_of_key(key))
    return {"programs": info["programs"], "kind": info["kind"], "unpacked_bytes": info["unpacked_bytes"], "list_error": None}


async def originals_list_programs(original_id: str, platform: str, key: str):
    """After a build arrives: save the programs inside it so the developer can pick the start file."""
    try:
        listing = await asyncio.to_thread(_list_build, key, platform)
    except Exception as e:
        listing = {"programs": [], "list_error": str(e) if isinstance(e, ValueError) else f"Couldn't read the build ({type(e).__name__})."}
    g = await db.originals.find_one({"id": original_id}, {"_id": 0}) or {}
    pk = gzo.pending_key(f"builds.{platform}")
    for path, b in ((f"builds.{platform}", (g.get("builds") or {}).get(platform)), (f"pending.{pk}", (g.get("pending") or {}).get(pk))):
        if b and b.get("key") == key:
            await db.originals.update_one({"id": original_id}, {"$set": {f"{path}.{k}": v for k, v in listing.items()}})


async def originals_import(original_id: str, platform: str, url: str, exe: str, source: dict, attempt: int = 1):
    """Background job: copy a build from a link into R2, then record it like an upload. Network drops are
    retried twice; progress is saved for the studio; the link is kept so an import cut off by a server
    restart starts again (2026-12-16)."""
    started = datetime.now(timezone.utc).isoformat()
    await db.originals.update_one({"id": original_id}, {"$set": {f"imports.{platform}": {
        "state": "running", "at": started, "url": url, "exe": exe, "attempt": attempt, **source}}})
    loop = asyncio.get_running_loop()

    def progress(done: int, total: int = 0):
        sets = {f"imports.{platform}.done_bytes": done}
        if total:
            sets[f"imports.{platform}.total_bytes"] = total
        asyncio.run_coroutine_threadsafe(db.originals.update_one({"id": original_id}, {"$set": sets}), loop)
    try:
        key_base = f"originals/{original_id}/builds/{platform}-{uuid.uuid4().hex[:16]}"
        key, size, kind = await asyncio.to_thread(_download_to_r2, url, key_base, progress)
        g = await db.originals.find_one({"id": original_id}, {"_id": 0})
        build = {"key": key, "exe": exe, "size": size, "uploaded_at": datetime.now(timezone.utc).isoformat(), "scan": None, **source}
        await _changed(g, {f"builds.{platform}": build})
        await originals_list_programs(original_id, platform, key)
        done = {"state": "done", "at": datetime.now(timezone.utc).isoformat(), "done_bytes": size, "total_bytes": size, **source}
        extra = {f"github.{platform}_tag": source["tag"]} if source.get("tag") else {}
        await db.originals.update_one({"id": original_id}, {"$set": {f"imports.{platform}": done, **extra}})
    except Exception as e:
        logger.warning(f"original {original_id} import {platform} (try {attempt}): {e}")
        if not isinstance(e, ValueError) and attempt < 3:
            await asyncio.sleep(30 * attempt)
            return await originals_import(original_id, platform, url, exe, source, attempt + 1)
        why = str(e) if isinstance(e, ValueError) else f"The download kept failing ({type(e).__name__}). Check the link and try again."
        await db.originals.update_one({"id": original_id}, {"$set": {f"imports.{platform}": {
            "state": "failed", "error": why[:400], "at": datetime.now(timezone.utc).isoformat(), **source}}})


async def originals_resume_imports():
    """On startup: imports cut off by a restart (state still running) start again from their link."""
    async for g in db.originals.find({"imports": {"$exists": True}}, {"_id": 0, "id": 1, "imports": 1}):
        for platform, imp in (g.get("imports") or {}).items():
            if (imp or {}).get("state") == "running" and imp.get("url"):
                source = {k: v for k, v in imp.items() if k in ("source", "from", "repo", "tag", "asset")}
                spawn(originals_import(g["id"], platform, imp["url"], imp.get("exe") or "", source))


@api.post("/originals/{original_id}/builds/{platform}/link")
async def originals_build_from_link(original_id: str, platform: str, data: OriginalLinkInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    if platform not in gzo.PLATFORMS:
        raise HTTPException(404, "Unknown platform")
    if g.get("status") == "removed":
        raise HTTPException(409, "This game was removed by Productify.")
    try:
        url, exe = gzo.direct_link(data.url), (gzo.clean_exe_path(data.exe) if data.exe.strip() else "")
    except ValueError as e:
        raise HTTPException(400, str(e))
    if ((g.get("imports") or {}).get(platform) or {}).get("state") == "running":
        raise HTTPException(409, "A download for this platform is already running.")
    from urllib.parse import urlparse
    spawn(originals_import(g["id"], platform, url, exe, {"source": "link", "from": urlparse(url).hostname}))
    await db.originals.update_one({"id": g["id"]}, {"$set": {f"imports.{platform}": {"state": "running", "source": "link"}}})
    return {"game": _original_owner_view(await db.originals.find_one({"id": g["id"]}, {"_id": 0}))}


@api.put("/originals/{original_id}/builds/{platform}/exe")
async def originals_pick_exe(original_id: str, platform: str, data: OriginalExeInput, user=Depends(current_user)):
    """Set the file that starts the game, usually picked from the list of programs inside the build."""
    g = await _my_original(original_id, user)
    if platform not in gzo.PLATFORMS:
        raise HTTPException(404, "Unknown platform")
    try:
        exe = gzo.clean_exe_path(data.exe)
    except ValueError as e:
        raise HTTPException(400, str(e))
    build = (g.get("pending") or {}).get(gzo.pending_key(f"builds.{platform}")) or (g.get("builds") or {}).get(platform)
    if not build:
        raise HTTPException(409, "Add a build for this platform first.")
    return await _changed(g, {f"builds.{platform}": {**build, "exe": exe, "scan": None}})


def _github_latest(repo: str) -> dict:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "Productify-Gamezone/1.0"}
    token = os.environ.get("GITHUB_TOKEN", "").strip()  # optional: higher API limits
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = requests.get(f"https://api.github.com/repos/{repo}/releases/latest", headers=headers, timeout=20)
    if r.status_code == 404:
        raise ValueError(f"No published release found in {repo}. The repository must be public and have a release.")
    if r.status_code == 403:
        raise ValueError("GitHub is limiting requests right now. Try again in a few minutes.")
    r.raise_for_status()
    return r.json()


async def originals_github_sync(g: dict, force: bool = False) -> dict:
    """Fetch the latest public release and start an import for each platform whose .zip changed."""
    gh = g.get("github") or {}
    rel = await asyncio.to_thread(_github_latest, gh["repo"])
    tag, out = rel.get("tag_name") or "", {"release": rel.get("tag_name"), "started": [], "skipped": []}
    for p in gzo.PLATFORMS:
        if not gh.get(f"{p}_exe"):
            continue
        asset = gzo.pick_asset(rel.get("assets"), gh.get(f"{p}_match", ""))
        if not asset:
            out["skipped"].append(f"{p}: no single .zip in release {tag} matches \"{gh.get(f'{p}_match', '')}\"")
            continue
        if not force and gh.get(f"{p}_tag") == tag:
            out["skipped"].append(f"{p}: already on {tag}")
            continue
        spawn(originals_import(g["id"], p, asset["browser_download_url"], gh[f"{p}_exe"],
                               {"source": "github", "repo": gh["repo"], "tag": tag, "asset": asset["name"]}))
        out["started"].append(p)
    return out


@api.put("/originals/{original_id}/github")
async def originals_github_config(original_id: str, data: OriginalGithubInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    repo = data.repo.strip().removeprefix("https://github.com/").strip("/")
    if not gzo.REPO_RE.fullmatch(repo):
        raise HTTPException(400, "Enter the repository as owner/name, e.g. kite-studio/neon-drift.")
    cfg = {"repo": repo, "secret": (g.get("github") or {}).get("secret") or secrets.token_hex(20)}
    try:
        for p in gzo.PLATFORMS:
            exe = getattr(data, f"{p}_exe").strip()
            cfg[f"{p}_exe"] = gzo.clean_exe_path(exe) if exe else ""
            cfg[f"{p}_match"] = getattr(data, f"{p}_match").strip()
            cfg[f"{p}_tag"] = (g.get("github") or {}).get(f"{p}_tag") if (g.get("github") or {}).get("repo") == repo else None
    except ValueError as e:
        raise HTTPException(400, str(e))
    if not (cfg["windows_exe"] or cfg["linux_exe"]):
        raise HTTPException(400, "Give the start file for at least one platform.")
    await db.originals.update_one({"id": g["id"]}, {"$set": {"github": cfg}})
    return {"game": _original_owner_view(await db.originals.find_one({"id": g["id"]}, {"_id": 0}))}


@api.post("/originals/{original_id}/github/fetch")
async def originals_github_fetch(original_id: str, force: bool = False, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    if not (g.get("github") or {}).get("repo"):
        raise HTTPException(400, "Connect a GitHub repository first.")
    try:
        res = await originals_github_sync(g, force)
    except ValueError as e:
        raise HTTPException(409, str(e))
    except Exception as e:
        raise HTTPException(502, f"Couldn't reach GitHub ({type(e).__name__}). Try again.")
    return {**res, "game": _original_owner_view(await db.originals.find_one({"id": g["id"]}, {"_id": 0}))}


@api.post("/originals/{original_id}/github/hook")
async def originals_github_hook(original_id: str, request: Request):
    """GitHub webhook (release events): a new release becomes an update waiting for review."""
    body = await request.body()
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    gh = (g or {}).get("github") or {}
    if not g or not gzo.github_signature_ok(gh.get("secret", ""), body, request.headers.get("X-Hub-Signature-256", "")):
        raise HTTPException(401, "Bad signature")
    event = request.headers.get("X-GitHub-Event", "")
    if event == "ping":
        return {"ok": True}
    try:
        action = json.loads(body or b"{}").get("action")
    except Exception:
        action = None
    if event != "release" or action not in ("published", "released"):
        return {"ok": True, "ignored": event}
    try:
        res = await originals_github_sync(g)
    except Exception as e:
        logger.warning(f"original {original_id} github hook: {e}")
        return JSONResponse(status_code=202, content={"ok": False})
    return {"ok": True, **res}


@api.post("/originals/{original_id}/vote")
async def originals_vote(original_id: str, data: OriginalVoteInput, user=Depends(current_user)):
    g = await db.originals.find_one({"id": original_id, "status": "approved"}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Game not found")
    if g.get("developer_id") == user["id"]:
        raise HTTPException(403, "You can't rate your own game.")
    if not await _has_played(g["id"], user["id"]):
        raise HTTPException(403, "Play the game on Gamezone first, then rate it.")
    old = await db.original_votes.find_one({"original_id": g["id"], "user_id": user["id"]}, {"_id": 0}) or {}
    prev = int(old.get("value") or 0)
    if prev != data.value:
        if old:
            await db.original_votes.update_one({"original_id": g["id"], "user_id": user["id"]}, {"$set": {"value": data.value}})
        else:
            await db.original_votes.insert_one({"original_id": g["id"], "user_id": user["id"], "value": data.value,
                                                "at": datetime.now(timezone.utc).isoformat()})
        inc = {"likes": int(data.value == 1) - int(prev == 1), "dislikes": int(data.value == -1) - int(prev == -1)}
        await db.originals.update_one({"id": g["id"]}, {"$inc": {k: v for k, v in inc.items() if v}})
        g = await db.originals.find_one({"id": g["id"]}, {"_id": 0})
    return {"likes": int(g.get("likes") or 0), "dislikes": int(g.get("dislikes") or 0), "vote": data.value}


@api.post("/originals/{original_id}/buy")
async def originals_buy(original_id: str, user=Depends(current_user)):
    g = await db.originals.find_one({"id": original_id, "status": "approved"}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Game not found")
    price = float(g.get("price") or 0)
    if price <= 0 or await _owns_original(g, user["id"]):
        return {"owned": True}
    if await spendable_credits(user["id"]) < price:
        raise HTTPException(402, f"You need ${price:.2f} of credits to buy this game.")
    res = await db.users.update_one({"id": user["id"], "compute_credits": {"$gte": price}}, {"$inc": {"compute_credits": -price}})
    if not getattr(res, "modified_count", 1):
        raise HTTPException(402, f"You need ${price:.2f} of credits to buy this game.")
    await credit_log(user["id"], -price, "original", f"Bought {g.get('title') or 'an Original'}", g["id"], "play")
    dev, platform = gzo.split_sale(price)
    pid = f"op-{uuid.uuid4().hex[:12]}"
    await db.original_purchases.insert_one({"id": pid, "original_id": g["id"], "user_id": user["id"], "price": price,
                                            "dev_share": dev, "platform_share": platform, "at": datetime.now(timezone.utc).isoformat()})
    await _ledger(g["developer_id"], g["id"], "sale", dev, purchase_id=pid, status="held")
    return {"owned": True, "paid": price}


@api.post("/originals/{original_id}/report")
async def originals_report(original_id: str, data: OriginalReportInput, user=Depends(current_user)):
    if not await db.originals.find_one({"id": original_id}, {"_id": 0, "id": 1}):
        raise HTTPException(404, "Game not found")
    await db.original_reports.insert_one({"id": f"or-{uuid.uuid4().hex[:10]}", "original_id": original_id, "user_id": user["id"],
                                          "reason": data.reason.strip(), "at": datetime.now(timezone.utc).isoformat()})
    await db.originals.update_one({"id": original_id}, {"$inc": {"reports": 1}})
    return {"ok": True}


@api.post("/originals/{original_id}/promo")
async def originals_promo(original_id: str, data: OriginalPromoInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    if data.minutes and data.minutes not in gzo.PROMO_MINUTES:
        raise HTTPException(400, "Pick 15, 20 or 30 minutes.")
    await db.originals.update_one({"id": g["id"]}, {"$set": {"promo_minutes": data.minutes}})
    return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}


@api.post("/originals/{original_id}/promo/deposit")
async def originals_promo_deposit(original_id: str, data: OriginalAmountInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    amount = gzo.money(data.amount)
    if await spendable_credits(user["id"]) < amount:
        raise HTTPException(402, "You don't have that many credits.")
    res = await db.users.update_one({"id": user["id"], "compute_credits": {"$gte": amount}}, {"$inc": {"compute_credits": -amount}})
    if not getattr(res, "modified_count", 1):
        raise HTTPException(402, "You don't have that many credits.")
    await db.originals.update_one({"id": g["id"]}, {"$inc": {"promo_balance": amount}})
    await credit_log(user["id"], -amount, "promo", f"Promo credits for {g.get('title') or 'your game'}", g["id"], "play")
    await _ledger(g["developer_id"], g["id"], "promo_deposit", -amount)
    return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}


@api.post("/originals/{original_id}/promo/withdraw")
async def originals_promo_withdraw(original_id: str, data: OriginalAmountInput, user=Depends(current_user)):
    g = await _my_original(original_id, user)
    amount = gzo.money(data.amount)
    res = await db.originals.update_one({"id": g["id"], "promo_balance": {"$gte": amount}}, {"$inc": {"promo_balance": -amount}})
    if not getattr(res, "modified_count", 1):
        raise HTTPException(409, "The promo balance is lower than that (some may be set aside for players playing now).")
    await db.users.update_one({"id": g["developer_id"]}, {"$inc": {"compute_credits": amount}})
    await credit_log(g["developer_id"], amount, "promo", f"Promo credits returned from {g.get('title') or 'your game'}", g["id"], "play")
    await _ledger(g["developer_id"], g["id"], "promo_withdraw", amount)
    return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}


@api.post("/originals/{original_id}/price")
async def originals_price(original_id: str, data: OriginalMonetizeInput, user=Depends(current_user)):
    """Set the game's price in credits (0 = free). Allowed from day one; the developer gets 90% of each sale."""
    g = await _my_original(original_id, user)
    await db.originals.update_one({"id": g["id"]}, {"$set": {"price": round(data.price, 2)}})
    return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}


@api.post("/originals/{original_id}/monetize")
async def originals_monetize(original_id: str, user=Depends(current_user)):
    """Turn on the play-time share (a small part of what players pay per hour). Unlocks after 100 hours of
    play by other people."""
    g = await _my_original(original_id, user)
    if not gzo.can_monetize(g.get("play_seconds")):
        left = gzo.MONETIZE_HOURS - float(g.get("play_seconds") or 0) / 3600
        raise HTTPException(409, f"Players need to play this game {left:.1f} more hours before the play-time share unlocks.")
    await db.originals.update_one({"id": g["id"]}, {"$set": {
        "monetized": True, "monetized_at": g.get("monetized_at") or datetime.now(timezone.utc).isoformat()}})
    return {"game": _original_owner_view(await db.originals.find_one({"id": original_id}, {"_id": 0}))}


@api.get("/admin/originals")
async def admin_originals(status: str = "pending_review", user=Depends(current_user)):
    require_admin(user)
    games = await db.originals.find({}, {"_id": 0}).sort("submitted_at", -1).to_list(1000)
    if status == "pending_review":
        games = [g for g in games if g.get("status") == "pending_review" or g.get("update_status") == "pending_review"]
    elif status != "all":
        games = [g for g in games if g.get("status") == status]
    out = []
    for g in games[:200]:
        view = _original_owner_view(g)
        view.update({"developer_id": g.get("developer_id"), "reports": int(g.get("reports") or 0),
                     "is_update": g.get("status") == "approved" and g.get("update_status") == "pending_review",
                     "live_builds": {p: {k: b.get(k) for k in ("exe", "size", "scan")} for p, b in (g.get("builds") or {}).items() if b}})
        out.append(view)
    return {"games": out, "settings": await _originals_settings()}


@api.post("/admin/originals/{original_id}/review")
async def admin_originals_review(original_id: str, data: OriginalReviewInput, user=Depends(current_user)):
    require_admin(user)
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Game not found")
    now_iso = datetime.now(timezone.utc).isoformat()
    if data.action == "approve":
        ticked = {k for k, v in (data.checklist or {}).items() if v is True}
        missing = [label for k, label in REVIEW_CHECKS.items() if k not in ticked]
        if missing:
            raise HTTPException(400, "Test it first. Not checked yet: " + "; ".join(missing))
        await db.originals.update_one({"id": original_id}, {"$set": {"checklist": {k: True for k in REVIEW_CHECKS}}})
    entry = {"action": data.action, "by": user.get("email") or user["id"], "at": now_iso, "notes": data.notes.strip()[:500]}
    await db.originals.update_one({"id": original_id}, {"$set": {
        "review_history": ((g.get("review_history") or []) + [entry])[-30:]}})
    if g.get("status") == "approved" and g.get("pending") and data.action != "remove":
        fields = {"review_notes": data.notes.strip(), "reviewed_by": user["id"], "reviewed_at": now_iso}
        if data.action == "approve":  # the update goes live
            merged = gzo.with_pending(g)
            try:
                fields["machine_req"] = gzo.clean_requirements(data.machine_req or merged.get("requirements") or g.get("machine_req") or {})
            except ValueError as e:
                raise HTTPException(400, str(e))
            fields.update({k: merged.get(k) for k in g["pending"] if not k.startswith("builds__")})
            fields["builds"] = merged["builds"]
            fields.update({"pending": None, "update_status": None})
        else:
            fields["update_status"] = "rejected"
        await db.originals.update_one({"id": original_id}, {"$set": fields})
        return {"ok": True, "status": "approved", "update": data.action}
    status = {"approve": "approved", "reject": "rejected", "remove": "removed"}[data.action]
    fields = {"status": status, "review_notes": data.notes.strip(), "reviewed_by": user["id"], "reviewed_at": now_iso}
    if status == "approved":
        fields["approved_at"] = g.get("approved_at") or now_iso
        try:
            fields["machine_req"] = gzo.clean_requirements(data.machine_req or g.get("requirements") or {})
        except ValueError as e:
            raise HTTPException(400, str(e))
    await db.originals.update_one({"id": original_id}, {"$set": fields})
    return {"ok": True, "status": status}


REVIEW_CHECKS = {
    "starts": "The game starts on a Gamezone machine",
    "controls": "Keyboard, mouse and controller input work",
    "dependencies": "Nothing missing (dependencies installed)",
    "minimum": "Runs well on the approved minimum system",
    "content": "No harmful, illegal or someone else's content",
}


@api.get("/admin/originals/{original_id}/builds/{platform}/download")
async def admin_originals_download(original_id: str, platform: str, user=Depends(current_user)):
    """A short-lived link to the newest build (including an update waiting for review)."""
    require_admin(user)
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    build = ((gzo.with_pending(g).get("builds") or {}).get(platform) or {}) if g else {}
    url = generate_r2_presigned_download(build["key"], expires_in=3600, bucket=ORIGINALS_BUCKET) if build.get("key") else None
    if not url:
        raise HTTPException(404, "No build for that platform.")
    return {"url": url, "size": build.get("size"), "exe": build.get("exe")}


async def _admin_set(g: dict, field: str, value):
    """An admin's fix during review: saved on the waiting update if there is one, else on the game, and the
    game keeps its status (it isn't sent back to draft like a developer's change)."""
    now_iso = datetime.now(timezone.utc).isoformat()
    if g.get("status") == "approved" and g.get("pending") is not None and g.get("pending") != {}:
        await db.originals.update_one({"id": g["id"]}, {"$set": {f"pending.{gzo.pending_key(field)}": value, "updated_at": now_iso}})
    else:
        await db.originals.update_one({"id": g["id"]}, {"$set": {field: value, "updated_at": now_iso}})


@api.put("/admin/originals/{original_id}/dependencies")
async def admin_originals_dependencies(original_id: str, data: OriginalDepsInput, user=Depends(current_user)):
    require_admin(user)
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Game not found")
    try:
        deps = {"windows": gzo.clean_deps("windows", data.windows), "linux": gzo.clean_deps("linux", data.linux)}
    except ValueError as e:
        raise HTTPException(400, str(e))
    await _admin_set(g, "dependencies", deps)
    return {"game": await _admin_view(original_id)}


@api.put("/admin/originals/{original_id}/machine-req")
async def admin_originals_machine_req(original_id: str, data: OriginalRequirementsInput, user=Depends(current_user)):
    """The approved minimum system (players only see machines that meet it)."""
    require_admin(user)
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    if not g:
        raise HTTPException(404, "Game not found")
    try:
        req = gzo.clean_requirements(data.model_dump())
    except ValueError as e:
        raise HTTPException(400, str(e))
    await db.originals.update_one({"id": g["id"]}, {"$set": {"machine_req": req}})
    return {"game": await _admin_view(original_id)}


async def _admin_view(original_id: str) -> dict:
    g = await db.originals.find_one({"id": original_id}, {"_id": 0}) or {}
    view = _original_owner_view(g)
    view.update({"developer_id": g.get("developer_id"), "reports": int(g.get("reports") or 0),
                 "is_update": g.get("status") == "approved" and g.get("update_status") == "pending_review",
                 "live_builds": {p: {k: b.get(k) for k in ("exe", "size", "scan")} for p, b in (g.get("builds") or {}).items() if b},
                 "checklist": g.get("checklist") or {}, "review_history": (g.get("review_history") or [])[-10:]})
    return view


@api.get("/admin/originals/{original_id}")
async def admin_originals_one(original_id: str, user=Depends(current_user)):
    require_admin(user)
    if not await db.originals.find_one({"id": original_id}, {"_id": 0, "id": 1}):
        raise HTTPException(404, "Game not found")
    tests = await db.instances.find({"original_id": original_id, "original_review": True}, {"_id": 0}).sort("created_at", -1).to_list(20)
    codes = await db.instances.find({"original_id": original_id, "test_machine": True}, {"_id": 0}).sort("created_at", -1).to_list(20)
    sessions = [{k: i.get(k) for k in ("id", "status", "join_code", "gpu", "location", "created_at", "end_reason", "setup_detail", "test_machine")}
                for i in tests + codes]
    return {"game": await _admin_view(original_id), "sessions": sessions, "checks": REVIEW_CHECKS,
            "rules": {"win_deps": gzo.WIN_DEPS, "linux_deps": gzo.LINUX_DEPS,
                      "gpu_tiers": [{"id": k, "label": label} for k, _, label in gzo.GPU_TIERS], "max_disk_gb": gzo.MAX_DISK_GB}}


@api.post("/admin/originals/{original_id}/scan")
async def admin_originals_rescan(original_id: str, user=Depends(current_user)):
    require_admin(user)
    spawn(originals_scan(original_id))
    return {"ok": True}


@api.put("/admin/originals/settings")
async def admin_originals_settings(data: OriginalSettingsInput, user=Depends(current_user)):
    require_admin(user)
    await db.originals_settings.update_one({"id": "main"}, {"$set": {"id": "main", "play_share_pct": data.play_share_pct}}, upsert=True)
    return await _originals_settings()


async def originals_start(original_id: str, user: dict, hourly_price: float) -> dict:
    """Checks before a player starts an Original, and the session's fields: which build, and the free
    promo minutes (set aside from the developer's deposit now). Raises HTTPException if they can't play."""
    is_admin = user.get("role") in ["admin", "sub-admin"]
    g = await db.originals.find_one({"id": original_id}, {"_id": 0})
    review = bool(g) and is_admin and (g.get("status") in ("draft", "pending_review", "rejected") or bool(g.get("pending")))
    if not g or (g.get("status") != "approved" and not review):
        raise HTTPException(404, "That game isn't available.")
    if review:  # an admin testing what's in review: the newest build, no promo, no purchase needed
        latest = gzo.with_pending(g)
        platform = next((p for p in ("linux", "windows") if (latest.get("builds") or {}).get(p)), None)
        if not platform:
            raise HTTPException(409, "That game has no build to test yet.")
        if await spendable_credits(user["id"]) < MIN_CREDITS_TO_START:
            raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of credits to start a test session.")
        return {"original_id": g["id"], "original_title": g["title"], "original_platform": platform,
                "original_developer_id": g["developer_id"], "promo_reserved": 0.0, "promo_only": False, "original_review": True}
    platform = next((p for p in ("linux", "windows") if (g.get("builds") or {}).get(p)), None)
    if not platform:
        raise HTTPException(409, "That game has no build to play yet.")
    owned = await _owns_original(g, user["id"])
    credits_ok = await spendable_credits(user["id"]) >= MIN_CREDITS_TO_START
    promo_ok = (bool(g.get("promo_minutes")) and g.get("developer_id") != user["id"]
                and not await db.original_promo_claims.find_one({"original_id": g["id"], "user_id": user["id"]}, {"_id": 0, "id": 1}))
    reserved = 0.0
    if promo_ok:
        have = gzo.money(g.get("promo_balance"))
        reserved = min(gzo.promo_reserve(hourly_price, int(g["promo_minutes"])), have) if have >= 0.05 else 0.0
        if reserved:
            res = await db.originals.update_one({"id": g["id"], "promo_balance": {"$gte": reserved}}, {"$inc": {"promo_balance": -reserved}})
            reserved = reserved if getattr(res, "modified_count", 1) else 0.0
    if not owned and not reserved:
        raise HTTPException(402, f"Buy {g['title']} to play it." if not promo_ok else
                            f"The free play time for {g['title']} has run out. Buy the game to play it.")
    if owned and not credits_ok and not reserved:
        raise HTTPException(402, f"You need at least ${MIN_CREDITS_TO_START:.2f} of credits to start a session.")
    return {"original_id": g["id"], "original_title": g["title"], "original_platform": platform,
            "original_developer_id": g["developer_id"], "promo_reserved": reserved,
            # Without the game or enough credits, the session ends when the free minutes are used up.
            "promo_only": bool(reserved) and (not owned or not credits_ok)}


async def originals_release(inst: dict):
    """A session that never got going: return its promo reserve and let the visitor claim it again."""
    if inst.get("original_id") and float(inst.get("promo_reserved") or 0) > 0:
        await db.originals.update_one({"id": inst["original_id"]}, {"$inc": {"promo_balance": gzo.money(inst["promo_reserved"])}})
        await db.original_promo_claims.delete_one({"session_id": inst["id"]})
        await db.instances.update_one({"id": inst["id"]}, {"$set": {"promo_reserved": 0.0}})


async def originals_settle(inst: dict, total_sec: int, cost: float) -> float:
    """End of an Original's session: charge the promo part to the developer's deposit (returning the
    unused reserve), record the developer's play-time share and count play hours. Returns what the
    player pays."""
    g = await db.originals.find_one({"id": inst["original_id"]}, {"_id": 0}) or {}
    share = (await _originals_settings())["play_share_pct"] / 100
    s = gzo.settle(cost, inst.get("promo_reserved") or 0, bool(g.get("monetized")), share)
    if inst.get("promo_only"):  # a free-minutes visitor never pays; the up-to-a-minute overrun is on us
        s.update(player_cost=0.0, dev_play_share=0.0)
    dev_id = g.get("developer_id") or inst.get("original_developer_id")
    if s["promo_refund"] > 0:
        await db.originals.update_one({"id": inst["original_id"]}, {"$inc": {"promo_balance": s["promo_refund"]}})
    if s["promo_cost"] > 0 and dev_id:
        await _ledger(dev_id, inst["original_id"], "promo_play", -s["promo_cost"], session_id=inst["id"])
    if s["dev_play_share"] > 0 and dev_id and inst.get("user_id") != dev_id:
        await _ledger(dev_id, inst["original_id"], "play_share", s["dev_play_share"], session_id=inst["id"], status="held")
    if total_sec > 0 and inst.get("user_id") != dev_id:  # a developer's own play doesn't count toward the 100 hours
        await db.originals.update_one({"id": inst["original_id"]}, {"$inc": {"play_seconds": int(total_sec), "plays": 1}})
    await db.instances.update_one({"id": inst["id"]}, {"$set": {"promo_cost": s["promo_cost"], "player_cost": s["player_cost"]}})
    return s["player_cost"]


def _player_live_cost(inst: dict, cost: float) -> float:
    """What a running session has cost its player so far (an Original's free minutes are excluded)."""
    return gzo.player_cost(cost, inst.get("promo_reserved") or 0) if inst.get("original_id") else cost


# ---------- Gamezone test machines (2026-11-27) ----------
# A VM we already run outside the rental flow (e.g. an E2E Networks image-build VM) gets a PG Connect
# session code, so a tester joins with the code alone: PG Connect's built-in tunnel, automatic
# pairing, then Steam. Never billed (price 0), never destroyed by Productify, no time or idle limit.
# The VM must have the Gamezone image layout and accept the backend's Gamezone SSH key.
class GzTestMachineInput(BaseModel):
    host: str = Field(min_length=7, max_length=15)  # public IPv4
    ssh_port: int = Field(22, ge=1, le=65535)
    wg_port: int = Field(51820, ge=1, le=65535)
    gpu: str = Field("", max_length=40)
    location: str = Field("", max_length=60)
    launcher: str = Field("steam", max_length=10)
    # 2026-12-05: a Gamezone Original to test instead of Steam/Epic. The machine downloads and unpacks it
    # first; PG Connect then opens the game window directly (admin review test, or a tester).
    original_id: str = Field("", max_length=20)


def _test_session_view(inst: dict) -> dict:
    out = {k: inst.get(k) for k in ("id", "join_code", "status", "gpu", "location", "launcher", "vm_host", "created_at",
                                     "original_id", "original_title", "setup_detail")}
    out["connect_url"] = f"productify://connect?code={inst['join_code']}"
    return out


@api.get("/admin/gamezone/test-sessions")
async def admin_list_test_sessions(user=Depends(current_user)):
    require_admin(user)
    rows = await db.instances.find({"test_machine": True, "status": {"$in": ["running", "starting"]}}, {"_id": 0}).to_list(50)
    return [_test_session_view(i) for i in rows]


@api.post("/admin/gamezone/test-sessions")
async def admin_create_test_session(data: GzTestMachineInput, user=Depends(current_user)):
    require_admin(user)
    import ipaddress
    try:
        ip = ipaddress.IPv4Address(data.host.strip())
    except ValueError:
        raise HTTPException(400, "Enter the machine's public IPv4 address.")
    if not ip.is_global:
        raise HTTPException(400, "Enter the machine's public IPv4 address.")
    if data.launcher not in gz_play.LAUNCHERS:
        raise HTTPException(400, "Unknown launcher.")
    original = None
    if data.original_id:
        original = await db.originals.find_one({"id": data.original_id}, {"_id": 0})
        if not original or original.get("status") == "removed":
            raise HTTPException(404, "That Original doesn't exist.")
        latest = gzo.with_pending(original)  # test the newest build, including an update waiting for review
        if not any((latest.get("builds") or {}).get(p) for p in gzo.PLATFORMS):
            raise HTTPException(409, "That Original has no build to test yet.")
    host = str(ip)
    old = await db.instances.find_one({"test_machine": True, "status": "running", "vm_host": host}, {"_id": 0})
    if old:
        raise HTTPException(409, f"This machine already has session code {old['join_code']}. End it first.")
    try:
        ready = await asyncio.to_thread(gz_play.check_ready, host, data.ssh_port)
    except Exception as e:
        logger.warning(f"test machine {host}: check failed: {e}")
        raise HTTPException(502, "Couldn't reach the machine over SSH with the Gamezone key.")
    if not ready.get("ready"):
        raise HTTPException(409, f"The machine isn't ready for Gamezone yet. {ready.get('detail') or ''}".strip())
    now_iso = datetime.now(timezone.utc).isoformat()
    join_code = "".join(secrets.choice(JOIN_CODE_ALPHABET) for _ in range(8))
    doc = {
        "id": f"gt-{uuid.uuid4().hex[:10]}", "kind": "game", "provider": "e2e", "test_machine": True,
        "join_code": join_code, "launcher": data.launcher,
        "gpu": data.gpu.strip() or "GPU", "location": data.location.strip(),
        "user_id": user["id"], "renter_name": user.get("name", "Admin"),
        "template_id": "gamezone-test", "template_name": "Gamezone test machine",
        "hourly_price": 0.0, "base_price": 0.0, "storage_price": 0.0,
        "status": "running", "created_at": now_iso, "started_at": now_iso,
        "total_runtime_seconds": 0, "cost_accumulated": 0.0,
        "vm_host": host, "vm_ssh_port": data.ssh_port, "wg_port": data.wg_port, "wg_host_key": ready["host_key"],
        "logs": [f"[{now_iso[:19]}] Test machine {host} added by {user.get('email', 'an admin')}. Not billed."],
    }
    if original:
        latest = gzo.with_pending(original)
        platform = next(p for p in ("linux", "windows") if (latest.get("builds") or {}).get(p))
        doc.update({"original_id": original["id"], "original_title": original["title"], "original_platform": platform,
                    "status": "starting", "setup_detail": f"Downloading {original['title']} onto the machine"})
    await db.instances.insert_one(doc)
    if original:
        spawn(test_session_prepare_original(doc["id"], latest["builds"][platform], (latest.get("dependencies") or {}).get(platform) or []))
    return _test_session_view(doc)


async def test_session_prepare_original(session_id: str, build: dict, deps=()):
    """Unpack an Original on a test machine; the code works (PG Connect opens the game) once this is done."""
    inst = await db.instances.find_one({"id": session_id}, {"_id": 0})
    url = generate_r2_presigned_download(build["key"], expires_in=7200, bucket=ORIGINALS_BUCKET)
    try:
        if not url:
            raise RuntimeError("the build file isn't in storage")
        await asyncio.to_thread(gz_play.prepare_original, inst["vm_host"], int(inst["vm_ssh_port"]), url,
                                inst["original_platform"], build["exe"], deps)
        now_iso = datetime.now(timezone.utc).isoformat()
        await db.instances.update_one({"id": session_id, "status": "starting"}, {"$set": {"status": "running", "setup_detail": None},
                                      "$push": {"logs": f"[{now_iso[:19]}] {inst['original_title']} is ready. Arcadia opens it directly."}})
    except Exception as e:
        logger.warning(f"test session {session_id}: original setup failed: {e}")
        now_iso = datetime.now(timezone.utc).isoformat()
        await db.instances.update_one({"id": session_id}, {"$set": {
            "status": "terminated", "terminated_at": now_iso, "end_reason": "the game couldn't be set up",
            "setup_detail": str(e)[:200]}})


@api.post("/admin/gamezone/test-sessions/{session_id}/end")
async def admin_end_test_session(session_id: str, user=Depends(current_user)):
    """Retire the session code and disconnect the tester. The VM itself keeps running."""
    require_admin(user)
    inst = await db.instances.find_one({"id": session_id, "test_machine": True, "status": {"$in": ["running", "starting"]}}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "No running test session with that id.")
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.instances.update_one({"id": session_id}, {"$set": {"status": "terminated", "terminated_at": now_iso,
                                                                 "end_reason": "ended by an admin"}})
    GZ_PAIRINGS.pop(inst["join_code"], None)
    try:
        await asyncio.to_thread(gz_play.run, inst["vm_host"], int(inst["vm_ssh_port"]), "/usr/local/sbin/gamezone-wg-peer remove-all", 30)
    except Exception as e:
        logger.warning(f"test session {session_id}: couldn't remove tunnel peers: {e}")
    return {"status": "terminated"}


@api.post("/instances/{inst_id}/exec")
async def instance_exec(inst_id: str, data: InstanceExecInput, user=Depends(current_user)):
    inst = await db.instances.find_one({"id": inst_id}, {"_id": 0})
    if not inst:
        raise HTTPException(404, "Instance not found")

    is_renter = inst.get("user_id") == user["id"]
    is_admin = user.get("role") in ["admin", "sub-admin"]
    if not (is_renter or is_admin):
        raise HTTPException(403, "Access denied to this instance")

    if inst.get("status") != "running":
        raise HTTPException(400, f"Cannot execute command: instance is currently {inst.get('status')}")

    command = (data.command or "").strip()
    code = (data.code or "").strip()

    if not command and not code:
        raise HTTPException(400, "Command or code must be provided")

    start_time = time.time()
    now_iso = datetime.now(timezone.utc).isoformat()

    rental_id = inst.get("rental_id")
    # Commands only ever run inside the renter's container on the host machine, over its tunnel.
    # If the machine is offline there is nowhere safe to run them, so refuse.
    if not host_tunnel_manager.is_connected(rental_id):
        raise HTTPException(503, "The machine for this instance is offline, so commands can't run right now. Try again once it reconnects.")
    try:
        rpc_res = await host_tunnel_manager.send_rpc(
            rental_id,
            action="exec",
            payload={
                "instance_id": inst_id,
                "command": command,
                "code": code,
            },
            timeout=18.0
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"Tunnel exec failed for node {rental_id}: {e}")
        raise HTTPException(502, "The machine didn't respond to the command. Try again.")
    stdout = rpc_res.get("stdout", "")
    stderr = rpc_res.get("stderr", "")
    exit_code = rpc_res.get("exit_code", 0)

    duration = round(time.time() - start_time, 3)

    # Append to instance logs
    log_cmd = (command if command else "python script")[:40]
    log_entry = f"[{now_iso[:19]}] [exec] {log_cmd} (exit: {exit_code}, {duration}s)"
    await db.instances.update_one(
        {"id": inst_id},
        {"$push": {"logs": {"$each": [log_entry], "$slice": -50}}}
    )

    return {
        "ok": True,
        "stdout": stdout,
        "stderr": stderr,
        "exit_code": exit_code,
        "duration_sec": duration,
        "executed_at": now_iso
    }


@api.get("/seller/nodes/telemetry")
async def seller_nodes_telemetry(user=Depends(current_user)):
    nodes = await db.rentals.find({"owner_id": user["id"]}, {"_id": 0}).to_list(100)

    active_instances = await db.instances.find(
        {"seller_id": user["id"]},
        {"_id": 0}
    ).sort("created_at", -1).to_list(100)

    now = datetime.now(timezone.utc)
    total_compute_hours = 0.0
    total_gross_earned = 0.0
    running_count = 0

    for inst in active_instances:
        total_sec = inst.get("total_runtime_seconds", 0)
        if inst.get("status") == "running" and inst.get("started_at"):
            try:
                started = datetime.fromisoformat(inst["started_at"])
                if started.tzinfo is None:
                    started = started.replace(tzinfo=timezone.utc)
                total_sec += max(0, int((now - started).total_seconds()))
            except Exception:
                pass
            running_count += 1
        inst["live_runtime_seconds"] = total_sec
        inst["live_cost"] = round((total_sec / 3600.0) * float(inst.get("hourly_price", 0.5) or 0), 4)
        total_compute_hours += total_sec / 3600.0
        total_gross_earned += inst["live_cost"]

    fee_rate = get_commission_rate(user.get("seller_tier"))
    total_net_earned = round(total_gross_earned * (1.0 - fee_rate), 2)

    # Each machine pairs with its own listing's pairing_token (returned on the node records below).
    return {
        "nodes_count": len(nodes),
        "running_instances_count": running_count,
        "total_compute_hours": round(total_compute_hours, 1),
        "total_gross_earned": round(total_gross_earned, 2),
        "total_net_earned": total_net_earned,
        "active_instances": active_instances,
        "nodes": nodes,
    }


# ============== COMPUTE CREDITS & HOST HARDWARE AUTO-DETECT ==============

@api.post("/credits/topup")
async def topup_credits(data: CreditTopupInput, user=Depends(current_user)):
    # No payment provider is connected yet, so credits can't be bought. Refuse rather than
    # adding unpaid credits (this used to credit any amount for free).
    raise HTTPException(503, "Buying credits isn't available yet: payments aren't live.")


# ---- Razorpay Standard Checkout for credit packs (2026-12-07; test keys until the account is activated).
# Keys live only in env (backend/.env locally, Render in production); the secret never reaches the browser.
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "").strip()
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()
RAZORPAY_WEBHOOK_SECRET = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "").strip()  # set by us in Razorpay's dashboard; not the key secret


class RazorpayOrderInput(BaseModel):
    plan_id: str
    amount_usd: Optional[int] = None  # only for plan_id "custom" (2026-12-26)


class RazorpayVerifyInput(BaseModel):
    razorpay_order_id: str = ""
    razorpay_payment_id: str = ""
    razorpay_signature: str = ""


def razorpay_ready() -> bool:
    return bool(RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)


def credit_plans_for_sale() -> list:
    """Paid packs are on sale only while Razorpay is configured."""
    return [{**p, "available": True} if p["price_usd"] and razorpay_ready() else p for p in CREDIT_PLANS]


@api.post("/payments/razorpay/order")
async def razorpay_create_order(data: RazorpayOrderInput, user=Depends(current_user)):
    if not razorpay_ready():
        raise HTTPException(503, "Payments aren't available right now.")
    if data.plan_id == "custom":
        try:
            plan = credit_store.custom_pack(data.amount_usd)
        except ValueError as e:
            raise HTTPException(400, str(e))
    else:
        plan = next((p for p in CREDIT_PLANS if p["id"] == data.plan_id and p["price_usd"] > 0), None)
    if not plan:
        raise HTTPException(400, "Unknown credit pack.")
    # Credits are priced in USD; Razorpay charges INR at today's rate, rounded up to the rupee.
    amount_paise = int(math.ceil(currency_service.convert(plan["price_usd"], "USD", "INR"))) * 100
    if amount_paise < 100:
        raise HTTPException(400, "Amount is below Razorpay's minimum of ₹1.")
    receipt = f"cr_{uuid.uuid4().hex[:20]}"
    try:
        async with httpx.AsyncClient(timeout=20.0) as http:
            r = await http.post("https://api.razorpay.com/v1/orders", auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
                                json={"amount": amount_paise, "currency": "INR", "receipt": receipt,
                                      "notes": {"user_id": user["id"], "plan_id": plan["id"]}})
    except httpx.HTTPError as e:
        logger.error(f"Razorpay order request failed: {e}")
        raise HTTPException(500, "Couldn't reach the payment provider. Try again.")
    if r.status_code == 401:
        logger.error("Razorpay rejected our API keys (401)")
        raise HTTPException(401, "Payment provider authentication failed.")
    if r.status_code >= 300:
        logger.error(f"Razorpay order error {r.status_code}: {r.text[:300]}")
        raise HTTPException(500, "The payment provider couldn't create the order. Try again.")
    order = r.json()
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.payment_transactions.insert_one({
        "session_id": order["id"], "razorpay_order_id": order["id"], "user_id": user["id"], "kind": "credits",
        "plan_id": plan["id"], "credits": plan["credits"], "price_usd": plan["price_usd"],
        "amount": order["amount"] / 100, "currency": "INR", "provider": "razorpay", "receipt": receipt,
        "status": "initiated", "payment_status": "pending", "created_at": now_iso, "updated_at": now_iso,
    })
    return {"order_id": order["id"], "amount": order["amount"], "currency": order["currency"], "key_id": RAZORPAY_KEY_ID,
            "plan": {"id": plan["id"], "name": plan["name"], "credits": plan["credits"]},
            "prefill": {"name": user.get("name", ""), "email": user.get("email", "")}}


# A payment reaches us three ways: the buyer's browser (verify), Razorpay's webhook, and our own check of
# unfinished orders (2026-12-26: a buyer who closed the tab after paying used to get no credits). All three
# end here, so an order is credited once however many of them arrive.
async def credit_paid_order(tx: dict, payment_id: str) -> bool:
    """Add a paid order's credits; True if this call added them. The credits and the order's id go onto the
    user in one update, so a crash or two calls at once can neither skip the order nor credit it twice."""
    order_id = tx["razorpay_order_id"]
    if tx.get("payment_status") == "paid":
        return False
    res = await db.users.update_one({"id": tx["user_id"], "credited_orders": {"$ne": order_id}},
                                    {"$inc": {"compute_credits": float(tx["credits"])}, "$addToSet": {"credited_orders": order_id}})
    added = bool(getattr(res, "modified_count", 0))
    if not added and not await db.users.find_one({"id": tx["user_id"], "credited_orders": order_id}, {"_id": 0, "id": 1}):
        raise RuntimeError(f"no account to credit for paid order {order_id}")
    await db.payment_transactions.update_one({"razorpay_order_id": order_id}, {"$set": {
        "payment_status": "paid", "status": "completed", "razorpay_payment_id": payment_id,
        "updated_at": datetime.now(timezone.utc).isoformat()}})
    if added:
        await credit_log(tx["user_id"], float(tx["credits"]), "purchase",
                         f"Bought {tx.get('plan_id', 'credit').title()} pack · ₹{tx.get('amount', 0):,.0f}", payment_id)
    return added


async def credit_captured_payment(pay: dict) -> bool:
    """Credit the order behind a payment Razorpay itself reports as captured (webhook or API), if it is one of
    our credit packs and the amount is right."""
    if pay.get("status") != "captured" or pay.get("amount_refunded") or not pay.get("order_id"):
        return False
    tx = await db.payment_transactions.find_one({"razorpay_order_id": pay["order_id"], "kind": "credits"}, {"_id": 0})
    if not tx:
        return False
    if pay.get("currency") != tx["currency"] or int(pay.get("amount") or 0) != round(float(tx["amount"]) * 100):
        logger.error(f"Razorpay payment {pay.get('id')} doesn't match order {pay['order_id']}; not credited")
        return False
    return await credit_paid_order(tx, pay.get("id", ""))


@api.post("/payments/razorpay/webhook")
async def razorpay_webhook(request: Request):
    """Razorpay calls this when a payment is captured, whether or not the buyer's browser is still open."""
    if not RAZORPAY_WEBHOOK_SECRET:
        raise HTTPException(503, "Webhook isn't configured.")
    raw = await request.body()  # the signature covers the exact bytes sent
    expected = hmac.new(RAZORPAY_WEBHOOK_SECRET.encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected.encode(), request.headers.get("X-Razorpay-Signature", "").encode()):
        raise HTTPException(400, "Bad signature.")
    event = json.loads(raw)
    if event.get("event") in ("payment.captured", "order.paid"):
        pay = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
        if await credit_captured_payment(pay):
            logger.info(f"Razorpay webhook credited order {pay.get('order_id')}")
    return {"ok": True}  # an error above returns 5xx, and Razorpay then retries for 24 hours


async def reconcile_razorpay_orders(now: datetime = None) -> int:
    """Ask Razorpay about credit orders still pending after 5 minutes (up to 3 days old) and credit the paid ones."""
    if not razorpay_ready():
        return 0
    now, credited = now or datetime.now(timezone.utc), 0
    pending = await db.payment_transactions.find(
        {"kind": "credits", "provider": "razorpay", "payment_status": "pending",
         "created_at": {"$gte": (now - timedelta(days=3)).isoformat(), "$lte": (now - timedelta(minutes=5)).isoformat()}},
        {"_id": 0, "razorpay_order_id": 1}).to_list(500)
    async with httpx.AsyncClient(timeout=20.0) as http:
        for tx in pending:
            oid = tx["razorpay_order_id"]
            try:
                r = await http.get(f"https://api.razorpay.com/v1/orders/{oid}/payments", auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))
                if r.status_code != 200:
                    logger.warning(f"Razorpay check of {oid}: HTTP {r.status_code}")
                    continue
                for pay in r.json().get("items") or []:
                    if await credit_captured_payment(pay):
                        credited += 1
                        logger.info(f"Razorpay check credited order {oid}")
            except Exception as e:
                logger.warning(f"Razorpay check of {oid} failed: {e}")
    return credited


async def razorpay_reconcile_loop():
    while True:
        await asyncio.sleep(600)
        try:
            await reconcile_razorpay_orders()
        except Exception as e:
            logger.warning(f"razorpay reconcile loop: {e}")
        try:
            await finish_stuck_gifts()
        except Exception as e:
            logger.warning(f"gift recovery: {e}")


@api.post("/payments/razorpay/verify")
async def razorpay_verify_payment(data: RazorpayVerifyInput, user=Depends(current_user)):
    if not (data.razorpay_order_id and data.razorpay_payment_id and data.razorpay_signature):
        raise HTTPException(400, "Missing payment details.")
    if not razorpay_ready():
        raise HTTPException(503, "Payments aren't available right now.")
    expected = hmac.new(RAZORPAY_KEY_SECRET.encode(), f"{data.razorpay_order_id}|{data.razorpay_payment_id}".encode(),
                        hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, data.razorpay_signature):
        logger.warning(f"Razorpay signature mismatch for order {data.razorpay_order_id}")
        raise HTTPException(400, "Payment verification failed. You have not been charged credits; contact billing if money left your account.")
    tx = await db.payment_transactions.find_one({"razorpay_order_id": data.razorpay_order_id, "user_id": user["id"]}, {"_id": 0})
    if not tx:
        raise HTTPException(400, "Unknown order.")
    await credit_paid_order(tx, data.razorpay_payment_id)
    u = await db.users.find_one({"id": user["id"]}) or {}
    return {"ok": True, "added": tx["credits"], "compute_credits": float(u.get("compute_credits", 0.0))}


# ---- Credit store: gifts and codes (2026-12-26; rules in credit_store.py) ----
async def giftable_credits(user_id: str) -> float:
    """Bought credits the user still has and isn't already using on a running machine."""
    rows = await db.credit_ledger.find({"user_id": user_id}, {"_id": 0, "delta": 1, "kind": 1, "at": 1}).sort("at", 1).to_list(20000)
    return max(0.0, round(min(credit_store.bought_left(rows), await spendable_credits(user_id)), 2))


async def gifted_today(user_id: str) -> float:
    since = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    rows = await db.credit_gifts.find({"from_id": user_id, "status": {"$in": ["started", "done"]}, "at": {"$gte": since}},
                                      {"_id": 0, "credits": 1}).to_list(1000)
    return sum(float(r["credits"]) for r in rows)


@api.get("/credits/store")
async def credit_store_view(user=Depends(current_user)):
    """Everything the store page shows. Rupee amounts use today's rate, rounded up as at checkout."""
    def inr(usd):
        return int(math.ceil(currency_service.convert(usd, "USD", "INR")))
    return {
        "packs": [{**{k: p[k] for k in ("id", "name", "price_usd", "credits", "available")}, "inr": inr(p["price_usd"])}
                  for p in credit_plans_for_sale() if p["price_usd"]],
        "custom": {"min": credit_store.CUSTOM_MIN, "max": credit_store.CUSTOM_MAX, "available": razorpay_ready()},
        "inr_rate": currency_service.convert(1.0, "USD", "INR"),
        "test_mode": RAZORPAY_KEY_ID.startswith("rzp_test"),
        "monthly_plans": [{**p, "inr": inr(p["price_usd"]), "available": False} for p in credit_store.MONTHLY_PLANS],
        "free": {"credits": FREE_BETA_CREDITS, "claimed": bool(user.get("free_credits_claimed_at"))},
        "gift": {"giftable": await giftable_credits(user["id"]), "sent_today": await gifted_today(user["id"]),
                 "max": credit_store.GIFT_MAX, "daily_max": credit_store.GIFT_DAILY_MAX},
    }


class CreditGiftInput(BaseModel):
    to: str = Field(min_length=3, max_length=254)
    credits: int
    message: str = Field("", max_length=200)
    request_id: str = Field(min_length=8, max_length=64)  # made by the page once per gift, so a double click sends one


async def _deliver_gift(gift: dict) -> bool:
    """Second half of a gift, after the sender was debited; safe to run again. True if this call delivered it."""
    res = await db.users.update_one({"id": gift["to_id"], "gifts_in": {"$ne": gift["id"]}},
                                    {"$inc": {"compute_credits": float(gift["credits"])}, "$addToSet": {"gifts_in": gift["id"]}})
    delivered = bool(getattr(res, "modified_count", 0))
    await db.credit_gifts.update_one({"id": gift["id"]}, {"$set": {"status": "done"}})
    if delivered:
        note = f": {gift['message']}" if gift.get("message") else ""
        await credit_log(gift["from_id"], -float(gift["credits"]), "gift_out", f"Gift to {gift['to_email']}", gift["id"])
        await credit_log(gift["to_id"], float(gift["credits"]), "gift_in", f"Gift from {gift['from_name']}{note}", gift["id"])
    return delivered


@api.post("/credits/gift")
async def gift_credits(data: CreditGiftInput, user=Depends(current_user)):
    """Move bought credits to another user's balance. They can spend them but not gift them on or cash them out."""
    uid, n = user["id"], data.credits
    if not 1 <= n <= credit_store.GIFT_MAX:
        raise HTTPException(400, f"Send a whole number from 1 to {credit_store.GIFT_MAX}.")
    try:
        message = credit_store.clean_message(data.message)
    except ValueError as e:
        raise HTTPException(400, str(e))
    gift_id = "cg-" + hashlib.sha256(f"{uid}:{data.request_id}".encode()).hexdigest()[:24]
    now = datetime.now(timezone.utc)
    # One gift at a time per sender, so two at once can't both pass the limits below.
    lock = await db.users.update_one({"id": uid, "gift_lock": {"$not": {"$gt": now.isoformat()}}},
                                     {"$set": {"gift_lock": (now + timedelta(seconds=30)).isoformat()}})
    if not getattr(lock, "modified_count", 0):
        raise HTTPException(409, "Your last gift is still being sent. Try again in a moment.")
    try:
        old = await db.credit_gifts.find_one({"id": gift_id}, {"_id": 0})
        if old and old["status"] == "done":
            return {"ok": True, "sent": old["credits"], "to": old["to_email"]}
        if old:
            raise HTTPException(409, "This gift is still being sent. Check your usage in a few minutes.")
        # Limits before the email lookup: only someone with bought credits can learn whether an address has an account.
        have = await giftable_credits(uid)
        if n > have:
            raise HTTPException(402, f"You can gift credits you've bought. You have {have:.2f} of those right now.")
        if await gifted_today(uid) + n > credit_store.GIFT_DAILY_MAX:
            raise HTTPException(429, f"You can gift up to {credit_store.GIFT_DAILY_MAX} credits in 24 hours.")
        to = await db.users.find_one({"email": data.to.strip().lower()}, {"_id": 0})
        if not to or to.get("banned") or email_unverified(to):
            raise HTTPException(404, "No active Productify account uses that email. Ask them to sign up first.")
        if to["id"] == uid:
            raise HTTPException(400, "That's your own account.")
        gift = {"id": gift_id, "from_id": uid, "from_name": (user.get("name") or "A Productify user")[:40], "to_id": to["id"],
                "to_email": to["email"], "credits": n, "message": message, "status": "started", "at": now.isoformat()}
        await db.credit_gifts.insert_one(dict(gift))
        res = await db.users.update_one({"id": uid, "compute_credits": {"$gte": n}, "gifts_out": {"$ne": gift_id}},
                                        {"$inc": {"compute_credits": -float(n)}, "$addToSet": {"gifts_out": gift_id}})
        if not getattr(res, "modified_count", 0):
            await db.credit_gifts.update_one({"id": gift_id}, {"$set": {"status": "cancelled"}})
            raise HTTPException(402, "Your balance changed. Nothing was sent; try again.")
        await _deliver_gift(gift)
        spawn(emailer.gift_received(to["email"], to.get("name") or "there", gift["from_name"], n))
        return {"ok": True, "sent": n, "to": to["email"]}
    finally:
        await db.users.update_one({"id": uid}, {"$set": {"gift_lock": ""}})


async def finish_stuck_gifts(now: datetime = None):
    """A gift cut off by a restart: deliver it if the sender was already debited, otherwise cancel it."""
    before = ((now or datetime.now(timezone.utc)) - timedelta(minutes=2)).isoformat()
    for g in await db.credit_gifts.find({"status": "started", "at": {"$lte": before}}, {"_id": 0}).to_list(100):
        if await db.users.find_one({"id": g["from_id"], "gifts_out": g["id"]}, {"_id": 0, "id": 1}):
            await _deliver_gift(g)
            logger.info(f"gift {g['id']} delivered after an interruption")
        else:
            await db.credit_gifts.update_one({"id": g["id"], "status": "started"}, {"$set": {"status": "cancelled"}})


class CreditCodeInput(BaseModel):
    code: str = Field(min_length=1, max_length=60)


@api.post("/credits/redeem")
async def redeem_credit_code(data: CreditCodeInput, user=Depends(current_user)):
    """Add a code's credits, once per account. Wrong guesses are limited to 10 an hour."""
    now = datetime.now(timezone.utc)
    misses = {"user_id": user["id"], "at": {"$gte": (now - timedelta(hours=1)).isoformat()}}
    if len(await db.credit_code_misses.find(misses, {"_id": 0, "at": 1}).to_list(10)) >= 10:
        raise HTTPException(429, "Too many tries. Wait an hour and try again.")
    try:
        code = credit_store.clean_code(data.code)
    except ValueError:
        code = ""
    row = await db.credit_codes.find_one({"code": code}, {"_id": 0}) if code else None
    if not row or not row["active"] or (row.get("expires_at") and row["expires_at"] < now.isoformat()):
        await db.credit_code_misses.insert_one({"user_id": user["id"], "at": now.isoformat()})
        raise HTTPException(404, "That code isn't valid.")
    if code in (user.get("redeemed_codes") or []):
        raise HTTPException(409, "You've already used this code.")
    took = await db.credit_codes.update_one({"code": code, "active": True, "uses_left": {"$gt": 0}}, {"$inc": {"uses_left": -1}})
    if not getattr(took, "modified_count", 0):
        raise HTTPException(410, "This code has been used up.")
    res = await db.users.update_one({"id": user["id"], "redeemed_codes": {"$ne": code}},
                                    {"$inc": {"compute_credits": float(row["credits"])}, "$addToSet": {"redeemed_codes": code}})
    if not getattr(res, "modified_count", 0):  # the same account, twice at once
        await db.credit_codes.update_one({"code": code}, {"$inc": {"uses_left": 1}})
        raise HTTPException(409, "You've already used this code.")
    await credit_log(user["id"], float(row["credits"]), "code", f"Code {code}", code)
    return {"ok": True, "added": float(row["credits"])}


class AdminCreditCodeInput(BaseModel):
    code: str = Field(min_length=4, max_length=60)
    credits: float = Field(gt=0, le=100)
    uses: int = Field(ge=1, le=1000)
    days: int = Field(30, ge=1, le=365)
    note: str = Field("", max_length=120)


def _require_full_admin(user: dict):
    if user.get("role") != "admin":
        raise HTTPException(403, "Only a full admin can manage credit codes.")


@api.get("/admin/credit-codes")
async def admin_list_credit_codes(user=Depends(current_user)):
    _require_full_admin(user)
    return await db.credit_codes.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)


@api.post("/admin/credit-codes")
async def admin_create_credit_code(data: AdminCreditCodeInput, user=Depends(current_user)):
    _require_full_admin(user)
    try:
        code = credit_store.clean_code(data.code)
    except ValueError as e:
        raise HTTPException(400, str(e))
    if await db.credit_codes.find_one({"code": code}, {"_id": 0, "code": 1}):
        raise HTTPException(409, "That code already exists. Codes can't be reused.")
    now = datetime.now(timezone.utc)
    row = {"code": code, "credits": round(data.credits, 2), "uses": data.uses, "uses_left": data.uses, "active": True, "note": data.note.strip(),
           "expires_at": (now + timedelta(days=data.days)).isoformat(), "created_at": now.isoformat(), "created_by": user.get("email", "")}
    await db.credit_codes.insert_one(dict(row))
    return row


@api.post("/admin/credit-codes/{code}/stop")
async def admin_stop_credit_code(code: str, user=Depends(current_user)):
    _require_full_admin(user)
    res = await db.credit_codes.update_one({"code": code.upper()}, {"$set": {"active": False}})
    if not getattr(res, "modified_count", 0):
        raise HTTPException(404, "Code not found, or already stopped.")
    return {"ok": True}


@api.get("/credits/history")
async def credits_history(limit: int = 100, user=Depends(current_user)):
    """The signed-in user's credit changes (newest first) and their recent card/UPI payments."""
    rows = await db.credit_ledger.find({"user_id": user["id"]}, {"_id": 0}).sort("at", -1).to_list(min(max(limit, 1), 500))
    pays = await db.payment_transactions.find({"user_id": user["id"], "kind": "credits"},
                                              {"_id": 0, "razorpay_order_id": 1, "plan_id": 1, "credits": 1, "amount": 1,
                                               "currency": 1, "payment_status": 1, "created_at": 1}).sort("created_at", -1).to_list(50)
    return {"entries": rows, "payments": pays}


class AdminCreditAdjustInput(BaseModel):
    email: str
    amount: float
    reason: str


@api.get("/admin/payments")
async def admin_payments(status: str = "all", q: str = "", limit: int = 100, user=Depends(current_user)):
    """Credit-pack payments with the buyer's email, plus paid totals (all time, last 30 days, today)."""
    require_admin(user)
    query = {"kind": "credits"}
    if status in ("paid", "pending"):
        query["payment_status"] = status
    txs = await db.payment_transactions.find(query, {"_id": 0}).sort("created_at", -1).to_list(min(max(limit, 1), 500))
    ids = list({t.get("user_id") for t in txs if t.get("user_id")})
    users = {u["id"]: u for u in await db.users.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "email": 1, "name": 1}).to_list(len(ids) or 1)}
    for t in txs:
        u = users.get(t.get("user_id"), {})
        t["email"], t["name"] = u.get("email", ""), u.get("name", "")
    if q.strip():
        ql = q.strip().lower()
        txs = [t for t in txs if ql in (t["email"] + t.get("razorpay_order_id", "") + t.get("razorpay_payment_id", "")).lower()]
    paid = await db.payment_transactions.find({"kind": "credits", "payment_status": "paid"},
                                              {"_id": 0, "amount": 1, "credits": 1, "created_at": 1}).to_list(10000)
    now = datetime.now(timezone.utc)

    def total(since):
        rows = [p for p in paid if not since or str(p.get("created_at", "")) >= since.isoformat()]
        return {"count": len(rows), "inr": round(sum(float(p.get("amount", 0)) for p in rows), 2),
                "credits": round(sum(float(p.get("credits", 0)) for p in rows), 2)}

    balances = await db.users.find({"compute_credits": {"$gt": 0}}, {"_id": 0, "compute_credits": 1}).to_list(100000)
    return {"payments": txs, "mode": "test" if RAZORPAY_KEY_ID.startswith("rzp_test") else ("live" if RAZORPAY_KEY_ID else "off"),
            "totals": {"all": total(None), "30d": total(now - timedelta(days=30)),
                       "today": total(now.replace(hour=0, minute=0, second=0, microsecond=0))},
            "outstanding_credits": round(sum(float(b.get("compute_credits", 0)) for b in balances), 2)}


@api.get("/admin/credits/{user_id}")
async def admin_user_credits(user_id: str, user=Depends(current_user)):
    require_admin(user)
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "id": 1, "email": 1, "name": 1, "compute_credits": 1})
    if not u:
        raise HTTPException(404, "User not found")
    rows = await db.credit_ledger.find({"user_id": user_id}, {"_id": 0}).sort("at", -1).to_list(200)
    return {"user": u, "entries": rows}


@api.post("/admin/credits/adjust")
async def admin_adjust_credits(data: AdminCreditAdjustInput, user=Depends(current_user)):
    """Add (positive) or remove (negative) credits by hand, e.g. a goodwill refund. Always logged with a reason."""
    if user.get("role") != "admin":
        raise HTTPException(403, "Only admins can change balances")
    reason = (data.reason or "").strip()
    if len(reason) < 3:
        raise HTTPException(400, "Give a reason (it is shown in the user's credit history).")
    if not data.amount or abs(data.amount) > 1000:
        raise HTTPException(400, "Amount must be between -1000 and 1000, and not 0.")
    target = await db.users.find_one({"email": data.email.strip().lower()}, {"_id": 0, "id": 1, "compute_credits": 1})
    if not target:
        raise HTTPException(404, "No account with that email")
    if data.amount < 0 and float(target.get("compute_credits", 0)) + data.amount < 0:
        raise HTTPException(400, "That would make the balance negative.")
    await db.users.update_one({"id": target["id"]}, {"$inc": {"compute_credits": round(float(data.amount), 4)}})
    await credit_log(target["id"], data.amount, "adjustment", f"Adjusted by Productify: {reason}", user.get("email", ""))
    u = await db.users.find_one({"id": target["id"]}, {"_id": 0, "compute_credits": 1}) or {}
    return {"ok": True, "compute_credits": float(u.get("compute_credits", 0.0))}


@api.get("/credits/balance")
async def get_credits_balance(user=Depends(current_user)):
    u = await db.users.find_one({"id": user["id"]})
    running = len(await db.instances.find({"user_id": user["id"], "status": "running"}, {"_id": 0, "id": 1}).to_list(100))
    # live = what is spendable right now: running machines are charged when they stop (navbar, 2026-12-09)
    live = round(await spendable_credits(user["id"]), 4) if running else (float(u.get("compute_credits", 0.0)) if u else 0.0)
    return {"compute_credits": float(u.get("compute_credits", 0.0)) if u else 0.0, "live_credits": live,
            "running": running, "free_credits_claimed": bool(u and u.get("free_credits_claimed_at"))}


@api.get("/credits/plans")
async def get_credit_plans():
    return credit_plans_for_sale()


@api.post("/credits/claim-free")
async def claim_free_credits(user=Depends(current_user)):
    """Free tier: one-time beta credit per account. Atomic, so it can't be claimed twice."""
    if not user.get("email_verified") and "password_hash" in user:
        raise HTTPException(403, "Verify your email to claim your free credit. Check your inbox, or resend the email from your account.")
    now_iso = datetime.now(timezone.utc).isoformat()
    res = await db.users.update_one(
        {"id": user["id"], "free_credits_claimed_at": {"$exists": False}},
        {"$set": {"free_credits_claimed_at": now_iso}, "$inc": {"compute_credits": FREE_BETA_CREDITS}},
    )
    if not getattr(res, "modified_count", 0):
        raise HTTPException(409, "You've already claimed your free credits.")
    await credit_log(user["id"], FREE_BETA_CREDITS, "free", "Free beta credit")
    u = await db.users.find_one({"id": user["id"]}) or {}
    return {"ok": True, "added": FREE_BETA_CREDITS, "compute_credits": float(u.get("compute_credits", 0.0))}


@api.post("/host/auto-detect")
async def auto_detect_hardware(data: Optional[HostHardwareDetectionInput] = None, user=Depends(current_user)):
    now_iso = datetime.now(timezone.utc).isoformat()

    # If real physical hardware specs are sent by the local Productify Agent
    if data and data.real_specs:
        rs = data.real_specs
        gpu_name = rs.get("gpu") or "Standard Compute Node"
        vram = rs.get("vram") or "8 GB"
        cpu = rs.get("cpu") or "Multi-Core CPU"
        ram_gb = rs.get("ram_gb") or 16
        storage_free = rs.get("storage_free_gb") or 50
        driver = rs.get("driver_version") or "Standard"
        temp = rs.get("temperature_c") or 42
        pci_bus = rs.get("pci_bus") or "0000:01:00.0"

        # Calculate fair market pricing based on genuine GPU & VRAM
        gpu_lower = gpu_name.lower()
        if "h100" in gpu_lower:
            suggested = 3.50
        elif "a100" in gpu_lower:
            suggested = 2.20
        elif "4090" in gpu_lower:
            suggested = 0.65
        elif "4080" in gpu_lower:
            suggested = 0.48
        elif "3090" in gpu_lower:
            suggested = 0.38
        elif "3080" in gpu_lower:
            suggested = 0.28
        elif "4070" in gpu_lower or "3070" in gpu_lower:
            suggested = 0.22
        elif "3060" in gpu_lower or "4060" in gpu_lower:
            suggested = 0.18
        elif "920m" in gpu_lower or "1050" in gpu_lower or "1030" in gpu_lower or "gtx" in gpu_lower:
            suggested = 0.10
        elif "rtx" in gpu_lower or "quadro" in gpu_lower or "tesla" in gpu_lower:
            suggested = 0.25
        else:
            suggested = 0.12

        gaming_ready = bool(rs.get("gaming_ready", False))
        sunshine_ok = bool(rs.get("sunshine_installed", False))
        vigem_ok = bool(rs.get("vigem_installed", False))
        firewall_ok = bool(rs.get("firewall_ready", False))
        node_id_val = rs.get("node_id") or ""
        wan_ip_val = rs.get("wan_ip") or ""

        gaming_tag = " [Cloud Gaming Ready]" if gaming_ready else ""
        detected = {
            "gpu": gpu_name,
            "vram": vram,
            "cpu": f"{cpu} ({rs.get('cpu_count', 4)} cores)",
            "ram": f"{ram_gb} GB RAM",
            "storage": f"{storage_free} GB Free Scratch NVMe",
            "bandwidth": "1 Gbps Symmetrical",
            "driver_version": driver,
            "suggested_price": suggested,
            "description": f"Verified physical machine equipped with {gpu_name} ({vram} VRAM) and {cpu}. Hardware verified via Productify Host Agent.{gaming_tag}",
            "gaming_ready": gaming_ready,
            "sunshine_installed": sunshine_ok,
            "vigem_installed": vigem_ok,
            "firewall_ready": firewall_ok,
            "node_id": node_id_val,
            "wan_ip": wan_ip_val,
        }

        sig_token = f"hw_real_sig_{user['id'][:6]}_{uuid.uuid4().hex[:10]}"
        return {
            "status": "verified",
            "real_hardware": True,
            "hardware_signature": sig_token,
            "probed_at": now_iso,
            "specs": detected,
            "daemon_status": "online",
            "pci_bus": pci_bus,
            "temperature_c": temp,
            "power_limit_w": rs.get("power_limit_w", 250),
            "gaming_ready": gaming_ready,
            "node_id": node_id_val,
            "wan_ip": wan_ip_val,
        }

    # Productify Node isn't running on the seller's machine, so there is nothing to detect.
    # Say so instead of inventing a GPU (this used to return a random RTX 4090 / A100 as "verified").
    return {
        "status": "not_detected",
        "real_hardware": False,
        "hardware_signature": None,
        "probed_at": now_iso,
        "specs": None,
        "daemon_status": "offline",
        "note": "Productify Node isn't running on this computer. Start it, then try again, or enter the specs yourself.",
    }


@api.get("/agent.py")
async def download_agent_script():
    agent_path = os.path.join(ROOT_DIR, "scripts", "productify_agent.py")
    if not os.path.exists(agent_path):
        agent_path = os.path.join(ROOT_DIR, "..", "scripts", "productify_agent.py")
    if os.path.exists(agent_path):
        with open(agent_path, "r", encoding="utf-8") as f:
            content = f.read()
        return PlainTextResponse(content, media_type="text/x-python")
    raise HTTPException(404, "Agent script not found")


@api.get("/ProductifyNode.exe")
async def download_productify_node():
    paths = [
        os.path.join(ROOT_DIR, "..", "Productify-Node", "ProductifyNode.exe"),
        os.path.join(ROOT_DIR, "..", "frontend", "public", "ProductifyNode.exe"),
        os.path.join(ROOT_DIR, "..", "Productify-Node", "dist", "ProductifyNode.exe"),
    ]
    for p in paths:
        if os.path.exists(p):
            return FileResponse(p, filename="ProductifyNode.exe", media_type="application/vnd.microsoft.portable-executable")
    raise HTTPException(404, "ProductifyNode.exe not found on server")


# ============== SEED ==============
# One-time cleanup (approved by the site owner on 2026-10-18): the demo products/GPUs from the original
# template and the prototype test GPUs. Exact ids only; once they're gone this does nothing.
MOCK_PRODUCT_IDS = ["p1", "p2", "p3", "p4", "p5", "p6"]
MOCK_RENTAL_IDS = [
    "r1", "r2", "r3",
    "a92b72ff-e756-4d35-91ce-521133888641",  # "check test 1"
    "76247fda-8492-4191-871e-9241ee78e3f0",  # GeForce 920M (admin test)
    "ea422ef4-c583-40d0-8af3-ddadc570e466",  # GeForce 920M (admin test)
    "b8c02cf0-eb0c-407c-b575-1f4c6cf73d23",  # GeForce 920M (prototype test, owner's account)
]


async def remove_mock_listings():
    p = await db.products.delete_many({"id": {"$in": MOCK_PRODUCT_IDS}})
    r = await db.rentals.delete_many({"id": {"$in": MOCK_RENTAL_IDS}})
    await db.nodes.delete_many({"rental_id": {"$in": MOCK_RENTAL_IDS}})
    if p.deleted_count or r.deleted_count:
        logger.warning(f"Removed mock listings: {p.deleted_count} products, {r.deleted_count} GPUs")


async def seed():
    admin_email, admin_password = os.environ["ADMIN_EMAIL"], os.environ["ADMIN_PASSWORD"]
    existing_admin = await db.users.find_one({"email": admin_email})
    if not existing_admin:
        await db.users.insert_one({
            "id": "admin-productify",
            "email": admin_email,
            "name": "Productify Admin",
            "role": "admin",
            "password_hash": bcrypt.hashpw(admin_password.encode(), bcrypt.gensalt()).decode(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
    # Seed current policy versions if missing
    if not await db.policy_versions.find_one({"id": "current"}):
        await db.policy_versions.insert_one({
            "id": "current",
            "versions": {"terms": "2026-02-20", "privacy": "2026-02-20", "refunds": "2026-02-20", "acceptable_use": "2026-02-20", "cookies": "2026-02-20"},
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    # Demo products and GPU listings are no longer seeded: the shop shows real listings only.
    if await db.games.count_documents({}) == 0:
        await db.games.insert_many([dict(g) for g in CURATED_GAMES])
        logger.info(f"Seeded {len(CURATED_GAMES)} games into db.games")


# ==============================================================================
# GAMEZONE: PUBLIC CLOUD GAMING LIBRARY ENDPOINTS
# ==============================================================================

@api.get("/games")
async def list_games(
    genre: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    featured_only: bool = False
):
    """Return public catalog of ready-to-play games with hourly credit rates."""
    query = {"status": "published"}
    if genre and genre.lower() != "all":
        query["genre"] = {"$regex": genre, "$options": "i"}
    if q and q.strip():
        search_regex = {"$regex": q.strip(), "$options": "i"}
        query["$or"] = [
            {"title": search_regex},
            {"description": search_regex},
            {"tags": search_regex},
        ]
    if featured_only:
        query["featured"] = True

    games = await db.games.find(query, {"_id": 0}).sort("plays_count", -1).to_list(100)
    if not games:
        games = [g for g in CURATED_GAMES if g.get("status") == "published"]

    # Annotate with real-time local currency pricing
    for g in games:
        rate = float(g.get("hourly_rate_credits", 1.0))
        g["rate_usd"] = rate
        g["rate_inr"] = currency_service.convert(rate, "USD", "INR")
        g["rate_eur"] = currency_service.convert(rate, "USD", "EUR")

    return {
        "ok": True,
        "count": len(games),
        "games": games,
        "genres": ["All", "Action / FPS", "Action / RPG", "Racing / Arcade", "RPG / Adventure", "Competitive FPS", "Simulation", "Indie"]
    }


@api.get("/games/{game_id}")
async def get_game_details(game_id: str):
    """Get full details, system requirements, and pricing for a single game."""
    game = await db.games.find_one({"id": game_id}, {"_id": 0})
    if not game:
        game = next((g for g in CURATED_GAMES if g["id"] == game_id), None)
        if not game:
            raise HTTPException(404, "Game not found in library")

    rate = float(game.get("hourly_rate_credits", 1.0))
    game_out = dict(game)
    game_out["rate_usd"] = rate
    game_out["rate_inr"] = currency_service.convert(rate, "USD", "INR")
    game_out["rate_eur"] = currency_service.convert(rate, "USD", "EUR")
    return {"ok": True, "game": game_out}


@api.get("/games/{game_id}/hosts")
async def get_game_hosts(game_id: str):
    """List all host machines with real-time online/offline presence for the Gamezone Host Selection view."""
    game = await db.games.find_one({"id": game_id}, {"_id": 0})
    if not game:
        game = next((g for g in CURATED_GAMES if g["id"] == game_id or g.get("slug") == game_id), None)
    if not game:
        game = await db.games.find_one({"$or": [{"slug": game_id}, {"title": {"$regex": f"^{re.escape(game_id)}$", "$options": "i"}}]}, {"_id": 0})
    if not game:
        raise HTTPException(404, "Game not found in library")

    all_rentals = await db.rentals.find({"status": "approved"}, {"_id": 0}).to_list(100)
    if not all_rentals:
        all_rentals = await db.rentals.find({}, {"_id": 0}).to_list(100)

    hosts = []
    for r in all_rentals:
        rid = r.get("id", "")
        is_online = host_tunnel_manager.is_connected(rid)
        gpu_name = r.get("gpu") or "High-Performance GPU"
        vram_str = r.get("vram") or "8 GB"
        cpu_name = r.get("cpu") or "High-Speed vCPU"
        ram_str = r.get("ram") or "16 GB"
        price_hr = float(r.get("price", 0.60))

        hosts.append({
            "id": rid,
            "title": r.get("title") or f"{gpu_name} Host Node",
            "gpu": gpu_name,
            "vram": vram_str,
            "cpu": cpu_name,
            "ram": ram_str,
            "price": price_hr,
            "region": r.get("location") or r.get("region") or "Auto / Global Edge",
            "is_online": is_online,
            "ping_ms": 22 if is_online else 0,
            "can_run": True,
            "status": "online" if is_online else "offline",
            "host_ip": r.get("host_ip", "127.0.0.1"),
        })

    # Sort: Online hosts first (glowing green), then by price
    hosts.sort(key=lambda h: (not h["is_online"], h["price"]))

    rate = float(game.get("hourly_rate_credits", 1.0))
    game_summary = {
        "id": game.get("id"),
        "title": game.get("title"),
        "cover_image": game.get("cover_image") or game.get("image"),
        "banner_image": game.get("banner_image") or game.get("cover_image"),
        "genre": game.get("genre"),
        "description": game.get("description"),
        "rate_credits": rate,
        "rate_usd": rate,
        "rate_inr": currency_service.convert(rate, "USD", "INR"),
        "rate_eur": currency_service.convert(rate, "USD", "EUR"),
        "has_package": bool(game.get("r2_key") or game.get("package_url")),
        "package_size_bytes": game.get("package_size_bytes", 0),
        "min_vram": game.get("min_vram", "4 GB"),
        "recommended_gpu": game.get("recommended_gpu", "GTX 1650 or higher"),
    }

    return {
        "ok": True,
        "game": game_summary,
        "hosts": hosts,
        "online_count": sum(1 for h in hosts if h["is_online"]),
        "total_hosts": len(hosts)
    }


@api.get("/games/{game_id}/download-ticket")
async def get_game_download_ticket(game_id: str, user=Depends(current_user)):
    """Generate high-speed presigned download URL from Cloudflare R2 for game client."""
    game = await db.games.find_one({"id": game_id}, {"_id": 0})
    if not game:
        game = next((g for g in CURATED_GAMES if g["id"] == game_id), None)
    if not game:
        raise HTTPException(404, "Game not found")

    r2_key = game.get("r2_key")
    if r2_key:
        ticket_url = generate_r2_presigned_download(r2_key, expires_in=7200)
    else:
        ticket_url = game.get("package_url")

    if not ticket_url:
        raise HTTPException(404, "No downloadable package found for this game")

    return {
        "ok": True,
        "game_id": game_id,
        "download_url": ticket_url,
        "executable_path": game.get("executable_path", ""),
        "size_bytes": game.get("package_size_bytes", 0),
        "expires_in": 7200,
    }


@api.post("/games/submit")
async def submit_community_game(data: GameSubmitInput, user=Depends(current_user)):
    """User submits a game to the public library for manual safety & malware checks."""
    sub_id = f"gsub-{uuid.uuid4().hex[:10]}"
    doc = {
        "id": sub_id,
        "user_id": user["id"],
        "user_name": user.get("name", "Creator"),
        "user_email": user.get("email"),
        "title": data.title.strip(),
        "genre": data.genre.strip(),
        "description": data.description.strip(),
        "package_url": data.package_url.strip(),
        "version": data.version.strip(),
        "min_gpu": data.min_gpu.strip(),
        "suggested_hourly_rate": round(data.suggested_hourly_rate, 2),
        "cover_image": data.cover_image or "https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=900&auto=format&fit=crop",
        "safety_checklist": {
            "antivirus_scanned": False,
            "no_crypto_miners": False,
            "headless_gpu_tested": False,
            "content_policy_passed": False,
            "admin_notes": ""
        },
        "status": "pending_review",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.game_submissions.insert_one(doc)
    return {
        "ok": True,
        "submission_id": sub_id,
        "status": "pending_review",
        "message": "Game submitted! It is now in the manual safety review queue."
    }


@api.get("/games/my-submissions")
async def list_my_submissions(user=Depends(current_user)):
    """Get list of games submitted to the library by the current user and their review status."""
    subs = await db.game_submissions.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return {"ok": True, "submissions": subs}


# ==============================================================================
# GAMEZONE: PRIVATE GAME VAULT ("PLAY YOUR GAME") ENDPOINTS
# ==============================================================================

@api.get("/games/private")
async def list_user_private_games(user=Depends(current_user)):
    """List all private games uploaded by the authenticated user (strictly private to user_id)."""
    games = await db.user_private_games.find({"user_id": user["id"]}, {"_id": 0}).sort("uploaded_at", -1).to_list(100)
    return {"ok": True, "private_games": games}


@api.post("/games/private/upload")
async def upload_user_private_game(data: PrivateGameUploadInput, user=Depends(current_user)):
    """Register a private game upload package for the user."""
    pgame_id = f"pgame-{uuid.uuid4().hex[:10]}"
    doc = {
        "id": pgame_id,
        "user_id": user["id"],
        "title": data.title.strip(),
        "package_url": data.package_url.strip(),
        "package_size_gb": round(data.package_size_gb, 2),
        "launch_executable": data.launch_executable.strip(),
        "description": data.description.strip() if data.description else "",
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "last_played_at": None,
        "play_count": 0,
    }
    await db.user_private_games.insert_one(doc)
    doc_out = {k: v for k, v in doc.items() if k != "_id"}
    return {"ok": True, "private_game": doc_out}


@api.delete("/games/private/{pgame_id}")
async def delete_user_private_game(pgame_id: str, user=Depends(current_user)):
    """Delete a private game belonging to the user."""
    res = await db.user_private_games.delete_one({"id": pgame_id, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "Private game not found or unauthorized")
    return {"ok": True, "message": "Private game deleted"}


@api.post("/games/private/quote")
async def get_private_game_pricing_quote(data: PrivateGameQuoteInput, user=Depends(current_user)):
    """Calculate exact transparent price breakdown (GPU rate + 10% platform fee + 5% taxes)."""
    rental = await db.rentals.find_one({"id": data.rental_id}, {"_id": 0})
    if not rental:
        raise HTTPException(404, "Target GPU rental node not found")

    gpu_rate = float(rental.get("price", 0.60))
    pricing = calculate_private_game_pricing(gpu_rate)
    return {
        "ok": True,
        "rental_id": rental["id"],
        "gpu": rental.get("gpu", "NVIDIA GPU"),
        "vram": rental.get("vram", "24 GB"),
        "pricing": pricing
    }


# ==============================================================================
# GAMEZONE: SESSION EXECUTION & REMOTE HYPERVISOR DISPATCH
# ==============================================================================

@api.post("/games/play")
async def launch_game_session(data: GamePlayLaunchInput, user=Depends(current_user)):
    """Spin up remote gaming container on an isolated host GPU node."""
    # Disabled: the current Node app streams the seller's real desktop (with input control) rather
    # than an isolated session. Off until game hosting runs in a per-session VM.
    raise HTTPException(503, "Gamezone is paused while we rebuild game hosting to keep sellers' computers safe.")
    is_private = bool(data.private_game_id)
    game_title = "Cloud Game"
    hourly_rate = 1.0
    pricing_breakdown = {}
    docker_image = "productify/game-runner:generic"
    game_package_url = None
    rental = None

    if is_private:
        pgame = await db.user_private_games.find_one({"id": data.private_game_id, "user_id": user["id"]}, {"_id": 0})
        if not pgame:
            raise HTTPException(404, "Private game not found")
        game_title = pgame["title"]
        game_package_url = pgame.get("package_url")

        if data.rental_id:
            rental = await db.rentals.find_one({"id": data.rental_id}, {"_id": 0})
        if not rental:
            rental = await db.rentals.find_one({"is_online": True}, {"_id": 0}) or await db.rentals.find_one({}, {"_id": 0})
        if not rental:
            raise HTTPException(503, "No GPU nodes available to run game")

        gpu_base = float(rental.get("price", 0.60))
        pricing_breakdown = calculate_private_game_pricing(gpu_base)
        hourly_rate = pricing_breakdown["total_hourly_credits"]
        docker_image = "productify/game-runner:proton-wine"
    else:
        if not data.game_id:
            raise HTTPException(400, "game_id or private_game_id required")
        game = await db.games.find_one({"id": data.game_id}, {"_id": 0})
        if not game:
            game = next((g for g in CURATED_GAMES if g["id"] == data.game_id or g.get("slug") == data.game_id), None)
        if not game:
            game = await db.games.find_one({"$or": [{"slug": data.game_id}, {"title": {"$regex": f"^{re.escape(data.game_id)}$", "$options": "i"}}]}, {"_id": 0})
        if not game and data.game_id:
            clean_gid = data.game_id.lower().replace("-", "").replace(" ", "")
            game = next((g for g in CURATED_GAMES if g["slug"].replace("-", "") in clean_gid or clean_gid in g["title"].lower().replace(" ", "")), None)
        if not game:
            raise HTTPException(404, "Game not found in library")

        game_title = game["title"]
        hourly_rate = float(game.get("hourly_rate_credits", 1.0))
        docker_image = game.get("docker_image", "productify/game-runner:latest")
        pricing_breakdown = {
            "total_hourly_credits": hourly_rate,
            "total_hourly_usd": hourly_rate,
            "pricing_model": "library_fixed_rate"
        }

        # Resolve game package URL (prefer R2 presigned download ticket)
        r2_key = game.get("r2_key", "")
        if r2_key:
            game_package_url = generate_r2_presigned_download(r2_key, expires_in=7200)
        elif game.get("package_url"):
            game_package_url = game.get("package_url")
        executable_rel_path = game.get("executable_path") or game.get("launch_command") or ""

        if data.rental_id:
            rental = await db.rentals.find_one({"id": data.rental_id}, {"_id": 0})
        if not rental:
            # Pick the first actively connected online host
            all_approved = await db.rentals.find({"status": "approved"}, {"_id": 0}).to_list(50)
            for r in all_approved:
                if host_tunnel_manager.is_connected(r.get("id")):
                    rental = r
                    break
        if not rental:
            rental = await db.rentals.find_one({"is_online": True}, {"_id": 0}) or await db.rentals.find_one({}, {"_id": 0})

    rental_id = rental.get("id", "r1") if rental else "r1"
    session_id = f"gsess-{uuid.uuid4().hex[:10]}"
    now_iso = datetime.now(timezone.utc).isoformat()

    tunnel_connected = host_tunnel_manager.is_connected(rental_id)
    container_id = f"docker-game-{session_id[:8]}"
    streaming_info = {}

    if tunnel_connected:
        try:
            rpc_res = await host_tunnel_manager.send_rpc(
                rental_id,
                action="launch_game_container",
                payload={
                    "session_id": session_id,
                    "game_id": data.game_id or (pgame.get("id") if is_private else "game"),
                    "game_title": game_title,
                    "docker_image": docker_image,
                    "game_package_url": game_package_url,
                    "executable_rel_path": executable_rel_path if not is_private else (pgame.get("launch_executable", "") if pgame else ""),
                    "r2_key": r2_key if not is_private else "",
                    "is_private": is_private,
                },
                timeout=25.0
            )
            if rpc_res and not rpc_res.get("ok"):
                err_msg = rpc_res.get("error") or "Host machine failed to start game container."
                raise HTTPException(status_code=400, detail=err_msg)

            container_id = rpc_res.get("container_id", container_id)
            if rpc_res.get("streaming"):
                streaming_info = rpc_res["streaming"]
        except HTTPException:
            raise
        except Exception as e:
            logger.warning(f"Could not dispatch game RPC immediately: {e}")

    if not streaming_info:
        host_ip = rental.get("host_ip", "127.0.0.1") if rental else "127.0.0.1"
        fallback_pin = f"{random.randint(1000, 9999)}"
        streaming_info = {
            "ok": True,
            "session_id": session_id,
            "game_title": game_title,
            "wan_ip": host_ip,
            "lan_ip": "192.168.1.4",
            "port": 47989,
            "web_port": 48080,
            "pin": fallback_pin,
            "web_username": "admin",
            "web_password": "admin",
            "moonlight_uri": f"moonlight://{host_ip}:47989?pin={fallback_pin}",
            "stream_url": f"http://{host_ip}:48080/",
            "lan_stream_url": f"http://192.168.1.4:48080/",
            "status": "streaming"
        }

    session_doc = {
        "id": session_id,
        "user_id": user["id"],
        "user_name": user.get("name", "Gamer"),
        "game_id": data.game_id,
        "private_game_id": data.private_game_id,
        "game_title": game_title,
        "is_private": is_private,
        "rental_id": rental_id,
        "gpu": rental.get("gpu", "NVIDIA RTX 4090") if rental else "NVIDIA RTX 4090",
        "vram": rental.get("vram", "24 GB") if rental else "24 GB",
        "container_id": container_id,
        "status": "running",
        "hourly_rate_credits": hourly_rate,
        "pricing_breakdown": pricing_breakdown,
        "stream_url": f"/gamezone/stream/{session_id}",
        "streaming": streaming_info,
        "tunnel_connected": tunnel_connected,
        "started_at": now_iso,
        "ended_at": None,
        "total_play_seconds": 0.0,
        "total_credits_spent": 0.0,
    }
    await db.game_sessions.insert_one(session_doc)

    if not is_private and data.game_id:
        await db.games.update_one({"id": data.game_id}, {"$inc": {"plays_count": 1}})
    elif is_private and data.private_game_id:
        await db.user_private_games.update_one(
            {"id": data.private_game_id},
            {"$set": {"last_played_at": now_iso}, "$inc": {"play_count": 1}}
        )

    out = {k: v for k, v in session_doc.items() if k != "_id"}
    return {"ok": True, "session": out}


@api.get("/games/session/{session_id}/status")
async def get_game_session_status(session_id: str, user=Depends(current_user)):
    """Fetch live gameplay heartbeat, elapsed seconds, and live credit meter."""
    session = await db.game_sessions.find_one({"id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(404, "Game session not found")

    is_owner = session.get("user_id") == user["id"]
    is_admin = user.get("role") in ["admin", "sub-admin"]
    if not (is_owner or is_admin):
        raise HTTPException(403, "Access denied")

    elapsed_sec = float(session.get("total_play_seconds", 0.0))
    if session.get("status") == "running" and session.get("started_at"):
        try:
            started = datetime.fromisoformat(session["started_at"])
            if started.tzinfo is None:
                started = started.replace(tzinfo=timezone.utc)
            elapsed_sec += max(0.0, (datetime.now(timezone.utc) - started).total_seconds())
        except Exception:
            pass

    cost_info = calculate_session_metered_cost(
        session.get("hourly_rate_credits", 1.0),
        elapsed_sec
    )

    return {
        "ok": True,
        "session": session,
        "elapsed_seconds": round(elapsed_sec, 1),
        "live_cost_credits": cost_info["cost_credits"],
        "formatted_cost": cost_info["formatted_cost"],
        "status": session.get("status", "running")
    }


@api.get("/games/session/{session_id}/stream-credentials")
async def get_game_stream_credentials(session_id: str, user=Depends(current_user)):
    """Fetch live Sunshine/Moonlight streaming connection parameters and pairing PIN."""
    session = await db.game_sessions.find_one({"id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(404, "Game session not found")

    is_owner = session.get("user_id") == user["id"]
    is_admin = user.get("role") in ["admin", "sub-admin"]
    if not (is_owner or is_admin):
        raise HTTPException(403, "Access denied")

    streaming = session.get("streaming") or {}
    wan_ip = streaming.get("wan_ip") or "127.0.0.1"
    lan_ip = streaming.get("lan_ip") or "192.168.1.4"
    port = streaming.get("port") or 47989
    web_port = streaming.get("web_port") or 48080
    pin = streaming.get("pin") or "0000"
    web_username = streaming.get("web_username") or "admin"
    web_password = streaming.get("web_password") or "admin"

    # If wan_ip is fallback 127.0.0.1, check live host tunnel node metadata or rental record
    rental_id = session.get("rental_id")
    if (wan_ip == "127.0.0.1" or not wan_ip) and rental_id:
        meta = host_tunnel_manager.node_meta.get(rental_id, {})
        discovered_ip = meta.get("public_ip") or meta.get("wan_ip")
        if not discovered_ip:
            rental = await db.rentals.find_one({"id": rental_id}, {"_id": 0})
            if rental and rental.get("host_ip") and rental.get("host_ip") != "127.0.0.1":
                discovered_ip = rental.get("host_ip")
        if discovered_ip:
            wan_ip = discovered_ip

    stream_url = streaming.get("stream_url") or f"http://{wan_ip}:{web_port}/"
    lan_stream_url = streaming.get("lan_stream_url") or f"http://{lan_ip}:{web_port}/"
    moonlight_uri = streaming.get("moonlight_uri") or f"moonlight://{wan_ip}:{port}?pin={pin}"

    return {
        "ok": True,
        "session_id": session_id,
        "wan_ip": wan_ip,
        "lan_ip": lan_ip,
        "port": port,
        "web_port": web_port,
        "pin": pin,
        "web_username": web_username,
        "web_password": web_password,
        "moonlight_uri": moonlight_uri,
        "stream_url": stream_url,
        "lan_stream_url": lan_stream_url,
        "status": session.get("status", "running"),
        "game_title": session.get("game_title", "Cloud Game"),
        "ready": bool(streaming.get("ok", False) or (wan_ip and wan_ip != "127.0.0.1"))
    }


@api.post("/games/session/{session_id}/stop")
async def stop_game_session(session_id: str, user=Depends(current_user)):
    """Terminate the gaming container and finalize credit deduction."""
    session = await db.game_sessions.find_one({"id": session_id}, {"_id": 0})
    if not session:
        raise HTTPException(404, "Game session not found")

    is_owner = session.get("user_id") == user["id"]
    is_admin = user.get("role") in ["admin", "sub-admin"]
    if not (is_owner or is_admin):
        raise HTTPException(403, "Access denied")

    if session.get("status") == "terminated":
        return {"ok": True, "status": "terminated", "session": session}

    now = datetime.now(timezone.utc)
    started = datetime.fromisoformat(session.get("started_at", now.isoformat()))
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    total_sec = max(0.0, (now - started).total_seconds())

    cost_info = calculate_session_metered_cost(
        session.get("hourly_rate_credits", 1.0),
        total_sec
    )
    final_cost = cost_info["cost_credits"]

    rental_id = session.get("rental_id")
    if rental_id and host_tunnel_manager.is_connected(rental_id):
        try:
            await host_tunnel_manager.send_rpc(
                rental_id,
                action="stop_game_container",
                payload={"session_id": session_id, "container_id": session.get("container_id")},
                timeout=10.0
            )
        except Exception as e:
            logger.warning(f"Could not stop container on host: {e}")

    await db.game_sessions.update_one(
        {"id": session_id},
        {"$set": {
            "status": "terminated",
            "ended_at": now.isoformat(),
            "total_play_seconds": round(total_sec, 1),
            "total_credits_spent": final_cost,
        }}
    )

    return {
        "ok": True,
        "status": "terminated",
        "play_seconds": round(total_sec, 1),
        "credits_deducted": final_cost,
        "formatted_cost": cost_info["formatted_cost"]
    }


# ==============================================================================
# GAMEZONE: ADMIN MANAGEMENT ENDPOINTS
# ==============================================================================

@api.get("/admin/games")
async def admin_list_games(user=Depends(current_user)):
    """Admin: Return all games in the library."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    games = await db.games.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    if not games:
        games = list(CURATED_GAMES)
    return {"ok": True, "games": games}


@api.post("/admin/games")
async def admin_add_game(data: GameCreateInput, user=Depends(current_user)):
    """Admin: Insert a new curated game into the Gamezone library."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")

    game_id = f"game-{uuid.uuid4().hex[:10]}"
    doc = {
        "id": game_id,
        "title": data.title.strip(),
        "slug": data.title.lower().replace(" ", "-").replace(":", ""),
        "genre": data.genre.strip(),
        "description": data.description.strip(),
        "cover_image": data.cover_image or "https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=900&auto=format&fit=crop",
        "banner_image": data.banner_image or data.cover_image or "https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=1400&auto=format&fit=crop",
        "hourly_rate_credits": round(data.hourly_rate_credits, 2),
        "min_gpu_vram": data.min_gpu_vram,
        "recommended_gpu": data.recommended_gpu,
        "docker_image": data.docker_image,
        "storage_required_gb": data.storage_required_gb,
        "tags": data.tags,
        "featured": data.featured,
        "status": data.status,
        "plays_count": 0,
        "added_by": user["id"],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.games.insert_one(doc)
    doc_out = {k: v for k, v in doc.items() if k != "_id"}
    return {"ok": True, "game": doc_out}


@api.put("/admin/games/{game_id}")
async def admin_update_game_pricing(game_id: str, data: GameUpdatePriceInput, user=Depends(current_user)):
    """Admin: Update hourly price, visibility status, or featured toggle."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")

    update_fields = {"hourly_rate_credits": round(data.hourly_rate_credits, 2)}
    if data.featured is not None:
        update_fields["featured"] = data.featured
    if data.status:
        update_fields["status"] = data.status

    res = await db.games.update_one({"id": game_id}, {"$set": update_fields})
    if res.matched_count == 0:
        seed_game = next((g for g in CURATED_GAMES if g["id"] == game_id), None)
        if seed_game:
            new_doc = dict(seed_game)
            new_doc.update(update_fields)
            await db.games.insert_one(new_doc)
        else:
            raise HTTPException(404, "Game not found")

    return {"ok": True, "message": "Game pricing and status updated"}


@api.delete("/admin/games/{game_id}")
async def admin_delete_game(game_id: str, user=Depends(current_user)):
    """Admin: Remove a game from the library."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")
    await db.games.delete_one({"id": game_id})
    return {"ok": True, "message": "Game deleted"}


class GamePresignUploadInput(BaseModel):
    game_id: str
    filename: str
    content_type: Optional[str] = "application/zip"
    file_size: Optional[int] = 0


@api.post("/admin/games/presign-upload")
async def presign_game_upload(data: GamePresignUploadInput, user=Depends(current_user)):
    """Generate direct presigned PUT upload URL to Cloudflare R2 for multi-GB game archives."""
    if user.get("role") not in ["admin", "seller", "sub-admin"]:
        raise HTTPException(403, "Admin or Seller privileges required to upload game packages")

    clean_filename = os.path.basename(data.filename).replace(" ", "_")
    r2_key = f"games/{data.game_id}/{clean_filename}"
    upload_url = generate_r2_presigned_upload(r2_key, data.content_type or "application/zip", expires_in=7200)

    if not upload_url:
        raise HTTPException(500, "Cloudflare R2 storage credentials are not properly configured")

    public_url = f"{R2_PUBLIC_URL}/{r2_key}" if R2_PUBLIC_URL else ""

    return {
        "ok": True,
        "upload_url": upload_url,
        "r2_key": r2_key,
        "public_url": public_url,
        "bucket": R2_BUCKET_NAME,
        "expires_in": 7200,
    }


class GameCompleteUploadInput(BaseModel):
    game_id: str
    r2_key: str
    filename: str
    size_bytes: Optional[int] = 0
    executable_path: Optional[str] = ""


@api.post("/admin/games/complete-upload")
async def complete_game_upload(data: GameCompleteUploadInput, user=Depends(current_user)):
    """Mark direct-to-R2 game package upload complete and link executable path."""
    if user.get("role") not in ["admin", "seller", "sub-admin"]:
        raise HTTPException(403, "Admin or Seller privileges required")

    r2 = init_r2_storage()
    real_size = data.size_bytes or 0
    if r2:
        try:
            head = r2.head_object(Bucket=R2_BUCKET_NAME, Key=data.r2_key)
            real_size = head.get("ContentLength", real_size)
        except Exception as e:
            logger.warning(f"Could not verify R2 head_object for {data.r2_key}: {e}")

    public_url = f"{R2_PUBLIC_URL}/{data.r2_key}" if R2_PUBLIC_URL else f"/api/files/{data.r2_key}"

    update_fields = {
        "r2_key": data.r2_key,
        "package_url": public_url,
        "package_filename": data.filename,
        "package_size_bytes": real_size,
        "has_package": True,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if data.executable_path:
        update_fields["executable_path"] = data.executable_path.strip()

    await db.games.update_one({"id": data.game_id}, {"$set": update_fields}, upsert=True)
    updated = await db.games.find_one({"id": data.game_id}, {"_id": 0})

    return {
        "ok": True,
        "message": "Game package successfully linked and stored in Cloudflare R2",
        "game": updated,
    }


@api.get("/admin/games/submissions")
async def admin_list_game_submissions(status: Optional[str] = None, user=Depends(current_user)):
    """Admin: View community submissions awaiting safety check."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")

    query = {}
    if status and status.lower() != "all":
        query["status"] = status
    subs = await db.game_submissions.find(query, {"_id": 0}).sort("created_at", -1).to_list(100)
    return {"ok": True, "submissions": subs}


@api.post("/admin/games/submissions/{sub_id}/review")
async def admin_review_game_submission(sub_id: str, data: GameSubmissionReviewInput, user=Depends(current_user)):
    """Admin: Conduct manual safety verification and approve/reject community game."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")

    sub = await db.game_submissions.find_one({"id": sub_id})
    if not sub:
        raise HTTPException(404, "Submission not found")

    now_iso = datetime.now(timezone.utc).isoformat()
    safety_data = {
        "antivirus_scanned": data.antivirus_scanned,
        "no_crypto_miners": data.no_crypto_miners,
        "headless_gpu_tested": data.headless_gpu_tested,
        "content_policy_passed": data.content_policy_passed,
        "admin_notes": data.admin_notes or "",
        "reviewed_by": user["id"],
        "reviewed_at": now_iso,
    }

    if data.decision == "approve":
        if not (data.antivirus_scanned and data.no_crypto_miners and data.headless_gpu_tested):
            raise HTTPException(400, "Cannot approve: All mandatory safety criteria (Antivirus, No Crypto-Miners, GPU Test) must pass.")

        assigned_rate = data.assigned_hourly_rate or sub.get("suggested_hourly_rate", 1.0)
        new_game = {
            "id": f"game-{uuid.uuid4().hex[:10]}",
            "title": sub["title"],
            "slug": sub["title"].lower().replace(" ", "-"),
            "genre": sub.get("genre", "Indie"),
            "description": sub.get("description", ""),
            "cover_image": sub.get("cover_image") or "https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=900&auto=format&fit=crop",
            "banner_image": sub.get("cover_image") or "https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=1400&auto=format&fit=crop",
            "hourly_rate_credits": round(assigned_rate, 2),
            "min_gpu_vram": sub.get("min_gpu", "8 GB"),
            "recommended_gpu": sub.get("min_gpu", "NVIDIA RTX 3070"),
            "docker_image": "productify/game-runner:community",
            "package_url": sub.get("package_url"),
            "storage_required_gb": 20.0,
            "tags": ["community", sub.get("genre", "Indie").lower()],
            "featured": False,
            "status": "published",
            "plays_count": 0,
            "added_by": sub.get("user_id"),
            "created_at": now_iso,
        }
        await db.games.insert_one(new_game)
        await db.game_submissions.update_one(
            {"id": sub_id},
            {"$set": {
                "status": "approved",
                "safety_checklist": safety_data,
                "approved_game_id": new_game["id"],
                "updated_at": now_iso,
            }}
        )
        return {"ok": True, "decision": "approved", "game_id": new_game["id"], "message": f"Game '{sub['title']}' approved and published to Gamezone library!"}
    else:
        await db.game_submissions.update_one(
            {"id": sub_id},
            {"$set": {
                "status": "rejected",
                "safety_checklist": safety_data,
                "rejection_reason": data.admin_notes or "Did not meet platform safety requirements",
                "updated_at": now_iso,
            }}
        )
        return {"ok": True, "decision": "rejected", "message": "Submission rejected with safety notes."}


@api.get("/admin/games/active-sessions")
async def admin_list_active_game_sessions(user=Depends(current_user)):
    """Admin: Real-time monitor of active game containers running across host nodes."""
    if user.get("role") not in ["admin", "sub-admin"]:
        raise HTTPException(403, "Admin access required")

    sessions = await db.game_sessions.find({"status": "running"}, {"_id": 0}).sort("started_at", -1).to_list(100)
    total_revenue_est = sum(float(s.get("hourly_rate_credits", 0.0)) for s in sessions)
    return {
        "ok": True,
        "active_count": len(sessions),
        "total_hourly_revenue": round(total_revenue_est, 2),
        "sessions": sessions
    }


app.include_router(api)
DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://productify-two.vercel.app",
    "https://productifynow.com",
    "https://www.productifynow.com",
    "https://play.productifynow.com",  # Gamezone site (same backend and accounts), 2026-12-01
]
env_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
all_origins = list(dict.fromkeys(DEFAULT_ORIGINS + env_origins))

app.add_middleware(
    CORSMiddleware,
    allow_origins=all_origins,
    allow_origin_regex=r"^https://.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def node_watchdog_loop():
    """Background task monitoring node heartbeats and marking timed-out nodes DISCONNECTED."""
    while True:
        try:
            await asyncio.sleep(15)
            await node_manager.watchdog_tick()
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.warning(f"Error in node watchdog loop: {e}")


async def currency_sync_loop():
    """Background task synchronizing live forex rates every 6 hours."""
    while True:
        try:
            await asyncio.sleep(21600)  # 6 hours
            await currency_service.sync_rates()
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.warning(f"Error in currency sync loop: {e}")


@app.on_event("startup")
async def startup():
    try:
        init_storage()
    except Exception as e:
        logger.warning(f"Storage will retry on first upload: {e}")
    await seed()
    await remove_mock_listings()
    try:
        await originals_resume_imports()
    except Exception as e:
        logger.warning(f"Could not resume Originals imports: {e}")
    try:  # credit history and payments are looked up by user and by Razorpay order (2026-12-07)
        await db.credit_ledger.create_index([("user_id", 1), ("at", -1)])
        await db.gz_telemetry.create_index("instance_id")
        await db.gz_telemetry.create_index("created", expireAfterSeconds=365 * 86400)  # privacy policy: 12 months
        await db.app_signin_codes.create_index("created", expireAfterSeconds=3600)
        await db.payment_transactions.create_index("razorpay_order_id", sparse=True)
        await db.credit_codes.create_index("code", unique=True)
        await db.original_creators.create_index("user_id", unique=True)
        await db.original_creators.create_index("slug", unique=True)
        await db.credit_gifts.create_index("id", unique=True)
        await db.credit_gifts.create_index([("from_id", 1), ("at", -1)])
        await db.credit_code_misses.create_index([("user_id", 1), ("at", -1)])
        await db.payment_transactions.create_index([("user_id", 1), ("created_at", -1)])
    except Exception as e:
        logger.warning(f"Could not create payment indexes: {e}")

    # Initialize Node Lifecycle & Currency Engines with database
    node_manager.set_db(db)
    currency_service.set_db(db)
    try:
        await currency_service.initialize()
    except Exception as e:
        logger.warning(f"Forex initialization error: {e}")

    # Launch background liveness and currency sync tasks
    asyncio.create_task(node_watchdog_loop())
    asyncio.create_task(currency_sync_loop())
    asyncio.create_task(credit_limit_loop())
    asyncio.create_task(razorpay_reconcile_loop())
    asyncio.create_task(gpu_watch_loop())
    asyncio.create_task(recover_partner_orders())
    asyncio.create_task(load_bad_machines())
    asyncio.create_task(vast_reaper_loop())


@app.on_event("shutdown")
async def shutdown():
    client.close()
