// Timer-Bühne: der laufende Timer im Vollbild, mit Theme, Sanduhr, Zifferntimer und Kreistimer (einzeln oder zusammen).
// Die Zeit läuft über Zeitstempel. Dadurch stimmt sie auch, wenn das Gerät kurz anderes zu tun hat.

import { h, svg } from '../util.js';
import { decoration } from './timer-scenes.js';
import { workSymbol } from './work-symbols.js';
import { icon, openSheet } from '../ui.js';
import {
  themeOf, symbolName, guessSymbol, newRun, elapsedMs, isPaused, pauseRun, resumeRun, skipPhase, previousPhase, extendPhase, restartRun, phaseAt, clock, durationText,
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

/**
 * Kreisausschnitt von deg1 bis deg2 (Grad ab 12 Uhr, im Uhrzeigersinn).
 * Der Bogen wird an festen Stellen (alle 30 Grad) geteilt und genau gerechnet. Bei fast halben Kreisen und gerundeten
 * Endpunkten verschiebt der Browser sonst den Mittelpunkt des Bogens, und die Scheibe pulsiert beim Ablaufen.
 */
function wedge(deg1, deg2, r = 92) {
  const at = (deg) => NS_POINT(r, deg).map((v) => v.toFixed(4)).join(' ');
  let d = `M100 100 L${at(deg1)}`;
  for (let stop = (Math.floor(deg1 / 30) + 1) * 30; stop < deg2 - 1e-6; stop += 30) d += ` A${r} ${r} 0 0 1 ${at(stop)}`;
  return `${d} A${r} ${r} 0 0 1 ${at(deg2)} Z`;
}

const GLASS = 'M20 10 H100 C100 52 66 76 64 100 C66 124 100 148 100 190 H20 C20 148 54 124 56 100 C54 76 20 52 20 10 Z';

function buildCircle(durations, colorVars) {
  const el = svg('svg', { viewBox: '0 0 200 200', class: 'ts-circle', role: 'img', 'aria-label': 'Kreistimer' });
  el.append(svg('circle', { cx: 100, cy: 100, r: 96, class: 'ts-track' }));
  const paths = [];
  durations.forEach((_, i) => {
    const path = svg('path', { class: 'ts-wedge', style: `fill:${colorVars[i]}`, 'data-phase': String(i) });
    paths.push(path);
    el.append(path);
  });
  el.append(svg('circle', { cx: 100, cy: 100, r: 7, class: 'ts-pivot' }));
  return {
    el,
    /** now: die aktuellen Phasendauern. Nach „+1 Min“ ist die volle Scheibe die neue Gesamtzeit: Sie springt etwas zurück und läuft langsamer. */
    update(elapsed, now) {
      const total = now.reduce((x, y) => x + y, 0);
      const a = (Math.min(elapsed, total) / total) * 360;
      let start = 0;
      paths.forEach((path, i) => {
        const begin = (start / total) * 360;
        start += now[i];
        const end = (start / total) * 360;
        const from = Math.max(begin, a);
        path.setAttribute('d', end - from < 0.05 ? '' : wedge(from, end));
        path.classList.toggle('now', a >= begin - 1e-9 && a < end - 1e-9);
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
  const scenery = decoration(theme.deco, sh.el);
  if (scenery) sh.el.classList.add('has-props');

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
  const symbolEl = h('div', { class: 'ts-symbol', id: 'ts-symbol' });
  let shownSymbol = '';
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
        workSymbol(timer.phases[i] && timer.phases[i].symbol, 18),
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

  if (timer.phases.some((p) => p.symbol)) sh.el.classList.add('has-symbols');
  sh.body.append(h('div', { class: 'ts-main' },
    h('div', { class: 'ts-top' }, symbolEl, h('div', { class: 'ts-top-text' }, phaseNo, phaseName)),
    visual, status,
    chips));

  function togglePause() {
    const now = clockRef.now();
    run = isPaused(run) ? resumeRun(run, now) : pauseRun(run, now);
    sh.el.classList.toggle('is-paused', isPaused(run));
    setPauseLabel();
    tick(true);
  }

  /** Das Arbeitssymbol der Phase. Heißt die Phase anders („Aufgabe 3“), steht die Arbeitsform darunter. */
  function drawSymbol(phase) {
    const key = (phase && phase.symbol) || '';
    const id = key && `${key}|${phase.name}`;
    if (id === shownSymbol) return;
    shownSymbol = id;
    const pic = workSymbol(key, 96);
    const label = symbolName(key);
    const same = key && guessSymbol(phase.name) === key;
    symbolEl.replaceChildren(...(pic ? [pic, ...(same ? [] : [h('span', { class: 'ts-symbol-name' }, label)])] : []));
    symbolEl.hidden = !pic;
  }

  function tick(force = false) {
    const now = clockRef.now();
    const elapsed = elapsedMs(run, now) / 1000;
    const at = phaseAt(run.durations, elapsed);
    const multi = run.durations.length > 1;
    phaseName.textContent = at.done ? 'Zeit ist um' : (timer.phases[at.index] ? timer.phases[at.index].name : `Phase ${at.index + 1}`);
    drawSymbol(at.done ? null : timer.phases[at.index]);
    phaseNo.textContent = [multi && !at.done ? `Phase ${at.index + 1} von ${run.durations.length}` : '', isPaused(run) && !at.done ? 'pausiert' : ''].filter(Boolean).join(' · ');
    big.textContent = clock(at.done ? 0 : at.left);
    small.textContent = multi && !at.done ? `Gesamt noch ${clock(at.leftTotal)}` : '';
    big.setAttribute('aria-label', at.done ? 'Zeit ist um' : `Noch ${clock(at.left)}`);
    if (circle) circle.update(elapsed, run.durations);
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
    if (scenery) scenery.stop();
    document.removeEventListener('visibilitychange', onVisible);
    if (wake) { try { wake.release(); } catch { /* schon frei */ } wake = null; }
  }
  setPauseLabel();
  tick(true);
  timerId = setInterval(() => tick(false), 100);
  return sh;
}
