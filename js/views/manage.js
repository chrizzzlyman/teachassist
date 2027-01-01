// Klasse verwalten: Name, Kinder, Klasse löschen. Die Zeiträume gehören zu Kopfnoten und Hausaufgaben (periods.js).

import { h, clear, parseNames, plural } from '../util.js';
import {
  S, renameClass, addStudents, renameStudent, removeStudent, sortStudentsAZ, removeClass,
} from '../state.js';
import { icon, toast, confirmDialog } from '../ui.js';
import { backToSection } from '../nav.js';
import { openGenderSheet } from './grade-sort.js';

export function renderManage(app) {
  const cls = S.cls;
  const back = backToSection(cls.id);
  const kidsBox = h('div', { class: 'manage-kids' });
  const classTitle = h('h1', { class: 'title' }, cls.name);

  const obsCountOf = (studentId) => S.obs.filter((o) => o.studentId === studentId).length;

  // ----------------------------------------------------------- Klasse
  const nameInput = h('input', { type: 'text', value: cls.name, maxLength: 60, autocomplete: 'off', 'aria-label': 'Name der Klasse' });
  const saveName = async () => {
    const v = nameInput.value.trim();
    if (!v) {
      nameInput.value = S.cls.name;
      toast('Der Name der Klasse darf nicht leer sein.', { kind: 'error' });
      return;
    }
    if (v === S.cls.name) return;
    try {
      await renameClass(v);
      classTitle.textContent = S.cls.name;
      toast('Name gespeichert.', { duration: 1800 });
    } catch (e) {
      toast(`Speichern fehlgeschlagen: ${e.message}`, { kind: 'error' });
    }
  };
  nameInput.addEventListener('change', saveName);
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameInput.blur(); });

  // ----------------------------------------------------------- Kinder
  function renderKids() {
    clear(kidsBox);
    const list = h('ul', { class: 'edit-list' });
    for (const s of S.students) {
      const input = h('input', { type: 'text', value: s.name, maxLength: 80, autocomplete: 'off', 'aria-label': `Name: ${s.name}` });
      input.addEventListener('change', async () => {
        const v = input.value.replace(/\s+/g, ' ').trim();
        if (!v) {
          input.value = s.name;
          toast('Ein Name darf nicht leer sein. Zum Entfernen nutze den Papierkorb.', { kind: 'error' });
          return;
        }
        try {
          await renameStudent(s.id, v);
          input.value = v;
        } catch (e) {
          toast(`Speichern fehlgeschlagen: ${e.message}`, { kind: 'error' });
        }
      });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
      list.append(
        h('li', { class: 'edit-row' },
          input,
          h('button', {
            class: 'icon-btn danger-ghost',
            type: 'button',
            'aria-label': `${s.name} entfernen`,
            onclick: async () => {
              const n = obsCountOf(s.id);
              const ok = await confirmDialog({
                title: `${s.name} entfernen?`,
                message: n ? `${n === 1 ? 'Der Eintrag' : `Alle ${n} Einträge`} dieses Kindes (Kopfnoten und Hausaufgaben) ${n === 1 ? 'wird' : 'werden'} ebenfalls gelöscht. Das kannst du nicht rückgängig machen.` : 'Das Kind wird aus der Klasse entfernt.',
                confirmLabel: 'Entfernen',
                danger: true,
              });
              if (!ok) return;
              try {
                await removeStudent(s.id);
                renderKids();
              } catch (e) {
                toast(`Löschen fehlgeschlagen: ${e.message}`, { kind: 'error' });
              }
            },
          }, icon('trash', 20)),
        ),
      );
    }
    const addArea = h('textarea', { rows: 3, placeholder: 'Weitere Namen, ein Name pro Zeile', spellcheck: false, autocomplete: 'off', 'aria-label': 'Weitere Namen hinzufügen' });
    const addBtn = h('button', {
      class: 'btn',
      type: 'button',
      onclick: async () => {
        const names = parseNames(addArea.value);
        if (!names.length) {
          addArea.focus();
          return;
        }
        try {
          await addStudents(names);
          toast(`${plural(names.length, 'Kind', 'Kinder')} hinzugefügt.`, { duration: 2200 });
          renderKids();
        } catch (e) {
          toast(`Speichern fehlgeschlagen: ${e.message}`, { kind: 'error' });
        }
      },
    }, icon('plus', 18), 'Hinzufügen');

    kidsBox.append(
      h('div', { class: 'panel-head' },
        h('h2', {}, `Kinder (${S.students.length})`),
        S.students.length > 1
          ? h('button', {
              class: 'link',
              type: 'button',
              onclick: async () => {
                try {
                  await sortStudentsAZ();
                  renderKids();
                  toast('Alphabetisch sortiert.', { duration: 1800 });
                } catch (e) {
                  toast(`Fehler: ${e.message}`, { kind: 'error' });
                }
              },
            }, 'A bis Z sortieren')
          : null),
      S.students.length ? list : h('p', { class: 'hint' }, 'Noch keine Kinder.'),
      S.students.length ? h('button', { class: 'btn', type: 'button', id: 'kids-gender', onclick: () => openGenderSheet({ classId: cls.id, className: S.cls.name }) }, icon('users', 18), 'Jungen und Mädchen zuordnen') : null,
      h('div', { class: 'add-box' }, addArea, addBtn),
    );
  }

  // ----------------------------------------------------------- Löschen
  const deleteBtn = h('button', {
    class: 'btn danger',
    type: 'button',
    onclick: async () => {
      const ok = await confirmDialog({
        title: `Klasse „${S.cls.name}“ löschen?`,
        message: [
          `Die Klasse mit ${plural(S.students.length, 'Kind', 'Kindern')} und allen Einträgen wird von diesem Gerät gelöscht. Das kannst du nicht rückgängig machen.`,
          'Tipp: Lade vorher eine Sicherung herunter.',
        ],
        confirmLabel: 'Klasse löschen',
        danger: true,
      });
      if (!ok) return;
      try {
        await removeClass(S.cls.id);
        location.hash = '#/klassen';
      } catch (e) {
        toast(`Löschen fehlgeschlagen: ${e.message}`, { kind: 'error' });
      }
    },
  }, icon('trash', 18), 'Klasse löschen');

  clear(app);
  app.append(
    h('div', { class: 'sticky-head' },
      h('header', { class: 'topbar' },
        h('a', { class: 'icon-btn', href: back.href, 'aria-label': back.label }, icon('back')),
        h('div', { class: 'title-block' }, classTitle, h('span', { class: 'subtitle' }, 'Verwalten')),
      ),
    ),
    h('main', { class: 'page manage-page' },
      h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', {}, 'Name der Klasse')), nameInput),
      h('section', { class: 'panel' }, kidsBox),
      h('section', { class: 'panel danger-zone' }, h('div', { class: 'panel-head' }, h('h2', {}, 'Klasse löschen')), h('p', { class: 'hint' }, 'Entfernt die Klasse mit allen Kindern und allen Einträgen in allen Bereichen von diesem Gerät.'), deleteBtn),
    ),
  );
  renderKids();
}
