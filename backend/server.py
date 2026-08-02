from fastapi import FastAPI, APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import secrets
import string
import uuid
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Literal, Any, Dict
from datetime import datetime, timedelta, timezone
from pwdlib import PasswordHash
import jwt
from jwt.exceptions import InvalidTokenError

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# ------------------------------------------------------------
# Config
# ------------------------------------------------------------
JWT_SECRET = os.environ["JWT_SECRET_KEY"]
JWT_ALG = os.environ.get("JWT_ALGORITHM", "HS256")
JWT_EXP_MIN = int(os.environ.get("JWT_EXPIRE_MINUTES", "10080"))

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

password_hash = PasswordHash.recommended()
DUMMY_HASH = password_hash.hash("not-a-real-password")
bearer = HTTPBearer(auto_error=False)

logger = logging.getLogger("meowmail")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s - %(message)s")

app = FastAPI(title="MeowMail API")
api = APIRouter(prefix="/api")


# ------------------------------------------------------------
# Helpers
# ------------------------------------------------------------
def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid.uuid4())


def gen_invite_code(length: int = 8) -> str:
    alphabet = string.ascii_uppercase + string.digits
    # remove ambiguous chars
    alphabet = alphabet.replace("O", "").replace("0", "").replace("I", "").replace("1", "")
    return "".join(secrets.choice(alphabet) for _ in range(length))


def normalize_email(email: str) -> str:
    return email.strip().lower()


def make_token(user_id: str) -> str:
    n = now_utc()
    claims = {
        "sub": user_id,
        "iat": n,
        "exp": n + timedelta(minutes=JWT_EXP_MIN),
        "type": "access",
    }
    return jwt.encode(claims, JWT_SECRET, algorithm=JWT_ALG)


def public_user(u: dict) -> dict:
    return {
        "id": u["id"],
        "email": u["email"],
        "display_name": u.get("display_name", ""),
        "avatar_key": u.get("avatar_key", "cat_1"),
        "role": u.get("role", "user"),
        "created_at": u.get("created_at").isoformat() if u.get("created_at") else None,
    }


async def current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
):
    unauthorized = HTTPException(
        status_code=401,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not credentials or credentials.scheme.lower() != "bearer":
        raise unauthorized
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALG])
        uid = payload.get("sub")
        if payload.get("type") != "access" or not uid:
            raise unauthorized
        user = await db.users.find_one({"id": uid}, {"_id": 0})
    except (InvalidTokenError, ValueError, TypeError):
        raise unauthorized
    if not user or user.get("disabled", False):
        raise unauthorized
    return user


async def admin_user(u=Depends(current_user)):
    if u.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return u


# ------------------------------------------------------------
# Models
# ------------------------------------------------------------
class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=200)


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=200)
    display_name: str = Field(min_length=1, max_length=60)


class UpdateProfileIn(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=60)
    avatar_key: Optional[str] = Field(default=None, max_length=40)


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6, max_length=200)


class LetterBlockIn(BaseModel):
    id: Optional[str] = None
    block_type: Literal["text", "image", "text_image"] = "text"
    block_order: int = 0
    text_content: Optional[str] = ""
    font_family: Optional[str] = "Nunito"
    font_size: Optional[int] = 16
    text_color: Optional[str] = "#111827"
    background_color: Optional[str] = None
    text_alignment: Optional[Literal["left", "center", "right"]] = "left"
    is_bold: Optional[bool] = False
    is_italic: Optional[bool] = False
    is_underlined: Optional[bool] = False
    image_data: Optional[str] = None  # base64 data URI
    image_caption: Optional[str] = ""
    image_style: Optional[Literal["rounded", "square", "polaroid"]] = "rounded"
    image_size: Optional[Literal["small", "medium", "large"]] = "medium"
    layout_type: Optional[
        Literal[
            "text_only",
            "image_only",
            "image_above_text",
            "image_below_text",
            "image_left_text_right",
            "text_left_image_right",
        ]
    ] = "text_only"


