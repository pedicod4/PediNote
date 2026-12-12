/* خروجی PDF: هر صفحه روی بوم رسم می‌شود (پس شکل‌گیری حروف فارسی را خود مرورگر درست انجام می‌دهد)
   و به‌صورت تصویر JPEG داخل یک فایل PDF ساده گذاشته می‌شود. بدون کتابخانه‌ی خارجی. متن داخل PDF قابل انتخاب نیست. */
(function () {
'use strict';
const PW = 1240, PH = 1754, M = 96, CW = PW - 2 * M, BOTTOM = PH - M - 40;   // A4 در ۱۵۰ نقطه در اینچ
const INK = '#14191a', SUB = '#6b7673', ACC = '#2c4a8c';
const PEN = ['#171c1d', '#1d3fae', '#c42b32'], HL = ['#ffd23f', '#5fd38d', '#ff7eb6', '#6ec1ff'];
const FONT = 'Vazirmatn, Tahoma, "Segoe UI", sans-serif';
const RTL = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const clock = (ms, fa) => { const s = Math.floor((ms || 0) / 1000), p = x => String(x).padStart(2, '0'); return fa(p(Math.floor(s / 60)) + ':' + p(s % 60)); };

async function make(note, o) {
  const fa = o.fa || (x => x), only = o.only == null ? null : o.only;
  try { await Promise.all([document.fonts.load('400 30px Vazirmatn'), document.fonts.load('700 42px Vazirmatn')]); } catch (e) {}
  const jpgs = []; let cv = null, g = null, y = 0, num = 0;

  async function endPage() {
    g.direction = 'rtl'; g.textAlign = 'center'; g.fillStyle = SUB; g.font = '400 22px ' + FONT;
    g.fillText((o.title || '') + ' · ' + fa(num), PW / 2, PH - M + 6);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.86));
    jpgs.push({ w: PW, h: PH, bytes: new Uint8Array(await blob.arrayBuffer()) });
    cv = null;
  }
  async function newPage() {
    if (cv) await endPage();
    cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, PW, PH); g.textBaseline = 'alphabetic'; y = M; num++;
  }
  async function room(h) { if (!cv || y + h > BOTTOM) await newPage(); }

  function lines(text, maxW) {
    const out = [];
    String(text).split('\n').forEach(par => {
      if (!par.trim()) { out.push(''); return; }
      let line = '';
      for (let w of par.split(' ')) {
        while (g.measureText(w).width > maxW) {                       // کلمه‌ی خیلی بلند: تکه‌تکه
          let k = w.length; while (k > 1 && g.measureText(w.slice(0, k)).width > maxW) k--;
          if (line) { out.push(line); line = ''; }
          out.push(w.slice(0, k)); w = w.slice(k);
        }
        const t = line ? line + ' ' + w : w;
        if (g.measureText(t).width <= maxW || !line) line = t; else { out.push(line); line = w; }
      }
      out.push(line);
    });
    return out;
  }
  async function para(text, font, lh, indentRight, color) {
    g.font = font; const rtl = RTL.test(text), W = CW - indentRight, ls = lines(text, W);
    for (const l of ls) {
      await room(lh); g.font = font; g.fillStyle = color || INK; g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = rtl ? 'right' : 'left';
      g.fillText(l, rtl ? M + CW - indentRight : M, y + lh * 0.72); y += lh;
    }
    return rtl;
  }

  async function image(b) {
    let bmp = null;
    try { const r = await fetch('/api/files/' + b.fid, { credentials: 'same-origin' }); if (r.ok) bmp = await createImageBitmap(await r.blob()); } catch (e) {}
    if (!bmp) { await para('[تصویر: ' + (b.name || '') + ']', '400 26px ' + FONT, 44, 0, SUB); return; }
    const k = Math.min(1, CW / bmp.width, 760 / bmp.height), w = bmp.width * k, h = bmp.height * k;
    await room(h + 24); g.drawImage(bmp, M + (CW - w) / 2, y + 8, w, h); y += h + 24; bmp.close && bmp.close();
  }

  async function table(b) {   // جدول: ستون اول سمت راست (فارسی)، خطوط شبکه، ردیف جمع
    const cols = b.rows[0].length, W = CW / cols, FS = '400 28px ' + FONT, LH = 42;
    const body = b.rows.slice(), sums = b.sum && b.sum.some(Boolean) ? b.sum.map((on, c) => { if (!on) return ''; let t = 0, k = 0; b.rows.forEach(r => { const v = parseFloat(String(r[c]).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[,٬،\s]/g, '')); if (!isNaN(v)) { t += v; k++; } }); return k ? o.fa((Math.round(t * 1e6) / 1e6).toLocaleString('en-US')) : '—'; }) : null;
    if (sums) body.push(sums);
    for (let r = 0; r < body.length; r++) {
      g.font = FS; const cells = body[r].map(t => lines(String(t), W - 20)), h = Math.max(...cells.map(l => l.length)) * LH + 14; await room(h + 2);
      cells.forEach((ls, c) => {
        const x = M + CW - (c + 1) * W; g.strokeStyle = '#9aa5a1'; g.lineWidth = 2; g.strokeRect(x, y, W, h);
        if (sums && r === body.length - 1) { g.fillStyle = 'rgba(44,74,140,.08)'; g.fillRect(x + 1, y + 1, W - 2, h - 2); }
        g.font = (sums && r === body.length - 1 ? '700 ' : '400 ') + '28px ' + FONT; g.fillStyle = INK; ls.forEach((l, i) => { const rtl = RTL.test(l); g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = rtl ? 'right' : 'left'; g.fillText(l, rtl ? x + W - 10 : x + 10, y + 7 + LH * (i + .72)); });
      });
      y += h;
    }
    y += 22;
  }

  async function textPage(pg) {
    for (const b of pg.blocks) {
      if (b.t === 'text') {
        if (b.s === 'h') { y += 14; await para(b.v || '', '700 42px ' + FONT, 66, 0, INK); }
        else await para(b.v || '', '400 30px ' + FONT, 52, 0);
      } else if (b.t === 'list') {
        const kind = b.kind || 'check';
        for (let i = 0; i < b.items.length; i++) {
          const it = b.items[i]; await room(52);
          const top = y; g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = 3;
          if (kind === 'check') {
            g.strokeRect(M + CW - 30, top + 12, 26, 26);
            if (it.done) { g.beginPath(); g.moveTo(M + CW - 25, top + 26); g.lineTo(M + CW - 18, top + 34); g.lineTo(M + CW - 8, top + 17); g.stroke(); }
          } else {
            g.font = '700 30px ' + FONT; g.direction = 'rtl'; g.textAlign = 'right'; g.fillText(kind === 'number' ? fa(i + 1) + '.' : '•', M + CW, top + 37);
          }
          await para(it.text || '', '400 30px ' + FONT, 52, 56, it.done && kind === 'check' ? SUB : INK);
        }
        y += 6;
      } else if (b.t === 'draw') {
        const k = CW / 360, h = Math.min(b.h * k, 1200), s = h / b.h; await room(h + 24);
        const c = document.createElement('canvas'); c.width = 360 * s; c.height = h; window.paintDraw(c.getContext('2d'), b, s, '#171c1d');
        g.drawImage(c, M, y + 8); y += h + 24;
      }
      else if (b.t === 'table') await table(b);
      else if (b.t === 'img') await image(b);
      else if (b.t === 'mark') await para('▶ نشانه‌ی صدا ' + clock(b.at, fa), '400 24px ' + FONT, 40, 0, ACC);
    }
  }

  function drawStroke(s) {
    const p = s.p, m = p.length / 3;
    if (s.h) {
      g.save(); g.globalAlpha = 0.42; g.strokeStyle = g.fillStyle = HL[(s.k || 0) % 4]; g.lineCap = g.lineJoin = 'round'; g.lineWidth = s.w;
      if (m === 1) { g.beginPath(); g.arc(p[0], p[1], s.w / 2, 0, 6.2832); g.fill(); }
      else {
        g.beginPath(); g.moveTo(p[0], p[1]);
        for (let i = 1; i < m - 1; i++) g.quadraticCurveTo(p[3 * i], p[3 * i + 1], (p[3 * i] + p[3 * i + 3]) / 2, (p[3 * i + 1] + p[3 * i + 4]) / 2);
        g.lineTo(p[3 * m - 3], p[3 * m - 2]); g.stroke();
      }
      g.restore(); return;
    }
    const wd = pr => s.w * (0.4 + pr / 100 * 1.2); g.strokeStyle = g.fillStyle = PEN[s.k] || PEN[0]; g.lineCap = g.lineJoin = 'round';
    if (m === 1) { g.beginPath(); g.arc(p[0], p[1], wd(p[2]) / 2, 0, 6.2832); g.fill(); return; }
    let cx = p[0], cy = p[1];
    for (let i = 1; i < m - 1; i++) {
      const mx = (p[3 * i] + p[3 * i + 3]) / 2, my = (p[3 * i + 1] + p[3 * i + 4]) / 2;
      g.lineWidth = wd(p[3 * i + 2]); g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(p[3 * i], p[3 * i + 1], mx, my); g.stroke(); cx = mx; cy = my;
    }
    g.lineWidth = wd(p[3 * m - 1]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(p[3 * m - 3], p[3 * m - 2]); g.stroke();
  }
  async function inkPage(pg) {
    const k = CW / 1000, off = pg.stamp ? 76 : 0, put = s => s.o ? window.drawObj(g, s, 1, '#171c1d') : drawStroke(s), U = (BOTTOM - M) / k;
    let maxY = 0; pg.strokes.forEach(s => { for (let i = 1; i < s.p.length; i += 3) maxY = Math.max(maxY, s.p[i]); });
    (pg.marks || []).forEach(m => { maxY = Math.max(maxY, m.y + 20); });
    const count = Math.max(1, Math.ceil((maxY + 40 + off) / U));
    for (let sl = 0; sl < count; sl++) {
      await newPage();
      if (sl === 0 && pg.stamp) { g.direction = 'rtl'; g.textAlign = 'right'; g.fillStyle = ACC; g.font = '500 30px ' + FONT; g.fillText(pg.stamp, M + CW, M + 34); }
      g.save(); g.beginPath(); g.rect(M, M, CW, BOTTOM - M); g.clip();
      g.translate(M, M - sl * U * k + off * k); g.scale(k, k);
      pg.strokes.forEach(s => { if (s.h) drawStroke(s); }); pg.strokes.forEach(s => { if (!s.h) put(s); });
      (pg.marks || []).forEach(m => {
        g.fillStyle = ACC; g.beginPath(); g.roundRect ? g.roundRect(m.x - 6, m.y - 13, 70, 26, 13) : g.rect(m.x - 6, m.y - 13, 70, 26); g.fill();
        g.fillStyle = '#fff'; g.font = '700 14px ' + FONT; g.direction = 'ltr'; g.textAlign = 'left'; g.fillText('▶ ' + clock(m.at, x => x), m.x + 4, m.y + 5);
      });
      g.restore();
    }
  }

  const list = only == null ? note.pages.map((p, i) => i) : [only], tags = (note.tags || []).join('، ');
  let first = true;
  for (let n = 0; n < list.length; n++) {
    const pg = note.pages[list[n]]; if (!pg) continue;
    if (o.onProgress) o.onProgress(n + 1, list.length);
    if (pg.kind === 'ink') { await inkPage(pg); }
    else {
      await newPage();
      if (first) {                                                   // سرتیتر: عنوان و تاریخ
        g.direction = 'rtl'; g.textAlign = 'right'; g.fillStyle = INK; g.font = '700 54px ' + FONT; g.fillText(o.title || '', M + CW, y + 54); y += 84;
        g.fillStyle = SUB; g.font = '400 24px ' + FONT; g.fillText([o.date, tags].filter(Boolean).join(' · '), M + CW, y + 10); y += 40;
        g.strokeStyle = '#cfd5d2'; g.lineWidth = 2; g.beginPath(); g.moveTo(M, y); g.lineTo(M + CW, y); g.stroke(); y += 24;
      }
      await textPage(pg);
    }
    first = false;
  }
  if (!jpgs.length && !cv) await newPage();
  if (cv) await endPage();
  return build(jpgs);
}

