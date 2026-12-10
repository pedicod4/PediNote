(function () {
'use strict';
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = s => String(s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, '')
  .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).toLowerCase();
const PIN = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 16v5M8 3h8l-1 6 3 4H6l3-4z"/></svg>';
const isMobile = /Mobi|Android|iPhone|iPad|iPod/.test(navigator.userAgent);
const WMQ = window.matchMedia('(min-width: 900px)'), isWide = () => WMQ.matches;
const CLIP = '<svg class="ic" viewBox="0 0 24 24"><path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.2 3.2 0 0 1 4.5 4.5L9.5 17a1.4 1.4 0 0 1-2-2L15 7.5"/></svg>';
const BELL = '<svg class="ic" viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>';
const CAM = 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z';
function kbFit() {
  const vv = window.visualViewport, kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
  document.documentElement.style.setProperty('--kb', Math.round(kb) + 'px');
  document.documentElement.classList.toggle('kb', kb > 80);
}
window.addEventListener('resize', kbFit);
if (window.visualViewport) { window.visualViewport.addEventListener('resize', kbFit); window.visualViewport.addEventListener('scroll', kbFit); }
kbFit();
document.addEventListener('pointerdown', e => {
  $$('.tmore.on').forEach(m => {
    if (!m.contains(e.target) && (!m._btn || !m._btn.contains(e.target))) {
      m.classList.remove('on'); if (m._btn) m._btn.classList.remove('on');
    }
  });
});
const newId = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '')
  : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''));

