// Fenster "Kacheln im Startmenü": einzelne Kacheln aus- und wieder einblenden.

import { h, clear } from '../util.js';
import { openSheet, errorText, icon } from '../ui.js';
import { TILES, getHiddenTiles, setHiddenTiles } from '../tiles.js';

export async function openTilesSheet({ onClose = null } = {}) {
  const hidden = await getHiddenTiles();
  const sh = openSheet({ title: 'Kacheln im Startmenü', size: 'wide', onClose });
  const err = h('div');
  const lists = h('div', { class: 'tile-lists' });
  let queue = Promise.resolve(); // schnelle Tipps nacheinander speichern

  const save = () => {
    err.replaceChildren();
    const keys = [...hidden];
    queue = queue.then(() => setHiddenTiles(keys)).catch((e) => { err.append(errorText(`Nicht gespeichert: ${e.message}`)); });
    showAll.disabled = hidden.size === 0;
  };

  const row = (t) => {
    const box = h('input', { type: 'checkbox', class: 'toggle', id: `tile-${t.key}`, role: 'switch', checked: !hidden.has(t.key) });
    box.addEventListener('change', () => {
      if (box.checked) hidden.delete(t.key);
      else hidden.add(t.key);
      save();
    });
    return h('label', { class: `tile-row a-${t.area}`, for: box.id },
      h('span', { class: 'set-ico', 'aria-hidden': 'true' }, icon(t.icon, 22)),
      h('strong', {}, t.title), box);
  };
  const draw = () => {
    clear(lists);
    for (const [title, cls] of [['Für die gewählte Klasse', true], ['Für alle Klassen', false]]) {
      lists.append(h('section', { class: 'tile-list', 'aria-label': title },
        h('h3', { class: 'sheet-section' }, title),
        TILES.filter((t) => !t.fixed && !!t.cls === cls).map(row)));
    }
  };
  const showAll = h('button', { class: 'btn', id: 'tiles-all', type: 'button', onclick: () => { hidden.clear(); save(); draw(); } }, 'Alle einblenden');
  showAll.disabled = hidden.size === 0;

  draw();
  sh.body.append(
    h('p', { class: 'hint' }, 'Ausgeblendete Bereiche verschwinden nur aus dem Startmenü. Alles, was du dort eingetragen hast, bleibt gespeichert, und Erinnerungen kommen weiterhin.'),
    lists, err);
  sh.setActions(showAll, h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
  return sh;
}
