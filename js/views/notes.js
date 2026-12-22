// Übersicht der Notizen: Suche, Filter, Vorschaubilder, neue Notiz.

import { h, clear, uid, plural, collator, androidBridge, deWeekdayDate, ageText } from '../util.js';
import { icon, openSheet, field, sameRoute, toast } from '../ui.js';
import * as db from '../db.js';
import * as vault from '../vault.js';
import { listNotes, saveNote } from '../note-store.js';
import { KINDS, kindLabel, newPage, talkTemplate, cleanHead, typedText } from '../notes.js';
import { thumbnail } from '../note-render.js';
import { ensureVaultOpen } from './vault-sheet.js';
import { openNoteActions } from './note-actions.js';

const ui = { query: '', kind: '' };
let lockHandler = null;

export function leaveNotes() {
  if (lockHandler) vault.vaultEvents.removeEventListener('lock', lockHandler);
  if (lockHandler) secureScreen(false);
  lockHandler = null;
}

let hiddenHandler = null;
/** Solange Vertrauliches sichtbar ist: keine Screenshots und keine Vorschau im App-Wechsler. */
export function secureScreen(on) {
  const bridge = androidBridge();
  if (bridge && typeof bridge.setTemporarySecure === 'function') {
    try { bridge.setTemporarySecure(!!on); } catch { /* ältere Hülle */ }
  }
  if (hiddenHandler) document.removeEventListener('visibilitychange', hiddenHandler);
  hiddenHandler = null;
  if (!on) { document.body.classList.remove('covered'); return; }
  hiddenHandler = () => document.body.classList.toggle('covered', document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', hiddenHandler);
}

/** Klassen und Kinder für Anzeige und Auswahl. */
export async function people() {
  const [classes, students] = await Promise.all([db.getAll('classes'), db.getAll('students')]);
  classes.sort((a, b) => collator.compare(a.name, b.name));
  students.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || collator.compare(a.name, b.name));
  return { classes, students, className: new Map(classes.map((c) => [c.id, c.name])), studentName: new Map(students.map((s) => [s.id, s.name])) };
}

/** Auswahl von Klasse und Kind. Rückgabe: { nodes, value() }. */
export function personFields(ppl, { classId = '', studentId = '' } = {}) {
  const cls = h('select', { id: 'nt-class' }, h('option', { value: '' }, 'Keine'), ppl.classes.map((c) => h('option', { value: c.id, selected: c.id === classId }, c.name)));
  const kid = h('select', { id: 'nt-kid' });
  const fill = (sel) => {
    const list = ppl.students.filter((s) => s.classId === cls.value);
    kid.replaceChildren(h('option', { value: '' }, 'Kein Kind'), ...list.map((s) => h('option', { value: s.id, selected: s.id === sel }, s.name)));
    kid.disabled = !list.length;
  };
  cls.addEventListener('change', () => fill(''));
  fill(studentId);
  return { nodes: [field('Klasse', cls), field('Kind', kid)], value: () => ({ classId: cls.value, studentId: kid.value }) };
}

