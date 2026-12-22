// Eine Notiz schreiben: Stift, Textmarker, Unterstreichen, Formen, Text, Bilder, Radierer und Auswahl.
//
// Zwei Zeichenflächen liegen übereinander: "base" zeigt den fertigen Stand, "live" den gerade entstehenden Strich, das Lasso
// und die Auswahl. Beim Verschieben und Zoomen werden fertige Seitenbilder bewegt, danach wird einmal scharf nachgezeichnet.
// Sobald ein Stift erkannt wird, zeichnet nur noch der Stift, Finger verschieben die Seite.
// Der Handballen wird daran erkannt, dass der Stift gerade über dem Display schwebt oder eben noch schrieb, dass die
// Auflagefläche groß ist, dass sie neben der letzten Schreibstelle liegt oder dass Android die Berührung abbricht.
// Setzt der Stift auf, während noch etwas aufliegt, war es der Handballen: Die Seite springt dann an ihre alte Stelle zurück.

import { h, clear, uid } from '../util.js';
import { icon, openSheet, field, toast, confirmDialog, sameRoute, hasOverlay } from '../ui.js';
import * as db from '../db.js';
import * as vault from '../vault.js';
import { loadNote, saveNote, deleteNote, setSecret, noteKind } from '../note-store.js';
import {
  PAGE_W, PAGE_H, PAGE_GAP, MAX_PAGES, PAPERS, KINDS, PEN_COLORS, MARK_COLORS, PALETTE, PALETTE_ROWS, PEN_WIDTHS, MARK_WIDTHS, ERASER_WIDTHS, TEXT_SIZES,
  SHAPES, isLinear, isFillable, elId, newPage, typedText, imagesOf, transformEl, eraseInk, inLasso, recognizeShape, unionBounds, shapePath,
} from '../notes.js';
import { drawPage, drawEl, pageCanvas, thumbnail, bounds, textHeight, checkboxAt, hitEl, topElAt, fontOf, LINE } from '../note-render.js';
import { exportNotePdf } from './note-actions.js';
import { ensureVaultOpen } from './vault-sheet.js';
import { people, personFields, secretRow, secureScreen } from './notes.js';

const SAVE_MS = 800;
const HOLD_MS = 550; // so lange am Strichende anhalten, dann wird eine Form daraus
const PEN_GRACE = 700; // ms nach dem letzten Stiftsignal, in denen jede Berührung als Handballen gilt
const PALM_NEAR = 340; // px um die letzte Schreibstelle, dort gilt das länger (PALM_NEAR_MS)
const PALM_NEAR_MS = 2500;
const PALM_SIZE = 56; // px: so groß ist keine Fingerkuppe
const SLOP = 12; // px: erst ab diesem Weg verschiebt der Finger die Seite
const IDLE_MIN = 10; // Minuten: eine offene vertrauliche Notiz sperrt sich nicht mitten im Gespräch
const PREFS = 'notes:prefs';
const DEFAULTS = {
  tool: 'pen', penOnly: null,
  pen: { c: PEN_COLORS[0].c, w: PEN_WIDTHS[1], pressure: true },
  mark: { c: MARK_COLORS[0].c, w: MARK_WIDTHS[1], straight: false },
  under: { c: PEN_COLORS[2].c, w: PEN_WIDTHS[1] },
  shape: { kind: 'arrow', c: PEN_COLORS[2].c, w: PEN_WIDTHS[1], fill: false },
  eraser: { w: ERASER_WIDTHS[1], exact: false },
  text: { c: PEN_COLORS[0].c, size: 28, b: false, i: false, u: false, hl: '' },
};
const TOOLS = [
  { key: 'pen', icon: 'pen', label: 'Stift' }, { key: 'mark', icon: 'marker', label: 'Textmarker' }, { key: 'under', icon: 'underline', label: 'Unterstreichen' },
  { key: 'shape', icon: 'shapes', label: 'Formen' }, { key: 'text', icon: 'text', label: 'Text' }, { key: 'eraser', icon: 'eraser', label: 'Radierer' }, { key: 'lasso', icon: 'lasso', label: 'Auswählen' },
];

let active = null; // { leave() } der offenen Notiz

/** Beim Verlassen der Seite: speichern und alle Beobachter abmelden. */
export function leaveNoteEditor() {
  if (!active) return;
  const a = active;
  active = null;
  a.leave();
}

