// Notizen: Datenmodell und Geometrie (ohne Speicher und ohne Oberfläche).
//
// Eine Notiz besteht aus Seiten. Eine Seite ist PAGE_W × PAGE_H Einheiten groß (A4-Verhältnis) und enthält Elemente:
//   ink    Strich mit dem Stift oder Textmarker: p = [x, y, druck, x, y, druck, ...] (druck 0 bis 1)
//   shape  Form (Linie, Pfeil, Rechteck ...): von (x1, y1) nach (x2, y2)
//   text   Textfeld: x, y, w (Breite), text, size, dazu fett, kursiv, unterstrichen, hinterlegt
//   img    Bild: x, y, w, h und Verweis auf den Bilddatensatz
// Elemente werden nie verändert, sondern ersetzt. Dadurch ist "Rückgängig" nur ein Zurückholen des alten Seitenstands,
// und berechnete Umrisse lassen sich je Element zwischenspeichern.

export const PAGE_W = 1000;
export const PAGE_H = 1414;
export const PAGE_GAP = 28;
export const MAX_PAGES = 60;

export const PAPERS = [
  { key: 'lined', label: 'Liniert' },
  { key: 'grid', label: 'Kariert' },
  { key: 'dots', label: 'Gepunktet' },
  { key: 'blank', label: 'Blanko' },
];

export const KINDS = [
  { key: 'gespraech', label: 'Gespräch' },
  { key: 'konferenz', label: 'Konferenz' },
  { key: 'unterricht', label: 'Unterricht' },
  { key: 'sonstiges', label: 'Sonstiges' },
];
export const kindLabel = (key) => (KINDS.find((k) => k.key === key) || KINDS[3]).label;

export const PEN_COLORS = [
  { c: '#1b2333', label: 'Schwarz' }, { c: '#1f4fc4', label: 'Blau' }, { c: '#c62828', label: 'Rot' }, { c: '#1b7f3b', label: 'Grün' },
  { c: '#d26a00', label: 'Orange' }, { c: '#7a3fb0', label: 'Violett' }, { c: '#6b7280', label: 'Grau' },
];
export const MARK_COLORS = [
  { c: '#ffe14d', label: 'Gelb' }, { c: '#a6ec7a', label: 'Hellgrün' }, { c: '#ffb0d2', label: 'Rosa' },
  { c: '#9fdcff', label: 'Hellblau' }, { c: '#ffc27a', label: 'Orange' }, { c: '#d6bcff', label: 'Flieder' },
];
/** Farbtafel für "Weitere Farben": Reihen von hell nach dunkel. */
export const PALETTE = [
  ['#ffffff', '#d9dde5', '#a7afbd', '#6b7280', '#3b4354', '#1b2333'],
  ['#ffc9c4', '#f58478', '#e53935', '#c62828', '#8e1b1b', '#5c1010'],
  ['#ffd9b0', '#ffab5c', '#f57c00', '#d26a00', '#994c00', '#5f2f00'],
  ['#fff0a8', '#ffe14d', '#f5c400', '#c99a00', '#8f6d00', '#574200'],
  ['#d0f2be', '#8fd96a', '#4caf50', '#1b7f3b', '#135c2b', '#0b3a1b'],
  ['#bdeee6', '#5fd0be', '#12a594', '#00796b', '#00564c', '#003630'],
  ['#c5e6ff', '#7bbcf5', '#2f86e0', '#1f4fc4', '#173a91', '#0e2459'],
  ['#e4d4ff', '#b78df0', '#8e5bd6', '#7a3fb0', '#552a80', '#351a52'],
  ['#ffd0e4', '#f783b4', '#e0448a', '#b8256a', '#83184b', '#530d2e'],
];
export const PALETTE_ROWS = ['Grau', 'Rot', 'Orange', 'Gelb', 'Grün', 'Türkis', 'Blau', 'Violett', 'Pink'];

export const PEN_WIDTHS = [2, 3.5, 6, 10];
export const MARK_WIDTHS = [16, 26, 40];
export const ERASER_WIDTHS = [14, 28, 60];
export const TEXT_SIZES = [{ s: 20, label: 'Klein' }, { s: 28, label: 'Normal' }, { s: 40, label: 'Groß' }, { s: 58, label: 'Sehr groß' }];

