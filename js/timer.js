// Timer-Baustein: Vorlagen mit Phasen, Themes und Anzeigearten (reine Funktionen, ohne Oberfläche und Speicher).
//
// Eine Vorlage hat einen Namen, ein Theme, eine oder mehrere Anzeigearten (Sanduhr, Zifferntimer, Kreistimer) und Phasen,
// die man selbst anlegt und benennt, z. B. 20 Minuten: 5 Stille, 10 Partner, 5 gemeinsam.

export const MAX_TIMERS = 30;
export const MAX_PHASES = 12;
export const MAX_PHASE_SECONDS = 6 * 3600;
export const PHASE_COLORS = 8;

export const VIEWS = [
  { key: 'hourglass', name: 'Sanduhr' },
  { key: 'digits', name: 'Zifferntimer' },
  { key: 'circle', name: 'Kreistimer' },
];
const VIEW_KEYS = new Set(VIEWS.map((v) => v.key));

/** Arbeitssymbole: zeigen den Kindern groß, wie gerade gearbeitet wird. hint: Wortanfänge im Phasennamen, die dazu passen. */
export const SYMBOLS = [
  { key: 'stille', name: 'Stille', hint: ['still', 'leise', 'ruhe'] },
  { key: 'fluestern', name: 'Flüstern', hint: ['flüster'] },
  { key: 'einzel', name: 'Einzelarbeit', hint: ['einzel', 'allein'] },
  { key: 'partner', name: 'Partnerarbeit', hint: ['partner', 'zu zweit', 'tandem'] },
  { key: 'gruppe', name: 'Gruppenarbeit', hint: ['gruppe', 'team'] },
  { key: 'plenum', name: 'Gemeinsam', hint: ['gemeinsam', 'plenum', 'besprech', 'austausch'] },
  { key: 'lesen', name: 'Lesen', hint: ['lese'] },
  { key: 'schreiben', name: 'Schreiben', hint: ['schreib'] },
  { key: 'zuhoeren', name: 'Zuhören', hint: ['zuhör', 'hör'] },
  { key: 'aufraeumen', name: 'Aufräumen', hint: ['aufräum'] },
];
const SYMBOL_KEYS = new Set(SYMBOLS.map((s) => s.key));
export const symbolName = (key) => (SYMBOLS.find((s) => s.key === key) || { name: '' }).name;

/** Schlägt aus dem Namen einer Phase ein Symbol vor („Partner“ → Partnerarbeit). Nichts Passendes: ''. */
export function guessSymbol(name) {
  const words = ` ${String(name || '').toLowerCase()}`;
  const hit = SYMBOLS.find((s) => s.hint.some((x) => words.includes(` ${x}`)));
  return hit ? hit.key : '';
}
/** Symbol einer Phase: gewählt ('' = bewusst keines) oder, bei Timern aus Versionen bis 2.5, aus dem Namen. */
const symbolOf = (p, name) => (SYMBOL_KEYS.has(p.symbol) ? p.symbol : p.symbol === '' ? '' : guessSymbol(name));

/**
 * Themes. mode: ob die Fläche hell oder dunkel ist (bestimmt die Schrift). Das Theme "classic" folgt den Farben der App.
 * palette: acht Farben für die Phasen. deco: welche Verzierung die Fläche trägt.
 */
