"""Usage:
  python -m app.cli set-password
  python -m app.cli backup-now            # یک بکاپ همین الان
  python -m app.cli backup-list
  python -m app.cli backup-verify <نام یا مسیر فایل>
  python -m app.cli backup-restore <نام بکاپ>   # قبلش خودکار prerestore گرفته می‌شود
"""
import getpass, sys
from pathlib import Path
from . import backup as bkp
from .main import BACKUP, init_db, reindex, set_password

a = sys.argv[1:]
if a[:1] == ["set-password"] and len(a) == 1:
    init_db()
    p1, p2 = getpass.getpass("رمز جدید: "), getpass.getpass("تکرار رمز: ")
    if p1 != p2 or len(p1) < 4:
        sys.exit("رمزها یکی نیستند یا خیلی کوتاه است")
    set_password(p1)
    print("رمز ذخیره شد.")
elif a[:1] == ["backup-now"]:
    init_db(); print(bkp.create(BACKUP, "manual"))
elif a[:1] == ["backup-list"]:
    for i in bkp.list_backups(BACKUP):
        print(i["name"], i["size"], i["notes"])
elif a[:1] == ["backup-verify"] and len(a) == 2:
    p = Path(a[1]); p = p if p.exists() else BACKUP.dir / a[1]
    r = bkp.verify(p); print(r); sys.exit(0 if r["ok"] else 1)
elif a[:1] == ["backup-restore"] and len(a) == 2:
    init_db(); print(bkp.restore(BACKUP, a[1], reindex))
else:
    sys.exit(__doc__)