export const SHAPES = [
  { key: 'arrow', label: 'Pfeil' }, { key: 'darrow', label: 'Doppelpfeil' }, { key: 'line', label: 'Linie' }, { key: 'dash', label: 'Gestrichelte Linie' },
  { key: 'rect', label: 'Rechteck' }, { key: 'ellipse', label: 'Kreis oder Ellipse' }, { key: 'tri', label: 'Dreieck' }, { key: 'diamond', label: 'Raute' },
  { key: 'bubble', label: 'Sprechblase' }, { key: 'star', label: 'Stern' }, { key: 'check', label: 'Haken' }, { key: 'cross', label: 'Kreuz' },
];
const LINEAR = new Set(['arrow', 'darrow', 'line', 'dash']);
const FILLABLE = new Set(['rect', 'ellipse', 'tri', 'diamond', 'bubble', 'star']);
export const isLinear = (kind) => LINEAR.has(kind);
export const isFillable = (kind) => FILLABLE.has(kind);

let seq = 0;
export const elId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
export const newPage = (paper = 'lined', els = []) => ({ id: elId(), paper, els });

// ---------------------------------------------------------------- Prüfen, Packen, Entpacken

const num = (v, lo, hi, fallback = null) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const LIM = 20000;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const color = (c, fallback = '#1b2333') => (typeof c === 'string' && COLOR_RE.test(c) ? c.toLowerCase() : fallback);
const r1 = (v) => Math.round(v * 10) / 10;

/** Punkte platzsparend: ganze Zehntel, jeweils als Unterschied zum vorigen Punkt. */
export function packPoints(p) {
  const out = [];
  let x = 0; let y = 0; let q = 0;
  for (let i = 0; i < p.length; i += 3) {
    const nx = Math.round(p[i] * 10); const ny = Math.round(p[i + 1] * 10); const nq = Math.round(p[i + 2] * 100);
    out.push(nx - x, ny - y, nq - q);
    x = nx; y = ny; q = nq;
  }
  return out;
}

export function unpackPoints(d) {
  const out = [];
  let x = 0; let y = 0; let q = 0;
  for (let i = 0; i + 2 < d.length; i += 3) {
    if (!Number.isFinite(d[i]) || !Number.isFinite(d[i + 1]) || !Number.isFinite(d[i + 2])) return null;
    x += d[i]; y += d[i + 1]; q += d[i + 2];
    out.push(x / 10, y / 10, q / 100);
  }
  return out.length ? out : null;
}

function cleanEl(e) {
  if (!e || typeof e !== 'object') return null;
  const id = typeof e.id === 'string' && e.id ? e.id.slice(0, 40) : elId();
  if (e.t === 'ink') {
    const p = Array.isArray(e.d) ? unpackPoints(e.d) : null;
    if (!p) return null;
    return { id, t: 'ink', mark: !!e.mark, c: color(e.c), w: num(e.w, 0.5, 200, 3.5), p };
  }
  const box = ['x1', 'y1', 'x2', 'y2'].map((k) => num(e[k], -LIM, LIM));
  if (e.t === 'shape') {
    if (box.includes(null) || !SHAPES.some((s) => s.key === e.kind)) return null;
    const out = { id, t: 'shape', kind: e.kind, c: color(e.c), w: num(e.w, 0.5, 200, 3.5), x1: box[0], y1: box[1], x2: box[2], y2: box[3] };
    if (e.fill && isFillable(e.kind)) out.fill = true;
    return out;
  }
  const x = num(e.x, -LIM, LIM); const y = num(e.y, -LIM, LIM); const w = num(e.w, 5, LIM);
  if (x === null || y === null || w === null) return null;
  if (e.t === 'text') {
    if (typeof e.text !== 'string') return null;
    const out = { id, t: 'text', x, y, w, text: e.text.slice(0, 20000), size: num(e.size, 6, 400, 28), c: color(e.c) };
    for (const k of ['b', 'i', 'u']) if (e[k]) out[k] = true;
    if (typeof e.hl === 'string' && COLOR_RE.test(e.hl)) out.hl = e.hl.toLowerCase();
    return out;
  }
  if (e.t === 'img') {
    const hh = num(e.h, 5, LIM);
    if (hh === null || typeof e.img !== 'string' || !/^[\w-]{1,64}$/.test(e.img)) return null;
    return { id, t: 'img', x, y, w, h: hh, img: e.img };
  }
  return null;
}