export const THEMES = [
  { key: 'classic', name: 'Klassisch', mode: 'auto', bg: null, ink: null, soft: null, track: null, deco: 'none',
    palette: ['#3f86f0', '#1fb59a', '#f59a2b', '#8a74ea', '#e4574f', '#4fb26b', '#e0789f', '#7d8fa8'] },
  { key: 'christmas', name: 'Weihnachten', mode: 'dark', bg: ['#0f3b2c', '#082a1f'], ink: '#fff7e8', soft: '#cfe6d8', track: 'rgba(255,255,255,0.16)', deco: 'christmas',
    palette: ['#e4574f', '#f2c14e', '#59b98a', '#f6efe2', '#c76a9a', '#8fb4d9', '#e58a3a', '#9bd16b'] },
  { key: 'easter', name: 'Ostern', mode: 'light', bg: ['#fff8e8', '#e8f6ec'], ink: '#3a3550', soft: '#5d5775', track: 'rgba(58,53,80,0.12)', deco: 'easter',
    palette: ['#f48fb1', '#e8a317', '#72c99a', '#7db8ee', '#b48ae6', '#ff9d6c', '#9fd35f', '#f7a8d8'] },
  { key: 'spring', name: 'Frühling', mode: 'light', bg: ['#eef9e6', '#fdf1f6'], ink: '#25402a', soft: '#47664c', track: 'rgba(37,64,42,0.12)', deco: 'spring',
    palette: ['#58b368', '#f4a0bc', '#d9a81c', '#73b9e8', '#b68be0', '#ff9e6b', '#3fa79b', '#e57b9a'] },
  { key: 'summer', name: 'Sommer', mode: 'light', bg: ['#c7eaff', '#fff1cc'], ink: '#123552', soft: '#2a506d', track: 'rgba(18,53,82,0.13)', deco: 'summer',
    palette: ['#ff9340', '#1fa3c7', '#e89b00', '#ff6b5f', '#38b98f', '#7a6be0', '#ff7aa8', '#3d8be0'] },
  { key: 'autumn', name: 'Herbst', mode: 'light', bg: ['#fcecd3', '#f5d3ab'], ink: '#40260f', soft: '#69452a', track: 'rgba(64,38,15,0.13)', deco: 'autumn',
    palette: ['#c4601f', '#dea02b', '#8b4a2d', '#6b8f3a', '#b23a3a', '#e07b39', '#a0522d', '#7a8d2f'] },
  { key: 'winter', name: 'Winter', mode: 'light', bg: ['#eaf3fd', '#cfe1f4'], ink: '#17304d', soft: '#385676', track: 'rgba(23,48,77,0.13)', deco: 'winter',
    palette: ['#4a8bd4', '#3f9bd0', '#5b6fcf', '#9bb7d6', '#3aa6b9', '#8e8ee0', '#6a86a8', '#5fa8a0'] },
  { key: 'space', name: 'Weltall', mode: 'dark', bg: ['#0f1233', '#1d2052'], ink: '#eef0ff', soft: '#b6bce6', track: 'rgba(255,255,255,0.16)', deco: 'space',
    palette: ['#7aa2ff', '#ff7eb3', '#ffd166', '#6ee7b7', '#c4a1ff', '#ff9a62', '#5ad1e6', '#f4f7ff'] },
];
const THEME_KEYS = new Set(THEMES.map((t) => t.key));
export const themeOf = (key) => THEMES.find((t) => t.key === key) || THEMES[0];

// ------------------------------------------------------------------ Vorlagen

export const newPhase = (name, seconds, color = 0, id = '') => ({ id, name, seconds, color });

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const idText = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : '');
const secondsOf = (v) => (Number.isFinite(v) && v >= 0.5 ? Math.min(MAX_PHASE_SECONDS, Math.round(v)) : 0);

/** Bereinigt eine Vorlage (aus dem Speicher oder einer Sicherung). Gibt null zurück, wenn nichts Brauchbares darin ist. */
export function cleanTimer(raw) {
  const id = raw ? idText(raw.id) : '';
  if (!id) return null;
  const seen = new Set();
  const phases = (Array.isArray(raw.phases) ? raw.phases : []).slice(0, MAX_PHASES).map((p, i) => {
    const seconds = secondsOf(p && p.seconds);
    if (!seconds) return null;
    let pid = idText(p.id) || `p${i + 1}`;
    while (seen.has(pid)) pid += 'x';
    seen.add(pid);
    const name = text(p.name, 30) || `Phase ${i + 1}`;
    return { id: pid, name, seconds, symbol: symbolOf(p, name), color: Number.isInteger(p.color) && p.color >= 0 && p.color < PHASE_COLORS ? p.color : i % PHASE_COLORS };
  }).filter(Boolean);
  if (!phases.length) return null;
  const views = [...new Set((Array.isArray(raw.views) ? raw.views : []).filter((v) => VIEW_KEYS.has(v)))];
  return {
    id,
    name: text(raw.name, 40) || 'Timer',
    theme: THEME_KEYS.has(raw.theme) ? raw.theme : 'classic',
    views: views.length ? views : ['circle', 'digits'],
    sound: raw.sound !== false,
    vibrate: raw.vibrate !== false,
    phases,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : 0,
  };
}

export function cleanTimers(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map(cleanTimer).filter((t) => t && !seen.has(t.id) && seen.add(t.id)).slice(0, MAX_TIMERS);
}

