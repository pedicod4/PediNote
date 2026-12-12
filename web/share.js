/* صفحه‌ی لینک اشتراک (فقط‌خواندنی). مستقل از app.js است و هیچ چیزی از بیرون نمی‌خواهد.
   توجه: drawObj و paintDraw عیناً از app.js کپی شده‌اند (برای رسم شکل‌ها)؛ اگر آن‌ها عوض شدند، این‌جا هم عوض شود. */
(function () {
'use strict';
const token = location.pathname.split('/')[2] || '', API = '/api/s/' + encodeURIComponent(token), app = document.getElementById('app');
const fa = x => String(x).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
const PEN = ['#171c1d', '#1d3fae', '#c42b32'], PHOTO = ['#d6403a', '#2f6bd8', '#15803d', '#f2b705', '#ffffff', '#171c1d'], HLC = ['#ffd23f', '#5fd38d', '#ff7eb6', '#6ec1ff'];
const dark = matchMedia('(prefers-color-scheme: dark)').matches;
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

function paintInk(g, S, sc, pal) {   // خط‌ها و شکل‌های یک صفحه‌ی قلم یا لایه‌ی علامت‌گذاری (مختصات ۱۰۰۰ واحد عرض)
  const pw = (s, pr) => s.w * (0.4 + pr / 100 * 1.2) * sc, ink = pal[0];
  const hl = s => { const p = s.p, m = p.length / 3; g.save(); g.globalAlpha = .42; g.strokeStyle = g.fillStyle = HLC[(s.k || 0) % 4]; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s.w * sc;
    if (m === 1) { g.beginPath(); g.arc(p[0] * sc, p[1] * sc, s.w * sc / 2, 0, 6.2832); g.fill(); }
    else { g.beginPath(); g.moveTo(p[0] * sc, p[1] * sc); for (let i = 1; i < m - 1; i++) g.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, (p[3 * i] + p[3 * i + 3]) / 2 * sc, (p[3 * i + 1] + p[3 * i + 4]) / 2 * sc); g.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); g.stroke(); } g.restore(); };
  const pen = s => { const p = s.p, m = p.length / 3; g.strokeStyle = g.fillStyle = pal[(s.k || 0) % pal.length]; g.lineCap = g.lineJoin = 'round';
    if (m === 1) { g.beginPath(); g.arc(p[0] * sc, p[1] * sc, pw(s, p[2]) / 2, 0, 6.2832); g.fill(); return; }
    let cx = p[0], cy = p[1];
    for (let i = 1; i < m - 1; i++) { const mx = (p[3 * i] + p[3 * i + 3]) / 2, my = (p[3 * i + 1] + p[3 * i + 4]) / 2; g.lineWidth = pw(s, p[3 * i + 2]); g.beginPath(); g.moveTo(cx * sc, cy * sc); g.quadraticCurveTo(p[3 * i] * sc, p[3 * i + 1] * sc, mx * sc, my * sc); g.stroke(); cx = mx; cy = my; }
    g.lineWidth = pw(s, p[3 * m - 1]); g.beginPath(); g.moveTo(cx * sc, cy * sc); g.lineTo(p[3 * m - 3] * sc, p[3 * m - 2] * sc); g.stroke(); };
  S.forEach(s => { if (!s.o && s.h) hl(s); }); S.forEach(s => { if (s.o) drawObj(g, s, sc, ink); else if (!s.h) pen(s); });
}
const fileUrl = (id, thumb) => API + '/f/' + id + (thumb ? '?thumb=1' : '');
function sizeCanvas(cv, w, h) { const d = window.devicePixelRatio || 1; cv.width = Math.round(w * d); cv.height = Math.round(h * d); }

