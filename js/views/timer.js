// Timer: Vorlagen mit selbst benannten Phasen (z. B. 5 Min Stille, 10 Min Partner, 5 Min gemeinsam), Themes und
// Anzeigearten (Sanduhr, Zifferntimer, Kreistimer, auch kombiniert). Die Vorlagen liegen auf dem Gerät und stehen in der Sicherung.
// Mit dem Timer sind keine Namen oder Noten verbunden.

import { h, clear, uid } from '../util.js';
import { icon, sameRoute, openSheet, confirmDialog, field, errorText, toast } from '../ui.js';
import * as db from '../db.js';
import {
  MAX_TIMERS, MAX_PHASES, MAX_PHASE_SECONDS, PHASE_COLORS, THEMES, VIEWS, SYMBOLS, symbolName, guessSymbol, themeOf, cleanTimer, cleanTimers, exampleTimers, totalSeconds, durationText,
} from '../timer.js';
import { openTimerStage } from './timer-stage.js';
import { workSymbol } from './work-symbols.js';

const SEEDED_KEY = 'timer:seeded';
const QUICK_KEY = 'timer:quick';
const QUICK_MINUTES = [1, 5, 10, 15, 20, 30];
const VIEW_HINT = { hourglass: 'Sand rieselt nach unten', digits: 'große Ziffern', circle: 'bunte Scheibe läuft ab' };

// ------------------------------------------------------------------ Speicher

export async function loadTimers() {
  const list = cleanTimers(await db.getAll('timers'));
  return list.sort((a, b) => (a.createdAt - b.createdAt) || a.name.localeCompare(b.name, 'de'));
}

/** Beim ersten Besuch drei Beispiele anlegen. Wer sie löscht, bekommt sie nicht wieder. */
async function seedOnce() {
  if (await db.metaGet(SEEDED_KEY, false)) return;
  await db.metaSet(SEEDED_KEY, true);
  const existing = await db.getAll('timers');
  if (existing.length) return;
  await db.putMany('timers', exampleTimers(uid));
}

const saveTimer = (t) => db.put('timers', t);
const deleteTimer = (id) => db.del('timers', id);

// ------------------------------------------------------------------ Darstellung

const swatchBackground = (theme) => (theme.bg ? `linear-gradient(135deg, ${theme.bg[0]}, ${theme.bg[1]})` : 'linear-gradient(135deg, var(--surface), var(--area-tint2))');

function themeSwatch(theme, { size = '' } = {}) {
  const dots = theme.palette.slice(0, 4).map((c) => h('i', { style: { background: c } }));
  const el = h('span', { class: `theme-swatch ${size}`.trim(), 'aria-hidden': 'true' }, ...dots);
  el.style.background = swatchBackground(theme);
  return el;
}

function phaseBar(timer) {
  const theme = themeOf(timer.theme);
  const total = totalSeconds(timer.phases);
  const bar = h('span', { class: 'phase-bar', 'aria-hidden': 'true' });
  for (const p of timer.phases) {
    const seg = h('i', {});
    seg.style.flex = String(p.seconds / total);
    seg.style.background = theme.palette[p.color % theme.palette.length];
    bar.append(seg);
  }
  return bar;
}

const summary = (t) => t.phases.length === 1
  ? t.phases[0].name
  : t.phases.map((p) => `${p.name} ${durationText(p.seconds)}`).join(' · ');
const viewsText = (t) => VIEWS.filter((v) => t.views.includes(v.key)).map((v) => v.name).join(', ');

const VIEW_KEYS = VIEWS.map((v) => v.key);
const cleanQuickPrefs = (raw) => {
  const views = VIEW_KEYS.filter((k) => raw && Array.isArray(raw.views) && raw.views.includes(k));
  return { views: views.length ? views : ['digits', 'circle'], theme: raw && THEMES.some((t) => t.key === raw.theme) ? raw.theme : 'classic', symbol: raw && SYMBOLS.some((s) => s.key === raw.symbol) ? raw.symbol : '' };
};

// ------------------------------------------------------------------ Seite

