// Notizen speichern. Je Notiz gibt es bis zu drei Arten von Datensätzen:
//   nhead:<id>   Angaben für die Übersicht (Titel, Art, Klasse, Kind, Vorschaubild)
//   note:<id>    die Seiten mit allen Elementen
//   nimg:<id>    ein eingefügtes Bild
// Normale Notizen liegen in 'notes', vertrauliche mit denselben IDs als Geheimtext in 'vault' (Notenpasswort, siehe vault.js).
// Von einer gesperrten vertraulichen Notiz ist nur bekannt, dass es sie gibt, nicht einmal der Titel.

import * as db from './db.js';
import * as vault from './vault.js';
import { uid } from './util.js';
import { cleanHead, readPages, writePages, imagesOf } from './notes.js';

const HEAD = 'nhead:';
const BODY = 'note:';
const IMG = 'nimg:';
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

let chain = Promise.resolve();
/** Schreibvorgänge laufen nacheinander. */
const enqueue = (work) => {
  const job = chain.then(work);
  chain = job.catch(() => {});
  return job;
};
/** Wartet, bis alles gespeichert ist. */
export const settled = () => chain;

export async function countNotes() {
  await chain;
  const [plain, sealed] = await Promise.all([db.getAll('notes'), db.getAll('vault')]);
  return [...plain, ...sealed].filter((r) => r.id.startsWith(HEAD)).length;
}

/** Alle Notizen für die Übersicht: { heads, locked } (locked: Zahl der vertraulichen, solange der Tresor zu ist). */
export async function listNotes() {
  await chain;
  const [plain, sealed] = await Promise.all([db.getAll('notes'), db.getAll('vault')]);
  const heads = plain.filter((r) => r.id.startsWith(HEAD)).map((r) => ({ ...cleanHead(r.value, r.id.slice(HEAD.length)), secret: false }));
  const secret = sealed.filter((r) => r.id.startsWith(HEAD));
  if (!vault.isUnlocked()) return { heads: sortHeads(heads), locked: secret.length };
  for (const r of secret) {
    const id = r.id.slice(HEAD.length);
    try {
      heads.push({ ...cleanHead(await vault.openRecord(r), id), secret: true });
    } catch (e) {
      if (e.code === 'locked') return { heads: sortHeads(heads.filter((x) => !x.secret)), locked: secret.length };
      heads.push({ ...cleanHead({ title: 'Nicht lesbar' }, id), secret: true });
    }
  }
  return { heads: sortHeads(heads), locked: 0 };
}

const sortHeads = (list) => list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);

/** 'plain', 'secret' oder '' (gibt es nicht). */
export async function noteKind(id) {
  await chain;
  if (await db.get('notes', HEAD + id)) return 'plain';
  return (await db.get('vault', HEAD + id)) ? 'secret' : '';
}

const readRec = async (store, id) => {
  const rec = await db.get(store, id);
  if (!rec) return null;
  return store === 'vault' ? vault.openRecord(rec) : rec.value;
};

/** Lädt eine Notiz mit ihren Bildern (id -> data:-Adresse). Wirft VaultError 'locked', wenn der Tresor zu ist. */
export async function loadNote(id) {
  const kind = await noteKind(id);
  if (!kind) return null;
  const store = kind === 'secret' ? 'vault' : 'notes';
  const head = cleanHead(await readRec(store, HEAD + id), id);
  const pages = readPages(await readRec(store, BODY + id));
  const images = new Map();
  for (const img of imagesOf(pages)) {
    const data = await readRec(store, IMG + img);
    if (typeof data === 'string' && IMG_RE.test(data)) images.set(img, data);
  }
  return { head, pages, images, secret: kind === 'secret' };
}

/**
 * Speichert eine Notiz. images: neue Bilder (id -> data:-Adresse), drop: Bilder, die nicht mehr gebraucht werden.
 * Der Inhalt wird beim Aufruf festgehalten.
 */
export function saveNote({ head, pages, secret, images = new Map(), drop = [] }) {
  const list = [
    { id: HEAD + head.id, value: { ...head } },
    { id: BODY + head.id, value: writePages(pages) },
    ...[...images].map(([k, v]) => ({ id: IMG + k, value: v })),
  ];
  const store = secret ? 'vault' : 'notes';
  const dels = drop.map((k) => ({ store, del: IMG + k }));
  const write = (records) => db.batch([...records.map((put) => ({ store, put })), ...dels]);
  if (!secret) return enqueue(() => write(list));
  const sealed = vault.sealRecords(list, write); // Schlüssel wird sofort festgehalten
  return enqueue(() => sealed);
}

