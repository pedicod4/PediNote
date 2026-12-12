"""بکاپ خودکار دفترچه (نسخه‌ی ۱.۹).

هر شب یک ZIP کامل می‌سازد: ``notes.db`` (با API بکاپِ خودِ SQLite، نه کپی خام فایلِ در حال نوشتن)،
همه‌ی پیوست‌ها زیر ``files/`` و یک ``meta.json``. ۷ نسخه‌ی روزانه و ۴ نسخه‌ی هفتگی نگه داشته می‌شود
و قدیمی‌ترها خودکار پاک می‌شوند. هر بکاپ بلافاصله بعد از ساخته شدن تست (verify) می‌شود.

بازیابی (restore) فقط محتوای یادداشت‌ها را برمی‌گرداند (یادداشت‌ها، صفحه‌ها، پیوست‌ها، پوشه‌ها...)؛
رمز، نشست‌ها، اشتراک نوتیفیکیشن و اثر انگشت دست‌نخورده می‌مانند. یادداشت‌هایی که بعد از بکاپ ساخته شده‌اند
حذف نمی‌شوند، به سطل زباله می‌روند. قبل از هر بازیابی خودکار یک نسخه‌ی ``prerestore`` از وضعیت فعلی گرفته می‌شود.

این ماژول به fastapi وابسته نیست تا جدا تست شود.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import sqlite3
import tempfile
import threading
import time
import zipfile
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

NAME_RE = re.compile(r"(daily|weekly|manual|prerestore)-[0-9]{4}-[0-9A-Za-z-]{2,24}\.zip")
KINDS = ("daily", "weekly", "manual", "prerestore")
# جدول‌هایی که با بازیابی برمی‌گردند: (نام جدول، ستونِ شناسه‌ی یادداشت)
NOTE_TABLES = (("pages", "note_id"), ("files", "note_id"), ("page_versions", "note_id"), ("tasks", "note_id"))
_LOCK = threading.Lock()


@dataclass
class Cfg:
    data: Path
    uploads: Path
    dir: Path
    tz: ZoneInfo
    keep_daily: int = 7
    keep_weekly: int = 4
    keep_manual: int = 5
    keep_prerestore: int = 3
    hour: int = 3                      # بعد از این ساعتِ محلی بکاپ شبانه ساخته می‌شود

    @property
    def db(self) -> Path:
        return self.data / "notes.db"


def _now_ms() -> int:
    return int(time.time() * 1000)


def _stamp(cfg: Cfg, kind: str, d: datetime) -> str:
    if kind == "daily":
        return "daily-" + d.strftime("%Y-%m-%d") + ".zip"
    if kind == "weekly":
        y, w, _ = d.isocalendar()
        return "weekly-%d-W%02d.zip" % (y, w)
    return "%s-%s.zip" % (kind, d.strftime("%Y-%m-%d-%H%M%S"))


def kind_of(name: str) -> str:
    return name.split("-", 1)[0]


def _snapshot_db(src: Path, dst: Path) -> None:
    """نسخه‌ی یک‌دست از دیتابیس زنده با API بکاپ SQLite (امن حتی وسط نوشتن)."""
    s = sqlite3.connect(src, timeout=30)
    d = sqlite3.connect(dst)
    try:
        s.backup(d)
    finally:
        d.close()
        s.close()


def _tables(c: sqlite3.Connection, schema: str = "main") -> set[str]:
    return {r[0] for r in c.execute("SELECT name FROM %s.sqlite_master WHERE type='table'" % schema)}


def create(cfg: Cfg, kind: str = "daily", when: datetime | None = None) -> dict:
    """یک بکاپ می‌سازد، بلافاصله تستش می‌کند و اگر سالم نبود پاکش می‌کند."""
    if kind not in KINDS:
        raise ValueError("kind")
    cfg.dir.mkdir(parents=True, exist_ok=True)
    when = when or datetime.now(cfg.tz)
    name = _stamp(cfg, kind, when)
    final = cfg.dir / name
    with _LOCK:
        tmpdir = Path(tempfile.mkdtemp(prefix=".tmp-", dir=cfg.dir))
        try:
            snap = tmpdir / "notes.db"
            _snapshot_db(cfg.db, snap)
            c = sqlite3.connect(snap)
            try:
                files = [dict(zip(("id", "name", "size"), r)) for r in c.execute("SELECT id,name,size FROM files")]
                n_notes = c.execute("SELECT COUNT(*) FROM notes WHERE deleted=0").fetchone()[0]
            finally:
                c.close()
            part = tmpdir / "out.zip"
            missing = 0
            with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
                z.write(snap, "notes.db")
                for f in files:
                    p = cfg.uploads / f["id"]
                    if not p.exists():
                        missing += 1
                        continue
                    z.write(p, "files/" + f["id"])
                    t = Path(str(p) + ".thumb")
                    if t.exists():
                        z.write(t, "files/" + f["id"] + ".thumb")
                z.writestr("meta.json", json.dumps({
                    "app": "daftarche", "kind": kind, "created": _now_ms(), "notes": n_notes,
                    "files": len(files) - missing, "missing": missing}, ensure_ascii=False))
            res = verify(part)
            if not res["ok"]:
                raise RuntimeError("بکاپ ساخته شد ولی تست نشد: " + res["error"])
            os.replace(part, final)           # یا کامل و سالم، یا اصلاً نیست
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)
        rotate(cfg)
    return info(final)


def verify(path: Path) -> dict:
    """تست بکاپ: سلامت ZIP، سلامت دیتابیس داخلش و وجود پیوست‌ها."""
    try:
        with zipfile.ZipFile(path) as z:
            bad = z.testzip()
            if bad:
                return {"ok": False, "error": "فایل خراب است: " + bad}
            names = set(z.namelist())
            if "notes.db" not in names:
                return {"ok": False, "error": "notes.db داخل بکاپ نیست"}
            with tempfile.TemporaryDirectory() as td:
                z.extract("notes.db", td)
                c = sqlite3.connect(Path(td) / "notes.db")
                try:
                    chk = c.execute("PRAGMA integrity_check").fetchone()[0]
                    if chk != "ok":
                        return {"ok": False, "error": "دیتابیس داخل بکاپ سالم نیست: " + str(chk)}
                    notes = c.execute("SELECT COUNT(*) FROM notes WHERE deleted=0").fetchone()[0]
                    ids = [r[0] for r in c.execute("SELECT id FROM files")]
                finally:
                    c.close()
            missing = sum(1 for i in ids if "files/" + i not in names)
        return {"ok": True, "notes": notes, "files": len(ids) - missing, "missing": missing}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def info(p: Path) -> dict:
    st = p.stat()
    d = {"name": p.name, "kind": kind_of(p.name), "size": st.st_size, "created": int(st.st_mtime * 1000), "notes": None}
    try:
        with zipfile.ZipFile(p) as z:
            m = json.loads(z.read("meta.json"))
        d["created"], d["notes"] = int(m.get("created", d["created"])), m.get("notes")
    except Exception:
        pass
    return d


def list_backups(cfg: Cfg) -> list[dict]:
    if not cfg.dir.exists():
        return []
    out = [info(p) for p in cfg.dir.iterdir() if p.is_file() and NAME_RE.fullmatch(p.name)]
    return sorted(out, key=lambda d: d["created"], reverse=True)


def rotate(cfg: Cfg) -> list[str]:
    keep = {"daily": cfg.keep_daily, "weekly": cfg.keep_weekly, "manual": cfg.keep_manual, "prerestore": cfg.keep_prerestore}
    gone = []
    for kind, n in keep.items():
        names = sorted((p.name for p in cfg.dir.glob(kind + "-*.zip") if NAME_RE.fullmatch(p.name)), reverse=True)
        for old in names[n:]:                 # نام‌ها تاریخ‌دارند، پس ترتیب الفبایی = ترتیب زمانی
            (cfg.dir / old).unlink(missing_ok=True)
            gone.append(old)
    return gone


def auto(cfg: Cfg, now: datetime | None = None) -> list[dict]:
    """هر چند دقیقه صدا زده می‌شود؛ اگر بکاپ امروز هنوز نیست (و ساعتش رسیده) می‌سازد."""
    now = now or datetime.now(cfg.tz)
    if now.hour < cfg.hour:
        return []
    made = []
    daily = cfg.dir / _stamp(cfg, "daily", now)
    if not daily.exists():
        made.append(create(cfg, "daily", now))
    weekly = cfg.dir / _stamp(cfg, "weekly", now)
    if daily.exists() and not weekly.exists():   # اولین بکاپ هر هفته، نسخه‌ی هفتگی هم می‌شود
        tmp = cfg.dir / (".tmp-w-" + weekly.name)
        shutil.copy2(daily, tmp)
        os.replace(tmp, weekly)
        rotate(cfg)
        made.append(info(weekly))
    return made


def restore(cfg: Cfg, name: str, reindex, now_ms: int | None = None) -> dict:
    """بازیابی محتوای یادداشت‌ها از یک بکاپ. reindex(conn, note_id): بازسازی جستجو."""
    if not NAME_RE.fullmatch(name):
        raise ValueError("نام بکاپ نامعتبر است")
    path = cfg.dir / name
    if not path.is_file():
        raise FileNotFoundError(name)
    v = verify(path)
    if not v["ok"]:
        raise RuntimeError("این بکاپ سالم نیست: " + v["error"])
    pre = create(cfg, "prerestore")         # اول از وضعیت فعلی نسخه بگیر
    t = now_ms or _now_ms()
    with tempfile.TemporaryDirectory() as td, zipfile.ZipFile(path) as z:
        z.extract("notes.db", td)
        live = sqlite3.connect(cfg.db, timeout=30, isolation_level=None)
        live.row_factory = sqlite3.Row
        try:
            live.execute("ATTACH DATABASE ? AS bk", (str(Path(td) / "notes.db"),))
            live.execute("BEGIN IMMEDIATE")
            try:
                stats = _restore_tx(live, t)
                for nid in stats.pop("_ids"):
                    reindex(live, nid)
                live.execute("COMMIT")
            except BaseException:
                live.execute("ROLLBACK")
                raise
            live.execute("DETACH DATABASE bk")
        finally:
            live.close()
        cfg.uploads.mkdir(parents=True, exist_ok=True)
        extracted = 0
        for member in z.namelist():
            if not member.startswith("files/") or member.endswith("/"):
                continue
            fid = member[6:]
            if not re.fullmatch(r"[0-9a-f]{32}(\.thumb)?", fid):
                continue
            dst = cfg.uploads / fid
            if dst.exists():
                continue
            with z.open(member) as src, open(dst, "wb") as out:
                shutil.copyfileobj(src, out)
            extracted += 1
    stats.update({"prerestore": pre["name"], "files_restored": extracted})
    return stats


def _cols(c: sqlite3.Connection, schema: str, table: str) -> list[str]:
    return [r[1] for r in c.execute("PRAGMA %s.table_info(%s)" % (schema, table))]


def _restore_tx(c: sqlite3.Connection, t: int) -> dict:
    main_t, bk_t = _tables(c, "main"), _tables(c, "bk")
    bk_ids = [r[0] for r in c.execute("SELECT id FROM bk.notes")]
    bk_set = set(bk_ids)
    gone = 0
    for (nid,) in c.execute("SELECT id FROM main.notes WHERE deleted=0").fetchall():
        if nid not in bk_set:                # بعد از بکاپ ساخته شده: نابود نمی‌شود، می‌رود سطل زباله
            c.execute("UPDATE main.notes SET deleted=1, updated=? WHERE id=?", (t, nid))
            c.execute("DELETE FROM main.fts WHERE id=?", (nid,))
            gone += 1
    marks = ",".join("?" * len(bk_ids)) or "''"

    def copy(table: str, key: str | None = None, replace: bool = True):
        if table not in main_t or table not in bk_t:
            return
        common = [x for x in _cols(c, "main", table) if x in _cols(c, "bk", table)]
        cl = ",".join(common)
        if key:
            c.execute("DELETE FROM main.%s WHERE %s IN (%s)" % (table, key, marks), bk_ids)
            c.execute("INSERT INTO main.%s(%s) SELECT %s FROM bk.%s WHERE %s IN (%s)" % (table, cl, cl, table, key, marks), bk_ids)
        else:
            c.execute("INSERT OR REPLACE INTO main.%s(%s) SELECT %s FROM bk.%s" % (table, cl, cl, table))

    # notes: ستون‌های مشترک؛ updated = اکنون تا همه‌ی دستگاه‌ها دوباره بگیرندش
    common = [x for x in _cols(c, "main", "notes") if x in _cols(c, "bk", "notes")]
    sel = ",".join("?" if x == "updated" else x for x in common)
    if bk_ids:
        c.execute("INSERT OR REPLACE INTO main.notes(%s) SELECT %s FROM bk.notes" % (",".join(common), sel.replace("?", str(int(t)))))
    for table, key in NOTE_TABLES:
        copy(table, key)
    copy("folders")
    return {"notes": len(bk_ids), "trashed_newer": gone, "_ids": bk_ids}
