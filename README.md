# سرور دفترچه (مرحله ۱: بک‌اند)

FastAPI + SQLite + فایل روی دیسک + یادآوری با Web Push. تک‌کاربره.

## راه‌اندازی

```bash
cd /opt/notes
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt

python -m app.cli set-password          # رمز ورود را بگذار
uvicorn app.main:app --host 127.0.0.1 --port 8730   # فقط ۱ worker
```

کلیدهای VAPID موقع اولین اجرا خودکار در `data/` ساخته می‌شن. پوشه‌ی `data/` همه‌ی چیزهاست (دیتابیس، فایل‌ها، کلید) و بکاپش یعنی کپی همین پوشه.

## متغیرهای محیطی (اختیاری)

| نام | پیش‌فرض | توضیح |
|---|---|---|
| `NOTES_DATA` | `./data` | محل دیتابیس و آپلودها |
| `NOTES_WEB` | `./web/dist` | خروجی build فرانت (اگه وجود داشت سرو می‌شه) |
| `NOTES_TZ` | `Asia/Tehran` | منطقه‌ی زمانی برای یادآوری‌های تکراری |
| `MAX_UPLOAD_MB` | `50` | حداکثر حجم هر فایل |
| `VAPID_SUBJECT` | `mailto:admin@example.com` | ایمیل تو برای سرویس پوش |
| `NOTES_INSECURE_COOKIE` | | `1` فقط برای تست روی http محلی |

## systemd — `/etc/systemd/system/notes.service`

```ini
[Unit]
Description=Notes server
After=network.target

[Service]
WorkingDirectory=/opt/notes
Environment=VAPID_SUBJECT=mailto:you@yourdomain.com
ExecStart=/opt/notes/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8730 --proxy-headers
Restart=always
User=notes

[Install]
WantedBy=multi-user.target
```

## Nginx (داخل server با HTTPS)

```nginx
client_max_body_size 60m;
location / {
    proxy_pass http://127.0.0.1:8730;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## API

| مسیر | کار |
|---|---|
| `GET /api/version` | نسخه‌ی نصب‌شده (عمومی، بدون نیاز به ورود) |
| `POST /api/login` `{password}` | ورود، کوکی ۱ ساله |
| `POST /api/logout` | دکمه‌ی قفل: سشن سرور پاک می‌شه |
| `GET /api/bio/check` | وضعیت ورود بیومتریک |
| `POST /api/bio/register` و `/complete` | ثبت اثر انگشت یا Face ID (بعد از ورود با رمز) |
| `POST /api/bio/authenticate` و `/complete` | ورود با کلید بیومتریک ثبت‌شده |
| `DELETE /api/bio/credentials` | غیرفعال‌کردن ورود بیومتریک (نیازمند ورود) |
| `GET /api/notes?since=<ms>` | همگام‌سازی: تغییرات بعد از این زمان (حذف‌شده‌ها با `deleted:1`) |
| `PUT /api/notes/{id}` | ساخت/ویرایش (id را کلاینت می‌سازد، آخرین نوشتن برنده است) |
| `DELETE /api/notes/{id}` | حذف نرم |
| `POST /api/notes/{id}/snooze` `{minutes}` | «بعداً یادم بنداز» |
| `GET /api/search?q=` | جستجوی متن کامل (نرمال‌سازی فارسی) |
| `POST /api/notes/{id}/files` | آپلود (multipart) |
| `GET /api/files/{fid}` و `/thumb` | دانلود و بندانگشتی |
| `DELETE /api/files/{fid}` | حذف فایل |
| `GET /api/push/key`، `POST /api/push/subscribe`، `/unsubscribe`، `/test` | نوتیفیکیشن |

### فیلدهای یادداشت
`title`, `type` (`text`/`list`/`sketch`), `body`, `items` (`[{"text","done"}]`), `strokes`, `pinned`, `color` (۱ تا ۵), `remind_at` (epoch میلی‌ثانیه), `repeat` (`none`/`daily`/`weekly`/`monthly`).

## نسخه‌ی برنامه
نسخه در [`app/version.py`](app/version.py) تعریف شده و الان `1.0.9` است.
هم فهرست یادداشت‌ها (پایین لیست) و هم سرویس `/api/version` از همانجا می خوانند.
موقع آپدیت فقط خط `VERSION = "..."` را عوض بده و دوباره deploy کن. اگه نخواستی کد را عوض کنی،
متغیر محیطی `NOTES_VERSION` هم همان مقدار را override می کند.

## نکته‌ها
- نوتیفیکیشن روی آیفون فقط وقتی کار می‌کنه که اپ به Home Screen اضافه شده باشه (iOS 16.4+).
- ورود با اثر انگشت یا Face ID از منوی برنامه فعال می‌شه و به HTTPS نیاز داره (به‌جز localhost).
- فایل‌های غیرتصویری و SVG همیشه به‌صورت دانلود (attachment) سرو می‌شن تا اسکریپتی روی دامنه‌ات اجرا نشه.
- فایل‌های یادداشت‌های حذف‌شده فعلاً روی دیسک می‌مونن (پاکسازی سطل زباله بعداً).