let notes = [], q = '', first = true, since = 0, fColor = 0, fTag = '';
const timers = {}, lastPush = {};
try { $('#dt').textContent = new Date().toLocaleDateString('fa-IR', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) {}

/* ---------- Biometric Auth (WebAuthn) ---------- */
let bioEnabled = localStorage.getItem('bio') === '1';
async function bioAvailable() { return window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
function updateBioUI() {
  $('#bio').hidden = !bioEnabled;
  const b = $('#mbio');
  if (!b) return;
  b.classList.toggle('on', bioEnabled);
  b.setAttribute('aria-pressed', bioEnabled ? 'true' : 'false');
  $('#mbiov').textContent = bioEnabled ? 'فعال' : 'خاموش';
}
async function bioRegister() {
  try {
    const r = await api('/bio/register', { method: 'POST' });
    const cred = await navigator.credentials.create({ publicKey: { ...r, challenge: b64u(r.challenge), user: { ...r.user, id: b64u(r.user.id) } } });
    if (!cred) return false;
    await api('/bio/register/complete', { method: 'POST', json: cred.toJSON() });
    bioEnabled = true; localStorage.setItem('bio', '1'); updateBioUI(); say('احراز هویت بیومتریک فعال شد'); return true;
  } catch (e) { say('فعال‌سازی بیومتریک ناموفق: ' + e.message); return false; }
}
async function bioAuth() {
  const r = await api('/bio/authenticate', { method: 'POST' });
  let cred;
  try {
    cred = await navigator.credentials.get({ publicKey: {
      ...r, challenge: b64u(r.challenge),
      allowCredentials: r.allowCredentials.map(c => ({ ...c, id: b64u(c.id) }))
    } });
  } catch (e) {
    if (e.name === 'NotAllowedError') return false;
    throw e;
  }
  if (!cred) return false;
  await api('/bio/authenticate/complete', { method: 'POST', json: cred.toJSON() });
  return true;
}
async function bioCheck() {
  const r = await api('/bio/check');
  bioEnabled = !!r.enabled;
  localStorage.setItem('bio', bioEnabled ? '1' : '0');
  updateBioUI();
}
updateBioUI();
function b64u(s) { const b = (s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(b), c => c.charCodeAt(0)); }

/* ---------- API ---------- */
let tt;
function say(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200); }
async function api(path, o = {}) {
  const init = { method: o.method || 'GET', credentials: 'same-origin', headers: {} };
  if (o.json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(o.json); }
  const r = await fetch('/api' + path, init);
  if (r.status === 401 && path !== '/login') { showGate(); throw new Error('401'); }
  if (!r.ok) { let m = ''; try { m = (await r.json()).detail; } catch (e) {} throw new Error(m || ('خطا ' + r.status)); }
  return r.json();
}

/* ---------- نسخه: مقدار واقعی از سرور (آخرین مقدار برای حالت آفلاین ذخیره می‌شود) ---------- */
function showVersion(v) {
  if (!v) return;
  $('#vernum').textContent = fa(v);
  $('#ver').title = 'PediNote ' + v;
  $('#ver').hidden = false;
}
let updateReady = false;
async function hardRefresh() {
  const b = $('#upgo'); if (b) b.disabled = true;
  // بدون اینترنت کش پاک نشود؛ وگرنه برنامه دیگر باز نمی‌شود
  try { if (!(await fetch('/api/version', { cache: 'no-store' })).ok) throw 0; }
  catch (e) { if (b) b.disabled = false; say('برای رفرش کامل باید به سرور وصل باشی'); return; }
  say('در حال رفرش کامل…');
  try { await syncDirty(); await kvSet('nc', JSON.stringify({ v: 2, notes, since, del: pendDel })); } catch (e) {}
  try {
    if ('caches' in window) await Promise.all((await caches.keys()).filter(k => /^notes-v\d/.test(k)).map(k => caches.delete(k)));
    await Promise.race([
      (async () => {
        await Promise.all(['/', '/style.css', '/app.js', '/pdf.js', '/sw.js', '/manifest.json'].map(u => fetch(u, { cache: 'reload' })));
        if ('serviceWorker' in navigator) await Promise.all((await navigator.serviceWorker.getRegistrations()).map(r => r.update()));
      })(),
      new Promise(r => setTimeout(r, 8000))
    ]);
  } catch (e) {}
  try { sessionStorage.removeItem('pnup'); } catch (e) {}
  location.replace(location.pathname + '?u=' + Date.now());
}
function offerUpdate() {
  if (updateReady) return; updateReady = true;
  $('#upbar').hidden = false;
  if ('serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') {
    navigator.serviceWorker.ready.then(r => r.showNotification('نسخه جدید اومده', { body: 'برای آپدیت، دکمهٔ آپدیت را بزن', icon: '/icon-192.png', tag: 'pn-update',
      data: { update: 1 }, actions: [{ action: 'update', title: 'آپدیت' }] })).catch(() => {});
  }
}
$('#upgo').onclick = hardRefresh;
$('#mhr').onclick = hardRefresh;
$('#upx').onclick = () => { $('#upbar').hidden = true; };
async function loadVersion() {
  try {
    const r = await api('/version');
    if (!r.version) return;
    const old = localStorage.getItem('pnver');
    localStorage.setItem('pnver', r.version); showVersion(r.version);
    let seen = ''; try { seen = sessionStorage.getItem('pnup') || ''; } catch (e) {}
    if (old && old !== r.version && seen !== r.version) {
      try { sessionStorage.setItem('pnup', r.version); } catch (e) {}
      offerUpdate();
    }
  } catch (e) {}
}
setInterval(loadVersion, 300000);

/* ---------- مدل داده: یادداشت ← صفحه ← بلوک ---------- */
const mkBlock = t => t === 'list' ? { id: newId(), t: 'list', kind: 'check', items: [] } : { id: newId(), t: 'text', v: '' };
const mkImg = r => ({ id: newId(), t: 'img', fid: r.id, name: r.name, mime: r.mime });
function newPage(kind) { return kind === 'ink' ? { id: newId(), kind: 'ink', strokes: [], marks: [], stamp: '' } : { id: newId(), kind: 'text', blocks: [mkBlock('text')] }; }
function normNote(n) {   // هر چیزی که از سرور یا کش می‌آید را به شکل کامل در می‌آورد
  n.tags = n.tags || []; n.files = n.files || []; n.live = n.live ? 1 : 0;
  if (!n.pages || !n.pages.length) n.pages = [newPage('text')];
  n.pages.forEach(p => {
    if (p.kind === 'ink') { p.strokes = p.strokes || []; p.marks = p.marks || []; p.stamp = p.stamp || ''; }
    else { p.kind = 'text'; p.blocks = (p.blocks && p.blocks.length) ? p.blocks : [mkBlock('text')]; p.blocks.forEach(b => {
      if (!b.id) b.id = newId();
      if (b.t === 'list') { b.items = b.items || []; b.kind = (b.kind === 'bullet' || b.kind === 'number') ? b.kind : 'check'; }
      else if (b.t === 'mark') { b.fid = b.fid || ''; b.rid = b.rid || ''; b.at = b.at || 0; b.dur = b.dur || 0; }
      else if (b.t === 'draw') { b.strokes = b.strokes || []; b.objs = b.objs || []; b.h = b.h || 228; }
      else if (b.t === 'img') { b.fid = b.fid || ''; b.name = b.name || ''; b.mime = b.mime || ''; }
      else { b.t = 'text'; b.v = b.v || ''; }
    }); }
  });
  return n;
}
const textPages = n => n.pages.filter(p => p.kind === 'text');
const noteTexts = n => textPages(n).reduce((a, p) => a.concat(p.blocks.reduce((b, k) => k.t === 'text' ? b.concat(k.v) : k.t === 'list' ? b.concat(k.items.map(i => i.text)) : b.concat(k.name || ''), [])), []);
function autoTitle(n) {
  for (const p of textPages(n)) for (const b of p.blocks) {
    if (b.t === 'text' && b.v && b.v.trim()) return b.v.trim().split('\n')[0].trim().replace(/\s+/g, ' ').slice(0, 20);
    if (b.t === 'list') { const it = b.items.find(i => i.text && i.text.trim()); if (it) return it.text.trim().split('\n')[0].trim().replace(/\s+/g, ' ').slice(0, 20); }
  }
  return '';
}
const titleOf = n => n.title || autoTitle(n) || 'بدون عنوان';
function listStats(n) { let d = 0, t = 0; textPages(n).forEach(p => p.blocks.forEach(b => { if (b.t === 'list' && (b.kind || 'check') === 'check') { t += b.items.length; d += b.items.filter(i => i.done).length; } })); return { d, t }; }
const hasInk = n => n.pages.some(p => p.kind === 'ink' && p.strokes.length);
const pageSig = n => JSON.stringify(n.pages.map(p => p.kind === 'ink' ? p.strokes.length + JSON.stringify(p.strokes.filter(s => s.o)) + ':' + (p.marks || []).length : p.blocks.map(b => b.t + (b.strokes ? b.strokes.length + ':' + b.h + JSON.stringify(b.objs || []) : '') + (b.s || '') + (b.v || '') + (b.items ? b.items.map(i => i.text).join('|') : ''))));
// یادداشتی که فقط عنوان/ساختار خودکار (جلسه، قالب) دارد و کسی چیزی در آن ننوشته، موقع بستن دور ریخته می‌شود
const isEmptyNote = n => (!n.title || n.title === n._autoT) && !n.files.length && !n.pages.some(p => p.marks && p.marks.length) &&
  (n._tpl ? pageSig(n) === n._tpl : (noteTexts(n).every(x => !String(x).trim()) && !hasInk(n) && n.pages.length <= 1));

/* ---------- ذخیره‌ی خودکار ---------- */
function save(n) { n._rev = (n._rev || 0) + 1; n._dirty = true; persist(); clearTimeout(timers[n.id]); timers[n.id] = setTimeout(() => push(n), 600); }
function savePage(n, pg) { pg._pd = true; save(n); }
async function push(n) {
  clearTimeout(timers[n.id]); delete timers[n.id];
  const rev = n._rev || 0, dirty = n.pages.filter(p => p._pd); dirty.forEach(p => { p._pd = false; });
  try {
    const r = await api('/notes/' + n.id, { method: 'PUT', json: {
      title: n.title, pinned: n.pinned ? 1 : 0, color: n.color, live: n.live ? 1 : 0, ink: n.ink || 0, tags: n.tags || [], remind_at: n.remind_at || null, repeat: n.repeat || 'none',
      pages: n.pages.map(p => ({ id: p.id, kind: p.kind })) } });
    n.updated = r.updated; lastPush[n.id] = r.updated; n._new = false;
    for (const p of dirty) await api('/notes/' + n.id + '/pages/' + p.id, { method: 'PUT', json: p.kind === 'ink' ? { kind: 'ink', strokes: p.strokes, bg: p.bg || 'ruled', stamp: p.stamp || '', marks: p.marks || [] } : { kind: 'text', blocks: p.blocks } });
    if ((n._rev || 0) === rev) n._dirty = n.pages.some(p => p._pd);
    persist(); return true;
  } catch (e) { dirty.forEach(p => { p._pd = true; }); if (e.message !== '401' && navigator.onLine) say('ذخیره نشد؛ اتصال را بررسی کن'); return false; }
}
const flushAll = () => Promise.allSettled(notes.filter(n => timers[n.id]).map(push));
/* کش آفلاین در IndexedDB (جا برای یادداشت‌های قلمی بزرگ) */
let idbP = null;
const idb = () => idbP || (idbP = new Promise((res, rej) => { try { const r = indexedDB.open('notes-app', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
const kvSet = (k, v) => idb().then(db => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }));
const kvGet = k => idb().then(db => new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
const kvDel = k => idb().then(db => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = () => rej(t.error); }));
let pendDel = [], pt;
function persist() { clearTimeout(pt); pt = setTimeout(() => { try { kvSet('nc', JSON.stringify({ v: 2, notes, since, del: pendDel })).catch(() => {}); } catch (e) {} }, 400); }
async function loadCache() { try { const c = JSON.parse(await kvGet('nc')); return c && c.v === 2 && Array.isArray(c.notes) && c.since ? c : null; } catch (e) { return null; } }
async function syncDirty() {
  for (const id of pendDel.slice()) { try { await api('/notes/' + id, { method: 'DELETE' }); pendDel = pendDel.filter(x => x !== id); } catch (e) { break; } }
  for (const n of notes.filter(n => n._dirty && !timers[n.id])) await push(n);
  persist();
}
window.addEventListener('online', () => { syncDirty().then(sync); });

/* ---------- بارگذاری و همگام‌سازی ---------- */
async function load() {
  const r = await api('/notes?since=0');
  const dirty = notes.filter(n => n._dirty);
  notes = r.notes.filter(n => !n.deleted && !dirty.some(d => d.id === n.id)).map(normNote).concat(dirty);
  since = r.now; first = true; render();
}
async function sync(live = false) {
  if ($('#gate').classList.contains('on')) return;
  try {
    await syncDirty();
    const r = await api('/notes?since=' + since);
    let openChanged = false;
    r.notes.forEach(s => {
      const i = notes.findIndex(n => n.id === s.id), n = i > -1 ? notes[i] : null;
      const isOpen = !!(n && n.id === openId);
      if (n && (n._dirty || (isOpen && !live))) return;
      if (s.deleted) { if (i > -1) notes.splice(i, 1); }
      else {
        if (isOpen && s.updated === lastPush[s.id]) return;          // نوشتهٔ self، نیازی به رسم دوباره نیست
        if (isOpen && n && s.updated > n.updated) openChanged = true;
        if (i > -1) notes[i] = normNote(s); else notes.push(normNote(s));
      }
    });
    since = r.now;
    if (openChanged && ED.classList.contains('on')) refreshSheet();
    else if (r.notes.length && !ED.classList.contains('on')) render();
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(sync, 60000);

/* حالت لایو: هر ثانیه ذخیرهٔ محلی را میفرستد و تغییرات دستگاه دیگر را میگیرد */
let liveBusy = false;
async function liveTick() {
  if (liveBusy || $('#gate').classList.contains('on')) return;
  const n = openId ? byId(openId) : null;
  if (!n || !n.live) return;
  liveBusy = true;
  try { if (n._dirty) await push(n); await sync(true); } finally { liveBusy = false; }
}
setInterval(liveTick, 1000);

/* ---------- فهرست ---------- */
const byId = id => notes.find(n => n.id === id);
const ord = () => { const s = notes.slice().sort((a, b) => b.updated - a.updated);
  return s.filter(n => n.pinned).concat(s.filter(n => !n.pinned)); };
function when(ms) {
  const d = new Date(ms), t = new Date(), y = new Date(Date.now() - 864e5);
  if (d.toDateString() === t.toDateString()) return 'امروز';
  if (d.toDateString() === y.toDateString()) return 'دیروز';
  return d.toLocaleDateString('fa-IR', { day: 'numeric', month: 'long' });
}
function remLabel(ms) { return new Date(ms).toLocaleString('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function skSVG(S) {   // پیش‌نمایش کوچک نقاشی برای فهرست
  S = S.filter(s => !s.h);
  if (!S.length) return '';
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9, tot = 0;
  S.forEach(s => { tot += s.p.length / 3; for (let i = 0; i < s.p.length; i += 3) { a = Math.min(a, s.p[i]); c = Math.max(c, s.p[i]); b = Math.min(b, s.p[i + 1]); d = Math.max(d, s.p[i + 1]); } });
  const step = Math.max(1, Math.ceil(tot / 300)); let path = '';
  S.forEach(s => { let seg = ''; for (let i = 0; i < s.p.length; i += 3 * step) seg += (seg ? 'L' : 'M') + s.p[i] + ' ' + s.p[i + 1]; if (s.p.length === 3) seg += 'l0 .1'; path += seg; });
  const w = Math.max(c - a, 40), h = Math.max(d - b, 40), pad = Math.max(w, h) * .06;
  return '<svg class="skm" viewBox="' + (a - pad) + ' ' + (b - pad) + ' ' + (w + 2 * pad) + ' ' + (h + 2 * pad) + '" preserveAspectRatio="xMidYMid meet"><path d="' + path + '" stroke-width="' + Math.max(w, h) / 22 + '"/></svg>';
}
function pv(n) { return pv0(n) + (n.files && n.files.length ? ' <span class="clip">' + CLIP + fa(n.files.length) + '</span>' : ''); }
function pv0(n) {
  const parts = [], ls = listStats(n), ft = noteTexts(n).filter(x => String(x).trim())[0], ink = n.pages.find(p => p.kind === 'ink' && p.strokes.length);
  if (ls.t) parts.push('<span class="prog"><i style="width:' + (ls.d / ls.t * 100) + '%"></i></span>' + fa(ls.d) + ' از ' + fa(ls.t));
  if (ft) parts.push(esc(String(ft).replace(/\n/g, ' ').slice(0, 60)));
  if (ink) parts.push(skSVG(ink.strokes) + (parts.length ? '' : 'نقاشی'));
  if (!parts.length) parts.push('یادداشت خالی');
  if (n.pages.length > 1) parts.push(fa(n.pages.length) + ' صفحه');
  return parts.join(' · ');
}
function rowHTML(n) {
  const tm = (n.remind_at && !n.fired) ? BELL + remLabel(n.remind_at) : when(n.updated);
  const lockLabel = n.locked ? 'باز کردن' : 'قفل';
  return '<li class="row' + (n.id === openId ? ' sel' : '') + '" data-id="' + n.id + '" style="--tab:var(--p' + (n.color || 1) + ')"><div class="row-main"><i class="tab"></i><div class="mid"><b>' +
    esc(titleOf(n)) + '</b><div class="pv">' + pv(n) + '</div>' + ((n.tags && n.tags.length) ? '<div class="tgl">' + n.tags.slice(0, 3).map(t => '<i>' + esc(t) + '</i>').join('') + '</div>' : '') + '</div><div class="end"><span class="tm">' + tm +
    '</span><button class="pb' + (n.pinned ? ' on' : '') + '" aria-label="سنجاق">' + PIN + '</button></div></div><div class="swipe"><button class="lock" data-action="lock" aria-label="' + (n.locked ? 'باز کردن قفل یادداشت' : 'قفل کردن یادداشت') + '"><svg class="ic" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span>' + lockLabel + '</span></button><button class="del" data-action="delete" aria-label="حذف یادداشت"><svg class="ic" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5"/></svg><span>حذف</span></button></div></li>';
}
function render() {
  const list = $('#list'), old = {};
  list.querySelectorAll('.row').forEach(r => old[r.dataset.id] = r.getBoundingClientRect().top);
  const all = ord().filter(n => (!fColor || n.color === fColor) && (!fTag || (n.tags || []).indexOf(fTag) > -1) &&
    (!q || norm(n.title + ' ' + (n.tags || []).join(' ') + ' ' + noteTexts(n).join(' ')).indexOf(q) > -1));
  renderFilters();
  const p = all.filter(n => n.pinned), r = all.filter(n => !n.pinned);
  let h = '';
  if (p.length && r.length) h += '<li class="sec">سنجاق‌شده</li>';
  h += p.map(rowHTML).join('');
  if (p.length && r.length) h += '<li class="sec">بقیه</li>';
  h += r.map(rowHTML).join('');
  list.innerHTML = h || '<li class="empty">' + (q ? 'چیزی پیدا نشد' : 'هنوز یادداشتی نداری. با دکمه‌ی + شروع کن.') + '</li>';
  $('#cn').textContent = fa(notes.length) + ' یادداشت';
  list.querySelectorAll('.row').forEach((el, i) => {
    if (first) { el.style.setProperty('--i', i); el.classList.add('in'); }
    else if (old[el.dataset.id] != null) {
      const dy = old[el.dataset.id] - el.getBoundingClientRect().top;
      if (dy && el.animate) el.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.3,.9,.3,1)' });
    } else el.classList.add('in');
  });
  first = false; persist();
}
$('#list').addEventListener('click', e => {
  const row = e.target.closest('.row'); if (!row) return;
  const n = byId(row.dataset.id);
  if (e.target.closest('.pb')) { n.pinned = n.pinned ? 0 : 1; push(n); render();
    const b = $('.row[data-id="' + n.id + '"] .pb'); if (b) b.classList.add('pop'); return; }
  if (e.target.closest('.swipe button')) {
    const action = e.target.closest('.swipe button').dataset.action;
    if (action === 'delete') { delNote(n); }
    else if (action === 'lock') { toggleLock(n, row); }
    row.classList.remove('swipe-open');
    return;
  }
  if (row.classList.contains('swipe-open')) { row.classList.remove('swipe-open'); return; }
  openEd(n.id);
});

async function delNote(n) {
  clearTimeout(timers[n.id]); delete timers[n.id];
  const i = notes.indexOf(n); if (i > -1) notes.splice(i, 1);
  if (openId === n.id) { openId = null; ED.classList.remove('on'); document.documentElement.classList.remove('lock'); }   // یادداشتِ بازشده را حذف کردی: پنل کار خالی می‌شود
  render();
  if (!n._new) {
    try { await api('/notes/' + n.id, { method: 'DELETE' }); }
    catch (e) { pendDel.push(n.id); persist(); say('حذف بعد از اتصال انجام می‌شود'); return; }
  }
  say('به سطل زباله رفت');
}
function toggleLock(n, row) {
  n.locked = !n.locked;
  push(n); render();
  say(n.locked ? 'یادداشت قفل شد' : 'قفل باز شد');
}

/* Swipe actions for mobile */
let swipeStartX = null, swipeRow = null;
$('#list').addEventListener('touchstart', e => {
  const row = e.target.closest('.row');
  if (!row || e.target.closest('.swipe button')) return;
  swipeStartX = e.touches[0].clientX;
  swipeRow = row;
  row.querySelector('.row-main').style.transition = 'none';
}, { passive: true });
$('#list').addEventListener('touchmove', e => {
  if (!swipeRow || swipeStartX === null) return;
  const dx = e.touches[0].clientX - swipeStartX;
  if (dx < -10) { swipeRow.querySelector('.row-main').style.transform = 'translateX(' + Math.max(dx, -140) + 'px)'; }
}, { passive: true });
$('#list').addEventListener('touchend', e => {
  if (!swipeRow) return;
  const main = swipeRow.querySelector('.row-main');
  main.style.transition = '';
  const dx = (e.changedTouches[0].clientX - swipeStartX);
  if (dx < -60) swipeRow.classList.add('swipe-open');
  else swipeRow.classList.remove('swipe-open');
  main.style.transform = '';
  swipeStartX = null; swipeRow = null;
});

/* Close swipe on scroll/click elsewhere */
document.addEventListener('touchstart', e => {
  if (!e.target.closest('.row.swipe-open')) {
    $$('.row.swipe-open').forEach(r => r.classList.remove('swipe-open'));
  }
});
function renderFilters() {
  const tags = Array.from(new Set(notes.reduce((a, n) => a.concat(n.tags || []), []))).sort();
  $('#fl').innerHTML = [1, 2, 3, 4, 5].map(i => '<button class="fc' + (fColor === i ? ' on' : '') + '" data-c="' + i + '" style="--c:var(--p' + i + ')" aria-label="رنگ ' + fa(i) + '"></button>').join('') +
    tags.map(t => '<button class="ft' + (fTag === t ? ' on' : '') + '" data-t="' + esc(t) + '">' + esc(t) + '</button>').join('');
  $('#sb').classList.toggle('on', !!(fColor || fTag || q));
}
$('#fl').onclick = e => {
  const c = e.target.closest('.fc'), t = e.target.closest('.ft');
  if (c) fColor = fColor === +c.dataset.c ? 0 : +c.dataset.c; else if (t) fTag = fTag === t.dataset.t ? '' : t.dataset.t; else return;
  render();
};
$('#sb').onclick = () => { const b = $('#bar'); b.classList.toggle('s');
  if (b.classList.contains('s')) setTimeout(() => $('#q').focus(), 200); else { q = ''; fColor = 0; fTag = ''; $('#q').value = ''; render(); } };
$('#q').oninput = function () { q = norm(this.value.trim()); render(); };

/* ---------- افزودن ---------- */
const fw = $('#fw'), fab = $('#fab');
// یک ضربه: یادداشت متنی. نگه داشتن (یا کلیک راست): قالب‌ها و جلسه
const fabMenu = o => { fw.classList.toggle('open', o); fab.setAttribute('aria-expanded', o); };
const newText = () => { fabMenu(false); const n = newNote('text'); render(); openEd(n.id); };
let fabHold = 0, fabHeld = false;
fab.onpointerdown = () => { fabHeld = false; fabHold = setTimeout(() => { fabHeld = true; fabMenu(true); }, 450); };
fab.onpointerup = fab.onpointerleave = fab.onpointercancel = () => clearTimeout(fabHold);
fab.oncontextmenu = e => { e.preventDefault(); clearTimeout(fabHold); fabHeld = true; fabMenu(true); };
fab.onclick = () => { if (fabHeld) { fabHeld = false; return; } if (fw.classList.contains('open')) fabMenu(false); else newText(); };
document.addEventListener('pointerdown', e => { if (!fw.contains(e.target)) fabMenu(false); });
function newNote(type) {
  const pg = newPage(type === 'sketch' ? 'ink' : 'text');
  if (type === 'list') pg.blocks = [mkBlock('list'), mkBlock('text')];
  pg._pd = true;
  const n = { id: newId(), title: '', pinned: 0, ink: 0, live: 0, color: 1 + Math.floor(Math.random() * 5), tags: [], remind_at: null, repeat: 'none', fired: 0,
    updated: Date.now(), files: [], pages: [pg], _new: true };
  notes.unshift(n); return n;
}
$$('[data-new]').forEach(a => a.onclick = () => { fw.classList.remove('open'); const n = newNote(a.dataset.new); render(); openEd(n.id); });

/* حالت جلسه: یادداشتی با تاریخ و ساعت خودکار که مستقیم روی صفحه‌ی قلم باز می‌شود */
function baseNote(pg) {
  pg._pd = true;
  const n = { id: newId(), title: '', pinned: 0, ink: 0, live: 0, color: 1 + Math.floor(Math.random() * 5), tags: [], remind_at: null, repeat: 'none', fired: 0,
    updated: Date.now(), files: [], pages: [pg], _new: true };
  notes.unshift(n); return n;
}
function newMeeting() {
  const pg = newPage('ink'); pg.stamp = fmt('week') + ' · ساعت ' + fmt('time');
  const n = baseNote(pg); n.title = 'جلسه ' + fmt('long') + ' · ' + fmt('time'); n._autoT = n.title; n.color = 4;
  return n;
}
$('#fabmeet').onclick = () => { fw.classList.remove('open'); const n = newMeeting(); render(); openEd(n.id); };

/* قالب‌ها: ساختار آماده‌ی بلوک‌ها. برای قالب تازه فقط یک مورد به TPLS اضافه کن. */
const H = v => ({ t: 'text', s: 'h', v }), T0 = v => ({ t: 'text', v: v || '' }), CL = () => ({ t: 'list', kind: 'check', items: [] }), BL = () => ({ t: 'list', kind: 'bullet', items: [{ text: '', done: false }] });
const TPLS = [
  { name: 'جلسه', sub: 'تاریخ، شرکت‌کنندگان، دستور کار (چک‌لیست) و یادداشت‌ها',
    make: () => ({ title: 'جلسه ' + fmt('long'), focus: 1, blocks: [T0('تاریخ: ' + fmt('week') + ' · ساعت ' + fmt('time')), T0('شرکت‌کنندگان: '), H('دستور کار'), CL(), H('یادداشت‌ها'), T0()] }) },
  { name: 'برنامه‌ی روز', sub: 'مهم‌ترین کارها، بقیه‌ی کارها، یادداشت',
    make: () => ({ title: 'برنامه‌ی ' + fmt('week'), focus: 1, blocks: [H('مهم‌ترین کارها'), CL(), H('بقیه‌ی کارها'), CL(), H('یادداشت'), T0()] }) },
  { name: 'پروژه', sub: 'هدف، کارها و نکته‌ها',
    make: () => ({ title: '', focus: 1, blocks: [H('هدف'), T0(), H('کارها'), CL(), H('نکته‌ها'), BL(), T0()] }) }
];
const TPS = $('#tps');
function newFromTpl(t) {
  const d = t.make();
  const pg = { id: newId(), kind: 'text', blocks: d.blocks.map(b => Object.assign({ id: newId() }, b, b.items ? { items: b.items.map(i => Object.assign({}, i)) } : {})) };
  pg._fbi = d.focus;
  const n = baseNote(pg); n.title = d.title; n._autoT = d.title; n._tpl = pageSig(n);
  return n;
}
$('#fabtpl').onclick = () => {
  fw.classList.remove('open');
  $('#tpsl').innerHTML = TPLS.map((t, i) => '<button class="mi tpi" data-i="' + i + '" type="button"><span><b>' + esc(t.name) + '</b><small>' + esc(t.sub) + '</small></span></button>').join('');
  TPS.classList.add('on');
};
$('#tpsl').onclick = e => { const b = e.target.closest('.mi'); if (!b) return; TPS.classList.remove('on'); const n = newFromTpl(TPLS[+b.dataset.i]); render(); openEd(n.id); };

/* ---------- ویرایشگر: یادداشت ← صفحه ← بلوک ---------- */
const ED = $('#ed'), pages = $('#pages');
let order = [], cur = 0, pi = 0, busy = false, openId = null;
const curN = () => byId(order[cur]);
const ico = p => '<svg class="ic" viewBox="0 0 24 24"><path d="' + p + '"/></svg>';
const pageNav = () => {
  const B = (cls, label, d, svg) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb ' + cls;
    b.innerHTML = svg; b.setAttribute('aria-label', label); b.onclick = () => goPage(d); return b; };
  return [B('pg-prev pg-nav', 'صفحه قبلی', -1, ico('M9 5l7 7-7 7')),
          B('pg-next pri', 'صفحه بعدی', 1, ico('M15 5l-7 7 7 7'))];
};

/* تاریخ و ساعت: شمسی/میلادی */
let dstyle = localStorage.getItem('dst') || 'long';
const calMode = () => localStorage.getItem('cal') || 'j';
function fmt(st) {
  const j = calMode() === 'j', d = new Date(), L = j ? 'fa-IR-u-ca-persian' : 'en-GB';
  const D = { long: { year: 'numeric', month: 'long', day: 'numeric' }, num: { year: 'numeric', month: '2-digit', day: '2-digit' },
    };
  const time = () => new Intl.DateTimeFormat(j ? 'fa-IR' : 'en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  const date = k => new Intl.DateTimeFormat(k === 'num' && !j ? 'en-CA' : L, D[k]).format(d);
  if (st === 'week') return new Intl.DateTimeFormat(L, { weekday: 'long' }).format(d) + (j ? ' ' : ', ') + date('long');   // روز هفته + تاریخ، مستقل از ترتیب ICU
  if (st === 'time') return time();
  if (st === 'dt') return date(dstyle) + (j ? '، ' : ', ') + time();
  return date(st);
}
function attachLong(b, fn) {   // نگه داشتن دکمه: باز شدن انتخاب قالب
  let tm; b.addEventListener('pointerdown', () => { b._lp = false; tm = setTimeout(() => { b._lp = true; fn(); }, 450); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(tm)));
  const old = b.onclick; b.onclick = e => { if (b._lp) { b._lp = false; return; } old(e); };
}
const DTS = $('#dts');
const DT_ROWS = [['long', 'تاریخ'], ['num', 'تاریخ عددی'], ['week', 'تاریخ با روز هفته'], ['time', 'ساعت'], ['dt', 'تاریخ و ساعت']];
function drawDts() {
  $('#dsj').classList.toggle('on', calMode() === 'j'); $('#dsg').classList.toggle('on', calMode() === 'g');
  $('#dtl').innerHTML = DT_ROWS.map(r => '<button class="mi" data-s="' + r[0] + '">' + r[1] + '<em>' + esc(fmt(r[0])) + '</em></button>').join('');
}
function openDts() { drawDts(); DTS.classList.add('on'); }
$('#dsj').onclick = () => { localStorage.setItem('cal', 'j'); drawDts(); syncPills(); };
$('#dsg').onclick = () => { localStorage.setItem('cal', 'g'); drawDts(); syncPills(); };
$('#dtl').onclick = e => {
  const b = e.target.closest('.mi'); if (!b) return; const st = b.dataset.s;
  if (st === 'long' || st === 'num' || st === 'week') { dstyle = st; localStorage.setItem('dst', st); }
  DTS.classList.remove('on');
  const p = curN() && curN().pages[pi]; if (p && p._ins) p._ins(fmt(st));
};
const syncPills = () => $$('.cpill').forEach(p => { p.textContent = calMode() === 'j' ? 'ش' : 'م'; });

/* چک‌لیست: جابه‌جایی مورد با کشیدن */
function startDrag(e, i, box, blk, commit, redraw) {
  e.preventDefault(); const h = e.currentTarget, rows = Array.from(box.querySelectorAll('.it')), el = rows[i], y0 = e.clientY; let to = i;
  h.setPointerCapture(e.pointerId);
  el.style.cssText = 'position:relative;z-index:5;background:var(--paper);box-shadow:0 6px 14px -6px rgba(0,0,0,.45);transition:none';
  rows.forEach(r => { if (r !== el) r.style.transition = 'transform .15s'; });
  h.onpointermove = ev => {
    const dy = ev.clientY - y0; to = Math.max(0, Math.min(rows.length - 1, Math.round(i + dy / 38)));
    el.style.transform = 'translateY(' + dy + 'px)';
    rows.forEach((r, k) => { if (r !== el) r.style.transform = (i < to && k > i && k <= to) ? 'translateY(-38px)' : (i > to && k < i && k >= to) ? 'translateY(38px)' : ''; });
  };
  h.onpointerup = h.onpointercancel = () => {
    h.onpointermove = h.onpointerup = h.onpointercancel = null;
    if (to !== i) { const moved = blk.items.splice(i, 1)[0]; blk.items.splice(to, 0, moved); commit(); }
    redraw();
  };
}

/* صفحه‌ی متنی: بلوک‌های متن و چک‌لیست پشت‌سرهم، همه با ارتفاع مضرب ۳۸ پیکسل */
function textPage(n, pg, f) {
  const box = document.createElement('div'); box.className = 'pgb';
  let active = null;
  const commit = () => savePage(n, pg);
  const fitAll = () => box.querySelectorAll('.tb-t,.bli,.ib,.dw').forEach(t => t._fit && t._fit());
  function focusAt(bi, end, ii) {
    const el = box.querySelector('[data-bi="' + bi + '"]'); if (!el) return;
    const inp = el.matches('textarea') ? el : (el.querySelector('textarea.bli[data-ii="' + (ii == null ? 0 : ii) + '"]') || el.querySelector('input.add')); if (!inp) return;
    inp.focus(); if (end && inp.setSelectionRange) { const L = inp.value.length; inp.setSelectionRange(L, L); }
  }
  function toNext(bi) {   // Enter روی عنوان: برو به متن بعدی
    const nx = pg.blocks[bi + 1];
    if (!nx || nx.t !== 'text' || nx.s === 'h') { pg.blocks.splice(bi + 1, 0, mkBlock('text')); commit(); draw(); }
    focusAt(bi + 1);
  }
  function textEl(blk, bi) {
    const hd = blk.s === 'h';
    const ta = document.createElement('textarea'); ta.className = 'tb-t' + (hd ? ' h' : ''); ta.dir = 'rtl'; ta.rows = 1; ta.dataset.bi = bi;
    ta.value = blk.v || ''; ta.placeholder = hd ? 'عنوان' : (pg.blocks.length === 1 ? 'بنویس...' : '');
    ta._fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(38, Math.ceil(ta.scrollHeight / 38) * 38) + 'px'; };
    ta.oninput = () => { blk.v = ta.value; ta._fit(); commit(); };
    ta.onkeydown = e => {
      if (e.key === 'Backspace' && !ta.value && pg.blocks.length > 1) { e.preventDefault(); pg.blocks.splice(bi, 1); commit(); draw(); focusAt(Math.max(0, bi - 1), true); }
      else if (hd && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); toNext(bi); }
    };
    if (hd) ta.addEventListener('beforeinput', e => { if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { e.preventDefault(); toNext(bi); } });   // کیبوردهای گوشی
    return ta;
  }
  /* لیست نقطه‌ای و شماره‌دار: هر مورد یک خط قابل ویرایش؛ Enter مورد بعدی، Enter روی مورد خالی خروج از لیست */
  function bulletEl(blk, bi) {
    const wrap = document.createElement('div'); wrap.className = 'lb bl' + (blk.kind === 'number' ? ' num' : ''); wrap.dataset.bi = bi;
    if (!blk.items.length) blk.items.push({ text: '', done: false });
    const leave = i => {
      blk.items.splice(i, 1);
      let at = bi + 1;
      if (!blk.items.length) { pg.blocks.splice(bi, 1); at = bi; }
      const nx = pg.blocks[at]; if (!nx || nx.t !== 'text') pg.blocks.splice(at, 0, mkBlock('text'));
      commit(); draw(); focusAt(at, true);
    };
    blk.items.forEach((it, i) => {
      const row = document.createElement('div'); row.className = 'bi';
      const mk = document.createElement('span'); mk.className = 'bm'; mk.textContent = blk.kind === 'number' ? fa(i + 1) + '.' : '•';
      const ta = document.createElement('textarea'); ta.className = 'bli'; ta.dir = 'rtl'; ta.rows = 1; ta.dataset.ii = i; ta.value = it.text || ''; ta.enterKeyHint = 'next';
      ta._fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(38, Math.ceil(ta.scrollHeight / 38) * 38) + 'px'; };
      ta.oninput = () => { it.text = ta.value; ta._fit(); commit(); };
      const enter = () => {
        if (!ta.value.trim()) { leave(i); return; }
        blk.items.splice(i + 1, 0, { text: '', done: false }); commit(); draw(); focusAt(bi, true, i + 1);
      };
      const back = () => {
        if (ta.value) return false;
        if (blk.items.length > 1) { blk.items.splice(i, 1); commit(); draw(); focusAt(bi, true, Math.max(0, i - 1)); } else leave(i);
        return true;
      };
      ta.onkeydown = e => {
        if (e.isComposing) return;
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enter(); }
        else if (e.key === 'Backspace' && back()) e.preventDefault();
      };
      ta.addEventListener('beforeinput', e => {   // کیبوردهای گوشی کلید Enter/Backspace واقعی نمی‌فرستند
        if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { e.preventDefault(); enter(); }
        else if (e.inputType === 'deleteContentBackward' && !ta.value) { e.preventDefault(); back(); }
      });
      ta.addEventListener('paste', e => {   // چسباندن چند خط = چند مورد
        const t = e.clipboardData ? e.clipboardData.getData('text') : ''; if (t.indexOf('\n') < 0) return;
        const parts = t.split(/\r?\n/).map(x => x.trim().replace(/^(?:[-*•]|[0-9۰-۹]+[.)])\s+/, '')).filter(Boolean); if (!parts.length) return;
        e.preventDefault();
        const pre = ta.value.slice(0, ta.selectionStart), post = ta.value.slice(ta.selectionEnd);
        it.text = pre + parts[0]; const rest = parts.slice(1).map(x => ({ text: x, done: false }));
        if (rest.length) rest[rest.length - 1].text += post; else it.text += post;
        blk.items.splice(i + 1, 0, ...rest); commit(); draw(); focusAt(bi, true, i + rest.length);
      });
      row.append(mk, ta); wrap.appendChild(row);
    });
    return wrap;
  }
  function markEl(blk, bi) {   // نشانه‌ی صدا میان متن
    const d = document.createElement('div'); d.className = 'mkc'; d.dataset.bi = bi;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mkp'; b.innerHTML = PLAYF + '<span>صدا ' + clock(blk.at) + '</span>';
    const del = () => { pg.blocks.splice(bi, 1); commit(); draw(); };
    b.onclick = () => playMark(n, blk, del);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'حذف نشانه'); x.onclick = del;
    d.append(b, x); return d;
  }
  function listEl(blk, bi) {
    const wrap = document.createElement('div'); wrap.className = 'lb'; wrap.dataset.bi = bi;
    const redraw = () => {
      wrap.innerHTML = '';
      blk.items.forEach((it, i) => {
        const d = document.createElement('div'); d.className = 'it' + (it.done ? ' d' : '');
        d.innerHTML = '<span class="box"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span><span class="tt">' + esc(it.text) + '</span><span class="dh" aria-label="جابه‌جایی">' + ico('M5 9h14M5 15h14') + '</span><button class="x" aria-label="حذف مورد">×</button>';
        d.onclick = e => {
          if (e.target.closest('.dh')) return;
          if (e.target.closest('.x')) { blk.items.splice(i, 1); commit(); redraw(); return; }
          it.done = !it.done; d.classList.toggle('d', it.done); commit();
        };
        wrap.appendChild(d);
      });
      wrap.querySelectorAll('.dh').forEach((h, i) => { h.onpointerdown = e => startDrag(e, i, wrap, blk, commit, redraw); });
      const row = document.createElement('div'); row.className = 'ar';
      const a = document.createElement('input'); a.className = 'add'; a.dir = 'rtl'; a.placeholder = 'مورد جدید'; a.enterKeyHint = 'done';
      const addIt = () => { if (!a.value.trim()) return; blk.items.push({ text: a.value.trim(), done: false }); commit(); redraw(); wrap.querySelector('.add').focus(); };
      a.onkeydown = e => {
        if (e.key === 'Enter') addIt();
        else if (e.key === 'Backspace' && !a.value && !blk.items.length) { e.preventDefault(); pg.blocks.splice(bi, 1); commit(); draw(); focusAt(Math.max(0, bi - 1), true); }
      };
      const ab = document.createElement('button'); ab.type = 'button'; ab.className = 'ab'; ab.setAttribute('aria-label', 'افزودن مورد'); ab.innerHTML = ico('M12 6v12M6 12h12'); ab.onclick = addIt;
      const bx = document.createElement('button'); bx.type = 'button'; bx.className = 'ab bx'; bx.setAttribute('aria-label', 'حذف چک‌لیست'); bx.innerHTML = ico('M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12');
      bx.onclick = () => { pg.blocks.splice(bi, 1); commit(); draw(); };
      row.append(a, ab, bx); wrap.appendChild(row);
    };
    redraw(); return wrap;
  }
  function imgEl(blk, bi) {
    const d = document.createElement('div'); d.className = 'ib'; d.dataset.bi = bi;
    const fl = n.files.find(f => f.id === blk.fid);
    if (fl && fl.mime.indexOf('image/') === 0 && fl.mime !== 'image/svg+xml') {
      const im = document.createElement('img'); im.src = '/api/files/' + fl.id + '/thumb'; im.alt = fl.name || ''; im.loading = 'lazy';
      im.onclick = () => openView(n, n.files.indexOf(fl)); d.appendChild(im);
      d._fit = () => { if (im.offsetHeight) d.style.height = Math.ceil((im.offsetHeight + 8) / 38) * 38 + 'px'; }; im.onload = d._fit;
    } else {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ibf';
      b.innerHTML = '<b>' + esc(fl ? ext(fl) : '—') + '</b><span>' + esc(fl ? fl.name : (blk.name || 'فایل حذف شد')) + '</span>';
      if (fl) b.onclick = () => openView(n, n.files.indexOf(fl)); d.appendChild(b);
    }
    const x = document.createElement('button'); x.type = 'button'; x.className = 'x ibx'; x.textContent = '×'; x.setAttribute('aria-label', 'حذف از صفحه');
    x.onclick = e => { e.stopPropagation(); pg.blocks.splice(bi, 1); if (!pg.blocks.length) pg.blocks.push(mkBlock('text')); commit(); draw(); };
    d.appendChild(x); return d;
  }
  function draw() {
    if (!pg.blocks.length || pg.blocks[pg.blocks.length - 1].t !== 'text') pg.blocks.push(mkBlock('text'));   // همیشه زیر آخرین بلوک جا برای نوشتن هست
    box.innerHTML = '';
    pg.blocks.forEach((blk, bi) => box.appendChild(blk.t === 'list' ? (blk.kind === 'bullet' || blk.kind === 'number' ? bulletEl(blk, bi) : listEl(blk, bi)) : blk.t === 'draw' ? drawEl(blk, commit, () => { pg.blocks.splice(pg.blocks.indexOf(blk), 1); commit(); draw(); }) : blk.t === 'img' ? imgEl(blk, bi) : blk.t === 'mark' ? markEl(blk, bi) : textEl(blk, bi)));
    fitAll();
  }
  box.addEventListener('focusin', e => { if (e.target.matches('textarea,input')) { active = e.target; setTimeout(() => e.target.scrollIntoView({ block: 'nearest' }), 80); } });

  /* درج بلوک در محل مکان‌نما: متن دو نیم می‌شود */
  function insertBlock(blk) {
    const act = active && active.isConnected ? active : null; let focusIdx = -1;
    if (act && act.classList.contains('tb-t')) {
      const bi = +act.dataset.bi, b = pg.blocks[bi], pos = act.selectionStart == null ? b.v.length : act.selectionStart;
      const before = b.v.slice(0, pos).replace(/\n$/, ''), after = b.v.slice(pos).replace(/^\n/, ''), repl = [];
      if (before) repl.push({ id: newId(), t: 'text', s: b.s, v: before });
      focusIdx = bi + repl.length; repl.push(blk, { id: b.id, t: 'text', s: b.s, v: after });
      pg.blocks.splice(bi, 1, ...repl);
    } else if (act && act.closest('.lb')) { focusIdx = +act.closest('.lb').dataset.bi + 1; pg.blocks.splice(focusIdx, 0, blk); }
    else { pg.blocks.push(blk); focusIdx = pg.blocks.length - 1; }
    if ((blk.t === 'img' || blk.t === 'mark' || blk.t === 'draw') && pg.blocks[focusIdx] === blk) { pg.blocks.splice(focusIdx + 1, 0, mkBlock('text')); focusIdx++; }
    commit(); draw(); focusAt(focusIdx);
  }
  function insertText(str) {
    let el = document.activeElement;
    if (!(el && box.contains(el) && el.matches('textarea,input'))) el = active && active.isConnected ? active : null;
    if (!el) {
      const last = pg.blocks.slice().reverse().find(b => b.t === 'text');
      if (last) { last.v += (last.v && !/\s$/.test(last.v) ? ' ' : '') + str; commit(); draw(); }
      return;
    }
    const pre = el.value.slice(0, el.selectionStart), sp = pre && !/[\s(\[«]$/.test(pre) ? ' ' : '';   // فاصله بین درج‌های پشت‌سرهم
    el.setRangeText(sp + str, el.selectionStart, el.selectionEnd, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true })); el.focus();
  }
  pg._redraw = draw; pg._ins = insertText; pg._insb = insertBlock; pg._focus = bi => focusAt(bi, true);
  pg._mark = (rid, at) => insertBlock({ id: newId(), t: 'mark', rid, fid: '', at, dur: 0 });
  new ResizeObserver(fitAll).observe(box);
  draw(); f.appendChild(box);

  /* نوار ابزار درج */
  const tools = document.createElement('div'); tools.className = 'tbar bt';
  const T = (svg, label, fn, long) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.setAttribute('aria-label', label); b.innerHTML = svg;
    b.onpointerdown = e => e.preventDefault(); b.onmousedown = e => e.preventDefault(); b.onclick = fn;
    if (long) attachLong(b, long); tools.appendChild(b); return b;
  };
  T(ico('M4 7l2 2 3-4M4 17l2 2 3-4M13 8h7M13 18h7'), 'چک‌لیست', () => insertBlock({ id: newId(), t: 'list', kind: 'check', items: [] }));
  const aa = T('<b>Aa</b>', 'عنوان و لیست', () => { const on = fm.classList.toggle('on'); aa.classList.toggle('on', on); });
  const aw = document.createElement('div'); aw.className = 'mwrap'; tools.insertBefore(aw, aa); tools.removeChild(aa); aw.appendChild(aa);
  const fm = document.createElement('div'); fm.className = 'tmore'; fm._btn = aa; aw.appendChild(fm);
  const FI = (html, label, fn) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.innerHTML = html; b.setAttribute('aria-label', label); b.title = label;
    b.onpointerdown = e => e.preventDefault(); b.onmousedown = e => e.preventDefault();
    b.onclick = () => { fm.classList.remove('on'); aa.classList.remove('on'); fn(); }; fm.appendChild(b);
  };
  FI('<b>H</b>', 'عنوان', () => insertBlock({ id: newId(), t: 'text', s: 'h', v: '' }));
  FI(ico('M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01'), 'لیست نقطه‌ای', () => insertBlock({ id: newId(), t: 'list', kind: 'bullet', items: [{ text: '', done: false }] }));
  FI('<b>۱.</b>', 'لیست شماره‌دار', () => insertBlock({ id: newId(), t: 'list', kind: 'number', items: [{ text: '', done: false }] }));
  T(ico('M5 6h14v14H5zM5 10h14M9 4v4M15 4v4'), 'درج تاریخ', openDts);
  const more = T(CLIP, 'پیوست', () => { const on = mm.classList.toggle('on'); more.classList.toggle('on', on); });
  const mw = document.createElement('div'); mw.className = 'mwrap'; tools.insertBefore(mw, more); tools.removeChild(more); mw.appendChild(more);
  const mm = document.createElement('div'); mm.className = 'tmore att'; mm._btn = more;
  const MI = (svg, label, fn) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.innerHTML = svg; b.setAttribute('aria-label', label); b.dataset.l = label.replace(' در محل نوشتار', '').replace('چسباندن عکس از کلیپ‌بورد', 'چسباندن').replace('عکس با دوربین', 'دوربین');
    b.onpointerdown = e => e.preventDefault(); b.onmousedown = e => e.preventDefault();
    b.onclick = () => { mm.classList.remove('on'); more.classList.remove('on'); fn(); }; mm.appendChild(b);
  };
  MI(CLIP, 'پیوست در محل نوشتار', () => { fileInsert = insertBlock; $('#fi').click(); });
  MI(ico(CAM), 'عکس با دوربین', () => { fileInsert = insertBlock; $('#fc').click(); });
  MI(ico('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v3M14 20h3M20 20h-3'), 'اسکن QR', () => openQR(insertText));
  MI(ico('M9 4h6v3H9zM7 5H5v15h14V5h-2'), 'چسباندن عکس از کلیپ‌بورد', () => pasteImage(insertBlock));
  MI(ico('M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3'), 'ضبط صدا', () => recToggle());
  mw.appendChild(mm);
  tools.insertBefore(T(ico('M4 20l1-4L16 5l3 3L8 19z'), 'نقاشی', () => { const b = { id: newId(), t: 'draw', h: 228, strokes: [] }; drawOpen = b.id; insertBlock(b); document.activeElement.blur(); }), tools.children[3]);
  const nav = document.createElement('div'); nav.className = 'pgn'; const [pv, nx] = pageNav(); nx.classList.remove('pri'); nav.append(pv, document.createElement('span'), nx); tools.appendChild(nav);
  f.appendChild(tools);
}

