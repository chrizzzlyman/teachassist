// Klassenübersicht: reine Verwaltung der Klassen, unabhängig von Kopfnoten und anderen Bereichen.
// Ein Tipp auf eine Klasse öffnet "Verwalten" (Name, Kinder, Löschen).

import { h, clear, parseNames, suggestPeriod, plural } from '../util.js';
import { listClasses, createClass, setActiveClass } from '../state.js';
import { requestPersistence } from '../db.js';
import { icon, openSheet, field, errorText, sameRoute } from '../ui.js';

export async function renderClasses(app, isCurrent = sameRoute()) {
  const classes = await listClasses();
  if (!isCurrent()) return;
  clear(app);
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Klassen'), h('span', { class: 'subtitle' }, 'Anlegen und verwalten')),
      classes.length ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Klasse anlegen', onclick: () => openNewClassSheet() }, icon('plus')) : null,
    ),
    h('main', { class: 'page' },
      classes.length ? classList(classes) : emptyState(),
      classes.length
        ? h('button', { class: 'btn primary big', type: 'button', onclick: () => openNewClassSheet() }, icon('plus', 20), 'Klasse anlegen')
        : null,
    ),
  );
}

function classList(classes) {
  return h('ul', { class: 'class-list' },
    classes.map((c) =>
      h('li', {},
        h('a', { class: 'class-card', href: `#/c/${c.id}/verwalten` },
          h('span', { class: 'class-name' }, c.name),
          h('span', { class: 'class-meta' }, plural(c.studentCount, 'Kind', 'Kinder')),
        ),
      ),
    ),
  );
}

/** Hinweis ohne Klassen. onCreated(id): was nach dem Anlegen passiert (sonst öffnet sich "Verwalten"). */
export function emptyState({ onCreated = null } = {}) {
  return h('section', { class: 'empty' },
    h('div', { class: 'empty-mark', 'aria-hidden': 'true' }, icon('users', 48)),
    h('h2', {}, 'Noch keine Klasse'),
    h('p', {}, 'Lege eine Klasse an und trage die Namen der Kinder ein. Danach steht sie in allen Bereichen bereit.'),
    h('button', { class: 'btn primary big', type: 'button', onclick: () => openNewClassSheet({ onCreated }) }, icon('plus', 20), 'Erste Klasse anlegen'),
  );
}

export function openNewClassSheet({ onCreated = null } = {}) {
  const sh = openSheet({ title: 'Klasse anlegen' });
  const name = h('input', { type: 'text', placeholder: 'z. B. 7b Deutsch', autocomplete: 'off', maxLength: 60 });
  const names = h('textarea', { rows: 8, placeholder: 'Anna Müller\nBen Schmidt\nCem Yilmaz', spellcheck: false, autocomplete: 'off' });
  const count = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Noch keine Namen.');
  const err = h('div');

  names.addEventListener('input', () => {
    const list = parseNames(names.value);
    const seen = new Set();
    const dupes = new Set();
    for (const n of list) {
      const k = n.toLocaleLowerCase('de');
      if (seen.has(k)) dupes.add(n);
      seen.add(k);
    }
    count.textContent = list.length
      ? `${plural(list.length, 'Kind', 'Kinder')} erkannt.${dupes.size ? ` Doppelt: ${[...dupes].join(', ')}. Unterscheide gleiche Namen z. B. mit dem Anfangsbuchstaben des Nachnamens.` : ''}`
      : 'Noch keine Namen.';
  });

  sh.body.append(
    field('Name der Klasse', name),
    field('Namen der Kinder', names, 'Ein Name pro Zeile. Du kannst eine Liste aus einer Tabelle einfügen. Vornamen oder Kürzel genügen.'),
    count,
    err,
  );

  const save = async () => {
    err.replaceChildren();
    const list = parseNames(names.value);
    if (!name.value.trim()) return fail('Gib der Klasse einen Namen.', name);
    if (!list.length) return fail('Trage mindestens einen Namen ein.', names);
    try {
      // Das laufende Halbjahr als erster Zeitraum: änderbar in Kopfnoten und Hausaufgaben
      const id = await createClass({ name: name.value, names: list, period: suggestPeriod() });
      await setActiveClass(id); // die neue Klasse ist im Startmenü gewählt
      requestPersistence();
      sh.close();
      if (onCreated) onCreated(id);
      else location.hash = `#/c/${id}/verwalten`;
    } catch (e) {
      err.append(errorText(`Speichern fehlgeschlagen: ${e.message}`));
    }
  };
  const fail = (msg, el) => {
    err.append(errorText(msg));
    el.focus();
  };

  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
    h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Klasse anlegen'),
  );
  name.focus({ preventScroll: true }); // sofort, damit später Eingetipptes nicht den Fokus verliert
  return sh;
}
