// Hell, dunkel oder wie das Gerät. Die Arbeit macht js/scheme-boot.js (läuft schon vor dem ersten Bild).

export const SCHEMES = [
  { key: 'light', name: 'Hell', icon: 'sun' },
  { key: 'dark', name: 'Dunkel', icon: 'moon' },
  { key: 'auto', name: 'Automatisch', icon: null },
];

export const getScheme = () => window.__taScheme.get();
export const setScheme = (key) => window.__taScheme.set(key);
