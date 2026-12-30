// Reihenfolge der Namen in der Notenübersicht (reine Funktionen, ohne Oberfläche und ohne Speicher).
//
// Zwei Einstellungen, frei kombinierbar:
//   group: gemischt, Jungen zuerst oder Mädchen zuerst
//   by:    wie in der Klassenliste, nach Vorname oder nach Nachname
// Ob ein Kind Junge oder Mädchen ist, steht als `gender` beim Kind und wird nur von Hand gesetzt, nie aus dem Namen geraten.

import { collator } from './util.js';

export const GROUPS = [
  { key: 'none', label: 'Gemischt' },
  { key: 'boys', label: 'Jungen zuerst' },
  { key: 'girls', label: 'Mädchen zuerst' },
];
export const ORDERS = [
  { key: 'list', label: 'Klassenliste' },
  { key: 'first', label: 'Vorname' },
  { key: 'last', label: 'Nachname' },
];
export const DEFAULT_SORT = { group: 'none', by: 'list' };
export const GENDERS = [{ key: 'boy', label: 'Junge' }, { key: 'girl', label: 'Mädchen' }];

const has = (list, key) => list.some((x) => x.key === key);
export const isGender = (g) => has(GENDERS, g);

export function cleanSort(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { group: has(GROUPS, r.group) ? r.group : 'none', by: has(ORDERS, r.by) ? r.by : 'list' };
}

/** "Anna Maria Müller" und "Müller, Anna Maria" -> { first: "Anna Maria", last: "Müller" }. Nachname ist sonst das letzte Wort. */
export function nameParts(name) {
  const s = String(name || '').replace(/\s+/g, ' ').trim();
  const comma = s.indexOf(',');
  if (comma >= 0) {
    const last = s.slice(0, comma).trim();
    const first = s.slice(comma + 1).trim();
    return { first: first || last, last: last || first };
  }
  const cut = s.lastIndexOf(' ');
  return cut < 0 ? { first: s, last: s } : { first: s.slice(0, cut), last: s.slice(cut + 1) };
}

/** Sortierte Kopie. Kinder ohne Zuordnung stehen beim Gruppieren am Ende. */
export function sortForGrades(students, sort) {
  const { group, by } = cleanSort(sort);
  const rank = (s) => {
    if (group === 'none') return 0;
    if (!isGender(s.gender)) return 2;
    return (s.gender === 'boy') === (group === 'boys') ? 0 : 1;
  };
  const rows = students.map((s) => ({ s, rank: rank(s), ...nameParts(s.name) }));
  const listOrder = (a, b) => (a.s.order ?? 0) - (b.s.order ?? 0) || collator.compare(a.s.name, b.s.name);
  const byName = {
    list: () => 0,
    first: (a, b) => collator.compare(a.first, b.first) || collator.compare(a.last, b.last),
    last: (a, b) => collator.compare(a.last, b.last) || collator.compare(a.first, b.first),
  }[by];
  return rows.sort((a, b) => a.rank - b.rank || byName(a, b) || listOrder(a, b)).map((r) => r.s);
}

/** Überschrift über den Kindern einer Gruppe. */
export const groupTitle = (student) => ({ boy: 'Jungen', girl: 'Mädchen' }[student.gender] || 'Ohne Zuordnung');

/** Kurztext für die Einstellungen, z. B. "Mädchen zuerst, nach Nachname". */
export function sortText(sort) {
  const { group, by } = cleanSort(sort);
  const order = by === 'list' ? 'wie in der Klassenliste' : `nach ${by === 'first' ? 'Vorname' : 'Nachname'}`;
  return group === 'none' ? order[0].toUpperCase() + order.slice(1) : `${GROUPS.find((g) => g.key === group).label}, ${order}`;
}
