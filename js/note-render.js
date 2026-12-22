// Notizen zeichnen: Papier, Striche, Formen, Text und Bilder. Wird vom Editor, für Vorschaubilder und für das PDF genutzt.

import { PAGE_W, PAGE_H, inkPath, shapePath, boundsOf, segDist } from './notes.js';

const FONT = '"Rubik", system-ui, sans-serif';
export const LINE = 1.32; // Zeilenhöhe von Textfeldern
const paths = new WeakMap();
const layouts = new WeakMap();
const probe = document.createElement('canvas').getContext('2d');

export const fontOf = (el) => `${el.i ? 'italic ' : ''}${el.b ? 700 : 400} ${el.size}px ${FONT}`;

const pathOf = (el) => {
  let p = paths.get(el);
  if (!p) { p = el.t === 'ink' ? inkPath(el) : shapePath(el); paths.set(el, p); }
  return p;
};

/** Umbruch eines Textfelds. Zeilen, die mit ☐, ☑ oder • beginnen, sind Listenpunkte mit hängendem Einzug. */
export function layoutText(el) {
  const hit = layouts.get(el);
  if (hit) return hit;
  probe.font = fontOf(el);
  const rows = [];
  el.text.split('\n').forEach((raw, src) => {
    const m = /^([☐☑•])\s?/.exec(raw);
    const mark = m ? m[1] : '';
    const indent = mark ? el.size * 1.25 : 0;
    const max = Math.max(el.size, el.w - indent);
    let line = '';
    let first = true;
    const flush = () => { rows.push({ text: line, indent, mark: first ? mark : '', done: mark === '☑', src, width: probe.measureText(line).width }); first = false; line = ''; };
    for (const word of (m ? raw.slice(m[0].length) : raw).split(/(?<=\s)/)) {
      if (line && probe.measureText((line + word).trimEnd()).width > max) flush();
      if (probe.measureText(word.trimEnd()).width <= max) { line += word; continue; }
      for (const ch of word) { // überlanges Wort hart trennen
        if (line && probe.measureText(line + ch).width > max) flush();
        line += ch;
      }
    }
    flush();
  });
  const out = { rows, height: Math.max(1, rows.length) * el.size * LINE };
  layouts.set(el, out);
  return out;
}
export const textHeight = (el) => layoutText(el).height;
export const bounds = (el) => boundsOf(el, textHeight);

/** Zeile (Nummer im Text) des Ankreuzkästchens unter dem Punkt, sonst -1. */
export function checkboxAt(el, x, y) {
  if (el.t !== 'text') return -1;
  const i = Math.floor((y - el.y) / (el.size * LINE));
  const row = layoutText(el).rows[i];
  return row && (row.mark === '☐' || row.mark === '☑') && x >= el.x - el.size * 0.4 && x <= el.x + el.size * 1.3 ? row.src : -1;
}

function drawText(ctx, el) {
  const lh = el.size * LINE;
  ctx.font = fontOf(el);
  ctx.textBaseline = 'alphabetic';
  layoutText(el).rows.forEach((r, i) => {
    const top = el.y + i * lh; const base = top + el.size * 1.0; const x = el.x + r.indent;
    if (el.hl && r.text.trim()) { ctx.fillStyle = el.hl; ctx.fillRect(x - el.size * 0.12, top + el.size * 0.08, r.width + el.size * 0.24, el.size * 1.18); }
    ctx.fillStyle = el.c;
    ctx.strokeStyle = el.c;
    ctx.lineWidth = Math.max(1.2, el.size / 14);
    if (r.mark === '•') { ctx.beginPath(); ctx.arc(el.x + el.size * 0.5, base - el.size * 0.33, el.size * 0.13, 0, 7); ctx.fill(); } else if (r.mark) {
      const s = el.size * 0.78; const bx = el.x + el.size * 0.1; const by = base - s * 0.92;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeRect(bx, by, s, s);
      if (r.done) { ctx.beginPath(); ctx.moveTo(bx + s * 0.2, by + s * 0.52); ctx.lineTo(bx + s * 0.43, by + s * 0.76); ctx.lineTo(bx + s * 0.82, by + s * 0.24); ctx.stroke(); }
    }
    ctx.globalAlpha *= r.done ? 0.55 : 1;
    ctx.fillText(r.text, x, base);
    if (r.text.trim() && (el.u || r.done)) {
      const y = r.done ? base - el.size * 0.3 : base + el.size * 0.14;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r.width, y); ctx.stroke();
    }
    if (r.done) ctx.globalAlpha /= 0.55;
  });
}

