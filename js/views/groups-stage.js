// Klassenansicht der Gruppen: der große Bildschirm für die Klasse.
// Oben liegen alle Namen in einem Kasten, darunter warten die farbigen Gruppen. „Einteilen“ lässt die Namen in die Gruppen fliegen,
// „Neu mischen“ sammelt sie wieder im Kasten ein. Gezeigt werden NUR Namen: keine Stärken, Durchschnitte oder Regeln.

import { h, clear } from '../util.js';
import { icon, openSheet, buzz } from '../ui.js';

/** Namen der Gruppenfarben. Die Farben selbst stehen in der CSS-Datei (.sg-c0 …). */
export const STAGE_COLOR_NAMES = ['Rot', 'Blau', 'Grün', 'Orange', 'Violett', 'Türkis', 'Pink', 'Gelb', 'Braun', 'Limette', 'Schiefer', 'Himmelblau'];

const POOL_COMPACT = 60; // Höhe des Kastens, wenn er leer ist (px)
const MIN_CARD = 180; // schmalste Gruppenkarte (px)

/** Spalten nach Anzahl der Gruppen, damit die Karten ein ordentliches Raster bilden (4 → 2 × 2, 6 → 3 × 2). */
export const columnsFor = (n) => (n <= 3 ? Math.max(1, n) : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n <= 10 ? 5 : 6);

let measureCtx = null;
/** Breite des Textes bei 100 px Schrift (für die Schriftgröße, bei der auch der längste Name in eine Karte passt). */
function textWidth100(text, family) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `750 100px ${family}`;
  return measureCtx.measureText(text).width;
}

const shuffled = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * opts: {
 *   className,            Name der Klasse (Titelzeile)
 *   nameOf(id),           Anzeigename
 *   presentIds(),         wer gerade dabei ist
 *   plannedCount(),       wie viele Gruppen die Einstellungen ergeben
 *   getGroups(),          die aktuelle Einteilung der Seite ([[id]]) oder null
 *   deal(),               erzeugt eine neue Einteilung mit den gespeicherten Einstellungen, merkt sie in der Seite und gibt [[id]] zurück (oder null)
 *   onClose(),            wird nach dem Schließen aufgerufen
 * }
 */
