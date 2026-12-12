/* اسکن سند (۲.۴): عکس بگیر، چهار گوشه‌ی کاغذ را تنظیم کن، تصویر صاف می‌شود؛ فیلتر رنگی/خاکستری/سیاه‌وسفید؛
   چند برگ پشت سر هم و خروجی یک PDF. بدون کتابخانه‌ی خارجی و کاملاً آفلاین.
   نسخه‌ی اول با تنظیم دستی گوشه‌هاست؛ تشخیص خودکار لبه بعداً اضافه می‌شود. */
(function () {
'use strict';
const MAXSRC = 2400, MAXOUT = 2000;

/* ----- هندسه: ماتریس هوموگرافی از ۴ نقطه ----- */
function solve(A, b) {   // حذف گاوس ۸×۸
  const n = b.length; for (let i = 0; i < n; i++) A[i].push(b[i]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c] || 1e-12;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / d; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((row, i) => row[n] / row[i]);
}
function homography(dst, src) {   // نقشه‌ی مقصد (مستطیل) -> منبع (چهارضلعی عکس)
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return solve(A, b);
}
function warp(srcCanvas, q) {   // q = [tl, tr, br, bl] به پیکسل منبع
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = Math.max(d(q[0], q[1]), d(q[3], q[2])), H = Math.max(d(q[0], q[3]), d(q[1], q[2]));
  const k = Math.min(1, MAXOUT / Math.max(W, H)); W = Math.max(60, Math.round(W * k)); H = Math.max(60, Math.round(H * k));
  const h = homography([[0, 0], [W, 0], [W, H], [0, H]], q), sw = srcCanvas.width, sh = srcCanvas.height;
  const sd = srcCanvas.getContext('2d').getImageData(0, 0, sw, sh).data, out = document.createElement('canvas'); out.width = W; out.height = H;
  const og = out.getContext('2d'), od = og.createImageData(W, H), o = od.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = h[6] * x + h[7] * y + 1, u = (h[0] * x + h[1] * y + h[2]) / z, v = (h[3] * x + h[4] * y + h[5]) / z, i = (y * W + x) * 4;
    if (u < 0 || v < 0 || u >= sw - 1 || v >= sh - 1) { o[i] = o[i + 1] = o[i + 2] = 255; o[i + 3] = 255; continue; }
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, p = (y0 * sw + x0) * 4, p2 = p + sw * 4;
    for (let c = 0; c < 3; c++) o[i + c] = (sd[p + c] * (1 - fx) + sd[p + 4 + c] * fx) * (1 - fy) + (sd[p2 + c] * (1 - fx) + sd[p2 + 4 + c] * fx) * fy;
    o[i + 3] = 255;
  }
  og.putImageData(od, 0, 0); return out;
}

/* ----- فیلترها ----- */
function levels(data, w, h) {   // کشیدن هیستوگرام: کاغذ سفید می‌شود، نوشته تیره
  const hist = new Uint32Array(256); for (let i = 0; i < data.length; i += 4) hist[(data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8]++;
  const tot = w * h; let acc = 0, lo = 0, hi = 255; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= tot * .02) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= tot * .25) { hi = v; break; } }   // کاغذ معمولاً ۲۵٪ روشن‌ترین‌هاست
  return [lo, Math.max(hi, lo + 30)];
}
function filter(canvas, mode) {
  const w = canvas.width, h = canvas.height, out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d'); g.drawImage(canvas, 0, 0); if (mode === 'color' && false) return out;
  const id = g.getImageData(0, 0, w, h), d = id.data, [lo, hi] = levels(d, w, h), s = 255 / (hi - lo);
  if (mode === 'color') { for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, (d[i + c] - lo) * s)); }
  else if (mode === 'gray') { for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, ((d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29 >> 8) - lo) * s)); d[i] = d[i + 1] = d[i + 2] = v; } }
  else {   // سیاه‌وسفید با آستانه‌ی محلی (انتگرال تصویر)، برای سایه و نور ناهموار
    const gray = new Uint8Array(w * h), I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29 >> 8; gray[y * w + x] = v; row += v; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const r = Math.max(8, Math.round(Math.min(w, h) / 24));
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), area = (x1 - x0) * (y1 - y0);
        const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / area, v = gray[y * w + x] < m - 12 ? 0 : 255, i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; } }
  }
  g.putImageData(id, 0, 0); return out;
}

