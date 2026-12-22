// Landschaften der Timer-Themes (alles eigene, einfache Formen).
//
// Jede Landschaft ist EIN Bild in Bildschirmgröße. Boden und Gegenstände werden mit derselben Bodenlinie berechnet,
// deshalb steht jeder Gegenstand auf dem Boden, egal wie breit oder hoch der Bildschirm ist:
// - scene.y(x, t) ist die Stelle auf dem Boden: x von 0 (links) bis 1 (rechts), t von 0 (hinten) bis 1 (vorn, über den Knöpfen).
// - Die Größe steht im Verhältnis zum größten Baum (1 = große Tanne) und nimmt nach hinten ab.
// Bei jeder Größenänderung wird neu gezeichnet.

import { h, svg } from '../util.js';

const S = svg;
const G = (transform, ...kids) => S('g', { transform }, ...kids);
const P = (d, fill, extra = {}) => S('path', { d, fill, ...extra });
const L = (d, stroke, width, extra = {}) => S('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra });
const C = (cx, cy, r, fill, extra = {}) => S('circle', { cx, cy, r, fill, ...extra });
const E = (cx, cy, rx, ry, fill, extra = {}) => S('ellipse', { cx, cy, rx, ry, fill, ...extra });
const R = (x, y, width, height, fill, rx = 0, extra = {}) => S('rect', { x, y, width, height, rx, fill, ...extra });
const f2 = (x) => x.toFixed(2);
const clamp = (a, x, b) => Math.max(a, Math.min(x, b));

let gradientCount = 0;
const nextId = (p) => `${p}${(gradientCount += 1)}`;
const random = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const lit = (delay, extra = {}) => ({ class: 'tw', style: `animation-delay:${delay}s`, ...extra });

/** Ein Gegenstand: Breite, Höhe über dem Boden, Standpunkt (fx, fy) in seinen eigenen Koordinaten, halbe Breite des Schattens. */
const item = (w, ht, fx, fy, rx, kids) => ({ w, h: ht, fx, fy, rx, kids });

// ------------------------------------------------------------------ fallende Teilchen

function fallers(count, build, { seed = 1, cls = '', min = 6, max = 14 } = {}) {
  const layer = h('div', { class: `ts-deco ${cls}`.trim(), 'aria-hidden': 'true' });
  const rnd = random(seed);
  for (let i = 0; i < count; i += 1) {
    const el = h('span', { class: 'ts-fall' }, build(i));
    const near = rnd(); // nahe Teilchen sind größer und fallen schneller
    el.style.left = `${f2(rnd() * 96)}%`;
    el.style.animationDuration = `${f2(20 - near * 9)}s`;
    el.style.animationDelay = `${f2(-rnd() * 20)}s`;
    el.style.opacity = f2(0.5 + near * 0.5);
    el.style.setProperty('--size', `${f2(min + near * (max - min))}px`);
    el.style.setProperty('--sway', `${f2(rnd() * 40 - 20)}px`);
    el.style.setProperty('--rest', `${f2(rnd() * 70)}%`);
    layer.append(el);
  }
  return layer;
}
const dot = () => S('svg', { viewBox: '0 0 10 10' }, C(5, 5, 4, 'currentColor'));
const flake = () => S('svg', { viewBox: '0 0 24 24' }, L('M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5', 'currentColor', 1.8));
const leaf = (i) => S('svg', { viewBox: '0 0 24 24', style: `color:${['#c4601f', '#dea02b', '#b23a3a', '#8b4a2d'][i % 4]}` },
  P('M12 2C5 7 4 14 12 22c8-8 7-15 0-20zM12 6v14', 'currentColor', { stroke: 'rgba(0,0,0,.25)', 'stroke-width': 1 }));
const petal = () => S('svg', { viewBox: '0 0 20 20' }, E(10, 10, 4.5, 8, 'currentColor', { transform: 'rotate(30 10 10)' }));

// ------------------------------------------------------------------ gemeinsame Bausteine

const bow = (x, y, c, s = 1) => G(`translate(${x} ${y}) scale(${s})`,
  E(-10, -5, 11, 6.5, c, { transform: 'rotate(-28 -10 -5)', stroke: 'rgba(0,0,0,.16)', 'stroke-width': 1 }),
  E(10, -5, 11, 6.5, c, { transform: 'rotate(28 10 -5)', stroke: 'rgba(0,0,0,.16)', 'stroke-width': 1 }),
  C(0, -2, 5, c, { stroke: 'rgba(0,0,0,.2)', 'stroke-width': 1 }));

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

const cloud = (x, y, w, op = 0.9) => S('g', { class: 'ts-cloud', opacity: op }, G(`translate(${f2(x)} ${f2(y)}) scale(${f2(w / 150)})`,
  P('M30 62C12 62 4 50 8 40 12 30 24 28 32 32 34 16 50 8 66 12 78 -2 106 2 112 22 130 20 146 34 140 50 136 60 124 62 118 62Z', '#ffffff')));

const tuft = (c1, c2) => item(40, 24, 20, 24, 0, [
  P('M4 25Q6 12 0 6Q10 10 11 25ZM12 25Q12 8 8 0Q19 8 18 25ZM19 25Q20 10 27 2Q26 14 26 25ZM26 25Q30 14 39 9Q33 17 33 25Z', c1), P('M9 25Q10 15 5 11Q14 14 14 25ZM22 25Q24 14 32 12Q28 18 28 25Z', c2)]);

// ------------------------------------------------------------------ Weihnachten

function xmasTree() {
  const gid = nextId('glow');
  const tier = (ay, hw, by, c) => [P(`M80 ${ay}L${80 + hw} ${by}Q80 ${by + 12} ${80 - hw} ${by}Z`, c, { stroke: c, 'stroke-width': 4, 'stroke-linejoin': 'round' }), P(`M80 ${ay}L${80 + hw} ${by}Q100 ${by + 7} 80 ${by + 6}Z`, '#0b3d28', { opacity: 0.16 })];
  const lights = [[80, 44, '#ffd166'], [66, 66, '#ff6b6b'], [95, 64, '#7ec8ff'], [56, 98, '#ffd166'], [82, 100, '#ff6b6b'], [104, 96, '#9be37a'], [46, 146, '#7ec8ff'], [70, 142, '#ffd166'],
    [94, 144, '#ff6b6b'], [116, 146, '#9be37a'], [34, 194, '#ffd166'], [62, 188, '#7ec8ff'], [92, 190, '#9be37a'], [120, 192, '#ff6b6b']];
  return item(160, 232, 80, 232, 46, [
    S('defs', {}, S('radialGradient', { id: gid }, S('stop', { offset: '0', 'stop-color': '#fff1a8', 'stop-opacity': '0.95' }), S('stop', { offset: '1', 'stop-color': '#fff1a8', 'stop-opacity': '0' }))),
    R(70, 204, 20, 32, '#7a4a2a', 3),
    ...tier(130, 70, 206, '#2a8556'), ...tier(90, 56, 160, '#2f9262'), ...tier(50, 42, 112, '#2a8556'), ...tier(20, 30, 68, '#2f9262'),
    L('M56 74Q84 86 101 60', '#ffd166', 2.6), L('M45 116Q86 130 113 101', '#ffd166', 2.6), L('M32 164Q86 180 126 147', '#ffd166', 2.6), L('M22 212Q90 222 139 192', '#ffd166', 2.6),
    ...lights.map(([x, y, c], i) => G(`translate(${x} ${y})`, C(0, 0, 8, c, { opacity: 0.22 }), C(0, 0, 4.6, c, lit((i % 5) * -0.7)), C(-1.4, -1.6, 1.4, '#fff', { opacity: 0.85 }))),
    C(80, 16, 28, `url(#${gid})`, { class: 'tw', style: 'animation-duration:2.6s' }),
    G('translate(80 16) scale(1.1)', P('M0 -16L4.700 -5 16 -5 7 2 10 13 0 6.500 -10 13 -7 2 -16 -5 -4.700 -5Z', '#ffd166', { stroke: '#e0a526', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })),
  ]);
}

/** Ein Geschenk: Breite, Höhe, Farbe, Deckel, Band. */
function gift(w, ht, c, lid, ribbon) {
  return item(w + 8, ht + 14, w / 2 + 4, ht + 14, w * 0.55, [
    R(4, 18, w, ht - 4, c, 3), R(4 + w * 0.72, 18, w * 0.28, ht - 4, '#000', 3, { opacity: 0.08 }), R(0, 12, w + 8, 12, lid, 3),
    R(w / 2 - 1, 12, 10, ht + 2, ribbon), bow(w / 2 + 4, 12, ribbon, 0.85)]);
}

function cottage() {
  const win = (x, y) => [R(x, y, 24, 24, '#ffd97a', 2), L(`M${x + 12} ${y}V${y + 24}M${x} ${y + 12}H${x + 24}`, '#6b3f27', 2.4), P(`M${x - 3} ${y + 24}h30v4h-30Z`, '#fff')];
  return item(180, 150, 90, 150, 82, [
    R(122, 18, 18, 40, '#8a4b3a'), R(119, 13, 24, 8, '#fff', 4),
    R(20, 74, 140, 78, '#9a5a3a'), ...[90, 106, 122, 138].map((y) => L(`M20 ${y}H160`, '#84492d', 1.8)),
    P('M6 80L90 14L174 80Z', '#6b3527'), P('M0 80Q4 70 14 66L82 12Q90 6 98 12L166 66Q176 70 180 80Q170 86 160 79Q150 88 138 79Q124 88 112 79Q98 88 84 79Q70 88 58 79Q44 88 32 79Q16 88 0 80Z', '#f4f8fd'),
    R(77, 102, 28, 50, '#5a2f1f', 3), C(99, 128, 2, '#ffd166'), C(91, 114, 8, 'none', { stroke: '#3a9a68', 'stroke-width': 4 }), ...win(36, 100), ...win(120, 100),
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

// ------------------------------------------------------------------ Winter

function snowman() {
  return item(134, 184, 65, 186, 44, [
    C(65, 146, 42, '#ffffff', { stroke: '#b9d0e8', 'stroke-width': 2 }), C(65, 92, 30, '#ffffff', { stroke: '#b9d0e8', 'stroke-width': 2 }), C(65, 48, 22, '#ffffff', { stroke: '#b9d0e8', 'stroke-width': 2 }),
    P('M105 134A42 42 0 0 1 32 172A48 48 0 0 0 105 134Z', '#9cc2e8', { opacity: 0.4 }), P('M94 86A30 30 0 0 1 44 113A34 34 0 0 0 94 86Z', '#9cc2e8', { opacity: 0.35 }),
    L('M38 86L10 68M10 68L4 58M10 68L1 69', '#7a4a2a', 4), L('M92 86L120 68M120 68L126 58M120 68L129 70', '#7a4a2a', 4),
    R(40, 26, 50, 8, '#2b3042', 3), R(48, 2, 34, 26, '#2b3042', 4), R(48, 19, 34, 7, '#e4574f'),
    C(58, 45, 2.8, '#2b3042'), C(73, 45, 2.8, '#2b3042'), P('M65 49L86 55 65 55Z', '#f2922b', { stroke: '#f2922b', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }),
    ...[[54, 57], [59, 61], [65, 62.5], [71, 61.5]].map(([x, y]) => C(x, y, 1.6, '#2b3042')),
    P('M42 68Q65 82 88 68L91 78Q65 93 39 78Z', '#e4574f'), P('M78 78L86 106 97 103 91 76Z', '#cf4540'), L('M82 90L92 87M85 99L94 96', '#f6a6a1', 2),
    C(65, 100, 3, '#2b3042'), C(65, 130, 3, '#2b3042'), C(65, 148, 3, '#2b3042'),
  ]);
}

function snowFir() {
  const tier = (ay, hw, by, c) => [P(`M60 ${ay}L${60 + hw} ${by}Q60 ${by + 12} ${60 - hw} ${by}Z`, c),
    P(`M60 ${ay}L${60 + hw * 0.72} ${ay + (by - ay) * 0.72}Q${60 + hw * 0.5} ${ay + (by - ay) * 0.66} ${60 + hw * 0.36} ${ay + (by - ay) * 0.8}Q${60 + hw * 0.16} ${ay + (by - ay) * 0.62} 60 ${ay + (by - ay) * 0.82}Q${60 - hw * 0.16} ${ay + (by - ay) * 0.62} ${60 - hw * 0.36} ${ay + (by - ay) * 0.8}Q${60 - hw * 0.5} ${ay + (by - ay) * 0.66} ${60 - hw * 0.72} ${ay + (by - ay) * 0.72}Z`, '#ffffff')];
  return item(116, 190, 60, 196, 34, [R(52, 168, 16, 32, '#6a4328', 3),
    ...tier(112, 57, 176, '#1f6a4b'), ...tier(74, 47, 138, '#237955'), ...tier(38, 37, 98, '#1f6a4b'), ...tier(6, 27, 58, '#237955')]);
}

const sled = () => item(120, 46, 60, 48, 52, [
  L('M10 46H100Q116 46 114 30', '#a33d36', 4), L('M28 46V28M84 46V28', '#a33d36', 4),
  R(12, 20, 94, 8, '#c98a4b', 3), L('M14 24H104', '#a86f35', 1.4), L('M106 24Q120 18 118 6', '#8a5a2e', 2)]);

// ------------------------------------------------------------------ Ostern und Frühling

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

const egg = (base, accent, kind) => item(46, 58, 23, 58, 17, [patternEgg(23, 29, base, accent, kind)]);

function basket() {
  return item(182, 132, 95, 138, 74, [
    P('M20 60C20 -12 170 -12 170 60', 'none', { stroke: '#b07b43', 'stroke-width': 8, 'stroke-linecap': 'round' }),
    patternEgg(56, 54, '#f48fb1', '#ffffff', 'zig', 0.9), patternEgg(136, 54, '#ffc94d', '#e4574f', 'stripe', 0.9), patternEgg(96, 48, '#7db8ee', '#fff7c2', 'dots', 0.95),
    P('M12 62H178L162 134Q95 146 28 134Z', '#d9a05b'),
    ...[80, 96, 112, 126].map((y) => L(`M${14 + (y - 62) * 0.22} ${y}H${176 - (y - 62) * 0.22}`, '#b97f3d', 3)),
    ...Array.from({ length: 9 }, (_, i) => L(`M${28 + i * 17} 68L${36 + i * 14.7} 136`, '#c58a46', 2.4, { opacity: 0.7 })),
    R(8, 58, 174, 13, '#c58a46', 6),
  ]);
}

function bunny() {
  const fur = { stroke: '#d9cabd', 'stroke-width': 2 };
  return item(120, 166, 65, 166, 42, [
    E(50, 30, 9, 29, '#fffaf5', { transform: 'rotate(-9 50 30)', ...fur }), E(50, 33, 4.500, 21, '#f6b4c6', { transform: 'rotate(-9 50 33)' }),
    E(80, 30, 9, 29, '#fffaf5', { transform: 'rotate(9 80 30)', ...fur }), E(80, 33, 4.500, 21, '#f6b4c6', { transform: 'rotate(9 80 33)' }),
    C(102, 142, 11, '#ffffff', fur), E(65, 126, 38, 38, '#fffaf5', fur), C(65, 76, 27, '#fffaf5', fur),
    E(46, 159, 16, 7, '#fffaf5', fur), E(84, 159, 16, 7, '#fffaf5', fur),
    C(55, 74, 3.2, '#3a2f3a'), C(75, 74, 3.2, '#3a2f3a'), C(56, 73, 1, '#fff'), C(76, 73, 1, '#fff'),
    E(65, 83, 4, 3, '#f08aa8'), L('M65 86Q60 92 55 90M65 86Q70 92 75 90', '#8a6f7a', 1.8),
    L('M48 84L34 82M48 88L34 92M82 84L96 82M82 88L96 92', '#cdbfc4', 1.4),
    C(46, 88, 5, '#f9c6d3', { opacity: 0.7 }), C(84, 88, 5, '#f9c6d3', { opacity: 0.7 }),
    patternEgg(65, 132, '#ffd6ec', '#b48ae6', 'dots', 0.62),
    E(44, 128, 13, 7, '#fffaf5', { transform: 'rotate(24 44 128)', ...fur }), E(86, 128, 13, 7, '#fffaf5', { transform: 'rotate(-24 86 128)', ...fur }),
  ]);
}

/** Runder Baum mit Stamm. Die Krone sitzt über den Ästen. */
function crownTree(colors, trunk, dots) {
  const blobs = [[60, 96, 38], [184, 98, 38], [88, 62, 42], [156, 60, 42], [122, 42, 40], [92, 112, 36], [154, 114, 36], [122, 88, 46]];
  return item(196, 258, 122, 264, 40, [
    P('M106 266C112 220 110 180 106 150L78 116L88 108L116 138L118 100H130L130 136L160 108L170 116L138 152C134 184 136 224 144 266Z', trunk),
    ...blobs.map(([x, y, r], i) => C(x, y, r, colors[i % colors.length])),
    ...[[56, 88], [96, 46], [150, 48], [182, 86], [122, 78], [90, 106], [156, 104], [124, 28], [74, 66], [170, 62], [112, 112], [138, 92]].map(([x, y]) => (dots ? C(x, y, 5, dots, { opacity: 0.9 }) : C(x, y, 12, '#ffffff', { opacity: 0.12 }))),
    ...(dots ? [] : [[70, 116], [104, 128], [146, 130], [176, 114]].map(([x, y]) => E(x, y, 22, 8, '#5a1f10', { opacity: 0.12 }))),
  ]);
}
const blossomTree = () => crownTree(['#f7bcd0', '#f3a9c3', '#fbd0de'], '#80583f', '#ffffff');
const autumnTree = () => crownTree(['#c4601f', '#b23a3a', '#dea02b', '#c4601f', '#e8b83a', '#b23a3a', '#dea02b', '#e2812c'], '#6f4527', null);

const stem = (x, top, bend = 0) => L(`M${x} ${top}Q${x + bend} ${(top + 80) / 2} ${x} 80`, '#4f9d57', 3);
const blades = P('M18 82Q4 64 6 48Q17 58 18 82ZM18 82Q32 66 31 50Q20 60 18 82Z', '#5fae66');
const flower = (kids) => item(36, 78, 18, 80, 0, kids);
const tulip = (c) => flower([stem(18, 20), blades, P('M7 4Q5 26 18 27Q31 26 29 4L23 12 18 2 13 12Z', c), P('M13 13Q18 4 23 13Q23 24 18 26Q13 24 13 13Z', '#ffffff', { opacity: 0.22 })]);
const daisy = () => flower([stem(18, 18, 3), blades, ...Array.from({ length: 10 }, (_, i) => E(18, 7, 4.200, 9, '#ffffff', { transform: `rotate(${i * 36} 18 18)`, stroke: '#d5dbe4', 'stroke-width': 0.8 })), C(18, 18, 6, '#f7d154')]);
const lilac = () => flower([stem(18, 20, -3), blades, ...[[0, 2], [-6, 10], [6, 10], [0, 13], [-8, 19], [8, 19], [0, 23], [-4, 30], [4, 30]].map(([a, b], i) => C(18 + a, 4 + b, 5, i % 2 ? '#b68be0' : '#9a6fd0'))]);

const fence = () => item(210, 54, 105, 56, 0, [R(0, 18, 210, 6, '#f6efe3', 2), R(0, 36, 210, 6, '#f6efe3', 2),
  ...Array.from({ length: 8 }, (_, i) => P(`M${6 + i * 27} 58V8l6 -7 6 7V58Z`, '#fffaf0', { stroke: '#ddd0ba', 'stroke-width': 1.2 }))]);

// ------------------------------------------------------------------ Sommer

const sunArt = (x, y, r) => G(`translate(${f2(x)} ${f2(y)}) scale(${f2(r / 80)}) translate(-80 -80)`,
  S('g', { class: 'ts-rays' }, C(80, 80, 79, 'none'), ...Array.from({ length: 14 }, (_, i) => R(75, 4, 10, 26, '#ffb830', 5, { transform: `rotate(${i * (360 / 14)} 80 80)` }))),
  C(80, 80, 42, '#ffcf3a'), C(80, 80, 34, '#ffd95c'));

function palm() {
  // Wedel hängen nach beiden Seiten herab und gehen alle von der Spitze des Stamms (118, 62) aus
  const frond = (dx, dy, lift, c) => P(`M118 62Q${118 + dx * 0.45} ${62 + dy * 0.2 - lift} ${118 + dx} ${62 + dy}Q${118 + dx * 0.62} ${62 + dy * 0.42 - lift * 0.42} ${118 + dx * 0.44} ${62 + dy * 0.36 - lift * 0.2}Q${118 + dx * 0.2} ${62 + dy * 0.1} 118 68Z`, c);
  return item(210, 246, 98, 250, 26, [
    P('M86 252C92 190 98 122 112 62L124 63C114 124 110 190 112 252Z', '#a8743f'), P('M104 252C104 190 108 124 119 62L124 63C114 124 110 190 112 252Z', '#7d5128', { opacity: 0.35 }),
    ...[86, 108, 130, 152, 174, 196, 218].map((y) => { const x = 112 - (y - 62) * 0.13; return L(`M${f2(x - 2)} ${y}Q${f2(x + 7)} ${y + 5} ${f2(x + 14 + (y - 62) * 0.03)} ${y}`, '#83552b', 2.2, { opacity: 0.8 }); }),
    frond(-52, -30, 34, '#2b8d50'), frond(56, -30, 34, '#2b8d50'), frond(-104, 8, 52, '#2f9c58'), frond(92, 8, 52, '#2f9c58'),
    frond(-96, 58, 58, '#38ab63'), frond(86, 58, 58, '#38ab63'), frond(-58, 88, 44, '#3fb56d'), frond(54, 88, 44, '#3fb56d'),
    C(111, 70, 7, '#6a4328'), C(125, 71, 7, '#7a4a2a'), C(118, 77, 7, '#5d3a21'),
  ]);
}

function umbrella() {
  const id = nextId('uc');
  const canopy = 'M95 10Q26 16 6 70Q22 60 36 70Q52 60 66 70Q80 60 95 70Q110 60 124 70Q138 60 154 70Q168 60 184 70Q164 16 95 10Z';
  return item(178, 176, 95, 182, 22, [
    S('defs', {}, S('clipPath', { id }, P(canopy, '#000'))),
    R(92.5, 14, 5, 170, '#8a5a2e', 2), P(canopy, '#e4574f'),
    S('g', { 'clip-path': `url(#${id})` }, P('M95 10Q50 26 36 74H66Q74 30 95 10Z', '#ffffff'), P('M95 10Q140 26 154 74H124Q116 30 95 10Z', '#ffffff')),
    C(95, 9, 5, '#8a5a2e'),
  ]);
}

const beachBall = () => item(44, 44, 22, 44, 17, [C(22, 22, 21, '#ffffff'), P('M22 22L22 1A21 21 0 0 1 40 11Z', '#e4574f'), P('M22 22L40 33A21 21 0 0 1 22 43Z', '#2f87d4'), P('M22 22L4 33A21 21 0 0 1 4 11Z', '#ffcf3a'), C(22, 22, 21, 'none', { stroke: 'rgba(0,0,0,.14)', 'stroke-width': 1.5 }), C(22, 22, 4, '#fff')]);
const towel = () => item(150, 26, 75, 24, 0, [P('M24 0H142L122 26H0Z', '#4ab0cf'), P('M42 0H58L36 26H19ZM84 0H100L79 26H62ZM126 0H138L118 26H104Z', '#ffffff', { opacity: 0.85 })]);

function sandCastle() {
  const c = '#dcae62'; const d = '#b98a43';
  const tower = (x, y, w) => [R(x, y, w, 92 - y, c), P(`M${x - 3} ${y + 2}V${y - 9}h${(w + 6) / 5}v5h${(w + 6) / 5}v-5h${(w + 6) / 5}v5h${(w + 6) / 5}v-5h${(w + 6) / 5}v11Z`, c), R(x + w * 0.7, y, w * 0.3, 92 - y, d, 0, { opacity: 0.35 })];
  return item(130, 92, 65, 92, 58, [R(22, 52, 86, 40, '#e6bb73'), ...tower(8, 44, 28), ...tower(94, 44, 28), ...tower(48, 26, 34),
    P('M54 92V74a11 11 0 0 1 22 0V92Z', '#8f6831'), R(19, 58, 6, 11, '#8f6831', 3), R(105, 58, 6, 11, '#8f6831', 3), L('M65 18V0', '#7a4a2a', 2), P('M66 0L82 6 66 12Z', '#e4574f')]);
}

const boat = () => item(70, 66, 35, 62, 0, [L('M34 4V50', '#7a4a2a', 2.4), P('M37 6Q62 28 60 46H37Z', '#ffffff'), P('M31 12Q14 30 12 46H31Z', '#ffe1dc'), P('M4 50H66Q60 64 50 64H20Q10 64 4 50Z', '#e4574f')]);

// ------------------------------------------------------------------ Herbst

function pumpkin(c1, c2) {
  return item(90, 82, 45, 82, 36, [E(45, 49, 44, 33, c2), E(27, 49, 21, 33, c1), E(63, 49, 21, 33, c1), E(45, 49, 15, 34, c2), E(45, 49, 11, 33, c1),
    L('M31 19Q26 49 31 80M59 19Q64 49 59 80', 'rgba(120,50,0,.28)', 2), P('M40 20Q43 6 52 0L57 5Q50 10 51 20Z', '#5a7a2a'), P('M50 16Q66 4 76 14Q64 14 54 22Z', '#6e9334'),
    P('M14 36Q8 46 13 58', 'none', { stroke: 'rgba(255,255,255,.35)', 'stroke-width': 3, 'stroke-linecap': 'round' })]);
}
const mushroom = (c) => item(44, 46, 22, 46, 10, [P('M16 20Q18 36 14 47H30Q26 36 28 20Z', '#f1e3cd'), P('M1 24Q3 0 22 0Q41 0 43 24Q22 31 1 24Z', c), C(13, 12, 3.4, '#fff', { opacity: 0.9 }), C(27, 8, 3, '#fff', { opacity: 0.9 }), C(33, 18, 2.6, '#fff', { opacity: 0.9 }), C(21, 19, 2.4, '#fff', { opacity: 0.9 })]);
function hedgehog() {
  const spikes = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (0.98 - i * 0.068); const p = (r, b) => `${f2(56 + r * Math.cos(b))} ${f2(50 - r * 0.92 * Math.sin(b))}`; return `M${p(36, a + 0.12)}L${p(50, a)}L${p(36, a - 0.12)}Z`; }).join('');
  return item(106, 56, 52, 57, 40, [P(spikes, '#5a3a24'), P('M14 54Q14 14 54 12Q82 14 86 40L74 56H20Z', '#6e482d'), P('M68 56Q62 30 80 28Q92 32 103 46Q104 54 92 56Z', '#e2b98c'),
    C(103, 46, 3.6, '#2b1c12'), C(86, 40, 2.6, '#2b1c12'), C(72, 32, 5.5, '#c8976a'), E(32, 56, 7, 3.4, '#c8976a'), E(78, 56, 7, 3.4, '#c8976a'), L('M34 28l-4 -6M48 24l-2 -7M44 40l-5 -5M58 36l-3 -6M28 44l-6 -3', '#4a2f1c', 2)]);
}
const fallen = (c) => item(18, 9, 9, 9, 0, [P('M0 6Q6 -2 18 3Q12 11 0 6Z', c), L('M0 6L15 4', 'rgba(0,0,0,.25)', 0.8)]);

// ------------------------------------------------------------------ Weltall

function planet(x, y, r) {
  const id = nextId('pc');
  return G(`translate(${f2(x)} ${f2(y)}) rotate(-16) scale(${f2(r / 50)})`, S('defs', {}, S('clipPath', { id }, C(0, 0, 50))),
    E(0, 0, 92, 20, 'none', { stroke: '#d9b45c', 'stroke-width': 8 }), C(0, 0, 50, '#7aa2ff'),
    S('g', { 'clip-path': `url(#${id})` }, R(-60, -26, 120, 12, '#9bbbff', 0, { opacity: 0.8 }), R(-60, 2, 120, 9, '#5f83e6', 0, { opacity: 0.8 }), R(-60, 25, 120, 14, '#a58bf0', 0, { opacity: 0.6 }), C(-16, -12, 66, 'none', { stroke: '#0b1030', 'stroke-width': 34, opacity: 0.2 })),
    P('M-92 0A92 20 0 0 0 92 0', 'none', { stroke: '#ffd166', 'stroke-width': 8 }));
}
function earth(x, y, r) {
  const id = nextId('ec');
  return G(`translate(${f2(x)} ${f2(y)}) scale(${f2(r / 40)})`, S('defs', {}, S('clipPath', { id }, C(0, 0, 40))), C(0, 0, 46, '#7ec8ff', { opacity: 0.16 }), C(0, 0, 40, '#3f86d8'),
    S('g', { 'clip-path': `url(#${id})` }, P('M-34 -22Q-16 -36 -4 -26Q2 -14 -10 -8Q-8 4 -20 6Q-34 0 -34 -22ZM8 -10Q22 -22 38 -8Q36 14 22 26Q12 18 14 6Q4 0 8 -10ZM-16 18Q-4 12 2 24Q0 36 -10 38Q-20 30 -16 18Z', '#5cb87a'), L('M-30 12Q-10 4 6 10M0 -32Q16 -36 26 -26', '#fff', 5, { opacity: 0.65 }), C(-12, -9, 52, 'none', { stroke: '#081030', 'stroke-width': 26, opacity: 0.28 })));
}
function rocket() {
  return item(100, 186, 50, 188, 40, [
    L('M30 136L8 184M70 136L92 184', '#aeb6d8', 5), L('M0 187H18M82 187H100', '#cfd6f2', 5),
    P('M27 92L4 142 30 132ZM73 92L96 142 70 132Z', '#d1433c'), P('M38 140H62L68 156H32Z', '#7d86ad'),
    P('M50 2C76 28 76 92 69 142H31C24 92 24 28 50 2Z', '#f4f6ff'), P('M50 2C76 28 76 92 69 142H56C62 92 62 30 50 2Z', '#aab4dc', { opacity: 0.45 }),
    P('M50 2C63 15 69 28 71 42H29C31 28 37 15 50 2Z', '#e4574f'), C(50, 70, 14, '#7aa2ff', { stroke: '#c3cbec', 'stroke-width': 4 }), C(45, 65, 4, '#fff', { opacity: 0.7 }), R(28.5, 116, 43, 7, '#e4574f'),
  ]);
}
function astronaut() {
  return item(76, 104, 38, 106, 24, [R(16, 40, 44, 40, '#aeb6d8', 9), L('M22 50L8 66M54 50L68 34', '#f4f6ff', 11), C(8, 66, 6, '#e4574f'), C(68, 34, 6, '#e4574f'),
    L('M30 78V98M46 78V98', '#f4f6ff', 13), R(21, 96, 17, 10, '#7d86ad', 4), R(39, 96, 17, 10, '#7d86ad', 4), R(22, 42, 32, 42, '#f4f6ff', 10), R(29, 56, 18, 12, '#7aa2ff', 3),
    C(38, 24, 22, '#f4f6ff'), E(39, 25, 16, 13, '#26305f'), P('M28 20Q34 14 42 15', 'none', { stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.8 })]);
}
const flag = () => item(50, 86, 3, 88, 5, [R(1, 0, 4, 90, '#cfd6f2', 2), P('M5 3Q18 -3 28 5T50 5V29Q38 35 28 29T5 29Z', '#ff7eb6')]);
const rock = (c1, c2) => item(50, 26, 25, 26, 22, [P('M2 27Q2 10 16 4Q32 -4 44 10Q50 18 48 27Z', c1), P('M28 1Q38 2 44 10Q50 18 48 27H34Q38 14 28 1Z', c2)]);

// ------------------------------------------------------------------ Landschaft

/**
 * Eine leere Landschaft für eine Fläche von W × H Pixeln. foot ist die Höhe der Knopfleiste.
 * Die vorderste Standlinie liegt immer knapp über den Knöpfen, damit sie nichts verdecken.
 */
function landscape(W, H, foot, shadow) {
  const narrow = W < 700;
  const short = H <= 560;
  const front = H - foot - (short ? 2 : 6);
  const depth = short ? 22 : clamp(48, H * 0.095, 130);
  const T = short ? H * 0.3 : (narrow ? Math.min(H * (H < 700 ? 0.16 : 0.2), W * 0.42) : Math.min(H * 0.35, W * 0.27)); // Höhe von „1“ ganz vorn
  const wave = (x) => (0.6 * Math.sin(x * 5.2 + 0.7) + 0.4 * Math.sin(x * 9.1 + 2)) * depth * 0.14;
  const top = (x) => front - depth + wave(x);
  const y = (x, t) => top(x) + (front - top(x)) * t;
  const near = (t) => 0.66 + 0.34 * t;
  const objects = [];
  const line = (fn) => Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${f2((i / 40) * W)} ${f2(fn(i / 40))}`).join('');
  const area = (fn, fill, extra = {}) => P(`${line(fn)}V${H}H0Z`, fill, extra);
  const scene = {
    W, H, T, narrow, short, front, depth, top, y, area,
    /** Stellt einen Gegenstand auf den Boden. size im Verhältnis zum großen Baum, sink: wie tief er einsinkt (Anteil der Höhe). */
    put(it, x, t, size, { flip = false, turn = 0, sink = 0, name = '' } = {}) {
      if (short && x > 0.2 && x < 0.8 && size > 0.3) return; // im Querformat steht dort die Zeit
      const s = (T * size * near(t)) / it.h;
      const left = (flip ? it.w - it.fx : it.fx) * s;
      const px = clamp(left + 4, x * W, W - (it.w * s - left) - 4); // ganz im Bild, nie am Rand abgeschnitten
      const py = y(px / W, t);
      const lift = sink * it.h * s;
      objects.push({ py, el: S('g', { class: 'ts-obj', 'data-x': f2(px), 'data-y': f2(py), 'data-name': name },
        it.rx ? E(px + it.rx * s * 0.18, py, it.rx * s * 1.12, Math.max(1.6, it.rx * s * 0.15), shadow) : null,
        G(`translate(${f2(px)} ${f2(py + lift)}) ${turn ? `rotate(${turn}) ` : ''}scale(${flip ? f2(-s) : f2(s)} ${f2(s)}) translate(${-it.fx} ${-it.fy})`, ...it.kids)) });
    },
    /** Streut kleine Dinge über den Boden, vorn größer als hinten. */
    strew(count, seed, make, size, { from = 0.08, to = 1 } = {}) {
      const rnd = random(seed);
      for (let i = 0; i < count; i += 1) scene.put(make(i), (i + 0.15 + rnd() * 0.7) / count, from + rnd() * (to - from), size * (0.85 + rnd() * 0.3), { flip: rnd() > 0.5 });
    },
    /** Hügel oder Berge hinter dem Boden: rise ist die Höhe über der Bodenlinie, im Verhältnis zur Bodentiefe. */
    hills(rise, amp, freq, phase, fill) { return area((x) => front - depth - depth * (rise + amp * Math.sin(x * freq + phase)), fill); },
    hillY: (rise, amp, freq, phase, x) => front - depth - depth * (rise + amp * Math.sin(x * freq + phase)),
    ground(c1, c2, c3) {
      return [S('g', { class: 'ts-ground' }, area(top, c1)), area((x) => y(x, 0.55) + wave(1.3 - x) * 0.7, c2), area((x) => front + (H - front) * 0.35 + wave(x + 0.4) * 0.6, c3)];
    },
    objects: () => objects.sort((a, b) => a.py - b.py).map((o) => o.el), // hinten zuerst
  };
  return scene;
}

/** Ferne Baumreihe auf einem Hügel. */
function treeLine(sc, hill, count, seed, build) {
  const rnd = random(seed);
  return Array.from({ length: count }, (_, i) => {
    const x = 0.03 + 0.94 * ((i + rnd() * 0.8) / count); // nicht am Rand angeschnitten
    if (sc.short && x > 0.2 && x < 0.8) return null; // im Querformat steht dort die Zeit
    return build(x * sc.W, sc.hillY(...hill, x) + 3, sc.T * (0.13 + rnd() * 0.07), i);
  });
}
const farFir = (c) => (x, y, s) => P(`M${f2(x)} ${f2(y - s)}l${f2(s * 0.2)} ${f2(s * 0.4)}h${f2(-s * 0.08)}l${f2(s * 0.2)} ${f2(s * 0.6)}h${f2(-s * 0.64)}l${f2(s * 0.2)} ${f2(-s * 0.6)}h${f2(-s * 0.08)}Z`, c);
const farRound = (colors, trunk) => (x, y, s, i) => S('g', {}, R(x - s * 0.05, y - s * 0.4, s * 0.1, s * 0.42, trunk), E(x, y - s * 0.62, s * 0.34, s * 0.38, colors[i % colors.length]));

const GRASS = ['#6fb87a', '#82c78c'];
const SCENES = {
  christmas(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(70,105,140,.32)');
    const n = sc.narrow;
    const far = [0.55, 0.22, 7, 0.4];
    sc.put(cottage(), n ? 0.79 : 0.83, 0.08, n ? 0.58 : 0.6, { name: 'haus' });
    sc.put(snowFir(), n ? 0.52 : 0.71, 0.03, n ? 0.44 : 0.5);
    if (!n) sc.put(snowFir(), 0.97, 0.12, 0.72);
    if (!n) sc.put(snowFir(), 0.235, 0.1, 0.62);
    sc.put(xmasTree(), n ? 0.19 : 0.11, 0.72, 1, { name: 'baum' });
    sc.put(gift(64, 46, '#5b8fd6', '#7ea8e8', '#ffd166'), n ? 0.4 : 0.185, 0.84, 0.17);
    sc.put(gift(50, 58, '#e4574f', '#ef6f68', '#ffd166'), n ? 0.31 : 0.15, 0.98, 0.21);
    if (!n) sc.put(gift(74, 38, '#34a06a', '#47b87c', '#fff4d6'), 0.045, 1, 0.14);
    sc.put(gift(60, 50, '#8a63c9', '#a37fdc', '#fff4d6'), n ? 0.7 : 0.9, 0.88, 0.18);
    sc.put(gift(70, 40, '#e4574f', '#ef6f68', '#fff4d6'), n ? 0.84 : 0.945, 1, 0.15);
    return [C(W * (n ? 0.8 : 0.86), H * (n ? 0.115 : 0.17), n ? 20 : clamp(26, H * 0.045, 50), '#fdf3cf', { opacity: 0.92 }),
      sc.hills(0.95, 0.3, 5, 2.4, '#1c4c3d'), sc.hills(...far, '#2f6555'), ...treeLine(sc, far, n ? 9 : 22, 5, farFir('#123f31')),
      ...sc.ground('#eef4fb', '#dde9f5', '#c9dbee'), ...sc.objects()];
  },
  winter(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(70,110,160,.3)');
    const n = sc.narrow;
    const far = [0.5, 0.2, 6, 1];
    sc.put(snowFir(), n ? 0.15 : 0.075, 0.42, 1);
    sc.put(snowFir(), n ? 0.4 : 0.175, 0.12, 0.76);
    if (!n) sc.put(snowFir(), 0.255, 0.03, 0.52);
    if (!n) sc.put(snowFir(), 0.75, 0.03, 0.5);
    sc.put(snowFir(), n ? 0.94 : 0.965, 0.1, 0.84);
    sc.put(snowman(), n ? 0.74 : 0.875, 0.85, n ? 0.6 : 0.56, { name: 'schneemann' });
    sc.put(sled(), n ? 0.37 : 0.185, 0.96, 0.12, { name: 'schlitten' });
    return [P(`M0 ${f2(sc.front - sc.depth * 1.3)}L${f2(W * 0.14)} ${f2(sc.front - sc.depth * 2.7)}L${f2(W * 0.3)} ${f2(sc.front - sc.depth * 1.5)}L${f2(W * 0.44)} ${f2(sc.front - sc.depth * 2.2)}L${f2(W * 0.62)} ${f2(sc.front - sc.depth * 1.4)}L${f2(W * 0.82)} ${f2(sc.front - sc.depth * 2.9)}L${W} ${f2(sc.front - sc.depth * 1.7)}V${H}H0Z`, '#bdd3ea', { opacity: 0.75 }),
      sc.hills(...far, '#d4e3f3'), ...treeLine(sc, far, n ? 9 : 24, 9, farFir('#86a9c4')),
      ...sc.ground('#ffffff', '#ecf3fb', '#d6e4f3'), ...sc.objects()];
  },
  easter(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(50,100,60,.28)');
    const n = sc.narrow;
    const far = [0.35, 0.2, 5, 0.5];
    const eggs = [['#b48ae6', '#ffd6ec', 'zig'], ['#ffc94d', '#ffffff', 'dots'], ['#7db8ee', '#fff7c2', 'stripe'], ['#f48fb1', '#ffffff', 'dots']];
    const colors = ['#f4a0bc', '#ffd166', '#b48ae6'];
    if (!n) { sc.put(fence(), 0.24, 0.06, 0.17); sc.put(fence(), 0.76, 0.06, 0.17); }
    sc.put(blossomTree(), n ? 0.12 : 0.065, 0.12, n ? 0.95 : 1, { name: 'baum' });
    sc.put(basket(), n ? 0.33 : 0.165, 0.84, 0.36, { sink: 0.02, name: 'korb' });
    sc.put(bunny(), n ? 0.82 : 0.9, 0.82, 0.58, { name: 'hase' });
    (n ? [[0.57, 0.95], [0.66, 0.5]] : [[0.255, 0.97], [0.29, 0.6], [0.8, 0.95], [0.745, 0.5]]).forEach(([x, t], i) => {
      sc.put(egg(...eggs[i]), x, t, 0.12, { turn: i % 2 ? 14 : -12, sink: 0.08, name: 'ei' });
      sc.put(tuft(...GRASS), x - 0.008, Math.min(1, t + 0.05), 0.05);
    });
    sc.strew(n ? 7 : 14, 21, (i) => (i % 3 ? tulip(colors[i % 3]) : daisy()), 0.13);
    sc.strew(n ? 10 : 26, 8, () => tuft(...GRASS), 0.05);
    return [cloud(W * 0.1, H * 0.09, n ? 70 : 130), cloud(W * 0.74, H * 0.14, n ? 54 : 96, 0.8),
      sc.hills(0.8, 0.3, 4.2, 2.6, '#dbf0dc'), sc.hills(...far, '#c8e8cc'), ...treeLine(sc, far, n ? 6 : 13, 13, farRound(['#a9d8b0', '#b6dfb8', '#f3cfdc'], '#a58d78')),
      ...sc.ground('#b2dfb6', '#9fd5a6', '#8bc894'), ...sc.objects()];
  },
  spring(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(50,100,60,.26)');
    const n = sc.narrow;
    const far = [0.35, 0.2, 5.4, 2];
    const kinds = [() => tulip('#ee86a8'), daisy, lilac, () => tulip('#ffc94d'), daisy, () => tulip('#73b9e8')];
    sc.put(blossomTree(), n ? 0.17 : 0.09, 0.25, 1, { name: 'baum' });
    sc.put(blossomTree(), n ? 0.86 : 0.93, 0.08, n ? 0.74 : 0.78, { flip: true, name: 'baum' });
    if (!n) sc.put(blossomTree(), 0.8, 0.02, 0.52);
    // vorn große Blumen an den Seiten, dahinter immer kleinere
    (n ? [0.05, 0.13, 0.21, 0.3, 0.7, 0.78, 0.87, 0.95] : [0.02, 0.05, 0.085, 0.125, 0.16, 0.2, 0.24, 0.77, 0.81, 0.845, 0.88, 0.915, 0.95, 0.98]).forEach((x, i) => sc.put(kinds[i % 6](), x, i % 2 ? 0.98 : 0.74, 0.22 + (i % 3) * 0.02));
    sc.strew(n ? 12 : 26, 17, (i) => kinds[i % 6](), 0.12, { from: 0.08, to: 0.6 });
    sc.strew(n ? 10 : 28, 6, () => tuft(...GRASS), 0.05);
    return [cloud(W * 0.08, H * 0.1, n ? 76 : 150), cloud(W * 0.7, H * 0.08, n ? 60 : 110, 0.85), sc.hills(0.8, 0.3, 4.4, 0.6, '#d9f0d6'), sc.hills(...far, '#c6e8c4'),
      ...treeLine(sc, far, n ? 6 : 14, 31, farRound(['#a5d6a8', '#f4cad9', '#b5deb2'], '#a58d78')), ...sc.ground('#b0dfb2', '#9cd4a2', '#88c790'), ...sc.objects()];
  },
  summer(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(140,95,35,.3)');
    const n = sc.narrow;
    const sea = sc.front - sc.depth * 1.75; // Horizont: waagerecht und hinter dem Strand
    const seaH = sc.top(0.5) - sea;
    sc.put(palm(), n ? 0.17 : 0.095, 0.45, 1, { name: 'palme' });
    sc.put(umbrella(), n ? 0.78 : 0.87, 0.5, n ? 0.62 : 0.6, { turn: 6, sink: 0.02, name: 'schirm' });
    sc.put(towel(), n ? 0.76 : 0.885, 0.88, 0.055, { flip: true });
    sc.put(sandCastle(), n ? 0.38 : 0.205, 0.86, 0.2, { name: 'sandburg' });
    sc.put(beachBall(), n ? 0.56 : 0.785, 0.95, 0.1, { name: 'ball' });
    const b = boat(); const bs = (sc.T * 0.2) / b.h;
    const foam = Array.from({ length: n ? 5 : 11 }, (_, i) => { const x = ((i + 0.3 + (i % 3) * 0.2) / (n ? 5 : 11)) * W; const y = sea + seaH * (0.22 + (i % 4) * 0.17); return L(`M${f2(x)} ${f2(y)}q8 -4 16 0t16 0`, '#ffffff', 1.8, { opacity: 0.55 }); });
    return [sunArt(W - (n ? 48 : (sc.short ? 130 : clamp(90, W * 0.09, 150))), n ? H * 0.125 : H * 0.17, n ? 32 : clamp(44, H * 0.08, 84)), cloud(W * 0.08, H * 0.1, n ? 70 : 140), cloud(W * 0.62, H * 0.07, n ? 46 : 96, 0.85),
      R(0, sea, W, H - sea, '#56bcdc'), R(0, sea + seaH * 0.4, W, H - sea, '#3aabcf'),
      G(`translate(${f2(W * (n ? 0.5 : (sc.short ? 0.2 : 0.735)))} ${f2(sea + seaH * 0.3)}) scale(${f2(bs)}) translate(-35 -62)`, ...b.kids),
      S('g', { class: 'ts-foam' }, ...foam), sc.area((x) => sc.top(x) - 5, '#ffffff', { opacity: 0.75 }), ...sc.ground('#f3dba6', '#eccf92', '#e2c07c'), ...sc.objects()];
  },
  autumn(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(70,35,10,.32)');
    const n = sc.narrow;
    const far = [0.4, 0.2, 5, 1.5];
    const leaves = ['#c4601f', '#dea02b', '#b23a3a', '#e8b83a'];
    sc.put(autumnTree(), n ? 0.82 : 0.9, 0.4, 1, { name: 'baum' });
    sc.put(autumnTree(), n ? 0.12 : 0.06, 0.05, 0.66, { flip: true, name: 'baum' });
    if (!n) sc.put(autumnTree(), 0.2, 0.02, 0.48);
    sc.put(pumpkin('#f08a24', '#dc6f17'), n ? 0.14 : 0.075, 0.8, 0.23, { name: 'kuerbis' });
    sc.put(pumpkin('#f29a35', '#e07d1e'), n ? 0.31 : 0.14, 0.97, 0.18, { name: 'kuerbis' });
    sc.put(pumpkin('#e8741a', '#cf5f0e'), n ? 0.29 : 0.135, 0.5, 0.15, { name: 'kuerbis' });
    sc.put(mushroom('#b23a3a'), n ? 0.7 : 0.835, 0.78, 0.09, { name: 'pilz' });
    sc.put(mushroom('#c4501f'), n ? 0.75 : 0.853, 0.92, 0.065, { name: 'pilz' });
    sc.put(hedgehog(), n ? 0.52 : 0.215, 0.9, 0.095, { name: 'igel' });
    sc.strew(n ? 16 : 40, 12, (i) => fallen(leaves[i % 4]), 0.022, { from: 0.2 });
    return [sc.hills(0.85, 0.3, 4.4, 3, '#efc48e'), sc.hills(...far, '#dda565'), ...treeLine(sc, far, n ? 7 : 15, 23, farRound(['#d08a3e', '#c8703a', '#e0a84a'], '#8f6440')),
      ...sc.ground('#bd8238', '#a86f2e', '#8d5a26'), ...sc.objects()];
  },
  space(W, H, foot) {
    const sc = landscape(W, H, foot, 'rgba(20,18,50,.42)');
    const n = sc.narrow;
    const rnd = random(77);
    const stars = Array.from({ length: n ? 45 : 90 }, (_, i) => { const r = 0.6 + rnd() * rnd() * 2; return C(f2(rnd() * W), f2(rnd() * (sc.front - sc.depth)), f2(r), '#ffffff', i % 4 ? { opacity: f2(0.35 + rnd() * 0.6) } : lit(f2(-rnd() * 3))); });
    const crater = (x, t, w) => { const y = sc.y(x, t); return [E(x * W, y, sc.T * w, sc.T * w * 0.2, '#8780ad'), E(x * W, y + sc.T * w * 0.05, sc.T * w * 0.86, sc.T * w * 0.14, '#a49dc8')]; };
    const pr = n ? 20 : clamp(30, H * 0.055, 60);
    sc.put(rocket(), n ? 0.2 : 0.115, 0.6, 0.95, { name: 'rakete' });
    sc.put(astronaut(), n ? 0.7 : 0.86, 0.85, 0.34, { name: 'astronaut' });
    sc.put(flag(), n ? 0.83 : 0.91, 0.7, 0.36, { name: 'fahne' });
    sc.put(rock('#8f88b5', '#756e9c'), n ? 0.44 : 0.22, 0.9, 0.08);
    sc.put(rock('#9a93bf', '#7f78a6'), n ? 0.95 : 0.975, 0.35, 0.11);
    sc.put(rock('#8f88b5', '#756e9c'), n ? 0.5 : 0.765, 0.2, 0.06);
    return [...stars, planet(W - (n ? 52 : pr * 2.6 + (sc.short ? 60 : 0)), n ? H * 0.135 : H * 0.2, pr), earth(n ? 34 : W * 0.1, n ? H * 0.115 : H * 0.2, n ? 14 : pr * 0.62),
      sc.hills(0.42, 0.24, 8, 1.1, '#6a6394'), ...sc.ground('#b5aed6', '#a69fca', '#918ab8'),
      ...(n ? [[0.45, 0.45, 0.1], [0.88, 0.95, 0.08]] : [[0.3, 0.5, 0.13], [0.5, 0.35, 0.09], [0.68, 0.7, 0.14], [0.04, 0.95, 0.09], [0.93, 1, 0.08]]).flatMap((c) => crater(...c)), ...sc.objects()];
  },
};

/** Was sich vor der Landschaft bewegt: Schnee, Blätter, Schmetterlinge, Lichterkette. */
function extras(key) {
  switch (key) {
    case 'christmas': return [lightString(['#ff6b6b', '#ffd166', '#7ec8ff', '#9be37a']), fallers(34, dot, { seed: 7, cls: 'ts-snow', min: 3, max: 9 })];
    case 'winter': return [fallers(26, flake, { seed: 11, cls: 'ts-snow big', min: 7, max: 17 })];
    case 'autumn': return [fallers(12, leaf, { seed: 5, cls: 'ts-leaves', min: 9, max: 17 })];
    case 'spring': return [fallers(12, petal, { seed: 4, cls: 'ts-petals', min: 7, max: 12 }),
      fly(butterfly('#f4a0bc', '#fbc9d9'), { top: '72%', dur: 38, delay: -7, size: 22, y: 16 }), fly(butterfly('#f0b92e', '#fbe08a'), { top: '77%', dur: 47, delay: -38, size: 18, y: 12 })];
    case 'easter': return [fly(butterfly('#f48fb1', '#fbc4d8'), { top: '72%', dur: 36, delay: -9, size: 22, y: 16 }), fly(butterfly('#7db8ee', '#b9dbf8'), { top: '77%', dur: 45, delay: -34, size: 18, y: 12 })];
    case 'space': return [h('div', { class: 'ts-shoot', 'aria-hidden': 'true' })];
    default: return [];
  }
}

/** Baut die Landschaft eines Themes in die Bühne ein. Rückgabe: { stop } oder null (Theme ohne Landschaft). */
export function decoration(key, stage) {
  const paint = SCENES[key];
  if (!paint) return null;
  const layer = h('div', { class: 'ts-scene ts-deco', 'aria-hidden': 'true' });
  if (key === 'space') stage.append(h('div', { class: 'ts-nebula', 'aria-hidden': 'true' }));
  stage.append(layer, ...extras(key));
  let last = '';
  const draw = () => {
    const W = Math.round(stage.clientWidth);
    const H = Math.round(stage.clientHeight);
    const footer = stage.querySelector('.sheet-footer');
    const foot = footer ? footer.offsetHeight : 84;
    if (!W || !H || last === `${W}/${H}/${foot}`) return;
    last = `${W}/${H}/${foot}`;
    layer.replaceChildren(S('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true', focusable: 'false' }, ...paint(W, H, foot)));
  };
  const watch = new ResizeObserver(draw);
  watch.observe(stage);
  const footer = stage.querySelector('.sheet-footer');
  if (footer) watch.observe(footer);
  return { stop() { watch.disconnect(); } };
}
