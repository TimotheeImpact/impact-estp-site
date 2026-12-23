/* Notifications sur le téléphone : un interrupteur dans Paramètres (roue en haut, _includes/header.html).
   L'élève les active, le téléphone s'abonne (Web Push),
   l'abonnement est rangé dans notifs_abonnements (supabase/19-notifications.sql), la fonction « notifs » envoie.
   Le service worker /sw.js affiche les notifications. Sur iPhone : seulement depuis l'appli installée (iOS 16.4+).
   Trusted Types : l'adresse du service worker passe par la politique « impact-sw », qui n'accepte que /sw.js.
   Aucun HTML écrit depuis ce script : uniquement textContent. */
(function () {
  'use strict';
  var bloc = document.getElementById('nt-bloc');
  var inter = document.getElementById('nt-switch');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !inter || !cfgEl) return;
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
  var choix = $('nt-choix');
  var cases = choix ? choix.querySelectorAll('input[data-sujet]') : [];
  var choixPret = false;
  // Sujets repliés par défaut : la roue reste courte et « Se déconnecter » reste visible.
  var plier = $('nt-plier');
  var montrerChoix = function (oui) {
    if (!choix) return;
    choix.hidden = !oui;
    if (plier) plier.disabled = !oui;
    if (!oui) { bloc.classList.remove('ouvert'); if (plier) plier.setAttribute('aria-expanded', 'false'); }
  };
  if (plier) plier.addEventListener('click', function () {
    var ouvert = !bloc.classList.contains('ouvert');
    bloc.classList.toggle('ouvert', ouvert);
    plier.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
  });
  var message = function (texte, type) {
    msg.textContent = texte || '';
    msg.hidden = !texte;
    msg.classList.toggle('erreur', type === 'erreur');
    msg.classList.toggle('ok', type === 'ok');
  };
  // Essai (Timo, 18 déc.) : le serveur envoie une vraie notification à tous les appareils du compte.
  var essai = $('nt-essai');
  if (essai) essai.addEventListener('click', function () {
    essai.disabled = true;
    api('/functions/v1/notifs', { method: 'POST', body: JSON.stringify({ mode: 'test' }) })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('essai')); })
      .then(function (d) { message(txt(d && d.n > 0 ? 'test_ok' : 'test_rien'), d && d.n > 0 ? 'ok' : 'erreur'); })
      .catch(function () { message(txt('erreur'), 'erreur'); })
      .then(function () { essai.disabled = false; });
  });
  var langue = (document.documentElement.lang || 'fr').slice(0, 2);
  // Notifications écrites en fr, en, it, de : les autres langues de l'appli reçoivent l'anglais.
  if (['fr', 'en', 'it', 'de'].indexOf(langue) === -1) langue = 'en';

  var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  var installee = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  // Appli de l'App Store : pas de notifications push dans la coque, l'interrupteur reste caché (site.css, .appli-ios).
  var coqueIos = document.documentElement.classList.contains('appli-ios');
  var possible = !coqueIos && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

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
    inter.checked = etat === 'actives';
    montrerChoix(etat === 'actives' && choixPret);
    if (etat === 'bloquees' || etat === 'installer') message(txt('etat_' + etat), 'erreur');
    bloc.hidden = false;
  };

  var abonnementActuel = function () {
    return navigator.serviceWorker.getRegistration('/').then(function (reg) {
      return reg ? reg.pushManager.getSubscription() : null;
    });
  };

  var activer = function (sujets) {
    inter.disabled = true;
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { inter.disabled = false; message(''); montrer(p === 'denied' ? 'bloquees' : 'activer'); throw new Error('refus'); }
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
      inter.disabled = false;
      if (!r.ok && r.status !== 409) throw new Error('enregistrement');
      message('');
      montrer('actives');
      if (!sujets) { reglages(); return; }
      // Choix faits sur la carte de 1re connexion : on les enregistre, puis on relit.
      var corps = Object.assign({ etudiant_id: lire().user.id }, sujets);
      return api('/rest/v1/notifs_reglages?on_conflict=etudiant_id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(corps)
      }).then(reglages, reglages);
    }).catch(function (e) {
      inter.disabled = false;
      inter.checked = false;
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
    }).then(function () { message(''); montrer('activer'); })
      .catch(function () { inter.checked = true; message(txt('erreur'), 'erreur'); });
  };

  // Ce que l'élève reçoit (SQL 24 ; « cours » arrive avec le SQL 30). Pas de ligne = tout est coché.
  var SUJETS = ['assos', 'entreprises', 'offres', 'rappels', 'cours'];
  var reglages = function () {
    if (!choix) return;
    var lireSujets = function (liste) {
      return api('/rest/v1/notifs_reglages?select=' + liste.join(',')).then(function (r) { return r.ok ? r.json() : null; });
    };
    lireSujets(SUJETS).then(function (rows) {
      if (rows) return rows;
      // SQL 30 pas encore collé : pas de case « Cours ».
      SUJETS = SUJETS.filter(function (k) { return k !== 'cours'; });
      cases = Array.prototype.filter.call(cases, function (c) {
        if (c.getAttribute('data-sujet') !== 'cours') return true;
        c.closest('label').hidden = true;
        return false;
      });
      return lireSujets(SUJETS);
    }).then(function (rows) {
      if (!rows) return;
      var x = rows[0] || {};
      Array.prototype.forEach.call(cases, function (c) { c.checked = x[c.getAttribute('data-sujet')] !== false; });
      choixPret = true;
      montrerChoix(inter.checked);
    }).catch(function () { /* rien */ });
  };
  Array.prototype.forEach.call(cases, function (c) {
    c.addEventListener('change', function () {
      var s = lire();
      if (!s) return;
      var corps = { etudiant_id: s.user.id };
      Array.prototype.forEach.call(cases, function (k) { corps[k.getAttribute('data-sujet')] = k.checked; });
      api('/rest/v1/notifs_reglages?on_conflict=etudiant_id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(corps)
      }).then(function (r) { if (!r.ok) throw new Error('reglages'); message(''); })
        .catch(function () { c.checked = !c.checked; message(txt('erreur'), 'erreur'); });
    });
  });

  inter.addEventListener('change', function () {
    message('');
    if (!possible) { inter.checked = false; montrer(ios && !installee ? 'installer' : 'bloquees'); return; }
    if (inter.checked) activer(null); else couper();
  });

  var demarrer = function () {
    if (!possible || Notification.permission === 'denied') { inter.checked = false; bloc.hidden = false; return; }
    abonnementActuel().then(function (abo) {
      if (!abo || Notification.permission !== 'granted') { montrer('activer'); return; }
      // Abonnement présent sur le téléphone : on vérifie qu'il est bien rangé côté Impact.
      return api('/rest/v1/notifs_abonnements?select=id&endpoint=eq.' + encodeURIComponent(abo.endpoint)).then(function (r) {
        if (!r.ok) return; // table pas encore créée : l'interrupteur reste caché
        return r.json().then(function (rows) { montrer(rows.length ? 'actives' : 'activer'); });
      });
    }).catch(function () { /* rien */ });
  };

  /* ---------- 1re connexion : l'élève choisit ses notifications (demande de Timo, 16 déc. 2026) ----------
     Une fois par appareil (impact-notifs-propose), seulement si le téléphone peut en recevoir et ne les a ni
     acceptées ni refusées. Attend que la carte « Bien démarrer » soit fermée. */
  var lireLs = function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  var ecrireLs = function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* rien */ } };
  var mk = function (tag, cls, t) { var n = document.createElement(tag); if (cls) n.className = cls; if (t) n.textContent = t; return n; };
  var carteVue = function () {
    var fond = mk('div', 'guide nt-premier');
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-labelledby', 'nt-premier-t');
    var c = mk('div', 'guide-carte');
    c.appendChild(mk('span', 'guide-ico guide-ico-notifs'));
    var h = mk('h2', 'guide-t', txt('premier_t'));
    h.id = 'nt-premier-t';
    c.appendChild(h);
    c.appendChild(mk('p', 'guide-d', txt('premier_d')));
    var liste = mk('div', 'nt-premier-sujets');
    var choix = [];
    Array.prototype.forEach.call(cases, function (k) {
      var lab = k.closest('label');
      if (!lab || lab.hidden) return;
      var l = mk('label', 'regl-ligne');
      l.appendChild(mk('span', '', lab.querySelector('span').textContent));
      var i = mk('input', 'interrupteur');
      i.type = 'checkbox';
      i.setAttribute('role', 'switch');
      i.checked = true;
      l.appendChild(i);
      liste.appendChild(l);
      choix.push({ k: k.getAttribute('data-sujet'), i: i });
    });
    c.appendChild(liste);
    var bas = mk('div', 'guide-bas');
    var ok = mk('button', 'btn primary', txt('premier_ok'));
    ok.type = 'button';
    var non = mk('button', 'guide-lien', txt('premier_non'));
    non.type = 'button';
    bas.appendChild(ok);
    bas.appendChild(non);
    c.appendChild(bas);
    fond.appendChild(c);
    var fermer = function () {
      ecrireLs('impact-notifs-propose', '1');
      fond.classList.add('guide-part');
      window.setTimeout(function () { fond.remove(); }, 250);
    };
    ok.addEventListener('click', function () {
      var sujets = {};
      choix.forEach(function (x) { sujets[x.k] = x.i.checked; });
      fermer();
      if (choix.some(function (x) { return x.i.checked; })) activer(sujets);
    });
    non.addEventListener('click', fermer);
    fond.addEventListener('click', function (ev) { if (ev.target === fond) fermer(); });
    document.body.appendChild(fond);
    ok.focus();
  };
  var proposer = function () {
    if (!possible || lireLs('impact-notifs-propose') || Notification.permission !== 'default') return;
    if (document.documentElement.classList.contains('page-reels')) return;
    abonnementActuel().then(function (abo) {
      if (abo) { ecrireLs('impact-notifs-propose', '1'); return; }
      var n = 0;
      var t = window.setInterval(function () {
        if (++n > 180) { window.clearInterval(t); return; }
        // La carte « Bien démarrer » ou l'écran d'ouverture sont encore là : on attend.
        if (document.querySelector('.guide') || document.documentElement.classList.contains('ouverture')) return;
        window.clearInterval(t);
        carteVue();
      }, 1000);
    }).catch(function () { /* rien */ });
  };

  /* ---------- 1re connexion : le pseudo (demande de Timo, 17 déc. 2026) ----------
     Une fois par appareil (impact-pseudo-propose), seulement si l'élève n'en a pas encore (colonne pseudo, SQL 34).
     Attend que les autres cartes d'accueil soient fermées. */
  var PSEUDO = /^[\p{L}\p{N}_.-]{3,20}$/u;
  var cartePseudo = function (uid) {
    var fond = mk('div', 'guide nt-pseudo');
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-labelledby', 'nt-pseudo-t');
    var c = mk('form', 'guide-carte');
    c.noValidate = true;
    var h = mk('h2', 'guide-t', txt('pseudo_t'));
    h.id = 'nt-pseudo-t';
    c.appendChild(h);
    c.appendChild(mk('p', 'guide-d', txt('pseudo_d')));
    var champ = mk('input', 'nt-pseudo-champ');
    champ.type = 'text'; champ.maxLength = 20; champ.autocomplete = 'nickname'; champ.spellcheck = false;
    champ.setAttribute('autocapitalize', 'off');
    champ.placeholder = txt('pseudo_champ'); champ.setAttribute('aria-label', txt('pseudo_champ'));
    c.appendChild(champ);
    var msg = mk('p', 'nt-pseudo-msg');
    msg.setAttribute('role', 'status');
    c.appendChild(msg);
    var bas = mk('div', 'guide-bas');
    var ok = mk('button', 'btn primary', txt('pseudo_ok'));
    ok.type = 'submit';
    var non = mk('button', 'guide-lien', txt('pseudo_non'));
    non.type = 'button';
    bas.appendChild(ok);
    bas.appendChild(non);
    c.appendChild(bas);
    fond.appendChild(c);
    var fermer = function () {
      ecrireLs('impact-pseudo-propose', '1');
      fond.classList.add('guide-part');
      window.setTimeout(function () { fond.remove(); }, 250);
    };
    c.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = champ.value.trim();
      if (!PSEUDO.test(v)) { msg.textContent = txt('pseudo_invalide'); champ.focus(); return; }
      ok.disabled = true;
      api('/rest/v1/etudiants?id=eq.' + encodeURIComponent(uid), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ pseudo: v }) }).then(function (r) {
        ok.disabled = false;
        if (r.status === 409) { msg.textContent = txt('pseudo_pris'); champ.focus(); return; }
        if (!r.ok) { msg.textContent = txt('pseudo_invalide'); return; }
        fermer();
      }).catch(function () { ok.disabled = false; msg.textContent = txt('erreur'); });
    });
    non.addEventListener('click', fermer);
    document.body.appendChild(fond);
    champ.focus();
  };
  var proposerPseudo = function () {
    if (lireLs('impact-pseudo-propose')) return;
    var s = lire();
    var uid = s && s.user && s.user.id;
    if (!uid || !/^[0-9a-f-]{36}$/.test(uid)) return;
    api('/rest/v1/etudiants?select=pseudo&id=eq.' + encodeURIComponent(uid)).then(function (r) {
      if (!r.ok) return null; // colonne pas encore créée (SQL 34) : on ne propose rien
      return r.json();
    }).then(function (rows) {
      if (!rows) return;
      if (!rows.length || rows[0].pseudo) { if (rows.length) ecrireLs('impact-pseudo-propose', '1'); return; }
      var n = 0;
      var t = window.setInterval(function () {
        if (++n > 300) { window.clearInterval(t); return; }
        if (document.querySelector('.guide') || document.documentElement.classList.contains('ouverture')) return;
        if (document.documentElement.classList.contains('page-reels')) return;
        window.clearInterval(t);
        cartePseudo(uid);
      }, 1000);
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
      api('/rest/v1/notifs_abonnements?select=id&limit=1').then(function (r) { if (r.ok) { demarrer(); reglages(); proposer(); } }).catch(function () { /* rien */ });
      proposerPseudo();
      return;
    }
    if (++essais < 600) window.setTimeout(attendre, essais < 20 ? 500 : 2000);
  };
  attendre();
})();