/** Liest Seiten aus dem gespeicherten Format. Unbekanntes wird verworfen, eine Notiz hat immer mindestens eine Seite. */
export function readPages(raw) {
  const pages = (Array.isArray(raw) ? raw : []).slice(0, MAX_PAGES).filter((p) => p && typeof p === 'object').map((p) => ({
    id: typeof p.id === 'string' && p.id ? p.id.slice(0, 40) : elId(),
    paper: PAPERS.some((x) => x.key === p.paper) ? p.paper : 'lined',
    els: (Array.isArray(p.els) ? p.els : []).map(cleanEl).filter(Boolean),
  }));
  return pages.length ? pages : [newPage()];
}

const round = (e, keys) => { const o = { ...e }; for (const k of keys) o[k] = r1(o[k]); return o; };
export function writePages(pages) {
  return pages.map((pg) => ({
    id: pg.id,
    paper: pg.paper,
    els: pg.els.map((e) => {
      if (e.t === 'ink') { const { p, ...rest } = e; return { ...rest, d: packPoints(p) }; }
      if (e.t === 'shape') return round(e, ['x1', 'y1', 'x2', 'y2']);
      return round(e, e.t === 'img' ? ['x', 'y', 'w', 'h'] : ['x', 'y', 'w', 'size']);
    }),
  }));
}

/** Angaben für die Übersicht (Titel, Art, Klasse, Kind, Datum). */
export function cleanHead(raw, id) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return {
    id,
    title: str(o.title, 160),
    kind: KINDS.some((k) => k.key === o.kind) ? o.kind : 'sonstiges',
    classId: str(o.classId, 64),
    studentId: str(o.studentId, 64),
    pinned: !!o.pinned,
    createdAt: num(o.createdAt, 0, 1e14, 0),
    updatedAt: num(o.updatedAt, 0, 1e14, 0),
    pages: num(o.pages, 1, MAX_PAGES, 1),
    text: str(o.text, 4000), // getippter Text, für die Suche
    thumb: typeof o.thumb === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]*$/.test(o.thumb) && o.thumb.length < 200000 ? o.thumb : '',
  };
}

export const typedText = (pages) => pages.flatMap((p) => p.els).filter((e) => e.t === 'text').map((e) => e.text).join('\n').slice(0, 4000);
export const imagesOf = (pages) => new Set(pages.flatMap((p) => p.els).filter((e) => e.t === 'img').map((e) => e.img));

/** Vorlage "Gesprächsnotiz": Überschriften, dazwischen freie Zeilen zum Schreiben. */
export function talkTemplate(dateText) {
  const head = (y, text) => ({ id: elId(), t: 'text', x: 60, y, w: 880, text, size: 26, c: '#1f4fc4', b: true });
  const rule = (y) => ({ id: elId(), t: 'shape', kind: 'line', c: '#a7afbd', w: 2, x1: 60, y1: y, x2: 940, y2: y });
  return newPage('lined', [
    head(60, `Datum: ${dateText}`), head(108, 'Teilnehmende:'), head(204, 'Anlass:'), rule(306),
    head(324, 'Notizen'), rule(930), head(948, 'Vereinbarungen'), rule(1220), head(1238, 'Nächster Schritt / Termin:'),
  ]);
}

// ---------------------------------------------------------------- Geometrie

