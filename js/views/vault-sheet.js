// Fenster, das den Notentresor öffnet (oder beim ersten Mal einrichtet). Genutzt von den vertraulichen Notizen.

import { h, plural } from '../util.js';
import { openSheet, field, errorText, icon } from '../ui.js';
import * as vault from '../vault.js';

const pwInput = (id, label, autocomplete) => h('input', {
  type: 'password', id, autocomplete, autocapitalize: 'off', autocorrect: 'off', spellcheck: false, maxLength: vault.MAX_PASSWORD_LEN, 'aria-label': label,
});

/** Löst mit true auf, sobald der Tresor offen ist, mit false bei Abbruch. */
export async function ensureVaultOpen() {
  if (vault.isUnlocked()) return true;
  if (!vault.cryptoSupported()) {
    const sh = openSheet({ title: 'Hier nicht möglich', size: 'small' });
    sh.body.append(h('p', { class: 'dialog-text' }, 'Vertrauliche Notizen brauchen die Verschlüsselung des Browsers. Sie gibt es nur auf Seiten mit https:// und in der Android-App.'));
    return false;
  }
  return (await vault.vaultExists()) ? unlockSheet() : setupSheet();
}

function unlockSheet() {
  return new Promise((resolve) => {
    let timer = null;
    const sh = openSheet({ title: 'Vertrauliche Notizen', size: 'small', onClose: () => { clearInterval(timer); resolve(vault.isUnlocked()); } });
    const pw = pwInput('nt-pw', 'Notenpasswort', 'current-password');
    const err = h('div');
    const go = h('button', { class: 'btn primary', type: 'button' }, 'Entsperren');
    const countdown = (seconds) => {
      clearInterval(timer);
      let left = seconds;
      go.disabled = true;
      const tick = () => {
        err.replaceChildren(errorText(`Zu viele Versuche. Bitte warte noch ${plural(left, 'Sekunde', 'Sekunden')}.`));
        if (left <= 0) { clearInterval(timer); err.replaceChildren(); go.disabled = false; }
        left -= 1;
      };
      tick();
      timer = setInterval(tick, 1000);
    };
    const submit = async () => {
      if (go.disabled) return;
      err.replaceChildren();
      if (!pw.value) { err.append(errorText('Gib das Notenpasswort ein.')); pw.focus(); return; }
      go.disabled = true;
      go.textContent = 'Prüfe …';
      try {
        const r = await vault.unlock(pw.value);
        if (r.ok) { pw.value = ''; sh.close(); return; }
        if (r.wait > 0) { go.textContent = 'Entsperren'; countdown(r.wait); return; }
        err.append(errorText(`Falsches Passwort.${r.left > 0 ? ` Noch ${plural(r.left, 'Versuch', 'Versuche')} ohne Wartezeit.` : ''}`));
        pw.select();
      } catch (e) {
        err.append(errorText(e.message));
      }
      go.textContent = 'Entsperren';
      go.disabled = false;
    };
    go.addEventListener('click', submit);
    pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    sh.body.append(h('p', { class: 'dialog-text' }, 'Gib dein Notenpasswort ein. Es ist dasselbe wie bei den Noten.'), field('Notenpasswort', pw), err);
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), go);
    pw.focus({ preventScroll: true });
    vault.pendingWait().then((w) => { if (w > 0) countdown(w); });
  });
}

function setupSheet() {
  return new Promise((resolve) => {
    const sh = openSheet({ title: 'Notentresor einrichten', onClose: () => resolve(vault.isUnlocked()) });
    const pw = pwInput('nt-new', 'Notenpasswort', 'new-password');
    const pw2 = pwInput('nt-new2', 'Notenpasswort wiederholen', 'new-password');
    const ack = h('input', { type: 'checkbox', id: 'nt-ack' });
    const err = h('div');
    const go = h('button', { class: 'btn primary', type: 'button' }, icon('shield', 18), 'Einrichten');
    const submit = async () => {
      err.replaceChildren();
      const problem = vault.passwordProblem(pw.value);
      if (problem) { err.append(errorText(problem)); pw.focus(); return; }
      if (pw.value !== pw2.value) { err.append(errorText('Die beiden Passwörter sind nicht gleich.')); pw2.focus(); return; }
      if (!ack.checked) { err.append(errorText('Bitte bestätige den Hinweis zum vergessenen Passwort.')); return; }
      go.disabled = true;
      try {
        await vault.setup(pw.value);
        pw.value = '';
        pw2.value = '';
        sh.close();
      } catch (e) {
        err.append(errorText(e.message));
        go.disabled = false;
      }
    };
    go.addEventListener('click', submit);
    sh.body.append(
      h('p', { class: 'dialog-text' }, 'Vertrauliche Notizen werden verschlüsselt gespeichert (AES-256), im selben Tresor wie die Noten. Dafür legst du einmal ein Notenpasswort fest.'),
      h('div', { class: 'stack' },
        field('Notenpasswort', pw, `Mindestens ${vault.MIN_PASSWORD_LEN} Zeichen. Ein Satz aus mehreren Wörtern ist sicher und leicht zu merken.`),
        field('Passwort wiederholen', pw2),
        h('label', { class: 'check-row top', for: 'nt-ack' }, ack, h('span', {}, 'Ich habe verstanden: Vergesse ich dieses Passwort, sind Noten und vertrauliche Notizen für immer verloren. Es lässt sich nicht zurücksetzen.')),
        err),
    );
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), go);
    pw.focus({ preventScroll: true });
  });
}
