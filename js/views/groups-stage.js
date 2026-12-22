// Klassenansicht der Gruppen: der große Bildschirm für die Klasse.
// Oben liegen alle Namen in einem Kasten, darunter warten die farbigen Gruppen. „Einteilen“ lässt die Namen in die Gruppen fliegen,
// „Neu mischen“ sammelt sie wieder im Kasten ein. Gezeigt werden NUR Namen: keine Stärken, Durchschnitte oder Regeln.

import { h, clear } from '../util.js';
import { icon, openSheet, buzz } from '../ui.js';

/** Namen der Gruppenfarben. Die Farben selbst stehen in der CSS-Datei (.sg-c0 …). */
export const STAGE_COLOR_NAMES = ['Rot', 'Blau', 'Grün', 'Orange', 'Violett', 'Türkis', 'Pink', 'Gelb', 'Braun', 'Limette', 'Schiefer', 'Himmelblau'];

const POOL_COMPACT = [60, 50, 42]; // Höhe des Kastens, wenn er leer ist (px), je Dichte-Stufe
const TIERS = POOL_COMPACT.length; // Dichte-Stufen: 0 luftig, 1 eng, 2 sehr eng (CSS: .sg-root[data-tier])
const TIER_FACTOR = [1, 0.94, 0.88]; // enger wird es nur, wenn die Namen dadurch deutlich größer werden
const MIN_CARD = 120; // schmalste Gruppenkarte (px)
const MIN_FONT = 12; // kleinste Schrift der eingeteilten Namen (px); erst darunter darf geblättert werden
const HEAD_MIN = [0.72, 0.8, 0.92]; // so weit darf der Kartenkopf schrumpfen, je Dichte-Stufe
const MAX_KID_COLS = 3; // so viele Namen dürfen in einer Karte nebeneinander stehen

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
  function cleanup() { watcher.disconnect(); clearTimeout(resizeTimer); }
  const sh = openSheet({ title: 'Gruppen', subtitle: className, size: 'stage sg-sheet', onClose: (r) => { cleanup(); if (onClose) onClose(r); } });
  sh.el.parentElement.classList.add('stage-overlay', 'sg-overlay');
  const alive = () => sh.el.isConnected;

  let groups = getGroups();
  let phase = groups ? 'result' : 'pool'; // pool: Namen im Kasten · busy: Animation läuft · result: Namen sind in den Gruppen
  const chipEls = new Map();
  let cards = [];
  let poolFull = 120;
  let maxKids = 1; // Kinder in der größten Gruppe
  let fitted = ''; // Größe der Bühne, für die zuletzt eingepasst wurde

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

  /** Karten anlegen (nur wenn sich die Anzahl ändert) und die Größe der größten Gruppe merken. */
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
    maxKids = Math.max(1, rows);
  }

  /** Höhe des Kastens für alle Namen messen (mit unsichtbaren Kopien), damit nichts springt, wenn Namen kommen und gehen. */
  function measurePool() {
    const keep = poolBox.style.height;
    poolBox.style.transition = 'none';
    poolBox.style.height = 'auto';
    const probe = h('ul', { class: 'sg-pool-list sg-probe', 'aria-hidden': 'true' }, presentIds().map((id) => makeChip(id)));
    poolBox.classList.add('probing');
    poolBox.append(probe);
    const height = Math.ceil(poolBox.getBoundingClientRect().height);
    probe.remove();
    poolBox.classList.remove('probing');
    poolBox.style.height = keep;
    void poolBox.offsetHeight; // Übergang erst danach wieder erlauben
    poolBox.style.transition = '';
    return height;
  }
  const setPoolHeight = (compact) => { poolBox.style.height = `${compact ? POOL_COMPACT[Number(root.dataset.tier) || 0] : poolFull}px`; };
  const setPoolHeightNow = (compact) => {
    poolBox.style.transition = 'none';
    setPoolHeight(compact);
    void poolBox.offsetHeight;
    poolBox.style.transition = '';
  };

  /** Breite des breitesten Kartenkopfs („Gruppe 12“ mit dem längsten Farbnamen) in der aktuellen Dichte-Stufe. */
  function measureHead() {
    const family = getComputedStyle(root).fontFamily;
    const colors = STAGE_COLOR_NAMES.slice(0, cards.length).sort((a, b) => textWidth100(b, family) - textWidth100(a, family));
    const probe = h('div', { class: 'sg-head sg-head-probe', 'aria-hidden': 'true' }, h('h3', {}, `Gruppe ${cards.length}`), h('span', { class: 'sg-colorname' }, colors[0]));
    cards[0].el.append(probe);
    const { width, height } = probe.getBoundingClientRect();
    probe.remove();
    return { width, height };
  }

  /** Alle Maße einer Dichte-Stufe direkt am Bildschirm ablesen (dann stimmen sie auch bei großer Systemschrift). */
  function measureTier(tier) {
    root.dataset.tier = String(tier);
    const px = (el, prop) => parseFloat(getComputedStyle(el)[prop]) || 0;
    const { el } = cards[0];
    const head = measureHead();
    return {
      tier,
      pool: measurePool(),
      headWidth: head.width,
      gap: px(grid, 'columnGap'),
      rootGap: px(root, 'rowGap'),
      padX: px(el, 'paddingLeft') + px(el, 'paddingRight'),
      overhead: px(el, 'paddingTop') + px(el, 'paddingBottom') + head.height + px(el, 'rowGap'),
    };
  }

  /** Höhe eines Namens, wenn `rows` Namen untereinander in `space` Pixel passen sollen (Abstand wie in der CSS-Datei: 16 %, 3 bis 8 px). */
  function chipHeight(space, rows) {
    const gapFor = (chip) => Math.min(8, Math.max(3, chip * 0.16));
    let chip = space / rows;
    for (let i = 0; i < 6; i += 1) chip = (space - (rows - 1) * gapFor(chip)) / rows;
    return Math.min(64, Math.floor(chip * 2 - 0.5) / 2);
  }

  /**
   * Sucht die Aufteilung mit den größten Namen, bei der alle Gruppen ohne Blättern auf den Bildschirm passen:
   * Spalten der Karten, Spalten der Namen in einer Karte und Dichte-Stufe. Sie gilt für beide Zustände des Kastens
   * (voll und leer), damit die Karten beim Einteilen nicht umspringen.
   */
  function chooseLayout() {
    const bodyStyle = getComputedStyle(sh.body);
    const width = grid.clientWidth;
    const height = sh.body.clientHeight - parseFloat(bodyStyle.paddingTop) - parseFloat(bodyStyle.paddingBottom);
    const count = cards.length;
    const family = getComputedStyle(root).fontFamily;
    const names = [...new Set([...presentIds(), ...(groups ? groups.flat() : [])])].map(nameOf);
    const widest = Math.max(1, ...names.map((n) => textWidth100(n, family)));
    const zoom = measureZoom(family);
    let best = null;
    root.classList.add('sg-measuring'); // ohne Übergänge, sonst liest man noch die alten Maße
    root.style.setProperty('--head-scale', '1');
    for (let tier = 0; tier < TIERS; tier += 1) {
      const m = measureTier(tier);
      const chipPad = [28, 22, 16][tier]; // Innenabstand links und rechts im Namen, wie in der CSS-Datei
      for (let cols = 1; cols <= count; cols += 1) {
        const cardWidth = (width - (cols - 1) * m.gap) / cols;
        if (cols > 1 && cardWidth < MIN_CARD) break;
        const cardRows = Math.ceil(count / cols);
        const inner = cardWidth - m.padX;
        const headScale = Math.min(1, (inner - 34) / (m.headWidth - 34)); // 34 px: Abstände im Kopf, die nicht mitschrumpfen
        const listSpace = (pool) => (height - pool - m.rootGap - (cardRows - 1) * m.gap) / cardRows - m.overhead;
        for (let kidCols = 1; kidCols <= Math.min(MAX_KID_COLS, maxKids); kidCols += 1) {
          const rows = Math.ceil(maxKids / kidCols);
          const room = (inner - (kidCols - 1) * 8) / kidCols - chipPad - 2;
          const fontFor = (chip) => Math.min(28, Math.max(chip * 0.5, Math.min(22, chip * 0.62)), (100 * room) / widest) / zoom;
          const chip = chipHeight(listSpace(POOL_COMPACT[tier]), rows);
          const chipFull = chipHeight(listSpace(m.pool), rows);
          const font = fontFor(chip);
          let score = font * TIER_FACTOR[tier] * 0.97 ** (cols * cardRows - count) * 0.93 ** (kidCols - 1);
          if (cols === columnsFor(count)) score *= 1.08; // gewohntes Raster bevorzugen
          if (headScale < HEAD_MIN[tier]) score *= 0.6; // Kopf der Karte wäre abgeschnitten
          if (chipFull < 10) score *= 0.5; // passt nicht, solange die Namen noch im Kasten liegen
          if (!best || score > best.score) best = { score, headScale: Math.max(HEAD_MIN[tier], headScale), tier, cols, kidCols, rows, pool: m.pool, chip, chipFull, font, fontFor };
        }
      }
    }
    root.dataset.tier = String(best.tier);
    void root.offsetHeight;
    root.classList.remove('sg-measuring');
    return best;
  }

  /** Vergrößerung durch die Schriftgröße des Geräts (Android vergrößert Text in der App zusätzlich). */
  function measureZoom(family) {
    const text = 'Gruppe Mmm';
    const probe = h('span', { class: 'sg-zoom-probe', 'aria-hidden': 'true', style: `font-family:${family}` }, text);
    root.append(probe);
    const zoom = probe.getBoundingClientRect().width / textWidth100(text, family);
    probe.remove();
    return zoom > 1.02 ? zoom : 1;
  }

  /**
   * Raster und Namensgröße einstellen, sodass alle Gruppen ohne Blättern auf den Bildschirm passen.
   * compact: der Kasten ist leer (klein), die Namen dürfen größer werden. animate: Größe gleitet über (sonst sofort).
   */
  function fit(compact = false, animate = false) {
    if (!cards.length) return;
    const from = poolBox.getBoundingClientRect().height;
    const l = chooseLayout();
    poolFull = l.pool;
    grid.style.gridTemplateColumns = `repeat(${l.cols}, minmax(0, 1fr))`;
    root.style.setProperty('--rows', String(l.rows));
    root.style.setProperty('--kid-cols', String(l.kidCols));
    root.style.setProperty('--head-scale', l.headScale.toFixed(3));
    fitted = `${sh.body.clientWidth}x${sh.body.clientHeight}`;
    // Auf sehr kleinen Bildschirmen (Handy) bleiben die eingeteilten Namen lesbar, dort wird geblättert.
    const small = l.font < MIN_FONT || l.chip < 20;
    const value = compact ? (small ? Math.max(l.chip, 28) : l.chip) : Math.max(8, l.chipFull);
    const font = compact ? Math.max(MIN_FONT, l.fontFor(value)) : Math.max(5, l.fontFor(value));
    const apply = () => { root.style.setProperty('--chip-h', `${value}px`); root.style.setProperty('--chip-fs', `${font}px`); };
    if (animate) {
      poolBox.style.height = `${from}px`;
      void poolBox.offsetHeight;
      setPoolHeight(compact); // der Kasten gleitet auf seine neue Höhe
      apply();
      return;
    }
    setPoolHeightNow(compact);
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
    fit(false, true); // der Kasten wächst, die Gruppen (samt Namen) rutschen mit nach unten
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
    onResize(); // falls das Gerät während der Animation gedreht wurde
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
    fit(true, true); // der leere Kasten schrumpft, die Gruppen rutschen nach oben, die Namen werden größer
    if (!noMotion()) await wait(440);
    if (!alive()) return;
    setPhase('result');
    onResize();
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
  if (groups) {
    groups.forEach((g, gi) => cards[gi].list.replaceChildren(...g.map((id) => chipEls.get(id))));
    poolList.replaceChildren();
  }
  fit(Boolean(groups));
  setPhase(phase);
  status.textContent = groups ? `${groups.length} Gruppen.` : 'Die Namen liegen im Kasten. „Einteilen“ verteilt sie auf die Gruppen.';

  /** Neu einpassen, wenn sich der Platz ändert (Drehen, geteilter Bildschirm, ein- und ausgeblendete Systemleisten). */
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!alive() || phase === 'busy' || fitted === `${sh.body.clientWidth}x${sh.body.clientHeight}`) return;
      fit(phase === 'result');
    }, 150);
  }
  const watcher = new ResizeObserver(onResize);
  watcher.observe(sh.body);
  mainBtn.focus({ preventScroll: true });
  return sh;
}