export async function renderNotes(app, isCurrent = sameRoute()) {
  const [{ heads, locked }, ppl] = await Promise.all([listNotes(), people()]);
  if (!isCurrent()) return;
  leaveNotes();
  lockHandler = () => { if (location.hash === '#/notizen') renderNotes(app); };
  vault.vaultEvents.addEventListener('lock', lockHandler);
  secureScreen(heads.some((x) => x.secret));

  const list = h('div', { class: 'note-grid' });
  const search = h('input', { type: 'search', id: 'nt-search', placeholder: 'Titel, Name oder getippten Text suchen', 'aria-label': 'Notizen suchen', value: ui.query });
  search.addEventListener('input', () => { ui.query = search.value; draw(); });
  const chips = h('div', { class: 'class-chips', role: 'group', 'aria-label': 'Art der Notiz' });

  const who = (x) => [ppl.className.get(x.classId), ppl.studentName.get(x.studentId)].filter(Boolean).join(' · ');

  function draw() {
    chips.replaceChildren(...[{ key: '', label: 'Alle' }, ...KINDS].map((k) => h('button', {
      class: 'chip', type: 'button', 'aria-pressed': String(ui.kind === k.key), onclick: () => { ui.kind = k.key; draw(); },
    }, k.label)));
    const q = ui.query.trim().toLocaleLowerCase('de');
    const shown = heads.filter((x) => (!ui.kind || x.kind === ui.kind) && (!q || `${x.title}\n${who(x)}\n${kindLabel(x.kind)}\n${x.text}`.toLocaleLowerCase('de').includes(q)));
    list.replaceChildren(...shown.map((x) => h('a', { class: 'note-card', href: `#/notizen/${x.id}`, dataset: { id: x.id }, draggable: false, 'aria-haspopup': 'dialog' },
      h('span', { class: 'note-thumb' },
        x.thumb ? h('img', { src: x.thumb, alt: '', draggable: false }) : null,
        x.secret ? h('span', { class: 'note-badge', title: 'Vertraulich' }, icon('lock', 16), h('span', { class: 'sr-only' }, 'Vertraulich')) : null,
        x.pinned ? h('span', { class: 'note-badge left', title: 'Angeheftet' }, icon('star', 16), h('span', { class: 'sr-only' }, 'Angeheftet')) : null),
      h('span', { class: 'note-title' }, x.title || 'Ohne Titel'),
      h('span', { class: 'note-sub' }, [kindLabel(x.kind), who(x)].filter(Boolean).join(' · ')),
      h('span', { class: 'note-sub' }, `${ageText(x.updatedAt)}${x.pages > 1 ? ` · ${x.pages} Seiten` : ''}`))));
    if (!shown.length && heads.length) list.append(h('p', { class: 'hint note-none' }, 'Keine Notiz passt dazu.'));
  }
  draw();
  longPress(list, (card) => { const x = heads.find((q) => q.id === card.dataset.id); if (x) openNoteActions(x, ppl, () => { if (location.hash === '#/notizen') renderNotes(app); }); });

  clear(app);
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Notizen'), h('span', { class: 'subtitle' }, plural(heads.length + locked, 'Notiz', 'Notizen'))),
      heads.some((x) => x.secret) ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Vertrauliche Notizen sperren', onclick: () => vault.lock() }, icon('lock')) : null,
      h('button', { class: 'btn primary small', type: 'button', id: 'nt-new-btn', onclick: () => newNoteSheet(ppl) }, icon('plus', 18), 'Neue Notiz')),
    h('main', { class: 'page notes-page' },
      locked ? h('button', { class: 'note-locked', type: 'button', id: 'nt-unlock', onclick: async () => { if (await ensureVaultOpen()) renderNotes(app); } },
        icon('lock', 22), h('span', {}, h('strong', {}, plural(locked, 'vertrauliche Notiz', 'vertrauliche Notizen')), h('span', { class: 'note-sub' }, 'Zum Anzeigen mit dem Notenpasswort entsperren')), icon('chevronRight', 20)) : null,
      heads.length ? [search, chips] : null,
      heads.length ? h('p', { class: 'hint' }, 'Tippe lange auf eine Notiz, um sie umzubenennen, zuzuordnen, zu schützen oder zu löschen.') : null,
      heads.length || locked ? list : h('section', { class: 'empty' }, icon('notes', 36), h('h2', {}, 'Noch keine Notiz'),
        h('p', {}, 'Schreibe mit dem Stift, markiere, zeichne Pfeile und Formen oder tippe Text. Für Gespräche gibt es eine Vorlage.'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => newNoteSheet(ppl) }, icon('plus', 18), 'Neue Notiz'))));
}

