// Bilder der Timer-Themes (alles eigene, einfache Formen). Jedes Bild ist ein vollständiges SVG mit eigenem Seitenverhältnis
// und wird nie zugeschnitten: Es steht in der Bühne auf einer Bodenlinie über den Knöpfen und wird nur skaliert.

import { h, svg } from '../util.js';

const S = svg;
const G = (transform, ...kids) => S('g', { transform }, ...kids);
const P = (d, fill, extra = {}) => S('path', { d, fill, ...extra });
const L = (d, stroke, width, extra = {}) => S('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });
const C = (cx, cy, r, fill, extra = {}) => S('circle', { cx, cy, r, fill, ...extra });
const E = (cx, cy, rx, ry, fill, extra = {}) => S('ellipse', { cx, cy, rx, ry, fill, ...extra });
const R = (x, y, width, height, fill, rx = 0, extra = {}) => S('rect', { x, y, width, height, rx, fill, ...extra });
const f2 = (x) => x.toFixed(2);

let gradientCount = 0;
const nextId = (p) => `${p}${(gradientCount += 1)}`;

/** Ein Bild: viewBox, Seitenverhältnis und Höhe (CSS-Wert) bestimmen die Größe in der Bühne. */
function art(width, height, kids, { cls = '' } = {}) {
  return S('svg', { viewBox: `0 0 ${width} ${height}`, class: cls, 'aria-hidden': 'true', focusable: 'false' }, ...kids);
}
function prop(el, { w, h: ht, left = null, right = null, bottom = null, size = null, cls = '', flip = false, style = '' }) {
  const box = h('div', { class: `ts-prop ${cls}`.trim(), 'aria-hidden': 'true' }, el);
  box.style.setProperty('--ar', `${w} / ${ht}`);
  if (size) box.style.setProperty('--h', size);
  if (left !== null) box.style.left = left;
  if (right !== null) box.style.right = right;
  if (bottom !== null) box.style.bottom = bottom;
  if (flip) box.style.transform = 'scaleX(-1)';
  if (style) box.style.cssText += `;${style}`;
  return box;
}
/** Breites Band am unteren Rand (Hügel, Wellen). Darf gestreckt werden, deshalb nur weiche Formen. */
function band(w, ht, kids, { cls = '', extra = 40 } = {}) {
  const el = S('svg', { viewBox: `0 0 ${w} ${ht}`, preserveAspectRatio: 'none', class: `ts-band ${cls}`.trim(), 'aria-hidden': 'true', focusable: 'false' }, ...kids);
  el.style.setProperty('--bh', `${extra}px`);
  return el;
}
const sky = (el, style, cls = '') => {
  const box = h('div', { class: `ts-sky ${cls}`.trim(), 'aria-hidden': 'true' }, el);
  box.style.cssText = style;
  return box;
};
const lit = (delay, extra = {}) => ({ class: 'tw', style: `animation-delay:${delay}s`, ...extra });

// ------------------------------------------------------------------ fallende und funkelnde Teilchen

function fallers(count, build, { seed = 1, cls = '' } = {}) {
  const layer = h('div', { class: `ts-deco ${cls}`.trim(), 'aria-hidden': 'true' });
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < count; i += 1) {
    const item = h('span', { class: 'ts-fall' }, build(i, rnd));
    item.style.left = `${f2(rnd() * 96)}%`;
    item.style.animationDuration = `${f2(9 + rnd() * 10)}s`;
    item.style.animationDelay = `${f2(-rnd() * 18)}s`;
    item.style.setProperty('--size', `${f2(10 + rnd() * 16)}px`);
    item.style.setProperty('--sway', `${f2(rnd() * 40 - 20)}px`);
    item.style.setProperty('--rest', `${f2(rnd() * 70)}%`);
    layer.append(item);
  }
  return layer;
}
const dot = () => S('svg', { viewBox: '0 0 10 10' }, C(5, 5, 4, 'currentColor'));
const flake = () => S('svg', { viewBox: '0 0 24 24' }, L('M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5', 'currentColor', 1.8));
const leaf = (i) => S('svg', { viewBox: '0 0 24 24', style: `color:${['#c4601f', '#dea02b', '#b23a3a', '#8b4a2d'][i % 4]}` },
  P('M12 2C5 7 4 14 12 22c8-8 7-15 0-20zM12 6v14', 'currentColor', { stroke: 'rgba(0,0,0,.25)', 'stroke-width': 1 }));
const star = () => S('svg', { viewBox: '0 0 24 24' }, P('M12 2l2.4 7.2H22l-6.2 4.5 2.4 7.3L12 16.5 5.8 21l2.4-7.3L2 9.2h7.6z', 'currentColor'));
const petal = () => S('svg', { viewBox: '0 0 20 20' }, E(10, 10, 4.5, 8, 'currentColor', { transform: 'rotate(30 10 10)' }));

// ------------------------------------------------------------------ gemeinsame Bausteine