export function openGroupStage({ className, nameOf, presentIds, plannedCount, getGroups, deal, onClose }) {
  let resizeTimer = 0;
  function cleanup() { window.removeEventListener('resize', onResize); clearTimeout(resizeTimer); }
  const sh = openSheet({ title: 'Gruppen', subtitle: className, size: 'stage sg-sheet', onClose: (r) => { cleanup(); if (onClose) onClose(r); } });
  sh.el.parentElement.classList.add('stage-overlay', 'sg-overlay');
  const alive = () => sh.el.isConnected;

  let groups = getGroups();
  let phase = groups ? 'result' : 'pool'; // pool: Namen im Kasten · busy: Animation läuft · result: Namen sind in den Gruppen
  const chipEls = new Map();
  let cards = [];
  let poolFull = 120;

  const status = h('p', { class: 'sr-only', role: 'status', id: 'stg-status' });
  const poolCount = h('span', { class: 'sg-pool-count', id: 'stg-pool-count' });
  const poolHint = h('span', { class: 'sg-pool-hint', id: 'stg-pool-hint' });
  const poolList = h('ul', { class: 'sg-pool-list', id: 'stg-pool', 'aria-label': 'Namen, noch nicht eingeteilt' });
  const poolBox = h('section', { class: 'sg-pool', 'aria-label': 'Alle Kinder' },
    h('header', { class: 'sg-pool-head' }, h('h3', {}, 'Alle Kinder'), poolCount, poolHint), poolList);
  const grid = h('div', { class: 'sg-grid', id: 'grp-stage-grid' });
  const root = h('div', { class: 'sg-root', 'data-phase': phase }, poolBox, grid, status);
  sh.body.append(root);

  const makeChip = (id) => h('li', { class: 'sg-chip', 'data-id': id, title: nameOf(id) }, nameOf(id));
  const syncChips = (ids) => {
    const want = new Set(ids);
    for (const [id, el] of chipEls) if (!want.has(id)) { el.remove(); chipEls.delete(id); }
    for (const id of ids) if (!chipEls.has(id)) chipEls.set(id, makeChip(id));
  };

  /** Karten anlegen (nur wenn sich die Anzahl ändert) und die Zeilenzahl einstellen. */
  function buildCards(count, rows) {
    if (cards.length !== count) {
      clear(grid);
      cards = Array.from({ length: count }, (_, gi) => {
        const list = h('ul', { class: 'sg-kids', 'aria-label': `Gruppe ${gi + 1}` });
        const el = h('article', { class: `sg-card sg-c${gi % STAGE_COLOR_NAMES.length}`, 'data-group': String(gi + 1) },
          h('header', { class: 'sg-head' }, h('h3', {}, `Gruppe ${gi + 1}`), h('span', { class: 'sg-colorname' }, STAGE_COLOR_NAMES[gi % STAGE_COLOR_NAMES.length])),
          list);
        grid.append(el);
        return { el, list };
      });
    }
    cards.forEach((c) => c.el.style.setProperty('--rows', String(Math.max(1, rows))));
    root.style.setProperty('--sg-rows', String(Math.max(1, rows)));
  }

  /** Höhe des Kastens für alle Namen messen (mit unsichtbaren Kopien), damit nichts springt, wenn Namen kommen und gehen. */
  function measurePool() {
    const keep = poolBox.style.height;
    poolBox.style.transition = 'none';
    poolBox.style.height = 'auto';
    const probe = h('ul', { class: 'sg-pool-list sg-probe', 'aria-hidden': 'true' }, presentIds().map((id) => makeChip(id)));
    poolBox.classList.add('probing');
    poolBox.append(probe);
    poolFull = Math.ceil(poolBox.getBoundingClientRect().height);
    probe.remove();
    poolBox.classList.remove('probing');
    poolBox.style.height = keep;
    void poolBox.offsetHeight; // Übergang erst danach wieder erlauben
    poolBox.style.transition = '';
  }
  const setPoolHeight = (compact) => { poolBox.style.height = `${compact ? POOL_COMPACT : poolFull}px`; };
  const setPoolHeightNow = (compact) => {
    poolBox.style.transition = 'none';
    setPoolHeight(compact);
    void poolBox.offsetHeight;
    poolBox.style.transition = '';
  };

  /**
   * Raster und Namensgröße so wählen, dass alle Gruppen möglichst ohne Blättern auf den Bildschirm passen.
   * compact: der Kasten ist leer (klein), die Namen dürfen größer werden. animate: Größe gleitet über (sonst sofort).
   */
  function fit(compact = false, animate = false) {
    if (!cards.length) return;
    const width = grid.clientWidth || sh.body.clientWidth;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 12;
    const maxCols = Math.max(1, Math.floor((width + gap) / (MIN_CARD + gap)));
    const cols = Math.min(columnsFor(cards.length), maxCols);
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    const rows = Number(root.style.getPropertyValue('--sg-rows')) || 1;
    const first = cards[0];
    const overhead = first.el.offsetHeight - first.list.offsetHeight;
    const cardRows = Math.ceil(cards.length / cols);
    const rootGap = parseFloat(getComputedStyle(root).rowGap) || 16;
    const free = sh.body.clientHeight - (compact ? POOL_COMPACT : poolFull) - rootGap - 26 - (cardRows - 1) * gap;
    const chip = Math.floor((free / cardRows - overhead + 8) / rows) - 8;
    const value = Math.max(compact ? 34 : 24, Math.min(64, chip));
    // Schrift: so groß wie die Höhe erlaubt, aber nie breiter als der längste Name in die Karte passt
    const sample = [...chipEls.values()][0];
    const family = sample ? getComputedStyle(sample).fontFamily : 'sans-serif';
    const widest = Math.max(1, ...presentIds().concat(groups ? groups.flat() : []).map((id) => textWidth100(nameOf(id), family)));
    const inner = first.list.clientWidth - 2 * Math.min(22, Math.max(14, window.innerWidth * 0.018)) - 4;
    const font = Math.max(12, Math.min(value * 0.5, 28, (100 * inner) / widest));
    const apply = () => { root.style.setProperty('--chip-h', `${value}px`); root.style.setProperty('--chip-fs', `${font}px`); };
    if (animate) { apply(); return; }
    root.classList.add('no-tr');
    apply();
    void root.offsetHeight;
    root.classList.remove('no-tr');
  }

  function setPhase(next) {
    phase = next;
    root.dataset.phase = next;
    mainBtn.disabled = next === 'busy';
    mainBtn.replaceChildren(icon('shuffle', 22), next === 'pool' ? 'Einteilen' : next === 'busy' ? 'Moment …' : 'Neu mischen');
    mainBtn.id = next === 'pool' ? 'stg-deal' : 'stg-mix';
    poolCount.textContent = String(presentIds().length);
    poolHint.textContent = next === 'pool' ? 'Bereit zum Einteilen' : next === 'result' ? 'Alle Kinder sind eingeteilt' : '';
  }

  const snapshot = () => new Map([...chipEls].filter(([, el]) => el.isConnected).map(([id, el]) => [id, { rect: el.getBoundingClientRect(), font: parseFloat(getComputedStyle(el).fontSize) }]));

  /** Bewegt die Namen mit einer weichen Flugbahn von ihrem alten an den neuen Platz (FLIP). */
  function fly(first, order, { duration, stagger, tilt }) {
    if (noMotion()) return Promise.resolve();
    const anims = [];
    order.forEach((id, i) => {
      const el = chipEls.get(id);
      const from = first.get(id);
      if (!el) return;
      if (!from) { el.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * stagger, fill: 'backwards' }); return; }
      const to = el.getBoundingClientRect();
      const font = parseFloat(getComputedStyle(el).fontSize);
      const dx = from.rect.left - to.left;
      const dy = from.rect.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(from.rect.width - to.width) < 1) return;
      const lift = Math.min(70, 18 + Math.abs(dy) * 0.18);
      const turn = (Math.random() * 2 - 1) * tilt;
      const size = (w, hh, f) => ({ width: `${w}px`, height: `${hh}px`, fontSize: `${f}px` });
      anims.push(el.animate([
        { transform: `translate(${dx}px, ${dy}px) rotate(${turn}deg)`, ...size(from.rect.width, from.rect.height, from.font), zIndex: 20, boxShadow: '0 4px 10px rgba(0,0,0,.3)', offset: 0 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) rotate(${-turn / 2}deg) scale(1.08)`, ...size((from.rect.width + to.width) / 2, (from.rect.height + to.height) / 2, (from.font + font) / 2), zIndex: 20, boxShadow: '0 18px 30px rgba(0,0,0,.45)', offset: 0.5 },
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', ...size(to.width, to.height, font), zIndex: 20, boxShadow: '0 4px 10px rgba(0,0,0,.3)', offset: 1 },
      ], { duration, delay: i * stagger, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' }));
    });
    return Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {});
  }

  /** Namen aus den Gruppen wieder in den Kasten holen und durchmischen. */
  async function collect() {
    if (phase !== 'result') return;
    setPhase('busy');
    sh.body.scrollTo?.({ top: 0 });
    const ids = presentIds();
    syncChips(ids);
    measurePool();
    setPoolHeight(false); // der Kasten wächst, die Gruppen (samt Namen) rutschen mit nach unten
    fit(false, true);
    if (!noMotion()) await wait(440);
    if (!alive()) return;
    const first = snapshot();
    const order = shuffled(ids);
    cards.forEach((c) => c.list.replaceChildren());
    poolList.replaceChildren(...order.map((id) => chipEls.get(id)));
    await fly(first, order, { duration: 520, stagger: Math.max(12, Math.min(40, 600 / Math.max(order.length, 1))), tilt: 10 });
    if (!alive()) return;
    if (!noMotion()) { // kurzes Durcheinanderwackeln im Kasten
      await Promise.all(order.map((id, i) => chipEls.get(id).animate(
        [{ transform: 'rotate(-3deg) translateY(0)' }, { transform: 'rotate(3deg) translateY(-4px)' }],
        { duration: 110, iterations: 6, direction: 'alternate', delay: (i % 5) * 20, easing: 'ease-in-out' }).finished.catch(() => {})));
      if (!alive()) return;
    }
    groups = null;
    setPhase('pool');
    status.textContent = 'Die Namen liegen im Kasten. „Einteilen“ verteilt sie auf die Gruppen.';
    mainBtn.focus({ preventScroll: true });
  }

  /** Neue Einteilung erzeugen und die Namen reihum in die Gruppen verteilen wie beim Kartengeben. */
  async function distribute() {
    if (phase !== 'pool') return;
    const next = deal();
    if (!next || !next.length) return;
    groups = next;
    setPhase('busy');
    sh.body.scrollTo?.({ top: 0 });
    const ids = groups.flat();
    syncChips(ids);
    if (poolList.children.length !== ids.length) poolList.replaceChildren(...ids.map((id) => chipEls.get(id)));
    const rows = Math.max(...groups.map((g) => g.length));
    buildCards(groups.length, rows);
    fit(false);
    const first = snapshot();
    groups.forEach((g, gi) => cards[gi].list.replaceChildren(...g.map((id) => chipEls.get(id))));
    poolList.replaceChildren();
    const order = [];
    for (let p = 0; p < rows; p += 1) groups.forEach((g) => { if (g[p]) order.push(g[p]); });
    await fly(first, order, { duration: 720, stagger: Math.max(45, Math.min(130, 1500 / Math.max(order.length, 1))), tilt: 14 });
    if (!alive()) return;
    setPoolHeight(true); // der leere Kasten schrumpft, die Gruppen rutschen nach oben, die Namen werden größer
    fit(true, true);
    if (!noMotion()) await wait(440);
    if (!alive()) return;
    setPhase('result');
    buzz(14);
    status.textContent = `${groups.length} Gruppen eingeteilt.`;
    mainBtn.focus({ preventScroll: true });
  }

  const mainBtn = h('button', { class: 'btn primary big', id: 'stg-deal', type: 'button', onclick: () => { if (phase === 'pool') distribute(); else if (phase === 'result') collect(); } });
  sh.setActions(h('button', { class: 'btn', id: 'stg-close', type: 'button', onclick: () => sh.close() }, 'Schließen'), mainBtn);

  // ---- Aufbau
  syncChips([...new Set([...presentIds(), ...(groups ? groups.flat() : [])])]);
  const rows0 = groups ? Math.max(...groups.map((g) => g.length)) : Math.ceil(Math.max(presentIds().length, 1) / Math.max(plannedCount(), 1));
  buildCards(groups ? groups.length : plannedCount(), rows0);
  poolList.replaceChildren(...presentIds().map((id) => chipEls.get(id)));
  measurePool();
  setPoolHeightNow(Boolean(groups));
  if (groups) {
    groups.forEach((g, gi) => cards[gi].list.replaceChildren(...g.map((id) => chipEls.get(id))));
    poolList.replaceChildren();
  }
  fit(Boolean(groups));
  setPhase(phase);
  status.textContent = groups ? `${groups.length} Gruppen.` : 'Die Namen liegen im Kasten. „Einteilen“ verteilt sie auf die Gruppen.';

  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!alive() || phase === 'busy') return;
      measurePool();
      setPoolHeightNow(phase === 'result');
      fit(phase === 'result');
    }, 150);
  }
  window.addEventListener('resize', onResize);
  mainBtn.focus({ preventScroll: true });
  return sh;
}