function build(jpgs) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
  const obj = (id, body) => { offs[id] = len; push(id + ' 0 obj\n' + body + '\nendobj\n'); };
  push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
  const N = jpgs.length, total = 3 + 3 * N;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [' + jpgs.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + N + ' >>');
  jpgs.forEach((j, i) => {
    const pg = 3 + 3 * i, im = pg + 1, ct = pg + 2, PWd = (j.pw || 595.28).toFixed(2), PHt = (j.ph || 841.89).toFixed(2), content = 'q ' + PWd + ' 0 0 ' + PHt + ' 0 0 cm /Im0 Do Q';
    obj(pg, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PWd + ' ' + PHt + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>');
    offs[im] = len;
    push(im + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + j.w + ' /Height ' + j.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + j.bytes.length + ' >>\nstream\n');
    push(j.bytes); push('\nendstream\nendobj\n');
    obj(ct, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
  });
  const xref = len; let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let id = 1; id < total; id++) x += String(offs[id]).padStart(10, '0') + ' 00000 n \n';
  push(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  return new Blob(parts, { type: 'application/pdf' });
}

window.NotesPDF = { make, fromJpegs: build };   // fromJpegs([{w,h,pw?,ph?,bytes}]): pw/ph اندازه‌ی صفحه به پوینت (پیش‌فرض A4)
})();
