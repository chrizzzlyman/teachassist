// Speicher des Gruppengenerators: je Klasse ein Eintrag (Stärkenprofile, Regeln, gemerkte Einteilungen, Einstellungen).
// Stärken und Regeln sind Einschätzungen zu Kindern. Sie bleiben auf dem Gerät und stehen in der Sicherungsdatei (dort mit Passwort).

import * as db from './db.js';
import { cleanGroupRecord, emptyGroupRecord, withoutStudent } from './groups.js';

/** Lädt den Eintrag der Klasse (oder einen leeren). Kinder, die es nicht mehr gibt, werden dabei entfernt. */
export async function loadGroupData(classId, studentIds) {
  const raw = await db.get('groups', classId);
  const rec = (raw && cleanGroupRecord(raw)) || emptyGroupRecord(classId);
  const known = new Set(studentIds);
  let out = rec;
  const stale = new Set();
  const note = (id) => { if (!known.has(id)) stale.add(id); };
  rec.profiles.forEach((p) => Object.keys(p.strengths).forEach(note));
  rec.rules.forEach((r) => r.ids.forEach(note));
  rec.history.forEach((e) => e.groups.forEach((g) => g.forEach(note)));
  for (const id of stale) out = withoutStudent(out, id);
  if (stale.size) await db.put('groups', out).catch(() => {});
  return out;
}

export const saveGroupData = (rec) => db.put('groups', rec);

/** Beim Löschen eines Kindes: Stärken, Regeln und Verlauf bereinigen. */
export async function forgetStudentInGroups(classId, studentId) {
  const raw = await db.get('groups', classId);
  if (!raw) return;
  await db.put('groups', withoutStudent(cleanGroupRecord(raw) || emptyGroupRecord(classId), studentId));
}
