"""Personal notes server: single user, SQLite, files on disk, Web Push reminders.

Run with ONE worker (the reminder loop lives in-process):
    uvicorn app.main:app --host 127.0.0.1 --port 8730
"""
import asyncio, base64, calendar, hashlib, hmac, io, json, mimetypes, os, re, secrets, shutil, sqlite3, tempfile, time, uuid, zipfile
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from starlette.background import BackgroundTask
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from webauthn import generate_authentication_options, generate_registration_options, verify_authentication_response, verify_registration_response
from webauthn.helpers import options_to_json
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor, ResidentKeyRequirement, UserVerificationRequirement

from . import backup as bkp
from .version import version

DATA = Path(os.getenv("NOTES_DATA", "./data"))
UPLOADS = DATA / "uploads"
WEB = Path(os.getenv("NOTES_WEB", "./web"))
TZ = ZoneInfo(os.getenv("NOTES_TZ", "Asia/Tehran"))
MAX_UPLOAD = int(os.getenv("MAX_UPLOAD_MB", "50")) * 1024 * 1024
SECURE_COOKIE = os.getenv("NOTES_INSECURE_COOKIE") != "1"
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:admin@example.com")
TRASH_DAYS = int(os.getenv("TRASH_DAYS", "30"))
MAX_IMPORT = int(os.getenv("MAX_IMPORT_MB", "500")) * 1024 * 1024
COOKIE, SESSION_DAYS = "sid", 365
BACKUP = bkp.Cfg(data=DATA, uploads=UPLOADS, tz=TZ, dir=Path(os.getenv("NOTES_BACKUP_DIR") or (DATA / "backups")),
                 keep_daily=int(os.getenv("BACKUP_KEEP_DAILY", "7")), keep_weekly=int(os.getenv("BACKUP_KEEP_WEEKLY", "4")),
                 hour=int(os.getenv("BACKUP_HOUR", "3")))
REPEATS = ("none", "daily", "weekly", "monthly")
INLINE_MIME = {"image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf",
               "audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/aac", "audio/x-m4a"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS sessions(h TEXT PRIMARY KEY, created INT, last INT, ua TEXT);
CREATE TABLE IF NOT EXISTS notes(
  id TEXT PRIMARY KEY, title TEXT DEFAULT '', type TEXT DEFAULT 'text', body TEXT DEFAULT '',
  items TEXT DEFAULT '[]', strokes TEXT DEFAULT '[]', pinned INT DEFAULT 0, color INT DEFAULT 1, live INT DEFAULT 0,
  remind_at INT, repeat TEXT DEFAULT 'none', fired INT DEFAULT 0,
  created INT, updated INT, deleted INT DEFAULT 0);
CREATE INDEX IF NOT EXISTS notes_updated ON notes(updated);
CREATE INDEX IF NOT EXISTS notes_remind ON notes(remind_at) WHERE remind_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, note_id TEXT, name TEXT, mime TEXT,
  size INT, thumb INT DEFAULT 0, created INT);
CREATE INDEX IF NOT EXISTS files_note ON files(note_id);
CREATE TABLE IF NOT EXISTS push(endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, created INT);
CREATE TABLE IF NOT EXISTS pages(id TEXT PRIMARY KEY, note_id TEXT NOT NULL, idx INT, kind TEXT DEFAULT 'text',
  data TEXT DEFAULT '{}', updated INT);
CREATE INDEX IF NOT EXISTS pages_note ON pages(note_id, idx);
CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INT DEFAULT 0, created INT, updated INT, deleted INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS shares(id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, note_id TEXT NOT NULL, created INT, expires INT,
  pw TEXT DEFAULT '', revoked INT DEFAULT 0, views INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, note_id TEXT NOT NULL, page_id TEXT DEFAULT '', block_id TEXT DEFAULT '', text TEXT DEFAULT '',
  owner TEXT DEFAULT '', due INT, status TEXT DEFAULT 'todo', fired INT DEFAULT 0, fid TEXT DEFAULT '', at INT, created INT, updated INT);
CREATE INDEX IF NOT EXISTS tasks_note ON tasks(note_id);
CREATE TABLE IF NOT EXISTS page_versions(id INTEGER PRIMARY KEY AUTOINCREMENT, note_id TEXT NOT NULL, page_id TEXT NOT NULL,
  kind TEXT DEFAULT 'text', data TEXT DEFAULT '{}', created INT);