export async function renderTimer(app, isCurrent = sameRoute()) {
  const here = location.hash;
  await seedOnce();
  const timers = await loadTimers();
  if (!isCurrent()) return;
  const rerender = () => (location.hash === here ? renderTimer(app) : undefined);
  clear(app);

  const start = (t) => openTimerStage(t);
  const card = (t) => {
    const theme = themeOf(t.theme);
    return h('article', { class: 'timer-card', 'data-timer': t.id },
      themeSwatch(theme, { size: 'big' }),
      h('div', { class: 'timer-card-text' },
        h('h3', {}, t.name),
        h('p', { class: 'timer-card-sub' }, `${durationText(totalSeconds(t.phases))} · ${summary(t)}`),
        phaseBar(t),
        h('p', { class: 'timer-card-meta' }, `${theme.name} · ${viewsText(t)}`)),
      h('div', { class: 'timer-card-actions' },
        h('button', { class: 'btn primary timer-start', type: 'button', 'aria-label': `${t.name} starten`, onclick: () => start(t) }, icon('play', 18), 'Start'),
        h('button', { class: 'icon-btn timer-edit', type: 'button', 'aria-label': `${t.name} bearbeiten`, onclick: () => openTimerEditor(t, { onChanged: rerender }) }, icon('edit', 20))));
  };

  // Schnellstart: Anzeige (eine oder mehrere) und Theme sind wählbar und werden gemerkt.
  const quickPrefs = cleanQuickPrefs(await db.metaGet(QUICK_KEY, null));
  const quickViews = h('div', { class: 'quick-views', role: 'group', 'aria-label': 'Anzeige beim Schnellstart' });
  const drawQuickViews = () => {
    clear(quickViews);
    for (const v of VIEWS) {
      const on = quickPrefs.views.includes(v.key);
      quickViews.append(h('button', {
        class: 'quick-view', type: 'button', 'aria-pressed': String(on), 'data-view': v.key,
        onclick: () => {
          if (on && quickPrefs.views.length === 1) { toast('Mindestens eine Anzeige bleibt an.'); return; }
          quickPrefs.views = VIEWS.map((x) => x.key).filter((k) => (k === v.key ? !on : quickPrefs.views.includes(k)));
          db.metaSet(QUICK_KEY, { ...quickPrefs }).catch(() => {});
          drawQuickViews();
        },
      }, on ? icon('check', 16) : null, v.name));
    }
  };
  drawQuickViews();
  const quickTheme = h('select', { id: 'tm-quick-theme', 'aria-label': 'Theme beim Schnellstart' }, THEMES.map((t) => h('option', { value: t.key }, t.name)));
  quickTheme.value = quickPrefs.theme;
  quickTheme.addEventListener('change', () => { quickPrefs.theme = quickTheme.value; db.metaSet(QUICK_KEY, { ...quickPrefs }).catch(() => {}); });
  const quickSymbol = h('select', { id: 'tm-quick-symbol', 'aria-label': 'Arbeitssymbol beim Schnellstart' }, h('option', { value: '' }, 'Ohne'), SYMBOLS.map((s) => h('option', { value: s.key }, s.name)));
  quickSymbol.value = quickPrefs.symbol;
  quickSymbol.addEventListener('change', () => { quickPrefs.symbol = quickSymbol.value; db.metaSet(QUICK_KEY, { ...quickPrefs }).catch(() => {}); });
  const quick = h('div', { class: 'quick-row', role: 'group', 'aria-label': 'Schnellstart' },
    QUICK_MINUTES.map((m) => h('button', {
      class: 'quick-chip', type: 'button', 'data-min': String(m), 'aria-label': `${m} ${m === 1 ? 'Minute' : 'Minuten'} starten`,
      onclick: () => start({ id: 'quick', name: `${m} ${m === 1 ? 'Minute' : 'Minuten'}`, theme: quickPrefs.theme, views: [...quickPrefs.views], sound: true, vibrate: true, createdAt: 0, phases: [{ id: 'p1', name: symbolName(quickPrefs.symbol) || 'Zeit', seconds: m * 60, color: 0, symbol: quickPrefs.symbol }] }),
    }, `${m} Min`)));
  const quickBlock = h('section', { class: 'card-block', 'aria-label': 'Schnell starten' },
    h('h2', { class: 'sheet-section' }, 'Schnell starten'),
    h('div', { class: 'quick-opts' },
      h('div', { class: 'quick-opt' }, h('span', { class: 'quick-label' }, 'Anzeige'), quickViews),
      h('label', { class: 'quick-opt quick-theme', for: 'tm-quick-theme' }, h('span', { class: 'quick-label' }, 'Theme'), quickTheme),
      h('label', { class: 'quick-opt quick-theme', for: 'tm-quick-symbol' }, h('span', { class: 'quick-label' }, 'Arbeitssymbol'), quickSymbol)),
    quick);

  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('h1', { class: 'title' }, 'Timer')),
    h('main', { class: 'page timer-page' },
      quickBlock,
      h('section', { class: 'timer-list', 'aria-label': 'Meine Timer' },
        h('div', { class: 'section-row' },
          h('h2', { class: 'sheet-section' }, 'Meine Timer'),
          h('button', { class: 'btn primary', id: 'tm-new', type: 'button', disabled: timers.length >= MAX_TIMERS, onclick: () => openTimerEditor(null, { onChanged: rerender }) }, icon('plus', 18), 'Neuer Timer')),
        timers.length
          ? timers.map(card)
          : h('div', { class: 'empty-note', id: 'tm-empty' }, h('p', {}, 'Noch kein eigener Timer. Lege einen an, zum Beispiel mit den Phasen Stille, Partner und Gemeinsam.'))),
    ),
  );
}