export function drawEl(ctx, el, images) {
  ctx.save();
  if (el.t === 'ink') {
    if (el.mark) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.strokeStyle = el.c; ctx.lineWidth = el.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(pathOf(el));
    } else { ctx.fillStyle = el.c; ctx.fill(pathOf(el)); }
  } else if (el.t === 'shape') {
    const p = pathOf(el);
    if (el.fill) { ctx.globalAlpha = 0.18; ctx.fillStyle = el.c; ctx.fill(p); ctx.globalAlpha = 1; }
    ctx.strokeStyle = el.c; ctx.lineWidth = el.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (el.kind === 'dash') { ctx.setLineDash([el.w * 3 + 6, el.w * 2.4 + 6]); }
    ctx.stroke(p);
  } else if (el.t === 'text') drawText(ctx, el);
  else {
    const img = images && images.get(el.img);
    if (img) ctx.drawImage(img, el.x, el.y, el.w, el.h);
    else { ctx.fillStyle = '#e8ebf1'; ctx.fillRect(el.x, el.y, el.w, el.h); }
  }
  ctx.restore();
}

const layerOf = (e) => (e.t === 'img' ? 0 : e.t === 'ink' && e.mark ? 1 : 2);

export function drawPaper(ctx, paper) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.lineWidth = 1.2;
  if (paper === 'lined') {
    ctx.strokeStyle = '#d5deee';
    ctx.beginPath();
    for (let y = 96; y < PAGE_H - 30; y += 48) { ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); }
    ctx.stroke();
  } else if (paper === 'grid') {
    ctx.strokeStyle = '#dde4f0';
    ctx.beginPath();
    for (let x = 25; x < PAGE_W; x += 25) { ctx.moveTo(x, 0); ctx.lineTo(x, PAGE_H); }
    for (let y = 25; y < PAGE_H; y += 25) { ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); }
    ctx.stroke();
  } else if (paper === 'dots') {
    ctx.fillStyle = '#b9c4d8';
    for (let x = 25; x < PAGE_W; x += 25) for (let y = 25; y < PAGE_H; y += 25) ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
  }
}

/**
 * Zeichnet eine Seite in Seiteneinheiten. Reihenfolge: Bilder, Textmarker, alles andere.
 * skip: IDs, die ausgelassen werden; view: sichtbarer Ausschnitt [l, t, r, b] zum Überspringen.
 */
export function drawPage(ctx, page, { images = null, skip = null, view = null } = {}) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, PAGE_W, PAGE_H);
  ctx.clip();
  drawPaper(ctx, page.paper);
  for (let layer = 0; layer < 3; layer++) {
    for (const el of page.els) {
      if (layerOf(el) !== layer || (skip && skip.has(el.id))) continue;
      if (view) { const b = bounds(el); if (b[2] < view[0] || b[0] > view[2] || b[3] < view[1] || b[1] > view[3]) continue; }
      drawEl(ctx, el, images);
    }
  }
  ctx.restore();
}

export function pageCanvas(page, images, scale) {
  const c = document.createElement('canvas');
  c.width = Math.round(PAGE_W * scale);
  c.height = Math.round(PAGE_H * scale);
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  drawPage(ctx, page, { images });
  return c;
}

export const thumbnail = (page, images) => pageCanvas(page, images, 0.26).toDataURL('image/jpeg', 0.72);

/** Trifft ein Punkt das Element (mit Toleranz tol in Seiteneinheiten)? */
export function hitEl(el, x, y, tol) {
  const b = bounds(el);
  if (x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) return false;
  if (el.t === 'ink') {
    const p = el.p; const reach = tol + el.w / 2;
    if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) <= reach;
    for (let i = 3; i < p.length; i += 3) if (segDist(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) <= reach) return true;
    return false;
  }
  if (el.t === 'shape') {
    probe.lineWidth = el.w + tol * 2;
    return probe.isPointInStroke(pathOf(el), x, y) || (!!el.fill && probe.isPointInPath(pathOf(el), x, y));
  }
  return true;
}

/** Oberstes Element unter dem Punkt. */
export function topElAt(page, x, y, tol) {
  for (let layer = 2; layer >= 0; layer--) {
    for (let i = page.els.length - 1; i >= 0; i--) if (layerOf(page.els[i]) === layer && hitEl(page.els[i], x, y, tol)) return page.els[i];
  }
  return null;
}
