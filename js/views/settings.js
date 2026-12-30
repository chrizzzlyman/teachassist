// Einstellungen: alles an einem Ort, nach Kategorien geordnet. Die Seite öffnet die vorhandenen Fenster
// (Sicherung, Code, Erinnerungen, Bildschirm, Kalender, Noten) und hat den Schalter für Plus und Minus bei Noten.

import { h, clear } from '../util.js';
import { icon, sameRoute, errorText } from '../ui.js';
import { lastBackupAt } from '../state.js';
import { openBackupSheet, openPrivacySheet } from './backup.js';
import { openRemindersSheet } from './reminders.js';
import { openScreenSheet } from './screen.js';
import { openLockSheet, showLock } from './lock.js';
import { openCalSettings } from './calendar.js';
import { openGradeSettings } from './grades.js';
import { isLockEnabled, lockLength } from '../lock.js';
import { isKeepOn, screenSupported } from '../screen.js';
import { calSettings, remindLabel } from '../plan.js';
import { STATES } from '../dates.js';
import { getPlusMinus, setPlusMinus, getGradeSort } from '../grade-prefs.js';
import { sortText } from '../grade-sort.js';
import { openSortSheet } from './grade-sort.js';
import { DEFAULT_STEP, STEPS } from '../grades.js';
import { SCHEMES, getScheme, setScheme } from '../scheme.js';
import { TILES, TILE_BY_KEY, getHiddenTiles } from '../tiles.js';
import { openTilesSheet } from './tiles.js';
import { APP_VERSION } from '../version.js';
import * as vault from '../vault.js';
import * as db from '../db.js';

const dayText = (ms) => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const decimal = (n) => String(n).replace('.', ',');

