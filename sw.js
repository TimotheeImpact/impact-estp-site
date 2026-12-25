/* Service worker d'Impact ESTP (enregistré par assets/js/appli.js et assets/js/notifs.js).
   1. Notifications envoyées par la fonction Supabase « notifs ».
   2. Hors connexion (Timo, 12 et 16 déc. 2026) : garder le maximum sur le téléphone.
      - Pages du site : réseau d'abord, copie gardée si pas de réseau ou réseau trop lent (0,6 s).
      - Fichiers du site (CSS, JS, images) : copie d'abord, mise à jour en fond.
      - Données du compte (Supabase : assos, billets, profil, sport…) : réseau d'abord, dernière copie si pas de réseau.
        Une copie par compte (identifiant lu dans le jeton), effacée à la déconnexion. Seules les lectures sont gardées.
      - Logos et affiches des assos (stockage Supabase public) et vignettes YouTube : copie d'abord.
      - Préchargement en fond, une fois par jour, des onglets principaux (demandé par appli.js, Wi-Fi et données mobiles).
      Les vidéos ne sont jamais gardées (trop lourdes) : leur image (affiche, vignette) s'affiche à la place. */
var CACHE = 'impact-v1';
var DONNEES = 'impact-donnees-v1';
var PREMIERES = ['/', '/evenements/', '/stages/', '/mon-profil/'];
var MAX = 400;
var MAX_DONNEES = 400;
var SUPA = 'https://unongkmijrgveiwumrmt.supabase.co';
// Fonctions Supabase qui ne font que lire : leur réponse peut être gardée. Les autres (prendre un billet, voter…) jamais.
var RPC_LECTURE = ['abonnes_asso', 'asso_a_responsable', 'asso_adherents', 'asso_billets', 'asso_equipe', 'asso_sondages_resultats',
  'assos_liste', 'barometre', 'billets_places', 'classement_resultats', 'communaute_chiffres', 'est_eleve', 'forum_liste',
  'forum_sujet', 'ma_page_entreprise', 'mes_assos_gerees', 'mes_badges', 'mes_demandes_assos', 'mes_filleuls',
  'mes_stats_entreprise', 'mon_classement', 'mon_ecole', 'page_entreprise', 'reels_commentaires_lire', 'reels_compteurs',
  'retours_liste', 'retours_resume', 'sondage_actuel'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(PREMIERES).catch(function () { /* hors ligne à l'installation */ }); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (k) { return k !== CACHE && k !== DONNEES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

var ranger = function (nom, cle, rep, max) {
  return caches.open(nom).then(function (c) {
    return c.put(cle, rep).then(function () { return c.keys(); }).then(function (k) {
      // On garde au plus max éléments : les plus anciens partent.
      for (var i = 0; i < k.length - max; i++) c.delete(k[i]);
    });
  });
};
var garder = function (req, rep) {
  if (!rep || !rep.ok || rep.type !== 'basic') return;
  ranger(CACHE, req, rep.clone(), MAX);
};

var pageHorsLigne = function () {
  return new Response('<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Impact ESTP</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1a1f;color:#e8f0f2;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
    '<div><p style="font-size:1.3rem;font-weight:700;margin:0 0 8px">Pas de connexion</p><p style="margin:0;opacity:.8">Cette page n\'est pas encore enregistrée sur ton téléphone.</p></div></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};


/* ---------- Données du compte (Supabase) ---------- */
var compteDe = function (req) {
  // Le jeton « Bearer » porte l'identifiant du compte (champ sub) ; sans compte : « anon ».
  try {
    var j = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').split('.')[1];
    if (!j) return 'anon';
    var p = JSON.parse(atob(j.replace(/-/g, '+').replace(/_/g, '/')));
    return (p && typeof p.sub === 'string' && /^[0-9a-f-]{36}$/.test(p.sub)) ? p.sub : 'anon';
  } catch (e) { return 'anon'; }
};
var empreinte = function (t) {
  var h = 5381;
  for (var i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '-' + t.length;
};
var prevenir = function (e, quand) {
  if (!e.clientId) return;
  self.clients.get(e.clientId).then(function (c) { if (c) c.postMessage({ type: 'impact-copie', t: quand }); });
};
var donnees = function (e, url) {
  var req = e.request;
  var lecture = req.method === 'GET' && url.pathname.indexOf('/rest/v1/') === 0 && url.pathname.indexOf('/rest/v1/rpc/') !== 0;
  var rpc = req.method === 'POST' && RPC_LECTURE.indexOf(url.pathname.replace('/rest/v1/rpc/', '')) !== -1 && url.pathname.indexOf('/rest/v1/rpc/') === 0;
  if (!lecture && !rpc) return false;
  var corps = rpc ? req.clone().text() : Promise.resolve('');
  e.respondWith(corps.then(function (texte) {
    var cle = new Request(self.location.origin + '/__donnees/' + compteDe(req) + '/' + empreinte(req.method + ' ' + url.pathname + url.search + ' ' + texte));
    var copie = function () {
      return caches.open(DONNEES).then(function (c) { return c.match(cle); }).then(function (r) {
        if (r) prevenir(e, Number(r.headers.get('X-Impact-Copie')) || 0);
        return r;
      });
    };
    var reseau = fetch(req).then(function (rep) {
      if (rep.ok && rep.status === 200) {
        rep.clone().text().then(function (b) {
          if (b.length > 500000) return;
          var h = { 'Content-Type': rep.headers.get('Content-Type') || 'application/json', 'X-Impact-Copie': String(Date.now()) };
          if (rep.headers.get('Content-Range')) h['Content-Range'] = rep.headers.get('Content-Range');
          return ranger(DONNEES, cle, new Response(b, { status: 200, headers: h }), MAX_DONNEES);
        }).catch(function () { /* rien */ });
      }
      return rep;
    });
    // Réseau trop lent (plus de 4 s) : la dernière copie s'affiche ; la réponse fraîche est gardée pour la prochaine fois.
    return new Promise(function (ok, ko) {
      var fini = false;
      var finir = function (r) { if (!fini && r) { fini = true; ok(r); } };
      var minuteur = setTimeout(function () { copie().then(finir); }, 4000);
      reseau.then(function (rep) { clearTimeout(minuteur); finir(rep); }).catch(function (err) {
        clearTimeout(minuteur);
        copie().then(function (r) { if (r) finir(r); else if (!fini) { fini = true; ko(err); } });
      });
    });
  }));
  return true;
};
var sansCors = false;
var images = function (e, url) {
  if (e.request.method !== 'GET') return false;
  if (url.origin === SUPA && url.pathname.indexOf('/storage/v1/object/public/') !== 0) return false;
  // Logos et affiches : copie d'abord. On les redemande en CORS (Supabase l'autorise) pour ne pas garder de réponses opaques.
  e.respondWith(caches.open(DONNEES).then(function (c) {
    return c.match(url.href).then(function (r) {
      if (r) return r;
      if (sansCors && url.origin !== SUPA) return fetch(e.request);
      return fetch(url.href, { mode: 'cors', credentials: 'omit' }).then(function (rep) {
        if (rep.ok) ranger(DONNEES, url.href, rep.clone(), MAX_DONNEES);
        return rep;
      }).catch(function () { if (url.origin !== SUPA) sansCors = true; return fetch(e.request); });
    });
  }));
  return true;
};

self.addEventListener('message', function (e) {
  var d = e.data || {};
  // Déconnexion : les copies des données du compte sont effacées.
  if (d.type === 'impact-oublier') e.waitUntil(caches.delete(DONNEES));
  // Préchargement des onglets principaux (une fois par jour, décidé par appli.js).
  if (d.type === 'impact-precharger' && Array.isArray(d.pages)) {
    var pages = d.pages.filter(function (p) { return typeof p === 'string' && /^\/[A-Za-z0-9_\-\/.]*$/.test(p); }).slice(0, 80);
    e.waitUntil(caches.open(CACHE).then(function (c) {
      return pages.reduce(function (suite, p) {
        return suite.then(function () {
          return fetch(p, { credentials: 'same-origin' }).then(function (rep) {
            if (rep.ok && rep.type === 'basic') return c.put(p, rep);
          }).catch(function () { /* rien */ });
        });
      }, Promise.resolve());
    }));
  }
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var url = new URL(req.url);
  if (url.origin === SUPA) { if (!donnees(e, url)) images(e, url); return; }
  // Vignettes des vidéos YouTube : gardées, pour avoir au moins l'image hors connexion.
  if (url.origin === 'https://i.ytimg.com') { images(e, url); return; }
  if (req.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  if (/\.(mp4|webm|mov|m4a|mp3|pdf)$/i.test(url.pathname) || req.headers.has('range')) return;

  // Pages : réseau d'abord, mais si le réseau traîne plus de 0,6 s (métro, amphi ; 1,5 s avant le 25 déc.), la copie gardée s'affiche
  // tout de suite ; la page fraîche est quand même enregistrée pour la prochaine fois.
  if (req.mode === 'navigate') {
    var reseau = fetch(req).then(function (rep) { garder(req, rep); return rep; });
    var copie = function () { return caches.match(req, { ignoreSearch: true }); };
    e.respondWith(new Promise(function (ok) {
      var fini = false;
      var finir = function (r) { if (!fini && r) { fini = true; ok(r); } };
      var minuteur = setTimeout(function () { copie().then(finir); }, 600);
      reseau.then(function (rep) { clearTimeout(minuteur); finir(rep); }).catch(function () {
        clearTimeout(minuteur);
        copie().then(function (r) { finir(r || pageHorsLigne()); });
      });
    }));
    e.waitUntil(reseau.catch(function () { /* hors ligne */ }));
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

var STOCKAGE_ASSOS = 'https://unongkmijrgveiwumrmt.supabase.co/storage/v1/object/public/assos/';
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { corps: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titre || 'Impact ESTP', {
    body: d.corps || '',
    // Android affiche déjà le logo de l'appli à gauche : pas de second logo à droite (Timo, 14 déc.).
    // Petite icône de la barre d'état : l'immeuble et la feuille en blanc (au lieu de la cloche).
    // Notification d'une asso : son logo à droite (Timo, 15 déc.), seulement depuis notre stockage Supabase.
    icon: (typeof d.icone === 'string' && d.icone.indexOf(STOCKAGE_ASSOS) === 0) ? d.icone
      : /Android/i.test(self.navigator.userAgent) ? undefined : '/assets/img/icon-app-192.png',
    badge: '/assets/img/badge-notif.png',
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
