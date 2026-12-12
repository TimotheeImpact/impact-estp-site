/* Service worker d'Impact ESTP (enregistré par assets/js/appli.js et assets/js/notifs.js).
   1. Notifications envoyées par la fonction Supabase « notifs ».
   2. Hors connexion (Timo, 12 déc. 2026) : les pages et fichiers du site déjà vus sont gardés sur le téléphone.
      Pages : réseau d'abord, copie gardée si pas de réseau. Fichiers (CSS, JS, images) : copie d'abord, mise à jour en fond.
      Les vidéos et tout ce qui vient d'un autre site (Supabase, YouTube…) ne sont jamais gardés. */
var CACHE = 'impact-v1';
var PREMIERES = ['/', '/evenements/', '/stages/', '/mon-profil/'];
var MAX = 200;

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(PREMIERES).catch(function () { /* hors ligne à l'installation */ }); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

var garder = function (req, rep) {
  if (!rep || !rep.ok || rep.type !== 'basic') return;
  var copie = rep.clone();
  caches.open(CACHE).then(function (c) {
    return c.put(req, copie).then(function () { return c.keys(); }).then(function (k) {
      // On garde au plus MAX éléments : les plus anciens partent.
      for (var i = 0; i < k.length - MAX; i++) c.delete(k[i]);
    });
  });
};

var pageHorsLigne = function () {
  return new Response('<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Impact ESTP</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1a1f;color:#e8f0f2;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
    '<div><p style="font-size:1.3rem;font-weight:700;margin:0 0 8px">Pas de connexion</p><p style="margin:0;opacity:.8">Cette page n\'est pas encore enregistrée sur ton téléphone.</p></div></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.(mp4|webm|mov|m4a|mp3|pdf)$/i.test(url.pathname) || req.headers.has('range')) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (rep) { garder(req, rep); return rep; }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || pageHorsLigne(); });
    }));
    return;
  }
  e.respondWith(caches.match(req).then(function (enCache) {
    var reseau = fetch(req).then(function (rep) { garder(req, rep); return rep; });
    if (enCache) { reseau.catch(function () { /* rien */ }); return enCache; }
    return reseau.catch(function () {
      // Même fichier avec un autre numéro de version (?v=…) : mieux que rien hors connexion.
      return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || Response.error(); });
    });
  }));
});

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