const bow = (x, y, c, s = 1) => G(`translate(${x} ${y}) scale(${s})`,
  E(-10, -5, 11, 6.5, c, { transform: 'rotate(-28 -10 -5)', stroke: 'rgba(0,0,0,.16)', 'stroke-width': 1 }),
  E(10, -5, 11, 6.5, c, { transform: 'rotate(28 10 -5)', stroke: 'rgba(0,0,0,.16)', 'stroke-width': 1 }),
  C(0, -2, 5, c, { stroke: 'rgba(0,0,0,.2)', 'stroke-width': 1 }));

const cloud = (w = 150, fill = '#ffffff', op = 0.92) => S('svg', { viewBox: '0 0 150 70', style: `width:${w}px;height:auto;display:block;opacity:${op}`, 'aria-hidden': 'true' },
  P('M30 62C12 62 4 50 8 40 12 30 24 28 32 32 34 16 50 8 66 12 78 -2 106 2 112 22 130 20 146 34 140 50 136 60 124 62 118 62Z', fill));

const butterfly = (c1, c2) => S('svg', { viewBox: '0 0 40 30', style: 'width:100%;height:100%;display:block' },
  G('translate(20 15)', S('g', { class: 'wing wing-l' }, P('M0 0C-6 -16 -22 -16 -18 -4C-16 4 -8 4 0 2Z', c1), P('M0 2C-8 4 -16 6 -12 14C-8 20 -2 12 0 2Z', c2)),
    S('g', { class: 'wing wing-r' }, P('M0 0C6 -16 22 -16 18 -4C16 4 8 4 0 2Z', c1), P('M0 2C8 4 16 6 12 14C8 20 2 12 0 2Z', c2)),
    R(-1.2, -6, 2.4, 16, '#4a3a4a', 1.2)));

const fly = (inner, { top, dur, delay, size = 34, y = 18, cls = '' }) => {
  const el = h('div', { class: `ts-fly ${cls}`.trim(), 'aria-hidden': 'true' }, h('div', { class: 'ts-fly-in' }, inner));
  el.style.top = top; el.style.width = `${size}px`; el.style.height = `${size * 0.75}px`;
  el.style.animationDuration = `${dur}s`; el.style.animationDelay = `${delay}s`;
  el.firstChild.style.setProperty('--y', `${y}px`);
  return el;
};

// ------------------------------------------------------------------ Weihnachten

function xmasTree() {
  const gid = nextId('glow');
  const tier = (ay, hw, by, c) => [P(`M80 ${ay}L${80 + hw} ${by}H${80 - hw}Z`, c, { stroke: c, 'stroke-width': 4, 'stroke-linejoin': 'round' }), P(`M80 ${ay}L${80 + hw} ${by}H80Z`, '#0b3d28', { opacity: 0.13 })];
  const lights = [[80, 44, '#ffd166'], [66, 74, '#ff6b6b'], [96, 70, '#7ec8ff'], [54, 100, '#ffd166'], [82, 104, '#ff6b6b'], [108, 98, '#9be37a'], [40, 142, '#7ec8ff'], [70, 146, '#ffd166'],
    [96, 140, '#ff6b6b'], [124, 146, '#9be37a'], [32, 184, '#ffd166'], [62, 190, '#7ec8ff'], [92, 186, '#9be37a'], [122, 192, '#ff6b6b'], [142, 182, '#ffd166']];
  return art(160, 232, [
    S('defs', {}, S('radialGradient', { id: gid }, S('stop', { offset: '0', 'stop-color': '#fff1a8', 'stop-opacity': '0.95' }), S('stop', { offset: '1', 'stop-color': '#fff1a8', 'stop-opacity': '0' }))),
    R(68, 204, 24, 24, '#7a4a2a', 4),
    ...tier(22, 30, 68, '#2a8556'), ...tier(50, 42, 114, '#2f9262'), ...tier(90, 56, 160, '#2a8556'), ...tier(130, 70, 206, '#2f9262'),
    L('M58 62Q80 80 102 62', '#ffd166', 3), L('M46 108Q80 132 114 108', '#ffd166', 3), L('M34 154Q80 182 126 154', '#ffd166', 3), L('M20 200Q80 232 140 200', '#ffd166', 3),
    ...lights.map(([x, y, c], i) => G(`translate(${x} ${y})`, C(0, 0, 8, c, { opacity: 0.22 }), C(0, 0, 4.8, c, lit((i % 5) * -0.7)), C(-1.4, -1.6, 1.4, '#fff', { opacity: 0.85 }))),
    C(80, 16, 28, `url(#${gid})`, { class: 'tw', style: 'animation-duration:2.6s' }),
    G('translate(80 16) scale(1.1)', P('M0 -16L4.7 -5 16 -5 7 2 10 13 0 6.500 -10 13 -7 2 -16 -5 -4.700 -5Z', '#ffd166', { stroke: '#e0a526', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })),
    E(80, 226, 62, 8, '#ffffff', { opacity: 0.9 }),
  ]);
}