function textPage(pg, files, box) {
  (pg.blocks || []).forEach(b => {
    if (b.t === 'text') { const p = el('p', b.s === 'h' ? 'h' : '', b.v || ' '); p.dir = 'auto'; box.appendChild(p); }
    else if (b.t === 'list') {
      const ul = el(b.kind === 'number' ? 'ol' : 'ul');
      (b.items || []).forEach((it, i) => { const li = el('li', it.done ? 'd' : ''), m = el('span', 'b', b.kind === 'bullet' ? '•' : b.kind === 'number' ? fa(i + 1) + '.' : it.done ? '☑' : '☐'), t = el('span', '', it.text || ''); t.dir = 'auto'; li.append(m, t); ul.appendChild(li); });
      box.appendChild(ul);
    } else if (b.t === 'table') {
      const sc = el('div', 'tbs'), tb = el('table'), cols = (b.rows[0] || []).length;
      b.rows.forEach(r => { const tr = el('tr'); r.forEach(c => { const td = el('td', '', c); td.dir = 'auto'; tr.appendChild(td); }); tb.appendChild(tr); });
      if ((b.sum || []).some(Boolean)) { const tr = el('tr'); for (let c = 0; c < cols; c++) { let t = 0, k = 0; b.rows.forEach(r => { const v = parseFloat(String(r[c]).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[,٬،\s]/g, '').replace('٫', '.')); if (!isNaN(v)) { t += v; k++; } }); tr.appendChild(el('td', 's', b.sum[c] ? (k ? fa(t.toLocaleString('en-US')).replace(/,/g, '٬') : '—') : '')); } tb.appendChild(tr); }
      sc.appendChild(tb); box.appendChild(sc);
    } else if (b.t === 'draw') {
      const w = Math.min(box.clientWidth || 360, 700), k = w / 360, cv = el('canvas'); cv.style.cssText = 'display:block;margin:4px 0;width:' + w + 'px;height:' + b.h * k + 'px'; sizeCanvas(cv, w, b.h * k); box.appendChild(cv);
      paintDraw(cv.getContext('2d'), b, k * (window.devicePixelRatio || 1), dark ? '#e8ece6' : '#171c1d');
    } else if (b.t === 'img') {
      const f = files.find(x => x.id === b.fid); if (!f) return;
      if (f.mime.indexOf('image/') === 0 && f.mime !== 'image/svg+xml') {
        const w = el('a', 'imw'); w.href = fileUrl(f.id); w.target = '_blank'; w.rel = 'noopener'; const im = el('img'); im.alt = f.name; im.loading = 'lazy'; im.src = fileUrl(f.id, f.thumb); w.appendChild(im);
        if (b.ann && b.ann.strokes && b.ann.strokes.length) { const cv = el('canvas'); w.appendChild(cv); const draw = () => { if (!im.clientWidth) return; sizeCanvas(cv, im.clientWidth, im.clientHeight); paintInk(cv.getContext('2d'), b.ann.strokes, cv.width / 1000, PHOTO); }; im.onload = draw; addEventListener('resize', draw); }
        box.appendChild(w);
      } else { const a = el('a', 'file', '📎 ' + f.name); a.href = fileUrl(f.id); a.target = '_blank'; a.rel = 'noopener'; box.appendChild(a); }
    }
  });
}
function inkPage(pg, box) {
  const S = pg.strokes || []; let maxY = 600; S.forEach(s => { for (let i = 1; i < (s.p || []).length; i += 3) maxY = Math.max(maxY, s.p[i] + 60); });
  const w = Math.min(box.clientWidth || 700, 760), cv = el('canvas'); sizeCanvas(cv, w, w * maxY / 1000); cv.style.height = (w * maxY / 1000) + 'px'; box.appendChild(cv);
  const pal = dark ? ['#e8ece6', '#86a2ff', '#ff8686'] : PEN; paintInk(cv.getContext('2d'), S, cv.width / 1000, pal);
}
function render(d) {
  document.title = d.title || 'یادداشت اشتراکی'; app.textContent = '';
  const h = el('header'); h.appendChild(el('h1', '', d.title || 'بدون عنوان')); const dt = new Date(d.updated).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
  h.appendChild(el('div', 'meta', 'آخرین ویرایش: ' + dt + (d.expires ? ' · این لینک تا ' + new Date(d.expires).toLocaleDateString('fa-IR', { month: 'long', day: 'numeric' }) + ' معتبر است' : '') + ' · فقط‌خواندنی')); app.appendChild(h);
  d.pages.forEach(pg => { const box = el('section', 'pg ' + (pg.kind === 'ink' ? 'ink ' : '') + (pg.bg && pg.bg !== 'ruled' ? pg.bg : '')); app.appendChild(box); if (pg.kind === 'ink') inkPage(pg, box); else textPage(pg, d.files, box); });
  app.appendChild(el('footer', '', 'ساخته‌شده با دفترچه'));
}
function lockUI() {
  app.textContent = ''; const f = el('form', 'lock'); f.appendChild(el('h1', '', 'این یادداشت رمز دارد')); const i = el('input'); i.type = 'password'; i.placeholder = 'رمز'; i.autocomplete = 'off'; i.setAttribute('aria-label', 'رمز'); const e = el('div', 'err'), b = el('button', '', 'باز کن'); b.type = 'submit'; f.append(i, e, b); app.appendChild(f); i.focus();
  f.onsubmit = async ev => { ev.preventDefault(); b.disabled = true; try { const r = await fetch(API + '/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: i.value }) }); if (r.ok) return load(); const j = await r.json().catch(() => ({})); e.textContent = j.detail || 'نشد'; } catch (x) { e.textContent = 'اتصال برقرار نشد'; } b.disabled = false; };
}
async function load() {
  try { const r = await fetch(API, { credentials: 'same-origin' }); if (r.status === 404) { app.innerHTML = '<p class="meta" style="text-align:center;margin-top:30vh;font-size:1rem">این لینک معتبر نیست یا باطل شده است.</p>'; return; }
    const d = await r.json(); d.locked ? lockUI() : render(d); } catch (e) { app.innerHTML = '<p class="meta" style="text-align:center;margin-top:30vh">اتصال برقرار نشد.</p>'; }
}
load();
})();
