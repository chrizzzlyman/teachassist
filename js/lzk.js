// Abgabelisten: Lernzielkontrollen (LZK), Elternbriefe, Unterschriften, Geld und alles andere, was eingesammelt wird.
//
// Eine Liste gehört zu einer Klasse: { id, classId, kind, title, date, createdAt, handed }
// kind = Kategorie aus KINDS. Listen aus Versionen bis 2.5 haben keine, sie waren alle für Lernzielkontrollen.
// handed = { [studentId]: Zeitstempel }. Wer in handed steht, hat abgegeben; alle anderen fehlen noch.

import * as db from './db.js';
import { uid, isoDate, todayIso } from './util.js';

/**
 * Kategorien. done: was die Kinder getan haben („12 von 28 bezahlt“). dateLabel/datePrefix: Bedeutung des Datums.
 * dated: Das Datum ist mit heute vorbelegt. Sonst ist es eine Frist und bleibt zuerst leer.
 */
export const KINDS = [
  { key: 'lzk', name: 'Lernzielkontrolle', icon: 'grades', label: 'Name der Lernzielkontrolle', example: 'z. B. LZK 3 Bruchrechnung', missingName: 'Gib der Lernzielkontrolle einen Namen.', dateLabel: 'Datum der Kontrolle', datePrefix: 'Kontrolle am', dated: true, done: 'abgegeben', all: 'Alle haben abgegeben.' },
  { key: 'brief', name: 'Elternbrief', icon: 'mail', example: 'z. B. Rücklauf Elternabend', done: 'abgegeben', all: 'Alle haben abgegeben.' },
  { key: 'unterschrift', name: 'Unterschrift', icon: 'sign', example: 'z. B. Mathearbeit unterschrieben', done: 'unterschrieben', all: 'Alle Unterschriften sind da.' },
  { key: 'geld', name: 'Geld', icon: 'euro', example: 'z. B. Zoo-Ausflug, 8 €', done: 'bezahlt', all: 'Alle haben bezahlt.' },
  { key: 'erlaubnis', name: 'Einverständnis', icon: 'doccheck', example: 'z. B. Fotoerlaubnis', done: 'abgegeben', all: 'Alle haben abgegeben.' },
  { key: 'heft', name: 'Heft oder Mappe', icon: 'book', example: 'z. B. Deutschheft', done: 'abgegeben', all: 'Alle haben abgegeben.' },
  { key: 'material', name: 'Buch oder Material', icon: 'box', example: 'z. B. Lesebuch zurückgeben', done: 'abgegeben', all: 'Alle haben abgegeben.' },
  { key: 'sonst', name: 'Sonstiges', icon: 'clipboard', example: 'z. B. Sportbeutel mitgebracht', done: 'erledigt', all: 'Bei allen erledigt.' },
].map((k) => ({ label: 'Name der Liste', missingName: 'Gib der Liste einen Namen.', dateLabel: 'Abgabe bis (freiwillig)', datePrefix: 'Bis', dated: false, ...k }));
const KIND_BY_KEY = new Map(KINDS.map((k) => [k.key, k]));

/** Kategorie einer Liste. Ohne (gültige) Angabe: Lernzielkontrolle. */
export const kindOf = (lzk) => KIND_BY_KEY.get(lzk && lzk.kind) || KINDS[0];

/** Sortiert wird nach dem Datum der Liste, ohne Datum nach dem Tag des Anlegens. */
const sortDate = (l) => l.date || isoDate(new Date(l.createdAt || 0));

/** Neueste zuerst (nach Datum, dann nach Anlegen). */
export const sortLzk = (list) =>
  list.sort((a, b) => sortDate(b).localeCompare(sortDate(a)) || (b.createdAt || 0) - (a.createdAt || 0));

export async function listLzk(classId) {
  return sortLzk(await db.getAllBy('lzk', 'classId', classId));
}

export const getLzk = (id) => db.get('lzk', id);

export async function createLzk({ classId, title, date = todayIso(), kind = 'lzk' }) {
  const lzk = { id: uid(), classId, kind: kindOf({ kind }).key, title: title.trim(), date, createdAt: Date.now(), handed: {} };
  await db.put('lzk', lzk);
  return lzk;
}

/** Ändert Kategorie, Titel und Datum. Gibt die neue Fassung zurück. */
export async function updateLzk(lzk, { title, date, kind = lzk.kind }) {
  const next = { ...lzk, kind: kindOf({ kind }).key, title: title.trim(), date: date || '' };
  await db.put('lzk', next);
  return next;
}

export const removeLzk = (id) => db.del('lzk', id);

/** Markiert ein Kind als abgegeben (on = true, mit Zeitpunkt) oder wieder als fehlend. Gibt die neue Fassung zurück. */
export function withHanded(lzk, studentId, on, ts = Date.now()) {
  const handed = { ...lzk.handed };
  if (on) handed[studentId] = ts;
  else delete handed[studentId];
  return { ...lzk, handed };
}

export const saveLzk = (lzk) => db.put('lzk', lzk);

/** Zählt nur Kinder, die heute in der Klasse sind (entfernte Kinder bleiben unberücksichtigt). */
export function lzkStats(lzk, students) {
  const missing = students.filter((s) => !(s.id in lzk.handed));
  return { total: students.length, done: students.length - missing.length, missing };
}

/**
 * Überblick über alle Klassen für das Startmenü: classId -> { lists, incomplete }.
 * "incomplete" zählt die Listen, bei denen noch mindestens ein Kind fehlt.
 */
export async function summaryByClass() {
  const [all, students] = await Promise.all([db.getAll('lzk'), db.getAll('students')]);
  const kids = new Map();
  for (const s of students) {
    if (!kids.has(s.classId)) kids.set(s.classId, []);
    kids.get(s.classId).push(s);
  }
  const out = new Map();
  for (const l of all) {
    const sum = out.get(l.classId) || { lists: 0, incomplete: 0 };
    sum.lists += 1;
    const st = lzkStats(l, kids.get(l.classId) || []);
    if (st.total > 0 && st.missing.length > 0) sum.incomplete += 1;
    out.set(l.classId, sum);
  }
  return out;
}

/** Entfernt ein Kind aus allen Listen seiner Klasse (nach dem Löschen des Kindes). */
export async function forgetStudent(classId, studentId) {
  const lists = await db.getAllBy('lzk', 'classId', classId);
  const changed = lists.filter((l) => studentId in l.handed);
  if (!changed.length) return;
  await db.batch(changed.map((l) => ({ store: 'lzk', put: withHanded(l, studentId, false) })));
}

/** Prüft Listen aus einer Sicherungsdatei. classIds: Klassen, die in der Sicherung vorkommen. */
export function cleanLzkBackup(list, classIds) {
  return (Array.isArray(list) ? list : [])
    .filter((l) => l && l.id && classIds.has(l.classId) && typeof l.title === 'string')
    .map((l) => ({
      id: l.id,
      classId: l.classId,
      kind: kindOf(l).key, // fehlt in älteren Sicherungen
      title: l.title.slice(0, 120),
      date: typeof l.date === 'string' ? l.date : '',
      createdAt: Number.isFinite(l.createdAt) ? l.createdAt : 0,
      handed: Object.fromEntries(Object.entries(l.handed && typeof l.handed === 'object' ? l.handed : {}).filter(([, v]) => Number.isFinite(v))),
    }));
}