/** Glättet einen Strich: weiche Kurve durch die Mitten der Punkte. Ergebnis wieder als [x, y, druck, ...]. */
export function smooth(p) {
  const n = p.length / 3;
  if (n < 3) return p;
  const out = [p[0], p[1], p[2]];
  let mx = p[0]; let my = p[1]; let mq = p[2];
  for (let i = 1; i < n - 1; i++) {
    const cx = p[i * 3]; const cy = p[i * 3 + 1]; const cq = p[i * 3 + 2];
    const ex = (cx + p[i * 3 + 3]) / 2; const ey = (cy + p[i * 3 + 4]) / 2; const eq = (cq + p[i * 3 + 5]) / 2;
    const steps = Math.max(1, Math.min(8, Math.round((Math.hypot(cx - mx, cy - my) + Math.hypot(ex - cx, ey - cy)) / 5)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps; const u = 1 - t;
      out.push(u * u * mx + 2 * u * t * cx + t * t * ex, u * u * my + 2 * u * t * cy + t * t * ey, u * u * mq + 2 * u * t * cq + t * t * eq);
    }
    mx = ex; my = ey; mq = eq;
  }
  out.push(p[p.length - 3], p[p.length - 2], p[p.length - 1]);
  return out;
}

/** Strichbreite aus dem Druck: ohne Druckmessung (Finger, Maus) ist druck 0,5 und die Breite genau w. */
export const inkWidth = (w, q) => w * (0.4 + 1.2 * q);

/**
 * Umriss eines Strichs mit veränderlicher Breite. Alle Teilflächen haben dieselbe Umlaufrichtung,
 * deshalb entstehen auch bei Schleifen keine Löcher.
 */
export function inkPath(el) {
  const path = new Path2D();
  if (el.mark) {
    const s = smooth(el.p);
    path.moveTo(s[0], s[1]);
    for (let i = 3; i < s.length; i += 3) path.lineTo(s[i], s[i + 1]);
    if (s.length === 3) path.lineTo(s[0] + 0.1, s[1]);
    return path;
  }
  const s = smooth(el.p);
  const pts = [];
  for (let i = 0; i < s.length; i += 3) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(s[i] - last[0], s[i + 1] - last[1]) > 0.15) pts.push([s[i], s[i + 1], inkWidth(el.w, s[i + 2]) / 2]);
  }
  const dot = (q) => { path.moveTo(q[0] + q[2], q[1]); path.arc(q[0], q[1], q[2], 0, Math.PI * 2); path.closePath(); };
  if (pts.length === 1) { dot([pts[0][0], pts[0][1], pts[0][2] * 1.2]); return path; }
  const dir = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0]; const dy = pts[i + 1][1] - pts[i][1]; const l = Math.hypot(dx, dy);
    dir.push([dx / l, dy / l]);
  }
  const nor = pts.map((_, i) => {
    const a = dir[Math.max(0, i - 1)]; const b = dir[Math.min(dir.length - 1, i)];
    const x = a[0] + b[0]; const y = a[1] + b[1]; const l = Math.hypot(x, y);
    const sharp = a[0] * b[0] + a[1] * b[1] < 0.88;
    return { sharp, n: l > 0.01 ? [y / l, -x / l] : [b[1], -b[0]] };
  });
  dot(pts[0]);
  dot(pts[pts.length - 1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]; const b = pts[i + 1];
    const own = [dir[i][1], -dir[i][0]];
    const na = nor[i].sharp ? own : nor[i].n; const nb = nor[i + 1].sharp ? own : nor[i + 1].n;
    path.moveTo(a[0] + na[0] * a[2], a[1] + na[1] * a[2]);
    path.lineTo(b[0] + nb[0] * b[2], b[1] + nb[1] * b[2]);
    path.lineTo(b[0] - nb[0] * b[2], b[1] - nb[1] * b[2]);
    path.lineTo(a[0] - na[0] * a[2], a[1] - na[1] * a[2]);
    path.closePath();
    if (nor[i + 1].sharp && i + 1 < pts.length - 1) dot(b);
  }
  return path;
}