function mkSheet(n, idx) {
  const pg = n.pages[idx];
  const s = document.createElement('div'); s.className = 'sheet';
  const f = document.createElement('div'); f.className = 'face front'; f.dataset.ink = n.ink || 0;
  if (pg.kind === 'ink') f.appendChild(inkPad(n, pg, f)); else textPage(n, pg, f);
  const k = document.createElement('div'); k.className = 'face back'; s.appendChild(f); s.appendChild(k); return s;
}
function info() {
  const n = curN(), last = pi === n.pages.length - 1;
  const ct = $('#ct'), t = titleOf(n);
  ct.textContent = t;
  ct.classList.toggle('ph', t === 'بدون عنوان');
  ct.title = t + ' — صفحه ' + fa(pi + 1) + ' از ' + fa(n.pages.length);
  $('#ldot').hidden = !n.live;
  const ep = $('#ep'); ep.className = 'rb pb' + (n.pinned ? ' on' : ''); ep.innerHTML = PIN;
  $('#bl').classList.toggle('on', !!(n.remind_at && !n.fired));
  $('#opin em').textContent = n.pinned ? 'روشن' : ''; $('#orem em').textContent = n.remind_at && !n.fired ? 'فعال' : '';
  $$('.pgn').forEach(e => { e.hidden = n.pages.length < 2; e.querySelector('span').textContent = fa(pi + 1) + ' از ' + fa(n.pages.length); });
  drawSide(n);
  const pt = pi ? 'صفحه ' + fa(pi) : 'صفحه قبلی وجود ندارد', nt = last ? 'صفحه جدید' : 'صفحه ' + fa(pi + 2);
  document.querySelectorAll('.pg-prev').forEach(b => { b.disabled = pi === 0; b.title = pt; b.setAttribute('aria-label', pt); });
  document.querySelectorAll('.pg-next').forEach(b => {
    b.title = nt; b.setAttribute('aria-label', nt);
    const svg = b.querySelector('svg'); if (svg) svg.innerHTML = last ? '<path d="M12 6v12M6 12h12"/>' : '<path d="M15 5l-7 7 7 7"/>';
  });
  recUi();
}
/* عنوان روی نوار بالا: با کلیک روی آن ویرایش میشود */
const CT = $('#ct'), TI = $('#ti');
let titleNote = null;
function openTitle() {
  if (!TI.hidden) return;
  titleNote = curN(); TI.value = titleNote.title || '';
  CT.hidden = true; TI.hidden = false; TI.focus(); TI.select();
}
function closeTitle(commit = true) {
  if (TI.hidden) return;
  if (commit && titleNote) { titleNote.title = TI.value; save(titleNote); }
  titleNote = null; TI.hidden = true; CT.hidden = false; info();
}
CT.onclick = openTitle;
TI.onblur = () => closeTitle(true);
TI.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); TI.blur(); }
  else if (e.key === 'Escape') { e.preventDefault(); TI.value = titleNote ? (titleNote.title || '') : ''; TI.blur(); }
};

