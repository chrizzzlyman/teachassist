// Kacheln des Startmenüs: welche es gibt und welche ausgeblendet sind.
// Ausblenden ändert nur das Startmenü. Die Daten des Bereichs bleiben unverändert gespeichert.

import * as db from './db.js';

export const TILES = [
  { key: 'observe', title: 'Kopfnoten beobachten', icon: 'observe', area: 'kopfnoten', cls: true },
  { key: 'homework', title: 'Hausaufgaben', icon: 'book', area: 'hausaufgaben', cls: true },
  { key: 'handin', title: 'Abgabelisten', icon: 'clipboard', area: 'abgabe', cls: true },
  { key: 'grades', title: 'Noten', icon: 'grades', area: 'noten', cls: true },
  { key: 'groups', title: 'Gruppen', icon: 'groups', area: 'gruppen', cls: true },
  { key: 'calendar', title: 'Kalender', icon: 'calendar', area: 'kalender' },
  { key: 'tasks', title: 'Aufgaben', icon: 'tasks', area: 'aufgaben' },
  { key: 'notes', title: 'Notizen', icon: 'notes', area: 'notizen' },
  { key: 'timer', title: 'Timer', icon: 'timer', area: 'timer' },
  { key: 'qr', title: 'QR-Code', icon: 'qr', area: 'qr' },
  { key: 'settings', title: 'Einstellungen', icon: 'settings', area: 'einstellungen', fixed: true }, // sonst käme man nicht mehr hierher
];
export const TILE_BY_KEY = Object.fromEntries(TILES.map((t) => [t.key, t]));

const KEY = 'start:hiddenTiles';
const clean = (list) => TILES.filter((t) => !t.fixed && Array.isArray(list) && list.includes(t.key)).map((t) => t.key);

/** Schlüssel der ausgeblendeten Kacheln. */
export const getHiddenTiles = async () => new Set(clean(await db.metaGet(KEY, [])));
export const setHiddenTiles = (keys) => db.metaSet(KEY, clean([...keys]));
