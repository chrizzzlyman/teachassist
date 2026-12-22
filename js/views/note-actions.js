// Einstellungen und Aktionen für eine einzelne Notiz: Fenster in der Übersicht (lange tippen) und PDF-Ausgabe (auch im Editor).

import { h, saveFile, safeFilename } from '../util.js';
import { icon, openSheet, field, toast, confirmDialog } from '../ui.js';
import { loadNote, updateHead, duplicateNote, deleteNote, setSecret } from '../note-store.js';
import { KINDS } from '../notes.js';
import { pageCanvas } from '../note-render.js';
import { loadLib } from '../pdf.js';
import { ensureVaultOpen } from './vault-sheet.js';
import { personFields, secretRow } from './notes.js';

/** Speichert Seiten als PDF. images: Bild-ID -> geladenes Bild. */
export async function exportNotePdf({ title, pages, images, secret }) {
  if (secret && !(await confirmDialog({ title: 'Als PDF speichern?', message: 'Die PDF-Datei ist nicht verschlüsselt. Jeder, der sie hat, kann diese vertrauliche Notiz lesen.', confirmLabel: 'Trotzdem speichern' }))) return;
  toast('PDF wird erstellt …');
  try {
    const JsPdf = await loadLib();
    const pdf = new JsPdf({ unit: 'pt', format: 'a4', compress: true });
    const [w, hh] = [pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight()];
    pages.forEach((p, i) => { if (i) pdf.addPage(); pdf.addImage(pageCanvas(p, images, 2).toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, w, hh); });
    const blob = pdf.output('blob');
    const name = `${safeFilename(title || 'Notiz')}.pdf`;
    const r = await saveFile(blob, name);
    if (r === 'needs-gesture') toast('PDF ist fertig.', { action: 'Speichern', onAction: () => saveFile(blob, name), duration: 15000 });
    else if (r !== 'cancelled') toast('PDF gespeichert.');
  } catch (e) {
    toast(`PDF nicht erstellt: ${e.message}`, { kind: 'error' });
  }
}

const decode = (src) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src; });

/** Fenster mit den Einstellungen einer Notiz. head: Eintrag aus der Übersicht (mit secret). */
export function openNoteActions(head, ppl, onChanged) {
  let chain = Promise.resolve();
  let changed = false;
  let secret = head.secret;
  const sh = openSheet({ title: head.title || 'Ohne Titel', subtitle: 'Einstellungen dieser Notiz', onClose: () => { saveTitle(); chain.then(() => { if (changed) onChanged(); }); } });
  /** Änderungen laufen nacheinander und melden Fehler. */
  const run = (work) => {
    changed = true;
    const job = chain.then(work).then(() => true, (e) => { toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' }); return false; });
    chain = job;
    return job;
  };
  const title = h('input', { type: 'text', id: 'na-title', value: head.title, maxLength: 160, autocomplete: 'off' });
  let savedTitle = head.title;
  let removed = false;
  function saveTitle() {
    const t = title.value.trim();
    if (removed || t === savedTitle) return;
    savedTitle = t;
    sh.setTitle(t || 'Ohne Titel');
    run(() => updateHead(head.id, { title: t }));
  }
  title.addEventListener('change', saveTitle);
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') title.blur(); });

  const kind = h('select', { id: 'na-kind' }, KINDS.map((k) => h('option', { value: k.key, selected: k.key === head.kind }, k.label)));
  kind.addEventListener('change', () => run(() => updateHead(head.id, { kind: kind.value })));
  const person = personFields(ppl, head);
  for (const n of person.nodes) n.addEventListener('change', () => { const v = person.value(); run(() => updateHead(head.id, v)); });
  const pin = h('input', { type: 'checkbox', class: 'toggle', id: 'na-pin', role: 'switch', checked: head.pinned });
  pin.addEventListener('change', () => { const pinned = pin.checked; run(() => updateHead(head.id, { pinned })); });

  const sec = h('input', { type: 'checkbox', class: 'toggle', id: 'na-secret', role: 'switch', checked: secret });
  sec.addEventListener('change', async () => {
    const on = sec.checked;
    sec.disabled = true;
    try {
      if (!on && !(await confirmDialog({ title: 'Schutz aufheben?', message: 'Die Notiz wird dann unverschlüsselt gespeichert und öffnet sich ohne Passwort.', confirmLabel: 'Schutz aufheben' }))) { sec.checked = true; return; }
      if (on && !(await ensureVaultOpen())) { sec.checked = false; return; }
      await chain;
      await setSecret(head.id, on);
      secret = on;
      changed = true;
      toast(on ? 'Die Notiz ist jetzt verschlüsselt.' : 'Die Notiz ist nicht mehr verschlüsselt.');
    } catch (e) {
      sec.checked = !on;
      toast(`Nicht geändert: ${e.message}`, { kind: 'error' });
    } finally { sec.disabled = false; }
  });

  const action = (id, ic, label, onclick, cls = '') => h('button', { class: `btn block ${cls}`.trim(), type: 'button', id, onclick }, icon(ic, 18), label);
  sh.body.append(h('div', { class: 'stack' },
    field('Titel', title),
    field('Art', kind),
    ...(ppl.classes.length ? person.nodes : []),
    h('div', { class: 'note-switch' }, h('label', { for: 'na-pin' }, h('strong', {}, 'Oben anheften')), pin),
    secretRow(sec),
    action('na-open', 'edit', 'Öffnen', () => { sh.close(); location.hash = `#/notizen/${head.id}`; }),
    action('na-copy', 'copy', 'Duplizieren', async () => { saveTitle(); if (await run(() => duplicateNote(head.id))) toast('Notiz dupliziert.'); sh.close(); }),
    action('na-pdf', 'download', 'Als PDF speichern', async () => {
      saveTitle();
      await chain;
      try {
        const note = await loadNote(head.id);
        const images = new Map();
        for (const [k, src] of note.images) images.set(k, await decode(src));
        sh.close();
        await exportNotePdf({ title: note.head.title, pages: note.pages, images, secret });
      } catch (e) { toast(`PDF nicht erstellt: ${e.message}`, { kind: 'error' }); }
    }),
    action('na-delete', 'trash', 'Notiz löschen', async () => {
      if (!(await confirmDialog({ title: 'Notiz löschen?', message: 'Die Notiz wird mit allen Seiten gelöscht. Das lässt sich nicht rückgängig machen.', confirmLabel: 'Löschen', danger: true }))) return;
      removed = true;
      await run(() => deleteNote(head.id));
      sh.close();
    }, 'danger-outline')));
}