function refreshSheet() { closeTitle(); pages.innerHTML = '<div class="edge e2"></div><div class="edge e1"></div>'; pages.appendChild(mkSheet(curN(), pi)); info(); }
function openEd(id, p) {
  if (openId && openId !== id) {          // حالت دو ستونه: رفتن از یک یادداشت به یادداشت دیگر
    const pv = byId(openId); closeTitle();
    if (pv && pv._new && isEmptyNote(pv)) notes.splice(notes.indexOf(pv), 1);
    flushAll(); apClose();
  }
  order = ord().map(n => n.id); cur = order.indexOf(id); pi = p || 0; openId = id;
  refreshSheet(); ED.classList.add('on'); document.documentElement.classList.add('lock');
  const g0 = curN() && curN().pages[pi];
  if (g0 && g0._fbi != null && g0._focus) { g0._focus(g0._fbi); g0._fbi = null; }   // قالب: مکان‌نما روی اولین جای پر کردنی
  recUi();
  if (isWide()) render();                 // برجسته کردن ردیف انتخاب‌شده
}
function closeEd() {
  closeTitle(); ED.classList.remove('on'); document.documentElement.classList.remove('lock');
  const n = byId(openId);
  if (n && n._new && isEmptyNote(n)) notes.splice(notes.indexOf(n), 1);
  openId = null; first = false; apClose(); render(); flushAll();
}
function shake() { pages.classList.remove('shake'); void pages.offsetWidth; pages.classList.add('shake'); }
/* ورق زدن: dir=1 صفحه‌ی فعلی می‌رود و بعدی پیدا می‌شود، dir=-1 برعکس */
function flipTo(ni, pj, dir) {
  if (busy) return; closeTitle(); busy = true;
  const old = pages.querySelector('.sheet'), nu = mkSheet(byId(order[ni]), pj);
  const fin = () => { if (fin.done) return; fin.done = 1; old.remove(); busy = false; };
  if (dir > 0) { pages.insertBefore(nu, old); void nu.offsetWidth; requestAnimationFrame(() => old.classList.add('turn')); }
  else { nu.classList.add('turn'); pages.appendChild(nu); void nu.offsetWidth; requestAnimationFrame(() => nu.classList.remove('turn')); }
  (dir > 0 ? old : nu).addEventListener('transitionend', e => { if (e.propertyName === 'transform') fin(); });
  setTimeout(fin, 1150); cur = ni; pi = pj; openId = order[ni]; info();
}
function goPage(d) {
  if (busy) return; const n = curN(), t = pi + d;
  if (t < 0) { shake(); return; }
  if (t >= n.pages.length) {                              // آخرین صفحه + «صفحه‌ی بعد» = صفحه‌ی جدید از همان نوع
    const p = newPage(n.pages[pi].kind); n.pages.push(p); savePage(n, p);
  }
  flipTo(cur, t, d > 0 ? 1 : -1);
}
function addPageAfter(kind) { const n = curN(), p = newPage(kind); n.pages.splice(pi + 1, 0, p); savePage(n, p); OS.classList.remove('on'); flipTo(cur, pi + 1, 1); }
function delPage() {
  const n = curN(); if (n.pages.length < 2) return;
  n.pages.splice(pi, 1); pi = Math.min(pi, n.pages.length - 1); save(n); refreshSheet(); say('صفحه حذف شد');
}
document.addEventListener('keydown', e => { if (!ED.classList.contains('on') || e.target.closest('input,textarea')) return;
  if (e.key === 'ArrowLeft') goPage(1); if (e.key === 'ArrowRight') goPage(-1); });
/* مرورگر گوشی نباید با کشیدن روی نوار/حاشیه‌ها کل صفحه را تکان بدهد؛ فقط جاهایی که خودشان اسکرول دارند آزادند */
ED.addEventListener('touchmove', e => { if (!e.target.closest('textarea,input,.pgb,.body,.skw,.vs')) e.preventDefault(); }, { passive: false });
let sx = null, sy = null;
const st = ED;   // ورق زدن فقط با کشیدن روی نوار بالا و پایین
st.addEventListener('touchstart', e => { if (!e.target.closest('.ebar,.tbar')) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
st.addEventListener('touchend', e => { if (sx == null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goPage(dx > 0 ? 1 : -1); }, { passive: true });
$('#ep').onclick = () => { const n = curN(); n.pinned = n.pinned ? 0 : 1; push(n); info();
  const e = $('#ep'); e.classList.add('pop'); setTimeout(() => e.classList.remove('pop'), 500); };
$('#bk').onclick = closeEd;
/* پیوست/دوربین: بلوک عکس در محلی که نشانگر تایپ هست ساخته میشود */
let fileInsert = null;
const picked = function () {
  const fl = Array.from(this.files); this.value = ''; if (!fl.length) return;
  const ins = fileInsert; fileInsert = null;
  addFiles(curN(), fl, ins);
};
$('#fi').onchange = picked; $('#fc').onchange = picked;

async function delCurrent() {
  const n = byId(order[cur]); clearTimeout(timers[n.id]); delete timers[n.id];
  notes.splice(notes.indexOf(n), 1); openId = null;
  if (!n._new) { try { await api('/notes/' + n.id, { method: 'DELETE' }); } catch (e) { pendDel.push(n.id); persist(); say('حذف بعد از اتصال به سرور انجام می‌شود'); } }
  ED.classList.remove('on'); first = false; render(); say('به سطل زباله رفت');
}

/* ---------- قلم و نقاشی ----------
   هر خط: {k: رنگ(قلم: ۰ مشکی،۱ آبی،۲ قرمز | ماژیک: ۰ تا ۳), w: ضخامت, p: [x,y,فشار, ...], h: ۱ فقط برای ماژیک هایلایت}
   مختصات در صفحه‌ای با عرض ثابت ۱۰۰۰ واحد ذخیره می‌شن، پس روی هر اندازه‌ی صفحه‌ای یکسان دیده می‌شن.
   نشانه‌ی صدا: {id, x, y, rid, fid, at(میلی‌ثانیه از شروع ضبط), dur}. stamp: خط تاریخ بالای صفحه (حالت جلسه). */
function inkPad(n, pg, f) {
  pg.strokes = pg.strokes || []; pg.marks = pg.marks || [];
  pg.strokes.forEach(s => { if (s.t && !s.o) objBounds(Object.assign(s, { o: 'text', x: s.p[0] - 400, y: s.p[1], w: 400, h: 90, r: 0, f: '', s: '', a: 1, tc: '', fs: s.w, bd: 0, al: 'right' })); });
  const tb = document.createElement('div'); tb.className = 'tbar bt ink';
  const wrap = document.createElement('div'); wrap.className = 'skw';
  const stg = document.createElement('div'); stg.className = 'skst'; wrap.appendChild(stg);
  const cv = document.createElement('canvas'); cv.className = 'skc'; stg.appendChild(cv);
  const lv = document.createElement('canvas'); lv.className = 'skl'; stg.appendChild(lv);   // لایه‌ی زنده: ماژیک و خط صاف‌شونده
  const mkl = document.createElement('div'); mkl.className = 'mks'; stg.appendChild(mkl);
  const ctx = cv.getContext('2d'), lx = lv.getContext('2d');
  let O = null;
  const WS = [4, 9, 16], WD = [5, 9, 14], WH = [22, 34, 50], HLA = 0.42;
  let tool = 'pen', wi = 0, hc = (+localStorage.getItem('hlc') || 0) % 4, sc = 1, H = 1400, hist = [], cur = null, penSeen = false, lastEnd = 0, lastY = null;
  const col = k => getComputedStyle(document.documentElement).getPropertyValue(['--pen-k', '--pen-b', '--pen-r'][k] || '--pen-k').trim();
  const colH = k => getComputedStyle(document.documentElement).getPropertyValue('--hl-' + (((k || 0) % 4) + 1)).trim() || '#ffd23f';
  const fw = (s, pr) => s.w * (0.4 + pr / 100 * 1.2) * sc;
  const dot = (g, s, c) => { g.fillStyle = c; g.beginPath(); g.arc(s.p[0] * sc, s.p[1] * sc, fw(s, s.p[2]) / 2, 0, 6.2832); g.fill(); };
  function fullH(g, s) {   // ماژیک: یک مسیر واحد، تا جاهایی که خط روی خودش می‌افتد تیره‌تر نشود
    const p = s.p, m = p.length / 3, c = colH(s.k);
    g.save(); g.globalAlpha = HLA; g.strokeStyle = g.fillStyle = c; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s.w * sc;
    if (m === 1) { g.beginPath(); g.arc(p[0] * sc, p[1] * sc, s.w * sc / 2, 0, 6.2832); g.fill(); }
    else {
      g.beginPath(); g.moveTo(p[0] * sc, p[1] * sc);
      for (let i = 1; i < m - 1; i++) g.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, (p[3 * i] + p[3 * i + 3]) / 2 * sc, (p[3 * i + 1] + p[3 * i + 4]) / 2 * sc);
      g.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); g.stroke();
    }
    g.restore();
  }
  function full(s, g) {
    g = g || ctx;
    if (s.o) { drawObj(g, s, sc, col(0)); return; }
    if (s.h) { fullH(g, s); return; }
    const p = s.p, m = p.length / 3, c = col(s.k);
    g.strokeStyle = c; g.lineCap = g.lineJoin = 'round';
    if (m === 1) { dot(g, s, c); return; }
    let cx = p[0], cy = p[1];
    for (let i = 1; i < m - 1; i++) {
      const mx = (p[3 * i] + p[3 * i + 3]) / 2, my = (p[3 * i + 1] + p[3 * i + 4]) / 2;
      g.lineWidth = fw(s, p[3 * i + 2]); g.beginPath(); g.moveTo(cx * sc, cy * sc);
      g.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, mx * sc, my * sc); g.stroke(); cx = mx; cy = my;
    }
    g.lineWidth = fw(s, p[3 * m - 1]); g.beginPath(); g.moveTo(cx * sc, cy * sc);
    g.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); g.stroke();
  }
  function redraw() {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore();
    pg.strokes.forEach(s => { if (s.h) full(s); });          // ماژیک زیر نوشته‌ها
    pg.strokes.forEach(s => { if (!s.h) full(s); });
    if (O) { if (O.sel && !pg.strokes.includes(O.sel)) O.deselect(); else O.place(); }
  }
  function clearLive() { lx.save(); lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, lv.width, lv.height); lx.restore(); }
  function maxY() { let m = 0; pg.strokes.forEach(s => { for (let i = 1; i < s.p.length; i += 3) if (s.p[i] > m) m = s.p[i]; }); return m; }

  /* نشانه‌های صدا */
  function drawMarks() {
    mkl.innerHTML = '';
    pg.marks.forEach(m => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mk';
      b.style.left = Math.round(m.x * sc) + 'px'; b.style.top = Math.round(m.y * sc) + 'px';
      b.innerHTML = PLAYF + '<i>' + clock(m.at) + '</i>'; b.setAttribute('aria-label', 'پخش صدا از ' + clock(m.at));
      b.onclick = () => playMark(n, m, () => { pg.marks.splice(pg.marks.indexOf(m), 1); drawMarks(); savePage(n, pg); });
      mkl.appendChild(b);
    });
  }
  function addMark(y, at, rid) {
    if (pg.marks.length >= 200) return;
    pg.marks.push({ id: newId(), x: 34, y: Math.max(24, Math.round(y)), rid, fid: '', at, dur: 0 });
    savePage(n, pg); drawMarks();
  }
  pg._mark = (rid, at) => addMark(lastY != null ? lastY : (wrap.scrollTop - stg.offsetTop) / sc + 60, at, rid);

  let lw = 0, ld = 0, relay = false;
  function layout(force) {
    const w = wrap.clientWidth; if (!w) return;
    if (cur) { relay = true; return; }                     // وسط کشیدن خط، بوم پاک نشود
    const dpr = window.devicePixelRatio || 1;
    if (force !== true && w === lw && dpr === ld && cv.height) return;
    lw = w; ld = dpr; sc = w / 1000;
    H = Math.ceil(Math.max(1400, maxY() + 500, wrap.clientHeight / sc));
    cv.style.width = lv.style.width = w + 'px'; cv.style.height = lv.style.height = Math.round(H * sc) + 'px';
    cv.width = lv.width = Math.round(w * dpr); cv.height = lv.height = Math.round(H * sc * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); lx.setTransform(dpr, 0, 0, dpr, 0, 0); redraw(); drawMarks();
  }
  new ResizeObserver(() => layout()).observe(wrap);

  const pt = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / sc), Math.round((e.clientY - r.top) / sc), Math.round((e.pressure || 0.5) * 100)]; };
  function hit(s, q, r) {
    const p = s.p, r2 = r * r;
    if (s.o) return inObj(s, q, r / 2);
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1];
      if ((x - q[0]) ** 2 + (y - q[1]) ** 2 < r2) return true;
      if (i >= 3) {
        const ax = p[i - 3], ay = p[i - 2], dx = x - ax, dy = y - ay, l = dx * dx + dy * dy;
        if (l > 0) { const t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / l)); const px = ax + t * dx - q[0], py = ay + t * dy - q[1]; if (px * px + py * py < r2) return true; }
      }
    }
    return false;
  }
  function erase(q) {
    const hits = []; pg.strokes.forEach((s, i) => { if (hit(s, q, 26 + s.w / 2)) hits.push(i); });
    if (!hits.length) return;
    for (let h = hits.length - 1; h >= 0; h--) { cur.er.push({ i: hits[h], s: pg.strokes[hits[h]] }); pg.strokes.splice(hits[h], 1); }
    redraw();
  }
  function addPt(q) {
    const p = cur.s.p, L = p.length;
    if (Math.abs(q[0] - p[L - 3]) + Math.abs(q[1] - p[L - 2]) < 2) return;
    p.push(q[0], q[1], cur.s.h ? 50 : q[2]);
    if (cur.s.h) return;                                    // ماژیک روی لایه‌ی زنده کامل رسم می‌شود
    const m = p.length / 3;
    if (m >= 3) {
      const i = m - 2, mx = (p[3 * i] + p[3 * i + 3]) / 2, my = (p[3 * i + 1] + p[3 * i + 4]) / 2;
      ctx.strokeStyle = col(cur.s.k); ctx.lineCap = 'round'; ctx.lineWidth = fw(cur.s, p[3 * i + 2]);
      ctx.beginPath(); ctx.moveTo(cur.cx * sc, cur.cy * sc); ctx.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, mx * sc, my * sc); ctx.stroke();
      cur.cx = mx; cur.cy = my;
    }
  }

  /* صاف کردن خط: چند لحظه ثابت نگه داشتن قلم، خط را مستقیم می‌کند (نزدیک ۰/۴۵/۹۰ درجه می‌چسبد) */
  const HOLD_MS = 550;
  function armHold() { clearTimeout(cur.ht); cur.ht = setTimeout(holdFire, HOLD_MS); }
  function holdFire() {
    if (!cur || !cur.s || cur.line) return;
    const p = cur.s.p, L = p.length, dx = p[L - 3] - p[0], dy = p[L - 2] - p[1];
    if (dx * dx + dy * dy < 40 * 40) return;               // نقطه یا خط خیلی کوتاه همان‌طور می‌ماند
    cur.line = true; cur.end = [p[L - 3], p[L - 2]];
    if (!cur.s.h) redraw();                                // قسمت دست‌نویس تا اینجا از بوم اصلی پاک می‌شود
    linePreview();
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) {} }
  }
  function endPt(c) {
    const x0 = c.s.p[0], y0 = c.s.p[1], dx = c.end[0] - x0, dy = c.end[1] - y0, L = Math.hypot(dx, dy);
    if (!L) return c.end;
    const a = Math.atan2(dy, dx), st = Math.PI / 4, r = Math.round(a / st) * st;
    return Math.abs(a - r) < 0.1 ? [Math.round(x0 + L * Math.cos(r)), Math.round(y0 + L * Math.sin(r))] : c.end;
  }
  function lineOf(c) {
    const p = c.s.p; let sum = 0, k = 0; for (let i = 2; i < p.length; i += 3) { sum += p[i]; k++; }
    const e = endPt(c), pr = c.s.h ? 50 : Math.round(sum / k), o = { k: c.s.k, w: c.s.w, p: [p[0], p[1], pr, e[0], e[1], pr] };
    if (c.s.h) o.h = 1; return o;
  }
  function linePreview() { clearLive(); full(lineOf(cur), lx); }

  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.onpointerdown = e => {
    if (e.pointerType === 'pen') penSeen = true; else if (e.pointerType === 'touch' && penSeen) return;   // کف دست نادیده گرفته می‌شود
    if (tool === 'hand' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (cur) return;
    if (O.sel) { e.preventDefault(); O.deselect(); return; }   // لمس بیرون: فقط لغو انتخاب
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {} const q = pt(e);
    // دکمه‌ی کناری استایلوس (یا سر پاک‌کن‌دار آن): تا وقتی نگه داشته شده پاک‌کن است
    const side = e.pointerType === 'pen' && ((e.buttons & 32) || (e.buttons & 2) || e.button === 5 || e.button === 2);
    if (tool === 'eraser' || side) { cur = { id: e.pointerId, er: [] }; erase(q); return; }
    if (REC.on && REC.n === n && !REC.paused && Date.now() - lastEnd > 25000) addMark(q[1], recNow(), REC.rid);   // شروع نوشتن بعد از مکثی طولانی
    lastY = q[1];
    const h = tool === 'hl', s = h ? { k: hc, w: WH[wi], h: 1, p: [q[0], q[1], 50] } : { k: n.ink || 0, w: WS[wi], p: q.slice() };
    cur = { id: e.pointerId, s, cx: q[0], cy: q[1], anchor: q, line: false, end: null, ht: 0 };
    armHold();
    if (h) { clearLive(); full(s, lx); }
  };
  cv.onpointermove = e => {
    if (!cur || e.pointerId !== cur.id) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (evs.length ? evs : [e]).forEach(ev => {
      const q = pt(ev);
      if (cur.er) { erase(q); return; }
      if (Math.abs(q[0] - cur.anchor[0]) + Math.abs(q[1] - cur.anchor[1]) > 10) { cur.anchor = q; if (!cur.line) armHold(); }   // تکان واقعی: زمان نگه داشتن از نو
      if (cur.line) cur.end = q; else addPt(q);
    });
    if (cur.line) linePreview(); else if (cur.s && cur.s.h) { clearLive(); full(cur.s, lx); }
  };
  const end = e => {
    if (!cur || (e && e.pointerId != null && e.pointerId !== cur.id)) return;
    clearTimeout(cur.ht);
    if (cur.s) {
      let s = cur.s;
      if (cur.line) s = lineOf(cur);
      clearLive();
      // یک ضربه روی شکل یا متن آن را انتخاب می‌کند؛ کشیدن همچنان خط می‌کشد
      const hitObj = !cur.line && s.p.every((v, i) => i % 3 === 2 || Math.abs(v - s.p[i % 3]) < 10) && O.objAt(s.p);
      if (hitObj) { cur = null; redraw(); O.select(hitObj); return; }
      if (cur.line || s.h) { pg.strokes.push(s); hist.push({ t: 'a', s }); redraw(); }   // ماژیک و خط صاف: با ترتیب لایه‌ها دوباره رسم می‌شود
      else {
        const p = s.p, m = p.length / 3, c = col(s.k); ctx.strokeStyle = c; ctx.lineCap = 'round';
        if (m === 1) dot(ctx, s, c);
        else { ctx.lineWidth = fw(s, p[3 * m - 1]); ctx.beginPath(); ctx.moveTo(cur.cx * sc, cur.cy * sc); ctx.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); ctx.stroke(); }
        pg.strokes.push(s); hist.push({ t: 'a', s });
      }
      lastEnd = Date.now();
    } else if (cur.er.length) hist.push({ t: 'e', items: cur.er });
    cur = null; savePage(n, pg); upd();
    if (relay || maxY() + 300 > H) { relay = false; layout(true); }
  };
  cv.onpointerup = end; cv.onpointercancel = end; cv.onlostpointercapture = end;

  /* نوار ابزار */
  const ico = p => '<svg class="ic" viewBox="0 0 24 24"><path d="' + p + '"/></svg>';
  const B = (svg, label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.setAttribute('aria-label', label); b.innerHTML = svg; b.onclick = fn; tb.appendChild(b); return b; };
  const tools = {};
  [['pen', 'قلم', 'M4 20l1-4L16 5l3 3L8 19z'], ['hl', 'ماژیک هایلایت', 'M4 21h7M14 4l6 6-8 8H8v-4zM11 7l6 6'], ['eraser', 'پاک‌کن', 'M4 15l8-8 6 6-5 5H8zM12 20h8']]
    .forEach(t => {
      tools[t[0]] = B(ico(t[2]), t[1], () => {
        if (t[0] === 'hl') {
          if (tool === 'hl') { hc = (hc + 1) % 4; localStorage.setItem('hlc', hc); hlDot(); }   // دوباره زدن: رنگ بعدی
          else if (!localStorage.getItem('hlh')) { localStorage.setItem('hlh', '1'); say('برای عوض کردن رنگ ماژیک، دوباره روی آن بزن'); }
        }
        setTool(t[0]);
      });
    });
  const cd = document.createElement('i'); cd.className = 'cdot'; tools.hl.appendChild(cd);
  const hlDot = () => tools.hl.style.setProperty('--hlc', colH(hc));
  function setTool(t) { tool = t; Object.keys(tools).forEach(k => tools[k].classList.toggle('on', k === t)); cv.style.touchAction = wrap.style.touchAction = t === 'hand' ? 'pan-y' : 'none'; }
  O = objLayer({ unit: 1, host: stg, list: () => pg.strokes, sc: () => sc, pt: e => pt(e), redraw: () => redraw(), log: e => hist.push(e), save: () => { redraw(); savePage(n, pg); upd(); },
    room: below => wrap.scrollTop + wrap.clientHeight - below > 70, cy: () => (wrap.scrollTop + wrap.clientHeight * .35) / sc });
  const pop = shapeGrid(O.insert);
  tools.shape = B(ico('M4 4h9v9H4zM15 11a5 5 0 1 0 .1 0z'), 'شکل‌ها', () => { O.deselect(); pop.hidden = !pop.hidden; });
  tools.text = B('<b>Aa</b>', 'افزودن متن', () => { pop.hidden = true; O.insert('text'); });
  ['pen', 'hl', 'eraser'].forEach(k => tools[k].addEventListener('click', () => { pop.hidden = true; O.deselect(); }));
  const sp = document.createElement('i'); sp.className = 'sp'; tb.appendChild(sp);
  const wb = B('', 'ضخامت قلم', () => { wi = (wi + 1) % 3; wdot(); });
  const wdot = () => { wb.innerHTML = '<i class="wd" style="width:' + WD[wi] + 'px;height:' + WD[wi] + 'px"></i>'; };
  const ub = B(ico('M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2'), 'برگرداندن', () => {
    const o = hist.pop(); if (!o) return;
    if (o.t === 'x') { O.deselect(); if (o.s) Object.assign(o.s, o.o); else pg.strokes.splice(o.i, 0, o.o); }
    else if (o.t === 'a') { const i = pg.strokes.lastIndexOf(o.s); if (i > -1) pg.strokes.splice(i, 1); }
    else if (o.t === 'e') { for (let k = o.items.length - 1; k >= 0; k--) pg.strokes.splice(o.items[k].i, 0, o.items[k].s); }
    else { o.items.forEach(it => pg.strokes.splice(it.i, 0, it.s)); }
    redraw(); savePage(n, pg); upd();
  });
  let carm; const cb = B(ico('M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12'), 'پاک کردن همه', () => {
    if (!pg.strokes.length) return;
    if (!cb.classList.contains('arm')) { cb.classList.add('arm'); cb.style.color = '#b8453f'; say('برای پاک کردن همه دوباره بزن'); carm = setTimeout(() => { cb.classList.remove('arm'); cb.style.color = ''; }, 3000); return; }
    clearTimeout(carm); cb.classList.remove('arm'); cb.style.color = '';
    hist.push({ t: 'c', items: pg.strokes.map((s, i) => ({ i, s })) }); pg.strokes.length = 0; redraw(); savePage(n, pg); upd();
  });
  function upd() { ub.disabled = !hist.length; }
  wdot(); hlDot(); upd(); setTool('pen');
  const nav = document.createElement('div'); nav.className = 'pgn'; const [pv, nx] = pageNav(); nx.classList.remove('pri'); nav.append(pv, document.createElement('span'), nx);
  tb.append(nav, pop); f.appendChild(tb);
  // دو انگشت: جابه‌جایی صفحه
  let two = null;
  cv.addEventListener('touchstart', e => { if (e.touches.length === 2) { two = e.touches[0].clientY; if (cur) { clearTimeout(cur.ht); cur = null; clearLive(); redraw(); } } });
  cv.addEventListener('touchmove', e => { if (two !== null && e.touches.length === 2) { wrap.scrollTop -= e.touches[0].clientY - two; two = e.touches[0].clientY; } });
  cv.addEventListener('touchend', () => { two = null; });
  return wrap;
}