/** Langes Tippen (oder Rechtsklick) auf eine Karte. Der Tipp öffnet die Notiz dann nicht zusätzlich. */
function longPress(list, onLong) {
  let timer = null;
  let from = null;
  let fired = 0;
  let held = false; // liegt der Finger nach dem langen Tippen noch auf?
  const stop = () => { clearTimeout(timer); timer = null; };
  const fire = (card) => {
    stop();
    if (Date.now() - fired < 1000) return;
    fired = Date.now();
    held = true;
    try { navigator.vibrate(12); } catch { /* nicht überall */ }
    onLong(card);
  };
  list.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.note-card');
    if (!card || (e.pointerType === 'mouse' && e.button !== 0)) return;
    from = [e.clientX, e.clientY];
    held = false;
    stop();
    timer = setTimeout(() => fire(card), 550);
  });
  list.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 12) stop(); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) list.addEventListener(t, stop);
  // Das Loslassen darf nicht als Tipp neben das Fenster gelten, sonst schließt es sich sofort wieder.
  list.addEventListener('touchend', (e) => { if (held && e.cancelable) e.preventDefault(); held = false; }, { passive: false });
  list.addEventListener('contextmenu', (e) => { const card = e.target.closest('.note-card'); if (card) { e.preventDefault(); fire(card); } });
  list.addEventListener('click', (e) => { if (Date.now() - fired < 1000 || document.body.classList.contains('has-overlay')) e.preventDefault(); }, true);
}

function newNoteSheet(ppl) {
  const sh = openSheet({ title: 'Neue Notiz' });
  let template = 'gespraech';
  const title = h('input', { type: 'text', id: 'nt-title', maxLength: 160, autocomplete: 'off', placeholder: 'z. B. Elterngespräch' });
  const kinds = [
    { key: 'gespraech', title: 'Gesprächsnotiz', sub: 'Mit Feldern für Datum, Teilnehmende, Anlass, Notizen und Vereinbarungen.' },
    { key: 'leer', title: 'Leere Notiz', sub: 'Ein liniertes Blatt. Das Papier lässt sich später ändern.' },
  ];
  const radios = h('div', { class: 'choice-list', role: 'radiogroup', 'aria-label': 'Vorlage' });
  const drawKinds = () => radios.replaceChildren(...kinds.map((k) => h('button', {
    class: `choice${template === k.key ? ' selected' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(template === k.key), dataset: { key: k.key },
    onclick: () => { template = k.key; drawKinds(); },
  }, h('span', { class: 'choice-main' }, h('span', { class: 'choice-title' }, k.title), h('span', { class: 'choice-sub' }, k.sub)))));
  drawKinds();
  const person = personFields(ppl);
  const secret = h('input', { type: 'checkbox', class: 'toggle', id: 'nt-secret', role: 'switch' });
  const go = h('button', { class: 'btn primary', type: 'button', id: 'nt-create' }, 'Anlegen');
  const create = async () => {
    go.disabled = true;
    try {
      if (secret.checked && !(await ensureVaultOpen())) return;
      const now = Date.now();
      const id = uid();
      await document.fonts.load('28px Rubik').catch(() => {});
      const pages = [template === 'gespraech' ? talkTemplate(deWeekdayDate(now)) : newPage('lined')];
      const head = cleanHead({ title: title.value.trim() || (template === 'gespraech' ? 'Gesprächsnotiz' : ''), kind: template === 'gespraech' ? 'gespraech' : 'sonstiges', ...person.value(), createdAt: now, updatedAt: now, pages: 1, text: typedText(pages), thumb: thumbnail(pages[0], null) }, id);
      await saveNote({ head, pages, secret: secret.checked });
      sh.close();
      location.hash = `#/notizen/${id}`;
    } catch (e) {
      toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
    } finally {
      go.disabled = false;
    }
  };
  go.addEventListener('click', create);
  sh.body.append(h('div', { class: 'stack' }, radios, field('Titel', title), ...(ppl.classes.length ? person.nodes : []), secretRow(secret)));
  sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), go);
}

export const secretRow = (box) => h('div', { class: 'note-switch' },
  h('label', { for: box.id }, h('strong', {}, 'Vertraulich'), h('span', { class: 'hint' }, 'Verschlüsselt, öffnet sich nur mit dem Notenpasswort. Ohne diesen Schalter ist die Notiz nicht verschlüsselt.')), box);
