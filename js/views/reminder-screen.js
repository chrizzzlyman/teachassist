// Vollbild-Hinweis für Erinnerungen: Titel, Zeit und Klasse über den ganzen Bildschirm, solange TeachAssist offen ist.
// Gezeigt wird nie etwas über Kinder (Titel und Klasse kommen aus dem Termin). Bei gesperrter App erscheint er nicht;
// dann meldet sich die normale Mitteilung (Android-App: die Vollbild-Mitteilung des Systems).

import { h } from '../util.js';
import { icon } from '../ui.js';
import { isLocked } from './lock.js';

const ROUTE = /^#\/[\w\-/]{0,80}$/;
let current = null; // { el, items, previousFocus }

function paint() {
  const { el, items } = current;
  const item = items[0];
  el.querySelector('.rs-kind').textContent = item.kind === 'task' ? 'Aufgabe' : 'Termin';
  el.querySelector('.rs-clock').textContent = item.clock || item.day || '';
  el.querySelector('.rs-title').textContent = item.title || 'Erinnerung';
  el.querySelector('.rs-meta').textContent = [item.clock ? item.day : '', item.end ? `bis ${item.end} Uhr` : '', item.cls].filter(Boolean).join(' · ');
  const more = el.querySelector('.rs-more');
  more.hidden = items.length < 2;
  more.textContent = items.length < 2 ? '' : `${items.length - 1} weitere Erinnerung${items.length === 2 ? '' : 'en'} warten`;
  el.querySelector('#rs-open').hidden = !(item.route && ROUTE.test(item.route));
}

function close() {
  if (!current) return;
  const { el, previousFocus } = current;
  current.items.shift();
  if (current.items.length) { paint(); return; }
  current = null;
  document.removeEventListener('keydown', onKey, true);
  el.remove();
  const app = document.getElementById('app');
  if (app) app.inert = false;
  if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
}

function onKey(e) {
  if (!current) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
  if (e.key === 'Tab') { // Fokus bleibt im Hinweis
    const buttons = [...current.el.querySelectorAll('button')].filter((b) => !b.hidden);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
}

/** Zeigt den Hinweis. false = nicht möglich (App ist gesperrt): dann soll die normale Mitteilung kommen. */
export function showReminderScreen(item) {
  if (isLocked()) return false;
  const entry = {
    kind: item.kind === 'task' ? 'task' : 'event',
    title: String(item.title || '').slice(0, 200),
    day: String(item.day || '').slice(0, 40),
    clock: String(item.clock || '').slice(0, 40),
    end: String(item.end || '').slice(0, 10),
    cls: String(item.cls || '').slice(0, 60),
    route: typeof item.route === 'string' ? item.route : '',
    at: Number(item.at) || 0,
  };
  if (current) { current.items.push(entry); paint(); return true; }
  const el = h('div', { class: 'rs-overlay', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'rs-title', tabindex: '-1' },
    h('div', { class: 'rs-card' },
      h('p', { class: 'rs-kind' }),
      h('p', { class: 'rs-clock' }),
      h('h2', { class: 'rs-title', id: 'rs-title' }),
      h('p', { class: 'rs-meta' }),
      h('p', { class: 'rs-more', hidden: true, role: 'status' }),
      h('div', { class: 'rs-actions' },
        h('button', { class: 'btn primary big', id: 'rs-ok', type: 'button', onclick: () => close() }, icon('check', 22), 'Verstanden'),
        h('button', { class: 'btn big', id: 'rs-open', type: 'button', onclick: () => { const route = current && current.items[0].route; close(); if (route && ROUTE.test(route)) location.hash = route; } }, 'Öffnen'))));
  current = { el, items: [entry], previousFocus: document.activeElement };
  document.body.append(el);
  const app = document.getElementById('app');
  if (app) app.inert = true;
  document.addEventListener('keydown', onKey, true);
  paint();
  el.querySelector('#rs-ok').focus({ preventScroll: true });
  try { if (navigator.vibrate) navigator.vibrate([220, 120, 220]); } catch { /* nicht überall erlaubt */ }
  return true;
}

export const isReminderScreenOpen = () => !!current;