/* ---------- ضبط صدا و پخش از روی نشانه‌ها ---------- */
const clock = ms => {
  const s = Math.max(0, Math.floor((ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), p2 = x => String(x).padStart(2, '0');
  return fa((h ? h + ':' + p2(m) : p2(m)) + ':' + p2(s % 60));
};
const PLAYF = '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';
const REC = { on: false, paused: false, n: null, rid: '', acc: 0, t0: 0 };
const RC = $('#rec'), AP = $('#ap'), AU = new Audio();
AU.preload = 'metadata';
const recNow = () => REC.on ? REC.acc + (REC.paused ? 0 : Date.now() - REC.t0) : 0;
const icoB = p => '<svg class="ic" viewBox="0 0 24 24"><path d="' + p + '"/></svg>';
function recUi() {
  const n = openId ? byId(openId) : null, meet = !!(n && n.pages.some(p => p.stamp));
  const show = REC.on || (ED.classList.contains('on') && meet && AP.hidden);   // یادداشت جلسه همیشه دکمه‌ی ضبط دارد
  RC.hidden = !show; $('#rcgo').hidden = REC.on; $('#rcon').hidden = !REC.on;
  $('#rdot').classList.toggle('paused', !!REC.paused);
  $('#rcpause').innerHTML = icoB(REC.paused ? 'M8 5l11 7-11 7z' : 'M8 5v14M16 5v14');
  $('#rcpause').setAttribute('aria-label', REC.paused ? 'ادامه' : 'مکث');
  ED.classList.toggle('hasrec', show || !AP.hidden);
  ED.classList.toggle('hasap', !AP.hidden);
  const ob = $('#orec'); if (ob) ob.lastChild.textContent = REC.on ? 'پایان ضبط صدا' : 'ضبط صدا برای این یادداشت';
}
setInterval(() => { if (REC.on) $('#rct').textContent = clock(recNow()); }, 500);

async function recStart() {
  if (REC.on) return;
  const n = openId ? byId(openId) : null; if (!n) return;
  if (!navigator.mediaDevices || !window.MediaRecorder) { say('این مرورگر ضبط صدا را پشتیبانی نمی‌کند'); return; }
  if (!navigator.onLine) { say('برای ذخیره‌ی صدا باید آنلاین باشی'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { say('اجازه‌ی میکروفون داده نشد'); return; }
  const mt = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  let mr;
  try { mr = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 48000 } : { audioBitsPerSecond: 48000 }); }
  catch (e) { stream.getTracks().forEach(t => t.stop()); say('ضبط صدا شروع نشد'); return; }
  const chunks = [];
  mr.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
  Object.assign(REC, { on: true, paused: false, n, rid: newId(), mr, stream, chunks, t0: Date.now(), acc: 0 });
  mr.start(3000);
  if (n._new || n._dirty) push(n);                         // یادداشت باید قبل از آپلود روی سرور باشد
  $('#rct').textContent = clock(0); recUi();
}
function recPause() {
  if (!REC.on) return;
  if (REC.paused) { REC.mr.resume(); REC.t0 = Date.now(); REC.paused = false; }
  else { REC.mr.pause(); REC.acc += Date.now() - REC.t0; REC.paused = true; }
  recUi();
}
function recStop() {
  if (!REC.on) return Promise.resolve();
  const { mr, stream, rid, n, chunks } = REC, dur = recNow();
  REC.on = false; REC.paused = false; recUi();
  return new Promise(res => {
    mr.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const type = (mr.mimeType || 'audio/webm').split(';')[0], blob = new Blob(chunks, { type });
      if (!blob.size) { say('چیزی ضبط نشد'); res(); return; }
      const ex = type.indexOf('mp4') > -1 ? 'm4a' : type.indexOf('ogg') > -1 ? 'ogg' : 'webm';
      const file = new File([blob], 'ضبط صدا ' + fmt('time').replace(':', '-') + '.' + ex, { type });
      say('در حال ذخیره‌ی صدا…');
      let fid = '';
      await addFiles(n, [file], blk => { fid = blk.fid; });
      if (fid) {                                           // نشانه‌هایی که با شناسه‌ی ضبط ساخته شده بودند به فایل واقعی وصل می‌شوند
        n.pages.forEach(p => {
          let hit = false;
          if (p.kind === 'ink') (p.marks || []).forEach(m => { if (m.rid === rid) { m.fid = fid; m.dur = dur; hit = true; } });
          else p.blocks.forEach(b => { if (b.t === 'mark' && b.rid === rid) { b.fid = fid; b.dur = dur; hit = true; } });
          if (hit) p._pd = true;
        });
        save(n); say('صدا ذخیره شد');
      } else {                                             // ضبط نباید از بین برود: روی دستگاه دانلود می‌شود
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        say('ذخیره روی سرور نشد؛ فایل صدا روی دستگاه دانلود شد');
      }
      res();
    };
    try { mr.stop(); } catch (e) { res(); }
  });
}
const recToggle = () => REC.on ? recStop() : recStart();
$('#rcgo').onclick = recStart; $('#rcstop').onclick = recStop; $('#rcpause').onclick = recPause;
$('#rcmark').onclick = () => {
  if (!REC.on) return;
  const n = openId ? byId(openId) : null;
  if (!n || n !== REC.n) { say('نشانه را داخل همان یادداشتی بگذار که ضبط می‌شود'); return; }
  const p = n.pages[pi];
  if (p && p._mark) { p._mark(REC.rid, recNow()); say('نشانه گذاشته شد'); }
};
window.addEventListener('beforeunload', e => { if (REC.on) { e.preventDefault(); e.returnValue = ''; } });

/* پخش: ضربه روی نشانه، صدا را از همان لحظه پخش می‌کند */
const apFmt = () => {
  const d = isFinite(AU.duration) && AU.duration > 0 ? AU.duration * 1000 : (AP._dur || 0), s = $('#aps');
  s.max = Math.max(1, Math.round(d)); s.value = Math.round(AU.currentTime * 1000);
  $('#apt').textContent = clock(AU.currentTime * 1000) + ' / ' + clock(d);
  $('#apb').innerHTML = icoB(AU.paused ? 'M8 5l11 7-11 7z' : 'M8 5v14M16 5v14');
};
['timeupdate', 'play', 'pause', 'durationchange', 'loadedmetadata', 'ended'].forEach(ev => AU.addEventListener(ev, apFmt));
AU.addEventListener('error', () => { if (!AP.hidden) say('پخش صدا ممکن نشد'); });
$('#apb').onclick = () => { if (AU.paused) AU.play().catch(() => {}); else AU.pause(); };
$('#aps').oninput = e => { AU.currentTime = e.target.value / 1000; };
function apClose() { AU.pause(); AP.hidden = true; recUi(); }
$('#apx').onclick = apClose;
$('#apd').onclick = () => { const d = AP._del; apClose(); if (d) d(); };
function playMark(n, m, onDel) {
  if (REC.on) { say('وسط ضبط نمی‌شود صدای قبلی را پخش کرد'); return; }
  if (!m.fid) { say('این ضبط هنوز ذخیره نشده'); return; }
  if (!n.files.some(f => f.id === m.fid)) { say('فایل صدای این نشانه حذف شده'); return; }
  AP.hidden = false; AP._del = onDel; AP._dur = m.dur || 0; $('#apd').hidden = !onDel; recUi();
  const at = Math.max(0, (m.at || 0) / 1000), go = () => { AU.currentTime = at; AU.play().catch(() => {}); };
  if (AU._fid === m.fid && AU.readyState >= 1) { go(); apFmt(); return; }
  AU._fid = m.fid; AU.src = '/api/files/' + m.fid;
  AU.addEventListener('loadedmetadata', function f() {
    AU.removeEventListener('loadedmetadata', f);
    if (AU.duration === Infinity) {                        // webm ضبط‌شده در مرورگر طول ندارد؛ پرش به انتها آن را حساب می‌کند
      AU.addEventListener('timeupdate', function g() { AU.removeEventListener('timeupdate', g); go(); });
      AU.currentTime = 1e101;
    } else go();
  });
  AU.load();
}

/* ---------- خروجی PDF ---------- */
const PDS = $('#pds');
let pdfBusy = false;
const loadScript = src => new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('ماژول PDF بارگذاری نشد؛ اتصال را بررسی کن'));
  document.head.appendChild(s);
});
async function exportPDF(n, only) {
  if (pdfBusy || !n) return; pdfBusy = true; OS.classList.remove('on');
  if (PDS._url) { URL.revokeObjectURL(PDS._url); PDS._url = null; }
  $('#pdst').textContent = 'در حال ساخت PDF…'; $('#pdsave').disabled = true; $('#pdshare').disabled = true; $('#pdshare').hidden = false; PDS.classList.add('on');
  try {
    if (!window.NotesPDF) await loadScript('/pdf.js?v=' + encodeURIComponent(localStorage.getItem('pnver') || '1'));
    const blob = await window.NotesPDF.make(n, {
      only, title: titleOf(n), fa, date: fmt('week'),
      onProgress: (i, t) => { $('#pdst').textContent = 'در حال ساخت PDF… صفحه ' + fa(i) + ' از ' + fa(t); }
    });
    const name = (titleOf(n).replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 60) || 'یادداشت') + (only != null ? ' - صفحه ' + fa(only + 1) : '') + '.pdf';
    const file = new File([blob], name, { type: 'application/pdf' }), url = URL.createObjectURL(blob);
    PDS._url = url;
    $('#pdst').textContent = 'آماده شد · ' + fmtSize(blob.size);
    $('#pdsave').disabled = false;
    $('#pdsave').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
    const can = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    $('#pdshare').hidden = !can; $('#pdshare').disabled = !can;
    $('#pdshare').onclick = () => navigator.share({ files: [file], title: name }).catch(() => {});
  } catch (e) { PDS.classList.remove('on'); say(e.message || 'ساخت PDF ناموفق بود'); }
  pdfBusy = false;
}
$('#opdf1').onclick = () => exportPDF(cn(), pi);
$('#opdfa').onclick = () => exportPDF(cn(), null);
$('#orec').onclick = () => { OS.classList.remove('on'); recToggle(); };

/* ---------- چسباندن عکس از کلیپ‌بورد ---------- */
async function pasteImage(ins) {   // برای گوشی که میان‌بر Ctrl+V ندارد
  const n = curN(); if (!n) return;
  if (!navigator.clipboard || !navigator.clipboard.read) { say('این مرورگر کلیپ‌بورد را نمی‌خواند؛ داخل متن نگه دار و «Paste» را بزن'); return; }
  try {
    const items = await navigator.clipboard.read(), files = [];
    for (const it of items) {
      const t = it.types.find(x => x.indexOf('image/') === 0);
      if (t) files.push(new File([await it.getType(t)], 'عکس چسبانده‌شده.' + (t.split('/')[1] || 'png').replace('jpeg', 'jpg'), { type: t }));
    }
    if (!files.length) { say('عکسی در کلیپ‌بورد نیست'); return; }
    addFiles(n, files, ins);
  } catch (e) { say('اجازه‌ی خواندن کلیپ‌بورد داده نشد'); }
}
document.addEventListener('paste', e => {
  if (!ED.classList.contains('on') || !e.clipboardData || (e.target && e.target.id === 'ti')) return;
  let files = Array.from(e.clipboardData.files || []).filter(f => f.type.indexOf('image/') === 0);
  if (!files.length) files = Array.from(e.clipboardData.items || []).filter(i => i.kind === 'file' && i.type.indexOf('image/') === 0).map(i => i.getAsFile()).filter(Boolean);
  if (!files.length) return;
  e.preventDefault();
  const n = curN(), pg = n && n.pages[pi];
  if (!pg || pg.kind !== 'text') { say('عکس را روی صفحه‌ی متنی بچسبان'); return; }
  addFiles(n, files, pg._insb);
});