class LetterCreate(BaseModel):
    recipient_id: str
    title: str = Field(min_length=1, max_length=120)
    greeting: Optional[str] = ""
    closing_message: Optional[str] = ""
    signature: Optional[str] = ""
    paper_theme: Optional[str] = "paperCream"
    reply_to_letter_id: Optional[str] = None
    blocks: List[LetterBlockIn] = Field(default_factory=list)
    status: Literal["draft", "sent"] = "draft"


class LetterUpdate(BaseModel):
    title: Optional[str] = None
    greeting: Optional[str] = None
    closing_message: Optional[str] = None
    signature: Optional[str] = None
    paper_theme: Optional[str] = None
    blocks: Optional[List[LetterBlockIn]] = None


# ------------------------------------------------------------
# Auth
# ------------------------------------------------------------
@api.post("/auth/login")
async def login(body: LoginIn):
    email = normalize_email(str(body.email))
    user = await db.users.find_one({"email": email})
    if not user:
        password_hash.verify(body.password, DUMMY_HASH)
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if user.get("disabled") or not password_hash.verify(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    token = make_token(user["id"])
    return {"access_token": token, "token_type": "bearer", "user": public_user(user)}


@api.post("/auth/register", status_code=201)
async def register(body: RegisterIn, _admin=Depends(admin_user)):
    email = normalize_email(str(body.email))
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")
    doc = {
        "id": new_id(),
        "email": email,
        "display_name": body.display_name.strip(),
        "avatar_key": "cat_1",
        "password_hash": password_hash.hash(body.password),
        "role": "user",
        "disabled": False,
        "created_at": now_utc(),
    }
    await db.users.insert_one(doc)
    return public_user(doc)


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    return public_user(user)


@api.put("/auth/me")
async def update_me(body: UpdateProfileIn, user=Depends(current_user)):
    updates: Dict[str, Any] = {}
    if body.display_name is not None:
        updates["display_name"] = body.display_name.strip()
    if body.avatar_key is not None:
        updates["avatar_key"] = body.avatar_key
    if updates:
        await db.users.update_one({"id": user["id"]}, {"$set": updates})
    fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return public_user(fresh)


@api.post("/auth/change-password")
async def change_password(body: ChangePasswordIn, user=Depends(current_user)):
    if not password_hash.verify(body.current_password, user["password_hash"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    await db.users.update_one(
        {"id": user["id"]}, {"$set": {"password_hash": password_hash.hash(body.new_password)}}
    )
    return {"ok": True}


# ------------------------------------------------------------
# Connections & Invitations
# ------------------------------------------------------------
async def get_connection_for_users(a: str, b: str) -> Optional[dict]:
    return await db.connections.find_one(
        {
            "$or": [
                {"user_one_id": a, "user_two_id": b},
                {"user_one_id": b, "user_two_id": a},
            ],
            "status": "accepted",
        },
        {"_id": 0},
    )


async def get_connection_by_id(cid: str, user_id: str) -> Optional[dict]:
    conn = await db.connections.find_one({"id": cid}, {"_id": 0})
    if not conn:
        return None
    if user_id not in (conn.get("user_one_id"), conn.get("user_two_id")):
        return None
    return conn


@api.post("/invitations")
async def create_invitation(user=Depends(current_user)):
    # Cancel other pending invitations by this user to keep things simple
    await db.invitations.update_many(
        {"created_by": user["id"], "status": "pending"},
        {"$set": {"status": "cancelled"}},
    )
    code = gen_invite_code(8)
    # ensure uniqueness
    while await db.invitations.find_one({"invitation_code": code}):
        code = gen_invite_code(8)
    doc = {
        "id": new_id(),
        "created_by": user["id"],
        "invitation_code": code,
        "status": "pending",
        "expires_at": now_utc() + timedelta(days=30),
        "accepted_by": None,
        "created_at": now_utc(),
        "accepted_at": None,
    }
    await db.invitations.insert_one(doc)
    doc.pop("_id", None)
    return _invitation_out(doc)


def _invitation_out(inv: dict) -> dict:
    return {
        "id": inv["id"],
        "invitation_code": inv["invitation_code"],
        "status": inv["status"],
        "created_by": inv["created_by"],
        "accepted_by": inv.get("accepted_by"),
        "expires_at": inv["expires_at"].isoformat() if isinstance(inv.get("expires_at"), datetime) else inv.get("expires_at"),
        "created_at": inv["created_at"].isoformat() if isinstance(inv.get("created_at"), datetime) else inv.get("created_at"),
        "accepted_at": inv["accepted_at"].isoformat() if isinstance(inv.get("accepted_at"), datetime) else inv.get("accepted_at"),
    }


@api.get("/invitations/mine")
async def my_invitations(user=Depends(current_user)):
    cursor = db.invitations.find({"created_by": user["id"]}, {"_id": 0}).sort("created_at", -1)
    return [_invitation_out(i) async for i in cursor]


@api.delete("/invitations/{invite_id}")
async def cancel_invitation(invite_id: str, user=Depends(current_user)):
    inv = await db.invitations.find_one({"id": invite_id, "created_by": user["id"]})
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if inv["status"] != "pending":
        raise HTTPException(status_code=400, detail="Only pending invitations can be cancelled")
    await db.invitations.update_one({"id": invite_id}, {"$set": {"status": "cancelled"}})
    return {"ok": True}


class AcceptInviteIn(BaseModel):
    invitation_code: str


@api.post("/invitations/accept")
async def accept_invitation(body: AcceptInviteIn, user=Depends(current_user)):
    code = body.invitation_code.strip().upper()
    inv = await db.invitations.find_one({"invitation_code": code})
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if inv["status"] != "pending":
        raise HTTPException(status_code=400, detail=f"Invitation is {inv['status']}")
    exp = inv.get("expires_at")
    if exp is not None:
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < now_utc():
            await db.invitations.update_one({"id": inv["id"]}, {"$set": {"status": "expired"}})
            raise HTTPException(status_code=400, detail="Invitation has expired")
    if inv["created_by"] == user["id"]:
        raise HTTPException(status_code=400, detail="You cannot accept your own invitation")

    # Check existing connection
    other_id = inv["created_by"]
    existing = await get_connection_for_users(user["id"], other_id)
    if existing:
        await db.invitations.update_one(
            {"id": inv["id"]},
            {"$set": {"status": "accepted", "accepted_by": user["id"], "accepted_at": now_utc()}},
        )
        return {"connection_id": existing["id"], "already_connected": True}

    conn = {
        "id": new_id(),
        "user_one_id": inv["created_by"],
        "user_two_id": user["id"],
        "status": "accepted",
        "created_at": now_utc(),
    }
    await db.connections.insert_one(conn)
    await db.invitations.update_one(
        {"id": inv["id"]},
        {"$set": {"status": "accepted", "accepted_by": user["id"], "accepted_at": now_utc()}},
    )
    return {"connection_id": conn["id"], "already_connected": False}


@api.get("/connections/mine")
async def my_connections(user=Depends(current_user)):
    cursor = db.connections.find(
        {"$or": [{"user_one_id": user["id"]}, {"user_two_id": user["id"]}], "status": "accepted"},
        {"_id": 0},
    ).sort("created_at", -1)
    results = []
    async for c in cursor:
        other_id = c["user_two_id"] if c["user_one_id"] == user["id"] else c["user_one_id"]
        other = await db.users.find_one({"id": other_id}, {"_id": 0})
        if not other:
            continue
        results.append(
            {
                "id": c["id"],
                "other_user": public_user(other),
                "created_at": c["created_at"].isoformat() if isinstance(c.get("created_at"), datetime) else c.get("created_at"),
            }
        )
    return results


# ------------------------------------------------------------
# Letters
# ------------------------------------------------------------
def _letter_out(l: dict, sender: Optional[dict] = None, recipient: Optional[dict] = None) -> dict:
    return {
        "id": l["id"],
        "connection_id": l.get("connection_id"),
        "sender_id": l["sender_id"],
        "recipient_id": l["recipient_id"],
        "title": l.get("title", ""),
        "greeting": l.get("greeting", ""),
        "closing_message": l.get("closing_message", ""),
        "signature": l.get("signature", ""),
        "paper_theme": l.get("paper_theme", "paperCream"),
        "status": l.get("status", "draft"),
        "reply_to_letter_id": l.get("reply_to_letter_id"),
        "read_at": l["read_at"].isoformat() if isinstance(l.get("read_at"), datetime) else l.get("read_at"),
        "sent_at": l["sent_at"].isoformat() if isinstance(l.get("sent_at"), datetime) else l.get("sent_at"),
        "created_at": l["created_at"].isoformat() if isinstance(l.get("created_at"), datetime) else l.get("created_at"),
        "updated_at": l["updated_at"].isoformat() if isinstance(l.get("updated_at"), datetime) else l.get("updated_at"),
        "blocks": l.get("blocks", []),
        "sender": public_user(sender) if sender else None,
        "recipient": public_user(recipient) if recipient else None,
    }


async def _hydrate_letter(l: dict) -> dict:
    s = await db.users.find_one({"id": l["sender_id"]}, {"_id": 0})
    r = await db.users.find_one({"id": l["recipient_id"]}, {"_id": 0})
    return _letter_out(l, s, r)


@api.post("/letters")
async def create_letter(body: LetterCreate, user=Depends(current_user)):
    if body.recipient_id == user["id"]:
        raise HTTPException(status_code=400, detail="Cannot send a letter to yourself")
    conn = await get_connection_for_users(user["id"], body.recipient_id)
    if not conn:
        raise HTTPException(status_code=403, detail="You are not connected with this recipient")

    if body.status == "sent":
        # validate content
        has_content = any(
            (b.text_content and b.text_content.strip()) or b.image_data for b in body.blocks
        )
        if not has_content:
            raise HTTPException(status_code=400, detail="Letter must contain at least one text or image block")

    n = now_utc()
    blocks = []
    for i, b in enumerate(body.blocks):
        bd = b.model_dump()
        bd["id"] = bd.get("id") or new_id()
        bd["block_order"] = i
        blocks.append(bd)

    doc = {
        "id": new_id(),
        "connection_id": conn["id"],
        "sender_id": user["id"],
        "recipient_id": body.recipient_id,
        "title": body.title.strip(),
        "greeting": (body.greeting or "").strip(),
        "closing_message": (body.closing_message or "").strip(),
        "signature": (body.signature or "").strip(),
        "paper_theme": body.paper_theme or "paperCream",
        "status": body.status,
        "reply_to_letter_id": body.reply_to_letter_id,
        "read_at": None,
        "sent_at": n if body.status == "sent" else None,
        "created_at": n,
        "updated_at": n,
        "blocks": blocks,
    }
    await db.letters.insert_one(doc)
    doc.pop("_id", None)
    return await _hydrate_letter(doc)


@api.put("/letters/{letter_id}")
async def update_letter(letter_id: str, body: LetterUpdate, user=Depends(current_user)):
    l = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    if not l:
        raise HTTPException(status_code=404, detail="Letter not found")
    if l["sender_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Only the sender can edit")
    if l["status"] == "sent":
        raise HTTPException(status_code=400, detail="Sent letters cannot be edited")

    updates: Dict[str, Any] = {"updated_at": now_utc()}
    if body.title is not None:
        updates["title"] = body.title.strip()
    if body.greeting is not None:
        updates["greeting"] = body.greeting.strip()
    if body.closing_message is not None:
        updates["closing_message"] = body.closing_message.strip()
    if body.signature is not None:
        updates["signature"] = body.signature.strip()
    if body.paper_theme is not None:
        updates["paper_theme"] = body.paper_theme
    if body.blocks is not None:
        blocks = []
        for i, b in enumerate(body.blocks):
            bd = b.model_dump()
            bd["id"] = bd.get("id") or new_id()
            bd["block_order"] = i
            blocks.append(bd)
        updates["blocks"] = blocks

    await db.letters.update_one({"id": letter_id}, {"$set": updates})
    fresh = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    return await _hydrate_letter(fresh)


@api.post("/letters/{letter_id}/send")
async def send_letter(letter_id: str, user=Depends(current_user)):
    l = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    if not l:
        raise HTTPException(status_code=404, detail="Letter not found")
    if l["sender_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Only the sender can send")
    if l["status"] == "sent":
        raise HTTPException(status_code=400, detail="Letter is already sent")
    has_content = any(
        (b.get("text_content") and b["text_content"].strip()) or b.get("image_data")
        for b in l.get("blocks", [])
    )
    if not has_content:
        raise HTTPException(status_code=400, detail="Letter must contain at least one text or image block")
    n = now_utc()
    await db.letters.update_one(
        {"id": letter_id}, {"$set": {"status": "sent", "sent_at": n, "updated_at": n}}
    )
    fresh = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    return await _hydrate_letter(fresh)


@api.delete("/letters/{letter_id}")
async def delete_letter(letter_id: str, user=Depends(current_user)):
    l = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    if not l:
        raise HTTPException(status_code=404, detail="Letter not found")
    if l["sender_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Only the sender can delete")
    if l["status"] == "sent":
        raise HTTPException(status_code=400, detail="Sent letters cannot be deleted")
    await db.letters.delete_one({"id": letter_id})
    return {"ok": True}


@api.get("/letters/inbox")
async def inbox(user=Depends(current_user)):
    cursor = db.letters.find(
        {"recipient_id": user["id"], "status": "sent"}, {"_id": 0}
    ).sort("sent_at", -1)
    letters = [l async for l in cursor]
    return [await _hydrate_letter(l) for l in letters]


@api.get("/letters/sent")
async def sent(user=Depends(current_user)):
    cursor = db.letters.find(
        {"sender_id": user["id"], "status": "sent"}, {"_id": 0}
    ).sort("sent_at", -1)
    letters = [l async for l in cursor]
    return [await _hydrate_letter(l) for l in letters]


@api.get("/letters/drafts")
async def drafts(user=Depends(current_user)):
    cursor = db.letters.find(
        {"sender_id": user["id"], "status": "draft"}, {"_id": 0}
    ).sort("updated_at", -1)
    letters = [l async for l in cursor]
    return [await _hydrate_letter(l) for l in letters]


@api.get("/letters/inbox/unread-count")
async def unread_count(user=Depends(current_user)):
    count = await db.letters.count_documents(
        {"recipient_id": user["id"], "status": "sent", "read_at": None}
    )
    return {"count": count}


@api.get("/letters/{letter_id}")
async def get_letter(letter_id: str, user=Depends(current_user)):
    l = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    if not l:
        raise HTTPException(status_code=404, detail="Letter not found")
    if user["id"] not in (l["sender_id"], l["recipient_id"]):
        raise HTTPException(status_code=403, detail="Not allowed")
    return await _hydrate_letter(l)


@api.post("/letters/{letter_id}/read")
async def mark_read(letter_id: str, user=Depends(current_user)):
    l = await db.letters.find_one({"id": letter_id}, {"_id": 0})
    if not l:
        raise HTTPException(status_code=404, detail="Letter not found")
    if l["recipient_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Only recipient can mark as read")
    if l["status"] != "sent":
        raise HTTPException(status_code=400, detail="Only sent letters can be marked read")
    if not l.get("read_at"):
        await db.letters.update_one({"id": letter_id}, {"$set": {"read_at": now_utc()}})
    return {"ok": True}


# ------------------------------------------------------------
# App settings (branding) — public GET, admin PUT
# ------------------------------------------------------------
SETTINGS_ID = "meowmail_settings"
DEFAULT_APP_NAME = "MeowMail"
DEFAULT_TAGLINE = "Purr-sonal letters between two friends"


class SettingsUpdate(BaseModel):
    app_name: Optional[str] = Field(default=None, min_length=1, max_length=40)
    tagline: Optional[str] = Field(default=None, max_length=200)
    logo_data: Optional[str] = Field(default=None, max_length=2_500_000)  # base64 data URI


def _settings_out(s: dict) -> dict:
    return {
        "app_name": s.get("app_name") or DEFAULT_APP_NAME,
        "tagline": s.get("tagline") or DEFAULT_TAGLINE,
        "logo_data": s.get("logo_data"),
        "updated_at": s["updated_at"].isoformat() if isinstance(s.get("updated_at"), datetime) else s.get("updated_at"),
    }


@api.get("/settings/public")
async def get_public_settings():
    s = await db.app_settings.find_one({"id": SETTINGS_ID}, {"_id": 0})
    if not s:
        return {"app_name": DEFAULT_APP_NAME, "tagline": DEFAULT_TAGLINE, "logo_data": None, "updated_at": None}
    return _settings_out(s)


@api.put("/settings")
async def update_settings(body: SettingsUpdate, _admin=Depends(admin_user)):
    updates: Dict[str, Any] = {"updated_at": now_utc()}
    if body.app_name is not None:
        updates["app_name"] = body.app_name.strip()
    if body.tagline is not None:
        updates["tagline"] = body.tagline.strip()
    if body.logo_data is not None:
        # Empty string means clear the logo
        updates["logo_data"] = body.logo_data if body.logo_data else None
    await db.app_settings.update_one(
        {"id": SETTINGS_ID}, {"$set": updates, "$setOnInsert": {"id": SETTINGS_ID}}, upsert=True
    )
    fresh = await db.app_settings.find_one({"id": SETTINGS_ID}, {"_id": 0})
    return _settings_out(fresh)


# ------------------------------------------------------------
# Admin — user management
# ------------------------------------------------------------
@api.get("/admin/users")
async def admin_list_users(_admin=Depends(admin_user)):
    cursor = db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", -1)
    out = []
    async for u in cursor:
        out.append({
            "id": u["id"],
            "email": u["email"],
            "display_name": u.get("display_name", ""),
            "avatar_key": u.get("avatar_key", "cat_1"),
            "role": u.get("role", "user"),
            "disabled": u.get("disabled", False),
            "created_at": u["created_at"].isoformat() if isinstance(u.get("created_at"), datetime) else u.get("created_at"),
        })
    return out


class AdminUpdateUser(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=60)
    disabled: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=6, max_length=200)


@api.put("/admin/users/{user_id}")
async def admin_update_user(user_id: str, body: AdminUpdateUser, _admin=Depends(admin_user)):
    target = await db.users.find_one({"id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    updates: Dict[str, Any] = {}
    if body.display_name is not None:
        updates["display_name"] = body.display_name.strip()
    if body.disabled is not None:
        if target.get("role") == "admin" and body.disabled:
            raise HTTPException(status_code=400, detail="Cannot disable an admin")
        updates["disabled"] = body.disabled
    if body.new_password is not None:
        updates["password_hash"] = password_hash.hash(body.new_password)
    if updates:
        await db.users.update_one({"id": user_id}, {"$set": updates})
    fresh = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    return {
        "id": fresh["id"],
        "email": fresh["email"],
        "display_name": fresh.get("display_name", ""),
        "avatar_key": fresh.get("avatar_key", "cat_1"),
        "role": fresh.get("role", "user"),
        "disabled": fresh.get("disabled", False),
    }


@api.delete("/admin/users/{user_id}")
async def admin_delete_user(user_id: str, admin=Depends(admin_user)):
    if user_id == admin["id"]:
        raise HTTPException(status_code=400, detail="You cannot delete yourself")
    target = await db.users.find_one({"id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.get("role") == "admin":
        raise HTTPException(status_code=400, detail="Cannot delete another admin")
    await db.users.delete_one({"id": user_id})
    # Clean up connections and drafts (leave sent letters intact for the other side)
    await db.connections.delete_many({"$or": [{"user_one_id": user_id}, {"user_two_id": user_id}]})
    await db.invitations.delete_many({"created_by": user_id})
    await db.letters.delete_many({"sender_id": user_id, "status": "draft"})
    return {"ok": True}


# ------------------------------------------------------------
# Health
# ------------------------------------------------------------
@api.get("/")
async def root():
    return {"service": "MeowMail API", "ok": True}


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------------------------
# Admin panel (static HTML) — served under /api so k8s ingress routes it
# ------------------------------------------------------------
from fastapi.responses import FileResponse

ADMIN_HTML_PATH = ROOT_DIR / "admin_panel.html"


@app.get("/api/admin/panel", include_in_schema=False)
async def admin_page():
    return FileResponse(str(ADMIN_HTML_PATH), media_type="text/html")


@app.get("/api/admin/panel/", include_in_schema=False)
async def admin_page_slash():
    return FileResponse(str(ADMIN_HTML_PATH), media_type="text/html")


# ------------------------------------------------------------
# Startup: indexes + seed
# ------------------------------------------------------------
@app.on_event("startup")
async def on_startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("id", unique=True)
    await db.invitations.create_index("invitation_code", unique=True)
    await db.invitations.create_index("id", unique=True)
    await db.connections.create_index("id", unique=True)
    await db.letters.create_index("id", unique=True)
    await db.letters.create_index([("recipient_id", 1), ("status", 1), ("sent_at", -1)])
    await db.letters.create_index([("sender_id", 1), ("status", 1), ("updated_at", -1)])

    # Seed admin
    admin_email = normalize_email(os.environ.get("ADMIN_EMAIL", "admin@meowmail.com"))
    admin_pass = os.environ.get("ADMIN_PASSWORD", "MeowAdmin123!")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one(
            {
                "id": new_id(),
                "email": admin_email,
                "display_name": "Admin Cat",
                "avatar_key": "cat_1",
                "password_hash": password_hash.hash(admin_pass),
                "role": "admin",
                "disabled": False,
                "created_at": now_utc(),
            }
        )
        logger.info("Seeded admin user: %s", admin_email)

    # Seed 2 demo users + a connection (idempotent)
    demo = [
        ("alice@meowmail.com", "AliceCat123!", "Alice Whiskers", "cat_1"),
        ("bob@meowmail.com", "BobCat123!", "Bob Paws", "cat_2"),
    ]
    for email, pw, name, avatar in demo:
        if not await db.users.find_one({"email": email}):
            await db.users.insert_one(
                {
                    "id": new_id(),
                    "email": email,
                    "display_name": name,
                    "avatar_key": avatar,
                    "password_hash": password_hash.hash(pw),
                    "role": "user",
                    "disabled": False,
                    "created_at": now_utc(),
                }
            )
            logger.info("Seeded demo user: %s", email)

    alice = await db.users.find_one({"email": "alice@meowmail.com"})
    bob = await db.users.find_one({"email": "bob@meowmail.com"})
    if alice and bob:
        conn = await get_connection_for_users(alice["id"], bob["id"])
        if not conn:
            await db.connections.insert_one(
                {
                    "id": new_id(),
                    "user_one_id": alice["id"],
                    "user_two_id": bob["id"],
                    "status": "accepted",
                    "created_at": now_utc(),
                }
            )
            logger.info("Seeded demo connection alice<->bob")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