CREATE INDEX IF NOT EXISTS pv_page ON page_versions(page_id, id);
CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(id UNINDEXED, text, tokenize='unicode61 remove_diacritics 2');
CREATE TABLE IF NOT EXISTS webauthn_credentials(
  id TEXT PRIMARY KEY, public_key BLOB NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS webauthn_challenges(
  challenge TEXT PRIMARY KEY, flow TEXT NOT NULL, session_hash TEXT, expires INTEGER NOT NULL);
"""


# ---------- helpers ----------
def now_ms() -> int:
    return int(time.time() * 1000)


@contextmanager
def db():
    c = sqlite3.connect(DATA / "notes.db", timeout=10)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init_db():
    DATA.mkdir(parents=True, exist_ok=True)
    UPLOADS.mkdir(parents=True, exist_ok=True)
    with db() as c:
        c.executescript(SCHEMA)
        cols = [r[1] for r in c.execute("PRAGMA table_info(notes)")]
        if "ink" not in cols:
            c.execute("ALTER TABLE notes ADD COLUMN ink INT DEFAULT 0")  # pen colour: 0 black, 1 blue, 2 red
        if "tags" not in cols:
            c.execute("ALTER TABLE notes ADD COLUMN tags TEXT DEFAULT '[]'")
        if "live" not in cols:
            c.execute("ALTER TABLE notes ADD COLUMN live INT DEFAULT 0")
        if "folder" not in cols:
            c.execute("ALTER TABLE notes ADD COLUMN folder TEXT DEFAULT ''")
        migrate_pages(c)


_FA = str.maketrans({"ي": "ی", "ك": "ک", "\u200c": ""})
_DIG = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def norm(s: str) -> str:
    """Normalize Persian/Arabic variants so search finds 'می‌خوانم' and 'میخوانم' alike."""
    return s.translate(_FA).translate(_DIG).lower()


def b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def sha(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def hash_pw(pw: str, salt: bytes | None = None) -> str:
    salt = salt or os.urandom(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)
    return salt.hex() + "$" + h.hex()


def set_password(pw: str):
    with db() as c:
        c.execute("INSERT INTO kv VALUES('pw',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (hash_pw(pw),))
        c.execute("DELETE FROM sessions")  # changing the password logs everyone out


def check_pw(pw: str) -> bool:
    with db() as c:
        r = c.execute("SELECT v FROM kv WHERE k='pw'").fetchone()
    if not r:
        return False
    salt, _ = r["v"].split("$")
    return hmac.compare_digest(hash_pw(pw, bytes.fromhex(salt)), r["v"])


# ---------- VAPID / push ----------
def init_vapid() -> str:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    pem = DATA / "vapid_private.pem"
    if not pem.exists():
        k = ec.generate_private_key(ec.SECP256R1())
        pem.write_bytes(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                        serialization.NoEncryption()))
        os.chmod(pem, 0o600)
    k = serialization.load_pem_private_key(pem.read_bytes(), None)
    pub = k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return b64u(pub)


VAPID_PUBLIC = ""


def send_push(payload: dict):
    from pywebpush import WebPushException, webpush
    with db() as c:
        subs = c.execute("SELECT * FROM push").fetchall()
    dead = []
    for s in subs:
        try:
            webpush({"endpoint": s["endpoint"], "keys": {"p256dh": s["p256dh"], "auth": s["auth"]}},
                    json.dumps(payload, ensure_ascii=False),
                    vapid_private_key=str(DATA / "vapid_private.pem"),
                    vapid_claims={"sub": VAPID_SUBJECT}, ttl=6 * 3600)
        except WebPushException as e:
            code = getattr(e.response, "status_code", None)
            if code in (404, 410):
                dead.append(s["endpoint"])
            else:
                print("push error:", e)
        except Exception as e:
            print("push error:", e)
    if dead:
        with db() as c:
            c.executemany("DELETE FROM push WHERE endpoint=?", [(d,) for d in dead])


# ---------- pages & blocks ----------
# note -> pages -> blocks. A page is {"id","kind":"text","blocks":[...]} or {"id","kind":"ink","strokes":[...]}.
# blocks: {"t":"text","v":str} | {"t":"list","items":[{"text","done"}]}  (img/draw blocks come in a later phase)
PID_RE = re.compile(r"[A-Za-z0-9_-]{8,64}")


def new_pid() -> str:
    return uuid.uuid4().hex


def clean_marks(marks) -> list:
    """Audio markers on a handwritten page: where on the page, which recording, and the offset into it."""
    out = []
    for m in (marks or [])[:200]:
        if not isinstance(m, dict):
            continue
        try:
            out.append({"id": str(m.get("id", ""))[:64], "x": round(float(m.get("x", 0))), "y": round(float(m.get("y", 0))),
                        "fid": str(m.get("fid") or "")[:64], "rid": str(m.get("rid") or "")[:64], "at": max(0, int(m.get("at", 0)))})
        except (TypeError, ValueError):
            continue
    return out


def page_data_json(kind: str, blocks: list, strokes: list, bg: str = "ruled", stamp: str = "", marks=None) -> str:
    bg = bg if bg in ("ruled", "grid", "dots", "blank") else "ruled"
    if kind == "text":
        d = {"blocks": blocks}
        if bg != "ruled":
            d["bg"] = bg
        return json.dumps(d, ensure_ascii=False)
    d: dict = {"strokes": strokes, "bg": bg}
    if stamp:
        d["stamp"] = str(stamp)[:120]
    if marks:
        d["marks"] = clean_marks(marks)
    return json.dumps(d, ensure_ascii=False)


def legacy_pages(typ, body, items, strokes) -> list[dict]:
    """Old single-type notes (text | list | sketch) become one page."""
    if typ == "sketch":
        return [{"id": new_pid(), "kind": "ink", "data": {"strokes": strokes}}]
    blk = {"id": new_pid(), "t": "list", "items": items} if typ == "list" else {"id": new_pid(), "t": "text", "v": body or ""}
    return [{"id": new_pid(), "kind": "text", "data": {"blocks": [blk]}}]


def page_texts(c, nid: str) -> list[str]:
    out = []
    for r in c.execute("SELECT data FROM pages WHERE note_id=? ORDER BY idx", (nid,)):
        d = json.loads(r["data"] or "{}")
        if d.get("stamp"):
            out.append(str(d["stamp"]))
        for b in d.get("blocks", []):
            if b.get("t") == "text":
                out.append(str(b.get("v", "")))
            elif b.get("t") == "list":
                out += [str(i.get("text", "")) for i in b.get("items", [])]
            elif b.get("t") == "table":
                out += [str(x) for row in b.get("rows", []) if isinstance(row, list) for x in row]
    return out


def reindex(c, nid: str):
    r = c.execute("SELECT title,tags,deleted FROM notes WHERE id=?", (nid,)).fetchone()
    c.execute("DELETE FROM fts WHERE id=?", (nid,))
    if r and not r["deleted"]:
        tags = " ".join(json.loads(r["tags"] or "[]"))
        c.execute("INSERT INTO fts(id,text) VALUES(?,?)", (nid, norm(" ".join([r["title"], tags] + page_texts(c, nid)))))


def migrate_pages(c):
    """One-time: notes from before phase 7 get their content converted to a page."""
    rows = c.execute("SELECT id,type,body,items,strokes,deleted FROM notes WHERE id NOT IN (SELECT note_id FROM pages)").fetchall()
    t = now_ms()
    for r in rows:
        for i, p in enumerate(legacy_pages(r["type"], r["body"], json.loads(r["items"] or "[]"), json.loads(r["strokes"] or "[]"))):
            c.execute("INSERT INTO pages VALUES(?,?,?,?,?,?)", (p["id"], r["id"], i, p["kind"], json.dumps(p["data"], ensure_ascii=False), t))
        if not r["deleted"]:
            c.execute("UPDATE notes SET updated=? WHERE id=?", (t, r["id"]))   # so every client re-downloads it with pages
        reindex(c, r["id"])


# ---------- تاریخچه‌ی صفحه‌ها (۲.۱) ----------
VERSION_GAP = int(os.getenv("VERSION_GAP_MIN", "10")) * 60_000     # در حین ویرایش حداکثر هر ۱۰ دقیقه یک نسخه
VERSION_KEEP = int(os.getenv("VERSION_KEEP", "60"))                 # حداکثر نسخه برای هر صفحه


def _blank(data: str) -> bool:
    d = json.loads(data or "{}")
    return not d.get("strokes") and not any(b.get("v") or b.get("items") or b.get("t") in ("img", "draw", "table") for b in d.get("blocks", []))


def snapshot_page(c, pid: str, force: bool = False, t: int | None = None) -> bool:
    """محتوای فعلیِ صفحه را به‌عنوان یک نسخه نگه می‌دارد (اگر فاصله از نسخه‌ی قبلی ≥ ۱۰ دقیقه باشد، یا force)."""
    r = c.execute("SELECT note_id,kind,data FROM pages WHERE id=?", (pid,)).fetchone()
    if not r or _blank(r["data"]):
        return False
    t = t or now_ms()
    last = c.execute("SELECT id,created,data FROM page_versions WHERE page_id=? ORDER BY id DESC LIMIT 1", (pid,)).fetchone()
    if last and last["data"] == r["data"]:
        return False
    if last and not force and t - last["created"] < VERSION_GAP:
        return False
    c.execute("INSERT INTO page_versions(note_id,page_id,kind,data,created) VALUES(?,?,?,?,?)", (r["note_id"], pid, r["kind"], r["data"], t))
    c.execute("DELETE FROM page_versions WHERE page_id=? AND id NOT IN (SELECT id FROM page_versions WHERE page_id=? ORDER BY id DESC LIMIT ?)",
              (pid, pid, VERSION_KEEP))
    return True


def reconcile_pages(c, nid: str, refs: list, t: int, legacy: list | None):
    existing = {r["id"] for r in c.execute("SELECT id FROM pages WHERE note_id=?", (nid,))}
    if refs:
        keep = []
        for i, ref in enumerate(refs):
            if not PID_RE.fullmatch(ref.id) or ref.kind not in ("text", "ink"):
                raise HTTPException(400, "bad page")
            keep.append(ref.id)
            if ref.id in existing:
                c.execute("UPDATE pages SET idx=? WHERE id=?", (i, ref.id))
            elif c.execute("SELECT 1 FROM pages WHERE id=?", (ref.id,)).fetchone():
                raise HTTPException(409, "page id belongs to another note")
            else:
                c.execute("INSERT INTO pages VALUES(?,?,?,?,?,?)", (ref.id, nid, i, ref.kind, "{}", t))
        for pid in existing - set(keep):
            snapshot_page(c, pid, force=True, t=t)      # قبل از حذف صفحه همیشه نسخه ساخته می‌شود
            c.execute("DELETE FROM pages WHERE id=?", (pid,))
    elif not existing:   # a note always has at least one page
        for i, p in enumerate(legacy or [{"id": new_pid(), "kind": "text", "data": {"blocks": []}}]):
            c.execute("INSERT INTO pages VALUES(?,?,?,?,?,?)", (p["id"], nid, i, p["kind"], json.dumps(p["data"], ensure_ascii=False), t))


def pages_by_note(c, ids: list[str]) -> dict:
    out: dict = {}
    for i in range(0, len(ids), 500):
        part = ids[i:i + 500]
        q = "SELECT id,note_id,kind,data FROM pages WHERE note_id IN (%s) ORDER BY note_id, idx" % ",".join("?" * len(part))
        for r in c.execute(q, part):
            out.setdefault(r["note_id"], []).append({"id": r["id"], "kind": r["kind"], **json.loads(r["data"] or "{}")})
    return out


# ---------- reminders ----------
def next_repeat(ms: int, rep: str, now: int) -> int | None:
    if rep not in ("daily", "weekly", "monthly"):
        return None
    d = datetime.fromtimestamp(ms / 1000, TZ)
    while d.timestamp() * 1000 <= now:
        if rep == "daily":
            d += timedelta(days=1)
        elif rep == "weekly":
            d += timedelta(weeks=1)
        else:
            y, m = d.year + d.month // 12, d.month % 12 + 1
            d = d.replace(year=y, month=m, day=min(d.day, calendar.monthrange(y, m)[1]))
    return int(d.timestamp() * 1000)


def preview(c, nid: str) -> str:
    for r in c.execute("SELECT data FROM pages WHERE note_id=? ORDER BY idx", (nid,)):
        for b in json.loads(r["data"] or "{}").get("blocks", []):
            if b.get("t") == "text" and str(b.get("v", "")).strip():
                return str(b["v"]).replace("\n", " ")[:90]
            if b.get("t") == "list":
                left = [i.get("text", "") for i in b.get("items", []) if not i.get("done")]
                if left:
                    return "، ".join(left[:3])
    return ""


def due_check():
    t = now_ms()
    msgs = []
    with db() as c:
        rows = c.execute("SELECT * FROM notes WHERE deleted=0 AND remind_at IS NOT NULL AND fired=0 "
                         "AND remind_at<=?", (t,)).fetchall()
        for r in rows:  # mark first: at-most-once delivery
            nxt = next_repeat(r["remind_at"], r["repeat"], t)
            if nxt:
                c.execute("UPDATE notes SET remind_at=?, updated=? WHERE id=?", (nxt, t, r["id"]))
            else:
                c.execute("UPDATE notes SET fired=1, updated=? WHERE id=?", (t, r["id"]))
            pv = preview(c, r["id"])
            msgs.append({"title": r["title"] or (pv[:20] or "یادآوری"), "body": pv, "id": r["id"], "url": "/#" + r["id"]})
        for r in c.execute("SELECT t.*, n.title AS ntitle FROM tasks t JOIN notes n ON n.id=t.note_id WHERE n.deleted=0 AND t.status!='done' "
                           "AND t.due IS NOT NULL AND t.fired=0 AND t.due<=?", (t,)).fetchall():
            c.execute("UPDATE tasks SET fired=1 WHERE id=?", (r["id"],))   # موعدها هم مثل یادآوری‌ها: حداکثر یک بار
            msgs.append({"title": "کار: " + (r["text"] or "")[:60], "body": ((r["owner"] + " · ") if r["owner"] else "") + (r["ntitle"] or ""),
                         "id": r["note_id"], "task": r["id"], "url": "/#" + r["note_id"]})
    for m in msgs:
        send_push(m)


async def ticker():
    last_purge = last_backup = 0.0
    while True:
        try:
            await asyncio.to_thread(due_check)
            if time.time() - last_backup > 600:          # بکاپ شبانه: هر ۱۰ دقیقه چک می‌شود که امروز ساخته شده یا نه
                last_backup = time.time()
                await asyncio.to_thread(bkp.auto, BACKUP)
            if time.time() - last_purge > 3600:
                last_purge = time.time()
                await asyncio.to_thread(purge_old)
        except Exception as e:
            print("reminder loop error:", e)
        await asyncio.sleep(20)


@asynccontextmanager
async def lifespan(_: FastAPI):
    global VAPID_PUBLIC
    init_db()
    VAPID_PUBLIC = init_vapid()
    task = asyncio.create_task(ticker())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


# ---------- auth ----------
FAILS: dict[str, tuple[int, float]] = {}


def client_ip(r: Request) -> str:
    return r.headers.get("x-forwarded-for", "").split(",")[0].strip() or (r.client.host if r.client else "?")


def auth(request: Request) -> str:
    tok = request.cookies.get(COOKIE)
    if not tok:
        raise HTTPException(401, "login required")
    h = sha(tok)
    with db() as c:
        if not c.execute("SELECT 1 FROM sessions WHERE h=?", (h,)).fetchone():
            raise HTTPException(401, "login required")
        c.execute("UPDATE sessions SET last=? WHERE h=?", (now_ms(), h))
    return h


class Login(BaseModel):
    password: str = Field(max_length=200)


@app.post("/api/login")
def login(b: Login, request: Request, resp: Response):
    k = client_ip(request)
    n, until = FAILS.get(k, (0, 0.0))
    if until > time.time():
        raise HTTPException(429, "تلاش‌های زیاد؛ چند دقیقه بعد دوباره امتحان کن")
    if not check_pw(b.password):
        n += 1
        FAILS[k] = (n, time.time() + min(900, 2 ** n) if n >= 5 else 0.0)
        raise HTTPException(401, "رمز اشتباه است")
    FAILS.pop(k, None)
    tok = secrets.token_urlsafe(32)
    with db() as c:
        c.execute("INSERT INTO sessions VALUES(?,?,?,?)",
                  (sha(tok), now_ms(), now_ms(), request.headers.get("user-agent", "")[:200]))
    resp.set_cookie(COOKIE, tok, max_age=SESSION_DAYS * 86400, httponly=True, secure=SECURE_COOKIE,
                    samesite="lax", path="/")
    return {"ok": True}


@app.post("/api/logout")  # the lock button: drops the session on the server too
def logout(request: Request, resp: Response):
    tok = request.cookies.get(COOKIE)
    if tok:
        with db() as c:
            c.execute("DELETE FROM sessions WHERE h=?", (sha(tok),))
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/me")
def me(_: str = Depends(auth)):
    return {"ok": True, "now": now_ms()}


def webauthn_settings(request: Request) -> tuple[str, str]:
    parsed = urlsplit(str(request.base_url))
    if not parsed.hostname or parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "نشانی سایت برای احراز هویت بیومتریک معتبر نیست")
    return parsed.hostname, f"{parsed.scheme}://{parsed.netloc}"


def save_webauthn_challenge(flow: str, challenge: bytes, session_hash: str | None = None):
    with db() as c:
        c.execute("DELETE FROM webauthn_challenges WHERE expires<=?", (now_ms(),))
        if session_hash is None:
            c.execute("DELETE FROM webauthn_challenges WHERE flow=? AND session_hash IS NULL", (flow,))
        else:
            c.execute("DELETE FROM webauthn_challenges WHERE flow=? AND session_hash=?", (flow, session_hash))
        c.execute("INSERT INTO webauthn_challenges VALUES(?,?,?,?)",
                  (challenge.hex(), flow, session_hash, now_ms() + 300_000))


def take_webauthn_challenge(flow: str, session_hash: str | None = None) -> bytes:
    with db() as c:
        c.execute("BEGIN IMMEDIATE")
        if session_hash is None:
            row = c.execute("SELECT challenge,expires FROM webauthn_challenges "
                            "WHERE flow=? AND session_hash IS NULL ORDER BY expires DESC LIMIT 1",
                            (flow,)).fetchone()
        else:
            row = c.execute("SELECT challenge,expires FROM webauthn_challenges "
                            "WHERE flow=? AND session_hash=? ORDER BY expires DESC LIMIT 1",
                            (flow, session_hash)).fetchone()
        challenge = None
        if row and row["expires"] > now_ms():
            challenge = bytes.fromhex(row["challenge"])
            c.execute("DELETE FROM webauthn_challenges WHERE challenge=?", (row["challenge"],))
    if challenge is None:
        raise HTTPException(400, "درخواست بیومتریک منقضی شده؛ دوباره تلاش کن")
    return challenge


@app.get("/api/bio/check")
def bio_check():
    with db() as c:
        enabled = c.execute("SELECT 1 FROM webauthn_credentials LIMIT 1").fetchone() is not None
    return {"enabled": enabled}


@app.post("/api/bio/register")
def bio_register(request: Request, response: Response, session_hash: str = Depends(auth)):
    rp_id, _ = webauthn_settings(request)
    with db() as c:
        existing = c.execute("SELECT id FROM webauthn_credentials").fetchall()
    options = generate_registration_options(
        rp_id=rp_id,
        rp_name="PediNote",
        user_id=hashlib.sha256(b"PediNote user").digest(),
        user_name="pedinote",
        user_display_name="دفترچه",
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.PREFERRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=[PublicKeyCredentialDescriptor(id=base64.urlsafe_b64decode(r["id"] + "=" * (-len(r["id"]) % 4)))
                             for r in existing],
    )
    save_webauthn_challenge("register", options.challenge, session_hash)
    response.headers["Cache-Control"] = "no-store"
    return json.loads(options_to_json(options))


@app.post("/api/bio/register/complete")
def bio_register_complete(credential: dict[str, Any], request: Request, session_hash: str = Depends(auth)):
    challenge = take_webauthn_challenge("register", session_hash)
    rp_id, origin = webauthn_settings(request)
    try:
        verified = verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origin,
            require_user_verification=True,
        )
    except (WebAuthnException, ValueError, TypeError) as e:
        raise HTTPException(400, "ثبت بیومتریک ناموفق بود؛ دوباره تلاش کن") from e
    credential_id = b64u(verified.credential_id)
    with db() as c:
        result = c.execute("INSERT OR IGNORE INTO webauthn_credentials(id,public_key,sign_count,created) "
                           "VALUES(?,?,?,?)",
                           (credential_id, verified.credential_public_key, verified.sign_count, now_ms()))
        if result.rowcount != 1:
            raise HTTPException(409, "این کلید بیومتریک قبلاً ثبت شده است")
    return {"ok": True}


@app.delete("/api/bio/credentials")
def bio_disable(_: str = Depends(auth)):
    with db() as c:
        c.execute("DELETE FROM webauthn_credentials")
        c.execute("DELETE FROM webauthn_challenges WHERE flow='register'")
    return {"ok": True}


@app.post("/api/bio/authenticate")
def bio_authenticate(request: Request, response: Response):
    rp_id, _ = webauthn_settings(request)
    with db() as c:
        credentials = c.execute("SELECT id FROM webauthn_credentials").fetchall()
    if not credentials:
        raise HTTPException(404, "ورود بیومتریک فعال نیست؛ ابتدا با رمز وارد و آن را فعال کن")
    options = generate_authentication_options(
        rp_id=rp_id,
        allow_credentials=[PublicKeyCredentialDescriptor(
            id=base64.urlsafe_b64decode(r["id"] + "=" * (-len(r["id"]) % 4))) for r in credentials],
        user_verification=UserVerificationRequirement.REQUIRED,
    )
    save_webauthn_challenge("authenticate", options.challenge)
    response.headers["Cache-Control"] = "no-store"
    return json.loads(options_to_json(options))


@app.post("/api/bio/authenticate/complete")
def bio_authenticate_complete(credential: dict[str, Any], request: Request, response: Response):
    challenge = take_webauthn_challenge("authenticate")
    raw_id = credential.get("rawId") or credential.get("id")
    if not isinstance(raw_id, str):
        raise HTTPException(400, "کلید بیومتریک نامعتبر است")
    try:
        credential_id = b64u(base64.urlsafe_b64decode(raw_id + "=" * (-len(raw_id) % 4)))
    except (ValueError, TypeError) as e:
        raise HTTPException(400, "کلید بیومتریک نامعتبر است") from e
    with db() as c:
        stored = c.execute("SELECT public_key,sign_count FROM webauthn_credentials WHERE id=?",
                            (credential_id,)).fetchone()
    if not stored:
        raise HTTPException(400, "کلید بیومتریک ثبت نشده است")
    rp_id, origin = webauthn_settings(request)
    try:
        verified = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=rp_id,
            expected_origin=origin,
            credential_public_key=stored["public_key"],
            credential_current_sign_count=stored["sign_count"],
            require_user_verification=True,
        )
    except (WebAuthnException, ValueError, TypeError) as e:
        raise HTTPException(400, "احراز هویت بیومتریک ناموفق بود") from e
    if not verified.user_verified:
        raise HTTPException(400, "تأیید کاربر انجام نشد")
    token = secrets.token_urlsafe(32)
    with db() as c:
        updated = c.execute("UPDATE webauthn_credentials SET sign_count=? WHERE id=? AND sign_count=?",
                            (verified.new_sign_count, credential_id, stored["sign_count"]))
        if updated.rowcount != 1:
            raise HTTPException(400, "این درخواست بیومتریک قبلاً استفاده شده است")
        c.execute("INSERT INTO sessions VALUES(?,?,?,?)",
                  (sha(token), now_ms(), now_ms(), request.headers.get("user-agent", "")[:200]))
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, secure=SECURE_COOKIE,
                        samesite="lax", path="/")
    response.headers["Cache-Control"] = "no-store"
    return {"ok": True}


@app.get("/api/version")   # عمومی: برای نمایش نسخه در فهرست یادداشت‌ها
def app_version():
    return {"version": version()}


# ---------- notes ----------
class PageRef(BaseModel):
    id: str
    kind: str = "text"                      # text | ink


class NoteIn(BaseModel):
    title: str = Field("", max_length=500)
    pinned: int = 0
    color: int = 1
    remind_at: int | None = None            # epoch ms
    repeat: str = "none"                    # none | daily | weekly | monthly
    ink: int = Field(0, ge=0, le=3)         # 0 black, 1 blue, 2 red, 3 green
    live: int = 0                           # 0 off, 1 sync every second while editing
    tags: list[str] = Field(default_factory=list, max_length=12)
    folder: str = Field("", max_length=64)  # شناسه‌ی پوشه؛ خالی = «همه»
    pages: list[PageRef] = Field(default_factory=list, max_length=300)   # page order; contents go through /pages/{pid}
    # legacy fields: only read when importing old backups / talking to an old client
    type: str | None = None
    body: str = Field("", max_length=500_000)
    items: list[dict] = Field(default_factory=list, max_length=2000)
    strokes: list = Field(default_factory=list)


class PageIn(BaseModel):
    kind: str = "text"
    blocks: list[dict] = Field(default_factory=list, max_length=1000)
    strokes: list = Field(default_factory=list)
    bg: str = Field("ruled", max_length=12)          # ink pages: ruled | grid | dots | blank
    stamp: str = Field("", max_length=120)           # ink pages: date/time line shown at the top (meeting mode)
    marks: list[dict] = Field(default_factory=list, max_length=200)   # ink pages: audio markers {id,x,y,fid,rid,at}


def files_by_note(c, ids: list[str]) -> dict:
    out: dict = {}
    for i in range(0, len(ids), 500):
        part = ids[i:i + 500]
        q = "SELECT id,note_id,name,mime,size,thumb FROM files WHERE note_id IN (%s) ORDER BY created" % ",".join("?" * len(part))
        for f in c.execute(q, part):
            out.setdefault(f["note_id"], []).append({k: f[k] for k in ("id", "name", "mime", "size", "thumb")})
    return out


def note_out(r, files: dict, pages: dict) -> dict:
    d = {k: r[k] for k in ("id", "title", "pinned", "color", "live", "remind_at", "repeat", "fired", "created", "updated", "deleted", "ink")}
    d["folder"] = r["folder"] or ""
    d["tags"], d["files"], d["pages"] = json.loads(r["tags"] or "[]"), files.get(r["id"], []), pages.get(r["id"], [])
    return d


def notes_payload(c, rows) -> list[dict]:
    ids = [r["id"] for r in rows]
    files, pages = files_by_note(c, ids), pages_by_note(c, ids)
    return [note_out(r, files, pages) for r in rows]


@app.get("/api/notes")
def list_notes(since: int = 0, _: str = Depends(auth)):
    """Sync endpoint: everything changed after `since` (deleted notes included as tombstones)."""
    with db() as c:
        rows = c.execute("SELECT * FROM notes WHERE updated>? ORDER BY updated", (since,)).fetchall()
        notes = notes_payload(c, rows)
        folders = [dict(r) for r in c.execute("SELECT id,name,sort,updated FROM folders WHERE deleted=0 ORDER BY sort,created")]
    return {"now": now_ms(), "notes": notes, "folders": folders}


# ---------- پوشه‌ها (۲.۲) ----------
class FolderIn(BaseModel):
    name: str = Field("", max_length=40)
    sort: int = 0


@app.put("/api/folders/{fid}")
def put_folder(fid: str, f: FolderIn, _: str = Depends(auth)):
    name = f.name.strip()
    if not NID_RE.fullmatch(fid) or not name:
        raise HTTPException(400, "نام پوشه خالی است")
    t = now_ms()
    with db() as c:
        c.execute("INSERT INTO folders(id,name,sort,created,updated,deleted) VALUES(?,?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET "
                  "name=excluded.name,sort=excluded.sort,updated=excluded.updated,deleted=0", (fid, name, f.sort, t, t))
    return {"updated": t}


@app.delete("/api/folders/{fid}")
def delete_folder(fid: str, _: str = Depends(auth)):
    """حذف پوشه یادداشت‌ها را پاک نمی‌کند؛ آن‌ها به «همه» برمی‌گردند."""
    t = now_ms()
    with db() as c:
        c.execute("UPDATE notes SET folder='', updated=? WHERE folder=?", (t, fid))
        c.execute("UPDATE folders SET deleted=1, updated=? WHERE id=?", (t, fid))
    return {"ok": True, "updated": t}


NID_RE = re.compile(r"[A-Za-z0-9_-]{8,64}")


def write_note(c, nid: str, n: NoteIn, t: int):
    """Insert/update a note's metadata and page list (clears the deleted flag) and refresh its search entry."""
    old = c.execute("SELECT remind_at,fired,created FROM notes WHERE id=?", (nid,)).fetchone()
    fired = old["fired"] if old and old["remind_at"] == n.remind_at else 0
    tags = [x.strip()[:30] for x in n.tags if x.strip()][:12]
    c.execute(
        "INSERT INTO notes(id,title,pinned,color,live,remind_at,repeat,fired,created,updated,deleted) "
        "VALUES(?,?,?,?,?,?,?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET title=excluded.title,pinned=excluded.pinned,"
        "color=excluded.color,live=excluded.live,remind_at=excluded.remind_at,repeat=excluded.repeat,fired=excluded.fired,"
        "updated=excluded.updated,deleted=0",
        (nid, n.title, int(bool(n.pinned)), n.color, int(bool(n.live)), n.remind_at, n.repeat, fired, old["created"] if old else t, t))
    folder = n.folder if n.folder and c.execute("SELECT 1 FROM folders WHERE id=? AND deleted=0", (n.folder,)).fetchone() else ""
    c.execute("UPDATE notes SET ink=?, tags=?, folder=? WHERE id=?", (n.ink, json.dumps(tags, ensure_ascii=False), folder, nid))
    legacy = legacy_pages(n.type, n.body, n.items, n.strokes) if n.type in ("text", "list", "sketch") else None
    reconcile_pages(c, nid, n.pages, t, legacy)
    reindex(c, nid)


@app.put("/api/notes/{nid}")
def put_note(nid: str, n: NoteIn, _: str = Depends(auth)):
    """Create/update a note's metadata and page order (last write wins). Also restores from the trash."""
    if not NID_RE.fullmatch(nid):
        raise HTTPException(400, "bad id")
    if n.repeat not in REPEATS:
        raise HTTPException(400, "bad repeat")
    t = now_ms()
    with db() as c:
        write_note(c, nid, n, t)
    return {"updated": t}


@app.put("/api/notes/{nid}/pages/{pid}")
def put_page(nid: str, pid: str, p: PageIn, _: str = Depends(auth)):
    """Save one page's content, so drawing never re-uploads the whole note."""
    if p.kind not in ("text", "ink"):
        raise HTTPException(400, "bad kind")
    t = now_ms()
    with db() as c:
        if not c.execute("SELECT 1 FROM pages WHERE id=? AND note_id=?", (pid, nid)).fetchone():
            raise HTTPException(404, "page not found")
        snapshot_page(c, pid, t=t)                      # نسخه‌ی قبل از این ذخیره (حداکثر هر ۱۰ دقیقه)
        c.execute("UPDATE pages SET kind=?, data=?, updated=? WHERE id=?", (p.kind, page_data_json(p.kind, p.blocks, p.strokes, p.bg, p.stamp, p.marks), t, pid))
        c.execute("UPDATE notes SET updated=? WHERE id=?", (t, nid))
        reindex(c, nid)
    return {"updated": t}


@app.get("/api/notes/{nid}/pages/{pid}/versions")
def page_versions(nid: str, pid: str, _: str = Depends(auth)):
    with db() as c:
        rows = c.execute("SELECT id,kind,data,created FROM page_versions WHERE note_id=? AND page_id=? ORDER BY id", (nid, pid)).fetchall()
    return {"versions": [{"id": r["id"], "kind": r["kind"], "created": r["created"], **json.loads(r["data"] or "{}")} for r in rows]}


@app.post("/api/notes/{nid}/pages/{pid}/snapshot")
def page_snapshot(nid: str, pid: str, _: str = Depends(auth)):
    """قبل از کارهای مخرب (پاک کردن همه، برگرداندن نسخه) از وضعیت فعلی روی سرور نسخه می‌گیرد."""
    with db() as c:
        if not c.execute("SELECT 1 FROM pages WHERE id=? AND note_id=?", (pid, nid)).fetchone():
            raise HTTPException(404, "page not found")
        return {"saved": snapshot_page(c, pid, force=True)}


@app.delete("/api/notes/{nid}")
def delete_note(nid: str, _: str = Depends(auth)):
    with db() as c:
        c.execute("UPDATE notes SET deleted=1, updated=? WHERE id=?", (now_ms(), nid))
        c.execute("DELETE FROM fts WHERE id=?", (nid,))
    return {"ok": True}


def purge_notes(c, ids):
    for nid in ids:
        for f in c.execute("SELECT id FROM files WHERE note_id=?", (nid,)).fetchall():
            for suffix in ("", ".thumb"):
                (UPLOADS / (f["id"] + suffix)).unlink(missing_ok=True)
        c.execute("DELETE FROM files WHERE note_id=?", (nid,))
        c.execute("DELETE FROM pages WHERE note_id=?", (nid,))
        c.execute("DELETE FROM page_versions WHERE note_id=?", (nid,))
        c.execute("DELETE FROM tasks WHERE note_id=?", (nid,))
        c.execute("DELETE FROM shares WHERE note_id=?", (nid,))
        c.execute("DELETE FROM fts WHERE id=?", (nid,))
        c.execute("DELETE FROM notes WHERE id=?", (nid,))


def purge_old():
    cutoff = now_ms() - TRASH_DAYS * 86_400_000
    with db() as c:
        purge_notes(c, [r["id"] for r in c.execute("SELECT id FROM notes WHERE deleted=1 AND updated<?", (cutoff,))])


@app.get("/api/trash")
def trash(_: str = Depends(auth)):
    with db() as c:
        rows = c.execute("SELECT * FROM notes WHERE deleted=1 ORDER BY updated DESC").fetchall()
        notes = notes_payload(c, rows)
    return {"now": now_ms(), "days": TRASH_DAYS, "notes": notes}


@app.delete("/api/notes/{nid}/purge")
def purge_note(nid: str, _: str = Depends(auth)):
    with db() as c:  # only notes that are already in the trash can be removed for good
        purge_notes(c, [r["id"] for r in c.execute("SELECT id FROM notes WHERE id=? AND deleted=1", (nid,))])
    return {"ok": True}


@app.post("/api/trash/empty")
def trash_empty(_: str = Depends(auth)):
    with db() as c:
        purge_notes(c, [r["id"] for r in c.execute("SELECT id FROM notes WHERE deleted=1")])
    return {"ok": True}


class Snooze(BaseModel):
    minutes: int = Field(10, ge=1, le=60 * 24 * 30)


@app.post("/api/notes/{nid}/snooze")
def snooze(nid: str, b: Snooze, _: str = Depends(auth)):
    t = now_ms()
    with db() as c:
        c.execute("UPDATE notes SET remind_at=?, fired=0, updated=? WHERE id=? AND deleted=0",
                  (t + b.minutes * 60_000, t, nid))
    return {"ok": True}


@app.get("/api/search")
def search(q: str, _: str = Depends(auth)):
    toks = [t for t in re.split(r"\W+", norm(q)) if t]
    if not toks:
        return {"ids": []}
    expr = " ".join('"%s"*' % t for t in toks)
    with db() as c:
        rows = c.execute("SELECT id FROM fts WHERE fts MATCH ? ORDER BY rank LIMIT 100", (expr,)).fetchall()
    return {"ids": [r["id"] for r in rows]}


# ---------- files ----------
def process_image(path: Path) -> bool:
    """Fix orientation, shrink huge photos, write a small thumbnail. Returns True if a thumb exists."""
    from PIL import Image, ImageOps
    try:
        with Image.open(path) as im:
            fmt = im.format
            im = ImageOps.exif_transpose(im)
            if fmt in ("JPEG", "PNG", "WEBP") and max(im.size) > 2560:
                big = im.copy()
                big.thumbnail((2560, 2560))
                big.save(path, fmt, **({"quality": 85, "optimize": True} if fmt == "JPEG" else {}))
            th = im.copy()
            th.thumbnail((480, 480))
            th.convert("RGB").save(str(path) + ".thumb", "JPEG", quality=80)
        return True
    except Exception:
        return False


@app.post("/api/notes/{nid}/files")
async def upload(nid: str, file: UploadFile = File(...), _: str = Depends(auth)):
    with db() as c:
        if not c.execute("SELECT 1 FROM notes WHERE id=?", (nid,)).fetchone():
            raise HTTPException(404, "note not found")
    fid, path, size = uuid.uuid4().hex, None, 0
    path = UPLOADS / fid
    try:
        with open(path, "wb") as f:
            while chunk := await file.read(1 << 20):
                size += len(chunk)
                if size > MAX_UPLOAD:
                    raise HTTPException(413, "فایل بزرگ‌تر از حد مجاز است")
                f.write(chunk)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    name = os.path.basename(file.filename or "file").replace("\x00", "")[:200] or "file"
    mime = (file.content_type or mimetypes.guess_type(name)[0] or "application/octet-stream").split(";")[0].strip().lower()
    thumb = await asyncio.to_thread(process_image, path) if mime.startswith("image/") else False
    size = path.stat().st_size
    with db() as c:
        c.execute("INSERT INTO files VALUES(?,?,?,?,?,?,?)", (fid, nid, name, mime, size, int(thumb), now_ms()))
        c.execute("UPDATE notes SET updated=? WHERE id=?", (now_ms(), nid))
    return {"id": fid, "name": name, "mime": mime, "size": size, "thumb": int(thumb)}


def _file_row(fid: str):
    with db() as c:
        r = c.execute("SELECT * FROM files WHERE id=?", (fid,)).fetchone()
    if not r or not re.fullmatch(r"[0-9a-f]{32}", fid):
        raise HTTPException(404)
    return r


_SAFE = {"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox",
         "Cache-Control": "private, max-age=31536000, immutable"}


def _ranged(path: Path, mime: str, rng: str | None) -> Response:
    """Byte-range response; Safari/iOS will not play <audio> without it, and seeking needs it everywhere."""
    size = path.stat().st_size
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", (rng or "").strip())
    start, end = 0, size - 1
    if m and (m.group(1) or m.group(2)):
        if m.group(1):
            start = int(m.group(1))
            end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
        else:                                   # "bytes=-N": the last N bytes
            start = max(0, size - int(m.group(2)))
        if start > end or start >= size:
            return Response(status_code=416, headers={"Content-Range": "bytes */%d" % size})
    with open(path, "rb") as f:
        f.seek(start)
        body = f.read(end - start + 1)
    h = {**_SAFE, "Accept-Ranges": "bytes", "Content-Length": str(len(body))}
    if m:
        h["Content-Range"] = "bytes %d-%d/%d" % (start, end, size)
    return Response(body, status_code=206 if m else 200, media_type=mime, headers=h)


@app.get("/api/files/{fid}")
def get_file(fid: str, request: Request, _: str = Depends(auth)):
    r = _file_row(fid)
    if r["mime"].startswith("audio/"):
        return _ranged(UPLOADS / fid, r["mime"], request.headers.get("range"))
    kind = "inline" if r["mime"] in INLINE_MIME else "attachment"
    return FileResponse(UPLOADS / fid, media_type=r["mime"], filename=r["name"],
                        content_disposition_type=kind, headers=_SAFE)


@app.get("/api/files/{fid}/thumb")
def get_thumb(fid: str, _: str = Depends(auth)):
    r = _file_row(fid)
    p = Path(str(UPLOADS / fid) + ".thumb")
    if not r["thumb"] or not p.exists():
        raise HTTPException(404)
    return FileResponse(p, media_type="image/jpeg", headers=_SAFE)


@app.delete("/api/files/{fid}")
def delete_file(fid: str, _: str = Depends(auth)):
    _file_row(fid)
    with db() as c:
        c.execute("DELETE FROM files WHERE id=?", (fid,))
    (UPLOADS / fid).unlink(missing_ok=True)
    Path(str(UPLOADS / fid) + ".thumb").unlink(missing_ok=True)
    return {"ok": True}


# ---------- backup ----------
def md_of(n: dict) -> str:
    out = ["# " + (n["title"] or "بدون عنوان")]
    if n["tags"]:
        out.append(" ".join("#" + t.replace(" ", "_") for t in n["tags"]))
    if n["remind_at"]:
        out.append("یادآوری: " + datetime.fromtimestamp(n["remind_at"] / 1000, TZ).strftime("%Y-%m-%d %H:%M"))
    for i, pg in enumerate(n["pages"], 1):
        if len(n["pages"]) > 1:
            out.append("## صفحه‌ی %d" % i)
        if pg["kind"] == "ink":
            out.append("(صفحه‌ی دست‌نویس%s)" % ((" — " + pg["stamp"]) if pg.get("stamp") else ""))
            continue
        for b in pg.get("blocks", []):
            if b.get("t") == "list":
                kind = b.get("kind", "check")
                mark = (lambda i, it: "- [%s] " % ("x" if it.get("done") else " ")) if kind == "check" else \
                       (lambda i, it: "%d. " % (i + 1)) if kind == "number" else (lambda i, it: "- ")
                out.append("\n".join(mark(i, it) + str(it.get("text", "")) for i, it in enumerate(b.get("items", []))))
            elif b.get("t") == "text":
                out.append(("## " if b.get("s") == "h" else "") + str(b.get("v", "")))
            elif b.get("t") == "table" and b.get("rows"):
                rows = [[str(x).replace("|", "/").replace("\n", " ") for x in r] for r in b["rows"] if isinstance(r, list)]
                if rows:
                    w = max(len(r) for r in rows)
                    rows = [r + [""] * (w - len(r)) for r in rows]
                    out.append("\n".join(["| " + " | ".join(rows[0]) + " |", "|" + " --- |" * w] + ["| " + " | ".join(r) + " |" for r in rows[1:]]))
            elif b.get("t") == "img":
                out.append("(عکس: %s)" % str(b.get("name", "")))
            elif b.get("t") == "mark":
                sec = int(b.get("at", 0) or 0) // 1000
                out.append("(نشانه‌ی صدا %02d:%02d)" % (sec // 60, sec % 60))
            elif b.get("t") == "draw":
                out.append("(نقاشی)")
    if n["files"]:
        out.append("پیوست‌ها: " + "، ".join(f["name"] for f in n["files"]))
    return "\n\n".join(x for x in out if x)


@app.get("/api/export")
def export(_: str = Depends(auth)):
    """ZIP with notes.json (restorable), notes.md (readable) and every attachment."""
    tmp = tempfile.SpooledTemporaryFile(max_size=64 << 20)
    with db() as c:
        rows = c.execute("SELECT * FROM notes WHERE deleted=0 ORDER BY updated DESC").fetchall()
        notes = notes_payload(c, rows)
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("notes.json", json.dumps({"version": 2, "exported": now_ms(), "notes": notes}, ensure_ascii=False))
        z.writestr("notes.md", "\n\n---\n\n".join(md_of(n) for n in notes))
        for n in notes:
            for f in n["files"]:
                if (UPLOADS / f["id"]).exists():
                    z.write(UPLOADS / f["id"], "files/" + f["id"])
    tmp.seek(0)
    name = "notes-%s.zip" % datetime.now(TZ).strftime("%Y-%m-%d")
    return StreamingResponse(iter(lambda: tmp.read(1 << 20), b""), media_type="application/zip",
                             headers={"Content-Disposition": 'attachment; filename="%s"' % name},
                             background=BackgroundTask(tmp.close))


def _import(z: zipfile.ZipFile, data: dict) -> int:
    names, count, t = set(z.namelist()), 0, now_ms()
    for raw in data.get("notes", []):
        nid = str(raw.get("id", ""))
        if not NID_RE.fullmatch(nid):
            continue
        praw = [p for p in raw.get("pages", []) if isinstance(p, dict)]
        try:
            n = NoteIn.model_validate({**raw, "pages": [{"id": str(p.get("id", "")), "kind": p.get("kind", "text")} for p in praw]})
        except Exception:
            continue
        if n.repeat not in REPEATS:
            continue
        with db() as c:
            try:
                write_note(c, nid, n, t)
            except HTTPException:
                continue
            for p in praw:   # page contents (backups from phase 7 on); older backups are converted by write_note
                k = p.get("kind", "text")
                c.execute("UPDATE pages SET data=? WHERE id=? AND note_id=?",
                          (page_data_json(k, p.get("blocks", []), p.get("strokes", []), p.get("bg", "ruled"), p.get("stamp", ""), p.get("marks")),
                           str(p.get("id", "")), nid))
            reindex(c, nid)
            for f in raw.get("files", []):
                fid = str(f.get("id", ""))
                if not re.fullmatch(r"[0-9a-f]{32}", fid) or "files/" + fid not in names:
                    continue
                if c.execute("SELECT 1 FROM files WHERE id=?", (fid,)).fetchone():
                    continue
                with z.open("files/" + fid) as src, open(UPLOADS / fid, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                mime = str(f.get("mime", "application/octet-stream"))
                thumb = process_image(UPLOADS / fid) if mime.startswith("image/") else False
                c.execute("INSERT INTO files VALUES(?,?,?,?,?,?,?)", (fid, nid, str(f.get("name", "file"))[:200], mime,
                                                                       (UPLOADS / fid).stat().st_size, int(thumb), now_ms()))
        count += 1
    return count


@app.post("/api/import")
async def import_backup(file: UploadFile = File(...), _: str = Depends(auth)):
    tmp, size = tempfile.SpooledTemporaryFile(max_size=64 << 20), 0
    while chunk := await file.read(1 << 20):
        size += len(chunk)
        if size > MAX_IMPORT:
            raise HTTPException(413, "فایل بکاپ بزرگ‌تر از حد مجاز است")
        tmp.write(chunk)
    tmp.seek(0)
    try:
        z = zipfile.ZipFile(tmp)
        data = json.loads(z.read("notes.json"))
    except Exception:
        raise HTTPException(400, "فایل بکاپ معتبر نیست")
    return {"imported": await asyncio.to_thread(_import, z, data)}


# ---------- کارهای جلسه (۲.۵) ----------
class TaskIn(BaseModel):
    note_id: str = Field(max_length=64)
    page_id: str = Field("", max_length=64)
    block_id: str = Field("", max_length=64)
    text: str = Field("", max_length=500)
    owner: str = Field("", max_length=80)
    due: int | None = None
    status: str = Field("todo", max_length=10)
    fid: str = Field("", max_length=64)       # فایل ضبط (اگر کار از جایی از جلسه‌ی ضبط‌شده ساخته شده)
    at: int | None = None                     # لحظه‌ی صدا (میلی‌ثانیه)


def task_out(r) -> dict:
    return {k: r[k] for k in ("id", "note_id", "page_id", "block_id", "text", "owner", "due", "status", "fid", "at", "created", "updated")} | {"title": r["ntitle"] if "ntitle" in r.keys() else ""}


@app.get("/api/tasks")
def list_tasks(_: str = Depends(auth)):
    with db() as c:
        rows = c.execute("SELECT t.*, n.title AS ntitle FROM tasks t JOIN notes n ON n.id=t.note_id WHERE n.deleted=0 ORDER BY t.created").fetchall()
    return {"now": now_ms(), "tasks": [task_out(r) for r in rows]}


@app.put("/api/tasks/{tid}")
def put_task(tid: str, b: TaskIn, _: str = Depends(auth)):
    if not NID_RE.fullmatch(tid):
        raise HTTPException(400, "bad id")
    status = b.status if b.status in ("todo", "doing", "done") else "todo"
    t = now_ms()
    with db() as c:
        if not c.execute("SELECT 1 FROM notes WHERE id=? AND deleted=0", (b.note_id,)).fetchone():
            raise HTTPException(404, "یادداشت پیدا نشد")
        old = c.execute("SELECT due, fired FROM tasks WHERE id=?", (tid,)).fetchone()
        fired = old["fired"] if old and old["due"] == b.due else 0       # موعد عوض شد => دوباره یادآوری شود
        c.execute("INSERT INTO tasks(id,note_id,page_id,block_id,text,owner,due,status,fired,fid,at,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) "
                  "ON CONFLICT(id) DO UPDATE SET page_id=excluded.page_id,block_id=excluded.block_id,text=excluded.text,owner=excluded.owner,due=excluded.due,"
                  "status=excluded.status,fired=?,fid=excluded.fid,at=excluded.at,updated=excluded.updated",
                  (tid, b.note_id, b.page_id, b.block_id, b.text.strip(), b.owner.strip(), b.due, status, fired, b.fid, b.at, t, t, fired))
    return {"updated": t}


@app.delete("/api/tasks/{tid}")
def delete_task(tid: str, _: str = Depends(auth)):
    with db() as c:
        c.execute("DELETE FROM tasks WHERE id=?", (tid,))
    return {"ok": True}


@app.post("/api/tasks/{tid}/snooze")
def snooze_task(tid: str, b: Snooze, _: str = Depends(auth)):
    with db() as c:
        c.execute("UPDATE tasks SET due=?, fired=0, updated=? WHERE id=?", (now_ms() + max(1, min(b.minutes, 1440)) * 60_000, now_ms(), tid))
    return {"ok": True}


# ---------- لینک اشتراک فقط‌خواندنی (۲.۵) ----------
# توکن ۲۵۶ بیتی تصادفی؛ فقط هشِ آن ذخیره می‌شود (پس بعد از ساخت قابل نمایش نیست، فقط باطل می‌شود).
# دسترسی فقط خواندن، فقط همان یادداشت (فایل‌ها هم فقط اگر داخل همان یادداشت باشند)، رمز اختیاری، انقضا، باطل‌کردن.
SHARE_COOKIE_H = 12 * 3600
SHARE_HEADERS = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
                 "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; "
                                            "font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}


class ShareIn(BaseModel):
    days: int | None = Field(7, ge=1, le=365)     # None = بدون انقضا
    password: str = Field("", max_length=100)


def _share_key() -> bytes:
    with db() as c:
        r = c.execute("SELECT v FROM kv WHERE k='share_key'").fetchone()
        if r:
            return bytes.fromhex(r["v"])
        k = os.urandom(32)
        c.execute("INSERT INTO kv VALUES('share_key',?)", (k.hex(),))
        return k


def _share_sig(sid: str, exp: int) -> str:
    return hmac.new(_share_key(), ("%s.%d" % (sid, exp)).encode(), hashlib.sha256).hexdigest()


def _share_row(token: str):
    if not re.fullmatch(r"[A-Za-z0-9_-]{30,64}", token or ""):
        raise HTTPException(404)
    with db() as c:
        r = c.execute("SELECT s.*, n.deleted AS ndel FROM shares s JOIN notes n ON n.id=s.note_id WHERE s.token_hash=?", (sha(token),)).fetchone()
    if not r or r["revoked"] or r["ndel"] or (r["expires"] and r["expires"] < now_ms()):
        raise HTTPException(404)          # باطل، منقضی یا یادداشت در سطل زباله: یکسان «پیدا نشد»
    return r


def _share_unlocked(r, request: Request) -> bool:
    if not r["pw"]:
        return True
    ck = request.cookies.get("sh_" + r["id"], "")
    try:
        exp, sig = ck.split(".", 1)
        return int(exp) > now_ms() and hmac.compare_digest(sig, _share_sig(r["id"], int(exp)))
    except Exception:
        return False


@app.post("/api/notes/{nid}/shares")
def create_share(nid: str, b: ShareIn, request: Request, _: str = Depends(auth)):
    t = now_ms()
    with db() as c:
        if not c.execute("SELECT 1 FROM notes WHERE id=? AND deleted=0", (nid,)).fetchone():
            raise HTTPException(404, "یادداشت پیدا نشد")
        token, sid = secrets.token_urlsafe(32), secrets.token_hex(6)
        exp = t + b.days * 86_400_000 if b.days else None
        c.execute("INSERT INTO shares(id,token_hash,note_id,created,expires,pw) VALUES(?,?,?,?,?,?)", (sid, sha(token), nid, t, exp, hash_pw(b.password) if b.password else ""))
    return {"id": sid, "token": token, "path": "/s/" + token, "expires": exp, "has_pw": bool(b.password)}


@app.get("/api/shares")
def list_shares(_: str = Depends(auth)):
    t = now_ms()
    with db() as c:
        rows = c.execute("SELECT s.id, s.note_id, s.created, s.expires, s.views, s.pw!='' AS has_pw, n.title FROM shares s JOIN notes n ON n.id=s.note_id "
                         "WHERE s.revoked=0 AND n.deleted=0 AND (s.expires IS NULL OR s.expires>?) ORDER BY s.created DESC", (t,)).fetchall()
    return {"shares": [dict(r) | {"has_pw": bool(r["has_pw"])} for r in rows]}


@app.delete("/api/shares/{sid}")
def revoke_share(sid: str, _: str = Depends(auth)):
    with db() as c:
        c.execute("UPDATE shares SET revoked=1 WHERE id=?", (sid,))
    return {"ok": True}


@app.get("/s/{token}")
def share_page(token: str):
    _share_row(token)
    return FileResponse(WEB / "share.html", media_type="text/html", headers=SHARE_HEADERS)


@app.get("/api/s/{token}")
def share_data(token: str, request: Request):
    r = _share_row(token)
    if not _share_unlocked(r, request):
        return JSONResponse({"locked": True}, headers=SHARE_HEADERS)
    with db() as c:
        c.execute("UPDATE shares SET views=views+1 WHERE id=?", (r["id"],))
        n = notes_payload(c, c.execute("SELECT * FROM notes WHERE id=?", (r["note_id"],)).fetchall())[0]
    pages = []
    for p in n["pages"]:
        q = {k: v for k, v in p.items() if k not in ("marks",)}
        pages.append(q)
    files = [{"id": f["id"], "name": f["name"], "mime": f["mime"], "thumb": f.get("thumb", 0)} for f in n["files"] if not f["mime"].startswith("audio/")]
    return JSONResponse({"locked": False, "title": n["title"], "updated": n["updated"], "color": n["color"], "pages": pages, "files": files, "expires": r["expires"]}, headers=SHARE_HEADERS)


class Unlock(BaseModel):
    password: str = Field(max_length=100)


@app.post("/api/s/{token}/unlock")
def share_unlock(token: str, b: Unlock, request: Request):
    r = _share_row(token)
    k = "s:%s:%s" % (client_ip(request), r["id"])
    n, until = FAILS.get(k, (0, 0.0))
    if until > time.time():
        raise HTTPException(429, "تلاش‌های زیاد؛ چند دقیقه بعد دوباره امتحان کن")
    ok = False
    if r["pw"]:
        salt = r["pw"].split("$")[0]
        ok = hmac.compare_digest(hash_pw(b.password, bytes.fromhex(salt)), r["pw"])
    if not ok:
        n += 1
        FAILS[k] = (n, time.time() + 600 if n >= 6 else 0.0)
        raise HTTPException(403, "رمز درست نیست")
    FAILS.pop(k, None)
    exp = now_ms() + SHARE_COOKIE_H * 1000
    resp = JSONResponse({"ok": True}, headers=SHARE_HEADERS)
    resp.set_cookie("sh_" + r["id"], "%d.%s" % (exp, _share_sig(r["id"], exp)), max_age=SHARE_COOKIE_H, httponly=True, samesite="strict", path="/", secure=request.url.scheme == "https")
    return resp


@app.get("/api/s/{token}/f/{fid}")
def share_file(token: str, fid: str, request: Request, thumb: int = 0):
    r = _share_row(token)
    if not _share_unlocked(r, request):
        raise HTTPException(403)
    with db() as c:
        f = c.execute("SELECT * FROM files WHERE id=? AND note_id=?", (fid, r["note_id"])).fetchone()   # فقط پیوست‌های همین یادداشت
    if not f or f["mime"].startswith("audio/"):
        raise HTTPException(404)
    h = {**SHARE_HEADERS, **_SAFE}
    if thumb:
        tp = Path(str(UPLOADS / fid) + ".thumb")
        if f["thumb"] and tp.exists():
            return FileResponse(tp, media_type="image/jpeg", headers=h)
    kind = "inline" if f["mime"] in INLINE_MIME else "attachment"
    return FileResponse(UPLOADS / fid, media_type=f["mime"], filename=f["name"], content_disposition_type=kind, headers=h)


# ---------- بکاپ خودکار (نسخه‌ی ۱.۹) ----------
@app.get("/api/backups")
def backups_list(_: str = Depends(auth)):
    items = bkp.list_backups(BACKUP)
    return {"items": items, "dir": str(BACKUP.dir), "hour": BACKUP.hour, "keep": {"daily": BACKUP.keep_daily, "weekly": BACKUP.keep_weekly},
            "last": items[0]["created"] if items else None}


@app.post("/api/backups/run")
def backups_run(_: str = Depends(auth)):
    """دکمه‌ی «همین الان»."""
    try:
        return bkp.create(BACKUP, "manual")
    except Exception as e:
        raise HTTPException(500, "بکاپ ساخته نشد: %s" % e)


@app.get("/api/backups/{name}")
def backups_download(name: str, _: str = Depends(auth)):
    if not bkp.NAME_RE.fullmatch(name) or not (BACKUP.dir / name).is_file():
        raise HTTPException(404)
    return FileResponse(BACKUP.dir / name, media_type="application/zip", filename=name, headers={"Cache-Control": "no-store"})


@app.post("/api/backups/{name}/restore")
def backups_restore(name: str, _: str = Depends(auth)):
    """بازیابی؛ قبلش خودکار از وضعیت فعلی یک نسخه‌ی prerestore گرفته می‌شود."""
    try:
        return bkp.restore(BACKUP, name, reindex)
    except FileNotFoundError:
        raise HTTPException(404, "این بکاپ پیدا نشد")
    except (ValueError, RuntimeError) as e:
        raise HTTPException(400, str(e))


# ---------- push subscriptions ----------
class Sub(BaseModel):
    endpoint: str
    keys: dict


@app.get("/api/push/key")
def push_key(_: str = Depends(auth)):
    return {"key": VAPID_PUBLIC}


@app.post("/api/push/subscribe")
def push_sub(s: Sub, _: str = Depends(auth)):
    with db() as c:
        c.execute("INSERT INTO push VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,"
                  "auth=excluded.auth", (s.endpoint, s.keys.get("p256dh", ""), s.keys.get("auth", ""), now_ms()))
    return {"ok": True}


@app.post("/api/push/unsubscribe")
def push_unsub(s: Sub, _: str = Depends(auth)):
    with db() as c:
        c.execute("DELETE FROM push WHERE endpoint=?", (s.endpoint,))
    return {"ok": True}


@app.post("/api/push/test")
def push_test(_: str = Depends(auth)):
    send_push({"title": "آزمایش یادآوری", "body": "اگر این را می‌بینی، نوتیفیکیشن کار می‌کند.", "url": "/"})
    return {"ok": True}


# ---------- frontend (built PWA), mounted last so /api wins ----------
if WEB.exists():
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