function smallTree() {
  return art(100, 150, [
    R(43, 126, 14, 18, '#7a4a2a', 3),
    P('M50 8L76 52H24Z', '#3a9a68'), P('M50 32L88 86H12Z', '#2f8c5c'), P('M50 62L96 124H4Z', '#3a9a68'),
    C(50, 56, 4, '#ff6b6b'), C(34, 84, 4, '#ffd166'), C(66, 90, 4, '#7ec8ff'), C(44, 112, 4, '#ff6b6b'), C(72, 114, 4, '#ffd166'),
    G('translate(50 8) scale(0.7)', P('M0 -16L4.7 -5 16 -5 7 2 10 13 0 6.500 -10 13 -7 2 -16 -5 -4.700 -5Z', '#ffd166')),
    E(50, 142, 36, 5, '#ffffff', { opacity: 0.9 }),
  ]);
}

function giftStack() {
  return art(180, 156, [
    R(8, 70, 84, 80, '#e4574f', 6), R(4, 58, 92, 20, '#ef6f68', 5), R(44, 58, 12, 92, '#ffd166'), R(8, 100, 84, 8, '#ffd166', 0, { opacity: 0.9 }), bow(50, 58, '#ffd166', 1.2),
    R(96, 102, 74, 48, '#34a06a', 5), R(92, 92, 82, 16, '#47b87c', 4), R(127, 92, 12, 58, '#fff4d6'), bow(133, 92, '#fff4d6', 0.9),
    R(26, 22, 50, 38, '#5b8fd6', 5), R(22, 12, 58, 14, '#7ea8e8', 4), R(45, 12, 10, 48, '#ffd166'), bow(50, 12, '#ffd166', 0.85),
    C(150, 82, 3, '#fff', { opacity: 0.0 }),
  ]);
}

function lightString(colors) {
  const n = 16;
  const wire = S('svg', { viewBox: `0 0 ${n} 12`, preserveAspectRatio: 'none', class: 'ts-wire', 'aria-hidden': 'true' },
    S('path', { d: `M0 2${Array.from({ length: n }, (_, i) => ` Q${i + 0.5} 10 ${i + 1} 2`).join('')}`, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'vector-effect': 'non-scaling-stroke' }));
  const box = h('div', { class: 'ts-lights', 'aria-hidden': 'true' }, wire);
  for (let i = 0; i < n; i += 1) {
    const b = h('i', { class: 'tw' });
    b.style.left = `${((i + 0.5) / n) * 100}%`;
    b.style.background = colors[i % colors.length];
    b.style.color = colors[i % colors.length];
    b.style.animationDelay = `${-(i % 6) * 0.45}s`;
    box.append(b);
  }
  return box;
}

const snowBand = () => band(400, 100, [
  P('M0 40Q70 8 150 34T300 30T400 38V100H0Z', '#ffffff', { opacity: 0.9 }),
  P('M0 62Q100 34 210 58T400 56V100H0Z', '#e6f0fb'),
  P('M0 82Q90 66 200 80T400 78V100H0Z', '#cfe0f3'),
], { extra: 50 });

// ------------------------------------------------------------------ Winter

function snowman() {
  return art(130, 200, [
    E(65, 192, 52, 7, '#bcd3ea', { opacity: 0.8 }),
    C(65, 146, 42, '#ffffff', { stroke: '#cfe0f3', 'stroke-width': 2 }), C(65, 92, 30, '#ffffff', { stroke: '#cfe0f3', 'stroke-width': 2 }), C(65, 48, 22, '#ffffff', { stroke: '#cfe0f3', 'stroke-width': 2 }),
    P('M30 152Q60 178 100 156Q96 176 65 186Q36 180 30 152Z', '#9cc2e8', { opacity: 0.35 }),
    L('M38 86L8 66M8 66L2 56M8 66L0 68', '#7a4a2a', 4), L('M92 86L122 68M122 68L128 58M122 68L130 70', '#7a4a2a', 4),
    R(40, 26, 50, 8, '#2b3042', 3), R(48, 4, 34, 26, '#2b3042', 4), R(48, 20, 34, 6, '#e4574f'),
    C(58, 46, 2.8, '#2b3042'), C(72, 46, 2.8, '#2b3042'), P('M62 54L66 53 86 59 66 58Z', '#f2922b'),
    ...[0, 1, 2, 3, 4].map((i) => C(55 + i * 5, 62 + Math.abs(2 - i) * -1.2 + 2.4, 1.6, '#2b3042')),
    P('M42 70Q65 84 90 70L92 80Q65 96 40 80Z', '#e4574f'), P('M80 78L90 104 98 102 92 78Z', '#cf4540'), L('M82 86L92 84M84 94L94 92', '#f6a6a1', 2),
    C(65, 104, 3, '#2b3042'), C(65, 122, 3, '#2b3042'), C(65, 140, 3, '#2b3042'),
  ]);
}

function snowFir() {
  return art(120, 200, [
    R(52, 168, 16, 26, '#6a4328', 3),
    P('M60 6L88 52H32Z', '#1f6a4b'), P('M60 36L100 96H20Z', '#237955'), P('M60 76L110 146H10Z', '#1f6a4b'), P('M60 112L118 176H2Z', '#237955'),
    P('M60 6L72 24Q60 30 48 24Z', '#ffffff'), P('M60 36L82 66Q60 74 38 66Z', '#ffffff'), P('M60 76L92 118Q60 128 28 118Z', '#ffffff'), P('M60 112L100 160Q60 172 20 160Z', '#ffffff'),
    E(60, 192, 44, 6, '#ffffff', { opacity: 0.9 }),
  ]);
}

