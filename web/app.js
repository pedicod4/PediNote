(function () {
'use strict';
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = s => String(s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, '')
  .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).toLowerCase();
const PIN = '<svg class="ic" viewBox="0 0 24 24"><path d="M12 16v5M8 3h8l-1 6 3 4H6l3-4z"/></svg>';
const isMobile = /Mobi|Android|iPhone|iPad|iPod/.test(navigator.userAgent);
const CLIP = '<svg class="ic" viewBox="0 0 24 24"><path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.2 3.2 0 0 1 4.5 4.5L9.5 17a1.4 1.4 0 0 1-2-2L15 7.5"/></svg>';
const BELL = '<svg class="ic" viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>';
const CAM = 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z';
function kbFit() {
  const vv = window.visualViewport, kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
  document.documentElement.style.setProperty('--kb', Math.round(kb) + 'px');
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
  try {
    await Promise.race([
      (async () => {
        if ('caches' in window) { const ks = await caches.keys(); await Promise.all(ks.filter(k => k.startsWith('notes-')).map(k => caches.delete(k))); }
        if ('serviceWorker' in navigator) { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.update())); }
      })(),
      new Promise(r => setTimeout(r, 1200))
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
const mkBlock = t => t === 'list' ? { id: newId(), t: 'list', items: [] } : { id: newId(), t: 'text', v: '' };
const mkImg = r => ({ id: newId(), t: 'img', fid: r.id, name: r.name, mime: r.mime });
function newPage(kind) { return kind === 'ink' ? { id: newId(), kind: 'ink', strokes: [] } : { id: newId(), kind: 'text', blocks: [mkBlock('text')] }; }
function normNote(n) {   // هر چیزی که از سرور یا کش می‌آید را به شکل کامل در می‌آورد
  n.tags = n.tags || []; n.files = n.files || []; n.live = n.live ? 1 : 0;
  if (!n.pages || !n.pages.length) n.pages = [newPage('text')];
  n.pages.forEach(p => {
    if (p.kind === 'ink') p.strokes = p.strokes || [];
    else { p.kind = 'text'; p.blocks = (p.blocks && p.blocks.length) ? p.blocks : [mkBlock('text')]; p.blocks.forEach(b => {
      if (!b.id) b.id = newId();
      if (b.t === 'list') b.items = b.items || [];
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
function listStats(n) { let d = 0, t = 0; textPages(n).forEach(p => p.blocks.forEach(b => { if (b.t === 'list') { t += b.items.length; d += b.items.filter(i => i.done).length; } })); return { d, t }; }
const hasInk = n => n.pages.some(p => p.kind === 'ink' && p.strokes.length);
const isEmptyNote = n => !n.title && noteTexts(n).every(x => !String(x).trim()) && !hasInk(n) && !n.files.length && n.pages.length <= 1;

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
    for (const p of dirty) await api('/notes/' + n.id + '/pages/' + p.id, { method: 'PUT', json: p.kind === 'ink' ? { kind: 'ink', strokes: p.strokes } : { kind: 'text', blocks: p.blocks } });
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
  return '<li class="row" data-id="' + n.id + '" style="--tab:var(--p' + (n.color || 1) + ')"><div class="row-main"><i class="tab"></i><div class="mid"><b>' +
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
fab.onclick = () => { const o = fw.classList.toggle('open'); fab.setAttribute('aria-expanded', o); };
function newNote(type) {
  const pg = newPage(type === 'sketch' ? 'ink' : 'text');
  if (type === 'list') pg.blocks = [{ id: newId(), t: 'list', items: [] }, mkBlock('text')];
  pg._pd = true;
  const n = { id: newId(), title: '', pinned: 0, ink: 0, live: 0, color: 1 + Math.floor(Math.random() * 5), tags: [], remind_at: null, repeat: 'none', fired: 0,
    updated: Date.now(), files: [], pages: [pg], _new: true };
  notes.unshift(n); return n;
}
$$('[data-new]').forEach(a => a.onclick = () => { fw.classList.remove('open'); const n = newNote(a.dataset.new); render(); openEd(n.id); });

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
  const fitAll = () => box.querySelectorAll('.tb-t').forEach(t => t._fit && t._fit());
  function focusAt(bi, end) {
    const el = box.querySelector('[data-bi="' + bi + '"]'); if (!el) return;
    const inp = el.matches('textarea') ? el : el.querySelector('input.add'); if (!inp) return;
    inp.focus(); if (end && inp.setSelectionRange) { const L = inp.value.length; inp.setSelectionRange(L, L); }
  }
  function textEl(blk, bi) {
    const ta = document.createElement('textarea'); ta.className = 'tb-t'; ta.dir = 'rtl'; ta.rows = 1; ta.dataset.bi = bi;
    ta.value = blk.v || ''; ta.placeholder = pg.blocks.length === 1 ? 'بنویس...' : '';
    ta._fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(38, Math.ceil(ta.scrollHeight / 38) * 38) + 'px'; };
    ta.oninput = () => { blk.v = ta.value; ta._fit(); commit(); };
    ta.onkeydown = e => { if (e.key === 'Backspace' && !ta.value && pg.blocks.length > 1) { e.preventDefault(); pg.blocks.splice(bi, 1); commit(); draw(); focusAt(Math.max(0, bi - 1), true); } };
    return ta;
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
    pg.blocks.forEach((blk, bi) => box.appendChild(blk.t === 'list' ? listEl(blk, bi) : blk.t === 'img' ? imgEl(blk, bi) : textEl(blk, bi)));
    fitAll();
  }
  box.addEventListener('focusin', e => { if (e.target.matches('textarea,input')) { active = e.target; setTimeout(() => e.target.scrollIntoView({ block: 'nearest' }), 80); } });

  /* درج بلوک در محل مکان‌نما: متن دو نیم می‌شود */
  function insertBlock(blk) {
    const act = active && active.isConnected ? active : null; let focusIdx = -1;
    if (act && act.classList.contains('tb-t')) {
      const bi = +act.dataset.bi, b = pg.blocks[bi], pos = act.selectionStart == null ? b.v.length : act.selectionStart;
      const before = b.v.slice(0, pos).replace(/\n$/, ''), after = b.v.slice(pos).replace(/^\n/, ''), repl = [];
      if (before) repl.push({ id: newId(), t: 'text', v: before });
      focusIdx = bi + repl.length; repl.push(blk, { id: b.id, t: 'text', v: after });
      pg.blocks.splice(bi, 1, ...repl);
    } else if (act && act.closest('.lb')) { focusIdx = +act.closest('.lb').dataset.bi + 1; pg.blocks.splice(focusIdx, 0, blk); }
    else { pg.blocks.push(blk); focusIdx = pg.blocks.length - 1; }
    if (blk.t === 'img' && pg.blocks[focusIdx] === blk) { pg.blocks.splice(focusIdx + 1, 0, mkBlock('text')); focusIdx++; }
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
  pg._redraw = draw; pg._ins = insertText;
  new ResizeObserver(fitAll).observe(box);
  draw(); f.appendChild(box);

  /* نوار ابزار درج */
  const tools = document.createElement('div'); tools.className = 'tbar bt';
  const T = (svg, label, fn, long) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.setAttribute('aria-label', label); b.innerHTML = svg;
    b.onpointerdown = e => e.preventDefault(); b.onmousedown = e => e.preventDefault(); b.onclick = fn;
    if (long) attachLong(b, long); tools.appendChild(b); return b;
  };
  T(ico('M4 7l2 2 3-4M4 17l2 2 3-4M13 8h7M13 18h7'), 'چک‌لیست', () => insertBlock({ id: newId(), t: 'list', items: [] }));
  T(ico('M5 6h14v14H5zM5 10h14M9 4v4M15 4v4'), 'درج تاریخ', () => insertText(fmt(dstyle)), openDts);
  T(ico('M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'), 'درج ساعت', () => insertText(fmt('time')), openDts);
  const pill = T('', 'تقویم شمسی یا میلادی', () => { localStorage.setItem('cal', calMode() === 'j' ? 'g' : 'j'); syncPills(); say(calMode() === 'j' ? 'تقویم شمسی' : 'تقویم میلادی'); });
  pill.classList.add('cpill'); pill.textContent = calMode() === 'j' ? 'ش' : 'م';
  const more = T(ico('M12 5v14M5 12h14'), 'بیشتر', () => { const on = mm.classList.toggle('on'); more.classList.toggle('on', on); });
  const mw = document.createElement('div'); mw.className = 'mwrap'; tools.insertBefore(mw, more); tools.removeChild(more); mw.appendChild(more);
  const mm = document.createElement('div'); mm.className = 'tmore'; mm._btn = more;
  const MI = (svg, label, fn) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.innerHTML = svg; b.setAttribute('aria-label', label);
    b.onpointerdown = e => e.preventDefault(); b.onmousedown = e => e.preventDefault();
    b.onclick = () => { mm.classList.remove('on'); more.classList.remove('on'); fn(); }; mm.appendChild(b);
  };
  MI(CLIP, 'پیوست در محل نوشتار', () => { fileInsert = insertBlock; $('#fi').click(); });
  MI(ico(CAM), 'عکس با دوربین', () => { fileInsert = insertBlock; $('#fc').click(); });
  MI(ico('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v3M14 20h3M20 20h-3'), 'اسکن QR', () => openQR(insertText));
  mw.appendChild(mm);
  pageNav().forEach(b => tools.appendChild(b));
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
  const pt = pi ? 'صفحه ' + fa(pi) : 'صفحه قبلی وجود ندارد', nt = last ? 'صفحه جدید' : 'صفحه ' + fa(pi + 2);
  document.querySelectorAll('.pg-prev').forEach(b => { b.disabled = pi === 0; b.title = pt; b.setAttribute('aria-label', pt); });
  document.querySelectorAll('.pg-next').forEach(b => {
    b.title = nt; b.setAttribute('aria-label', nt);
    const svg = b.querySelector('svg'); if (svg) svg.innerHTML = last ? '<path d="M12 6v12M6 12h12"/>' : '<path d="M15 5l-7 7 7 7"/>';
  });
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
  order = ord().map(n => n.id); cur = order.indexOf(id); pi = p || 0; openId = id;
  refreshSheet(); ED.classList.add('on'); document.documentElement.classList.add('lock');
}
function closeEd() {
  closeTitle(); ED.classList.remove('on'); document.documentElement.classList.remove('lock');
  const n = byId(openId);
  if (n && n._new && isEmptyNote(n)) notes.splice(notes.indexOf(n), 1);
  openId = null; first = false; render(); flushAll();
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
const st = $('#stage');
st.addEventListener('touchstart', e => { if (e.target.closest('canvas')) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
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
   هر خط: {k: رنگ(۰ مشکی،۱ آبی،۲ قرمز), w: ضخامت, p: [x,y,فشار, x,y,فشار, ...]}
   مختصات در صفحه‌ای با عرض ثابت ۱۰۰۰ واحد ذخیره می‌شن، پس روی هر اندازه‌ی صفحه‌ای یکسان دیده می‌شن. */
function inkPad(n, pg, f) {
  pg.strokes = pg.strokes || [];
  const tb = document.createElement('div'); tb.className = 'tbar';
  const wrap = document.createElement('div'); wrap.className = 'skw';
  const cv = document.createElement('canvas'); cv.className = 'skc'; wrap.appendChild(cv);
  const ctx = cv.getContext('2d');
  const WS = [4, 9, 16], WD = [5, 9, 14];
  let tool = 'pen', wi = 1, sc = 1, H = 1400, hist = [], cur = null, penSeen = false;
  const col = k => getComputedStyle(document.documentElement).getPropertyValue(['--pen-k', '--pen-b', '--pen-r'][k] || '--pen-k').trim();
  const fw = (s, pr) => s.w * (0.4 + pr / 100 * 1.2) * sc;
  const dot = (s, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(s.p[0] * sc, s.p[1] * sc, fw(s, s.p[2]) / 2, 0, 6.2832); ctx.fill(); };
  function full(s) {
    const p = s.p, m = p.length / 3, c = col(s.k);
    ctx.strokeStyle = c; ctx.lineCap = ctx.lineJoin = 'round';
    if (m === 1) { dot(s, c); return; }
    let cx = p[0], cy = p[1];
    for (let i = 1; i < m - 1; i++) {
      const mx = (p[3 * i] + p[3 * i + 3]) / 2, my = (p[3 * i + 1] + p[3 * i + 4]) / 2;
      ctx.lineWidth = fw(s, p[3 * i + 2]); ctx.beginPath(); ctx.moveTo(cx * sc, cy * sc);
      ctx.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, mx * sc, my * sc); ctx.stroke(); cx = mx; cy = my;
    }
    ctx.lineWidth = fw(s, p[3 * m - 1]); ctx.beginPath(); ctx.moveTo(cx * sc, cy * sc);
    ctx.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); ctx.stroke();
  }
  function redraw() { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore(); pg.strokes.forEach(full); }
  function maxY() { let m = 0; pg.strokes.forEach(s => { for (let i = 1; i < s.p.length; i += 3) if (s.p[i] > m) m = s.p[i]; }); return m; }
  let lw = 0, ld = 0, relay = false;
  function layout(force) {
    const w = wrap.clientWidth; if (!w) return;
    if (cur) { relay = true; return; }                     // وسط کشیدن خط، بوم پاک نشود
    const dpr = window.devicePixelRatio || 1;
    if (force !== true && w === lw && dpr === ld && cv.height) return;
    lw = w; ld = dpr; sc = w / 1000;
    H = Math.ceil(Math.max(1400, maxY() + 500, wrap.clientHeight / sc));
    cv.style.width = w + 'px'; cv.style.height = Math.round(H * sc) + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(H * sc * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); redraw();
  }
  new ResizeObserver(() => layout()).observe(wrap);

  const pt = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / sc), Math.round((e.clientY - r.top) / sc), Math.round((e.pressure || 0.5) * 100)]; };
  function hit(s, q, r) {
    const p = s.p, r2 = r * r;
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
    p.push(q[0], q[1], q[2]); const m = p.length / 3;
    if (m >= 3) {
      const i = m - 2, mx = (p[3 * i] + p[3 * i + 3]) / 2, my = (p[3 * i + 1] + p[3 * i + 4]) / 2;
      ctx.strokeStyle = col(cur.s.k); ctx.lineCap = 'round'; ctx.lineWidth = fw(cur.s, p[3 * i + 2]);
      ctx.beginPath(); ctx.moveTo(cur.cx * sc, cur.cy * sc); ctx.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, mx * sc, my * sc); ctx.stroke();
      cur.cx = mx; cur.cy = my;
    }
  }
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.onpointerdown = e => {
    if (e.pointerType === 'pen') penSeen = true; else if (e.pointerType === 'touch' && penSeen) return;   // کف دست نادیده گرفته می‌شود
    if (tool === 'hand' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (cur) return;                                                                                       // انگشت دوم وسط کشیدن
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {} const q = pt(e);
    if (tool === 'pen') cur = { id: e.pointerId, s: { k: n.ink || 0, w: WS[wi], p: q.slice() }, cx: q[0], cy: q[1] };
    else { cur = { id: e.pointerId, er: [] }; erase(q); }
  };
  cv.onpointermove = e => {
    if (!cur || e.pointerId !== cur.id) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (evs.length ? evs : [e]).forEach(ev => { const q = pt(ev); if (cur.s) addPt(q); else erase(q); });
  };
  const end = e => {
    if (!cur || (e && e.pointerId != null && e.pointerId !== cur.id)) return;
    if (cur.s) {
      const s = cur.s, p = s.p, m = p.length / 3, c = col(s.k); ctx.strokeStyle = c; ctx.lineCap = 'round';
      if (m === 1) dot(s, c);
      else { ctx.lineWidth = fw(s, p[3 * m - 1]); ctx.beginPath(); ctx.moveTo(cur.cx * sc, cur.cy * sc); ctx.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); ctx.stroke(); }
      pg.strokes.push(s); hist.push({ t: 'a', s });
    } else if (cur.er.length) hist.push({ t: 'e', items: cur.er });
    cur = null; savePage(n, pg); upd();
    if (relay || maxY() + 300 > H) { relay = false; layout(true); }
  };
  cv.onpointerup = end; cv.onpointercancel = end; cv.onlostpointercapture = end;

  /* نوار ابزار */
  const ico = p => '<svg class="ic" viewBox="0 0 24 24"><path d="' + p + '"/></svg>';
  const B = (svg, label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.setAttribute('aria-label', label); b.innerHTML = svg; b.onclick = fn; tb.appendChild(b); return b; };
  const tools = {};
  [['pen', 'قلم', 'M4 20l1-4L16 5l3 3L8 19z'], ['eraser', 'پاک‌کن', 'M4 15l8-8 6 6-5 5H8zM12 20h8'],
   ['hand', 'جابه‌جایی صفحه', 'M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-5-2.7L3.5 14a1.4 1.4 0 0 1 2.3-1.5L8 14.5']]
    .forEach(t => { tools[t[0]] = B(ico(t[2]), t[1], () => setTool(t[0])); });
  function setTool(t) { tool = t; Object.keys(tools).forEach(k => tools[k].classList.toggle('on', k === t)); cv.style.touchAction = wrap.style.touchAction = t === 'hand' ? 'pan-y' : 'none'; }
  const sp = document.createElement('i'); sp.className = 'sp'; tb.appendChild(sp);
  const wb = B('', 'ضخامت قلم', () => { wi = (wi + 1) % 3; wdot(); });
  const wdot = () => { wb.innerHTML = '<i class="wd" style="width:' + WD[wi] + 'px;height:' + WD[wi] + 'px"></i>'; };
  const ub = B(ico('M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2'), 'برگرداندن', () => {
    const o = hist.pop(); if (!o) return;
    if (o.t === 'a') { const i = pg.strokes.lastIndexOf(o.s); if (i > -1) pg.strokes.splice(i, 1); }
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
  wdot(); upd(); setTool('pen');
  pageNav().forEach(b => tb.appendChild(b));
  f.appendChild(tb);
  return wrap;
}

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
    p.blocks = p.blocks.filter(x => x.t !== 'img' || x.fid !== fid);
    if (!p.blocks.length) p.blocks = [mkBlock('text')];
    p._pd = true;
  } });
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
  $('#oclr').hidden = !(pg && pg.kind === 'text' && pg.blocks.some(b => b.t === 'list'));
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
    if (p.kind === 'text') p.blocks.forEach(b => out.push(b.t === 'list' ? b.items.map(it => (it.done ? '[x] ' : '[ ] ') + it.text).join('\n') : b.t === 'img' ? '[عکس: ' + (b.name || '') + ']' : b.v));
  });
  try { await navigator.clipboard.writeText(out.filter(x => String(x).trim()).join('\n\n')); say('متن کپی شد'); } catch (e) { say('کپی نشد'); } OS.classList.remove('on');
};
$('#oclr').onclick = () => {
  const n = cn(), pg = n.pages[pi]; pg.blocks.forEach(b => { if (b.t === 'list') b.items = b.items.filter(i => !i.done); });
  savePage(n, pg); pg._redraw && pg._redraw(); OS.classList.remove('on'); say('موارد انجام‌شده حذف شد');
};
$('#oap').onclick = () => addPageAfter('text'); $('#oai').onclick = () => addPageAfter('ink');
$('#odp').onclick = () => { OS.classList.remove('on'); delPage(); };
$('#odel').onclick = () => { OS.classList.remove('on'); delCurrent(); };

/* ---------- ورود و قفل ---------- */
const gate = $('#gate');
function showGate(msg) { ED.classList.remove('on'); $$('.rs,.pg,.vw').forEach(x => x.classList.remove('on')); gate.classList.add('on');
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
function closeTopForBack() {
  const v = $('#vw'); if (v.classList.contains('on')) { closeView(); return true; }
  const q = $('#qr'); if (q && q.classList.contains('on')) { closeQR(); return true; }
  const on = $('.rs.on') || $('.pg.on');
  if (on) { on.classList.remove('on'); return true; }
  if (ED.classList.contains('on')) { closeEd(); return true; }
  return false;
}
window.addEventListener('popstate', () => {
  if (!closeTopForBack()) history.pushState({ pn: 1 }, '', location.href);
});

/* ---------- شروع ---------- */
function openFromHash() {
  const h = location.hash.slice(1); if (!h) return;
  history.replaceState(null, '', location.pathname);
  if (h === 'share') { handleShare(); return; }
  if (h === 'new') { document.querySelector('[data-new="text"]').click(); return; }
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
})();
