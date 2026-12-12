"""نسخه‌ی واقعی برنامه.

موقع انتشار نسخه‌ی جدید فقط ``VERSION`` را عوض کن (یا متغیر محیطی
``NOTES_VERSION`` را تنظیم کن تا بدون تغییر کد نسخه را مشخص کنی).
هم فرانت و هم ``GET /api/version`` از همین جا می خوانند.
"""

import os

VERSION = "2.5.0"


def version() -> str:
    return (os.getenv("NOTES_VERSION", VERSION) or VERSION).strip()
