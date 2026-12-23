/* Adresse d'école confirmée (Mon profil) : l'élève donne son adresse d'école, reçoit un lien, et le lien
   (/mon-profil/?ecole=JETON) confirme l'adresse. Sans confirmation : pas de forum ni de baromètre.
   Base : supabase/11-adresse-ecole.sql. Même principe que favoris.js : session lue dans le navigateur, API REST. */
(function () {
  'use strict';
  var bloc = document.getElementById('ecole');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('ecole-textes').textContent) || {}; } catch (e) { T = {}; }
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
  var rpc = function (nom, corps) {
    return jeton().then(function (s) {
      return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
        method: 'POST',
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify(corps || {})
      });
    }).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  };

  var etat = document.getElementById('ecole-etat');
  var msg = document.getElementById('ecole-msg');
  var form = document.getElementById('ecole-form');
  var champ = document.getElementById('ecole-email');
  var dire = function (n, t, genre) { n.textContent = t; n.className = n.className.replace(/ (ok|erreur)$/, '') + (genre ? ' ' + genre : ''); };

  var params = new URLSearchParams(window.location.search);
  var lien = params.get('ecole');
  // Lien ouvert sans être connecté : on le garde pour après la connexion.
  try {
    if (lien) window.localStorage.setItem('impact-ecole-lien', lien);
    else lien = window.localStorage.getItem('impact-ecole-lien');
  } catch (e) { /* rien */ }
  var nettoyer = function () {
    try { params.delete('ecole'); var q = params.toString(); window.history.replaceState(null, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash); } catch (e) { /* rien */ }
  };

  var afficher = function () {
    return rpc('mon_ecole').then(function (d) {
      d = d || {};
      bloc.classList.toggle('ecole-ok', !!d.confirme);
      var pastille = document.getElementById('ecole-pastille');
      if (pastille) { pastille.textContent = d.confirme ? txt('pastille_ok') : (d.envoye ? txt('pastille_attente') : txt('pastille_non')); pastille.classList.toggle('ok', !!d.confirme); }
      if (d.confirme) dire(etat, txt('confirme') + (d.email ? ' · ' + d.email : ''), 'ok');
      else if (d.envoye) dire(etat, txt('en_attente').replace('%email%', d.email || ''), '');
      else dire(etat, '', '');
      if (d.email && !champ.value) champ.value = d.email;
      form.hidden = !!d.confirme;
      // Adresse à confirmer : en haut de l'onglet Accueil, ouverte. Confirmée : dans l'onglet Compte, repliée.
      var haut = document.getElementById('mp-ecole-haut'), compte = document.getElementById('c-compte');
      if (d.confirme) { bloc.open = false; if (compte) compte.after(bloc); }
      else if (haut) { haut.appendChild(bloc); bloc.open = true; }
    }).catch(function () { /* rien */ });
  };

  var demarrer = function () {
    bloc.hidden = false;
    var avant = Promise.resolve();
    if (lien) {
      avant = rpc('ecole_confirmer', { p_jeton: lien }).then(function (ok) {
        dire(msg, ok ? txt('ok_lien') : txt('ko_lien'), ok ? 'ok' : 'erreur');
        nettoyer();
        try { window.localStorage.removeItem('impact-ecole-lien'); } catch (e) { /* rien */ }
        bloc.open = true;
        if (window.ImpactProfil) window.ImpactProfil.vers(bloc);
        if (ok) bloc.scrollIntoView({ block: 'center' });
        if (ok) retourAsso();
      }).catch(function () { dire(msg, txt('erreur'), 'erreur'); });
    }
    avant.then(afficher);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var b = form.querySelector('button');
      b.disabled = true;
      rpc('ecole_demander', { p_email: champ.value.trim() }).then(function (r) {
        var ok = r === 'envoye' || r === 'deja';
        dire(msg, txt(r) || txt('erreur'), ok ? 'ok' : 'erreur');
        afficher();
      }).catch(function () { dire(msg, txt('erreur'), 'erreur'); }).then(function () { b.disabled = false; });
    });
  };

  // Lien privé d'une asso en attente (assos-espace.js, mode rejoindre) : on y retourne, la demande part toute seule.
  var retourAsso = function () {
    var a = null;
    try { a = JSON.parse(window.localStorage.getItem('impact-apres-connexion') || 'null'); } catch (e) { a = null; }
    var m = a && typeof a.u === 'string' ? /^\/((?:en|it|de|es|pt|tr|sq|hi|pl)\/)?assos\/rejoindre\/\?c=([A-Za-z0-9]{10,40})$/.exec(a.u) : null;
    if (!m) return;
    var pre = { 'en/': 'en/', 'it/': 'it/', 'de/': 'de/', 'es/': 'es/', 'pt/': 'pt/', 'tr/': 'tr/', 'sq/': 'sq/', 'hi/': 'hi/', 'pl/': 'pl/' }[m[1]] || '';
    window.setTimeout(function () { window.location.replace('/' + pre + 'assos/rejoindre/?c=' + encodeURIComponent(m[2])); }, 1200);
  };
  // Lien du mail ouvert sans être connecté (autre navigateur, appli de mail) : le jeton suffit (SQL 39).
  // La page d'où la demande est partie continue alors toute seule.
  var confirmerSansSession = function () {
    if (!/^[0-9a-f]{48}$/.test(lien || '')) return;
    fetch(cfg.url + '/rest/v1/rpc/ecole_confirmer', {
      method: 'POST',
      headers: { apikey: cfg.cle, Authorization: 'Bearer ' + cfg.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_jeton: lien })
    }).then(function (r) { return r.ok ? r.json() : false; }).then(function (ok) {
      // Refusé (lien déjà utilisé, ou SQL 39 pas encore collé) : on garde le lien pour après la connexion, comme avant.
      if (ok !== true) return;
      // Pas connecté ici : le message va dans l'encart de connexion, qui est visible.
      var zone = document.getElementById('c-msg-connexion');
      if (zone) {
        zone.textContent = txt('ok_lien');
        zone.hidden = false;
        zone.classList.add('ok');
        zone.classList.remove('erreur');
        zone.scrollIntoView({ block: 'center' });
      }
      nettoyer();
      try { window.localStorage.removeItem('impact-ecole-lien'); } catch (e) { /* rien */ }
    }).catch(function () { /* rien */ });
  };

  // La session est rangée par compte.js (supabase-js) juste après l'arrivée sur la page : on l'attend un peu.
  var essais = 0;
  var attendre = function () {
    try { if (window.localStorage.getItem('impact-role') === 'entreprise') return; } catch (e) { /* rien */ }
    if (lire()) { demarrer(); return; }
    if (++essais > 30) {
      confirmerSansSession();
      return;
    }
    if (essais === 6 && params.get('ecole')) { confirmerSansSession(); return; }
    setTimeout(attendre, 500);
  };
  attendre();
})();
