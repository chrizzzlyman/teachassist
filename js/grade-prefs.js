// Einstellungen zur Notenvergabe. Sie liegen im normalen Speicher (nicht im Tresor), damit man sie
// auch ändern kann, ohne den Notentresor zu entsperren. Es sind keine Noten und keine Namen darin.

import * as db from './db.js';

export const PLUS_MINUS_KEY = 'grades:plusMinus';

/** Darf an eine Note + oder − angehängt werden? Standard: ja. */
export async function getPlusMinus() {
  return (await db.metaGet(PLUS_MINUS_KEY, true)) !== false;
}

export const setPlusMinus = (on) => db.metaSet(PLUS_MINUS_KEY, !!on);