// ------------------------------------------------------------------ Ostern

function patternEgg(x, y, base, accent, kind, s = 1) {
  const clip = nextId('ec');
  return G(`translate(${x} ${y}) scale(${s})`,
    S('defs', {}, S('clipPath', { id: clip }, E(0, 0, 22, 29))),
    E(0, 0, 22, 29, base, { stroke: 'rgba(0,0,0,.12)', 'stroke-width': 1.5 }),
    S('g', { 'clip-path': `url(#${clip})` },
      kind === 'zig' ? L('M-24 -2l6 -7 6 7 6 -7 6 7 6 -7 6 7 6 -7 6 7 6 -7', accent, 4.5) : null,
      kind === 'dots' ? [[-8, -12], [8, -8], [0, 4], [-11, 10], [10, 14], [0, -20]].map(([a, b]) => C(a, b, 3.4, accent)) : null,
      kind === 'stripe' ? [[-26, -12], [-26, 0], [-26, 12]].map(([a, b]) => R(a, b, 52, 5, accent)) : null),
    P('M-12 -14Q-8 -22 -2 -24', 'none', { stroke: 'rgba(255,255,255,.65)', 'stroke-width': 3, 'stroke-linecap': 'round' }));
}

function basket() {
  return art(190, 150, [
    patternEgg(62, 52, '#f48fb1', '#ffffff', 'zig', 0.9), patternEgg(100, 44, '#7db8ee', '#fff7c2', 'dots', 0.95), patternEgg(138, 54, '#ffc94d', '#e4574f', 'stripe', 0.9),
    P('M20 40C20 -6 170 -6 170 40', 'none', { stroke: '#b07b43', 'stroke-width': 8, 'stroke-linecap': 'round' }),
    P('M12 62H178L162 134Q95 146 28 134Z', '#d9a05b'),
    ...[78, 94, 110, 126].map((y) => L(`M${14 + (y - 62) * 0.22} ${y}H${176 - (y - 62) * 0.22}`, '#b97f3d', 3)),
    ...Array.from({ length: 9 }, (_, i) => L(`M${28 + i * 17} 64L${34 + i * 15} 138`, '#c58a46', 2.4, { opacity: 0.7 })),
    R(8, 56, 174, 14, '#c58a46', 7),
    P('M24 70Q34 52 40 70M150 70Q158 52 168 70', 'none', { stroke: '#6fbf73', 'stroke-width': 4, 'stroke-linecap': 'round' }),
  ]);
}

function bunny() {
  return art(130, 170, [
    E(65, 164, 40, 5, '#7aa77f', { opacity: 0.4 }),
    E(48, 30, 9, 29, '#fffaf5', { transform: 'rotate(-9 48 30)', stroke: '#e5d9cf', 'stroke-width': 2 }), E(48, 32, 4.500, 21, '#f6b4c6', { transform: 'rotate(-9 48 32)' }),
    E(80, 30, 9, 29, '#fffaf5', { transform: 'rotate(9 80 30)', stroke: '#e5d9cf', 'stroke-width': 2 }), E(80, 32, 4.500, 21, '#f6b4c6', { transform: 'rotate(9 80 32)' }),
    E(65, 124, 38, 40, '#fffaf5', { stroke: '#e5d9cf', 'stroke-width': 2 }), C(65, 76, 26, '#fffaf5', { stroke: '#e5d9cf', 'stroke-width': 2 }),
    C(105, 142, 11, '#ffffff', { stroke: '#e5d9cf', 'stroke-width': 2 }),
    E(46, 160, 15, 7, '#fffaf5', { stroke: '#e5d9cf', 'stroke-width': 2 }), E(84, 160, 15, 7, '#fffaf5', { stroke: '#e5d9cf', 'stroke-width': 2 }),
    C(55, 74, 3.2, '#3a2f3a'), C(75, 74, 3.2, '#3a2f3a'), C(56, 73, 1, '#fff'), C(76, 73, 1, '#fff'),
    E(65, 83, 4, 3, '#f08aa8'), L('M65 86Q60 92 55 90M65 86Q70 92 75 90', '#8a6f7a', 1.8),
    L('M48 84L34 82M48 88L34 92M82 84L96 82M82 88L96 92', '#cdbfc4', 1.4),
    C(46, 88, 5, '#f9c6d3', { opacity: 0.7 }), C(84, 88, 5, '#f9c6d3', { opacity: 0.7 }),
    P('M46 112Q65 126 84 112', 'none', { stroke: '#e5d9cf', 'stroke-width': 2 }),
    patternEgg(65, 134, '#ffd6ec', '#b48ae6', 'dots', 0.62),
  ]);
}

