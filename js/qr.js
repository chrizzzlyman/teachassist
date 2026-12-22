// QR-Codes für Links. Der Code entsteht vollständig auf dem Gerät, es wird nichts ins Internet geschickt.

import { qrcode } from '../vendor/qrcode.js';

export const QUIET = 4; // weißer Rand in Kästchen, den Kameras zum Erkennen brauchen
const MAX_BYTES = 2953; // mehr passt in keinen QR-Code
export const DENSE_FROM = 57; // ab so vielen Kästchen je Seite (Version 10) wird der Code spürbar fein

/**
 * Macht aus der Eingabe einen Link.
 * Rückgabe: { url } oder { error } (Text für die Anzeige) oder { empty: true }.
 * Steht vor oder hinter dem Link noch Text (z. B. aus "Teilen"), wird der erste Link darin genommen.
 */
export function parseLink(input) {
  let text = String(input ?? '').trim();
  if (!text) return { empty: true };
  if (/\s/.test(text)) {
    const found = /https?:\/\/\S+/i.exec(text) || /\bwww\.\S+/i.exec(text);
    if (!found) return { error: 'Das ist kein Link. Ein Link enthält keine Leerzeichen, zum Beispiel www.beispiel.de.' };
    text = found[0];
  }
  const hasScheme = /^https?:\/\//i.test(text);
  if (!hasScheme && /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return { error: 'Es gehen nur Links, die mit http:// oder https:// beginnen.' };
  const incomplete = { error: 'Der Link ist noch nicht vollständig, zum Beispiel www.beispiel.de.' };
  let url;
  try { url = new URL(hasScheme ? text : `https://${text}`); } catch { return incomplete; }
  // Ohne http(s) davor muss es wie eine Adresse aussehen (mit Punkt, keine E-Mail-Adresse).
  if (!hasScheme && (url.username || !/[^.]\.[^.]/.test(url.hostname))) return incomplete;
  if (url.href.length > MAX_BYTES) return { error: 'Der Link ist zu lang für einen QR-Code. Kürze ihn zuerst.' };
  return { url: url.href };
}

/** Kästchen des Codes. Rückgabe: { size, dark(zeile, spalte) } */
export function qrMatrix(text) {
  let code;
  try {
    code = qrcode(0, 'M'); // verträgt etwa 15 % verdeckte Fläche
    code.addData(text, 'Byte');
    code.make();
  } catch {
    code = qrcode(0, 'L'); // sehr lange Links passen nur so
    code.addData(text, 'Byte');
    code.make();
  }
  return { size: code.getModuleCount(), dark: (r, c) => code.isDark(r, c) };
}

/** Pfad aller schwarzen Kästchen, zeilenweise zusammengefasst (Koordinaten mit weißem Rand). */
export function qrPath({ size, dark }) {
  let d = '';
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!dark(r, c)) continue;
      const from = c;
      while (c + 1 < size && dark(r, c + 1)) c += 1;
      const w = c - from + 1;
      d += `M${from + QUIET} ${r + QUIET}h${w}v1h-${w}z`;
    }
  }
  return d;
}
