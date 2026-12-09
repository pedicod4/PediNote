"""Usage:  python -m app.cli set-password"""
import getpass, sys
from .main import init_db, set_password

if len(sys.argv) == 2 and sys.argv[1] == "set-password":
    init_db()
    a, b = getpass.getpass("رمز جدید: "), getpass.getpass("تکرار رمز: ")
    if a != b or len(a) < 4:
        sys.exit("رمزها یکی نیستند یا خیلی کوتاه است")
    set_password(a)
    print("رمز ذخیره شد.")
else:
    sys.exit(__doc__)
