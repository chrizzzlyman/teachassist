// Zeiträume für Kopfnoten und Hausaufgaben: Auswahl, Liste zum Bearbeiten und Formular.

import { h, deDate, plural } from '../util.js';
import { S, savePeriod, setPeriod, removePeriod, periodRangeText, isOutsidePeriod } from '../state.js';
import { openSheet, icon, field, errorText, toast, confirmDialog, infoDialog } from '../ui.js';

/** Formular zum Anlegen oder Bearbeiten eines Zeitraums. onSaved(period) wird nach dem Speichern aufgerufen. */
export function openPeriodForm({ period = null, suggestion = null, onSaved = null } = {}) {
  const sh = openSheet({ title: period ? 'Zeitraum bearbeiten' : 'Zeitraum hinzufügen', size: 'small' });
  const base = period || suggestion || { name: '', start: '', end: '' };
  const name = h('input', { type: 'text', value: base.name, placeholder: 'z. B. 2. Halbjahr 2026/27', autocomplete: 'off', maxLength: 60 });
  const start = h('input', { type: 'date', value: base.start || '' });
  const end = h('input', { type: 'date', value: base.end || '' });
  const err = h('div');
  sh.body.append(
    field('Name', name),
    h('div', { class: 'field-row' }, field('Von', start), field('Bis', end)),
    h('p', { class: 'hint' }, 'Die Daten sind optional. Sie helfen, den richtigen Zeitraum zu wählen, und erscheinen im PDF.'),
    err,
  );
  const save = async () => {
    err.replaceChildren();
    if (!name.value.trim()) {
      err.append(errorText('Gib dem Zeitraum einen Namen.'));
      name.focus();
      return;
    }
    if (start.value && end.value && end.value < start.value) {
      err.append(errorText('Das Ende liegt vor dem Beginn.'));
      return;
    }
    try {
      const saved = await savePeriod({ id: period?.id, name: name.value, start: start.value, end: end.value });
      sh.close();
      if (onSaved) onSaved(saved);
    } catch (e) {
      err.append(errorText(`Speichern fehlgeschlagen: ${e.message}`));
    }
  };
  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
    h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Speichern'),
  );
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  name.focus({ preventScroll: true }); // sofort, damit später Eingetipptes nicht den Fokus verliert
  return sh;
}

/** Auswahl des Zeitraums, dem neue Beobachtungen zugeordnet werden. */
export function openPeriodPicker({ onChange }) {
  const sh = openSheet({ title: 'Beobachtungszeitraum', subtitle: 'Neue Beobachtungen werden diesem Zeitraum zugeordnet.', size: 'small' });
  const render = () => {
    sh.body.replaceChildren();
    const list = h('div', { class: 'choice-list', role: 'radiogroup', 'aria-label': 'Zeitraum' });
    for (const p of S.periods) {
      const selected = p.id === S.ui.periodId;
      const outside = isOutsidePeriod(p);
      list.append(
        h(
          'button',
          {
            class: `choice${selected ? ' selected' : ''}`,
            type: 'button',
            role: 'radio',
            'aria-checked': String(selected),
            onclick: async () => {
              await setPeriod(p.id);
              sh.close();
              onChange();
            },
          },
          h('span', { class: 'choice-main' }, h('span', { class: 'choice-title' }, p.name), h('span', { class: 'choice-sub' }, periodRangeText(p) || 'ohne Datum')),
          outside ? h('span', { class: 'choice-flag', title: 'Heute liegt nicht in diesem Zeitraum' }, icon('warn', 18), h('span', {}, 'heute außerhalb')) : null,
          selected ? h('span', { class: 'choice-check' }, icon('check')) : null,
        ),
      );
    }
    sh.body.append(list);
  };
  render();
  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => { sh.close(); openPeriodsSheet({ onChange }); } }, 'Zeiträume bearbeiten'),
    h(
      'button',
      {
        class: 'btn primary',
        type: 'button',
        onclick: () => openPeriodForm({
          onSaved: async (p) => {
            await setPeriod(p.id);
            sh.close();
            onChange();
            toast(`Zeitraum „${p.name}“ ist jetzt aktiv.`);
          },
        }),
      },
      icon('plus', 18),
      'Zeitraum hinzufügen',
    ),
  );
  return sh;
}

/** Alle Zeiträume der Klasse bearbeiten, löschen oder ergänzen. onChange() nach jeder Änderung. */
export function openPeriodsSheet({ onChange }) {
  const sh = openSheet({ title: 'Zeiträume', subtitle: 'Sie gelten für Kopfnoten und Hausaufgaben dieser Klasse.', size: 'small' });
  const changed = () => { render(); onChange(); };
  const remove = async (p, n) => {
    if (S.periods.length <= 1) {
      await infoDialog({ title: 'Zeitraum nicht löschbar', message: 'Eine Klasse braucht mindestens einen Zeitraum. Lege zuerst einen neuen an.' });
      return;
    }
    const ok = await confirmDialog({
      title: `${p.name} löschen?`,
      message: n ? `${n === 1 ? 'Der Eintrag' : `Alle ${n} Einträge`} in diesem Zeitraum (Kopfnoten und Hausaufgaben) ${n === 1 ? 'wird' : 'werden'} ebenfalls gelöscht. Lade vorher eine Sicherung oder ein PDF herunter, wenn du sie noch brauchst.` : 'Der Zeitraum wird gelöscht.',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    try {
      await removePeriod(p.id);
      changed();
    } catch (e) {
      toast(`Löschen fehlgeschlagen: ${e.message}`, { kind: 'error' });
    }
  };
  function render() {
    sh.body.replaceChildren(h('ul', { class: 'edit-list' }, S.periods.map((p) => {
      const n = S.obs.filter((o) => o.periodId === p.id).length;
      return h('li', { class: 'edit-row period-row' },
        h('div', { class: 'period-info' },
          h('span', { class: 'period-name' }, p.name),
          h('span', { class: 'period-sub' }, [periodRangeText(p), plural(n, 'Eintrag', 'Einträge')].filter(Boolean).join(', '))),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${p.name} bearbeiten`, onclick: () => openPeriodForm({ period: p, onSaved: changed }) }, icon('edit', 20)),
        h('button', { class: 'icon-btn danger-ghost', type: 'button', 'aria-label': `${p.name} löschen`, onclick: () => remove(p, n) }, icon('trash', 20)));
    })));
  }
  render();
  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => openPeriodForm({ onSaved: changed }) }, icon('plus', 18), 'Hinzufügen'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'),
  );
  return sh;
}

export { deDate };
