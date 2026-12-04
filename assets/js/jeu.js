/* Le métier mystère : un métier par jour, 5 indices, 6 réponses possibles.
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
  var lireEtat = function () {
    try { var e = JSON.parse(window.localStorage.getItem(CLE) || 'null'); if (e && typeof e === 'object') return e; } catch (e2) { /* rien */ }
    return {};
  };
  var etat = lireEtat();
  etat.jours = etat.jours || {};
  etat.joues = etat.joues || 0;
  etat.gagnes = etat.gagnes || 0;
  etat.serie = etat.serie || 0;
  etat.record = etat.record || 0;
  etat.indices = etat.indices || 0;
  if ((etat.dernierGagne || 0) < n - 1 && !(etat.jours[n] && etat.jours[n].fini)) etat.serie = 0;
  var jour = etat.jours[n] || { essais: [], fini: false, gagne: false };
  var sauver = function () {
    etat.jours[n] = jour;
    Object.keys(etat.jours).forEach(function (k) { if (Number(k) < n - 30) delete etat.jours[k]; });
    try { window.localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) { /* navigation privée : le jeu marche quand même */ }
  };

  var vider = function (el) { while (el.firstChild) el.removeChild(el.firstChild); };

  var afficherStats = function () {
    $('st-joues').textContent = etat.joues;
    $('st-gagnes').textContent = (etat.joues ? Math.round(etat.gagnes * 100 / etat.joues) : 0) + ' %';
    $('st-serie').textContent = etat.serie;
    $('st-record').textContent = etat.record;
    var s = $('jeu-serie');
    s.hidden = etat.serie < 1;
    s.textContent = txt('serie', { n: etat.serie });
  };

  var grille = function () {
    var cases = jour.essais.map(function (id) { return id === metier.id ? '🟩' : '🟥'; });
    while (cases.length < 5) cases.push('⬜');
    return cases.slice(0, 5).join('');
  };

  var afficher = function () {
    $('jeu-num').textContent = txt('titre') + ' #' + n;
    var faux = jour.essais.filter(function (id) { return id !== metier.id; }).length;
    var visibles = jour.fini ? 5 : Math.min(faux + 1, 5);
    var ol = $('jeu-indices');
    vider(ol);
    for (var i = 0; i < visibles; i++) {
      var li = document.createElement('li');
      var lab = document.createElement('span');
      lab.className = 'jeu-i-num';
      lab.textContent = txt('indice') + ' ' + (i + 1);
      var p = document.createElement('span');
      p.textContent = metier.indices[i] || '';
      li.appendChild(lab);
      li.appendChild(p);
      if (i === visibles - 1 && !jour.fini) li.className = 'nouveau';
      ol.appendChild(li);
    }
    var zone = $('jeu-choix');
    vider(zone);
    options.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'jeu-option';
      b.textContent = m.nom;
      var essaye = jour.essais.indexOf(m.id) !== -1;
      if (essaye) b.classList.add(m.id === metier.id ? 'juste' : 'faux');
      if (jour.fini && m.id === metier.id) b.classList.add('juste');
      b.disabled = jour.fini || essaye;
      b.addEventListener('click', function () { deviner(m.id); });
      zone.appendChild(b);
    });
    $('jeu-consigne').hidden = jour.fini;
    var fin = $('jeu-fin');
    fin.hidden = !jour.fini;
    if (jour.fini) {
      var k = jour.essais.length;
      $('jeu-verdict').textContent = jour.gagne ? (k === 1 ? txt('gagne_1') : txt('gagne', { k: k })) : txt('perdu');
      $('jeu-verdict').className = 'jeu-verdict ' + (jour.gagne ? 'ok' : 'rate');
      $('jeu-nom').textContent = metier.nom;
      $('jeu-bref').textContent = metier.bref;
      $('jeu-grille').textContent = grille();
      var itw = $('jeu-itw');
      if (metier.lien) { itw.href = metier.lien; itw.hidden = false; }
    }
    afficherStats();
  };

  var deviner = function (id) {
    if (jour.fini || jour.essais.indexOf(id) !== -1) return;
    jour.essais.push(id);
    var faux = jour.essais.filter(function (x) { return x !== metier.id; }).length;
    if (id === metier.id || faux >= 5) {
      jour.fini = true;
      jour.gagne = id === metier.id;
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
    }
    sauver();
    afficher();
    if (jour.fini) $('jeu-verdict').focus && $('jeu-verdict').setAttribute('tabindex', '-1');
  };

  /* Partage du résultat, sans dévoiler la réponse */
  $('jeu-partager').addEventListener('click', function () {
    var res = jour.gagne ? txt('partage_gagne', { k: jour.essais.length }) : txt('partage_perdu');
    var lignes = [txt('titre') + ' #' + n + ' · Impact ESTP', grille() + '  ' + res];
    if (etat.serie > 1) lignes.push(txt('serie', { n: etat.serie }));
    var url = window.location.origin + window.location.pathname;
    var texte = lignes.join('\n');
    var msg = $('jeu-msg');
    if (navigator.share) {
      navigator.share({ text: texte + '\n' + url }).catch(function () { /* partage annulé */ });
      return;
    }
    var copie = texte + '\n' + url;
    (navigator.clipboard ? navigator.clipboard.writeText(copie) : Promise.reject()).then(function () {
      msg.textContent = txt('copie');
    }).catch(function () { msg.textContent = copie; });
  });

  /* Compte à rebours jusqu'au prochain métier */
  var compte = function () {
    var now = new Date();
    var minuit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var s = Math.max(0, Math.floor((minuit - now) / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    $('jeu-compte').textContent = h + ' h ' + (m < 10 ? '0' : '') + m;
    if (s === 0) window.location.reload();
  };
  compte();
  window.setInterval(compte, 30000);

  afficher();
})();