/* ---------- پیوست‌ها ---------- */
const ext = f => (f.name.split('.').pop() || '').slice(0, 4).toUpperCase();
const fmtSize = b => b > 1048576 ? fa((b / 1048576).toFixed(1)) + ' مگابایت' : fa(Math.max(1, Math.round(b / 1024))) + ' کیلوبایت';
async function shrink(f) {   // عکس‌های بزرگ گوشی قبل از آپلود کوچک می‌شن
  if (f.type !== 'image/jpeg' || f.size < 1.5 * 1048576) return f;
  try {
    const bm = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const s = Math.min(1, 2048 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
    c.width = Math.round(bm.width * s); c.height = Math.round(bm.height * s);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    return (b && b.size < f.size) ? new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch (e) { return f; }
}
function upload(n, file, onp) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open('POST', '/api/notes/' + n.id + '/files');
    x.upload.onprogress = e => { if (onp && e.lengthComputable) onp(e.loaded / e.total); };
    x.onload = () => {
      if (x.status === 401) { showGate(); rej(new Error('401')); }
      else if (x.status < 300) res(JSON.parse(x.responseText));
      else { let m = ''; try { m = JSON.parse(x.responseText).detail; } catch (e) {} rej(new Error(m || 'خطا ' + x.status)); }
    };
    x.onerror = () => rej(new Error('اتصال برقرار نشد'));
    const fd = new FormData(); fd.append('file', file); x.send(fd);
  });
}
async function addFiles(n, list, onFile) {
  if (!navigator.onLine) { say('برای پیوست کردن فایل اینترنت لازم است'); return; }
  if (n._new || n._dirty) await push(n);                  // یادداشت باید روی سرور وجود داشته باشد
  for (const f0 of list) {
    try {
      const r = await upload(n, await shrink(f0));
      n.files.push(r);
      if (onFile) onFile(mkImg(r));
      persist();
    } catch (e) { if (e.message !== '401') say('پیوست «' + f0.name.slice(0, 18) + '» ناموفق بود: ' + e.message); }
  }
}
/* اسکن QR: متن خواندهشده در محل نشانگر تایپ درج میشود */
const QR = $('#qr'), QRV = $('#qrv');
function closeQR() {
  QR.classList.remove('on');
  if (QRV.srcObject) { QRV.srcObject.getTracks().forEach(t => t.stop()); QRV.srcObject = null; }
}
let qrCanvas = null, qrCtx = null;
function qrCanvasCtx() {
  if (!qrCanvas) { qrCanvas = document.createElement('canvas'); qrCtx = qrCanvas.getContext('2d'); }
  return qrCtx;
}
function qrScanJS(ctx) {
  return new Promise(resolve => {
    const w = QRV.videoWidth, h = QRV.videoHeight;
    if (!w || !h) return resolve(null);
    ctx.canvas.width = w; ctx.canvas.height = h;
    ctx.drawImage(QRV, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    try {
      const code = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
      resolve(code ? code.data : null);
    } catch (e) { resolve(null); }
  });
}
async function openQR(ins) {
  QR.classList.add('on');
  const useBarcodeDetector = 'BarcodeDetector' in window;
  try {
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
    QRV.srcObject = st; await QRV.play();
    const ctx = qrCanvasCtx();
    const scan = async () => {
      if (!QR.classList.contains('on')) return;
      try {
        let txt = null;
        if (useBarcodeDetector) {
          const bd = new BarcodeDetector({ formats: ['qr_code'] });
          const codes = await bd.detect(QRV);
          if (codes.length) txt = codes[0].rawValue;
        } else {
          txt = await qrScanJS(ctx);
        }
        if (txt) { closeQR(); if (ins) ins(txt); return; }
      } catch (e) {}
      requestAnimationFrame(scan);
    };
    scan();
  } catch (e) { say('دسترسی به دوربین داده نشد'); closeQR(); }
}
$('#qrc').onclick = closeQR;

/* نمایشگر پیوست */
const VW = $('#vw'), VS = $('#vs'); let vn = null, vi = 0;
function openView(n, i) { vn = n; vi = i; showView(); VW.classList.add('on'); }
function closeView() { VW.classList.remove('on'); VS.innerHTML = ''; }
function showView() {
  const fl = vn.files[vi]; $('#vt').textContent = fa(vi + 1) + ' از ' + fa(vn.files.length);
  const d = $('#vd'); d.href = '/api/files/' + fl.id; d.setAttribute('download', fl.name);
  $('#vp').hidden = vi === 0; $('#vnx').hidden = vi === vn.files.length - 1;
  VS.classList.remove('z');
  if (fl.mime.indexOf('image/') === 0 && fl.mime !== 'image/svg+xml') VS.innerHTML = '<img alt="" src="/api/files/' + fl.id + '">';
  else if (fl.mime.indexOf('audio/') === 0) VS.innerHTML = '<div class="vcard"><span>' + esc(fl.name) + '</span><audio controls preload="metadata" src="/api/files/' + fl.id + '" style="width:min(320px,80vw)"></audio><small>' + fmtSize(fl.size) + '</small></div>';
  else VS.innerHTML = '<div class="vcard"><b>' + esc(ext(fl)) + '</b><span>' + esc(fl.name) + '</span><small>' + fmtSize(fl.size) + '</small>' +
    (fl.mime === 'application/pdf' ? '<a href="/api/files/' + fl.id + '" target="_blank" rel="noopener">باز کردن</a>' : '') + '</div>';
}
const vgo = d => { const t = vi + d; if (t >= 0 && t < vn.files.length) { vi = t; showView(); } };
$('#vc').onclick = closeView; $('#vp').onclick = () => vgo(-1); $('#vnx').onclick = () => vgo(1);
VS.onclick = e => { if (e.target.tagName === 'IMG') VS.classList.toggle('z'); };
let vx0 = null;
VS.addEventListener('touchstart', e => { vx0 = e.touches[0].clientX; }, { passive: true });
VS.addEventListener('touchend', e => { if (vx0 == null) return; const dx = e.changedTouches[0].clientX - vx0; vx0 = null;
  if (Math.abs(dx) > 60 && !VS.classList.contains('z')) vgo(dx > 0 ? 1 : -1); }, { passive: true });
$('#vx').onclick = async () => {
  const fid = vn.files[vi].id;
  try { await api('/files/' + fid, { method: 'DELETE' }); } catch (e) { say('حذف نشد'); return; }
  vn.files.splice(vi, 1);
  vn.pages.forEach(p => { if (p.kind === 'text') {
    p.blocks = p.blocks.filter(x => (x.t !== 'img' && x.t !== 'mark') || x.fid !== fid);
    if (!p.blocks.length) p.blocks = [mkBlock('text')];
    p._pd = true;
  } else if (p.marks && p.marks.some(m => m.fid === fid)) { p.marks = p.marks.filter(m => m.fid !== fid); p._pd = true; } });
  save(vn); if (ED.classList.contains('on')) refreshSheet();
  if (!vn.files.length) closeView(); else { vi = Math.min(vi, vn.files.length - 1); showView(); }
};

/* ---------- یادآوری ---------- */
const RS = $('#rs');
function fillJDate(ms) {
  const sel = $('#rjd'); if (!sel.dataset.ready) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const f = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'short', year: 'numeric', month: 'long', day: 'numeric' });
    let h = '';
    for (let i = 0; i < 1095; i++) {
      const d = new Date(today.getTime() + i * 864e5);
      const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      h += '<option value="' + iso + '">' + f.format(d) + '</option>';
    }
    sel.innerHTML = h; sel.dataset.ready = '1';
  }
  const d = new Date(ms); const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  sel.value = iso;
  $('#rjt').value = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  syncHiddenDate();
}
function readJDate() {
  const [y, m, d] = $('#rjd').value.split('-').map(Number);
  const [h, mi] = ($('#rjt').value || '00:00').split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, mi || 0).getTime();
}
function syncHiddenDate() { $('#rv').value = readJDate(); }
$('#rjd').onchange = syncHiddenDate; $('#rjt').onchange = syncHiddenDate;
function openRem() {
  const n = byId(order[cur]);
  if (n.remind_at) fillJDate(n.remind_at); else fillJDate(Date.now() + 36e5);
  $('#rr').value = n.repeat || 'none'; RS.classList.add('on');
}
$('#bl').onclick = openRem;
$('#rbd').onclick = () => RS.classList.remove('on');
$('#qk').onclick = e => {
  const m = e.target.closest('button'); if (!m) return;
  let t;
  if (m.dataset.m === 'tom') { t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0); }
  else t = new Date(Date.now() + m.dataset.m * 6e4);
  fillJDate(t.getTime());
};
function setRem(ms, rep) {
  const n = byId(order[cur]); n.remind_at = ms; n.repeat = ms ? rep : 'none'; n.fired = 0; push(n); info(); RS.classList.remove('on');
}
$('#rok').onclick = () => {
  const ms = readJDate();
  if (!ms) { say('زمان یادآوری را انتخاب کن'); return; }
  if (ms < Date.now() && $('#rr').value === 'none') { say('این زمان گذشته است'); return; }
  setRem(ms, $('#rr').value); say('یادآوری تنظیم شد'); pushAfterRem(); };
$('#rx').onclick = () => setRem(null, 'none');

/* ---------- منو، صفحه‌ها و گزینه‌ها ---------- */
const MS = $('#ms'), OS = $('#os'), PGR = $('#pgr'), PGT = $('#pgt');
$$('.rs .bd').forEach(b => b.onclick = () => b.parentNode.classList.remove('on'));
$$('[data-back]').forEach(b => b.onclick = () => b.closest('.pg').classList.remove('on'));
const cn = () => byId(order[cur]);
const REP = { none: '', daily: 'هر روز', weekly: 'هر هفته', monthly: 'هر ماه' };

/* منوی برنامه */
$('#mb').onclick = () => { const up = notes.filter(n => n.remind_at && !n.fired && n.remind_at > Date.now()).length; $('#mremc').textContent = up ? fa(up) : ''; MS.classList.add('on'); };
const TH = ['auto', 'light', 'dark'], THN = { auto: 'خودکار', light: 'روشن', dark: 'تیره' };
let theme = localStorage.getItem('th') || 'auto';
function applyTheme() { if (theme === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', theme); $('#mthv').textContent = THN[theme]; }
applyTheme();
$('#mth').onclick = () => { theme = TH[(TH.indexOf(theme) + 1) % 3]; localStorage.setItem('th', theme); applyTheme(); };
$('#mbio').onclick = async () => {
  MS.classList.remove('on');
  if (bioEnabled) {
    try {
      await api('/bio/credentials', { method: 'DELETE' });
      bioEnabled = false; localStorage.setItem('bio', '0'); updateBioUI(); say('ورود بیومتریک غیرفعال شد');
    } catch (e) { say('غیرفعال‌سازی ناموفق: ' + e.message); }
    return;
  }
  if (!await bioAvailable()) { say('این دستگاه از اثر انگشت یا Face ID پشتیبانی نمی‌کند'); return; }
  await bioRegister();
};
$('#mrem').onclick = () => { MS.classList.remove('on'); renderRP(); PGR.classList.add('on'); };
$('#mtr').onclick = () => { MS.classList.remove('on'); openTrash(); };
$('#mim').onclick = () => $('#fz').click();
$('#fz').onchange = async function () {
  const f = this.files[0]; this.value = ''; if (!f) return; MS.classList.remove('on'); say('در حال بازیابی…');
  try {
    const fd = new FormData(); fd.append('file', f);
    const r = await fetch('/api/import', { method: 'POST', body: fd, credentials: 'same-origin' });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || ('خطا ' + r.status));
    await load(); say(fa(j.imported) + ' یادداشت بازیابی شد');
  } catch (e) { say('بازیابی ناموفق: ' + e.message); }
};

/* صفحه‌ی یادآوری‌ها */
function bucket(ms) { const t = new Date(); t.setHours(0, 0, 0, 0); const d = Math.floor((ms - t.getTime()) / 864e5); return d <= 0 ? 'امروز' : d === 1 ? 'فردا' : d < 7 ? 'این هفته' : 'بعداً'; }
function renderRP() {
  const now = Date.now(), L = notes.filter(n => n.remind_at), isUp = n => !n.fired && n.remind_at > now;
  const up = L.filter(isUp).sort((a, b) => a.remind_at - b.remind_at), past = L.filter(n => !isUp(n)).sort((a, b) => b.remind_at - a.remind_at);
  const row = n => '<li class="row" data-id="' + n.id + '" style="--tab:var(--p' + (n.color || 1) + ')"><i class="tab"></i><div class="mid"><b>' + esc(titleOf(n)) +
    '</b><div class="pv">' + BELL + remLabel(n.remind_at) + (REP[n.repeat] ? ' · ' + REP[n.repeat] : '') + '</div></div><div class="end"><button class="sm" data-a="snz">۱ ساعت بعد</button><button class="sm ok" data-a="done">' + (n.repeat !== 'none' ? 'لغو تکرار' : 'انجام شد') + '</button></div></li>';
  let h = '', last = '';
  up.forEach(n => { const g = bucket(n.remind_at); if (g !== last) { h += '<li class="sec">' + g + '</li>'; last = g; } h += row(n); });
  if (past.length) h += '<li class="sec">گذشته</li>' + past.map(row).join('');
  $('#rpl').innerHTML = h || '<li class="empty">یادآوری فعالی نداری. از زنگ توی هر یادداشت یکی بساز.</li>';
}
$('#rpl').onclick = e => {
  const r = e.target.closest('.row'); if (!r) return; const n = byId(r.dataset.id), a = e.target.closest('[data-a]');
  if (a) { if (a.dataset.a === 'done') { n.remind_at = null; n.repeat = 'none'; } else n.remind_at = Date.now() + 36e5; n.fired = 0; push(n); renderRP(); render(); return; }
  PGR.classList.remove('on'); openEd(n.id);
};

/* سطل زباله */
let trash = [], trDays = 30;
async function openTrash() {
  PGT.classList.add('on'); $('#tpl').innerHTML = '<li class="empty">…</li>';
  try { const r = await api('/trash'); trash = r.notes.map(normNote); trDays = r.days; renderTP(); }
  catch (e) { if (e.message !== '401') $('#tpl').innerHTML = '<li class="empty">برای دیدن سطل زباله اینترنت لازم است</li>'; }
}
function renderTP() {
  const now = Date.now();
  $('#tpl').innerHTML = trash.map(n => { const left = Math.max(0, Math.ceil((n.updated + trDays * 864e5 - now) / 864e5));
    return '<li class="row" data-id="' + n.id + '" style="--tab:var(--p' + (n.color || 1) + ')"><div class="row-main"><i class="tab"></i><div class="mid"><b>' + esc(titleOf(n)) + '</b><div class="pv">' + fa(left) +
      ' روز تا حذف دائمی</div></div><div class="end"><button class="sm ok" data-a="res">بازیابی</button><button class="sm" data-a="del">حذف دائمی</button></div></div></li>'; }).join('') || '<li class="empty">سطل زباله خالی است</li>';
}
$('#tpl').onclick = async e => {
  const r = e.target.closest('.row'), a = e.target.closest('[data-a]'); if (!r || !a) return; const n = trash.find(x => x.id === r.dataset.id);
  if (a.dataset.a === 'res') {
    n.deleted = 0; n._new = false;
    if (await push(n)) { trash = trash.filter(x => x !== n); notes.push(n); renderTP(); render(); say('بازیابی شد'); }
  } else {
    try { await api('/notes/' + n.id + '/purge', { method: 'DELETE' }); trash = trash.filter(x => x !== n); renderTP(); } catch (err) { say('حذف نشد'); }
  }
};
$('#tem').onclick = async () => {
  if (!trash.length) return;
  try { await api('/trash/empty', { method: 'POST' }); trash = []; renderTP(); } catch (e) { say('انجام نشد'); }
};

/* گزینه‌های یادداشت: رنگ، برچسب، کپی، حذف */
function optsDraw(n) {
  n.tags = n.tags || [];
  const all = Array.from(new Set(notes.reduce((a, x) => a.concat(x.tags || []), []))).filter(t => n.tags.indexOf(t) < 0).sort();
  $('#ocp').innerHTML = [1, 2, 3, 4, 5].map(i => '<button class="cb' + (n.color === i ? ' on' : '') + '" data-c="' + i + '" style="--c:var(--p' + i + ')" aria-label="رنگ ' + fa(i) + '"></button>').join('');
  $('#oip').innerHTML = [['k', 'مشکی'], ['b', 'آبی'], ['r', 'قرمز']].map((c, i) => '<button class="cb' + ((n.ink || 0) === i ? ' on' : '') + '" data-ink="' + i + '" style="--c:var(--pen-' + c[0] + ')" aria-label="رنگ قلم ' + c[1] + '"></button>').join('');
  const ol = $('#olive'); ol.classList.toggle('on', !!n.live); ol.setAttribute('aria-pressed', n.live ? 'true' : 'false');
  $('#olivev').textContent = n.live ? 'روشن' : 'خاموش';
  $('#otg').innerHTML = n.tags.map(t => '<button class="ft on" data-t="' + esc(t) + '">' + esc(t) + ' ×</button>').join('');
  $('#osg').innerHTML = all.map(t => '<button class="ft" data-s="' + esc(t) + '">+ ' + esc(t) + '</button>').join('');
  const pg = n.pages[pi];
  $('#oclr').hidden = !(pg && pg.kind === 'text' && pg.blocks.some(b => b.t === 'list' && (b.kind || 'check') === 'check'));
  recUi();
  $('#odp').hidden = n.pages.length < 2;
}
$('#mo').onclick = () => { const n = cn(); optsDraw(n); $('#odel').textContent = 'انتقال به سطل زباله'; $('#odp').textContent = 'حذف این صفحه'; OS.classList.add('on'); };
$('#ocp').onclick = e => { const b = e.target.closest('.cb'); if (!b) return; const n = cn(); n.color = +b.dataset.c; push(n); optsDraw(n); };
$('#oip').onclick = e => { const b = e.target.closest('.cb'); if (!b) return; const n = cn(); n.ink = +b.dataset.ink; push(n); pages.querySelectorAll('.front').forEach(f => f.dataset.ink = n.ink); optsDraw(n); };
$('#olive').onclick = () => { const n = cn(); n.live = n.live ? 0 : 1; push(n); optsDraw(n); info(); say(n.live ? 'لایو روشن شد' : 'لایو خاموش شد'); };
$('#otg').onclick = e => { const b = e.target.closest('.ft'); if (!b) return; const n = cn(); n.tags = n.tags.filter(t => t !== b.dataset.t); push(n); optsDraw(n); };
$('#osg').onclick = e => { const b = e.target.closest('.ft'); if (!b) return; const n = cn(); if (n.tags.length < 12) { n.tags.push(b.dataset.s); push(n); optsDraw(n); } };
$('#oti').onkeydown = e => {
  if (e.key !== 'Enter') return; e.preventDefault();
  const t = e.target.value.trim().slice(0, 30), n = cn(); n.tags = n.tags || [];
  if (t && n.tags.indexOf(t) < 0 && n.tags.length < 12) { n.tags.push(t); push(n); optsDraw(n); } e.target.value = '';
};
$('#ocopy').onclick = async () => {
  const n = cn(), out = [titleOf(n)];
  n.pages.forEach((p, i) => {
    if (n.pages.length > 1) out.push('— صفحه ' + fa(i + 1) + ' —');
    if (p.kind === 'text') p.blocks.forEach(b => out.push(b.t === 'list' ? b.items.map((it, i) => (b.kind === 'bullet' ? '• ' : b.kind === 'number' ? (i + 1) + '. ' : (it.done ? '[x] ' : '[ ] ')) + it.text).join('\n') : b.t === 'img' ? '[عکس: ' + (b.name || '') + ']' : b.t === 'mark' ? '' : b.t === 'draw' ? '[نقاشی]' : b.v));
  });
  try { await navigator.clipboard.writeText(out.filter(x => String(x).trim()).join('\n\n')); say('متن کپی شد'); } catch (e) { say('کپی نشد'); } OS.classList.remove('on');
};
$('#oclr').onclick = () => {
  const n = cn(), pg = n.pages[pi]; pg.blocks.forEach(b => { if (b.t === 'list' && (b.kind || 'check') === 'check') b.items = b.items.filter(i => !i.done); });
  savePage(n, pg); pg._redraw && pg._redraw(); OS.classList.remove('on'); say('موارد انجام‌شده حذف شد');
};
$('#oap').onclick = () => addPageAfter('text'); $('#oai').onclick = () => addPageAfter('ink');
$('#odp').onclick = () => { OS.classList.remove('on'); delPage(); };
$('#odel').onclick = () => { OS.classList.remove('on'); delCurrent(); };

/* ---------- ورود و قفل ---------- */
const gate = $('#gate');
function showGate(msg) { if (REC.on) recStop(); apClose(); ED.classList.remove('on'); $$('.rs,.pg,.vw').forEach(x => x.classList.remove('on')); gate.classList.add('on');
  $('#ge').textContent = msg || ''; $('#go').disabled = false; setTimeout(() => $('#pw').focus(), 100); }
$('#lf').onsubmit = async e => {
  e.preventDefault(); const go = $('#go'); go.disabled = true; $('#ge').textContent = '';
  try {
    await api('/login', { method: 'POST', json: { password: $('#pw').value } });
    $('#pw').value = ''; await load(); gate.classList.remove('on'); quietPush(); openFromHash();
  } catch (err) { $('#ge').textContent = err.message; }
  go.disabled = false;
};
$('#bio').onclick = async e => {
  e.preventDefault();
  try {
    const ok = await bioAuth();
    if (ok) { await load(); gate.classList.remove('on'); quietPush(); openFromHash(); }
    else say('احراز هویت بیومتریک انجام نشد');
  } catch (err) { $('#ge').textContent = err.message; }
};
async function lock() {
  await flushAll();
  try { await api('/logout', { method: 'POST' }); } catch (e) {}
  Object.keys(timers).forEach(k => clearTimeout(timers[k])); clearTimeout(pt);
  notes = []; pendDel = []; since = 0; openId = null; kvDel('nc').catch(() => {}); try { caches.delete('notes-thumbs'); } catch (e) {} $('#list').innerHTML = ''; showGate();
}
$$('[data-lock]').forEach(b => b.onclick = lock);
$('#opin').onclick = () => { $('#ep').click(); OS.classList.remove('on'); };
$('#orem').onclick = () => { OS.classList.remove('on'); $('#bl').click(); };
$('#done').onpointerdown = e => e.preventDefault();
$('#done').onclick = () => document.activeElement.blur();
const typing = () => ED.classList.toggle('typing', !!document.activeElement.matches('#pages textarea, #pages input'));
document.addEventListener('focusin', typing); document.addEventListener('focusout', () => setTimeout(typing, 50));

/* ---------- نوتیفیکیشن ---------- */
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
async function ensurePush(ask) {
  if (isIOS && !standalone) return 'ios';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  let perm = Notification.permission;
  if (perm === 'default' && ask) perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'default';
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const k = await api('/push/key'); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(k.key) }); }
    await api('/push/subscribe', { method: 'POST', json: sub.toJSON() });
    return 'ok';
  } catch (e) { return 'error'; }
}
const pushMsg = {
  ios: 'روی آیفون اول دفترچه را به Home Screen اضافه کن (Share ← Add to Home Screen) و از آیکونش باز کن.',
  unsupported: 'این مرورگر نوتیفیکیشن را پشتیبانی نمی‌کند.',
  denied: 'نوتیفیکیشن برای این سایت بسته است؛ از تنظیمات مرورگر بازش کن.',
  error: 'ثبت نوتیفیکیشن ناموفق بود (HTTPS و سرور را چک کن).' };
