// Zeichnungen der Arbeitssymbole (Stille, Flüstern, Partnerarbeit …) für Timer-Bühne und Editor.
// Einfache Strichbilder in 48 × 48, damit sie auch groß am Smartboard aus der letzten Reihe lesbar sind.

import { svg } from '../util.js';

const person = (x, y, s = 1) => [
  ['circle', { cx: x, cy: y, r: 5 * s }],
  ['path', { d: `M${x - 9 * s} ${y + 19 * s}v-3a${9 * s} ${9 * s} 0 01${18 * s} 0v3` }],
];
const face = (cx, cy, r) => [
  ['circle', { cx, cy, r }],
  ['circle', { cx: cx - r * 0.36, cy: cy - r * 0.2, r: 1.5, class: 'fill' }],
  ['circle', { cx: cx + r * 0.36, cy: cy - r * 0.2, r: 1.5, class: 'fill' }],
];

const DRAWINGS = {
  // Gesicht mit Finger vor dem Mund
  stille: [...face(24, 19, 16), ['path', { d: 'M21 36V25.500a3 3 0 016 0V36h4a3 3 0 013 3v7H17v-6a4 4 0 014-4z', class: 'cover' }], ['path', { d: 'M27 36v4' }]],
  // Gesicht mit kleinem Mund und zwei leisen Schallwellen
  fluestern: [...face(18, 24, 14), ['circle', { cx: 21, cy: 31, r: 2.2 }], ['path', { d: 'M37 19.500a9 9 0 010 9' }], ['path', { d: 'M42 16a16 16 0 010 16', 'stroke-dasharray': '0.1 5.200' }]],
  einzel: [['circle', { cx: 24, cy: 14, r: 7.5 }], ['path', { d: 'M10 42v-4a14 14 0 0128 0v4' }]],
  partner: [...person(13.5, 16, 1.1), ...person(34.5, 16, 1.1)],
  // Vier um einen Tisch
  gruppe: [['circle', { cx: 24, cy: 24, r: 8 }], ['circle', { cx: 24, cy: 7, r: 4.5 }], ['circle', { cx: 24, cy: 41, r: 4.5 }], ['circle', { cx: 7, cy: 24, r: 4.5 }], ['circle', { cx: 41, cy: 24, r: 4.5 }]],
  // Zwei Sprechblasen
  plenum: [['path', { d: 'M8 6h20a4 4 0 014 4v9a4 4 0 01-4 4H16l-7 6v-6H8a4 4 0 01-4-4v-9a4 4 0 014-4z' }], ['path', { d: 'M37 17h3a4 4 0 014 4v10a4 4 0 01-4 4h-1v7l-8-7H21a4 4 0 01-4-4v-1' }]],
  lesen: [['path', { d: 'M24 13c-4-4-11-5-19-4v27c8-1 15 0 19 4 4-4 11-5 19-4V9c-8-1-15 0-19 4z' }], ['path', { d: 'M24 13v27' }]],
  schreiben: [['path', { d: 'M8 40l3-11L33 7l8 8-22 22z' }], ['path', { d: 'M28 12l8 8' }], ['path', { d: 'M26 42h16' }]],
  // Ohr
  zuhoeren: [['path', { d: 'M13 19a11.500 11.500 0 0123 0c0 8-7 9-7.500 15.500C28.200 40 25 43 21 43c-3.500 0-6-2-6.500-5' }], ['path', { d: 'M19 20a5.500 5.500 0 0111 0c0 3.500-4 4-4 7.500' }]],
  // Kiste, in die etwas hineinkommt
  aufraeumen: [['path', { d: 'M7 25h34l-3 18H10z' }], ['path', { d: 'M19 33h10' }], ['path', { d: 'M24 4v13' }], ['path', { d: 'M18 12l6 6 6-6' }]],
};

/** Zeichnet ein Arbeitssymbol. Unbekannt oder leer: null. */
export function workSymbol(key, size = 24) {
  const parts = key ? DRAWINGS[key] : null;
  if (!parts) return null;
  return svg('svg', {
    width: size, height: size, viewBox: '0 0 48 48', fill: 'none', stroke: 'currentColor', class: 'work-symbol',
    'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', 'data-symbol': key,
  }, parts.map(([tag, attrs]) => svg(tag, attrs)));
}
