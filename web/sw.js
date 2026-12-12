/* Service worker: offline shell + push reminders */
const V = 'notes-v24', FONTS = 'notes-fonts', THUMBS = 'notes-thumbs';
const SHELL = ['/', '/style.css', '/app.js', '/pdf.js', '/scan.js', '/manifest.json', '/icon.svg', '/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== FONTS && k !== THUMBS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method === 'POST' && new URL(r.url).pathname === '/share') {   // Share Target: متن/لینک/فایل از برنامه‌های دیگر
    e.respondWith((async () => {
      const fd = await r.formData(), c = await caches.open('notes-share'), files = [];
      let i = 0;
      for (const f of fd.getAll('files')) {
        if (!(f instanceof File) || !f.size) continue;
        const k = '/__share/f' + (i++);
        await c.put(k, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name) } }));
        files.push(k);
      }
      await c.put('/__share/meta', new Response(JSON.stringify({ title: fd.get('title') || '', text: fd.get('text') || '', url: fd.get('url') || '', files })));
      return Response.redirect('/#share', 303);
    })());
    return;
  }
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (/^\/api\/files\/[0-9a-f]{32}\/thumb$/.test(u.pathname)) {   // thumbnails never change, so cache-first
      e.respondWith(caches.open(THUMBS).then(async c => {
        const m = await c.match(r); if (m) return m;
        const res = await fetch(r); if (res.ok) c.put(r, res.clone()); return res;
      }));
      return;
    }
    if (u.pathname.startsWith('/s/')) return;            // صفحه‌ی لینک اشتراک هرگز کش نمی‌شود
    if (u.pathname.startsWith('/api/')) return;          // data always from the network (the app keeps its own cache)
    e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {   // network first, so updates show up; cache is the offline fallback
      if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => caches.match(r).then(m => m || caches.match('/'))));
  } else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {   // fonts: cached after the first load, so they work offline
      const m = await c.match(r);
      const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => m);
      return m || net;
    }));
  }
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (_) { d = { title: 'یادآوری', body: e.data ? e.data.text() : '' }; }
  const now = new Intl.DateTimeFormat('fa-IR-u-ca-persian',
    { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date());
  e.waitUntil(self.registration.showNotification(d.title || 'یادآوری', {
    body: (d.body ? d.body + '\n' : '') + now, tag: d.id || 'note', icon: '/icon-192.png', badge: '/icon-192.png', dir: 'rtl', lang: 'fa',
    data: { id: d.id, task: d.task || '', url: d.url || '/' }, requireInteraction: true,
    actions: [{ action: 's3', title: '۳ دقیقه بعد' }, { action: 's5', title: '۵ دقیقه بعد' },
              { action: 's10', title: '۱۰ دقیقه بعد' }, { action: 's60', title: '۱ ساعت بعد' }]
  }));
});

self.addEventListener('notificationclick', e => {
  const d = e.notification.data || {}; e.notification.close();
  if (/^s(3|5|10|60)$/.test(e.action)) {
    e.waitUntil(fetch(d.task ? '/api/tasks/' + d.task + '/snooze' : '/api/notes/' + d.id + '/snooze', { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutes: +e.action.slice(1) }) }));
    return;
  }
  if (e.action === 'update') {
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
      if (cs.length) { cs[0].focus(); cs[0].postMessage({ type: 'update' }); }
      else return self.clients.openWindow('/');
    }));
    return;
  }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    if (cs.length) { cs[0].focus(); cs[0].postMessage({ type: 'open', id: d.id }); return; }
    return self.clients.openWindow(d.url || '/');
  }));
});
