// Timer-Bühne: der laufende Timer im Vollbild, mit Theme, Sanduhr, Zifferntimer und Kreistimer (einzeln oder zusammen).
// Die Zeit läuft über Zeitstempel. Dadurch stimmt sie auch, wenn das Gerät kurz anderes zu tun hat.

import { h, svg } from '../util.js';
import { icon, openSheet } from '../ui.js';
import {
  themeOf, newRun, elapsedMs, isPaused, pauseRun, resumeRun, skipPhase, previousPhase, extendPhase, restartRun, phaseAt, clock, durationText,
} from '../timer.js';

const clockRef = { now: () => Date.now() };
/** Nur für Tests: eigene Uhr (Millisekunden). */
export function _setClockForTest(fn) { clockRef.now = fn || (() => Date.now()); }

// ------------------------------------------------------------------ Ton und Vibration

let audio = null;
function tones(pattern) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    let t = audio.currentTime + 0.02;
    for (const [freq, dur, gap] of pattern) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.28, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      t += dur + gap;
    }
  } catch { /* kein Ton möglich: nicht schlimm */ }
}
const PHASE_TONE = [[660, 0.16, 0.08], [880, 0.28, 0]];
const END_TONE = [[880, 0.2, 0.1], [880, 0.2, 0.1], [1175, 0.5, 0]];
const buzzPattern = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* nicht überall erlaubt */ } };

// ------------------------------------------------------------------ Zeichnen

const NS_POINT = (r, deg) => [100 + r * Math.sin((deg * Math.PI) / 180), 100 - r * Math.cos((deg * Math.PI) / 180)];
const f2 = (x) => x.toFixed(2);

/** Kreisausschnitt von deg1 bis deg2 (Grad ab 12 Uhr, im Uhrzeigersinn), in zwei Hälften, damit auch ein ganzer Kreis geht. */
function wedge(deg1, deg2, r = 92) {
  const mid = (deg1 + deg2) / 2;
  const [x1, y1] = NS_POINT(r, deg1);
  const [xm, ym] = NS_POINT(r, mid);
  const [x2, y2] = NS_POINT(r, deg2);
  return `M100 100 L${f2(x1)} ${f2(y1)} A${r} ${r} 0 0 1 ${f2(xm)} ${f2(ym)} A${r} ${r} 0 0 1 ${f2(x2)} ${f2(y2)} Z`;
}

const GLASS = 'M20 10 H100 C100 52 66 76 64 100 C66 124 100 148 100 190 H20 C20 148 54 124 56 100 C54 76 20 52 20 10 Z';

function buildCircle(durations, colorVars) {
  const total = durations.reduce((a, b) => a + b, 0);
  const el = svg('svg', { viewBox: '0 0 200 200', class: 'ts-circle', role: 'img', 'aria-label': 'Kreistimer' });
  el.append(svg('circle', { cx: 100, cy: 100, r: 96, class: 'ts-track' }));
  const paths = [];
  let start = 0;
  durations.forEach((d, i) => {
    const path = svg('path', { class: 'ts-wedge', style: `fill:${colorVars[i]}`, 'data-phase': String(i) });
    paths.push({ path, from: (start / total) * 360, to: ((start + d) / total) * 360 });
    el.append(path);
    start += d;
  });
  el.append(svg('circle', { cx: 100, cy: 100, r: 7, class: 'ts-pivot' }));
  return {
    el,
    update(elapsed) {
      const a = (Math.min(elapsed, total) / total) * 360;
      paths.forEach((p, i) => {
        const from = Math.max(p.from, a);
        if (p.to - from < 0.05) p.path.setAttribute('d', '');
        else p.path.setAttribute('d', wedge(from, p.to));
        p.path.classList.toggle('now', a >= p.from - 1e-9 && a < p.to - 1e-9);
        p.path.dataset.phase = String(i);
      });
    },
  };
}