const grassBand = (c1, c2, c3) => band(400, 100, [
  P('M0 44Q80 18 170 40T330 34T400 42V100H0Z', c1), P('M0 66Q100 42 200 62T400 58V100H0Z', c2), P('M0 86Q110 70 210 84T400 82V100H0Z', c3),
], { extra: 46 });

// ------------------------------------------------------------------ Frühling

const tulip = (x, y, c, h2 = 70, s = 1) => G(`translate(${x} ${y}) scale(${s})`,
  L(`M0 0V${h2}`, '#4f9d57', 3.5), P(`M0 ${h2 * 0.9}Q-18 ${h2 * 0.55} -10 ${h2 * 0.35}Q0 ${h2 * 0.6} 0 ${h2 * 0.9}Z`, '#5fae66'), P(`M0 ${h2 * 0.85}Q16 ${h2 * 0.5} 10 ${h2 * 0.3}Q0 ${h2 * 0.55} 0 ${h2 * 0.85}Z`, '#4f9d57'),
  P('M-11 -12Q-12 8 0 10Q12 8 11 -12L5 -4 0 -14 -5 -4Z', c), P('M-4 -2Q0 -10 4 -2Q4 8 0 10Q-4 8 -4 -2Z', '#ffffff', { opacity: 0.22 }));
const daisy = (x, y, h2 = 80, s = 1) => G(`translate(${x} ${y}) scale(${s})`,
  L(`M0 0V${h2}`, '#4f9d57', 3), P(`M0 ${h2 * 0.7}Q-16 ${h2 * 0.45} -12 ${h2 * 0.3}Q-2 ${h2 * 0.5} 0 ${h2 * 0.7}Z`, '#5fae66'),
  ...Array.from({ length: 10 }, (_, i) => E(0, -11, 4.200, 9, '#ffffff', { transform: `rotate(${i * 36})`, stroke: '#e3e7ee', 'stroke-width': 0.8 })), C(0, 0, 6, '#f7d154'));
const poppy = (x, y, h2 = 60, s = 1) => G(`translate(${x} ${y}) scale(${s})`,
  L(`M0 0V${h2}`, '#4f9d57', 3), C(-6, -3, 10, '#f4a0bc'), C(6, -3, 10, '#f4a0bc'), C(0, 4, 10, '#f088aa'), C(0, -6, 4.500, '#f7d154'));
const lilac = (x, y, h2 = 70, s = 1) => G(`translate(${x} ${y}) scale(${s})`,
  L(`M0 0V${h2}`, '#4f9d57', 3), ...[[0, -6], [-6, 4], [6, 4], [0, 8], [-9, 14], [9, 14], [0, 18], [-4, 24], [4, 24]].map(([a, b], i) => C(a, b, 5, i % 2 ? '#b68be0' : '#9a6fd0')));

function flowerBed(variant) {
  const a = variant === 0
    ? [tulip(20, 54, '#f4a0bc', 66), daisy(60, 40, 86, 1.1), poppy(96, 62, 50), tulip(130, 46, '#ffd166', 76, 1.05), lilac(170, 52, 70), daisy(206, 68, 60, 0.9)]
    : [lilac(18, 56, 70), tulip(54, 48, '#73b9e8', 74, 1.05), daisy(94, 64, 60, 0.9), poppy(128, 40, 78), tulip(164, 58, '#f4a0bc', 62), daisy(204, 44, 84, 1.05)];
  return art(228, 130, [...a, P('M0 126Q50 112 112 122T228 120V130H0Z', '#7fc58a')]);
}

// ------------------------------------------------------------------ Sommer

const sunArt = () => art(160, 160, [
  S('g', { class: 'ts-rays' }, ...Array.from({ length: 14 }, (_, i) => R(74, 2, 12, 30, '#ffb830', 6, { transform: `rotate(${i * (360 / 14)} 80 80)` }))),
  C(80, 80, 38, '#ffcf3a'), C(80, 80, 30, '#ffd95c'), P('M56 70Q80 44 104 70', 'none', { stroke: '#fff3b0', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.7 }),
]);

function palm() {
  const frond = (rot, len, c) => G(`rotate(${rot} 100 50)`, P(`M100 50C ${100 + len * 0.3} ${50 - len * 0.45} ${100 + len * 0.75} ${50 - len * 0.35} ${100 + len} ${50 + len * 0.25}C ${100 + len * 0.7} ${50 - len * 0.1} ${100 + len * 0.35} ${50 - len * 0.05} 100 56Z`, c));
  return art(200, 250, [
    E(100, 240, 74, 8, '#e5c88e', { opacity: 0.9 }),
    P('M92 240C90 190 100 130 106 52L116 52C112 130 106 190 110 240Z', '#a8743f'),
    ...[70, 96, 122, 148, 174, 200, 222].map((y, i) => L(`M${96 + (230 - y) * -0.02 + i * -0.4} ${y}H${112 - (230 - y) * 0.02}`, '#8a5a2e', 2.4, { opacity: 0.75 })),
    frond(-160, 86, '#2f9c58'), frond(-125, 92, '#38ab63'), frond(-90, 80, '#2f9c58'), frond(-55, 92, '#3fb56d'), frond(-20, 90, '#2f9c58'), frond(15, 86, '#38ab63'), frond(-190, 70, '#3fb56d'),
    C(98, 60, 7, '#6a4328'), C(111, 62, 7, '#7a4a2a'), C(104, 70, 7, '#6a4328'),
  ]);
}

