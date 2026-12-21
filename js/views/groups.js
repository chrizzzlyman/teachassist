// Gruppengenerator einer Klasse: wer ist da, wie viele Gruppen, Stärken von 1 bis 5, Regeln, dann "Gruppen bilden".
// Die Einteilung wirkt zufällig, ist aber so ausgeglichen wie möglich (siehe groups.js). Stärken und Regeln sieht nur die Lehrkraft:
// die Klassenansicht zeigt ausschließlich Namen.

import { h, clear, plural, collator, uid } from '../util.js';
import { icon, openSheet, field, errorText, toast, confirmDialog, buzz, sameRoute } from '../ui.js';
import { S } from '../state.js';
import { backFromClass } from '../nav.js';
import { loadGroupData, saveGroupData } from '../group-store.js';
import { openGroupStage } from './groups-stage.js';
import {
  LEVELS, DEFAULT_STRENGTH, STRENGTH_TEXT, MAX_PROFILES, MAX_RULES, MAX_HISTORY, MAX_COMBINE,
  generateGroups, groupSizes, groupCountForSize, pairHistory, evaluate, checkRules, balanceLabel, joinNames, clampStrength,
} from '../groups.js';

const COLORS = ['kopfnoten', 'hausaufgaben', 'abgabe', 'noten', 'gruppen', 'aufgaben', 'timer', 'kalender']; // Farbtöne der Gruppenkarten
const decimal = (x) => x.toFixed(1).replace('.', ',');
const orderedStudents = () => [...S.students].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || collator.compare(a.name, b.name));

// Merkt sich je Klasse, wer fehlt, die Einschätzung "nur diesmal" und die letzte Einteilung, solange die App offen ist.
const ui = { classId: '', absent: new Set(), temp: {}, result: null, showStrengths: false, selected: '' };

/** "6 Gruppen mit je 4 Kindern" oder "2 Gruppen mit 5 und 1 mit 4 Kindern". */
export function splitText(n, k) {
  const sizes = groupSizes(n, k);
  const big = Math.max(...sizes);
  const small = Math.min(...sizes);
  if (big === small) return `${plural(sizes.length, 'Gruppe', 'Gruppen')} mit je ${plural(big, 'Kind', 'Kindern')}`;
  const nBig = sizes.filter((s) => s === big).length;
  return `${plural(nBig, 'Gruppe', 'Gruppen')} mit ${big} und ${sizes.length - nBig} mit ${plural(small, 'Kind', 'Kindern')}`;
}