export function shapePath(el) {
  const p = new Path2D();
  const { kind, x1, y1, x2, y2 } = el;
  const l = Math.min(x1, x2); const t = Math.min(y1, y2); const w = Math.abs(x2 - x1); const hh = Math.abs(y2 - y1);
  const poly = (list, close = true) => { list.forEach(([a, b], i) => (i ? p.lineTo(l + a * w, t + b * hh) : p.moveTo(l + a * w, t + b * hh))); if (close) p.closePath(); };
  if (LINEAR.has(kind)) {
    p.moveTo(x1, y1);
    p.lineTo(x2, y2);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const tip = (x, y, ang) => {
      const s = Math.min(len * 0.45, 12 + el.w * 3.2);
      p.moveTo(x - s * Math.cos(ang - 0.5), y - s * Math.sin(ang - 0.5));
      p.lineTo(x, y);
      p.lineTo(x - s * Math.cos(ang + 0.5), y - s * Math.sin(ang + 0.5));
    };
    const a = Math.atan2(y2 - y1, x2 - x1);
    if (len > 1 && kind !== 'line' && kind !== 'dash') { tip(x2, y2, a); if (kind === 'darrow') tip(x1, y1, a + Math.PI); }
  } else if (kind === 'rect') p.rect(l, t, w, hh);
  else if (kind === 'ellipse') p.ellipse(l + w / 2, t + hh / 2, w / 2, hh / 2, 0, 0, Math.PI * 2);
  else if (kind === 'tri') poly([[0.5, 0], [1, 1], [0, 1]]);
  else if (kind === 'diamond') poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
  else if (kind === 'check') poly([[0, 0.55], [0.36, 1], [1, 0]], false);
  else if (kind === 'cross') { poly([[0, 0], [1, 1]], false); poly([[1, 0], [0, 1]], false); }
  else if (kind === 'star') poly(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.2 : 0.5; const a = -Math.PI / 2 + (i * Math.PI) / 5; return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]; }));
  else if (kind === 'bubble') {
    const b = t + hh * 0.78; const r = Math.min(w, hh * 0.78) * 0.2;
    p.moveTo(l + r, t);
    p.arcTo(l + w, t, l + w, b, r); p.arcTo(l + w, b, l, b, r);
    p.lineTo(l + w * 0.42, b); p.lineTo(l + w * 0.2, t + hh); p.lineTo(l + w * 0.24, b);
    p.arcTo(l, b, l, t, r); p.arcTo(l, t, l + w, t, r);
    p.closePath();
  }
  return p;
}

const boxCache = new WeakMap();
/** Umgebendes Rechteck [links, oben, rechts, unten]. Die Höhe von Textfeldern liefert textHeight (siehe note-render.js). */
export function boundsOf(el, textHeight = () => 40) {
  const hit = boxCache.get(el);
  if (hit) return hit;
  let b;
  if (el.t === 'ink') {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < el.p.length; i += 3) {
      b[0] = Math.min(b[0], el.p[i]); b[1] = Math.min(b[1], el.p[i + 1]); b[2] = Math.max(b[2], el.p[i]); b[3] = Math.max(b[3], el.p[i + 1]);
    }
    const m = el.mark ? el.w / 2 : el.w * 0.8;
    b = [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  } else if (el.t === 'shape') {
    const m = el.w / 2 + (LINEAR.has(el.kind) ? 6 : 0);
    b = [Math.min(el.x1, el.x2) - m, Math.min(el.y1, el.y2) - m, Math.max(el.x1, el.x2) + m, Math.max(el.y1, el.y2) + m];
  } else if (el.t === 'text') b = [el.x, el.y, el.x + el.w, el.y + textHeight(el)];
  else b = [el.x, el.y, el.x + el.w, el.y + el.h];
  boxCache.set(el, b);
  return b;
}

/** Gemeinsames Rechteck mehrerer Elemente. */
export const unionBounds = (els, th) => els.reduce((a, e) => { const b = boundsOf(e, th); return a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b; }, null);

export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Verschiebt und skaliert ein Element um den Ankerpunkt (ax, ay). Breiten wachsen mit dem Mittel der Faktoren mit. */
export function transformEl(el, { dx = 0, dy = 0, sx = 1, sy = 1, ax = 0, ay = 0 }) {
  const X = (x) => ax + (x - ax) * sx + dx;
  const Y = (y) => ay + (y - ay) * sy + dy;
  const k = Math.sqrt(Math.abs(sx * sy));
  if (el.t === 'ink') {
    const p = el.p.slice();
    for (let i = 0; i < p.length; i += 3) { p[i] = X(p[i]); p[i + 1] = Y(p[i + 1]); }
    return { ...el, p, w: el.w * k };
  }
  if (el.t === 'shape') return { ...el, x1: X(el.x1), y1: Y(el.y1), x2: X(el.x2), y2: Y(el.y2) };
  if (el.t === 'text') return { ...el, x: X(el.x), y: Y(el.y), w: el.w * sx, size: el.size * sy };
  return { ...el, x: X(el.x), y: Y(el.y), w: el.w * sx, h: el.h * sy };
}

