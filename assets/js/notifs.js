/* Notifications sur le téléphone (Mon profil) : l'élève les active, le téléphone s'abonne (Web Push),
   l'abonnement est rangé dans notifs_abonnements (supabase/19-notifications.sql), la fonction « notifs » envoie.
   Le service worker /sw.js affiche les notifications. Sur iPhone : seulement depuis l'appli installée (iOS 16.4+).
   Trusted Types : l'adresse du service worker passe par la politique « impact-sw », qui n'accepte que /sw.js.
   Aucun HTML écrit depuis ce script : uniquement textContent. */
(function () {
  'use strict';
  var bloc = document.getElementById('notifs');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('notifs-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  if (!cfg.url || !cfg.cle) return;
  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var lire = function () {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  var jeton = function () {
    var s = lire();
    if (!s) return Promise.reject(new Error('session'));
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { if (!r.ok) throw new Error('session'); return r.json(); }).then(function (n) {
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE, JSON.stringify(neuve)); } catch (e) { /* rien */ }
      return neuve;
    });
  };
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = Object.assign({ apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, o.headers || {});
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body });
    });
  };
  var $ = function (id) { return document.getElementById(id); };
  var msg = $('nt-msg');
  var message = function (texte, type) {
    msg.textContent = texte || '';
    msg.hidden = !texte;
    msg.classList.toggle('erreur', type === 'erreur');
    msg.classList.toggle('ok', type === 'ok');
  };
  var langue = (document.documentElement.lang || 'fr').slice(0, 2);
  if (['fr', 'en', 'it', 'de'].indexOf(langue) === -1) langue = 'fr';

  var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  var installee = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  var possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  // Politique Trusted Types partagée avec appli.js (une seule politique « impact-sw » par page).
  var politique = window.impactPolitiqueSw || null;
  try {
    if (!politique && window.trustedTypes && window.trustedTypes.createPolicy) {
      politique = window.impactPolitiqueSw = window.trustedTypes.createPolicy('impact-sw', {
        createScriptURL: function (u) { if (u !== '/sw.js') throw new Error('adresse refusée'); return u; }
      });
    }
  } catch (e) { politique = null; }
  var enregistrer = function () {
    return navigator.serviceWorker.register(politique ? politique.createScriptURL('/sw.js') : '/sw.js', { scope: '/' });
  };

  var b64 = function (s) {
    var p = '='.repeat((4 - s.length % 4) % 4);
    var brut = window.atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(brut.length);
    for (var i = 0; i < brut.length; i++) out[i] = brut.charCodeAt(i);
    return out;
  };

  var montrer = function (etat) {
    // etat : activer | actives | bloquees | installer
    $('nt-activer').hidden = etat !== 'activer';
    $('nt-tester').hidden = etat !== 'actives';
    $('nt-couper').hidden = etat !== 'actives';
    $('nt-installer').hidden = etat !== 'installer';
    $('nt-etat').textContent = txt('etat_' + etat);
    bloc.classList.toggle('notifs-ok', etat === 'actives');
    bloc.hidden = false;
  };

  var abonnementActuel = function () {
    return navigator.serviceWorker.getRegistration('/').then(function (reg) {
      return reg ? reg.pushManager.getSubscription() : null;
    });
  };

  var activer = function () {
    var b = $('nt-activer');
    b.disabled = true;
    message(txt('patience'));
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { b.disabled = false; message(''); montrer(p === 'denied' ? 'bloquees' : 'activer'); throw new Error('refus'); }
      return Promise.all([
        enregistrer().then(function () { return navigator.serviceWorker.ready; }),
        fetch(cfg.url + '/functions/v1/notifs?cle', { headers: { apikey: cfg.cle } }).then(function (r) { if (!r.ok) throw new Error('cle'); return r.json(); })
      ]);
    }).then(function (res) {
      var reg = res[0], cle = res[1] && res[1].cle;
      if (!cle) throw new Error('cle');
      return reg.pushManager.getSubscription().then(function (ancien) {
        return ancien || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cle) });
      });
    }).then(function (abo) {
      var j = abo.toJSON();
      var s = lire();
      return api('/rest/v1/notifs_abonnements?on_conflict=endpoint', {
        method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({ etudiant_id: s.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, langue: langue })
      });
    }).then(function (r) {
      b.disabled = false;
      if (!r.ok && r.status !== 409) throw new Error('enregistrement');
      message(txt('active_ok'), 'ok');
      montrer('actives');
    }).catch(function (e) {
      b.disabled = false;
      if (e && e.message === 'refus') return;
      message(txt('erreur'), 'erreur');
    });
  };

  var couper = function () {
    abonnementActuel().then(function (abo) {
      if (!abo) return null;
      var fin = abo.endpoint;
      return abo.unsubscribe().then(function () {
        return api('/rest/v1/notifs_abonnements?endpoint=eq.' + encodeURIComponent(fin), { method: 'DELETE' });
      });
    }).then(function () { message(txt('coupe_ok'), 'ok'); montrer('activer'); })
      .catch(function () { message(txt('erreur'), 'erreur'); });
  };

  var tester = function () {
    var b = $('nt-tester');
    b.disabled = true;
    api('/functions/v1/notifs', { method: 'POST', body: JSON.stringify({ mode: 'test' }) }).then(function (r) {
      return r.ok ? r.json() : { n: 0 };
    }).then(function (d) {
      b.disabled = false;
      message(d && d.n ? txt('test_ok') : txt('test_rien'), d && d.n ? 'ok' : 'erreur');
    }).catch(function () { b.disabled = false; message(txt('erreur'), 'erreur'); });
  };

  // Ce que l'élève reçoit (SQL 24). Pas de ligne = tout est coché.
  var SUJETS = ['assos', 'entreprises', 'offres', 'rappels'];
  var choix = $('nt-choix');
  var cases = choix ? choix.querySelectorAll('input[data-sujet]') : [];
  var reglages = function () {
    if (!choix) return;
    api('/rest/v1/notifs_reglages?select=' + SUJETS.join(',')).then(function (r) {
      if (!r.ok) return null; // SQL 24 pas encore collé
      return r.json();
    }).then(function (rows) {
      if (!rows) return;
      var x = rows[0] || {};
      cases.forEach(function (c) { c.checked = x[c.getAttribute('data-sujet')] !== false; });
      choix.hidden = false;
    }).catch(function () { /* rien */ });
  };
  cases.forEach(function (c) {
    c.addEventListener('change', function () {
      var s = lire();
      if (!s) return;
      var corps = { etudiant_id: s.user.id };
      cases.forEach(function (k) { corps[k.getAttribute('data-sujet')] = k.checked; });
      api('/rest/v1/notifs_reglages?on_conflict=etudiant_id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(corps)
      }).then(function (r) { if (!r.ok) throw new Error('reglages'); message(txt('reglage_ok'), 'ok'); })
        .catch(function () { c.checked = !c.checked; message(txt('erreur'), 'erreur'); });
    });
  });

  $('nt-activer').addEventListener('click', activer);
  $('nt-couper').addEventListener('click', couper);
  $('nt-tester').addEventListener('click', tester);

  var demarrer = function () {
    if (!possible) { if (ios && !installee) montrer('installer'); return; }
    if (Notification.permission === 'denied') { montrer('bloquees'); return; }
    abonnementActuel().then(function (abo) {
      if (!abo || Notification.permission !== 'granted') { montrer('activer'); return; }
      // Abonnement présent sur le téléphone : on vérifie qu'il est bien rangé côté Impact.
      return api('/rest/v1/notifs_abonnements?select=id&endpoint=eq.' + encodeURIComponent(abo.endpoint)).then(function (r) {
        if (!r.ok) return; // table pas encore créée : le bloc reste caché
        return r.json().then(function (rows) { montrer(rows.length ? 'actives' : 'activer'); });
      });
    }).catch(function () { /* rien */ });
  };

  // Élève connecté seulement. La session peut arriver un peu après (lien magique).
  var essais = 0;
  var attendre = function () {
    var role = '';
    try { role = window.localStorage.getItem('impact-role') || ''; } catch (e) { /* rien */ }
    if (role === 'entreprise') return;
    if (lire()) {
      // On n'affiche le bloc que si la base est prête (SQL 19 collé).
      api('/rest/v1/notifs_abonnements?select=id&limit=1').then(function (r) { if (r.ok) { demarrer(); reglages(); } }).catch(function () { /* rien */ });
      return;
    }
    if (++essais < 20) window.setTimeout(attendre, 500);
  };
  attendre();
})();