function lockedView(app, id) {
  const open = async () => { if (await ensureVaultOpen()) renderNoteEditor(app, id); };
  clear(app);
  app.append(
    h('header', { class: 'topbar' }, h('a', { class: 'icon-btn', href: '#/notizen', 'aria-label': 'Zu den Notizen' }, icon('back')), h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Vertrauliche Notiz'))),
    h('main', { class: 'page' }, h('section', { class: 'empty' }, icon('lock', 36), h('h2', {}, 'Diese Notiz ist gesperrt'),
      h('p', {}, 'Sie ist verschlüsselt gespeichert und öffnet sich mit dem Notenpasswort.'),
      h('button', { class: 'btn primary', type: 'button', id: 'ne-unlock', onclick: open }, icon('lock', 18), 'Entsperren'))));
  return open;
}

export async function renderNoteEditor(app, id, isCurrent = sameRoute()) {
  leaveNoteEditor();
  const kind = await noteKind(id);
  if (!isCurrent()) return;
  if (!kind) { location.replace('#/notizen'); return; }
  if (kind === 'secret' && !vault.isUnlocked()) { const open = lockedView(app, id); setTimeout(() => { if (isCurrent() && !hasOverlay()) open(); }, 50); return; }
  let note;
  try {
    const [n, saved] = await Promise.all([loadNote(id), db.metaGet(PREFS, null), document.fonts.load('28px Rubik').catch(() => {}), document.fonts.load('700 28px Rubik').catch(() => {})]);
    note = n;
    if (!isCurrent()) return;
    startEditor(app, note, mergePrefs(saved), isCurrent);
  } catch (e) {
    if (!isCurrent()) return;
    if (e.code === 'locked') { lockedView(app, id); return; }
    clear(app);
    app.append(h('header', { class: 'topbar' }, h('a', { class: 'icon-btn', href: '#/notizen', 'aria-label': 'Zu den Notizen' }, icon('back')), h('h1', { class: 'title' }, 'Notiz')),
      h('main', { class: 'page' }, h('section', { class: 'empty' }, h('h2', {}, 'Notiz nicht lesbar'), h('p', {}, e.message))));
  }
}

function mergePrefs(saved) {
  const out = structuredClone(DEFAULTS);
  for (const [k, v] of Object.entries(saved && typeof saved === 'object' ? saved : {})) {
    if (!(k in out)) continue;
    if (out[k] && typeof out[k] === 'object') Object.assign(out[k], v); else out[k] = v;
  }
  if (!TOOLS.some((t) => t.key === out.tool) || out.tool === 'lasso' || out.tool === 'eraser') out.tool = 'pen';
  return out;
}

function startEditor(app, note, prefs, isCurrent) {
  const head = note.head;
  let secret = note.secret;
  let pages = note.pages;
  const images = new Map(); // Bild-ID -> geladenes Bild
  const newImages = new Map(); // noch nicht gespeicherte Bilder
  const knownImages = new Set(note.images.keys());
  const undo = [];
  const redo = [];
  const view = { s: 1, x: 0, y: 0 };
  let vw = 0; let vh = 0; let dpr = 1;
  let act = null; // laufende Eingabe mit Stift, Finger oder Maus
  let gesture = null; // Verschieben oder Zoomen mit den Fingern
  let sel = null; // { pi, ids:Set, box }
  let edit = null; // { pi, el, area, isNew } offenes Textfeld
  let dirty = false;
  let saveTimer = null;
  let gone = false;
  let thumbOf = pages[0]; // Stand der ersten Seite, zu dem das Vorschaubild passt
  let pen = { t: -1e9, x: 0, y: 0, down: -1e9, near: false }; // letztes Stiftsignal, letzte Schreibstelle, schwebt der Stift?
  let glide = 0;
  let fast = false; // gerade in Bewegung: Seitenbilder statt scharfer Zeichnung
  const touches = new Map();
  const cache = new Map(); // Seite -> { canvas, ref }

  // ---------------------------------------------------------------- Aufbau
  const base = h('canvas', { class: 'ne-canvas' });
  const live = h('canvas', { class: 'ne-canvas ne-live' });
  const bctx = base.getContext('2d');
  const lctx = live.getContext('2d');
  const selBar = h('div', { class: 'ne-selbar', hidden: true, role: 'toolbar', 'aria-label': 'Auswahl' });
  const pageNo = h('div', { class: 'ne-pageno', 'aria-live': 'off' });
  const addBtn = h('button', { class: 'btn ne-add', type: 'button', onclick: () => addPage() }, icon('plus', 18), 'Seite');
  const stage = h('div', { class: 'ne-stage' }, base, live, addBtn, selBar, pageNo);
  const status = h('span', { class: 'subtitle ne-status', role: 'status' }, 'Gespeichert');
  const title = h('input', { class: 'ne-title', type: 'text', value: head.title, maxLength: 160, placeholder: 'Titel', 'aria-label': 'Titel der Notiz', autocomplete: 'off', enterKeyHint: 'done' });
  title.addEventListener('input', () => { head.title = title.value.trim(); touch(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') title.blur(); });
  const btn = (ic, label, onclick, extra = {}) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, title: label, onclick, ...extra }, icon(ic));
  const undoBtn = btn('undo', 'Rückgängig', () => step(undo, redo), { id: 'ne-undo' });
  const redoBtn = btn('redo', 'Wiederholen', () => step(redo, undo), { id: 'ne-redo' });
  const lockIcon = h('span', { class: 'ne-lock', title: 'Vertraulich', hidden: !secret }, icon('lock', 16), h('span', { class: 'sr-only' }, 'Vertraulich'));
  const fingerBtn = h('button', { class: 'ne-tool ne-finger', type: 'button', id: 'ne-finger', onclick: () => setPenOnly(!prefs.penOnly) }, icon('finger', 22), h('span', {}, 'Finger'));
  const imgInput = h('input', { type: 'file', accept: 'image/*', hidden: true, id: 'ne-img' });
  imgInput.addEventListener('change', () => { const f = imgInput.files[0]; imgInput.value = ''; if (f) insertImage(f); });
  const toolBtns = new Map(TOOLS.map((t) => [t.key, h('button', { class: 'ne-tool', type: 'button', dataset: { tool: t.key }, 'aria-label': t.label, title: t.label, onclick: () => setTool(t.key) }, icon(t.icon, 22), h('span', {}, t.label))]));
  const tools = h('div', { class: 'ne-tools', role: 'toolbar', 'aria-label': 'Werkzeuge' },
    ...toolBtns.values(),
    h('button', { class: 'ne-tool', type: 'button', id: 'ne-image', 'aria-label': 'Bild einfügen', title: 'Bild einfügen', onclick: () => { commitText(); imgInput.click(); } }, icon('image', 22), h('span', {}, 'Bild')),
    h('span', { class: 'ne-sep' }), fingerBtn);
  const opts = h('div', { class: 'ne-opts', role: 'toolbar', 'aria-label': 'Farbe und Stärke' });
  const root = h('div', { class: 'note-editor' },
    h('header', { class: 'topbar ne-head' },
      h('a', { class: 'icon-btn', href: '#/notizen', 'aria-label': 'Zu den Notizen' }, icon('back')),
      h('div', { class: 'title-block' }, title, h('span', { class: 'ne-meta' }, lockIcon, status)),
      undoBtn, redoBtn, btn('more', 'Mehr', () => moreSheet(), { id: 'ne-more' })),
    tools, opts, stage, imgInput);
  // Ein Tipp auf die Leisten soll dem offenen Textfeld nicht die Tastatur wegnehmen
  for (const bar of [tools, opts]) bar.addEventListener('mousedown', (e) => { if (edit) e.preventDefault(); });
  clear(app);
  app.append(root);
  document.body.classList.add('note-open');

  // ---------------------------------------------------------------- Ansicht
  const top = (i) => i * (PAGE_H + PAGE_GAP);
  const totalH = () => pages.length * (PAGE_H + PAGE_GAP);
  const toWorld = (cx, cy) => { const r = stage.getBoundingClientRect(); return [(cx - r.left - view.x) / view.s, (cy - r.top - view.y) / view.s]; };
  const pageAt = (wy) => Math.max(0, Math.min(pages.length - 1, Math.floor((wy + PAGE_GAP / 2) / (PAGE_H + PAGE_GAP))));
  const current = () => pageAt((vh * 0.4 - view.y) / view.s);
  const minScale = () => Math.min(0.5, (vw / PAGE_W) * 0.6);

  function clampView() {
    const w = PAGE_W * view.s; const hh = totalH() * view.s + 76;
    view.x = w <= vw ? (vw - w) / 2 : Math.min(24, Math.max(vw - w - 24, view.x));
    view.y = hh <= vh ? Math.min(12, Math.max(12, view.y)) : Math.min(12, Math.max(vh - hh, view.y));
  }

  function resize(first = false) {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const oldW = vw;
    const cy = first ? 0 : -view.y / view.s;
    vw = r.width; vh = r.height; dpr = Math.min(2.5, window.devicePixelRatio || 1);
    for (const c of [base, live]) { c.width = Math.round(vw * dpr); c.height = Math.round(vh * dpr); }
    if (first || Math.abs(oldW - vw) > 1) { view.s = Math.min(1.5, (vw - (vw > 700 ? 40 : 8)) / PAGE_W); view.x = 0; view.y = -cy * view.s; }
    clampView();
    if (edit) revealEdit();
    render();
  }

  // Vom Browser gebündelt: höchstens ein Bild je Bildschirmtakt
  let frame = 0;
  let needBase = false;
  function render(baseToo = true) {
    needBase = needBase || baseToo;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (gone) return; if (needBase) paintBase(); needBase = false; paintLive(); });
  }

  const pageTransform = (ctx, pi) => ctx.setTransform(view.s * dpr, 0, 0, view.s * dpr, view.x * dpr, (view.y + top(pi) * view.s) * dpr);
  const hidden = () => {
    const out = new Set();
    if (edit) out.add(edit.el.id);
    if (act && act.type === 'move') for (const k of sel.ids) out.add(k);
    return out;
  };

  function visiblePages() {
    const out = [];
    for (let i = 0; i < pages.length; i++) {
      const y = view.y + top(i) * view.s;
      if (y < vh && y + PAGE_H * view.s > 0) out.push(i);
    }
    return out;
  }

  function pageImage(i) {
    const hit = cache.get(pages[i].id);
    if (hit && hit.ref === pages[i]) return hit.canvas;
    const canvas = pageCanvas(pages[i], images, Math.min(1.4, Math.max(0.6, view.s * dpr)));
    cache.set(pages[i].id, { canvas, ref: pages[i] });
    while (cache.size > 4) cache.delete(cache.keys().next().value);
    return canvas;
  }

  function paintBase() {
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, base.width, base.height);
    const skip = hidden();
    for (const i of visiblePages()) {
      pageTransform(bctx, i);
      if (fast && !skip.size) { bctx.drawImage(pageImage(i), 0, 0, PAGE_W, PAGE_H); continue; }
      const y0 = -(view.y / view.s) - top(i);
      drawPage(bctx, pages[i], { images, skip, view: [-view.x / view.s, y0, (vw - view.x) / view.s, y0 + vh / view.s] });
    }
    addBtn.style.transform = `translate(${Math.max(12, Math.min(vw - 110, view.x + (PAGE_W * view.s) / 2 - 50))}px, ${view.y + (totalH() - PAGE_GAP) * view.s + 14}px)`;
    addBtn.hidden = pages.length >= MAX_PAGES;
    pageNo.textContent = pages.length > 1 ? `Seite ${current() + 1} von ${pages.length}` : '';
    placeSelBar();
    placeEdit();
  }

  function paintLive() {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, live.width, live.height);
    if (act && act.el) {
      pageTransform(lctx, act.pi);
      lctx.save();
      lctx.beginPath(); lctx.rect(0, 0, PAGE_W, PAGE_H); lctx.clip();
      if (act.el.mark) lctx.globalAlpha = 0.75; // auf der oberen Fläche gibt es nichts zum Multiplizieren
      drawEl(lctx, act.el, images);
      lctx.restore();
    }
    if (act && act.type === 'lasso' && act.pts.length > 1) {
      pageTransform(lctx, act.pi);
      lctx.beginPath();
      act.pts.forEach(([x, y], i) => (i ? lctx.lineTo(x, y) : lctx.moveTo(x, y)));
      lctx.closePath();
      lctx.fillStyle = 'rgba(43, 85, 201, 0.10)'; lctx.fill();
      dashed(2);
    }
    if (act && act.type === 'erase' && act.at) {
      pageTransform(lctx, act.pi);
      lctx.beginPath(); lctx.arc(act.at[0], act.at[1], prefs.eraser.w, 0, 7);
      lctx.fillStyle = 'rgba(120, 130, 150, 0.22)'; lctx.fill();
      lctx.strokeStyle = 'rgba(60, 70, 90, 0.7)'; lctx.lineWidth = 1.5 / view.s; lctx.stroke();
    }
    if (sel) {
      pageTransform(lctx, sel.pi);
      const tf = act && act.type === 'move' ? act.tf : null;
      if (tf) {
        lctx.save();
        lctx.translate(tf.dx + tf.ax * (1 - tf.sx), tf.dy + tf.ay * (1 - tf.sy));
        lctx.scale(tf.sx, tf.sy);
        for (const el of selected()) drawEl(lctx, act.preview || el, images);
        lctx.restore();
      }
      const b = act && act.preview ? bounds(act.preview) : sel.box;
      const B = tf ? [tf.ax + (b[0] - tf.ax) * tf.sx + tf.dx, tf.ay + (b[1] - tf.ay) * tf.sy + tf.dy, tf.ax + (b[2] - tf.ax) * tf.sx + tf.dx, tf.ay + (b[3] - tf.ay) * tf.sy + tf.dy] : b;
      lctx.beginPath(); lctx.rect(B[0] - 6, B[1] - 6, B[2] - B[0] + 12, B[3] - B[1] + 12);
      dashed(1.5);
      if (!tf) for (const k of handles()) { lctx.beginPath(); lctx.arc(k.x, k.y, 11 / view.s, 0, 7); lctx.fillStyle = '#fff'; lctx.fill(); lctx.strokeStyle = '#2b55c9'; lctx.lineWidth = 3 / view.s; lctx.stroke(); }
    }
  }
  function dashed(w) { lctx.save(); lctx.setLineDash([7 / view.s, 5 / view.s]); lctx.strokeStyle = '#2b55c9'; lctx.lineWidth = w / view.s; lctx.stroke(); lctx.restore(); }

  // ---------------------------------------------------------------- Ändern, Rückgängig, Speichern
  function touch() {
    if (gone) return;
    dirty = true;
    status.textContent = 'Wird gespeichert …';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(), SAVE_MS);
  }

  /** Neuer Stand der Seiten. before: Stand für "Rückgängig" (Standard: der bisherige). */
  function change(next, { before = pages, draw = true } = {}) {
    undo.push(before);
    if (undo.length > 150) undo.shift();
    redo.length = 0;
    pages = next;
    syncUndo();
    touch();
    if (draw) render();
  }
  const withEls = (pi, fn, list = pages) => list.map((p, i) => (i === pi ? { ...p, els: fn(p.els) } : p));
  function syncUndo() { undoBtn.disabled = !undo.length; redoBtn.disabled = !redo.length; }

  function step(from, to) {
    commitText();
    if (act || !from.length) return;
    to.push(pages);
    pages = from.pop();
    select(null);
    syncUndo();
    touch();
    clampView();
    render();
  }

  /** Seiten einschließlich eines gerade offenen Textfelds. */
  function snapshot() {
    if (!edit) return pages;
    const el = readEdit();
    return withEls(edit.pi, (els) => (edit.isNew ? (el.text.trim() ? [...els, el] : els) : els.map((e) => (e.id === el.id ? el : e))));
  }

  function save({ thumb = false } = {}) {
    clearTimeout(saveTimer);
    const now = snapshot();
    const stale = thumb && now[0] !== thumbOf;
    if (!dirty && !stale) return Promise.resolve();
    if (dirty) head.updatedAt = Date.now();
    dirty = false;
    head.pages = now.length;
    head.text = typedText(now);
    if (thumb || !head.thumb) { try { head.thumb = thumbnail(now[0], images); thumbOf = now[0]; } catch { /* nur die Vorschau fehlt */ } }
    const add = new Map(newImages);
    let job;
    try {
      job = saveNote({ head, pages: now, secret, images: add });
    } catch (e) { job = Promise.reject(e); }
    return job.then(() => {
      for (const k of add.keys()) newImages.delete(k);
      if (!dirty) status.textContent = 'Gespeichert';
    }, (e) => {
      dirty = true;
      status.textContent = 'Nicht gespeichert';
      if (e.code !== 'locked') toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
    });
  }

  // ---------------------------------------------------------------- Werkzeuge und Einstellungen
  let prefTimer = null;
  function keepPrefs() { clearTimeout(prefTimer); prefTimer = setTimeout(() => db.metaSet(PREFS, structuredClone(prefs)).catch(() => {}), 400); }

  function setTool(key) {
    commitText();
    if (key !== 'lasso') select(null);
    prefs.tool = key;
    keepPrefs();
    drawTools();
    render(false);
  }

  function setPenOnly(on, silent = false) {
    prefs.penOnly = on;
    keepPrefs();
    drawTools();
    if (!silent) toast(on ? 'Nur der Stift schreibt. Mit dem Finger verschiebst du die Seite.' : 'Du kannst jetzt auch mit dem Finger schreiben. Verschieben geht mit zwei Fingern.');
  }

  function drawTools() {
    for (const [k, b] of toolBtns) b.setAttribute('aria-pressed', String(k === prefs.tool));
    fingerBtn.setAttribute('aria-pressed', String(!prefs.penOnly));
    fingerBtn.setAttribute('aria-label', prefs.penOnly ? 'Mit dem Finger schreiben: aus' : 'Mit dem Finger schreiben: an');
    fingerBtn.title = fingerBtn.getAttribute('aria-label');
    stage.dataset.tool = prefs.tool;
    drawOpts();
  }

  const swatches = (list, value, onPick, { custom = true } = {}) => {
    const own = value && !list.some((x) => x.c === value) ? [{ c: value, label: 'Eigene Farbe' }] : [];
    return h('div', { class: 'ne-group', role: 'group', 'aria-label': 'Farbe' },
      [...list, ...own].map((x) => h('button', { class: 'ne-swatch', type: 'button', 'aria-label': x.label, title: x.label, 'aria-pressed': String(x.c === value), dataset: { c: x.c }, onclick: () => onPick(x.c) }, h('span', { style: { background: x.c } }))),
      custom ? h('button', { class: 'ne-swatch more', type: 'button', 'aria-label': 'Weitere Farben', title: 'Weitere Farben', onclick: () => paletteSheet(value, onPick) }, icon('palette', 20)) : null);
  };
  const widths = (list, value, onPick, max) => h('div', { class: 'ne-group', role: 'group', 'aria-label': 'Stärke' },
    list.map((w, i) => h('button', { class: 'ne-width', type: 'button', 'aria-label': `Stärke ${i + 1} von ${list.length}`, 'aria-pressed': String(w === value), onclick: () => onPick(w) },
      h('span', { style: { height: `${Math.max(2, (w / max) * 20)}px` } }))));
  const toggle = (label, on, onPick, extra = {}) => h('button', { class: 'ne-toggle', type: 'button', 'aria-pressed': String(!!on), onclick: () => onPick(!on), ...extra }, label);

  function paletteSheet(value, onPick) {
    const sh = openSheet({ title: 'Farbe wählen', size: 'small' });
    sh.body.append(h('div', { class: 'ne-palette' }, PALETTE.flatMap((row, r) => row.map((c, i) => h('button', {
      class: 'ne-swatch', type: 'button', 'aria-label': `${PALETTE_ROWS[r]} ${i + 1}`, 'aria-pressed': String(c === value), dataset: { c }, onclick: () => { sh.close(); onPick(c); },
    }, h('span', { style: { background: c } }))))));
  }

  function drawOpts() {
    const t = prefs.tool;
    const p = prefs[t];
    const set = (patch) => { Object.assign(p, patch); keepPrefs(); drawOpts(); };
    const out = [];
    if (t === 'pen') out.push(swatches(PEN_COLORS, p.c, (c) => set({ c })), widths(PEN_WIDTHS, p.w, (w) => set({ w }), 10), toggle('Druckstärke', p.pressure, (v) => set({ pressure: v }), { title: 'Fester drücken schreibt dicker' }));
    else if (t === 'mark') out.push(swatches(MARK_COLORS, p.c, (c) => set({ c })), widths(MARK_WIDTHS, p.w, (w) => set({ w }), 40), toggle('Gerade', p.straight, (v) => set({ straight: v })));
    else if (t === 'under') out.push(swatches(PEN_COLORS, p.c, (c) => set({ c })), widths(PEN_WIDTHS, p.w, (w) => set({ w }), 10));
    else if (t === 'shape') {
      out.push(h('div', { class: 'ne-group', role: 'group', 'aria-label': 'Form' }, SHAPES.map((s) => h('button', { class: 'ne-shape', type: 'button', 'aria-label': s.label, title: s.label, dataset: { kind: s.key }, 'aria-pressed': String(s.key === p.kind), onclick: () => set({ kind: s.key }) }, shapeIcon(s.key)))),
        swatches(PEN_COLORS, p.c, (c) => set({ c })), widths(PEN_WIDTHS, p.w, (w) => set({ w }), 10));
      if (isFillable(p.kind)) out.push(toggle('Gefüllt', p.fill, (v) => set({ fill: v })));
    } else if (t === 'eraser') {
      out.push(widths(ERASER_WIDTHS, p.w, (w) => set({ w }), 60),
        h('div', { class: 'ne-group' }, toggle('Ganze Striche', !p.exact, () => set({ exact: false })), toggle('Genau', p.exact, () => set({ exact: true }))),
        h('button', { class: 'ne-toggle', type: 'button', onclick: () => clearPage() }, 'Seite leeren'));
    } else if (t === 'lasso') {
      if (sel) out.push(swatches(PEN_COLORS, '', (c) => recolor(c)));
      else out.push(h('span', { class: 'ne-hint' }, 'Etwas antippen oder einkreisen, dann verschieben, vergrößern, umfärben oder löschen.'));
    } else if (t === 'text') {
      const cur = edit ? edit.el : p;
      const put = (patch) => { if (edit) { edit.el = { ...readEdit(), ...patch }; styleEdit(); touch(); } set(patch); if (edit) edit.area.focus({ preventScroll: true }); };
      out.push(
        h('div', { class: 'ne-group', role: 'group', 'aria-label': 'Schrift' },
          toggle(h('b', {}, 'F'), cur.b, (v) => put({ b: v }), { 'aria-label': 'Fett' }), toggle(h('i', {}, 'K'), cur.i, (v) => put({ i: v }), { 'aria-label': 'Kursiv' }), toggle(h('u', {}, 'U'), cur.u, (v) => put({ u: v }), { 'aria-label': 'Unterstrichen' })),
        h('div', { class: 'ne-group', role: 'group', 'aria-label': 'Schriftgröße' }, TEXT_SIZES.map((s, i) => toggle(h('span', { style: { fontSize: `${13 + i * 4}px` } }, 'A'), Math.abs(cur.size - s.s) < 1, () => put({ size: s.s }), { 'aria-label': s.label }))),
        swatches(PEN_COLORS, cur.c, (c) => put({ c })),
        h('div', { class: 'ne-group', role: 'group', 'aria-label': 'Hinterlegen' }, h('button', { class: 'ne-swatch hl none', type: 'button', 'aria-label': 'Nicht hinterlegt', 'aria-pressed': String(!cur.hl), title: 'Nicht hinterlegt', onclick: () => put({ hl: '' }) }, h('span', {}, 'A')),
          MARK_COLORS.slice(0, 4).map((x) => h('button', { class: 'ne-swatch hl', type: 'button', 'aria-label': `${x.label} hinterlegt`, title: `${x.label} hinterlegt`, 'aria-pressed': String(cur.hl === x.c), onclick: () => put({ hl: x.c }) }, h('span', { style: { background: x.c } }, 'A')))),
        h('div', { class: 'ne-group' }, h('button', { class: 'ne-toggle', type: 'button', disabled: !edit, onclick: () => prefixLines('• ') }, '• Liste'), h('button', { class: 'ne-toggle', type: 'button', disabled: !edit, onclick: () => prefixLines('☐ ') }, '☑ Checkliste')));
    }
    opts.replaceChildren(...out);
  }

  function shapeIcon(kindKey) {
    const c = h('canvas', { width: 60, height: 60, 'aria-hidden': 'true' });
    const x = c.getContext('2d');
    x.scale(2, 2); x.lineWidth = 2; x.lineCap = 'round'; x.lineJoin = 'round';
    x.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#000';
    if (kindKey === 'dash') x.setLineDash([4, 4]);
    x.stroke(shapePath(isLinear(kindKey) ? { kind: kindKey, x1: 5, y1: 25, x2: 25, y2: 5, w: kindKey === 'line' ? 2 : -0.8 } : { kind: kindKey, x1: 5, y1: 6, x2: 25, y2: 24, w: 2 }));
    return c;
  }

  // ---------------------------------------------------------------- Eingabe
  const penErases = (e) => e.pointerType === 'pen' && (!!(e.buttons & 32) || !!(e.buttons & 2) || e.button === 5);
  const local = (e, pi) => { const [x, y] = toWorld(e.clientX, e.clientY); return [x, y - top(pi)]; };
  const quill = (e) => (e.pointerType === 'pen' && prefs.pen.pressure && e.pressure > 0 ? Math.min(1, e.pressure) : 0.5);

  function onDown(e) {
    if (e.target.closest && e.target.closest('.ne-selbar, .ne-add, .ne-text')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (document.activeElement === title) title.blur();
    cancelAnimationFrame(glide);
    glide = 0;
    try { stage.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
    if (e.pointerType === 'pen') {
      if (prefs.penOnly === null) setPenOnly(true);
      sawPen(e, true);
      palmDown();
      if (rolled && e.timeStamp - rolled.t < 250) { Object.assign(view, rolled.start); clampView(); render(); } // Handballen kurz aufgesetzt und weggerutscht
      rolled = null;
    }
    if (e.pointerType === 'touch') {
      if (act && !act.touch) return;
      if (prefs.penOnly && isPalm(e)) { palmDown(); return; }
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (prefs.penOnly && touches.size === 1 && onSelection(e)) { begin(e, 'lasso'); return; } // die Auswahl lässt sich immer mit dem Finger anfassen
      if (prefs.penOnly || touches.size > 1) {
        if (act) { if (act.touch && act.travel > 40 && touches.size === 2) return; cancelAct(); }
        startGesture(e);
        return;
      }
    }
    if (act) return;
    begin(e);
  }

  /** Merkt sich, wann und wo der Stift zuletzt zu spüren war (auch schwebend, ohne Berührung). */
  function sawPen(e, down = false) {
    pen.t = e.timeStamp;
    pen.near = e.type !== 'pointerleave' && e.type !== 'pointerout' && e.type !== 'pointercancel';
    if (down) { pen.down = e.timeStamp; pen.x = e.clientX; pen.y = e.clientY; }
  }
  const isLarge = (e) => Math.max(e.width || 0, e.height || 0) > PALM_SIZE;
  function isPalm(e) {
    if (isLarge(e)) return true;
    const since = e.timeStamp - pen.t;
    if (since < (pen.near ? 2000 : PEN_GRACE)) return true;
    if (prefs.tool === 'lasso' || prefs.tool === 'text') return false; // hier wird nicht geschrieben
    return e.timeStamp - pen.down < PALM_NEAR_MS && Math.hypot(e.clientX - pen.x, e.clientY - pen.y) < PALM_NEAR;
  }
  /** Was gerade mit Berührung läuft, war der Handballen: alles zurück auf den Stand davor. */
  function palmDown() {
    if (gesture) { Object.assign(view, gesture.start); gesture = null; fast = false; clampView(); render(); }
    if (act && act.touch) cancelAct();
    touches.clear();
  }

  function begin(e, forced = '') {
    const [, wy] = toWorld(e.clientX, e.clientY);
    const wasEditing = !!edit;
    const pi = pageAt(wy);
    const [x, y] = local(e, pi);
    const common = { id: e.pointerId, pi, touch: e.pointerType === 'touch', travel: 0, cx: e.clientX, cy: e.clientY, x0: x, y0: y };
    let tool = forced || prefs.tool;
    if (penErases(e)) tool = 'eraser';
    if (tool !== 'text') commitText();
    if (tool === 'pen' || (tool === 'mark' && !prefs.mark.straight)) {
      const m = tool === 'mark';
      act = { ...common, type: 'ink', el: { id: elId(), t: 'ink', mark: m, c: prefs[tool].c, w: prefs[tool].w, p: [x, y, m ? 0.5 : quill(e)] } };
      armHold();
    } else if (tool === 'mark') {
      act = { ...common, type: 'line', el: { id: elId(), t: 'ink', mark: true, c: prefs.mark.c, w: prefs.mark.w, p: [x, y, 0.5, x, y, 0.5] } };
    } else if (tool === 'under') {
      act = { ...common, type: 'line', el: { id: elId(), t: 'shape', kind: 'line', c: prefs.under.c, w: prefs.under.w, x1: x, y1: y, x2: x, y2: y } };
    } else if (tool === 'shape') {
      const s = prefs.shape;
      act = { ...common, type: 'shape', el: { id: elId(), t: 'shape', kind: s.kind, c: s.c, w: s.w, ...(s.fill && isFillable(s.kind) ? { fill: true } : {}), x1: x, y1: y, x2: x, y2: y } };
    } else if (tool === 'eraser') {
      act = { ...common, type: 'erase', before: pages, at: [x, y] };
      eraseAt(x, y);
    } else if (tool === 'lasso') beginLasso(common, x, y);
    else {
      commitText();
      act = { ...common, type: 'tap', wasEditing };
    }
    render(false);
  }

  /** Was liegt unter dem Punkt: ein Griff der Auswahl, ihre Fläche ('') oder nichts (null)? Griffe sind 34 px weit greifbar, bei kleinen Elementen von innen weniger. */
  function gripAt(x, y) {
    if (!sel) return null;
    const b = sel.box;
    const inside = x > b[0] && x < b[2] && y > b[1] && y < b[3];
    const reach = inside ? Math.min(34 / view.s, Math.max(8 / view.s, Math.min(b[2] - b[0], b[3] - b[1]) * 0.3)) : 34 / view.s;
    let best = null;
    for (const k of handles()) { const d = Math.hypot(k.x - x, k.y - y); if (d < reach && (!best || d < best.d)) best = { k: k.k, d }; }
    if (best) return best.k;
    const pad = 16 / view.s;
    return x > b[0] - pad && x < b[2] + pad && y > b[1] - pad && y < b[3] + pad ? '' : null;
  }
  /** Liegt die Berührung auf der Auswahl oder einem Griff? */
  function onSelection(e) {
    if (!sel || edit) return false;
    const [x, y] = local(e, sel.pi);
    return gripAt(x, y) !== null;
  }
  function grab(common, grip) {
    const b = sel.box;
    const west = grip === 'nw' || grip === 'sw'; const north = grip === 'nw' || grip === 'ne';
    act = { ...common, type: 'move', grip, tf: { dx: 0, dy: 0, sx: 1, sy: 1, ax: west ? b[2] : b[0], ay: north ? b[3] : b[1] } };
    selBar.hidden = true;
    render();
  }

  function beginLasso(common, x, y) {
    if (sel) {
      const [sx, sy] = [x, y + top(common.pi) - top(sel.pi)]; // Griffe können über den Seitenrand ragen
      const grip = gripAt(sx, sy);
      if (grip !== null) { grab({ ...common, pi: sel.pi, x0: sx, y0: sy }, grip); return; }
    }
    // Bilder, Texte und Formen lassen sich ohne vorheriges Antippen direkt ziehen
    const el = topElAt(pages[common.pi], x, y, 6 / view.s);
    if (el && el.t !== 'ink' && checkboxAt(el, x, y) < 0) { select(common.pi, [el.id]); grab({ ...common, fresh: true }, ''); return; }
    select(null);
    act = { ...common, type: 'lasso', pts: [[x, y]] };
  }

  function onMove(e) {
    if (e.pointerType === 'pen') sawPen(e, !!act && act.id === e.pointerId);
    if (e.pointerType === 'touch' && prefs.penOnly && touches.has(e.pointerId) && isLarge(e)) { palmDown(); return; } // die Hand rollt erst nach und nach auf
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (gesture) { moveGesture(e); return; }
    if (!act || act.id !== e.pointerId) return;
    act.travel = Math.max(act.travel, Math.hypot(e.clientX - act.cx, e.clientY - act.cy));
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    const list = events.length ? events : [e];
    const [x, y] = local(e, act.pi);
    if (act.type === 'ink') {
      if (act.snapped) { snapMove(x, y); render(false); return; }
      const p = act.el.p.slice();
      for (const ev of list) {
        const [ex, ey] = local(ev, act.pi);
        const n = p.length;
        const d = Math.hypot(ex - p[n - 3], ey - p[n - 2]);
        if (d < 1.4) continue;
        // leicht geglättet gegen Zittern; der Druck folgt träger als die Lage
        const q = act.el.mark ? 0.5 : p[n - 1] + (quill(ev) - p[n - 1]) * 0.35;
        p.push(p[n - 3] + (ex - p[n - 3]) * 0.72, p[n - 2] + (ey - p[n - 2]) * 0.72, q);
      }
      if (p.length !== act.el.p.length) act.el = { ...act.el, p };
      act.last = [x, y];
      if (!act.holdAt || Math.hypot(e.clientX - act.holdAt[0], e.clientY - act.holdAt[1]) > 5) { act.holdAt = [e.clientX, e.clientY]; armHold(); }
    } else if (act.type === 'line') {
      const dx = x - act.x0; const dy = y - act.y0;
      const y2 = Math.abs(dy) < Math.abs(dx) * 0.21 ? act.y0 : y; // fast waagerecht wird genau waagerecht
      act.el = act.el.t === 'ink' ? { ...act.el, p: [act.x0, act.y0, 0.5, x, y2, 0.5] } : { ...act.el, x2: x, y2 };
    } else if (act.type === 'shape') act.el = shapeTo(act.el, x, y);
    else if (act.type === 'erase') {
      for (const ev of list) {
        const [ex, ey] = local(ev, act.pi);
        const [ax, ay] = act.at;
        const n = Math.max(1, Math.ceil(Math.hypot(ex - ax, ey - ay) / (prefs.eraser.w * 0.7)));
        for (let i = 1; i <= n; i++) eraseAt(ax + ((ex - ax) * i) / n, ay + ((ey - ay) * i) / n);
        act.at = [ex, ey];
      }
    } else if (act.type === 'lasso') act.pts.push([x, y]);
    else if (act.type === 'move') moveSel(x, y);
    render(false);
  }

  function shapeTo(el, x, y) {
    const dx = x - el.x1; const dy = y - el.y1;
    let x2 = x; let y2 = y;
    if (isLinear(el.kind)) {
      if (Math.abs(dy) < Math.abs(dx) * 0.06) y2 = el.y1;
      else if (Math.abs(dx) < Math.abs(dy) * 0.06) x2 = el.x1;
    } else if (Math.abs(Math.abs(dx) - Math.abs(dy)) < Math.max(Math.abs(dx), Math.abs(dy)) * 0.07) y2 = el.y1 + Math.sign(dy) * Math.abs(dx); // fast gleich lang wird genau gleich lang
    return { ...el, x2, y2 };
  }

  let holdTimer = null;
  function armHold() {
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      if (!act || act.type !== 'ink' || act.snapped) return;
      const s = recognizeShape(act.el.p);
      if (!s || (act.el.mark && s.kind !== 'line')) return;
      act.snapped = s;
      act.el = act.el.mark ? { ...act.el, p: [s.x1, s.y1, 0.5, s.x2, s.y2, 0.5] } : { id: act.el.id, t: 'shape', c: act.el.c, w: act.el.w, ...s };
      act.held = act.last;
      try { navigator.vibrate(12); } catch { /* nicht überall */ }
      render(false);
    }, HOLD_MS);
  }
  /** Nach dem Einrasten lässt sich das Ende der Linie noch ziehen. */
  function snapMove(x, y) {
    if (act.snapped.kind !== 'line' || !act.held || Math.hypot(x - act.held[0], y - act.held[1]) < 8 / view.s) return;
    act.held = [-1e6, 0];
    if (act.el.mark) act.el = { ...act.el, p: [act.snapped.x1, act.snapped.y1, 0.5, x, y, 0.5] };
    else act.el = shapeTo(act.el, x, y);
  }

  function eraseAt(x, y) {
    const r = prefs.eraser.w;
    const page = pages[act.pi];
    let hit = false;
    const els = [];
    for (const el of page.els) {
      if (el.t === 'ink' && prefs.eraser.exact) {
        const parts = eraseInk(el, x, y, r);
        if (parts) { hit = true; els.push(...parts); } else els.push(el);
      } else if ((el.t === 'text' || el.t === 'img') || !hitEl(el, x, y, r)) els.push(el); // Text und Bilder löscht man über die Auswahl
      else hit = true;
    }
    if (hit) { pages = withEls(act.pi, () => els); render(); }
  }

  function onUp(e) {
    if (e.type === 'pointercancel' && gesture && touches.has(e.pointerId)) { palmDown(); return; } // Android hat den Handballen erkannt
    touches.delete(e.pointerId);
    if (gesture) { endGesture(e); return; }
    if (!act || act.id !== e.pointerId) return;
    if (e.pointerType === 'pen') sawPen(e, true);
    clearTimeout(holdTimer);
    const a = act;
    if (e.type === 'pointercancel' && a.type !== 'ink' && a.type !== 'erase') { cancelAct(); return; }
    act = null;
    if (a.type === 'ink' || a.type === 'line' || a.type === 'shape') {
      if (a.type === 'ink' && !a.snapped && a.last && a.el.p.length > 3) a.el = { ...a.el, p: [...a.el.p, a.last[0], a.last[1], a.el.p[a.el.p.length - 1]] };
      if (a.type !== 'ink' && a.travel < 6) { render(false); return; } // nur getippt
      const next = withEls(a.pi, (els) => [...els, a.el]);
      const quick = !a.el.mark && !frame && !needBase;
      change(next, { draw: !quick });
      if (quick) { // nur den neuen Strich ergänzen statt alles neu zu zeichnen
        pageTransform(bctx, a.pi);
        bctx.save(); bctx.beginPath(); bctx.rect(0, 0, PAGE_W, PAGE_H); bctx.clip();
        drawEl(bctx, a.el, images);
        bctx.restore();
        paintLive();
      }
    } else if (a.type === 'erase') {
      if (pages !== a.before) change(pages, { before: a.before });
      else render(false);
    } else if (a.type === 'lasso') endLasso(a);
    else if (a.type === 'move') endMove(a);
    else tapText(a);
  }

  function cancelAct() {
    clearTimeout(holdTimer);
    if (act && act.type === 'erase') pages = act.before;
    act = null;
    render();
  }

  // ----- Finger: verschieben, zoomen, mit zwei Fingern tippen = rückgängig
  let rolled = null; // eben beendetes Verschieben: { t, start }, falls es doch der Handballen war
  const spread = () => {
    const p = [...touches.values()];
    const c = [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
    return { c, d: p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0, n: p.length };
  };
  function startGesture(e) {
    const s = spread();
    gesture = { t0: gesture ? gesture.t0 : e.timeStamp, start: gesture ? gesture.start : { ...view }, last: s, max: Math.max(s.n, gesture ? gesture.max : 0), travel: gesture ? gesture.travel : 0, vy: 0, vx: 0, t: e.timeStamp, go: !!gesture && gesture.go, zoom: false, d0: s.d, c0: s.c, last2: Math.max(s.d, gesture ? gesture.last2 : 0) };
    rolled = null;
    fast = true;
  }
  function moveGesture(e) {
    if (!touches.has(e.pointerId)) return;
    const s = spread();
    const g = gesture;
    if (s.n !== g.last.n) { g.last = s; g.d0 = s.d; g.c0 = s.c; g.zoom = false; return; }
    if (!g.go) { // erst nach einem deutlichen Weg bewegen, und dann ohne Sprung
      if (Math.hypot(s.c[0] - g.c0[0], s.c[1] - g.c0[1]) < SLOP && Math.abs(s.d - g.d0) < SLOP) return;
      g.go = true;
      g.travel = SLOP;
      g.last = s;
      g.t = e.timeStamp;
      return;
    }
    const r = stage.getBoundingClientRect();
    if (!g.zoom && Math.abs(s.d - g.d0) > 18) { g.zoom = true; g.last = { ...g.last, d: s.d }; }
    const k = g.zoom && s.d && g.last.d ? s.d / g.last.d : 1;
    zoomAt(g.last.c[0] - r.left, g.last.c[1] - r.top, k);
    const dx = s.c[0] - g.last.c[0]; const dy = s.c[1] - g.last.c[1];
    view.x += dx; view.y += dy;
    const dt = Math.max(1, e.timeStamp - g.t);
    g.vx = g.vx * 0.6 + (dx / dt) * 0.4; g.vy = g.vy * 0.6 + (dy / dt) * 0.4; g.t = e.timeStamp;
    g.travel += Math.hypot(dx, dy) + Math.abs(s.d - g.last.d);
    g.last = s;
    clampView();
    render();
  }
  function endGesture(e) {
    const g = gesture;
    if (touches.size) { g.last = spread(); g.d0 = g.last.d; g.c0 = g.last.c; g.zoom = false; return; }
    gesture = null;
    if (g.go && g.max === 1 && g.travel < 60) rolled = { t: e.timeStamp, start: g.start };
    if (g.max === 2 && !g.go && g.last2 > 60 && e.timeStamp - g.t0 < 300) { fast = false; step(undo, redo); render(); return; }
    if (g.max === 1 && !g.go && e.timeStamp - g.t0 < 400) { fast = false; fingerTap(e); render(); return; }
    let { vx, vy } = g;
    if (e.timeStamp - g.t > 60 || Math.hypot(vx, vy) < 0.15) { settle(); return; }
    let last = performance.now();
    const roll = (now) => {
      const dt = Math.min(40, now - last);
      last = now;
      view.x += vx * dt; view.y += vy * dt;
      clampView();
      const k = 0.996 ** dt;
      vx *= k; vy *= k;
      if (gone) return;
      if (Math.hypot(vx, vy) < 0.03) { glide = 0; settle(); return; }
      paintBase(); paintLive();
      glide = requestAnimationFrame(roll);
    };
    glide = requestAnimationFrame(roll);
  }
  function settle() { fast = false; render(); }

  /** Im Stiftmodus hakt der Finger Kästchen ab, wählt mit dem Auswahlwerkzeug und bearbeitet mit dem Textwerkzeug. */
  function fingerTap(e) {
    const [, wy] = toWorld(e.clientX, e.clientY);
    const pi = pageAt(wy);
    const [x, y] = local(e, pi);
    if (prefs.tool === 'text') { const was = !!edit; commitText(); tapText({ pi, x0: x, y0: y, travel: 0, wasEditing: was }); return; }
    if (prefs.tool === 'lasso') { endLasso({ pi, x0: x, y0: y, travel: 0, pts: [] }); return; }
    const el = topElAt(pages[pi], x, y, 8);
    if (el) toggleCheck(pi, el, x, y);
  }

  function zoomAt(px, py, k) {
    const s = Math.min(5, Math.max(minScale(), view.s * k));
    const f = s / view.s;
    view.x = px - (px - view.x) * f; view.y = py - (py - view.y) * f; view.s = s;
  }
  let wheelTimer = null;
  function onWheel(e) {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    if (e.ctrlKey) zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY / 240));
    else { view.x -= e.deltaX; view.y -= e.deltaY; }
    clampView();
    fast = true;
    render();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(settle, 140);
  }

  // ---------------------------------------------------------------- Auswahl
  const selected = () => (sel ? pages[sel.pi].els.filter((e) => sel.ids.has(e.id)) : []);
  function select(pi, ids = []) {
    const had = !!sel;
    sel = pi === null || !ids.length ? null : { pi, ids: new Set(ids) };
    if (sel) sel.box = unionBounds(selected(), textHeight);
    if (had || sel) { drawOpts(); placeSelBar(); render(); }
  }
  function handles() {
    const els = selected();
    const b = sel.box;
    const one = els.length === 1 ? els[0] : null;
    if (one && one.t === 'shape' && isLinear(one.kind)) return [{ k: 'p1', x: one.x1, y: one.y1 }, { k: 'p2', x: one.x2, y: one.y2 }];
    const out = [{ k: 'nw', x: b[0] - 6, y: b[1] - 6 }, { k: 'ne', x: b[2] + 6, y: b[1] - 6 }, { k: 'sw', x: b[0] - 6, y: b[3] + 6 }, { k: 'se', x: b[2] + 6, y: b[3] + 6 }];
    if (one && one.t === 'text') out.push({ k: 'e', x: b[2] + 6, y: (b[1] + b[3]) / 2 });
    return out;
  }
  function moveSel(x, y) {
    const b = sel.box; const tf = act.tf;
    const dx = x - act.x0; const dy = y - act.y0;
    const one = sel.ids.size === 1 ? selected()[0] : null;
    if (!act.grip) { tf.dx = dx; tf.dy = dy; return; }
    if (act.grip === 'p1') act.preview = { ...one, x1: one.x1 + dx, y1: one.y1 + dy };
    else if (act.grip === 'p2') act.preview = shapeTo(one, one.x2 + dx, one.y2 + dy);
    else if (act.grip === 'e') act.preview = { ...one, w: Math.max(one.size * 2, one.w + dx) };
    else {
      const w = Math.max(1, b[2] - b[0]); const hh = Math.max(1, b[3] - b[1]);
      const ox = act.grip === 'nw' || act.grip === 'sw' ? -dx : dx; const oy = act.grip === 'nw' || act.grip === 'ne' ? -dy : dy;
      const least = Math.min(1, 24 / Math.max(w, hh));
      if (one && one.t === 'shape') { tf.sx = Math.max(least, (w + ox) / w); tf.sy = Math.max(least, (hh + oy) / hh); } else { // Seitenverhältnis bleibt
        tf.sx = Math.max(least, ((w + ox) * w + (hh + oy) * hh) / (w * w + hh * hh)); tf.sy = tf.sx;
      }
    }
  }
  function endMove(a) {
    if (a.travel < 6 && a.fresh) { placeSelBar(); render(); return; } // eben erst angetippt: nur auswählen
    if (a.travel < 6) { // nur getippt: Text öffnen oder Kästchen abhaken
      const el = topElAt(pages[a.pi], a.x0, a.y0, 8 / view.s);
      if (el && toggleCheck(a.pi, el, a.x0, a.y0)) return;
      if (el && el.t === 'text' && sel.ids.has(el.id)) { openText(a.pi, el); return; }
      if (el && !sel.ids.has(el.id)) { select(a.pi, [el.id]); return; }
      placeSelBar(); render(); return;
    }
    const from = sel.pi;
    const ids = [...sel.ids];
    const done = (e) => a.preview || transformEl(e, a.tf);
    const box = [sel.box[1] + a.tf.dy, sel.box[3] + a.tf.dy];
    const to = a.grip ? from : pageAt(top(from) + (box[0] + box[1]) / 2); // auf eine andere Seite gezogen
    if (to === from) change(withEls(from, (els) => els.map((e) => (sel.ids.has(e.id) ? done(e) : e))));
    else {
      const shift = top(from) - top(to);
      const moved = selected().map((e) => transformEl(done(e), { dy: shift }));
      change(withEls(to, (els) => [...els, ...moved], withEls(from, (els) => els.filter((e) => !sel.ids.has(e.id)))));
    }
    select(to, ids);
  }
  function endLasso(a) {
    if (a.travel < 8) {
      const el = topElAt(pages[a.pi], a.x0, a.y0, 12 / view.s);
      if (el && toggleCheck(a.pi, el, a.x0, a.y0)) { render(false); return; }
      select(a.pi, el ? [el.id] : []);
    } else select(a.pi, pages[a.pi].els.filter((e) => inLasso(e, a.pts, textHeight)).map((e) => e.id));
    render(false);
  }
  /** Vergrößert oder verkleinert die Auswahl um ihre Mitte. */
  function scaleSel(k) {
    const { pi, ids, box: b } = sel;
    const size = Math.max(b[2] - b[0], b[3] - b[1]);
    const s = Math.min(3000, Math.max(24, size * k)) / size;
    const tf = { sx: s, sy: s, ax: (b[0] + b[2]) / 2, ay: (b[1] + b[3]) / 2 };
    change(withEls(pi, (els) => els.map((e) => (ids.has(e.id) ? transformEl(e, tf) : e))));
    select(pi, [...ids]);
  }
  function recolor(c) {
    const { pi, ids } = sel;
    change(withEls(pi, (els) => els.map((e) => (ids.has(e.id) && e.t !== 'img' ? { ...e, c } : e))));
    select(pi, [...ids]);
  }
  function removeSel() { const { pi, ids } = sel; change(withEls(pi, (els) => els.filter((e) => !ids.has(e.id)))); select(null); }
  function duplicateSel() {
    const { pi } = sel;
    const copies = selected().map((e) => ({ ...transformEl(e, { dx: 30, dy: 30 }), id: elId() }));
    change(withEls(pi, (els) => [...els, ...copies]));
    select(pi, copies.map((e) => e.id));
  }
  function placeSelBar() {
    selBar.hidden = !sel || (act && act.type === 'move') || !!edit;
    if (selBar.hidden) return;
    const els = selected();
    const text = els.length === 1 && els[0].t === 'text' ? els[0] : null;
    selBar.replaceChildren(...[
      text ? h('button', { class: 'ne-toggle', type: 'button', onclick: () => openText(sel.pi, text) }, icon('edit', 18), 'Bearbeiten') : null,
      h('button', { class: 'ne-toggle', type: 'button', 'aria-label': 'Kleiner', title: 'Kleiner', onclick: () => scaleSel(1 / 1.15) }, icon('minus', 18)),
      h('button', { class: 'ne-toggle', type: 'button', 'aria-label': 'Größer', title: 'Größer', onclick: () => scaleSel(1.15) }, icon('plus', 18)),
      h('button', { class: 'ne-toggle', type: 'button', onclick: duplicateSel }, icon('copy', 18), 'Duplizieren'),
      h('button', { class: 'ne-toggle danger', type: 'button', onclick: removeSel }, icon('trash', 18), 'Löschen')].filter(Boolean));
    const y = view.y + (top(sel.pi) + sel.box[1]) * view.s;
    const y2 = view.y + (top(sel.pi) + sel.box[3]) * view.s;
    const w = selBar.offsetWidth;
    const px = Math.max(8, Math.min(vw - w - 8, view.x + ((sel.box[0] + sel.box[2]) / 2) * view.s - w / 2));
    const py = y > 84 ? y - 80 : Math.min(vh - 60, y2 + 30);
    selBar.style.transform = `translate(${px}px, ${py}px)`;
  }

  // ---------------------------------------------------------------- Text
  function toggleCheck(pi, el, x, y) {
    const line = checkboxAt(el, x, y);
    if (line < 0) return false;
    const rows = el.text.split('\n');
    rows[line] = (rows[line][0] === '☐' ? '☑' : '☐') + rows[line].slice(1);
    change(withEls(pi, (els) => els.map((e) => (e.id === el.id ? { ...el, text: rows.join('\n') } : e))));
    return true;
  }
  function tapText(a) {
    if (a.travel > 14) return;
    const el = topElAt(pages[a.pi], a.x0, a.y0, 4);
    const text = el && el.t === 'text' ? el : [...pages[a.pi].els].reverse().find((e) => e.t === 'text' && hitEl(e, a.x0, a.y0, 4));
    if (text) { if (!toggleCheck(a.pi, text, a.x0, a.y0)) openText(a.pi, text); return; }
    if (a.wasEditing || a.x0 < 0 || a.x0 > PAGE_W || a.y0 < 0 || a.y0 > PAGE_H) return; // der erste Tipp daneben beendet nur das Schreiben
    const p = prefs.text;
    const x = Math.min(a.x0, PAGE_W - 200);
    openText(a.pi, { id: elId(), t: 'text', x, y: Math.min(a.y0 - p.size * 0.6, PAGE_H - p.size * 2), w: Math.min(560, PAGE_W - x - 20), text: '', size: p.size, c: p.c, ...(p.b && { b: true }), ...(p.i && { i: true }), ...(p.u && { u: true }), ...(p.hl && { hl: p.hl }) }, true);
  }
  function openText(pi, el, isNew = false) {
    commitText();
    select(null);
    prefs.tool = 'text';
    const area = h('textarea', { class: 'ne-text', value: el.text, 'aria-label': 'Text', spellcheck: true, lang: 'de', rows: 1 });
    edit = { pi, el, area, isNew };
    area.addEventListener('input', () => { sizeEdit(); touch(); });
    area.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); commitText(); return; }
      if (e.key !== 'Enter' || e.isComposing) return;
      const at = area.selectionStart;
      const line = area.value.slice(area.value.lastIndexOf('\n', at - 1) + 1, at);
      const m = /^([☐☑•]) (.*)$/.exec(line);
      if (!m) return;
      e.preventDefault();
      if (m[2]) area.setRangeText(`\n${m[1] === '•' ? '•' : '☐'} `, at, area.selectionEnd, 'end');
      else area.setRangeText('', at - line.length, at, 'end'); // leerer Listenpunkt beendet die Liste
      sizeEdit(); touch();
    });
    stage.append(area);
    styleEdit();
    drawTools();
    render();
    area.focus({ preventScroll: true });
    revealEdit();
  }
  const readEdit = () => ({ ...edit.el, text: edit.area.value });
  function styleEdit() {
    const { area, el } = edit;
    Object.assign(area.style, { color: el.c, fontWeight: el.b ? 700 : 400, fontStyle: el.i ? 'italic' : 'normal', textDecoration: el.u ? 'underline' : 'none', backgroundColor: el.hl ? `${el.hl}88` : '' });
    placeEdit();
  }
  function placeEdit() {
    if (!edit) return;
    const { area, el, pi } = edit;
    area.style.font = fontOf({ ...el, size: el.size * view.s });
    area.style.lineHeight = String(LINE);
    area.style.width = `${el.w * view.s}px`;
    area.style.transform = `translate(${view.x + el.x * view.s}px, ${view.y + (top(pi) + el.y) * view.s}px)`;
    sizeEdit();
  }
  function sizeEdit() { const { area } = edit; area.style.height = 'auto'; area.style.height = `${area.scrollHeight}px`; }
  /** Schiebt das Textfeld in den sichtbaren Bereich (die Tastatur verdeckt einen Teil). */
  function revealEdit() {
    const y = view.y + (top(edit.pi) + edit.el.y) * view.s;
    const hh = Math.min(edit.area.offsetHeight, vh - 40);
    if (y + hh > vh - 16) view.y -= y + hh - vh + 16;
    else if (y < 8) view.y += 8 - y;
    render();
  }
  function prefixLines(mark) {
    const { area } = edit;
    const from = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;
    let to = area.value.indexOf('\n', area.selectionEnd);
    if (to < 0) to = area.value.length;
    const rows = area.value.slice(from, to).split('\n');
    const same = mark === '• ' ? /^• / : /^[☐☑] /;
    const off = rows.every((r) => same.test(r));
    area.setRangeText(rows.map((r) => (off ? '' : mark) + r.replace(/^[☐☑•] /, '')).join('\n'), from, to, 'end');
    sizeEdit(); touch(); area.focus({ preventScroll: true });
  }
  function commitText() {
    if (!edit) return;
    const next = snapshot();
    const { el, pi, area, isNew } = edit;
    const text = area.value.trimEnd();
    const now = { ...readEdit(), text };
    edit = null;
    area.remove();
    if (isNew ? text : JSON.stringify(now) !== JSON.stringify(el) || el !== pages[pi].els.find((e) => e.id === el.id)) {
      change(text ? withEls(pi, (els) => els.map((e) => (e.id === el.id ? now : e)), next) : withEls(pi, (els) => els.filter((e) => e.id !== el.id)));
    }
    drawOpts();
    render();
  }

  // ---------------------------------------------------------------- Bilder
  const loadImage = (key, src) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { images.set(key, img); cache.clear(); resolve(img); };
    img.onerror = () => resolve(null);
    img.src = src;
  });
  async function insertImage(file) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = h('canvas', { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) });
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(bmp, 0, 0, c.width, c.height);
      const src = c.toDataURL('image/jpeg', 0.82);
      const key = uid();
      await loadImage(key, src);
      if (gone) return;
      newImages.set(key, src);
      knownImages.add(key);
      const pi = current();
      const f = Math.min(620 / c.width, 700 / c.height, (vw * 0.6) / view.s / c.width, (vh * 0.55) / view.s / c.height, 1); // so groß, dass alle Ecken im Bild sind
      const w = c.width * f; const hh = c.height * f;
      const midY = (vh * 0.45 - view.y) / view.s - top(pi);
      const el = { id: elId(), t: 'img', img: key, x: (PAGE_W - w) / 2, y: Math.max(10, Math.min(PAGE_H - hh - 10, midY - hh / 2)), w, h: hh };
      change(withEls(pi, (els) => [...els, el]));
      setTool('lasso');
      select(pi, [el.id]);
    } catch {
      toast('Dieses Bild konnte nicht gelesen werden.', { kind: 'error' });
    }
  }

  // ---------------------------------------------------------------- Seiten und Menü
  function addPage() {
    commitText();
    if (pages.length >= MAX_PAGES) return;
    change([...pages, newPage(pages[pages.length - 1].paper)]);
    view.y = 12 - top(pages.length - 1) * view.s;
    clampView();
    render();
  }
  function clearPage() {
    const pi = current();
    if (!pages[pi].els.length) return;
    change(withEls(pi, () => []));
    toast(`Seite ${pi + 1} geleert.`, { action: 'Rückgängig', onAction: () => { if (!gone) step(undo, redo); } });
  }
  function removePage(pi) {
    change(pages.length > 1 ? pages.filter((_, i) => i !== pi) : [newPage(pages[0].paper)]);
    clampView();
    toast(`Seite ${pi + 1} gelöscht.`, { action: 'Rückgängig', onAction: () => { if (!gone) step(undo, redo); } });
  }

  async function moreSheet() {
    commitText();
    const pi = current();
    const ppl = await people();
    if (gone) return;
    const sh = openSheet({ title: 'Diese Notiz' });
    const kindSel = h('select', { id: 'ne-kind' }, KINDS.map((k) => h('option', { value: k.key, selected: k.key === head.kind }, k.label)));
    kindSel.addEventListener('change', () => { head.kind = kindSel.value; touch(); });
    const person = personFields(ppl, head);
    for (const n of person.nodes) n.addEventListener('change', () => { Object.assign(head, person.value()); touch(); });
    const pin = h('input', { type: 'checkbox', class: 'toggle', id: 'ne-pin', role: 'switch', checked: head.pinned });
    pin.addEventListener('change', () => { head.pinned = pin.checked; touch(); });
    const sec = h('input', { type: 'checkbox', class: 'toggle', id: 'ne-secret', role: 'switch', checked: secret });
    sec.addEventListener('change', async () => {
      const on = sec.checked;
      sec.disabled = true;
      try {
        if (!on && !(await confirmDialog({ title: 'Schutz aufheben?', message: 'Die Notiz wird dann unverschlüsselt gespeichert und öffnet sich ohne Passwort.', confirmLabel: 'Schutz aufheben' }))) { sec.checked = true; return; }
        if (on && !(await ensureVaultOpen())) { sec.checked = false; return; }
        if (gone) return;
        await save();
        await setSecret(head.id, on);
        secret = on;
        guard();
        toast(on ? 'Die Notiz ist jetzt verschlüsselt.' : 'Die Notiz ist nicht mehr verschlüsselt.');
      } catch (e) {
        sec.checked = !on;
        toast(`Nicht geändert: ${e.message}`, { kind: 'error' });
      } finally { sec.disabled = false; }
    });
    const papers = h('div', { class: 'class-chips', role: 'group', 'aria-label': 'Papier' });
    const drawPapers = () => papers.replaceChildren(...PAPERS.map((p) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(pages[pi].paper === p.key), onclick: () => { change(pages.map((q, i) => (i === pi ? { ...q, paper: p.key } : q))); drawPapers(); } }, p.label)));
    drawPapers();
    sh.body.append(h('div', { class: 'stack' },
      field('Art', kindSel), ...(ppl.classes.length ? person.nodes : []), secretRow(sec),
      h('div', { class: 'note-switch' }, h('label', { for: 'ne-pin' }, h('strong', {}, 'Oben anheften')), pin),
      h('div', { class: 'field' }, h('span', { class: 'ne-label' }, `Papier von Seite ${pi + 1}`), papers),
      h('button', { class: 'btn block', type: 'button', id: 'ne-pdf', onclick: () => { sh.close(); exportPdf(); } }, icon('download', 18), 'Als PDF speichern'),
      h('button', { class: 'btn block', type: 'button', id: 'ne-delpage', onclick: () => { sh.close(); removePage(pi); } }, icon('trash', 18), `Seite ${pi + 1} löschen`),
      h('button', { class: 'btn block danger-outline', type: 'button', id: 'ne-delete', onclick: async () => {
        if (!(await confirmDialog({ title: 'Notiz löschen?', message: 'Die Notiz wird mit allen Seiten gelöscht. Das lässt sich nicht rückgängig machen.', confirmLabel: 'Löschen', danger: true }))) return;
        if (gone) return;
        await save();
        dirty = false;
        try { await deleteNote(head.id); } catch (e) { toast(`Nicht gelöscht: ${e.message}`, { kind: 'error' }); return; }
        deleted = true;
        location.hash = '#/notizen';
      } }, icon('trash', 18), 'Notiz löschen')));
  }

  const exportPdf = () => exportNotePdf({ title: head.title, pages, images, secret });

  // ---------------------------------------------------------------- Schutz, Beobachter, Ende
  let deleted = false;
  function guard() {
    lockIcon.hidden = !secret;
    secureScreen(secret);
    vault.setMinIdle(secret ? IDLE_MIN : 0);
  }
  const beforeLock = () => { if (secret) { commitText(); save({ thumb: true }); } };
  const onLock = () => {
    if (!secret || !isCurrent()) return;
    const noteId = head.id;
    leaveNoteEditor();
    lockedView(app, noteId);
  };
  const onHide = () => { if (document.visibilityState === 'hidden') save({ thumb: true }); };
  const onKey = (e) => {
    if (hasOverlay() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); } else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); step(redo, undo); } else if ((k === 'delete' || k === 'backspace') && sel) { e.preventDefault(); removeSel(); }
  };
  const noMenu = (e) => { if (!e.target.closest('.ne-text')) e.preventDefault(); };
  const noScroll = (e) => { if (!e.target.closest('.ne-text, .ne-selbar, .ne-add')) e.preventDefault(); };
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  for (const t of ['pointerenter', 'pointerleave']) stage.addEventListener(t, (e) => { if (e.pointerType === 'pen') sawPen(e); });
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('contextmenu', noMenu); // Stifttaste und langes Drücken öffnen kein Menü
  stage.addEventListener('touchstart', noScroll, { passive: false });
  document.addEventListener('visibilitychange', onHide);
  document.addEventListener('keydown', onKey);
  vault.vaultEvents.addEventListener('beforelock', beforeLock);
  vault.vaultEvents.addEventListener('lock', onLock);
  const ro = new ResizeObserver(() => resize());

  active = {
    leave() {
      commitText();
      clearTimeout(prefTimer);
      db.metaSet(PREFS, structuredClone(prefs)).catch(() => {});
      if (!deleted) {
        // Bilder, die am Ende nirgends mehr vorkommen, werden mit gelöscht
        const used = imagesOf(pages);
        const drop = [...knownImages].filter((k) => !used.has(k) && !newImages.has(k));
        for (const k of [...newImages.keys()]) if (!used.has(k)) newImages.delete(k);
        const job = save({ thumb: true });
        if (drop.length) job.then(() => saveNote({ head, pages, secret, drop })).catch(() => {});
      }
      gone = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(glide);
      clearTimeout(saveTimer);
      clearTimeout(holdTimer);
      clearTimeout(wheelTimer);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onHide);
      document.removeEventListener('keydown', onKey);
      vault.vaultEvents.removeEventListener('beforelock', beforeLock);
      vault.vaultEvents.removeEventListener('lock', onLock);
      document.body.classList.remove('note-open');
      secureScreen(false);
      vault.setMinIdle(0);
    },
  };

  guard();
  syncUndo();
  drawTools();
  resize(true);
  ro.observe(stage);
  Promise.all([...note.images].map(([k, src]) => loadImage(k, src))).then((l) => { if (l.length && !gone) render(); });
}
