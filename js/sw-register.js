// sw-register.js – Service Worker registrieren (externe Datei wegen CSP script-src 'self')

"use strict";

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('✅ Service Worker registriert', reg.scope))
      .catch(err => console.log('❌ Service Worker Registrierung fehlgeschlagen', err));
  });
}
