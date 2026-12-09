# استقرار روی سرور لینوکس (Ubuntu/Debian)

فرض: دامنه‌ای مثل `notes.example.com` داری و رکورد A اون به IP سرور اشاره می‌کنه.

## استقرار خودکار از ویندوز

پس از تنظیم دسترسی SSH به `root@103.75.196.179` (ترجیحاً با کلید SSH)، فایل `deploy.bat` را اجرا کن. این اسکریپت فایل‌های برنامه و وب، وابستگی‌ها و `notes.service` را به `/opt/notes` می‌فرستد، سرویس را روی پورت `8730` راه‌اندازی مجدد می‌کند و پاسخ محلی برنامه را بررسی می‌کند. پوشه‌ی `/opt/notes/data` حفظ می‌شود و تنظیمات Nginx تغییر نمی‌کند.

روی سرور باید Python 3، `python3-venv` و systemd نصب باشند. اگر این اولین استقرار روی یک داده‌ی تازه است، بعد از deploy رمز ورود را تنظیم کن:

```bash
sudo -u notes /opt/notes/.venv/bin/python -m app.cli set-password
```

## ۱. انتقال پروژه

```bash
sudo adduser --system --group --home /opt/notes notes
# پوشه‌ی PediNote (app, web, requirements.txt) رو به /opt/notes منتقل کن، مثلا با scp:
#   scp -r PediNote/* user@server:/tmp/notes/   سپس:
sudo cp -r /tmp/notes/* /opt/notes/
sudo chown -R notes:notes /opt/notes
```

## ۲. نصب

```bash
cd /opt/notes
sudo -u notes python3 -m venv .venv
sudo -u notes .venv/bin/pip install -r requirements.txt
sudo -u notes .venv/bin/python -m app.cli set-password
```
پایتون ۳.۱۰ یا بالاتر لازمه (`python3 --version`).

## ۳. سرویس systemd — `/etc/systemd/system/notes.service`

```ini
[Unit]
Description=Notes server
After=network.target

[Service]
User=notes
WorkingDirectory=/opt/notes
Environment=VAPID_SUBJECT=mailto:you@yourdomain.com
Environment=MAX_UPLOAD_MB=50
ExecStart=/opt/notes/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8730 --proxy-headers --forwarded-allow-ips=127.0.0.1
Restart=always

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now notes
sudo systemctl status notes        # باید active (running) باشه
journalctl -u notes -f             # لاگ زنده
```
**`NOTES_INSECURE_COOKIE` رو اینجا نذار.** اون فقط برای تست محلیه.
فقط ۱ worker اجرا کن، چون زمان‌بند یادآوری داخل همین پروسه است.

## ۴. HTTPS

### گزینه‌ی A: Caddy (ساده‌ترین، گواهی خودکار)
```bash
sudo apt install caddy
```
`/etc/caddy/Caddyfile`:
```
notes.example.com {
    request_body { max_size 60MB }
    reverse_proxy 127.0.0.1:8730
}
```
```bash
sudo systemctl reload caddy
```

### گزینه‌ی B: Nginx + certbot
```bash
sudo apt install nginx certbot python3-certbot-nginx
```
`/etc/nginx/sites-available/notes`:
```nginx
server {
    server_name notes.example.com;
    client_max_body_size 60m;
    location / {
        proxy_pass http://127.0.0.1:8730;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/notes /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d notes.example.com
```

## ۵. تست

۱. `https://notes.example.com` رو توی مرورگر گوشی باز کن و وارد شو.
۲. **اندروید (Chrome):** منو ← «Install app» یا «Add to Home screen».
۳. **آیفون (Safari، iOS 16.4+):** دکمه‌ی Share ← «Add to Home Screen»، بعد از آیکون روی صفحه‌ی اصلی باز کن. نوتیفیکیشن فقط از همین حالت کار می‌کنه.
۴. توی دفترچه یک یادداشت بساز ← زنگ ← «فعال‌سازی و آزمایش نوتیفیکیشن» ← اجازه بده. باید نوتیف آزمایشی بیاد.
۵. یک یادداشت با یادآوری ۲ دقیقه بعد بساز، اپ رو ببند و صبر کن.

## بکاپ

همه‌چیز توی `/opt/notes/data` است. یک کرون ساده:
```bash
# /etc/cron.daily/notes-backup
#!/bin/sh
tar czf /var/backups/notes-$(date +%F).tgz -C /opt/notes data
find /var/backups -name 'notes-*.tgz' -mtime +14 -delete
```

## اگه نوتیف نیومد
- `journalctl -u notes` رو نگاه کن؛ خطای `push error` دلیل رو می‌گه.
- آیفون: اپ از Home Screen باز شده؟ iOS حداقل ۱۶.۴؟ توی Settings ← Notifications ← دفترچه روشنه؟
- اندروید: بهینه‌سازی باتری برای Chrome/اپ نصب‌شده رو خاموش کن.
- اگه اپ رو حذف و دوباره نصب کردی، دوباره «فعال‌سازی نوتیفیکیشن» رو بزن.
- سرور باید `/api/push/test` رو بدون خطا اجرا کنه. اگه کشور/شبکه‌ی سرورت به سرویس‌های پوش گوگل و اپل (fcm.googleapis.com و web.push.apple.com) دسترسی نداشته باشه، نوتیف نمی‌رسه.

## تنظیمات فاز ۶ (اختیاری)

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `TRASH_DAYS` | `30` | چند روز یادداشت‌های حذف‌شده توی سطل زباله می‌مونن |
| `MAX_IMPORT_MB` | `500` | حداکثر حجم فایل بکاپ برای بازیابی |
| `NOTES_VERSION` | `1.0.1` | نسخه‌ی نمایش داده شده در انتهای فهرست یادداشت‌ها (پیش‌فرض از `app/version.py`) |

موقع آپدیت، `VERSION` را در `app/version.py` عوض کن (یا `NOTES_VERSION` را در سرویس تنظیم کن) و deploy را اجرا کن؛ نسخه‌ی جدید بدون نیاز به پاک کردن کش مرورگر در پایین لیست نوتها نشان داده می شود.

بکاپ از داخل خود برنامه: منو ← «دانلود بکاپ (ZIP)». فایل شامل `notes.json` (برای بازیابی)، `notes.md` (قابل خوندن) و همه‌ی پیوست‌هاست. برای بازیابی: منو ← «بازیابی از بکاپ». بکاپ سرور (کپی پوشه‌ی `data`) هنوز کامل‌ترین راهه چون سطل زباله و کلیدها رو هم شامل می‌شه.
