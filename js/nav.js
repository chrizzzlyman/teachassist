// Merkt sich, von wo aus man in eine Klasse gekommen ist, damit der Zurück-Pfeil wieder dorthin führt.

/**
 * null (kein besonderer Weg), 'start' (Kachel im Startmenü),
 * 'abgabe' (Abgabelisten aller Klassen) oder 'hausaufgaben' (Hausaufgaben aller Klassen).
 */
let origin = null;

export const getOrigin = () => origin;
export const setOrigin = (value) => { origin = value; };

/** Von wo aus man "Verwalten" geöffnet hat: 'klassen' (Klassenübersicht), 'kopfnoten', 'hausaufgaben' oder 'gruppen'. */
let section = 'klassen';

export const setSection = (value) => { section = value; };

/** Ziel des Zurück-Pfeils in "Verwalten": die Klassenübersicht oder der Bereich, aus dem man gekommen ist. */
export function backToSection(classId) {
  if (section === 'hausaufgaben') return { href: `#/c/${classId}/hausaufgaben`, label: 'Zurück zu den Hausaufgaben' };
  if (section === 'gruppen') return { href: `#/c/${classId}/gruppen`, label: 'Zurück zu den Gruppen' };
  if (section === 'kopfnoten') return { href: `#/c/${classId}`, label: 'Zurück zu den Kopfnoten' };
  return { href: '#/klassen', label: 'Zur Klassenübersicht' };
}

/** Ziel des Zurück-Pfeils in Kopfnoten, Hausaufgaben und den anderen Bereichen der Klasse. */
export function backFromClass() {
  if (origin === 'hausaufgaben') return { href: '#/hausaufgaben', label: 'Zu den Hausaufgaben aller Klassen' };
  if (origin === 'abgabe') return { href: '#/abgabe', label: 'Zu den Abgabelisten aller Klassen' };
  return { href: '#/', label: 'Zum Startmenü' };
}
