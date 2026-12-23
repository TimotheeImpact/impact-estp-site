/* Le métier mystère : un métier par jour, 5 indices, 6 réponses possibles, chrono.
   Les résultats et la série restent sur l'appareil du joueur (localStorage), aucun compte n'est nécessaire. */
(function () {
  'use strict';
  var racine = document.getElementById('jeu');
  if (!racine) return;
  var T = {}, METIERS = [];
  try {
    T = JSON.parse(document.getElementById('jeu-textes').textContent) || {};
    METIERS = JSON.parse(document.getElementById('jeu-metiers').textContent) || [];
  } catch (e) { return; }
  if (!METIERS.length) return;
  var $ = function (id) { return document.getElementById(id); };
  var txt = function (k, v) {
    var s = T[k] || '';
    Object.keys(v || {}).forEach(function (c) { s = s.split('{' + c + '}').join(String(v[c])); });
    return s;
  };
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Numéro du jour, à partir de la date locale du joueur (le jeu change à minuit). */
  var d0 = (racine.getAttribute('data-debut') || '2026-12-04').split('-').map(Number);
  var auj = new Date();
  var n = Math.floor((Date.UTC(auj.getFullYear(), auj.getMonth(), auj.getDate()) - Date.UTC(d0[0], d0[1] - 1, d0[2])) / 864e5) + 1;
  if (n < 1) n = 1;
  var metier = METIERS[(n - 1) % METIERS.length];

  /* Tirage fixe pour le jour : tout le monde a les mêmes 6 réponses dans le même ordre. */
  var graine = n * 2654435761 % 4294967296;
  var hasard = function () {
    graine = (graine + 0x6D2B79F5) | 0;
    var t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  var melanger = function (a) {
    for (var i = a.length - 1; i > 0; i--) { var k = Math.floor(hasard() * (i + 1)); var x = a[i]; a[i] = a[k]; a[k] = x; }
    return a;
  };
  var autres = melanger(METIERS.filter(function (m) { return m.id !== metier.id; })).slice(0, 5);
  var options = melanger(autres.concat([metier]));

  /* Mémoire du joueur */
  var CLE = 'impact-jeu';
  var etat = {};
  try { etat = JSON.parse(window.localStorage.getItem(CLE) || '{}') || {}; } catch (e) { etat = {}; }
  etat.jours = etat.jours || {};
  ['joues', 'gagnes', 'serie', 'record', 'indices'].forEach(function (k) { etat[k] = etat[k] || 0; });
  if ((etat.dernierGagne || 0) < n - 1 && !(etat.jours[n] && etat.jours[n].fini)) etat.serie = 0;
  var jour = etat.jours[n] || { essais: [], fini: false, gagne: false, debut: 0, duree: 0 };
  var sauver = function () {
    etat.jours[n] = jour;
    Object.keys(etat.jours).forEach(function (k) { if (Number(k) < n - 30) delete etat.jours[k]; });
    try { window.localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) { /* navigation privée : le jeu marche quand même */ }
  };

  var vider = function (el) { while (el.firstChild) el.removeChild(el.firstChild); };
  var mmss = function (s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); };
  var faux = function () { return jour.essais.filter(function (id) { return id !== metier.id; }).length; };
  var ecran = function (nom) {
    ['jeu-depart', 'jeu-partie', 'jeu-fin'].forEach(function (id) { $(id).hidden = id !== nom; });
  };

  /* Écran de départ */
  $('jeu-num-depart').textContent = '#' + n;
  if (etat.serie > 0) {
    $('jeu-serie-depart').hidden = false;
    $('jeu-serie-depart').textContent = txt('serie', { n: etat.serie });
  }

  /* Chrono */
  var tic = null;
  var chrono = function () { $('jeu-chrono').textContent = mmss((Date.now() - jour.debut) / 1000 + (jour.duree || 0)); };
  var lancerChrono = function () {
    if (!jour.debut) jour.debut = Date.now();
    chrono();
    tic = window.setInterval(chrono, 500);
  };
  var arreterChrono = function () {
    if (tic) window.clearInterval(tic);
    tic = null;
    if (jour.debut) { jour.duree = (jour.duree || 0) + (Date.now() - jour.debut) / 1000; jour.debut = 0; }
  };
  /* Si on quitte la page en pleine partie, le chrono s'arrête et reprendra au retour. */
  window.addEventListener('pagehide', function () { if (!jour.fini && jour.debut) { arreterChrono(); sauver(); } });

  var dessinerPartie = function () {
    $('jeu-num').textContent = txt('titre') + ' #' + n;
    var visibles = Math.min(faux() + 1, 5);
    var pts = $('jeu-points').children;
    for (var p = 0; p < pts.length; p++) pts[p].className = p < visibles ? (p === visibles - 1 ? 'actif' : 'vu') : '';
    var ol = $('jeu-indices');
    var deja = ol.children.length;
    for (var i = deja; i < visibles; i++) {
      var li = document.createElement('li');
      var lab = document.createElement('span');
      lab.className = 'jeu-i-num';
      lab.textContent = txt('indice') + ' ' + (i + 1) + '/5';
      var tx = document.createElement('span');
      tx.className = 'jeu-i-txt';
      tx.textContent = metier.indices[i] || '';
      li.appendChild(lab);
      li.appendChild(tx);
      if (deja) li.className = 'nouveau';
      ol.appendChild(li);
    }
    Array.prototype.forEach.call(ol.children, function (li, k) { li.classList.toggle('dernier', k === visibles - 1); });
    var zone = $('jeu-choix');
    vider(zone);
    options.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'jeu-option';
      b.textContent = m.nom;
      if (jour.essais.indexOf(m.id) !== -1) { b.classList.add('faux'); b.disabled = true; }
      b.addEventListener('click', function () { deviner(m.id, b); });
      zone.appendChild(b);
    });
  };

  var confettis = function () {
    if (calme) return;
    var z = $('jeu-confettis');
    vider(z);
    var couleurs = ['#5c9d3d', '#0b3e4a', '#f2b33d', '#a8d98a', '#e86f51'];
    for (var i = 0; i < 46; i++) {
      var c = document.createElement('span');
      c.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      c.style.setProperty('--d', (Math.random() * 0.5).toFixed(2) + 's');
      c.style.setProperty('--r', Math.round(Math.random() * 720 - 360) + 'deg');
      c.style.setProperty('--c', couleurs[i % couleurs.length]);
      z.appendChild(c);
    }
    window.setTimeout(function () { vider(z); }, 2600);
  };

  var dessinerFin = function (anime) {
    ecran('jeu-fin');
    var k = jour.essais.length;
    var v = $('jeu-verdict');
    v.textContent = jour.gagne ? (k === 1 ? txt('gagne_1') : txt('gagne', { k: k })) : txt('perdu');
    v.className = 'jeu-verdict ' + (jour.gagne ? 'ok' : 'rate');
    var cases = $('jeu-cases');
    vider(cases);
    for (var i = 0; i < 5; i++) {
      var c = document.createElement('span');
      var id = jour.essais[i];
      c.className = id ? (id === metier.id ? 'juste' : 'faux') : 'vide';
      if (anime && !calme) c.style.setProperty('--d', (i * 0.08) + 's');
      cases.appendChild(c);
    }
    $('jeu-temps').textContent = jour.duree ? txt('temps', { t: mmss(jour.duree) }) : '';
    $('jeu-nom').textContent = metier.nom;
    $('jeu-bref').textContent = metier.bref;
    if (metier.lien) { $('jeu-itw').href = metier.lien; $('jeu-itw').hidden = false; }
    $('st-joues').textContent = etat.joues;
    $('st-gagnes').textContent = (etat.joues ? Math.round(etat.gagnes * 100 / etat.joues) : 0) + ' %';
    $('st-serie').textContent = etat.serie;
    $('st-record').textContent = etat.record;
    if (anime) { if (jour.gagne) confettis(); v.focus({ preventScroll: true }); }
  };

  var deviner = function (id, bouton) {
    if (jour.fini || jour.essais.indexOf(id) !== -1) return;
    jour.essais.push(id);
    if (id === metier.id || faux() >= 5) {
      jour.fini = true;
      jour.gagne = id === metier.id;
      arreterChrono();
      etat.joues += 1;
      if (jour.gagne) {
        etat.gagnes += 1;
        etat.indices += jour.essais.length;
        etat.serie = (etat.dernierGagne === n - 1 ? etat.serie : 0) + 1;
        etat.dernierGagne = n;
        if (etat.serie > etat.record) etat.record = etat.serie;
      } else {
        etat.serie = 0;
      }
      sauver();
      if (window.ImpactPoints) window.ImpactPoints.partie('metier', jour.gagne);
      if (bouton) bouton.classList.add(jour.gagne ? 'juste' : 'faux');
      window.setTimeout(function () { dessinerFin(true); }, calme ? 0 : 550);
      return;
    }
    sauver();
    if (bouton && !calme) {
      bouton.classList.add('secoue');
      window.setTimeout(dessinerPartie, 380);
    } else {
      dessinerPartie();
    }
  };

  $('jeu-commencer').addEventListener('click', function () {
    ecran('jeu-partie');
    dessinerPartie();
    lancerChrono();
    sauver();
  });

  /* Partage du résultat, sans dévoiler la réponse */
  $('jeu-partager').addEventListener('click', function () {
    var cases = jour.essais.map(function (id) { return id === metier.id ? '🟩' : '🟥'; });
    while (cases.length < 5) cases.push('⬜');
    var res = jour.gagne ? txt('partage_gagne', { k: jour.essais.length }) : txt('partage_perdu');
    var lignes = [txt('titre') + ' #' + n + ' · Impact ESTP', cases.join('') + '  ' + res + (jour.duree ? ' · ' + mmss(jour.duree) : '')];
    if (etat.serie > 1) lignes.push(txt('serie', { n: etat.serie }));
    var copie = lignes.join('\n') + '\n' + window.location.origin + window.location.pathname;
    var msg = $('jeu-msg');
    if (navigator.share) { navigator.share({ text: copie }).catch(function () { /* annulé */ }); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(copie) : Promise.reject()).then(function () {
      msg.textContent = txt('copie');
    }).catch(function () { msg.textContent = copie; });
  });

  /* Compte à rebours jusqu'au prochain métier */
  var compte = function () {
    var now = new Date();
    var minuit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var s = Math.max(0, Math.floor((minuit - now) / 1000));
    $('jeu-compte').textContent = Math.floor(s / 3600) + ' h ' + (Math.floor((s % 3600) / 60) < 10 ? '0' : '') + Math.floor((s % 3600) / 60);
    if (s === 0) window.location.reload();
  };
  compte();
  window.setInterval(compte, 30000);

  /* Reprise : partie finie → résultat ; partie commencée → on continue */
  if (jour.fini) dessinerFin(false);
  // Pas d'écran « Jouer » : la partie s'affiche tout de suite (Timo, 2026-12-05).
  else { ecran('jeu-partie'); dessinerPartie(); lancerChrono(); sauver(); }
})();