function buildHourglass() {
  const el = svg('svg', { viewBox: '0 0 120 200', class: 'ts-hourglass', role: 'img', 'aria-label': 'Sanduhr' });
  const clip = svg('clipPath', { id: `glass-${Math.random().toString(36).slice(2, 8)}` }, svg('path', { d: GLASS }));
  const id = clip.getAttribute('id');
  el.append(svg('defs', {}, clip));
  el.append(svg('path', { d: GLASS, class: 'ts-glass-fill' }));
  const top = svg('rect', { x: 0, width: 120, class: 'ts-sand', 'clip-path': `url(#${id})` });
  const bottom = svg('rect', { x: 0, width: 120, class: 'ts-sand', 'clip-path': `url(#${id})` });
  const stream = svg('rect', { x: 59, width: 2, class: 'ts-sand ts-stream' });
  el.append(top, bottom, stream);
  el.append(svg('path', { d: GLASS, class: 'ts-glass' }));
  el.append(svg('rect', { x: 12, y: 2, width: 96, height: 8, rx: 4, class: 'ts-cap' }), svg('rect', { x: 12, y: 190, width: 96, height: 8, rx: 4, class: 'ts-cap' }));
  return {
    el,
    update(frac, color, running) {
      const f = Math.max(0, Math.min(1, frac));
      const topY = 100 - f * 90;
      top.setAttribute('y', f2(topY)); top.setAttribute('height', f2(100 - topY + 1));
      const botY = 190 - (1 - f) * 78;
      bottom.setAttribute('y', f2(botY)); bottom.setAttribute('height', f2(190 - botY + 1));
      stream.setAttribute('y', '98'); stream.setAttribute('height', f > 0.002 && running ? f2(Math.max(0, botY - 98)) : '0');
      for (const r of [top, bottom, stream]) r.style.fill = color;
    },
  };
}

// ------------------------------------------------------------------ Verzierungen der Themes (einfache, eigene Formen)

function fallers(count, build, { seed = 1 } = {}) {
  const layer = h('div', { class: 'ts-deco', 'aria-hidden': 'true' });
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < count; i += 1) {
    const item = h('span', { class: 'ts-fall' }, build(i, rnd));
    item.style.left = `${f2(rnd() * 96)}%`;
    item.style.animationDuration = `${f2(9 + rnd() * 10)}s`;
    item.style.animationDelay = `${f2(-rnd() * 18)}s`;
    item.style.setProperty('--size', `${f2(10 + rnd() * 16)}px`);
    item.style.setProperty('--sway', `${f2(rnd() * 40 - 20)}px`);
    layer.append(item);
  }
  return layer;
}
const flake = () => svg('svg', { viewBox: '0 0 24 24' }, svg('path', { d: 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }));
const dot = () => svg('svg', { viewBox: '0 0 10 10' }, svg('circle', { cx: 5, cy: 5, r: 4, fill: 'currentColor' }));
const leaf = (i) => svg('svg', { viewBox: '0 0 24 24', style: `color:${['#c4601f', '#dea02b', '#b23a3a', '#8b4a2d'][i % 4]}` }, svg('path', { d: 'M12 2C5 7 4 14 12 22c8-8 7-15 0-20zM12 6v14', fill: 'currentColor', stroke: 'rgba(0,0,0,.25)', 'stroke-width': 1 }));
const star = () => svg('svg', { viewBox: '0 0 24 24' }, svg('path', { d: 'M12 2l2.4 7.2H22l-6.2 4.5 2.4 7.3L12 16.5 5.8 21l2.4-7.3L2 9.2h7.6z', fill: 'currentColor' }));