/** Macht eine gespeicherte Notiz vertraulich oder hebt das auf. Alle Datensätze wechseln gemeinsam den Speicher. */
export async function setSecret(id, on) {
  const note = await loadNote(id);
  if (!note || note.secret === on) return;
  const from = on ? 'notes' : 'vault';
  const to = on ? 'vault' : 'notes';
  const list = [
    { id: HEAD + id, value: { ...note.head } },
    { id: BODY + id, value: writePages(note.pages) },
    ...[...note.images].map(([k, v]) => ({ id: IMG + k, value: v })),
  ];
  const move = (records) => db.batch([...records.map((put) => ({ store: to, put })), ...list.map((r) => ({ store: from, del: r.id }))]);
  if (on) { const sealed = vault.sealRecords(list, move); await enqueue(() => sealed); } else await enqueue(() => move(list));
}

/** Ändert nur Angaben einer Notiz (Titel, Art, Klasse, Kind, angeheftet). Das Änderungsdatum bleibt. */
export async function updateHead(id, patch) {
  const note = await loadNote(id);
  if (!note) return;
  await saveNote({ head: cleanHead({ ...note.head, ...patch }, id), pages: note.pages, secret: note.secret });
}

/** Legt eine Kopie an (mit eigenen Bildern, ebenso vertraulich wie das Original). Rückgabe: ID der Kopie. */
export async function duplicateNote(id) {
  const note = await loadNote(id);
  if (!note) return '';
  const copy = uid();
  const names = new Map([...note.images.keys()].map((k) => [k, uid()]));
  const pages = note.pages.map((p) => ({ ...p, els: p.els.map((e) => (e.t === 'img' && names.has(e.img) ? { ...e, img: names.get(e.img) } : e)) }));
  const now = Date.now();
  const head = cleanHead({ ...note.head, title: `${note.head.title || 'Ohne Titel'} (Kopie)`, pinned: false, createdAt: now, updatedAt: now }, copy);
  await saveNote({ head, pages, secret: note.secret, images: new Map([...note.images].map(([k, v]) => [names.get(k), v])) });
  return copy;
}

/** Löscht eine Notiz samt Bildern. */
export async function deleteNote(id) {
  const note = await loadNote(id);
  if (!note) return;
  const store = note.secret ? 'vault' : 'notes';
  await enqueue(() => db.batch([HEAD + id, BODY + id, ...[...note.images.keys()].map((k) => IMG + k)].map((del) => ({ store, del }))));
}

// ---------------------------------------------------------------- Sicherung

/** Prüft unverschlüsselte Notizen aus einer Sicherung. */
export function cleanNoteRecords(list) {
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || !vault.isNoteId(r.id)) continue;
    if (r.id.startsWith(HEAD)) out.push({ id: r.id, value: cleanHead(r.value, r.id.slice(HEAD.length)) });
    else if (r.id.startsWith(BODY)) out.push({ id: r.id, value: writePages(readPages(r.value)) });
    else if (typeof r.value === 'string' && IMG_RE.test(r.value)) out.push({ id: r.id, value: r.value });
  }
  const bodies = new Set(out.filter((r) => r.id.startsWith(BODY)).map((r) => r.id.slice(BODY.length)));
  return out.filter((r) => !r.id.startsWith(HEAD) || bodies.has(r.id.slice(HEAD.length)));
}

/**
 * Wurde eine Notiz nach der Sicherung vertraulich gemacht (oder umgekehrt), läge sie nach dem Einspielen doppelt vor.
 * Dann bleibt nur die verschlüsselte Fassung, damit nichts Vertrauliches im Klartext zurückkehrt.
 */
export async function dropDuplicateNotes() {
  const [plain, sealed] = await Promise.all([db.getAll('notes'), db.getAll('vault')]);
  const secret = new Set(sealed.map((r) => r.id));
  const twice = plain.filter((r) => secret.has(r.id));
  if (twice.length) await db.batch(twice.map((r) => ({ store: 'notes', del: r.id })));
}
