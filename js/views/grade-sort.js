// Fenster: Namen in der Notenübersicht sortieren, Kinder als Junge oder Mädchen zuordnen.

import { h, clear } from '../util.js';
import { icon, openSheet, errorText } from '../ui.js';
import { listClasses, setGender, sortStudents } from '../state.js';
import { getGradeSort, setGradeSort } from '../grade-prefs.js';
import { GROUPS, ORDERS, GENDERS } from '../grade-sort.js';
import * as db from '../db.js';

/** Die beiden Auswahlleisten. onChange(sort) läuft nach dem Speichern. */
export function sortControls(sort, onChange = () => {}) {
  const cur = { ...sort };
  const err = h('div');
  const bar = (name, label, options) => {
    const box = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
    const buttons = options.map((o) => h('button', {
      class: 'seg', type: 'button', id: `sort-${name}-${o.key}`, 'aria-pressed': String(cur[name] === o.key),
      onclick: async () => {
        const before = cur[name];
        cur[name] = o.key;
        paint();
        err.replaceChildren();
        try {
          await setGradeSort(cur);
          onChange({ ...cur });
        } catch (e) {
          cur[name] = before;
          paint();
          err.replaceChildren(errorText(`Nicht gespeichert: ${e.message}`));
        }
      },
    }, o.label));
    const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(cur[name] === options[i].key)));
    box.append(...buttons);
    return h('div', { class: 'field' }, h('span', { class: 'label' }, label), box);
  };
  return h('div', { class: 'sort-controls' },
    bar('group', 'Jungen und Mädchen', GROUPS),
    bar('by', 'Reihenfolge der Namen', ORDERS),
    h('p', { class: 'hint' }, 'Beides lässt sich kombinieren und gilt für die Noten aller Klassen. Als Nachname zählt das letzte Wort, bei „Müller, Anna“ der Teil vor dem Komma.'),
    err);
}

/** Von der Einstellungsseite aus: Auswahl und die Zuordnung für jede Klasse. */
export async function openSortSheet({ onClose = null } = {}) {
  const [sort, classes] = await Promise.all([getGradeSort(), listClasses()]);
  const sh = openSheet({ title: 'Namen sortieren', subtitle: 'Reihenfolge in der Notenübersicht', onClose });
  sh.body.append(sortControls(sort));
  const withKids = classes.filter((c) => c.studentCount);
  if (withKids.length) {
    sh.body.append(h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Jungen und Mädchen zuordnen'),
      h('div', { class: 'card-actions' }, withKids.map((c) => h('button', { class: 'btn', type: 'button', 'data-class': c.id, onclick: () => openGenderSheet({ classId: c.id, className: c.name }) }, icon('users', 18), c.name)))));
  }
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
}

/** Je Kind: Junge oder Mädchen. Ein zweiter Tipp nimmt die Zuordnung zurück. */
export async function openGenderSheet({ classId, className, onClose = null }) {
  const kids = sortStudents(await db.getAllBy('students', 'classId', classId));
  const sh = openSheet({ title: 'Jungen und Mädchen', subtitle: className, onClose });
  const err = h('div');
  const status = h('p', { class: 'hint', id: 'gender-open', 'aria-live': 'polite' });
  const paintStatus = () => {
    const open = kids.filter((k) => !k.gender).length;
    status.textContent = open ? `${open} von ${kids.length} noch ohne Zuordnung.` : 'Alle Kinder sind zugeordnet.';
  };
  const rows = kids.map((kid) => {
    const pick = h('div', { class: 'gender-pick', role: 'group', 'aria-label': `Zuordnung von ${kid.name}` });
    const paint = () => {
      clear(pick);
      for (const g of GENDERS) {
        pick.append(h('button', {
          class: 'gender-btn', type: 'button', 'data-s': kid.id, 'data-g': g.key, 'aria-pressed': String(kid.gender === g.key), 'aria-label': `${kid.name}: ${g.label}`,
          onclick: async () => {
            const before = kid.gender;
            const next = before === g.key ? '' : g.key;
            const show = (v) => {
              if (v) kid.gender = v; else delete kid.gender;
              paint();
              paintStatus();
              pick.querySelector(`[data-g="${g.key}"]`).focus({ preventScroll: true });
            };
            show(next);
            err.replaceChildren();
            try {
              await setGender(kid.id, next);
            } catch (e) {
              show(before);
              err.replaceChildren(errorText(`Nicht gespeichert: ${e.message}`));
            }
          },
        }, g.label));
      }
    };
    paint();
    return h('li', { class: 'strength-row' }, h('span', { class: 'strength-name' }, kid.name), pick);
  });
  paintStatus();
  sh.body.append(status, err, h('ul', { class: 'strength-list' }, rows),
    h('p', { class: 'hint' }, 'Die Angabe dient nur zum Sortieren. Sie bleibt auf diesem Gerät und in deiner Sicherung.'));
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
}