function umbrella() {
  const clip = nextId('uc');
  const canopy = 'M95 14Q30 18 8 70Q30 60 52 68Q74 58 95 68Q116 58 138 68Q160 60 182 70Q160 18 95 14Z';
  return art(190, 190, [
    S('defs', {}, S('clipPath', { id: clip }, P(canopy, '#000'))),
    E(95, 182, 70, 7, '#e5c88e', { opacity: 0.9 }),
    L('M95 28L98 180', '#8a5a2e', 5),
    P(canopy, '#e4574f'),
    S('g', { 'clip-path': `url(#${clip})` }, P('M95 14L52 70H95Z', '#ffffff'), P('M95 14L182 70H138Z', '#ffffff'), P('M95 14L8 70H30Z', '#ffffff', { opacity: 0 })),
    P('M95 14Q30 18 8 70', 'none', { stroke: 'rgba(255,255,255,.35)', 'stroke-width': 3, 'stroke-linecap': 'round' }),
    C(95, 12, 5, '#8a5a2e'),
    G('translate(150 158)', C(0, 0, 16, '#ffffff', { stroke: '#d8dfe9', 'stroke-width': 1.5 }), P('M0 0L0 -16A16 16 0 0 1 14 -8Z', '#e4574f'), P('M0 0L14 8A16 16 0 0 1 -2 16Z', '#2f87d4'), P('M0 0L-14 -8A16 16 0 0 1 0 -16Z', '#ffcf3a')),
  ]);
}

const waves = (c1, c2, speed, cls) => {
  const row = (off, color) => P(`M0 ${off}${Array.from({ length: 8 }, (_, i) => ` Q${i * 100 + 50} ${off - 18} ${i * 100 + 100} ${off}`).join('')}V60H0Z`, color);
  const el = S('svg', { viewBox: '0 0 800 60', preserveAspectRatio: 'none', class: `ts-wave ${cls}`, 'aria-hidden': 'true' }, row(26, c1), row(44, c2));
  el.style.animationDuration = `${speed}s`;
  return el;
};

// ------------------------------------------------------------------ Herbst

function autumnTree() {
  const blob = (x, y, r, c) => C(x, y, r, c);
  return art(240, 270, [
    E(120, 262, 80, 8, '#8f5a2c', { opacity: 0.35 }),
    P('M108 260C112 210 108 170 104 140C90 120 70 110 56 94L64 88C82 100 96 108 108 118C110 96 104 76 94 60L104 56C114 72 118 92 120 112C126 94 138 80 152 68L158 76C146 88 134 104 130 126C146 120 162 112 176 98L182 106C164 122 144 134 132 144C128 176 132 220 136 260Z', '#6f4527'),
    blob(60, 80, 38, '#c4601f'), blob(100, 50, 44, '#dea02b'), blob(150, 54, 42, '#c4601f'), blob(190, 84, 40, '#b23a3a'), blob(126, 80, 46, '#e2812c'), blob(80, 110, 32, '#b23a3a'), blob(170, 116, 32, '#dea02b'),
    blob(120, 28, 28, '#e8b83a'), blob(52, 110, 24, '#dea02b'), blob(208, 112, 24, '#c4601f'),
    ...[[70, 68], [114, 40], [152, 60], [186, 82], [126, 92], [88, 104], [172, 114]].map(([x, y]) => C(x, y, 9, '#ffffff', { opacity: 0.12 })),
  ]);
}

const pumpkin = (x, y, s, c1, c2) => G(`translate(${x} ${y}) scale(${s})`,
  E(0, 0, 44, 34, c1), E(-22, 0, 22, 34, c2, { opacity: 0.8 }), E(22, 0, 22, 34, c2, { opacity: 0.8 }), E(0, 0, 14, 34, c1),
  L('M-14 -30Q-18 0 -14 30M14 -30Q18 0 14 30', 'rgba(120,50,0,.28)', 2),
  P('M-4 -32Q-2 -48 8 -50L10 -44Q4 -42 4 -32Z', '#5a7a2a'), P('M6 -36Q22 -42 26 -30Q16 -32 8 -28Z', '#6e9334', { opacity: 0.9 }), P('M-30 -14Q-36 -4 -30 6', 'none', { stroke: 'rgba(255,255,255,.35)', 'stroke-width': 3, 'stroke-linecap': 'round' }));