/** Radiert einen Strich genau: Punkte im Umkreis r fallen weg, der Rest bleibt als einzelne Striche. null = nicht getroffen. */
export function eraseInk(el, x, y, r) {
  const reach = r + el.w / 2;
  const p = el.p;
  const n = p.length / 3;
  // Lange Abstände erst unterteilen, damit auch schnell gezogene Striche sauber getrennt werden
  const step = Math.max(2, r / 3);
  let touched = n === 1 && Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 0; i < n - 1 && !touched; i++) touched = segDist(x, y, p[i * 3], p[i * 3 + 1], p[i * 3 + 3], p[i * 3 + 4]) <= reach;
  if (!touched) return null;
  const parts = [];
  let cur = [];
  const push = (a, b, q) => {
    if (Math.hypot(a - x, b - y) <= reach) { if (cur.length) parts.push(cur); cur = []; } else cur.push(a, b, q);
  };
  push(p[0], p[1], p[2]);
  for (let i = 1; i < n; i++) {
    const [ax, ay, aq, bx, by, bq] = [p[i * 3 - 3], p[i * 3 - 2], p[i * 3 - 1], p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const near = segDist(x, y, ax, ay, bx, by) <= reach;
    const k = near ? Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step)) : 1;
    for (let s = 1; s <= k; s++) push(ax + ((bx - ax) * s) / k, ay + ((by - ay) * s) / k, aq + ((bq - aq) * s) / k);
  }
  if (cur.length) parts.push(cur);
  return parts.filter((q) => q.length >= 6).map((q) => ({ ...el, id: elId(), p: q }));
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Liegt ein Element (überwiegend) in der Lasso-Fläche? */
export function inLasso(el, poly, th) {
  if (el.t === 'ink') {
    let hit = 0;
    for (let i = 0; i < el.p.length; i += 3) if (pointInPolygon(el.p[i], el.p[i + 1], poly)) hit++;
    return hit / (el.p.length / 3) > 0.6;
  }
  const b = boundsOf(el, th);
  return pointInPolygon((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, poly);
}

/**
 * Formerkennung: Wer am Ende eines Strichs kurz anhält, bekommt statt des Strichs die gerade Linie, den Kreis,
 * das Rechteck oder das Dreieck. Rückgabe: Form { kind, x1, y1, x2, y2 } oder null.
 */
export function recognizeShape(p) {
  const pts = [];
  for (let i = 0; i < p.length; i += 3) pts.push([p[i], p[i + 1]]);
  if (pts.length < 4) return null;
  const [ax, ay] = pts[0]; const [bx, by] = pts[pts.length - 1];
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const gap = Math.hypot(bx - ax, by - ay);
  if (len < 30) return null;
  if (gap > len * 0.88) {
    const off = Math.max(...pts.map(([x, y]) => segDist(x, y, ax, ay, bx, by)));
    if (off < Math.max(6, gap * 0.09)) return { kind: 'line', x1: ax, y1: ay, x2: bx, y2: Math.abs(by - ay) < gap * 0.07 ? ay : by };
    return null;
  }
  if (gap > len * 0.22) return null;
  const xs = pts.map((q) => q[0]); const ys = pts.map((q) => q[1]);
  const l = Math.min(...xs); const t = Math.min(...ys); const r = Math.max(...xs); const b = Math.max(...ys);
  const w = r - l; const hh = b - t;
  if (w < 20 || hh < 20) return null;
  const mean = (f) => pts.reduce((a, q) => a + f(q), 0) / pts.length;
  const ell = mean(([x, y]) => Math.abs(Math.hypot((x - (l + r) / 2) / (w / 2), (y - (t + b) / 2) / (hh / 2)) - 1)) / 2;
  const box = mean(([x, y]) => Math.min((x - l) / w, (r - x) / w, (y - t) / hh, (b - y) / hh));
  const tri = mean(([x, y]) => Math.min(segDist(x, y, l, b, r, b), segDist(x, y, l, b, (l + r) / 2, t), segDist(x, y, r, b, (l + r) / 2, t)) / Math.max(w, hh));
  const best = Math.min(ell, box, tri);
  if (best > 0.07) return null;
  return { kind: best === ell ? 'ellipse' : best === box ? 'rect' : 'tri', x1: l, y1: t, x2: r, y2: b };
}