// ------------------------------------------------------------------ Bearbeiten

const toDraft = (t) => ({
  id: t ? t.id : uid(),
  isNew: !t,
  name: t ? t.name : '',
  theme: t ? t.theme : 'classic',
  views: t ? [...t.views] : ['circle', 'digits'],
  sound: t ? t.sound : true,
  vibrate: t ? t.vibrate : true,
  createdAt: t ? t.createdAt : Date.now(),
  phases: t
    ? t.phases.map((p) => ({ id: p.id, name: p.name, min: Math.floor(p.seconds / 60), sec: p.seconds % 60, color: p.color, symbol: p.symbol, symbolSet: true }))
    : [{ id: 'p1', name: 'Arbeitsphase', min: 10, sec: 0, color: 0, symbol: '' }],
});

const secondsOfRow = (p) => Math.round((Number(p.min) || 0) * 60 + (Number(p.sec) || 0));

export function openTimerEditor(timer, { onChanged = null } = {}) {
  const d = toDraft(timer);
  const sh = openSheet({ title: timer ? 'Timer bearbeiten' : 'Neuer Timer', size: 'wide' });
  const err = h('div', { id: 'tm-error' });

  // Name
  const nameIn = h('input', { type: 'text', id: 'tm-name', maxLength: 40, value: d.name, placeholder: 'z. B. Partnerarbeit', autocomplete: 'off', oninput: () => { d.name = nameIn.value; } });

  // Theme
  const themeBox = h('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': 'Theme' });
  const drawThemes = () => {
    clear(themeBox);
    for (const t of THEMES) {
      themeBox.append(h('button', {
        class: 'theme-pick', type: 'button', role: 'radio', 'aria-checked': String(d.theme === t.key), 'data-theme': t.key,
        onclick: () => { d.theme = t.key; drawThemes(); drawPhases(); },
      }, themeSwatch(t), h('span', {}, t.name)));
    }
  };

  // Anzeigearten (mindestens eine)
  const viewBox = h('div', { class: 'view-grid', role: 'group', 'aria-label': 'Anzeige' });
  const drawViews = () => {
    clear(viewBox);
    for (const v of VIEWS) {
      const on = d.views.includes(v.key);
      viewBox.append(h('button', {
        class: 'view-pick', type: 'button', 'aria-pressed': String(on), 'data-view': v.key,
        onclick: () => {
          if (on && d.views.length === 1) { toast('Mindestens eine Anzeige bleibt an.'); return; }
          d.views = on ? d.views.filter((k) => k !== v.key) : VIEWS.map((x) => x.key).filter((k) => d.views.includes(k) || k === v.key);
          drawViews();
        },
      }, h('strong', {}, v.name), h('span', {}, VIEW_HINT[v.key]), on ? h('span', { class: 'view-on', 'aria-hidden': 'true' }, icon('check', 16)) : null));
    }
  };

  // Phasen
  const phaseBox = h('ol', { class: 'phase-edit-list', id: 'tm-phases' });
  const totalEl = h('p', { class: 'phase-total', id: 'tm-total', 'aria-live': 'polite' });
  const updateTotal = () => {
    const sum = d.phases.reduce((s, p) => s + secondsOfRow(p), 0);
    totalEl.textContent = `Gesamt: ${durationText(sum)}`;
  };
  const move = (i, by) => {
    const j = i + by;
    if (j < 0 || j >= d.phases.length) return;
    [d.phases[i], d.phases[j]] = [d.phases[j], d.phases[i]];
    drawPhases();
  };
  const pickSymbol = (p, i, onPicked) => {
    const sp = openSheet({ title: 'Arbeitssymbol', subtitle: p.name.trim() || `Phase ${i + 1}`, size: 'small' });
    const pick = (key) => { p.symbol = key; p.symbolSet = true; onPicked(); sp.close(); };
    sp.body.append(h('div', { class: 'symbol-grid', role: 'group', 'aria-label': 'Arbeitssymbol' },
      SYMBOLS.map((s) => h('button', { class: 'symbol-pick', type: 'button', 'data-symbol': s.key, 'aria-pressed': String(p.symbol === s.key), onclick: () => pick(s.key) }, workSymbol(s.key, 44), h('span', {}, s.name)))),
    h('button', { class: 'btn block', type: 'button', id: 'symbol-none', onclick: () => pick('') }, 'Ohne Symbol'));
  };
  const drawPhases = () => {
    clear(phaseBox);
    const palette = themeOf(d.theme).palette;
    d.phases.forEach((p, i) => {
      const nameInput = h('input', { type: 'text', class: 'ph-name', maxLength: 30, value: p.name, placeholder: `Phase ${i + 1}`, 'aria-label': `Name der Phase ${i + 1}`, autocomplete: 'off', oninput: () => {
        p.name = nameInput.value;
        if (!p.symbolSet) { p.symbol = guessSymbol(p.name); drawSymbol(); } // Vorschlag, bis man selbst wählt
      } });
      const symbolBtn = h('button', { class: 'ph-symbol', type: 'button', onclick: () => pickSymbol(p, i, drawSymbol) });
      const drawSymbol = () => {
        symbolBtn.replaceChildren(workSymbol(p.symbol, 24) || icon('plus', 18), h('span', {}, symbolName(p.symbol) || 'Arbeitssymbol'));
        symbolBtn.classList.toggle('none', !p.symbol);
        symbolBtn.setAttribute('aria-label', `Arbeitssymbol der Phase ${i + 1}: ${symbolName(p.symbol) || 'keines'}`);
      };
      drawSymbol();
      const minInput = h('input', { type: 'number', class: 'ph-min', inputMode: 'numeric', min: 0, max: Math.floor(MAX_PHASE_SECONDS / 60), step: 1, value: String(p.min), 'aria-label': `Minuten der Phase ${i + 1}`, oninput: () => { p.min = minInput.value === '' ? 0 : Number(minInput.value); updateTotal(); } });
      const secInput = h('input', { type: 'number', class: 'ph-sec', inputMode: 'numeric', min: 0, max: 59, step: 5, value: String(p.sec), 'aria-label': `Sekunden der Phase ${i + 1}`, oninput: () => { p.sec = secInput.value === '' ? 0 : Number(secInput.value); updateTotal(); } });
      const colorBtn = h('button', {
        class: 'ph-color', type: 'button', 'aria-label': `Farbe der Phase ${i + 1} ändern`,
        onclick: () => { p.color = (p.color + 1) % PHASE_COLORS; colorBtn.style.background = palette[p.color % palette.length]; },
      });
      colorBtn.style.background = palette[p.color % palette.length];
      phaseBox.append(h('li', { class: 'phase-edit', 'data-phase': String(i) },
        colorBtn,
        h('div', { class: 'ph-fields' },
          nameInput,
          h('div', { class: 'ph-time' }, minInput, h('span', {}, 'Min'), secInput, h('span', {}, 'Sek')),
          symbolBtn),
        h('div', { class: 'ph-actions' },
          h('button', { class: 'icon-btn small ph-up', type: 'button', 'aria-label': `Phase ${i + 1} nach oben`, disabled: i === 0, onclick: () => move(i, -1) }, icon('chevron', 18)),
          h('button', { class: 'icon-btn small ph-down', type: 'button', 'aria-label': `Phase ${i + 1} nach unten`, disabled: i === d.phases.length - 1, onclick: () => move(i, 1) }, icon('chevron', 18)),
          h('button', {
            class: 'icon-btn small ph-del', type: 'button', 'aria-label': `Phase ${i + 1} löschen`, disabled: d.phases.length === 1,
            onclick: () => { d.phases.splice(i, 1); drawPhases(); },
          }, icon('trash', 18)))));
    });
    updateTotal();
  };
  const addPhase = h('button', {
    class: 'btn', id: 'tm-add-phase', type: 'button',
    onclick: () => {
      if (d.phases.length >= MAX_PHASES) { toast(`Mehr als ${MAX_PHASES} Phasen sind nicht möglich.`); return; }
      const used = d.phases.map((p) => p.color);
      const next = [...Array(PHASE_COLORS).keys()].find((c) => !used.includes(c)) ?? d.phases.length % PHASE_COLORS;
      d.phases.push({ id: `p${Date.now().toString(36)}${d.phases.length}`, name: '', min: 5, sec: 0, color: next, symbol: '' });
      drawPhases();
      const last = phaseBox.lastElementChild;
      if (last) last.querySelector('.ph-name').focus();
    },
  }, icon('plus', 18), 'Phase hinzufügen');

  // Ton und Vibration
  const soundBox = h('input', { type: 'checkbox', class: 'toggle', id: 'tm-sound', role: 'switch', checked: d.sound, onchange: () => { d.sound = soundBox.checked; } });
  const vibBox = h('input', { type: 'checkbox', class: 'toggle', id: 'tm-vibrate', role: 'switch', checked: d.vibrate, onchange: () => { d.vibrate = vibBox.checked; } });
  const switchRow = (box, label, hint) => h('label', { class: 'tm-switch', for: box.id }, h('span', { class: 'switch-text' }, h('strong', {}, label), h('span', { class: 'hint' }, hint)), box);

  sh.body.append(
    field('Name', nameIn),
    h('section', { class: 'editor-block' }, h('h3', { class: 'sheet-section' }, 'Theme'), themeBox),
    h('section', { class: 'editor-block' }, h('h3', { class: 'sheet-section' }, 'Anzeige'), h('p', { class: 'hint' }, 'Du kannst mehrere Anzeigen zusammen nutzen.'), viewBox),
    h('section', { class: 'editor-block' }, h('h3', { class: 'sheet-section' }, 'Phasen'),
      h('p', { class: 'hint' }, 'Die Phasen laufen nacheinander. Name, Dauer, Farbe und Arbeitssymbol legst du selbst fest. Das Symbol steht groß auf dem Timer.'), phaseBox, totalEl, addPhase),
    h('section', { class: 'editor-block' }, h('h3', { class: 'sheet-section' }, 'Hinweise'),
      switchRow(soundBox, 'Ton', 'Kurzer Klang beim Wechsel und am Ende'),
      switchRow(vibBox, 'Vibration', 'Nur auf Geräten, die das erlauben')),
    err);
  drawThemes(); drawViews(); drawPhases();

  const collect = () => {
    const phases = d.phases.map((p, i) => ({ id: p.id || `p${i + 1}`, name: p.name.trim(), seconds: secondsOfRow(p), color: p.color, symbol: p.symbol }));
    if (phases.some((p) => p.seconds < 1)) return { error: 'Jede Phase braucht mindestens 1 Sekunde.' };
    if (phases.some((p) => p.seconds > MAX_PHASE_SECONDS)) return { error: `Eine Phase darf höchstens ${MAX_PHASE_SECONDS / 3600} Stunden dauern.` };
    const t = cleanTimer({ id: d.id, name: d.name.trim() || 'Timer', theme: d.theme, views: d.views, sound: d.sound, vibrate: d.vibrate, phases, createdAt: d.createdAt });
    return t ? { timer: t } : { error: 'Der Timer ist unvollständig.' };
  };
  const save = async (thenStart) => {
    err.replaceChildren();
    const out = collect();
    if (out.error) { err.append(errorText(out.error)); return; }
    try {
      await saveTimer(out.timer);
    } catch (e) {
      err.append(errorText('Der Timer konnte nicht gespeichert werden.'));
      return;
    }
    sh.close();
    if (onChanged) await onChanged();
    if (thenStart) openTimerStage(out.timer);
  };

  const del = timer
    ? h('button', {
      class: 'btn danger-outline', id: 'tm-delete', type: 'button',
      onclick: async () => {
        const ok = await confirmDialog({ title: 'Timer löschen?', message: `„${timer.name}“ wird gelöscht.`, confirmLabel: 'Löschen', danger: true });
        if (!ok) return;
        await deleteTimer(timer.id);
        sh.close();
        if (onChanged) await onChanged();
      },
    }, icon('trash', 18), 'Löschen')
    : null;
  sh.setActions(
    del,
    h('button', { class: 'btn', id: 'tm-save', type: 'button', onclick: () => save(false) }, 'Speichern'),
    h('button', { class: 'btn primary', id: 'tm-save-start', type: 'button', onclick: () => save(true) }, icon('play', 18), 'Speichern und starten'));
  return sh;
}