function pumpkinPatch() {
  const mush = (x, y, s, c) => G(`translate(${x} ${y}) scale(${s})`, R(-5, 0, 10, 20, '#f1e3cd', 4), P('M-20 2Q-18 -20 0 -20Q18 -20 20 2Z', c), C(-8, -8, 3, '#fff', { opacity: 0.85 }), C(6, -12, 2.4, '#fff', { opacity: 0.85 }), C(10, -4, 2, '#fff', { opacity: 0.85 }));
  return art(250, 150, [
    E(125, 142, 118, 8, '#7a4a22', { opacity: 0.3 }),
    pumpkin(60, 96, 0.95, '#f08a24', '#e2741a'), pumpkin(140, 108, 0.75, '#f29a35', '#e58220'), pumpkin(194, 100, 0.55, '#e8741a', '#d8630f'),
    mush(228, 122, 0.8, '#c4601f'), mush(14, 128, 0.7, '#b23a3a'),
    ...[[100, 136], [168, 134], [30, 140], [212, 140]].map(([x, y], i) => G(`translate(${x} ${y}) rotate(${i * 40})`, P('M0 0C6 -8 14 -4 12 4C8 10 0 8 0 0Z', ['#c4601f', '#dea02b', '#b23a3a', '#8b4a2d'][i % 4]))),
  ]);
}

// ------------------------------------------------------------------ Weltraum

function planet() {
  const clip = nextId('pc');
  return art(220, 150, [
    S('defs', {}, S('clipPath', { id: clip }, C(110, 75, 50))),
    G('rotate(-16 110 75)', E(110, 75, 98, 22, 'none', { stroke: '#ffd166', 'stroke-width': 9, opacity: 0.55 }),
      C(110, 75, 50, '#7aa2ff'),
      S('g', { 'clip-path': `url(#${clip})` }, R(50, 52, 120, 12, '#9bbbff', 0, { opacity: 0.8 }), R(50, 78, 120, 9, '#5f83e6', 0, { opacity: 0.8 }), R(50, 100, 120, 14, '#a58bf0', 0, { opacity: 0.6 }), C(88, 56, 24, '#ffffff', { opacity: 0.14 })),
      P('M12 75A98 22 0 0 0 208 75', 'none', { stroke: '#ffd166', 'stroke-width': 9, opacity: 0.95 })),
  ]);
}
function moon() {
  return art(120, 120, [
    C(60, 60, 52, '#e9e4f6'), C(60, 60, 52, 'none', { stroke: '#c8c0e0', 'stroke-width': 2 }),
    C(40, 44, 11, '#cfc7e6'), C(82, 38, 7, '#cfc7e6'), C(76, 78, 13, '#cfc7e6'), C(36, 82, 6, '#cfc7e6'), C(62, 58, 4, '#cfc7e6'),
    P('M60 8A52 52 0 0 0 60 112A40 52 0 0 1 60 8Z', '#0b1030', { opacity: 0.18 }),
  ]);
}
function rocket() {
  return art(90, 190, [
    S('g', { class: 'ts-flame' }, P('M32 124Q45 186 58 124Z', '#ff9f43'), P('M37 124Q45 168 53 124Z', '#ffe08a')),
    P('M22 96L2 138 24 128Z', '#e4574f'), P('M68 96L88 138 66 128Z', '#e4574f'),
    P('M45 6C70 32 70 88 64 126H26C20 88 20 32 45 6Z', '#f4f6ff', { stroke: '#cfd6f2', 'stroke-width': 2 }),
    P('M45 6C57 18 63 30 65 44H25C27 30 33 18 45 6Z', '#e4574f'),
    C(45, 72, 13, '#7aa2ff', { stroke: '#cfd6f2', 'stroke-width': 4 }), C(41, 68, 4, '#ffffff', { opacity: 0.7 }),
    R(26, 106, 38, 6, '#e4574f', 2),
  ]);
}
const shooting = () => h('div', { class: 'ts-shoot', 'aria-hidden': 'true' });

// ------------------------------------------------------------------ Zusammenstellung

