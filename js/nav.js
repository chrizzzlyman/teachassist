// Merkt sich, von wo aus man in eine Klasse gekommen ist, damit der Zurück-Pfeil wieder dorthin führt.

/**
 * null (kein besonderer Weg), 'start' (Kachel im Startmenü), 'klassen' (Klassenliste),
 * 'abgabe' (Abgabelisten aller Klassen) oder 'hausaufgaben' (Hausaufgaben aller Klassen).
 */
let origin = null;

export const getOrigin = () => origin;
export const setOrigin = (value) => { origin = value; };

/** Bereich der Klasse, aus dem man "Kinder und Zeiträume verwalten" geöffnet hat: 'kopfnoten' oder 'hausaufgaben'. */
let section = 'kopfnoten';

export const setSection = (value) => { section = value; };

/** Ziel des Zurück-Pfeils in "Verwalten": der Bereich, aus dem man gekommen ist. */
export function backToSection(classId) {
  return section === 'hausaufgaben'
    ? { href: `#/c/${classId}/hausaufgaben`, label: 'Zurück zu den Hausaufgaben' }
    : { href: `#/c/${classId}`, label: 'Zurück zu den Kopfnoten' };
}

/** Ziel des Zurück-Pfeils in Kopfnoten, Hausaufgaben und den anderen Bereichen der Klasse. */
export function backFromClass() {
  if (origin === 'klassen') return { href: '#/klassen', label: 'Zur Klassenliste' };
  if (origin === 'hausaufgaben') return { href: '#/hausaufgaben', label: 'Zu den Hausaufgaben aller Klassen' };
  if (origin === 'abgabe') return { href: '#/abgabe', label: 'Zu den Abgabelisten aller Klassen' };
  return { href: '#/', label: 'Zum Startmenü' };
}