export async function renderGroups(app, isCurrent = sameRoute()) {
  const cls = S.cls;
  const students = orderedStudents();
  const rec = await loadGroupData(cls.id, students.map((s) => s.id));
  if (!isCurrent()) return;
  if (ui.classId !== cls.id) Object.assign(ui, { classId: cls.id, absent: new Set(), temp: {}, result: null, showStrengths: false, selected: '' });
  const byId = new Map(students.map((s) => [s.id, s]));
  const nameOf = (id) => (byId.get(id) ? byId.get(id).name : '?');
  const back = backFromClass();
  const save = async () => {
    try { await saveGroupData(rec); return true; } catch (e) { toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' }); return false; }
  };

  // Gewählte Stärken: gespeicherte Profile (beliebig kombinierbar) und optional die Einschätzung „nur diesmal“.
  const activeProfiles = () => rec.opts.profileIds.map((id) => rec.profiles.find((p) => p.id === id)).filter(Boolean);
  const sources = () => [
    ...activeProfiles().map((p) => ({ name: p.name, map: p.strengths })),
    ...(rec.opts.temp ? [{ name: 'Nur diesmal', map: ui.temp }] : []),
  ];
  const dimsFor = (ids) => sources().map((d) => Object.fromEntries(ids.map((id) => [id, clampStrength(d.map[id] ?? DEFAULT_STRENGTH)])));
  const ratedCount = (map) => present().filter((s) => map[s.id] !== undefined).length;
  const present = () => students.filter((s) => !ui.absent.has(s.id));
  const groupCount = () => {
    const n = present().length;
    return rec.opts.mode === 'size' ? groupCountForSize(n, rec.opts.size) : Math.max(1, Math.min(rec.opts.count, Math.max(n, 1)));
  };
  const ruleText = (r) => (r.type === 'apart'
    ? `${joinNames(r.ids.map(nameOf))} nicht zusammen`
    : `${joinNames(r.ids.map(nameOf))} immer zusammen`);

  const main = h('main', { class: 'page groups-page' });
  clear(app);
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: back.href, 'aria-label': back.label }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Gruppen'), h('span', { class: 'subtitle' }, cls.name)),
    ),
    main,
  );

  // ------------------------------------------------------------ Einstellungen
  function whoCard() {
    const n = present().length;
    const chips = students.map((s) => h('button', {
      class: 'chip present-chip', type: 'button', 'aria-pressed': String(!ui.absent.has(s.id)), 'data-id': s.id,
      onclick: () => { if (ui.absent.has(s.id)) ui.absent.delete(s.id); else ui.absent.add(s.id); draw(); },
    }, s.name));
    return h('section', { class: 'card-block', 'aria-label': 'Wer ist dabei' },
      h('div', { class: 'card-head' },
        h('h2', {}, 'Wer ist dabei?'),
        h('span', { class: 'subtitle', id: 'grp-present-count' }, `${n} von ${students.length}`)),
      h('div', { class: 'present-chips' }, chips),
      h('div', { class: 'card-links' },
        h('button', { class: 'link', type: 'button', onclick: () => { ui.absent.clear(); draw(); } }, 'Alle'),
        h('button', { class: 'link', type: 'button', onclick: () => { students.forEach((s) => ui.absent.add(s.id)); draw(); } }, 'Keine')));
  }

  function countCard() {
    const n = present().length;
    const isSize = rec.opts.mode === 'size';
    const val = isSize ? rec.opts.size : rec.opts.count;
    const lo = isSize ? 2 : 1;
    const hi = Math.max(lo, n);
    // Erst anzeigen, dann speichern: schnelle Doppelklicks zählen so jeden Schritt (der Wert wird beim Klick frisch gelesen).
    const step = (d) => {
      const cur = isSize ? rec.opts.size : rec.opts.count;
      const next = Math.min(hi, Math.max(lo, cur + d));
      if (isSize) rec.opts.size = next; else rec.opts.count = next;
      draw();
      save();
    };
    const mode = (m, label) => h('button', {
      class: 'seg', type: 'button', 'aria-pressed': String(rec.opts.mode === m), 'data-mode': m,
      onclick: () => { rec.opts.mode = m; draw(); save(); },
    }, label);
    return h('section', { class: 'card-block', 'aria-label': 'Anzahl der Gruppen' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Wie viele Gruppen?')),
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'Wie einteilen' }, mode('count', 'Anzahl der Gruppen'), mode('size', 'Kinder pro Gruppe')),
      h('div', { class: 'stepper', role: 'group', 'aria-label': isSize ? 'Kinder pro Gruppe' : 'Anzahl der Gruppen' },
        h('button', { class: 'icon-btn stepper-btn', id: 'grp-minus', type: 'button', 'aria-label': 'Weniger', disabled: val <= lo, onclick: () => step(-1) }, icon('minus')),
        h('output', { class: 'stepper-val', id: 'grp-count-val', 'aria-live': 'polite' }, String(Math.min(hi, Math.max(lo, val)))),
        h('button', { class: 'icon-btn stepper-btn', id: 'grp-plus', type: 'button', 'aria-label': 'Mehr', disabled: val >= hi, onclick: () => step(1) }, icon('plus'))),
      h('p', { class: 'hint', id: 'grp-split' }, n >= 2 ? `${plural(n, 'Kind', 'Kinder')}: ${splitText(n, groupCount())}` : 'Mindestens zwei Kinder müssen dabei sein.'));
  }

  function toggleSource(id, on) {
    if (id === 'temp') rec.opts.temp = on;
    else if (on) rec.opts.profileIds = [...rec.opts.profileIds.filter((x) => x !== id), id].slice(0, MAX_COMBINE);
    else rec.opts.profileIds = rec.opts.profileIds.filter((x) => x !== id);
    draw();
    save();
  }

  function strengthCard() {
    const total = activeProfiles().length + (rec.opts.temp ? 1 : 0);
    const full = total >= MAX_COMBINE;
    const row = ({ id, name, map, sub }) => {
      const on = id === 'temp' ? rec.opts.temp : rec.opts.profileIds.includes(id);
      const box = h('input', {
        type: 'checkbox', class: 'toggle combo-check', role: 'switch', id: `grp-combo-${id}`, 'data-id': id, checked: on, disabled: !on && full,
        'aria-label': `${name} einbeziehen`,
      });
      box.addEventListener('change', () => toggleSource(id, box.checked));
      return h('li', { class: `combo-row${on ? ' on' : ''}`, 'data-id': id },
        box,
        h('label', { class: 'combo-text', for: `grp-combo-${id}` }, h('strong', {}, name), h('span', { class: 'hint' }, sub)),
        h('button', {
          class: 'btn small combo-edit', type: 'button', 'data-id': id, id: id === 'temp' ? 'grp-rate-temp' : null,
          'aria-label': id === 'temp' ? 'Nur diesmal einschätzen' : `Profil ${name} bearbeiten`,
          onclick: () => openStrengthSheet(id === 'temp' ? null : rec.profiles.find((x) => x.id === id)),
        }, icon('edit', 16), id === 'temp' ? 'Einschätzen' : 'Bearbeiten'));
    };
    const sub = (map) => `${ratedCount(map)} von ${present().length} eingeschätzt`;
    const names = sources().map((d) => d.name);
    return h('section', { class: 'card-block', 'aria-label': 'Stärken' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Stärken'),
        h('span', { class: 'subtitle', id: 'grp-combo-count' }, total === 0 ? 'Keine gewählt' : total === 1 ? '1 gewählt' : `${total} kombiniert`)),
      h('p', { class: 'hint' }, 'Von 1 (braucht viel Unterstützung) bis 5 (sehr stark). Wähle eine oder mehrere Stärken, z. B. Tempo und Aufgabenverständnis: Alle gewählten werden gleichzeitig ausgeglichen. Nicht eingeschätzte Kinder zählen als 3.'),
      h('ul', { class: 'combo-list', id: 'grp-combo-list' },
        rec.profiles.map((x) => row({ id: x.id, name: x.name, map: x.strengths, sub: sub(x.strengths) })),
        row({ id: 'temp', name: 'Nur diesmal', map: ui.temp, sub: `${sub(ui.temp)}, wird nicht gespeichert` })),
      total >= 2 ? h('p', { class: 'hint combo-note', id: 'grp-combo-note' }, `Kombiniert: ${joinNames(names)}.`)
        : total === 0 ? h('p', { class: 'hint combo-note', id: 'grp-combo-note' }, 'Ohne Stärken wird zufällig gemischt.') : null,
      full ? h('p', { class: 'hint' }, `Mehr als ${MAX_COMBINE} Stärken gleichzeitig sind nicht möglich.`) : null,
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn', id: 'grp-new-profile', type: 'button', disabled: rec.profiles.length >= MAX_PROFILES, onclick: () => newProfileSheet() }, icon('plus', 18), 'Neues Profil')));
  }

  function rulesCard() {
    const shown = rec.rules.slice(0, 3);
    return h('section', { class: 'card-block', 'aria-label': 'Regeln' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Regeln'), h('span', { class: 'subtitle', id: 'grp-rules-count' }, rec.rules.length ? plural(rec.rules.length, 'Regel', 'Regeln') : 'Keine Regeln')),
      rec.rules.length
        ? h('ul', { class: 'rule-list' }, shown.map((r) => h('li', { class: `rule-item ${r.type}` }, icon(r.type === 'apart' ? 'close' : 'check', 16), h('span', {}, ruleText(r)))),
          rec.rules.length > 3 ? h('li', { class: 'hint' }, `und ${rec.rules.length - 3} weitere`) : null)
        : h('p', { class: 'hint' }, 'Zum Beispiel: Anna und Ben nicht zusammen, oder Cem und Dilara immer zusammen. Regeln gelten für alle Einteilungen dieser Klasse.'),
      h('div', { class: 'card-actions' }, h('button', { class: 'btn', id: 'grp-rules', type: 'button', onclick: () => openRulesSheet() }, icon('edit', 18), 'Regeln bearbeiten')));
  }

  function repeatRow() {
    const box = h('input', { type: 'checkbox', class: 'toggle', id: 'grp-avoid', role: 'switch', checked: rec.opts.avoidRepeat });
    box.addEventListener('change', async () => { rec.opts.avoidRepeat = box.checked; await save(); });
    return h('div', { class: 'switch-row card-block slim' }, h('label', { class: 'check-row', for: 'grp-avoid' }, box,
      h('span', { class: 'switch-text' }, h('strong', {}, 'Wechselnde Partner'),
        h('span', { class: 'hint' }, rec.history.length ? 'Kinder, die zuletzt oft zusammen waren, kommen wenn möglich in andere Gruppen.' : 'Wirkt, sobald du eine Einteilung mit „Gruppen merken“ gespeichert hast.'))));
  }

  // ------------------------------------------------------------ Einteilung
  /** Erzeugt eine Einteilung mit den eingestellten Werten und merkt sie in der Seite (ohne zu zeichnen). */
  function generateAndStore() {
    const people = present();
    if (people.length < 2) { toast('Mindestens zwei Kinder müssen dabei sein.'); return false; }
    const ids = people.map((s) => s.id);
    const strengths = dimsFor(ids);
    const res = generateGroups({
      ids, strengths, groupCount: groupCount(), rules: rec.rules, history: rec.opts.avoidRepeat ? pairHistory(rec.history) : new Map(),
    });
    ui.result = { groups: res.groups, strengths, labels: sources().map((d) => d.name), savedId: '', n: ++resultCounter };
    ui.selected = '';
    return true;
  }

  function runGenerate({ scroll = true } = {}) {
    if (!generateAndStore()) return;
    buzz(12);
    draw();
    if (scroll && matchMedia('(max-width: 899px)').matches) { // schmale Anzeige: die Einteilung liegt unter den Einstellungen, also dorthin blättern
      requestAnimationFrame(() => document.getElementById('grp-result')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
    }
  }

  function violationText(v) {
    return v.kind === 'apart'
      ? `${joinNames(v.ids.map(nameOf))} sollten nicht zusammen sein, sind es aber.`
      : `${joinNames(v.ids.map(nameOf))} sollten zusammen sein, sind aber getrennt.`;
  }

  function groupCard(g, gi) {
    const r = ui.result;
    const vals = (id) => r.strengths.map((m) => m[id] ?? DEFAULT_STRENGTH);
    const means = r.strengths.map((m) => (g.length ? g.reduce((s, id) => s + (m[id] ?? DEFAULT_STRENGTH), 0) / g.length : 0));
    const shown = ui.showStrengths && r.strengths.length > 0;
    const kids = g.map((id) => {
      const label = [nameOf(id)];
      const badge = shown ? h('span', { class: `kid-strength${r.strengths.length > 1 ? ' multi' : ''}`, 'aria-label': `Stärke ${vals(id).join(' und ')}` }, vals(id).join('·')) : null;
      return h('li', {}, h('button', {
        class: 'group-kid', type: 'button', 'data-id': id, 'aria-pressed': String(ui.selected === id),
        onclick: () => pickKid(id),
      }, h('span', { class: 'group-kid-name' }, label), badge));
    });
    return h('article', { class: `group-card a-${COLORS[gi % COLORS.length]}`, 'data-group': String(gi + 1) },
      h('header', { class: 'group-head' },
        h('h3', {}, `Gruppe ${gi + 1}`),
        shown ? h('span', { class: 'group-mean', title: 'Durchschnittliche Stärke' }, `Ø ${means.map(decimal).join(' · ')}`) : null),
      h('ul', { class: 'group-kids' }, kids));
  }

  function pickKid(id) {
    const groups = ui.result.groups;
    if (!ui.selected) { ui.selected = id; draw(); return; }
    if (ui.selected === id) { ui.selected = ''; draw(); return; }
    const a = groups.findIndex((g) => g.includes(ui.selected));
    const b = groups.findIndex((g) => g.includes(id));
    if (a === b) { ui.selected = id; draw(); return; } // gleiche Gruppe: neue Auswahl
    groups[a][groups[a].indexOf(ui.selected)] = id;
    groups[b][groups[b].indexOf(id)] = ui.selected;
    ui.selected = '';
    ui.result.savedId = '';
    buzz(8);
    draw();
  }

  function resultBlock() {
    const r = ui.result;
    if (!r) return null;
    const ev = evaluate(r.groups, r.strengths);
    const violations = checkRules(r.groups, rec.rules);
    const tipp = h('p', { class: 'hint' }, 'Zum Tauschen zwei Kinder nacheinander antippen.');
    const hasDims = r.strengths.length > 0;
    const range = ev.dims.map((d) => `${decimal(Math.min(...d.means))} bis ${decimal(Math.max(...d.means))}`);
    const strBtn = !hasDims ? null : h('button', { class: 'btn small', id: 'grp-show-strengths', type: 'button', 'aria-pressed': String(ui.showStrengths), onclick: () => { ui.showStrengths = !ui.showStrengths; draw(); } },
      icon('eye', 18), ui.showStrengths ? 'Stärken ausblenden' : 'Stärken zeigen');
    return h('section', { class: 'group-result', id: 'grp-result', 'aria-label': 'Einteilung' },
      h('div', { class: 'card-head' },
        h('h2', {}, plural(r.groups.length, 'Gruppe', 'Gruppen')),
        ui.showStrengths && hasDims
          ? h('span', { class: `balance ${ev.maxDev <= 0.26 ? 'good' : ev.maxDev <= 0.55 ? 'ok' : 'weak'}`, id: 'grp-balance' }, `${balanceLabel(ev.maxDev)} · Ø ${range.join(' | ')}`)
          : null),
      ui.showStrengths && r.strengths.length > 1
        ? h('p', { class: 'hint', id: 'grp-dims' }, `Reihenfolge der Zahlen: ${(r.labels || []).join(', ')}.`)
        : null,
      violations.length
        ? h('div', { class: 'banner warn', role: 'alert', id: 'grp-violations' }, icon('warn', 20), h('div', {}, h('strong', {}, 'Nicht alle Regeln lassen sich einhalten:'), ...violations.map((v) => h('p', {}, violationText(v)))))
        : null,
      h('div', { class: 'result-actions' },
        h('button', { class: 'btn primary', id: 'grp-regen', type: 'button', onclick: () => runGenerate({ scroll: false }) }, icon('shuffle', 18), 'Neu mischen'),
        h('button', { class: 'btn', id: 'grp-stage', type: 'button', onclick: () => openStage() }, icon('eye', 18), 'Klassenansicht'),
        h('button', { class: 'btn', id: 'grp-save', type: 'button', disabled: !!r.savedId, onclick: () => rememberResult() }, icon('check', 18), r.savedId ? 'Gemerkt' : 'Gruppen merken'),
        h('button', { class: 'btn', id: 'grp-copy', type: 'button', onclick: () => copyResult() }, icon('note', 18), 'Als Text kopieren'),
        strBtn),
      h('div', { class: 'group-grid' }, r.groups.map((g, gi) => groupCard(g, gi))),
      tipp);
  }

  async function rememberResult() {
    const r = ui.result;
    const d = new Date();
    const entry = {
      id: uid(), ts: d.getTime(), groups: r.groups.map((g) => [...g]),
      title: `Einteilung vom ${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}., ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`,
    };
    rec.history = [entry, ...rec.history].slice(0, MAX_HISTORY);
    if (!(await save())) return;
    r.savedId = entry.id;
    toast('Gemerkt. Beim nächsten Mal wechseln die Partner.');
    draw();
  }

  async function copyResult() {
    const text = ui.result.groups.map((g, i) => `Gruppe ${i + 1}: ${g.map(nameOf).join(', ')}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('Gruppen kopiert.');
    } catch {
      const sh = openSheet({ title: 'Gruppen als Text', size: 'small' });
      sh.body.append(h('textarea', { rows: Math.min(14, ui.result.groups.length + 2), readOnly: true, 'aria-label': 'Gruppen als Text' }, text));
      sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
    }
  }

  function openStage() {
    if (present().length < 2) { toast('Mindestens zwei Kinder müssen dabei sein.'); return; }
    openGroupStage({
      className: cls.name,
      nameOf,
      presentIds: () => present().map((s) => s.id),
      plannedCount: () => groupCount(),
      getGroups: () => (ui.result ? ui.result.groups.map((g) => [...g]) : null),
      deal: () => (generateAndStore() ? ui.result.groups.map((g) => [...g]) : null),
      onClose: () => draw(),
    });
  }

  function historyCard() {
    if (!rec.history.length) return null;
    return h('section', { class: 'card-block', 'aria-label': 'Gemerkte Einteilungen' },
      h('div', { class: 'card-head' }, h('h2', {}, 'Gemerkte Einteilungen'), h('span', { class: 'subtitle' }, `${rec.history.length} von ${MAX_HISTORY}`)),
      h('ul', { class: 'history-list' }, rec.history.map((e) => h('li', { class: 'history-item', 'data-id': e.id },
        h('div', { class: 'history-text' }, h('strong', {}, e.title || 'Einteilung'), h('span', { class: 'hint' }, `${plural(e.groups.length, 'Gruppe', 'Gruppen')}, ${plural(e.groups.flat().length, 'Kind', 'Kinder')}`)),
        h('button', { class: 'btn small', type: 'button', onclick: () => showHistory(e) }, 'Anzeigen'),
        h('button', { class: 'icon-btn small danger-ghost', type: 'button', 'aria-label': `${e.title || 'Einteilung'} löschen`, onclick: async () => {
          rec.history = rec.history.filter((x) => x.id !== e.id);
          if (await save()) draw();
        } }, icon('trash', 18)))))
    );
  }

  function showHistory(e) {
    const ids = e.groups.flat();
    ui.result = { groups: e.groups.map((g) => g.filter((id) => byId.has(id))).filter((g) => g.length), strengths: dimsFor(ids), labels: sources().map((d) => d.name), savedId: e.id, n: ++resultCounter };
    ui.selected = '';
    draw();
    if (matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => document.getElementById('grp-result')?.scrollIntoView({ block: 'start' }));
  }

  // ------------------------------------------------------------ Fenster: Stärken
  function openStrengthSheet(p = null) { // p: ein gespeichertes Profil, null = „nur diesmal“
    const sh = openSheet({ title: p ? `Stärken: ${p.name}` : 'Stärken (nur diesmal)', subtitle: 'Wie stark arbeitet das Kind in diesem Bereich?', size: 'wide', onClose: () => draw() });
    const map = p ? p.strengths : ui.temp;
    const err = h('div');
    const persist = async () => { if (p) { const ok = await save(); if (!ok) err.replaceChildren(errorText('Nicht gespeichert.')); } };
    const legend = h('ul', { class: 'strength-legend' }, LEVELS.map((l) => h('li', {}, h('b', {}, String(l)), ` ${STRENGTH_TEXT[l]}`)));
    const rows = students.map((s) => {
      const group = h('div', { class: 'strength-pick', role: 'group', 'aria-label': `Stärke von ${s.name}` });
      const paint = () => {
        clear(group);
        const cur = map[s.id];
        for (const l of LEVELS) {
          group.append(h('button', {
            class: 'strength-btn', type: 'button', 'data-s': s.id, 'data-l': String(l), 'aria-pressed': String(cur === l), 'aria-label': `${s.name}: Stärke ${l}`,
            onclick: async () => { map[s.id] = l; paint(); await persist(); },
          }, String(l)));
        }
      };
      paint();
      return h('li', { class: `strength-row${ui.absent.has(s.id) ? ' away' : ''}` }, h('span', { class: 'strength-name' }, s.name), group);
    });
    sh.body.append(
      legend,
      h('ul', { class: 'strength-list' }, rows),
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn', type: 'button', onclick: async () => { for (const s of students) map[s.id] = DEFAULT_STRENGTH; await persist(); sh.close(); openStrengthSheet(p); } }, 'Alle auf 3 setzen')),
      p ? h('div', { class: 'field-row' },
        field('Name des Profils', (() => {
          const inp = h('input', { type: 'text', id: 'grp-profile-name', value: p.name, maxLength: 40, autocomplete: 'off' });
          inp.addEventListener('change', async () => { p.name = inp.value.trim() || p.name; inp.value = p.name; sh.setTitle(`Stärken: ${p.name}`); await persist(); });
          return inp;
        })()),
        h('div', { class: 'field' }, h('span', { class: 'label' }, 'Profil'), h('button', { class: 'btn danger-outline', id: 'grp-delete-profile', type: 'button', onclick: async () => {
          if (!(await confirmDialog({ title: `Profil „${p.name}“ löschen?`, message: 'Die gespeicherten Stärken dieses Profils gehen verloren. Andere Profile bleiben.', confirmLabel: 'Löschen', danger: true }))) return;
          rec.profiles = rec.profiles.filter((x) => x.id !== p.id);
          rec.opts.profileIds = rec.opts.profileIds.filter((x) => x !== p.id);
          await save();
          sh.close();
        } }, icon('trash', 18), 'Profil löschen')))
        : h('p', { class: 'hint' }, 'Diese Einschätzung gilt nur für die nächste Einteilung und wird nicht gespeichert. Mit „Als Profil speichern“ kannst du sie behalten.'),
      err);
    if (!p) {
      sh.setActions(
        h('button', { class: 'btn', id: 'grp-save-profile', type: 'button', disabled: rec.profiles.length >= MAX_PROFILES, onclick: () => { sh.close(); newProfileSheet({ strengths: { ...ui.temp }, fromTemp: true }); } }, 'Als Profil speichern'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
    } else {
      sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
    }
  }

  function newProfileSheet({ strengths = {}, fromTemp = false } = {}) {
    const sh = openSheet({ title: 'Neues Profil', subtitle: 'Zum Beispiel Mathe, Lesen oder Sport', size: 'small' });
    const name = h('input', { type: 'text', id: 'grp-new-name', maxLength: 40, autocomplete: 'off', placeholder: 'z. B. Mathe' });
    const err = h('div');
    const create = async () => {
      const value = name.value.trim();
      if (!value) { err.replaceChildren(errorText('Bitte gib dem Profil einen Namen.')); return; }
      if (rec.profiles.length >= MAX_PROFILES) { err.replaceChildren(errorText(`Mehr als ${MAX_PROFILES} Profile sind nicht möglich.`)); return; }
      const p = { id: uid(), name: value, strengths };
      rec.profiles.push(p);
      if (fromTemp) rec.opts.temp = false; // die Einschätzung ist jetzt ein Profil
      rec.opts.profileIds = [...rec.opts.profileIds, p.id].slice(-MAX_COMBINE);
      if (!(await save())) return;
      sh.close();
      draw();
      if (!Object.keys(strengths).length) openStrengthSheet(p);
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); create(); } });
    sh.body.append(field('Name', name), err);
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), h('button', { class: 'btn primary', id: 'grp-create-profile', type: 'button', onclick: create }, 'Anlegen'));
    name.focus();
  }

  // ------------------------------------------------------------ Fenster: Regeln
  function openRulesSheet() {
    const sh = openSheet({ title: 'Regeln', subtitle: 'Gelten für alle Einteilungen dieser Klasse', size: 'wide', onClose: () => draw() });
    const list = h('ul', { class: 'rule-edit-list' });
    const err = h('div');
    let type = 'apart';
    const chosen = new Set();

    const paintList = () => {
      clear(list);
      if (!rec.rules.length) list.append(h('li', { class: 'hint' }, 'Noch keine Regeln.'));
      for (const r of rec.rules) {
        list.append(h('li', { class: `rule-item ${r.type}`, 'data-id': r.id },
          icon(r.type === 'apart' ? 'close' : 'check', 16),
          h('span', { class: 'rule-text' }, ruleText(r)),
          h('button', { class: 'icon-btn small danger-ghost', type: 'button', 'aria-label': `Regel löschen: ${ruleText(r)}`, onclick: async () => {
            rec.rules = rec.rules.filter((x) => x.id !== r.id);
            if (await save()) paintList();
          } }, icon('trash', 18))));
      }
    };
    const typeBtn = (t, label) => h('button', {
      class: 'seg', type: 'button', 'data-type': t, 'aria-pressed': String(type === t),
      onclick: () => { type = t; paintForm(); },
    }, label);
    const form = h('div', { class: 'rule-form' });
    const paintForm = () => {
      clear(form);
      form.append(
        h('div', { class: 'segmented', role: 'group', 'aria-label': 'Art der Regel' }, typeBtn('apart', 'Nicht zusammen'), typeBtn('together', 'Immer zusammen')),
        h('p', { class: 'hint' }, type === 'apart' ? 'Die gewählten Kinder kommen nie in dieselbe Gruppe.' : 'Die gewählten Kinder kommen immer in dieselbe Gruppe.'),
        h('div', { class: 'present-chips rule-chips' }, students.map((s) => h('button', {
          class: 'chip', type: 'button', 'data-id': s.id, 'aria-pressed': String(chosen.has(s.id)),
          onclick: () => { if (chosen.has(s.id)) chosen.delete(s.id); else chosen.add(s.id); paintForm(); },
        }, s.name))),
        h('button', { class: 'btn primary', id: 'grp-add-rule', type: 'button', disabled: chosen.size < 2 || rec.rules.length >= MAX_RULES, onclick: async () => {
          rec.rules.push({ id: uid(), type, ids: [...chosen] });
          chosen.clear();
          if (await save()) { paintList(); paintForm(); }
        } }, icon('plus', 18), chosen.size < 2 ? 'Wähle mindestens zwei Kinder' : 'Regel hinzufügen'));
    };
    paintList();
    paintForm();
    sh.body.append(list, h('hr', { class: 'rule' }), h('h3', { class: 'sheet-section' }, 'Neue Regel'), form, err);
    sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
  }

  // ------------------------------------------------------------ Seite zeichnen
  function draw() {
    clear(main);
    if (students.length < 2) {
      main.append(h('section', { class: 'empty' }, h('h2', {}, 'Zu wenige Kinder'), h('p', {}, 'Für Gruppen braucht die Klasse mindestens zwei Kinder.'),
        h('a', { class: 'btn primary', href: `#/c/${cls.id}/verwalten` }, 'Kinder hinzufügen')));
      return;
    }
    const canGo = present().length >= 2;
    main.append(h('div', { class: 'groups-layout' },
      h('div', { class: 'groups-setup' },
        whoCard(), countCard(), strengthCard(), rulesCard(), repeatRow(),
        h('button', { class: 'btn primary big block', id: 'grp-generate', type: 'button', disabled: !canGo, onclick: () => runGenerate() }, icon('shuffle', 22), 'Gruppen bilden'),
        h('button', { class: 'btn big block', id: 'grp-stage-open', type: 'button', disabled: !canGo, onclick: () => openStage() }, icon('eye', 22), 'Klassenansicht mit Auslosung'),
        historyCard()),
      h('div', { class: 'groups-out' }, resultBlock() || h('section', { class: 'card-block groups-hint' }, h('p', { class: 'hint' }, 'Hier erscheint die Einteilung. Sie wirkt zufällig und ist so ausgeglichen wie möglich.')))));
  }
  draw();
}

let resultCounter = 0;