export async function renderSettings(app, isCurrent = sameRoute()) {
  const here = location.hash;
  const [last, plusMinus, stepRaw, auto, vaultSetUp, cal, hiddenTiles, gradeSort] = await Promise.all([
    lastBackupAt(), getPlusMinus(), db.metaGet('grades:step', DEFAULT_STEP), vault.getAutoLock(), db.get('vault', 'meta'), calSettings(), getHiddenTiles(), getGradeSort(),
  ]);
  if (!isCurrent()) return;
  const step = STEPS.includes(stepRaw) ? stepRaw : DEFAULT_STEP;
  const rerender = () => (location.hash === here ? renderSettings(app) : undefined); // nicht über eine andere Seite zeichnen
  clear(app);

  const region = cal.region === 'none' ? 'Keine Feiertage' : cal.region === 'de' ? 'Bundesweite Feiertage' : (STATES.find((s) => s.code === cal.region) || {}).name || 'Feiertage';
  const remind = cal.remind === null ? 'Ohne Erinnerung' : remindLabel(cal.remind, 'timed');

  const row = ({ iconName, title, status, onclick = null, href = null, id = '' }) => {
    const body = [
      h('span', { class: 'set-ico', 'aria-hidden': 'true' }, icon(iconName, 22)),
      h('span', { class: 'set-text' }, h('strong', {}, title), status ? h('span', { class: 'set-status' }, status) : null),
      h('span', { class: 'set-go', 'aria-hidden': 'true' }, icon('chevronRight', 20)),
    ];
    return href
      ? h('a', { class: 'set-row', href, id: id || null }, ...body)
      : h('button', { class: 'set-row', type: 'button', id: id || null, onclick }, ...body);
  };

  // Schalter für Plus und Minus bei Noten (gilt für alle Klassen, auch bei gesperrtem Notentresor)
  const err = h('div');
  const pmBox = h('input', { type: 'checkbox', class: 'toggle', id: 'set-pm', role: 'switch', checked: plusMinus });
  pmBox.addEventListener('change', async () => {
    const on = pmBox.checked;
    err.replaceChildren();
    pmBox.disabled = true;
    try {
      await setPlusMinus(on);
      pmStatus.textContent = on ? 'Noten wie 2+ oder 3− sind möglich.' : 'Nur ganze Noten von 1 bis 6.';
    } catch (e) {
      pmBox.checked = !on;
      err.append(errorText(`Nicht gespeichert: ${e.message}`));
    }
    pmBox.disabled = false;
  });
  const pmStatus = h('span', { class: 'set-status' }, plusMinus ? 'Noten wie 2+ oder 3− sind möglich.' : 'Nur ganze Noten von 1 bis 6.');
  const pmRow = h('div', { class: 'set-row set-switch' },
    h('span', { class: 'set-ico', 'aria-hidden': 'true' }, icon('grades', 22)),
    h('label', { class: 'set-text', for: 'set-pm' }, h('strong', {}, 'Plus und Minus bei Noten'), pmStatus),
    pmBox);

  // Hell, dunkel oder wie das Gerät: wirkt sofort
  const schemeBox = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Farbschema' });
  const schemeErr = h('div');
  const drawScheme = () => {
    clear(schemeBox);
    for (const s of SCHEMES) {
      schemeBox.append(h('button', {
        class: 'seg', type: 'button', id: `set-scheme-${s.key}`, 'aria-pressed': String(getScheme() === s.key),
        onclick: () => {
          const kept = setScheme(s.key);
          drawScheme();
          schemeBox.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
          schemeErr.replaceChildren(...(kept ? [] : [errorText('Gilt nur bis zum Schließen: Der Speicher ist gesperrt.')]));
        },
      }, s.icon ? icon(s.icon, 18) : null, s.name));
    }
  };
  drawScheme();
  const schemeRow = h('div', { class: 'set-scheme' },
    h('div', { class: 'set-line' }, h('span', { class: 'set-ico', 'aria-hidden': 'true' }, icon('palette', 22)), h('span', { class: 'set-text' }, h('strong', {}, 'Hell oder dunkel'), h('span', { class: 'set-status' }, 'Automatisch richtet sich nach dem Gerät'))),
    schemeBox, schemeErr);
  const tilesStatus = !hiddenTiles.size ? 'Alle sichtbar'
    : hiddenTiles.size <= 3 ? `Ausgeblendet: ${[...hiddenTiles].map((k) => TILE_BY_KEY[k].title).join(', ')}`
      : `${hiddenTiles.size} von ${TILES.length - 1} ausgeblendet`;

  const group = (area, iconName, title, ...rows) => h('section', { class: `set-group a-${area}`, 'aria-label': title },
    h('h2', { class: 'set-head' }, icon(iconName, 20), title),
    h('div', { class: 'set-list' }, ...rows));

  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Einstellungen'), h('span', { class: 'subtitle' }, 'Alles an einem Ort')),
    ),
    h('main', { class: 'page settings-page' },
      group('kopfnoten', 'users', 'Klassen und Kinder',
        row({ iconName: 'users', title: 'Klassen verwalten', status: 'Klassen anlegen, Namen und Zeiträume pflegen', href: '#/klassen', id: 'set-classes' })),
      group('noten', 'grades', 'Noten',
        pmRow,
        row({ iconName: 'users', title: 'Namen sortieren', status: sortText(gradeSort), onclick: () => openSortSheet({ onClose: rerender }), id: 'set-sort' }),
        row({
          iconName: 'lock', title: 'Notenrechnung und Notentresor',
          status: `Plus und Minus ± ${decimal(step)} · sperrt nach ${auto} ${auto === 1 ? 'Minute' : 'Minuten'}${vaultSetUp ? '' : ' · noch nicht eingerichtet'}`,
          onclick: () => openGradeSettings(app, rerender), id: 'set-grades',
        }),
        err),
      group('kalender', 'calendar', 'Kalender und Mitteilungen',
        row({ iconName: 'calendar', title: 'Kalender', status: `${region} · Standard: ${remind}`, onclick: () => openCalSettings({ st: { region: cal.region, defRemind: cal.remind }, onChanged: rerender }), id: 'set-calendar' }),
        row({ iconName: 'bell', title: 'Erinnerungen', status: 'Mitteilungen, Widget und Kalenderdatei', onclick: () => openRemindersSheet(), id: 'set-reminders' })),
      group('einstellungen', 'shield', 'Sicherheit und Datenschutz',
        row({
          iconName: 'lock', title: 'Code-Schutz',
          status: isLockEnabled() ? `An · Code mit ${lockLength()} Ziffern` : 'Aus',
          onclick: () => openLockSheet({ onChanged: rerender, onLockNow: () => showLock() }), id: 'set-lock',
        }),
        row({ iconName: 'shield', title: 'Datenschutz', status: 'Was gespeichert wird und was nicht', onclick: () => openPrivacySheet(), id: 'set-privacy' })),
      group('einstellungen', 'download', 'Daten',
        row({
          iconName: 'download', title: 'Sichern und wiederherstellen',
          status: last ? `Letzte Sicherung: ${dayText(last)}` : 'Noch keine Sicherung',
          onclick: () => openBackupSheet({ onChanged: rerender }), id: 'set-backup',
        })),
      group('einstellungen', 'eye', 'Anzeige',
        schemeRow,
        row({ iconName: 'tiles', title: 'Kacheln im Startmenü', status: tilesStatus, onclick: () => openTilesSheet({ onClose: rerender }), id: 'set-tiles' }),
        row({
          iconName: 'eye', title: 'Bildschirm anlassen',
          status: !screenSupported() ? 'In diesem Browser nicht möglich' : isKeepOn() ? 'An, solange du die App benutzt' : 'Aus',
          onclick: () => openScreenSheet({ onClose: rerender }), id: 'set-screen',
        })),
      h('p', { class: 'set-about', id: 'set-about' }, h('strong', {}, `TeachAssist ${APP_VERSION}`), 'Alles bleibt auf diesem Gerät. Es gibt keinen Server und kein Konto.'),
    ),
  );
}