/** Die Bilder eines Themes (Liste von Elementen, die in die Bühne eingefügt werden). */
export function decoration(key) {
  switch (key) {
    case 'christmas': {
      const snow = fallers(18, dot, { seed: 7, cls: 'ts-snow' });
      return [
        snow, snowBand(), lightString(['#ff6b6b', '#ffd166', '#7ec8ff', '#9be37a']),
        prop(smallTree(), { w: 100, h: 150, left: '17%', size: 'clamp(70px, 17vh, 170px)', cls: 'back' }),
        prop(xmasTree(), { w: 160, h: 232, left: '1.5%', size: 'clamp(110px, 31vh, 320px)' }),
        prop(giftStack(), { w: 180, h: 156, right: '1.5%', size: 'clamp(84px, 20vh, 220px)' }),
      ];
    }
    case 'winter': {
      const flakes = fallers(16, flake, { seed: 11, cls: 'ts-snow big' });
      return [
        flakes, snowBand(),
        prop(snowFir(), { w: 120, h: 200, left: '15%', size: 'clamp(80px, 22vh, 230px)', cls: 'back' }),
        prop(snowFir(), { w: 120, h: 200, right: '13%', size: 'clamp(70px, 19vh, 200px)', cls: 'back' }),
        prop(snowFir(), { w: 120, h: 200, left: '-1%', size: 'clamp(110px, 30vh, 310px)' }),
        prop(snowman(), { w: 130, h: 200, right: '1%', size: 'clamp(104px, 28vh, 290px)', style: '' }),
      ];
    }
    case 'easter': {
      return [
        grassBand('#bfe5c3', '#a6d7ac', '#8fca97'),
        fly(butterfly('#f48fb1', '#fbc4d8'), { top: '16%', dur: 26, delay: -6, size: 38, y: 22 }),
        fly(butterfly('#7db8ee', '#b9dbf8'), { top: '34%', dur: 34, delay: -20, size: 30, y: 16 }),
        prop(basket(), { w: 190, h: 150, left: '1.5%', size: 'clamp(82px, 20vh, 220px)' }),
        prop(bunny(), { w: 130, h: 170, right: '2%', size: 'clamp(100px, 27vh, 280px)' }),
        prop(art(60, 70, [patternEgg(30, 38, '#b48ae6', '#ffd6ec', 'zig', 1.05)]), { w: 60, h: 70, right: '22%', size: 'clamp(40px, 10vh, 100px)', cls: 'back' }),
        prop(art(60, 70, [patternEgg(30, 38, '#ffc94d', '#ffffff', 'dots', 1.05)]), { w: 60, h: 70, left: '26%', size: 'clamp(36px, 9vh, 90px)', cls: 'back' }),
      ];
    }
    case 'spring': {
      return [
        grassBand('#c5eac8', '#aadbb0', '#92cf9b'),
        sky(cloud(150), 'top:12%;left:0;animation:ts-drift 70s linear infinite;animation-delay:-20s', 'ts-cloud'),
        sky(cloud(100, '#ffffff', 0.8), 'top:26%;left:0;animation:ts-drift 95s linear infinite;animation-delay:-60s', 'ts-cloud'),
        fallers(10, petal, { seed: 4, cls: 'ts-petals' }),
        fly(butterfly('#f4a0bc', '#fbc9d9'), { top: '40%', dur: 30, delay: -4, size: 36, y: 24 }),
        fly(butterfly('#f7d154', '#fbe9a0'), { top: '58%', dur: 40, delay: -26, size: 28, y: 14 }),
        prop(flowerBed(0), { w: 228, h: 130, left: '0%', size: 'clamp(88px, 21vh, 230px)' }),
        prop(flowerBed(1), { w: 228, h: 130, right: '0%', size: 'clamp(88px, 21vh, 230px)' }),
      ];
    }
    case 'summer': {
      const w1 = waves('#59c0e0', '#2fa6cd', 9, 'w1');
      const w2 = waves('#2fa6cd', '#1b8db5', 6, 'w2');
      return [
        sky(sunArt(), 'top:7%;right:5%;width:clamp(76px,15vw,150px)', 'ts-sun'),
        sky(cloud(130), 'top:14%;left:0;animation:ts-drift 80s linear infinite;animation-delay:-30s', 'ts-cloud'),
        sky(cloud(90, '#ffffff', 0.85), 'top:30%;left:0;animation:ts-drift 110s linear infinite;animation-delay:-80s', 'ts-cloud'),
        h('div', { class: 'ts-sea', 'aria-hidden': 'true' }, w1, w2),
        band(400, 70, [P('M0 30Q90 8 190 28T400 24V70H0Z', '#f1d49a'), P('M0 50Q100 34 210 48T400 46V70H0Z', '#e8c682')], { extra: 10, cls: 'ts-sand' }),
        prop(palm(), { w: 200, h: 250, left: '1%', size: 'clamp(110px, 32vh, 330px)' }),
        prop(umbrella(), { w: 190, h: 190, right: '1.5%', size: 'clamp(90px, 25vh, 260px)' }),
      ];
    }
    case 'autumn': {
      const leaves = fallers(14, (i) => leaf(i), { seed: 5, cls: 'ts-leaves' });
      return [
        leaves,
        band(400, 100, [P('M0 40Q90 14 190 38T400 30V100H0Z', '#b4772f'), P('M0 62Q110 38 220 60T400 56V100H0Z', '#98602a'), P('M0 84Q110 68 210 82T400 80V100H0Z', '#7d4e22')], { extra: 46 }),
        prop(autumnTree(), { w: 240, h: 270, right: '0%', size: 'clamp(120px, 34vh, 340px)' }),
        prop(pumpkinPatch(), { w: 250, h: 150, left: '0.5%', size: 'clamp(76px, 20vh, 220px)' }),
      ];
    }
    case 'space': {
      const stars = fallers(30, star, { seed: 3, cls: 'ts-stars' });
      return [
        h('div', { class: 'ts-nebula', 'aria-hidden': 'true' }),
        stars, shooting(),
        prop(moon(), { w: 120, h: 120, left: '4%', bottom: 'calc(var(--ts-foot, 84px) + 4px)', size: 'clamp(54px, 15vh, 150px)' }),
        prop(rocket(), { w: 90, h: 190, left: '37%', size: 'clamp(70px, 21vh, 220px)', cls: 'ts-bob' }),
        prop(planet(), { w: 220, h: 150, right: '1%', size: 'clamp(70px, 20vh, 220px)' }),
      ];
    }
    default:
      return [];
  }
}