let warned = false;
async function pushAfterRem() { const r = await ensurePush(true); if (r !== 'ok' && pushMsg[r] && !warned) { warned = true; say(pushMsg[r]); } }
const quietPush = () => ensurePush(false);
$('#tst').onclick = async () => {
  const r = await ensurePush(true);
  if (r !== 'ok') { say(pushMsg[r] || 'اجازه‌ی نوتیفیکیشن داده نشد'); return; }
  try { await api('/push/test', { method: 'POST' }); say('نوتیف آزمایشی فرستاده شد'); } catch (e) { say('ارسال نشد'); }
};
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => {
    if (!e.data) return;
    if (e.data.type === 'update') hardRefresh();
    else if (e.data.type === 'open' && byId(e.data.id)) openEd(e.data.id);
  });
}

/* دکمهٔ back گوشی: اول پنجرهها و ویرایشگر را میبندد، کاربر را از اپ بیرون نمیکند */
try { history.scrollRestoration = 'manual'; } catch (e) {}
history.pushState({ pn: 1 }, '', location.href);
function closeTopForBack(keepEd) {
  const v = $('#vw'); if (v.classList.contains('on')) { closeView(); return true; }
  const q = $('#qr'); if (q && q.classList.contains('on')) { closeQR(); return true; }
  const on = $('.rs.on') || $('.pg.on');
  if (on) { on.classList.remove('on'); return true; }
  if (!keepEd && ED.classList.contains('on')) { closeEd(); return true; }
  return false;
}
window.addEventListener('popstate', () => {
  if (!closeTopForBack()) history.pushState({ pn: 1 }, '', location.href);
});

/* ---------- حالت دسکتاپ و تبلت افقی: دو ستون (فهرست + پنل کار) ---------- */
const root = document.documentElement, SP = $('#split');
const clampLW = w => Math.max(260, Math.min(w, 560, Math.floor(innerWidth * 0.5)));
let lw0 = clampLW(+localStorage.getItem('lw') || 360);
const setLW = w => { lw0 = clampLW(w); root.style.setProperty('--lw', lw0 + 'px'); };
setLW(lw0);
const isRTL = () => getComputedStyle(root).direction === 'rtl';
SP.onpointerdown = e => { e.preventDefault(); SP.setPointerCapture(e.pointerId); SP.classList.add('drag'); root.classList.add('resizing'); };
SP.onpointermove = e => { if (SP.hasPointerCapture(e.pointerId)) setLW(isRTL() ? innerWidth - e.clientX : e.clientX); };
const spEnd = e => { try { SP.releasePointerCapture(e.pointerId); } catch (x) {} SP.classList.remove('drag'); root.classList.remove('resizing'); localStorage.setItem('lw', lw0); };
SP.onpointerup = spEnd; SP.onpointercancel = spEnd;
SP.ondblclick = () => { setLW(360); localStorage.setItem('lw', 360); };
SP.onkeydown = e => {
  const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; if (!d) return; e.preventDefault();
  setLW(lw0 + 20 * d * (isRTL() ? 1 : -1)); localStorage.setItem('lw', lw0);
};
window.addEventListener('resize', () => setLW(lw0));
$('#edempty-new').onclick = () => { const n = newNote('text'); render(); openEd(n.id); };
// ماوس: دکمه‌ی راست روی ردیف، همان گزینه‌های کشیدن انگشتی (قفل/حذف) را نشان می‌دهد
$('#list').addEventListener('contextmenu', e => {
  const row = e.target.closest('.row'); if (!row || !isWide()) return;
  e.preventDefault(); $$('.row.swipe-open').forEach(r => r.classList.remove('swipe-open')); row.classList.add('swipe-open');
});
document.addEventListener('keydown', e => {
  if ($('#gate').classList.contains('on')) return;
  if (e.key === 'Escape') { if (closeTopForBack(true)) e.preventDefault(); return; }
  if (!e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'KeyN') { e.preventDefault(); fw.classList.remove('open'); const n = newNote('text'); render(); openEd(n.id); }       // Alt+N: یادداشت جدید
  else if (e.code === 'KeyF') { e.preventDefault(); const b = $('#bar'); if (!b.classList.contains('s')) $('#sb').click(); else $('#q').focus(); }   // Alt+F: جستجو
});

/* ---------- شروع ---------- */
function openFromHash() {
  const h = location.hash.slice(1); if (!h) return;
  history.replaceState(null, '', location.pathname);
  if (h === 'share') { handleShare(); return; }
  if (h === 'new') { newText(); return; }
  if (byId(h)) openEd(h);
}
async function handleShare() {   // متن، لینک یا فایلی که از برنامه‌ی دیگری به دفترچه فرستاده شده
  try {
    const c = await caches.open('notes-share'), m = await c.match('/__share/meta'); if (!m) return;
    const meta = await m.json(), n = newNote('text');
    n.title = meta.title || ''; n.pages[0].blocks[0].v = [meta.text, meta.url].filter(Boolean).join('\n'); n.pages[0]._pd = true;
    render(); await push(n); openEd(n.id);
    const fl = [];
    for (const k of meta.files || []) { const r = await c.match(k); if (r) { const b = await r.blob(); fl.push(new File([b], decodeURIComponent(r.headers.get('X-Name') || 'file'), { type: b.type })); } }
    if (fl.length) await addFiles(n, fl);
    await caches.delete('notes-share'); say('به دفترچه اضافه شد');
  } catch (e) { say('دریافت از برنامه‌ی دیگر ناموفق بود'); }
}
(async () => {
  showVersion(localStorage.getItem('pnver')); loadVersion();
  localStorage.removeItem('nc');   // کش نسخه‌ی قبلی (قبل از صفحه و بلوک)
  try { await bioCheck(); } catch (e) { console.warn('بررسی وضعیت بیومتریک ناموفق بود', e); }
  const c = await loadCache();
  if (c) { notes = c.notes.map(normNote); since = c.since || 0; pendDel = c.del || []; render(); gate.classList.remove('on'); }
  try {
    await api('/me');
    if (c) await sync(); else await load();
    gate.classList.remove('on'); quietPush(); openFromHash();
  } catch (e) {
    if (e.message === '401') return;                       // صفحه‌ی ورود نشان داده شده
    if (c) { say('آفلاین؛ نسخه‌ی ذخیره‌شده نمایش داده می‌شود'); openFromHash(); }
    else showGate('اتصال به سرور برقرار نشد');
  }
})();

/* ---------- نقاشی وسط متن ---------- */
let drawOpen = '';
const boxHist = new WeakMap();
const HALF = 22;
function paintDraw(g, blk, k, ink) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = g.lineJoin = 'round';
  for (const s of blk.strokes) {
    g.globalAlpha = s.m ? .4 : 1; g.strokeStyle = s.c || ink; g.lineWidth = s.w; g.beginPath();
    s.p.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    if (s.p.length === 1) g.lineTo(s.p[0][0] + .1, s.p[0][1]);
    g.stroke();
  }
  g.globalAlpha = 1;
  (blk.objs || []).forEach(o => drawObj(g, o, 1, ink));
}
window.paintDraw = paintDraw;
function drawEl(blk, commit, remove) {
  const el = document.createElement('div'); el.className = 'dw';
  const cv = document.createElement('canvas'), rl = document.createElement('div'), bar = document.createElement('div');
  rl.className = 'rl'; rl.innerHTML = '<span></span>'; rl.hidden = true; bar.className = 'dwbar'; el.append(cv, rl);
  let tool = 'pen', color = '', k = 1, cur = null, snap = null;
  const R = { x: 180, y: blk.h / 2, a: 0 };
  blk.objs = blk.objs || [];
  if (!boxHist.has(blk)) boxHist.set(blk, []);
  const hist = boxHist.get(blk);
  const paint = () => { paintDraw(cv.getContext('2d'), blk, k * devicePixelRatio, getComputedStyle(cv).color); if (O) O.place(); };
  const place = () => { rl.style.left = R.x * k + 'px'; rl.style.top = R.y * k + 'px'; const deg = R.a * 180 / Math.PI; rl.style.transform = 'translate(-50%,-50%) rotate(' + deg + 'deg)'; rl.firstChild.textContent = fa(Math.round(((deg % 180) + 180) % 180)) + '°'; };
  el._fit = () => {
    if (!el.clientWidth) return; k = el.clientWidth / 360; const H = Math.ceil(blk.h * k / 38) * 38; el.style.height = H + 'px';
    cv.width = el.clientWidth * devicePixelRatio; cv.height = H * devicePixelRatio; paint(); place();
  };
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
  const dist = p => -Math.sin(R.a) * (p[0] - R.x) + Math.cos(R.a) * (p[1] - R.y);
  const fix = p => { if (snap !== null) { const d = dist(p) - snap; p = [p[0] + Math.sin(R.a) * d, p[1] - Math.cos(R.a) * d]; } return p.map(v => Math.round(v * 10) / 10); };
  const nearLine = (st, p) => st.p.some((q, i) => { const o = st.p[i + 1] || q, dx = o[0] - q[0], dy = o[1] - q[1], t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy) < 9; });
  const erase = p => { let hitAny = false; for (const [l, test] of [[blk.strokes, x => nearLine(x, p)], [blk.objs, x => inObj(x, p, 4)]]) for (let i = l.length - 1; i >= 0; i--) if (test(l[i])) { hist.push({ t: 'x', i, o: l[i], s: null, l }); l.splice(i, 1); hitAny = true; } if (hitAny) paint(); };
  cv.onpointerdown = e => {
    if (!el.classList.contains('on')) { drawOpen = blk.id; open(); return; }
    if (!e.isPrimary) return; if (O.sel) { e.preventDefault(); O.deselect(); return; } cv.setPointerCapture(e.pointerId);
    const p = at(e); if (tool === 'era') { cur = 1; erase(p); return; }
    const d = dist(p); snap = !rl.hidden && Math.abs(d) < HALF / k + 20 ? Math.sign(d) * (HALF / k + 1) : null;
    cur = { c: color, w: tool === 'mark' ? 14 : 2.4, m: tool === 'mark' ? 1 : 0, p: [fix(p)] }; blk.strokes.push(cur); hist.push({ t: 'a', s: cur, l: blk.strokes }); paint();
  };
  cv.onpointermove = e => { if (!cur || !e.isPrimary) return; if (tool === 'era') return erase(at(e)); cur.p.push(fix(at(e))); paint(); };
  cv.onpointerup = cv.onpointercancel = () => {
    if (!cur) return;
    // یک ضربه روی شکل آن را انتخاب می‌کند
    const hit = cur !== 1 && cur.p.every(q => Math.hypot(q[0] - cur.p[0][0], q[1] - cur.p[0][1]) < 4) && [...blk.objs].reverse().find(o => inObj(o, cur.p[0], 3));
    if (hit) { blk.strokes.pop(); hist.pop(); cur = null; paint(); O.select(hit); return; }
    cur = null; commit();
  };
  const touch = new Map();
  rl.onpointerdown = e => { rl.setPointerCapture(e.pointerId); touch.set(e.pointerId, at(e)); };
  rl.onpointermove = e => {
    const old = touch.get(e.pointerId); if (!old) return; const p = at(e);
    if (touch.size === 1) { R.x += p[0] - old[0]; R.y += p[1] - old[1]; }
    else { const o = [...touch].find(t => t[0] !== e.pointerId)[1]; R.raw = (R.raw ?? R.a) + Math.atan2(p[1] - o[1], p[0] - o[0]) - Math.atan2(old[1] - o[1], old[0] - o[0]); const q = Math.PI / 4, near = Math.round(R.raw / q) * q; R.a = Math.abs(R.raw - near) < .06 ? near : R.raw; }
    touch.set(e.pointerId, p); place();
  };
  rl.onpointerup = rl.onpointercancel = e => touch.delete(e.pointerId);
  rl.onwheel = e => { e.preventDefault(); R.a += Math.sign(e.deltaY) * Math.PI / 36; R.raw = R.a; place(); };
  ['pointerdown', 'touchstart', 'touchmove'].forEach(ev => el.addEventListener(ev, e => { if (el.classList.contains('on')) e.stopPropagation(); }, { passive: true }));
  const btn = (label, icon, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = icon ? ico(icon) : ''; b.title = label; b.setAttribute('aria-label', label); if (cls) b.className = cls; b.onclick = () => fn(b); bar.appendChild(b); return b; };
  const pal = document.createElement('div'); pal.className = 'pal'; pal.hidden = true;
  [['قلم', 'pen', 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3'], ['ماژیک', 'mark', 'M9 11l7-7 4 4-7 7zM9 11l-2 5 1 1 5-2M7 16l-3 3h5l1-2M12 21h9'], ['پاک‌کن', 'era', 'M3 16L13 6l6 6-8 8H7zM8 11l6 6M11 20h10']].forEach((t, i) =>
    btn(t[0], t[2], b => { tool = t[1]; pal.hidden = true; bar.querySelectorAll('.t').forEach(x => x.classList.toggle('on', x === b)); }, 't' + (i ? '' : ' on')));
  btn('خط‌کش', 'M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2', b => { rl.hidden = !rl.hidden; b.classList.toggle('on', !rl.hidden); pal.hidden = true; place(); });
  const sw = document.createElement('i'); sw.style.background = 'var(--pen)';
  btn('رنگ', '', () => { pal.hidden = !pal.hidden; }).appendChild(sw);
  const choose = c => { color = c; sw.style.background = c || 'var(--pen)'; pal.hidden = true; };
  ['', '#6b7280', '#a16207', '#d6403a', '#ea580c', '#e0a100', '#65a30d', '#15803d', '#0d9488', '#0891b2', '#2f6bd8', '#4338ca', '#7c3aed', '#c026d3', '#db2777'].forEach(c => {
    const x = document.createElement('button'); x.type = 'button'; x.style.background = c || 'var(--pen)'; x.setAttribute('aria-label', 'رنگ ' + (c || 'اصلی')); x.onclick = () => choose(c); pal.appendChild(x); });
  const own = document.createElement('input'); own.type = 'color'; own.title = 'رنگ دلخواه'; own.onchange = () => choose(own.value); pal.appendChild(own); bar.appendChild(pal);
  const O = objLayer({ unit: .36, host: el, list: () => blk.objs, sc: () => k, pt: e => at(e), redraw: () => paint(), log: e => hist.push(e), save: () => { paint(); commit(); },
    room: below => el.getBoundingClientRect().top + below + 120 < innerHeight, cy: () => blk.h / 2 });
  const shp = shapeGrid(O.insert);
  btn('شکل‌ها', 'M4 4h9v9H4zM15 11a5 5 0 1 0 .1 0z', () => { O.deselect(); pal.hidden = true; shp.hidden = !shp.hidden; });
  btn('افزودن متن', '', () => { pal.hidden = shp.hidden = true; O.insert('text'); }).innerHTML = '<b>Aa</b>';
  bar.appendChild(shp); bar.addEventListener('click', e => { if (!e.target.closest('[aria-label="شکل‌ها"], .shp')) shp.hidden = true; });
  btn('برگشت', 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6', () => {
    O.deselect(); const e = hist.pop(); if (!e) return;
    if (e.t === 'a') { const i = e.l.indexOf(e.s); if (i > -1) e.l.splice(i, 1); } else if (e.s) Object.assign(e.s, e.o); else e.l.splice(e.i, 0, e.o);
    paint(); commit();
  });
  btn('حذف نقاشی', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', b => { if (b.classList.contains('arm')) { close(); return remove(); } b.classList.add('arm'); setTimeout(() => b.classList.remove('arm'), 2500); });
  btn('تمام', 'M5 12l5 5 9-10', () => close(), 'ok');
  [...bar.querySelectorAll(':scope > button')].forEach((x, i) => x.style.setProperty('--i', i));
  const rz = document.createElement('div'); rz.className = 'rz'; rz.setAttribute('aria-label', 'تغییر اندازه'); el.appendChild(rz);
  let grab = null;
  rz.onpointerdown = e => { e.preventDefault(); rz.setPointerCapture(e.pointerId); grab = { y: e.clientY, h: blk.h, min: Math.max(76, ...blk.strokes.flatMap(s => s.p.map(p => p[1] + 8)), ...blk.objs.flatMap(o => o.p.filter((v, i) => i % 3 === 1).map(y => y + 8))) }; };
  rz.onpointermove = e => { if (!grab) return; blk.h = Math.round(Math.max(grab.min, grab.h + (e.clientY - grab.y) / k)); el._fit(); };
  rz.onpointerup = rz.onpointercancel = () => { if (grab) { grab = null; commit(); } };
  // نوار قلم جای تولبار اصلی می‌نشیند و با بسته شدن، تولبار برمی‌گردد
  let host = null, gone = 0;
  function open() {
    $$('.dw.on').forEach(x => x !== el && x.close()); document.activeElement.blur();
    host = el.closest('.pgb').parentElement; clearTimeout(gone); drawOpen = blk.id; el.classList.add('on');
    host.querySelectorAll(':scope > .dwbar').forEach(x => x !== bar && x.remove());
    const tb = host.querySelector(':scope > .tbar'); if (tb) bar.style.height = tb.offsetHeight + 'px', bar.style.paddingBottom = getComputedStyle(tb).paddingBottom;
    host.appendChild(bar); void bar.offsetWidth; bar.classList.add('in'); host.classList.add('drawing');
  }
  function close() {
    O.deselect(); shp.hidden = true; drawOpen = ''; el.classList.remove('on'); rl.hidden = pal.hidden = true; bar.querySelector('[aria-label="خط‌کش"]').classList.remove('on');
    bar.classList.remove('in'); if (host) host.classList.remove('drawing'); gone = setTimeout(() => bar.remove(), 340);
  }
  el.close = close; el.bar = bar;
  requestAnimationFrame(() => { if (drawOpen === blk.id && el.isConnected) open(); });
  requestAnimationFrame(el._fit);
  return el;
}