/* ----- رابط ----- */
function open(o) {   // o = { fa, say, onDone(file) }
  const fa = o.fa || (x => x), pages = []; let src = null, quad = null, warped = null, mode = 'color', step = 'pick';
  const root = document.createElement('div'); root.className = 'scn'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'اسکن سند');
  root.innerHTML = '<header><button type="button" class="x" aria-label="بستن">✕</button><b>اسکن سند</b><span class="cnt"></span></header><div class="stg"></div><div class="strip"></div><footer></footer>' +
    '<input type="file" accept="image/*" capture="environment" hidden class="cam"><input type="file" accept="image/*" hidden class="gal">';
  document.body.appendChild(root); const stg = root.querySelector('.stg'), foot = root.querySelector('footer'), strip = root.querySelector('.strip');
  const close = () => { root.remove(); }, btn = (t, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls || ''; b.textContent = t; b.onclick = fn; foot.appendChild(b); return b; };
  root.querySelector('.x').onclick = () => { if (!pages.length || confirm('برگ‌های اسکن‌شده ذخیره نمی‌شوند. بسته شود؟')) close(); };
  const drawStrip = () => {
    root.querySelector('.cnt').textContent = pages.length ? fa(pages.length) + ' برگ' : ''; strip.textContent = '';
    pages.forEach((p, i) => { const t = document.createElement('div'); t.className = 'th'; const im = document.createElement('img'); im.src = p.url; im.alt = 'برگ ' + fa(i + 1); const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'حذف برگ ' + fa(i + 1));
      x.onclick = () => { URL.revokeObjectURL(p.url); pages.splice(i, 1); drawStrip(); if (step === 'pick') go('pick'); }; t.append(im, x); strip.appendChild(t); });
  };
  async function load(file) {
    const bm = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, MAXSRC / Math.max(bm.width, bm.height));
    src = document.createElement('canvas'); src.width = Math.round(bm.width * k); src.height = Math.round(bm.height * k); src.getContext('2d').drawImage(bm, 0, 0, src.width, src.height); bm.close && bm.close();
    const m = .06, W = src.width, H = src.height; quad = [[W * m, H * m], [W * (1 - m), H * m], [W * (1 - m), H * (1 - m)], [W * m, H * (1 - m)]];
    go('crop');
  }
  const cam = root.querySelector('.cam'), gal = root.querySelector('.gal');
  [cam, gal].forEach(i => { i.onchange = async () => { const f = i.files[0]; i.value = ''; if (f) { try { await load(f); } catch (e) { o.say('این عکس باز نشد'); } } }; });

  function go(s) {
    step = s; stg.textContent = ''; foot.textContent = ''; drawStrip();
    if (s === 'pick') {
      const d = document.createElement('div'); d.className = 'pick'; d.innerHTML = '<p>' + (pages.length ? 'برگ بعدی را اضافه کن یا کار را تمام کن.' : 'از سند عکس بگیر؛ کاغذ را روی سطح تیره و در نور یکنواخت بگذار.') + '</p>'; stg.appendChild(d);
      btn('عکس از دوربین', 'pri', () => cam.click()); btn('انتخاب از گالری', '', () => gal.click());
      if (pages.length) btn('پایان و ساخت PDF', 'pri', finish);
    } else if (s === 'crop') cropUI();
    else filterUI();
  }
  function cropUI() {
    const box = document.createElement('div'); box.className = 'crop'; const cv = document.createElement('canvas'), ov = document.createElement('canvas'); box.append(cv, ov); stg.appendChild(box);
    const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = 'چهار گوشه‌ی کاغذ را بکش'; stg.appendChild(hint);
    const fit = () => {
      const r = stg.getBoundingClientRect(), k = Math.min((r.width - 20) / src.width, (r.height - 50) / src.height), w = Math.floor(src.width * k), h = Math.floor(src.height * k);
      [cv, ov].forEach(c => { c.width = w; c.height = h; c.style.width = w + 'px'; c.style.height = h + 'px'; }); box.style.width = w + 'px'; box.style.height = h + 'px'; cv.getContext('2d').drawImage(src, 0, 0, w, h); paint(); return k;
    };
    const handles = quad.map((_, i) => { const hd = document.createElement('i'); hd.setAttribute('aria-label', 'گوشه‌ی ' + fa(i + 1)); box.appendChild(hd); return hd; });
    let k = 1;
    const paint = () => {
      k = ov.width / src.width; const g = ov.getContext('2d'); g.clearRect(0, 0, ov.width, ov.height);
      g.save(); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, ov.width, ov.height); g.globalCompositeOperation = 'destination-out'; g.beginPath(); quad.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] * k, p[1] * k)); g.closePath(); g.fill(); g.restore();
      g.strokeStyle = '#6ea0ff'; g.lineWidth = 2; g.beginPath(); quad.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] * k, p[1] * k)); g.closePath(); g.stroke();
      handles.forEach((hd, i) => { hd.style.left = quad[i][0] * k + 'px'; hd.style.top = quad[i][1] * k + 'px'; });
    };
    handles.forEach((hd, i) => {
      hd.onpointerdown = e => { e.preventDefault(); hd.setPointerCapture(e.pointerId); hd.classList.add('on'); };
      hd.onpointermove = e => { if (!hd.hasPointerCapture(e.pointerId)) return; const r = box.getBoundingClientRect(); quad[i] = [Math.max(0, Math.min(src.width, (e.clientX - r.left) / k)), Math.max(0, Math.min(src.height, (e.clientY - r.top) / k))]; paint(); };
      hd.onpointerup = hd.onpointercancel = () => hd.classList.remove('on');
    });
    requestAnimationFrame(fit);
    btn('صاف کن', 'pri', () => { try { warped = warp(src, quad); mode = 'color'; go('filter'); } catch (e) { o.say('صاف کردن نشد'); } });
    btn('عکس دیگر', '', () => go('pick'));
  }
  function filterUI() {
    const cv = document.createElement('canvas'); cv.className = 'res'; stg.appendChild(cv);
    const show = () => { const f = filter(warped, mode); cv.width = f.width; cv.height = f.height; cv.getContext('2d').drawImage(f, 0, 0); cv._f = f; foot.querySelectorAll('.m').forEach(b => b.classList.toggle('on', b.dataset.m === mode)); };
    [['color', 'رنگی'], ['gray', 'خاکستری'], ['bw', 'سیاه‌وسفید']].forEach(([m, t]) => { const b = btn(t, 'm', () => { mode = m; show(); }); b.dataset.m = m; });
    btn('افزودن این برگ', 'pri', async () => {
      const blob = await new Promise(r => cv._f.toBlob(r, 'image/jpeg', .82)); pages.push({ blob, w: cv._f.width, h: cv._f.height, url: URL.createObjectURL(blob) }); go('pick');
    });
    btn('گوشه‌ها', '', () => go('crop')); show();
  }
  async function finish() {
    if (!pages.length) return; const b = foot.querySelector('.pri:last-child'); if (b) { b.disabled = true; b.textContent = 'در حال ساخت PDF…'; }
    const jp = []; for (const p of pages) jp.push({ w: p.w, h: p.h, pw: 595.28, ph: 595.28 * p.h / p.w, bytes: new Uint8Array(await p.blob.arrayBuffer()) });
    const pdf = window.NotesPDF.fromJpegs(jp), d = new Date(), z = x => String(x).padStart(2, '0');
    const file = new File([pdf], 'اسکن ' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + z(d.getMinutes()) + '.pdf', { type: 'application/pdf' });
    pages.forEach(p => URL.revokeObjectURL(p.url)); close(); o.onDone(file);
  }
  go('pick');
}
window.Scan = { open, _warp: warp, _filter: filter };
})();
