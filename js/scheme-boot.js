// Hell oder dunkel: läuft im <head> vor dem ersten Bild, damit nichts aufblitzt (deshalb kein Modul).
// Die Wahl liegt im localStorage, weil die Datenbank dafür zu spät antwortet. Sie enthält keine Daten über Kinder.
// Ergebnis: data-scheme="light" oder "dark" am <html>, danach richten sich alle Farben in css/style.css.
(function () {
  var KEY = 'teachassist.scheme';
  var MODES = ['light', 'dark', 'auto'];
  var query = window.matchMedia('(prefers-color-scheme: dark)');
  var mode = 'auto';
  try {
    var saved = localStorage.getItem(KEY);
    if (MODES.indexOf(saved) >= 0) mode = saved;
  } catch (e) { /* Speicher gesperrt: wie das Gerät */ }

  // In der Android-App fragt die Seite die Hülle, denn eine feste Wahl überdeckt dort die Einstellung des Geräts.
  function deviceDark() {
    var b = window.KopfnotenAndroid;
    if (b && typeof b.isDeviceDark === 'function') {
      try { return !!b.isDeviceDark(); } catch (e) { /* ältere Hülle */ }
    }
    return query.matches;
  }

  function apply() {
    var dark = mode === 'dark' || (mode === 'auto' && deviceDark());
    document.documentElement.setAttribute('data-scheme', dark ? 'dark' : 'light');
    window.dispatchEvent(new Event('schemechange'));
  }

  function tellShell() {
    var b = window.KopfnotenAndroid;
    if (b && typeof b.setColorScheme === 'function') {
      try { b.setColorScheme(mode); } catch (e) { /* ältere Hülle */ }
    }
  }

  window.__taScheme = {
    get: function () { return mode; },
    /** Übernimmt die Wahl sofort. Gibt false zurück, wenn sie sich nicht merken ließ. */
    set: function (next) {
      if (MODES.indexOf(next) < 0) return false;
      mode = next;
      tellShell();
      apply();
      try { localStorage.setItem(KEY, next); return true; } catch (e) { return false; }
    },
  };
  window.__kopfDeviceScheme = apply; // die Android-App meldet, dass das Gerät umgeschaltet hat
  if (query.addEventListener) query.addEventListener('change', apply);
  else if (query.addListener) query.addListener(apply);
  tellShell();
  apply();
})();
