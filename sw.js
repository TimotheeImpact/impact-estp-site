/* Service worker d'Impact ESTP : affiche les notifications envoyées par la fonction Supabase « notifs »
   (supabase/functions/notifs/index.ts). Ne met rien en cache pour l'instant. Enregistré par assets/js/notifs.js. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { corps: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titre || 'Impact ESTP', {
    body: d.corps || '',
    icon: '/assets/img/icon-app-192.png',
    tag: d.tag || undefined,
    data: { url: d.url || '/' }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var cible = '/';
  try {
    var u = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin);
    if (u.origin === self.location.origin) cible = u.href;
  } catch (err) { /* page d'accueil */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (liste) {
    for (var i = 0; i < liste.length; i++) {
      if (liste[i].url === cible && 'focus' in liste[i]) return liste[i].focus();
    }
    return self.clients.openWindow(cible);
  }));
});
