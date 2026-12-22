// QR-Code: einen Link einfügen und als Code zeigen, den die Kinder mit ihren Geräten einscannen.
// Der Link wird nicht gespeichert. Er bleibt nur stehen, bis die App geschlossen wird.

import { h, svg, clear } from '../util.js';
import { icon, openSheet } from '../ui.js';
import { parseLink, qrMatrix, qrPath, QUIET, DENSE_FROM } from '../qr.js';

let lastInput = '';

function qrImage(matrix) {
  const side = matrix.size + 2 * QUIET;
  return svg('svg', { class: 'qr-svg', viewBox: `0 0 ${side} ${side}`, role: 'img', 'aria-label': 'QR-Code zum Link', 'shape-rendering': 'crispEdges' },
    svg('rect', { width: side, height: side, fill: '#fff' }),
    svg('path', { d: qrPath(matrix), fill: '#000' }));
}

/** Großer Code für die Klasse, immer schwarz auf weiß (auch im Dunkelmodus). */
export function openQrStage(url) {
  const sh = openSheet({ title: 'Code einscannen', size: 'stage qr-sheet' });
  sh.el.parentElement.classList.add('stage-overlay', 'qr-overlay');
  sh.body.append(h('div', { class: 'qr-stage' }, qrImage(qrMatrix(url)), h('p', { class: 'qr-stage-url' }, url)));
  return sh;
}

export function renderQr(app) {
  clear(app);
  const input = h('input', {
    type: 'text', id: 'qr-link', inputmode: 'url', enterkeyhint: 'done', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    placeholder: 'www.beispiel.de', value: lastInput,
  });
  const wipe = h('button', { class: 'icon-btn', type: 'button', id: 'qr-clear', 'aria-label': 'Link löschen', onclick: () => { input.value = ''; draw(); input.focus(); } }, icon('close', 20));
  const message = h('p', { class: 'hint qr-msg', role: 'status', id: 'qr-msg' });
  const out = h('section', { class: 'card-block qr-out', 'aria-label': 'QR-Code' });

  function draw() {
    lastInput = input.value;
    wipe.hidden = !input.value;
    const link = parseLink(input.value);
    clear(out);
    out.hidden = !link.url;
    message.textContent = link.error || (link.empty ? 'Der QR-Code erscheint, sobald ein Link in der Zeile steht.' : '');
    message.hidden = !message.textContent;
    if (!link.url) return;
    const matrix = qrMatrix(link.url);
    const show = () => openQrStage(link.url);
    out.append(
      h('button', { class: 'qr-preview', type: 'button', 'aria-label': 'QR-Code groß zeigen', onclick: show }, qrImage(matrix)),
      h('div', { class: 'qr-side' },
        h('p', { class: 'qr-url', id: 'qr-url' }, link.url),
        matrix.size >= DENSE_FROM ? h('p', { class: 'hint', id: 'qr-dense' }, 'Der Link ist lang, dadurch ist der Code sehr fein. Zeige ihn groß oder nimm einen kürzeren Link.') : null,
        h('button', { class: 'btn primary', type: 'button', id: 'qr-show', onclick: show }, icon('qr', 20), 'Groß zeigen')));
  }

  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  // Nach dem Einfügen die Bildschirmtastatur schließen, damit der Code zu sehen ist.
  input.addEventListener('paste', () => setTimeout(() => { if (parseLink(input.value).url) input.blur(); }, 0));

  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('h1', { class: 'title' }, 'QR-Code')),
    h('main', { class: 'page qr-page' },
      h('section', { class: 'card-block', 'aria-label': 'Link' },
        h('div', { class: 'field' }, h('label', { for: 'qr-link' }, 'Link'), h('div', { class: 'qr-line' }, input, wipe)),
        message),
      out));
  draw();
}