/** Drei Beispiele für den ersten Start. */
export function exampleTimers(uid, now = Date.now()) {
  let n = 0; // aufsteigende Zeit, damit die Beispiele in dieser Reihenfolge erscheinen
  const make = (name, theme, views, phases) => ({
    id: uid(), name, theme, views, sound: true, vibrate: true,
    phases: phases.map(([pn, s, c], i) => ({ id: `p${i + 1}`, name: pn, seconds: s, color: c, symbol: guessSymbol(pn) })),
    createdAt: now + (n++),
  });
  return [
    make('Partnerarbeit', 'classic', ['circle', 'digits'], [['Stille', 300, 0], ['Partner', 600, 1], ['Gemeinsam', 300, 2]]),
    make('Stillarbeit', 'summer', ['hourglass', 'digits'], [['Stillarbeit', 600, 0]]),
    make('Lesezeit', 'autumn', ['circle'], [['Lesen', 900, 0]]),
  ];
}

// ------------------------------------------------------------------ Zeit und Phasen

export const totalSeconds = (phases) => phases.reduce((s, p) => s + p.seconds, 0);

/** "5:00", "12:07", "1:02:03" */
export function clock(sec) {
  const s = Math.max(0, Math.ceil(sec - 1e-9));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const two = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/** "20 Min", "1 Std 5 Min", "45 Sek", "5 Min 30 Sek" */
export function durationText(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return [h ? `${h} Std` : '', m ? `${m} Min` : '', s ? `${s} Sek` : ''].filter(Boolean).join(' ') || '0 Sek';
}

/** Wo steht der Timer? durations: Sekunden je Phase, elapsed: vergangene Sekunden. */
export function phaseAt(durations, elapsed) {
  const total = durations.reduce((a, b) => a + b, 0);
  if (elapsed >= total) {
    const last = durations.length - 1;
    return { done: true, index: last, start: total - durations[last], end: total, into: durations[last], left: 0, leftTotal: 0, total };
  }
  let start = 0;
  for (let i = 0; i < durations.length; i += 1) {
    const end = start + durations[i];
    if (elapsed < end) return { done: false, index: i, start, end, into: elapsed - start, left: end - elapsed, leftTotal: total - elapsed, total };
    start = end;
  }
  return { done: true, index: durations.length - 1, start, end: total, into: 0, left: 0, leftTotal: 0, total };
}

// ------------------------------------------------------------------ Lauf (läuft über Zeitstempel, nicht über Zählen)

export const newRun = (phases, now) => ({ durations: phases.map((p) => p.seconds), startedAt: now, pausedAt: null, pausedMs: 0, skipMs: 0 });
export const elapsedMs = (run, now) => Math.max(0, (run.pausedAt ?? now) - run.startedAt - run.pausedMs + run.skipMs);
export const isPaused = (run) => run.pausedAt !== null;
export const pauseRun = (run, now) => (run.pausedAt === null ? { ...run, pausedAt: now } : run);
export const resumeRun = (run, now) => (run.pausedAt === null ? run : { ...run, pausedMs: run.pausedMs + (now - run.pausedAt), pausedAt: null });

/** Springt an den Anfang der nächsten Phase (nach der letzten: Ende). */
export function skipPhase(run, now) {
  const at = phaseAt(run.durations, elapsedMs(run, now) / 1000);
  if (at.done) return run;
  return { ...run, skipMs: run.skipMs + (at.end * 1000 - elapsedMs(run, now)) };
}

/** Springt an den Anfang der Phase (nach mehr als 3 Sekunden darin) oder der Phase davor. */
export function previousPhase(run, now) {
  const at = phaseAt(run.durations, elapsedMs(run, now) / 1000);
  const target = at.into > 3 || at.index === 0 ? at.start : at.start - run.durations[at.index - 1];
  return { ...run, skipMs: run.skipMs + (target * 1000 - elapsedMs(run, now)) };
}

/** Verlängert die laufende Phase. */
export function extendPhase(run, now, seconds) {
  const at = phaseAt(run.durations, elapsedMs(run, now) / 1000);
  const durations = run.durations.slice();
  durations[at.index] = Math.min(MAX_PHASE_SECONDS, durations[at.index] + seconds);
  return { ...run, durations };
}

/** Zurück auf null, läuft sofort wieder los. */
export const restartRun = (run, now) => ({ ...run, startedAt: now, pausedAt: null, pausedMs: 0, skipMs: 0 });