/* آیفون: بدون این، سافاری گاهی لمس را وسط خط برای اسکرول یا انتخاب می‌گیرد و خط قطع می‌شود */
['touchstart', 'touchmove'].forEach(ev => document.addEventListener(ev, e => {
  if (e.cancelable && e.target.closest && e.target.closest('.dw.on canvas, .dw.on .rl, .rz, .skc, .sel')) e.preventDefault();
}, { passive: false, capture: true }));

/* لمس یا کلیک بیرون از کادر، نقاشی را می‌بندد (اسکرول کردن آن را نمی‌بندد) */
let drawDown = null;
document.addEventListener('pointerdown', e => { drawDown = e.target; }, true);
document.addEventListener('click', e => {
  const t = drawDown || e.target; drawDown = null;
  $$('.dw.on').forEach(el => { if (!el.contains(t) && !el.bar.contains(t)) el.close(); });
}, true);

/* شکل‌ها و متنِ قابل انتخاب (صفحه‌ی قلم و کادر نقاشی) */
function objLayer(env) {
  const U = env.unit, ico = p => '<svg class="ic" viewBox="0 0 24 24"><path d="' + p + '"/></svg>';
  let sel = null, box = null, fb = null, fp = null, lastTap = 0;
  const clone = o => JSON.parse(JSON.stringify(o));
  const keep = (o, before) => { env.log({ l: env.list(), t: 'x', i: env.list().indexOf(o), o: before, s: o }); env.save(); };
  const change = fn => { const b = clone(sel); fn(sel); objBounds(sel); keep(sel, b); };
  const objAt = q => [...env.list()].reverse().find(s => s.o && inObj(s, q, 8));
  function deselect() { const ta = env.host.querySelector('.inkta'); if (ta) ta.blur(); if (box) box.remove(); if (fb) fb.remove(); sel = box = fb = fp = null; }
  function select(o) {
    deselect(); sel = o; box = document.createElement('div'); box.className = 'sel'; fb = document.createElement('div'); fb.className = 'ofb';
    [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], 'r'].forEach(h => {
      const d = document.createElement('i'); if (h === 'r') d.className = 'rot'; else d.style.cssText = 'left:' + (h[0] + 1) * 50 + '%;top:' + (h[1] + 1) * 50 + '%';
      d.onpointerdown = e => drag(e, h); box.appendChild(d); });
    box.onpointerdown = e => drag(e, null);
    const act = (label, html, fn) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', label); b.innerHTML = html; b.onclick = () => fn(b); fb.appendChild(b); return b; };
    act('رنگ داخل', '<i class="sw" style="background:' + (o.f || 'transparent') + '"></i>', () => panel('f', c => colors('f', c)));
    act('رنگ خط دور', '<i class="sw ring" style="border-color:' + (o.s || 'var(--line)') + '"></i>', () => panel('s', c => colors('s', c)));
    act('تنظیمات متن', '<b>Aa</b>', () => panel('t', textPanel));
    act('شفافیت', ico('M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16zM12 4v16M12 8h6M12 12h8M12 16h6'), () => panel('a', c => {
      const r = document.createElement('input'); r.type = 'range'; r.min = 10; r.max = 100; r.value = sel.a * 100; let b;
      r.oninput = () => { b = b || clone(sel); sel.a = r.value / 100; env.redraw(); }; r.onchange = () => { keep(sel, b); b = null; }; c.appendChild(r); }));
    act('کپی', ico('M8 8h11v11H8zM5 15V5h10M13.5 11v5M11 13.5h5'), () => { const c = clone(sel); c.x += 30 * U; c.y += 30 * U; objBounds(c); add(c); });
    act('حذف', ico('M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12'), () => { const o2 = sel, i = env.list().indexOf(o2); env.list().splice(i, 1); env.log({ l: env.list(), t: 'x', i, o: o2, s: null }); deselect(); env.save(); }).className = 'del';
    env.host.append(box, fb); place();
  }
  function place() {
    if (!sel) return; const o = sel;
    box.style.cssText = 'left:' + o.x * env.sc() + 'px;top:' + o.y * env.sc() + 'px;width:' + o.w * env.sc() + 'px;height:' + o.h * env.sc() + 'px;transform:rotate(' + o.r + 'rad)';
    const ys = []; for (let i = 1; i < o.p.length; i += 3) ys.push(o.p[i] * env.sc());
    const below = Math.max(...ys) + 18, room = env.room(below);
    fb.style.top = (room ? below : Math.max(4, Math.min(...ys) - 100)) + 'px';
    fb.style.left = Math.max(6, Math.min(env.host.clientWidth - fb.offsetWidth - 6, (o.x + o.w / 2) * env.sc() - fb.offsetWidth / 2)) + 'px';
  }
  function panel(id, fill) {
    const open = fp && fp.dataset.id === id; if (fp) fp.remove(); fp = null; if (open) return;
    fp = document.createElement('div'); fp.className = 'ofp'; fp.dataset.id = id; fill(fp); fb.appendChild(fp);
  }
  function colors(key, c) {
    const set = v => { change(o => o[key] = v); select(sel); };
    ['#ffffff', '#c0c0c0', '#000000', '#6ee3cf', '#ea549d', '#7b2cf5', '#e94d3d', '#ef8c00', '#f6cd46', '#65c366', '#5ac4f6', '#2a60f4'].forEach(v => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'co'; b.style.background = v; b.setAttribute('aria-label', 'رنگ ' + v); b.onclick = () => set(v); c.appendChild(b); });
    const no = document.createElement('button'); no.type = 'button'; no.className = 'no'; no.textContent = key === 'f' ? 'بدون رنگ' : key === 's' ? 'بدون خط' : 'پیش‌فرض'; no.onclick = () => set('');
    const own = document.createElement('input'); own.type = 'color'; own.onchange = () => set(own.value); c.append(no, own);
  }
  function textPanel(c) {
    const b = (label, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'no'; x.textContent = label; x.onclick = () => { fn(); place(); }; c.appendChild(x); };
    b('ویرایش', () => editObj());
    b('ریزتر', () => change(o => o.fs = Math.max(24 * U, o.fs - 6 * U)));
    b('درشت‌تر', () => change(o => o.fs = Math.min(140 * U, o.fs + 6 * U)));
    b('ضخیم', () => change(o => o.bd = o.bd ? 0 : 1));
    b('چینش', () => change(o => o.al = ({ center: 'right', right: 'left', left: 'center' })[o.al]));
    b('رنگ متن', () => { c.textContent = ''; colors('tc', c); });
  }
  function drag(e, h) {
    e.preventDefault(); e.stopPropagation(); const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    const o = sel, b = clone(o), a = env.pt(e), cx = b.x + b.w / 2, cy = b.y + b.h / 2, cos = Math.cos(b.r), sin = Math.sin(b.r); let moved = false;
    el.onpointermove = ev => {
      const q = env.pt(ev); if (!moved && Math.hypot(q[0] - a[0], q[1] - a[1]) < 8 * U) return; moved = true;
      if (!h) { o.x = b.x + q[0] - a[0]; o.y = b.y + q[1] - a[1]; }
      else if (h === 'r') { const t = Math.atan2(q[1] - cy, q[0] - cx) + Math.PI / 2, s = Math.PI / 4, near = Math.round(t / s) * s; o.r = Math.abs(t - near) < .07 ? near : t; }
      else {
        const lx = (q[0] - cx) * cos + (q[1] - cy) * sin, ly = -(q[0] - cx) * sin + (q[1] - cy) * cos, ax = -h[0] * b.w / 2, ay = -h[1] * b.h / 2;
        let w = h[0] ? Math.max(30 * U, (lx - ax) * h[0]) : b.w, ht = h[1] ? Math.max(30 * U, (ly - ay) * h[1]) : b.h;
        if (h[0] && h[1]) { const k = Math.max(30 * U / Math.min(b.w, b.h), ((lx - ax) * h[0] * b.w + (ly - ay) * h[1] * b.h) / (b.w * b.w + b.h * b.h)); w = b.w * k; ht = b.h * k; if (o.o === 'text') o.fs = b.fs * k; }
        const mx = h[0] ? ax + h[0] * w / 2 : 0, my = h[1] ? ay + h[1] * ht / 2 : 0;
        o.w = w; o.h = ht; o.x = cx + mx * cos - my * sin - w / 2; o.y = cy + mx * sin + my * cos - ht / 2;
      }
      objBounds(o); env.redraw();
    };
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      if (moved) return keep(o, b);
      if (!h && Date.now() - lastTap < 400) editObj(); lastTap = Date.now();
    };
  }
  function editObj() {
    const o = sel; if (!o || env.host.querySelector('.inkta')) return;
    const b = clone(o), ta = document.createElement('textarea'); ta.className = 'inkta'; ta.dir = 'auto'; ta.value = o.t;
    ta.style.cssText = 'left:' + o.x * env.sc() + 'px;top:' + o.y * env.sc() + 'px;width:' + o.w * env.sc() + 'px;height:' + Math.max(48, o.h * env.sc()) + 'px;transform:rotate(' + o.r + 'rad);text-align:' + o.al;
    o.t = ''; env.redraw(); env.host.appendChild(ta); ta.focus(); ta.select();
    ta.onblur = () => { o.t = ta.value.trim(); ta.remove(); if (env.list().includes(o)) keep(o, b); };
  }
  function add(o) { env.list().push(o); env.log({ l: env.list(), t: 'a', s: o }); env.save(); select(o); }
  const insert = kind => {
    const text = kind === 'text', w = (text ? 360 : 240) * U, h = (text ? 90 : kind === 'arrow2' ? 120 : 240) * U;
    add(objBounds({ o: kind, x: 500 * U - w / 2, y: Math.max(4, env.cy() - h / 2), w, h, r: 0, f: text || kind === 'arrow2' ? '' : '#c0c0c0', s: kind === 'arrow2' ? '#000000' : '', a: 1, t: text ? 'متن' : '', tc: '', fs: Math.max(16, 40 * U), lw: 5 * U, bd: 0, al: 'center', k: 0, p: [] }));
  };
  return { insert, select, deselect, place, objAt, get sel() { return sel; } };
}
function shapeGrid(pick) {
  const pop = document.createElement('div'); pop.className = 'shp'; pop.hidden = true;
  const ico = p => '<svg class="ic" viewBox="0 0 24 24"><path d="' + p + '"/></svg>';
  [['rect', 'مربع', 'M5 5h14v14H5z'], ['round', 'مربع گرد', 'M8 5h8q3 0 3 3v8q0 3-3 3H8q-3 0-3-3V8q0-3 3-3z'], ['circle', 'دایره', 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z'],
    ['tri', 'مثلث', 'M12 4l9 16H3z'], ['hex', 'شش‌ضلعی', 'M12 3l8 4.5v9L12 21l-8-4.5v-9z'], ['arrow', 'فلش پهن', 'M3 9h9V4l9 8-9 8v-5H3z'],
    ['star', 'ستاره', 'M12 3l2.6 6h6.4l-5 4.2 2 6.8-6-4-6 4 2-6.8-5-4.2h6.4z'], ['bubble', 'گفتگو', 'M4 4h16v12h-9l-5 4v-4H4z'], ['arrow2', 'فلش', 'M5 19L19 5M10 5h9v9']
  ].forEach(x => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.setAttribute('aria-label', x[1]); b.innerHTML = ico(x[2]); b.onclick = () => { pop.hidden = true; pick(x[0]); }; pop.appendChild(b); });
  return pop;
}

/* رسم شکل و متن روی صفحه‌ی قلم */
function objBounds(o) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2, c = Math.cos(o.r), s = Math.sin(o.r);
  o.p = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].flatMap(([i, j]) => { const x = i * o.w / 2, y = j * o.h / 2, q = [Math.round(cx + x * c - y * s), Math.round(cy + x * s + y * c), 50]; return [...q, ...q, ...q]; });
  return o;
}
function inObj(o, q, pad) {
  const dx = q[0] - o.x - o.w / 2, dy = q[1] - o.y - o.h / 2, c = Math.cos(o.r), s = Math.sin(o.r);
  return Math.abs(dx * c + dy * s) <= o.w / 2 + pad && Math.abs(-dx * s + dy * c) <= o.h / 2 + pad;
}
function drawObj(g, o, sc, ink) {
  const w = o.w * sc, h = o.h * sc, x = -w / 2, y = -h / 2;
  const poly = pts => { pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](x + p[0] * w, y + p[1] * h)); g.closePath(); };
  g.save(); g.translate((o.x + o.w / 2) * sc, (o.y + o.h / 2) * sc); g.rotate(o.r); g.globalAlpha = o.a; g.lineWidth = (o.lw || 5) * sc; g.lineJoin = g.lineCap = 'round'; g.beginPath();
  if (o.o === 'rect' || o.o === 'text') g.rect(x, y, w, h);
  else if (o.o === 'round') { const r = Math.min(w, h) * .18; g.moveTo(x + r, y); g.arcTo(-x, y, -x, -y, r); g.arcTo(-x, -y, x, -y, r); g.arcTo(x, -y, x, y, r); g.arcTo(x, y, -x, y, r); g.closePath(); }
  else if (o.o === 'circle') g.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.2832);
  else if (o.o === 'tri') poly([[.5, 0], [1, 1], [0, 1]]);
  else if (o.o === 'hex') poly([[.5, 0], [1, .25], [1, .75], [.5, 1], [0, .75], [0, .25]]);
  else if (o.o === 'arrow') poly([[0, .28], [.58, .28], [.58, 0], [1, .5], [.58, 1], [.58, .72], [0, .72]]);
  else if (o.o === 'star') poly(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? .22 : .52, t = i * Math.PI / 5 - Math.PI / 2; return [.5 + r * Math.cos(t), .52 + r * Math.sin(t)]; }));
  else if (o.o === 'bubble') poly([[0, 0], [1, 0], [1, .78], [.45, .78], [.2, 1], [.22, .78], [0, .78]]);
  else { const a = Math.min((o.lw || 5) * 7 * sc, w * .3); g.moveTo(x, 0); g.lineTo(-x, 0); g.moveTo(-x - a, -a * .6); g.lineTo(-x, 0); g.lineTo(-x - a, a * .6); }
  if (o.f) { g.fillStyle = o.f; g.fill(); }
  if (o.s) { g.strokeStyle = o.s === '#000000' ? ink : o.s; g.stroke(); }
  if (o.t) {
    const fs = o.fs * sc; g.font = (o.bd ? '700 ' : '400 ') + fs + 'px Vazirmatn,Tahoma'; g.direction = 'rtl'; g.textBaseline = 'middle'; g.textAlign = o.al;
    g.fillStyle = o.tc || (o.f ? '#171c1d' : ink);
    const lines = [];
    o.t.split('\n').forEach(par => { let l = ''; par.split(' ').forEach(word => { const t = l ? l + ' ' + word : word; if (l && g.measureText(t).width > w - 8) { lines.push(l); l = word; } else l = t; }); lines.push(l); });
    const tx = o.al === 'right' ? w / 2 - 4 : o.al === 'left' ? 4 - w / 2 : 0;
    lines.forEach((l, i) => g.fillText(l, tx, (i - (lines.length - 1) / 2) * fs * 1.5));
  }
  g.restore();
}
window.drawObj = drawObj;

/* ستون کناری دسکتاپ */
function drawSide(n) {
  const box = $('#side'); box.textContent = '';
  const head = t => { const h = document.createElement('h3'); h.textContent = t; box.appendChild(h); };
  const row = (t, fn, on) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mi' + (on ? ' on' : ''); b.textContent = t; b.onclick = fn; box.appendChild(b); };
  head('صفحه‌ها'); n.pages.forEach((p, k) => row('صفحه ' + fa(k + 1) + (p.kind === 'ink' ? ' · قلم' : ''), () => { if (k !== pi) goPage(k - pi); }, k === pi));
  if ((n.files || []).length) { head('پیوست‌ها'); n.files.forEach((f, i) => row(f.name || 'فایل', () => openView(n, i))); }
  head('یادآوری و برچسب'); row(n.remind_at && !n.fired ? 'ویرایش یادآوری' : 'افزودن یادآوری', () => $('#bl').click()); row('برچسب‌ها و گزینه‌ها', () => $('#mo').click());
}
})();