function ground(...kids) {
  const layer = svg('svg', { viewBox: '0 0 400 120', class: 'ts-ground', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMax slice' });
  layer.append(...kids);
  return layer;
}
const egg = (x, y, c1, c2) => svg('g', { transform: `translate(${x} ${y})` },
  svg('ellipse', { cx: 0, cy: 0, rx: 17, ry: 22, fill: c1 }),
  svg('path', { d: 'M-16 -4l5 -5 5 5 5 -5 5 5 5 -5 5 5 5 -5', fill: 'none', stroke: c2, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
  svg('circle', { cx: -6, cy: 9, r: 2.5, fill: c2 }), svg('circle', { cx: 5, cy: 11, r: 2.5, fill: c2 }));
const flower = (x, y, petal, mid) => svg('g', { transform: `translate(${x} ${y})` },
  svg('path', { d: 'M0 0V40', stroke: '#4f9d57', 'stroke-width': 3, 'stroke-linecap': 'round' }),
  ...[0, 72, 144, 216, 288].map((a) => svg('circle', { cx: 9 * Math.sin((a * Math.PI) / 180), cy: -9 * Math.cos((a * Math.PI) / 180), r: 7, fill: petal })),
  svg('circle', { r: 5.5, fill: mid }));

function decoration(key) {
  switch (key) {
    case 'christmas': {
      const tree = ground(
        svg('g', { transform: 'translate(70 20)' },
          svg('rect', { x: -7, y: 92, width: 14, height: 18, rx: 3, fill: '#7a4a2a' }),
          svg('path', { d: 'M0 0L34 40H-34Z', fill: '#2f8f5b' }), svg('path', { d: 'M0 24L44 70H-44Z', fill: '#379c66' }), svg('path', { d: 'M0 52L54 100H-54Z', fill: '#2f8f5b' }),
          svg('path', { d: 'M0 -14l4.4 9 9.8 1.4-7.100 6.900 1.700 9.800L0 6l-8.800 4.600 1.700-9.800-7.100-6.900 9.800-1.400z', fill: '#f2c14e', transform: 'translate(0 4)' }),
          svg('circle', { cx: -20, cy: 60, r: 5, fill: '#e4574f' }), svg('circle', { cx: 18, cy: 44, r: 5, fill: '#f2c14e' }), svg('circle', { cx: 4, cy: 82, r: 5, fill: '#8fb4d9' })),
        svg('g', { transform: 'translate(330 70)' }, svg('rect', { x: -24, y: 0, width: 48, height: 40, rx: 4, fill: '#e4574f' }), svg('rect', { x: -4, y: 0, width: 8, height: 40, fill: '#f2c14e' }), svg('rect', { x: -24, y: 14, width: 48, height: 8, fill: '#f2c14e' })));
      const flakes = fallers(16, dot, { seed: 7 });
      flakes.className = 'ts-deco ts-snow';
      return [flakes, tree];
    }
    case 'winter': {
      const flakes = fallers(14, flake, { seed: 11 });
      flakes.className = 'ts-deco ts-snow big';
      return [flakes, ground(svg('path', { d: 'M0 100Q60 70 130 92T280 88T400 96V120H0Z', fill: '#ffffff', opacity: 0.85 }), svg('path', { d: 'M0 112Q90 92 190 108T400 106V120H0Z', fill: '#dce9f7' }))];
    }
    case 'easter':
      return [ground(svg('path', { d: 'M0 96Q80 78 160 94T320 90T400 98V120H0Z', fill: '#bfe5c3' }),
        egg(60, 82, '#f48fb1', '#fff'), egg(120, 88, '#7db8ee', '#fff7c2'), egg(250, 84, '#ffc94d', '#ffffff'), egg(330, 88, '#b48ae6', '#ffd6ec'),
        svg('path', { d: 'M0 112Q100 98 200 110T400 108V120H0Z', fill: '#9fd3a6' }))];
    case 'spring':
      return [ground(svg('path', { d: 'M0 104Q100 90 200 102T400 100V120H0Z', fill: '#bfe5c3' }),
        flower(50, 62, '#f4a0bc', '#f7d154'), flower(130, 72, '#ffffff', '#f7d154'), flower(215, 60, '#b68be0', '#f7d154'), flower(300, 70, '#f4a0bc', '#ffffff'), flower(365, 64, '#73b9e8', '#f7d154'))];
    case 'summer': {
      const sun = h('div', { class: 'ts-sun', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 120 120' },
        ...Array.from({ length: 12 }, (_, i) => svg('rect', { x: 56, y: 2, width: 8, height: 20, rx: 4, fill: '#ffb830', transform: `rotate(${i * 30} 60 60)` })),
        svg('circle', { cx: 60, cy: 60, r: 28, fill: '#ffcf3a' })));
      return [sun, ground(svg('path', { d: 'M0 84Q50 66 100 84T200 84T300 84T400 84V120H0Z', fill: '#59c0e0', opacity: 0.85 }), svg('path', { d: 'M0 98Q50 80 100 98T200 98T300 98T400 98V120H0Z', fill: '#1fa3c7' }), svg('path', { d: 'M0 112Q50 100 100 112T200 112T300 112T400 112V120H0Z', fill: '#f5dc9d' }))];
    }
    case 'autumn': {
      const leaves = fallers(12, (i) => leaf(i), { seed: 5 });
      leaves.className = 'ts-deco ts-leaves';
      return [leaves];
    }
    case 'space': {
      const stars = fallers(26, star, { seed: 3 });
      stars.className = 'ts-deco ts-stars';
      const planet = ground(svg('g', { transform: 'translate(320 70)' }, svg('circle', { r: 32, fill: '#7aa2ff' }), svg('path', { d: 'M-26 -10Q0 -30 26 -4', fill: 'none', stroke: '#c4a1ff', 'stroke-width': 6, opacity: 0.8 }),
        svg('ellipse', { rx: 54, ry: 11, fill: 'none', stroke: '#ffd166', 'stroke-width': 4, transform: 'rotate(-18)' })));
      return [stars, planet];
    }
    default:
      return [];
  }
}

// ------------------------------------------------------------------ Bühne

/**
 * Öffnet die Bühne für eine Vorlage { name, theme, views, phases, sound, vibrate }.
 * Rückgabe: das Fenster (mit close()).
 */
export function openTimerStage(timer, { onClose = null } = {}) {
  const theme = themeOf(timer.theme);
  const sh = openSheet({ title: timer.name, subtitle: '', size: 'stage', onClose: () => { stop(); if (onClose) onClose(); } });
  const overlay = sh.el.parentElement;
  overlay.classList.add('stage-overlay');
  sh.el.classList.add('timer-stage', `theme-${theme.key}`);
  sh.el.dataset.theme = theme.key;
  if (theme.bg) {
    sh.el.style.setProperty('--st-bg1', theme.bg[0]);
    sh.el.style.setProperty('--st-bg2', theme.bg[1]);
    sh.el.style.setProperty('--st-ink', theme.ink);
    sh.el.style.setProperty('--st-soft', theme.soft);
    sh.el.style.setProperty('--st-track', theme.track);
    sh.el.style.setProperty('--st-pbg', theme.ink);
    sh.el.style.setProperty('--st-pfg', theme.bg[0]);
    sh.el.dataset.mode = theme.mode;
  }
  theme.palette.forEach((c, i) => sh.el.style.setProperty(`--p${i}`, c));
  for (const node of decoration(theme.deco)) sh.el.append(node);

  // Bildschirm anlassen, solange der Timer läuft (wo der Browser das erlaubt)
  let wake = null;
  const keepAwake = async () => { try { if (navigator.wakeLock && !wake && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); if (wake) wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; } };
  const onVisible = () => { if (document.visibilityState === 'visible') keepAwake(); };
  document.addEventListener('visibilitychange', onVisible);
  keepAwake();

  const startNow = clockRef.now();
  let run = newRun(timer.phases, startNow);
  let lastIndex = 0;
  let announcedEnd = false;
  let timerId = null;

  const colorVar = (phaseIndex) => `var(--p${timer.phases[phaseIndex] ? timer.phases[phaseIndex].color : phaseIndex % 8})`;
  const views = timer.views;
  const circle = views.includes('circle') ? buildCircle(run.durations, timer.phases.map((_, i) => colorVar(i))) : null;
  const glass = views.includes('hourglass') ? buildHourglass() : null;
  const phaseName = h('div', { class: 'ts-phase-name', id: 'ts-phase-name' });
  const phaseNo = h('div', { class: 'ts-phase-no', id: 'ts-phase-no' });
  const big = h('div', { class: 'ts-big', id: 'ts-big', role: 'timer', 'aria-live': 'off' });
  const small = h('div', { class: 'ts-small', id: 'ts-small' });
  const status = h('div', { class: 'ts-status sr-only', role: 'status', 'aria-live': 'polite', id: 'ts-status' });
  const chips = h('ol', { class: 'ts-phases' });
  const chipEls = [];

  const visual = h('div', { class: `ts-visuals views-${views.length}` },
    glass ? h('div', { class: 'ts-vis glass-vis' }, glass.el) : null,
    circle ? h('div', { class: 'ts-vis circle-vis' }, circle.el) : null,
    views.includes('digits') ? h('div', { class: 'ts-vis digits-vis' }, big, small) : null);

  const drawChips = () => {
    chips.replaceChildren();
    chipEls.length = 0;
    run.durations.forEach((d, i) => {
      const li = h('li', { class: 'ts-chip', 'data-phase': String(i) },
        h('span', { class: 'ts-dot', style: { background: colorVar(i) }, 'aria-hidden': 'true' }),
        h('span', { class: 'ts-chip-name' }, timer.phases[i] ? timer.phases[i].name : `Phase ${i + 1}`),
        h('span', { class: 'ts-chip-time' }, durationText(d)));
      chipEls.push(li);
      chips.append(li);
    });
  };
  drawChips();

  const pauseBtn = h('button', { class: 'btn primary ts-btn', id: 'ts-pause', type: 'button', onclick: () => togglePause() });
  const setPauseLabel = () => { pauseBtn.replaceChildren(icon(isPaused(run) ? 'play' : 'pause', 20), isPaused(run) ? 'Weiter' : 'Pause'); };
  const mk = (id, label, ic, fn) => h('button', { class: 'btn ts-btn', id, type: 'button', 'aria-label': label, onclick: fn }, icon(ic, 20), h('span', { class: 'ts-btn-text' }, label));
  const prevBtn = mk('ts-prev', 'Zurück', 'chevronLeft', () => { run = previousPhase(run, clockRef.now()); tick(true); });
  const nextBtn = mk('ts-next', 'Überspringen', 'chevronRight', () => { run = skipPhase(run, clockRef.now()); tick(true); });
  const plusBtn = mk('ts-plus', '+1 Min', 'plus', () => { run = extendPhase(run, clockRef.now(), 60); drawChips(); tick(true); });
  const restartBtn = mk('ts-restart', 'Neu starten', 'undo', () => { run = restartRun(run, clockRef.now()); lastIndex = 0; announcedEnd = false; sh.el.classList.remove('is-done'); drawChips(); tick(true); });
  sh.setActions(restartBtn, prevBtn, pauseBtn, nextBtn, plusBtn);

  sh.body.append(h('div', { class: 'ts-main' },
    h('div', { class: 'ts-top' }, phaseNo, phaseName),
    visual, status,
    chips));

  function togglePause() {
    const now = clockRef.now();
    run = isPaused(run) ? resumeRun(run, now) : pauseRun(run, now);
    sh.el.classList.toggle('is-paused', isPaused(run));
    setPauseLabel();
    tick(true);
  }

  function tick(force = false) {
    const now = clockRef.now();
    const elapsed = elapsedMs(run, now) / 1000;
    const at = phaseAt(run.durations, elapsed);
    const multi = run.durations.length > 1;
    phaseName.textContent = at.done ? 'Zeit ist um' : (timer.phases[at.index] ? timer.phases[at.index].name : `Phase ${at.index + 1}`);
    phaseNo.textContent = [multi && !at.done ? `Phase ${at.index + 1} von ${run.durations.length}` : '', isPaused(run) && !at.done ? 'pausiert' : ''].filter(Boolean).join(' · ');
    big.textContent = clock(at.done ? 0 : at.left);
    small.textContent = multi && !at.done ? `Gesamt noch ${clock(at.leftTotal)}` : '';
    big.setAttribute('aria-label', at.done ? 'Zeit ist um' : `Noch ${clock(at.left)}`);
    if (circle) circle.update(elapsed);
    if (glass) glass.update(at.total ? at.leftTotal / at.total : 0, colorVar(at.index), !isPaused(run) && !at.done);
    chipEls.forEach((li, i) => {
      li.classList.toggle('now', !at.done && i === at.index);
      li.classList.toggle('past', at.done || i < at.index);
    });
    sh.el.classList.toggle('is-done', at.done);
    pauseBtn.disabled = at.done;
    nextBtn.disabled = at.done;
    plusBtn.disabled = at.done;
    if (at.done) {
      if (!announcedEnd) {
        announcedEnd = true;
        status.textContent = 'Die Zeit ist um.';
        if (timer.sound) tones(END_TONE);
        if (timer.vibrate) buzzPattern([200, 100, 200, 100, 400]);
      }
    } else {
      if (announcedEnd) { announcedEnd = false; status.textContent = ''; }
      if (at.index !== lastIndex) {
        if (!force || at.index > lastIndex) { // auch nach "Überspringen" ein Ton, damit die Klasse den Wechsel hört
          status.textContent = `${phaseName.textContent} beginnt.`;
          if (timer.sound) tones(PHASE_TONE);
          if (timer.vibrate) buzzPattern([120, 60, 120]);
        }
        lastIndex = at.index;
      }
    }
    if (force) setPauseLabel();
  }

  function stop() {
    if (timerId) clearInterval(timerId);
    timerId = null;
    document.removeEventListener('visibilitychange', onVisible);
    if (wake) { try { wake.release(); } catch { /* schon frei */ } wake = null; }
  }
  setPauseLabel();
  tick(true);
  timerId = setInterval(() => tick(false), 100);
  return sh;
}
