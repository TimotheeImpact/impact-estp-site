/* Les jeux du jour : sudoku 6 × 6, mot du chantier, question mystère (+ page d'accueil des jeux).
   Un jeu par jour, identique pour tout le monde (tirage fixé par la date). Résultats gardés sur l'appareil (localStorage).
   Aucun innerHTML : tout est construit avec createElement / textContent (CSP + Trusted Types). */
(function () {
  'use strict';
  var racine = document.getElementById('jeux');
  if (!racine) return;
  var type = racine.getAttribute('data-jeu');
  var $ = function (id) { return document.getElementById(id); };
  var T = {};
  try { T = JSON.parse($('jeux-textes').textContent) || {}; } catch (e) { T = {}; }
  var el = function (tag, cls, texte) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texte != null) e.textContent = texte;
    return e;
  };
  var vider = function (e) { while (e.firstChild) e.removeChild(e.firstChild); };
  var mmss = function (s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); };

  /* Numéro du jour (change à minuit, heure du joueur) */
  var d0 = (racine.getAttribute('data-debut') || '2026-12-04').split('-').map(Number);
  var auj = new Date();
  var n = Math.floor((Date.UTC(auj.getFullYear(), auj.getMonth(), auj.getDate()) - Date.UTC(d0[0], d0[1] - 1, d0[2])) / 864e5) + 1;
  if (n < 1) n = 1;
  Array.prototype.forEach.call(document.querySelectorAll('.jeux-num'), function (s) { s.textContent = '#' + n; });

  /* Hasard reproductible */
  var graineDe = function (sel) {
    var g = (n * 2654435761 + sel * 40503) % 4294967296;
    return function () {
      g = (g + 0x6D2B79F5) | 0;
      var t = Math.imul(g ^ (g >>> 15), 1 | g);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  var melanger = function (a, h) {
    for (var i = a.length - 1; i > 0; i--) { var k = Math.floor(h() * (i + 1)); var x = a[i]; a[i] = a[k]; a[k] = x; }
    return a;
  };

  /* Mémoire */
  var CLE = 'impact-jeux';
  var memo = {};
  try { memo = JSON.parse(window.localStorage.getItem(CLE) || '{}') || {}; } catch (e) { memo = {}; }
  var sauver = function () {
    Object.keys(memo).forEach(function (k) { if (Number(k.split(':')[1]) < n - 14) delete memo[k]; });
    try { window.localStorage.setItem(CLE, JSON.stringify(memo)); } catch (e) { /* navigation privée */ }
  };
  // Niveau de difficulté (Timo 12 déc) : facile, moyen, difficile ; chaque niveau a sa partie du jour.
  var NIVEAUX = ['facile', 'moyen', 'difficile'];
  var niveau = 'moyen';
  try { niveau = window.localStorage.getItem('impact-jeux-niveau') || 'moyen'; } catch (e) { /* rien */ }
  if (NIVEAUX.indexOf(niveau) === -1) niveau = 'moyen';
  var suffixe = niveau === 'moyen' ? '' : ':' + niveau;
  var cle = type + ':' + n + suffixe;
  Array.prototype.forEach.call(document.querySelectorAll('.jeux-niveaux button'), function (b) {
    var v = b.getAttribute('data-niveau');
    b.setAttribute('aria-pressed', v === niveau ? 'true' : 'false');
    b.addEventListener('click', function () {
      if (v === niveau) return;
      try { window.localStorage.setItem('impact-jeux-niveau', v); } catch (e) { /* rien */ }
      window.location.reload();
    });
  });

  /* Tuiles des jeux du jour (accueil et écran de fin) : « Fait » quand la partie du jour est finie */
  var marquer = function () {
    var metierFini = false;
    try {
      var mj = JSON.parse(window.localStorage.getItem('impact-jeu') || '{}') || {};
      metierFini = !!(mj.jours && mj.jours[n] && mj.jours[n].fini);
    } catch (e) { /* rien */ }
    Array.prototype.forEach.call(document.querySelectorAll('[data-tuile]'), function (a) {
      var k = a.getAttribute('data-tuile');
      var fini = k === 'metier' ? metierFini : !!(memo[k + ':' + n + suffixe] && memo[k + ':' + n + suffixe].fini);
      a.classList.toggle('fait', fini);
      var et = a.querySelector('.jeux-etat');
      if (et) et.textContent = et.getAttribute(fini ? 'data-etat-fait' : 'data-etat-libre');
    });
  };

  /* ---------- Accueil des jeux ---------- */
  if (type === 'hub') {
    var sousOrdre = document.querySelector('[data-tuile="ordre"] .jeux-sous');
    if (sousOrdre) sousOrdre.textContent = sousOrdre.textContent.replace(/\d+/, String({ facile: 4, moyen: 5, difficile: 6 }[niveau]));
    marquer();
    return;
  }

  /* ---------- Commun aux jeux ---------- */
  var etat = memo[cle] || { fini: false, gagne: false, duree: 0 };
  memo[cle] = etat;
  var chrono = $('jeux-chrono');
  var t0 = 0, minuteur = null;
  var lancer = function () {
    if (etat.fini || minuteur) return;
    t0 = Date.now() - (etat.duree || 0) * 1000;
    minuteur = setInterval(function () {
      etat.duree = (Date.now() - t0) / 1000;
      if (chrono) chrono.textContent = mmss(etat.duree);
    }, 500);
  };
  var arreter = function () { if (minuteur) { clearInterval(minuteur); minuteur = null; } };
  if (chrono) chrono.textContent = mmss(etat.duree || 0);
  window.addEventListener('pagehide', function () { if (!etat.fini && minuteur) { etat.duree = (Date.now() - t0) / 1000; sauver(); } });

  var compte = function () {
    var b = $('jeux-compte'); if (!b) return;
    var maj = function () {
      var m = new Date(); var demain = new Date(m.getFullYear(), m.getMonth(), m.getDate() + 1);
      var s = Math.max(0, Math.floor((demain - m) / 1000));
      var h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
      b.textContent = h + ':' + (mi < 10 ? '0' : '') + mi + ':' + (se < 10 ? '0' : '') + se;
    };
    maj(); setInterval(maj, 1000);
  };
  var textePartage = '';
  // Série : jours de suite où ce jeu (à ce niveau) a été fini ; gardée à part car memo ne garde que 15 jours.
  var CLE_SERIE = 'impact-jeux-series', idSerie = type + suffixe;
  var lireSeries = function () {
    try { return JSON.parse(window.localStorage.getItem(CLE_SERIE) || '{}') || {}; } catch (e) { return {}; }
  };
  var compterSerie = function () {
    var tout = lireSeries(), s = tout[idSerie] || { n: 0, k: 0 };
    if (s.n === n) return;
    s.k = s.n === n - 1 ? s.k + 1 : 1;
    s.n = n;
    tout[idSerie] = s;
    try { window.localStorage.setItem(CLE_SERIE, JSON.stringify(tout)); } catch (e) { /* navigation privée */ }
  };
  var finir = function (gagne, detail, partage) {
    arreter();
    etat.fini = true; etat.gagne = gagne;
    sauver();
    // Classement (onglet Parcours) : 30 points pour une partie gagnée, 5 pour une partie finie.
    if (window.ImpactPoints) { window.ImpactPoints.ajouter('jeux', gagne ? 30 : 5); window.ImpactPoints.partie(type, gagne); }
    compterSerie();
    montrerFin(detail, partage);
  };
  var fin = $('jeux-fin'), rouvrir = $('jeux-rouvrir');
  var ouvrirFin = function () {
    fin.hidden = false;
    if (rouvrir) rouvrir.hidden = true;
    document.documentElement.classList.add('jf-ouvert');
    $('jeux-verdict').focus({ preventScroll: true });
  };
  var fermerFin = function () {
    fin.hidden = true;
    document.documentElement.classList.remove('jf-ouvert');
    if (rouvrir) rouvrir.hidden = false;
  };
  var montrerFin = function (detail, partage) {
    textePartage = partage;
    var temps = etat.duree ? mmss(etat.duree) : '';
    $('jeux-titre').textContent = etat.gagne ? T.bravo : T.perdu;
    $('jeux-temps').textContent = temps ? '⏱ ' + temps : '';
    $('jeux-temps').hidden = !temps;
    $('jeux-detail').textContent = detail === temps ? '' : detail;
    var s = lireSeries()[idSerie];
    var serie = $('jeux-serie');
    var k = s && s.n === n ? s.k : 0;
    serie.hidden = k < 2;
    if (k >= 2) serie.textContent = '🔥 ' + String(T.serie || '{k}').replace('{k}', k);
    racine.classList.add('termine');
    marquer();
    compte();
    ouvrirFin();
  };
  $('jeux-voir').addEventListener('click', fermerFin);
  if (rouvrir) rouvrir.addEventListener('click', ouvrirFin);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !fin.hidden) fermerFin(); });
  var bp = $('jeux-partager');
  if (bp) bp.addEventListener('click', function () {
    var adresse = location.origin + location.pathname;
    var txt = (T[type] || '') + ' #' + n + ' · ' + textePartage + '\n' + adresse;
    var msg = $('jeux-msg');
    if (navigator.share) { navigator.share({ text: txt }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { msg.textContent = T.copie; }, function () {});
  });

  /* ---------- Sudoku 6 × 6 (cases de 2 lignes × 3 colonnes) ---------- */
  if (type === 'sudoku') {
    var h = graineDe(1);
    var base = [];
    for (var r = 0; r < 6; r++) { base.push([]); for (var c = 0; c < 6; c++) base[r].push(((r % 2) * 3 + Math.floor(r / 2) + c) % 6 + 1); }
    var chiffres = melanger([1, 2, 3, 4, 5, 6], h);
    var bandes = melanger([0, 1, 2], h), lignes = [];
    bandes.forEach(function (b) { melanger([0, 1], h).forEach(function (x) { lignes.push(b * 2 + x); }); });
    var piles = melanger([0, 1], h), cols = [];
    piles.forEach(function (pi) { melanger([0, 1, 2], h).forEach(function (x) { cols.push(pi * 3 + x); }); });
    var sol = [];
    for (r = 0; r < 6; r++) for (c = 0; c < 6; c++) sol.push(chiffres[base[lignes[r]][cols[c]] - 1]);

    var possible = function (g, i, v) {
      var r = Math.floor(i / 6), c = i % 6, br = r - r % 2, bc = c - c % 3;
      for (var k = 0; k < 6; k++) {
        if (g[r * 6 + k] === v || g[k * 6 + c] === v) return false;
      }
      for (var a = br; a < br + 2; a++) for (var b = bc; b < bc + 3; b++) if (g[a * 6 + b] === v) return false;
      return true;
    };
    var nbSolutions = function (g, max) {
      var i = g.indexOf(0);
      if (i < 0) return 1;
      var tot = 0;
      for (var v = 1; v <= 6 && tot < max; v++) {
        if (possible(g, i, v)) { g[i] = v; tot += nbSolutions(g, max - tot); g[i] = 0; }
      }
      return tot;
    };
    var depart = sol.slice();
    var ordre = melanger(Array.apply(null, Array(36)).map(function (_, i) { return i; }), h);
    var restants = 36, CIBLE = { facile: 20, moyen: 15, difficile: 11 }[niveau];
    ordre.forEach(function (i) {
      if (restants <= CIBLE) return;
      var v = depart[i]; depart[i] = 0;
      if (nbSolutions(depart.slice(), 2) !== 1) depart[i] = v; else restants--;
    });

    var grille = etat.grille && etat.grille.length === 36 ? etat.grille : depart.slice();
    etat.grille = grille;
    var choisie = -1;
    var zone = $('sdk-grille');
    var cases = [];
    for (var i = 0; i < 36; i++) {
      var b = el('button', 'sdk-case');
      b.type = 'button';
      b.setAttribute('role', 'gridcell');
      b.setAttribute('data-i', i);
      if (i % 6 === 2) b.classList.add('bord-d');
      if (Math.floor(i / 6) % 2 === 1 && i < 30) b.classList.add('bord-b');
      if (depart[i]) { b.classList.add('donnee'); b.setAttribute('aria-disabled', 'true'); }
      zone.appendChild(b); cases.push(b);
    }
    var dessiner = function () {
      for (var i = 0; i < 36; i++) {
        var v = grille[i], b = cases[i];
        b.textContent = v ? String(v) : '';
        b.setAttribute('aria-label', (Math.floor(i / 6) + 1) + '-' + (i % 6 + 1) + (v ? ' : ' + v : ''));
        var conflit = false;
        if (v) { grille[i] = 0; conflit = !possible(grille, i, v); grille[i] = v; }
        b.classList.toggle('conflit', conflit && !depart[i]);
        b.classList.toggle('choisie', i === choisie);
        var meme = choisie >= 0 && (Math.floor(i / 6) === Math.floor(choisie / 6) || i % 6 === choisie % 6);
        b.classList.toggle('ligne', meme && i !== choisie);
        b.classList.toggle('pareil', !!(v && choisie >= 0 && grille[choisie] === v && i !== choisie));
      }
    };
    var verifier = function () {
      for (var i = 0; i < 36; i++) if (grille[i] !== sol[i]) return;
      choisie = -1; dessiner();
      zone.classList.add('gagne');
      finir(true, mmss(etat.duree), mmss(etat.duree));
    };
    var poser = function (v) {
      if (etat.fini || choisie < 0 || depart[choisie]) return;
      lancer();
      grille[choisie] = v;
      dessiner(); sauver(); verifier();
    };
    zone.addEventListener('click', function (e) {
      var b = e.target.closest('.sdk-case'); if (!b || etat.fini) return;
      choisie = Number(b.getAttribute('data-i'));
      lancer(); dessiner();
    });
    $('sdk-pave').addEventListener('click', function (e) {
      var b = e.target.closest('[data-chiffre]'); if (!b) return;
      poser(Number(b.getAttribute('data-chiffre')));
    });
    document.addEventListener('keydown', function (e) {
      if (etat.fini || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-6]$/.test(e.key)) { poser(Number(e.key)); e.preventDefault(); }
      else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { poser(0); e.preventDefault(); }
      else if (choisie >= 0 && /^Arrow/.test(e.key)) {
        var d = { ArrowUp: -6, ArrowDown: 6, ArrowLeft: -1, ArrowRight: 1 }[e.key];
        choisie = (choisie + d + 36) % 36; dessiner(); e.preventDefault();
      }
    });
    dessiner();
    if (etat.fini) { zone.classList.add('gagne'); montrerFin(mmss(etat.duree), mmss(etat.duree)); }
    return;
  }

  /* ---------- Mot du chantier ---------- */
  /* ---------- Le bon ordre (Timo 22 déc : remplace le mot du chantier, que les joueurs ne comprenaient pas) ----------
     On touche les cartes dans l'ordre : chacune prend le numéro suivant ; on la touche encore pour la retirer.
     « Valider » : les cartes bien placées passent au vert et restent ; les autres reviennent sans numéro. */
  if (type === 'ordre') {
    var LISTE = [];
    try { LISTE = JSON.parse($('ordre-liste').textContent) || []; } catch (e) { LISTE = []; }
    if (!LISTE.length) return;
    var decal = { facile: 0, moyen: 5, difficile: 11 }[niveau];
    var serieO = LISTE[(n - 1 + decal) % LISTE.length];
    var garde = { facile: [0, 1, 3, 5], moyen: [0, 1, 2, 3, 5], difficile: [0, 1, 2, 3, 4, 5] }[niveau];
    var cartesO = garde.filter(function (i) { return i < serieO.e.length; }).map(function (i) {
      return { t: serieO.e[i], v: serieO.v && serieO.v[i] ? String(serieO.v[i]) : '' };
    });
    var N = cartesO.length, ESSAIS_O = { facile: 4, moyen: 3, difficile: 3 }[niveau];
    var hO = graineDe(31 + decal);
    var vue = melanger(cartesO.map(function (_, i) { return i; }), hO);
    // Jamais dans le bon ordre au départ.
    if (vue.every(function (x, i) { return x === i; })) vue.push(vue.shift());
    etat.essais = etat.essais || [];
    etat.fixes = etat.fixes || [];
    var places = Array(N).fill(null); // places[rang] = numéro de la carte
    etat.fixes.forEach(function (c, r) { if (c !== null && c !== undefined) places[r] = c; });
    $('ord-titre').textContent = serieO.t;
    $('ord-consigne').textContent = (T['k_' + serieO.k] || '') + ' · ' + (T.aide_ordre || '');
    var zoneO = $('ord-cartes'), valider = $('ord-valider'), infoO = $('ord-essais');
    var boutons = [];
    vue.forEach(function (ci) {
      var li = el('li', 'ord-li');
      var b = el('button', 'ord-carte');
      b.type = 'button';
      b.setAttribute('data-c', String(ci));
      b.appendChild(el('span', 'ord-num', ''));
      b.appendChild(el('span', 'ord-txt', cartesO[ci].t));
      b.appendChild(el('span', 'ord-val', ''));
      li.appendChild(b); zoneO.appendChild(li); boutons[ci] = b;
    });
    var fixe = function (ci) { return etat.fixes.indexOf(ci) !== -1; };
    var dessinerO = function (fin) {
      boutons.forEach(function (b, ci) {
        var r = places.indexOf(ci);
        b.querySelector('.ord-num').textContent = r === -1 ? '' : String(r + 1);
        b.classList.toggle('choisie', r !== -1);
        b.classList.toggle('juste', fixe(ci) || !!fin);
        if (fin || r !== -1) b.classList.remove('faux');
        b.disabled = !!etat.fini || fixe(ci);
        b.setAttribute('aria-pressed', r === -1 ? 'false' : 'true');
        var v = b.querySelector('.ord-val');
        v.textContent = fin && cartesO[ci].v ? cartesO[ci].v : '';
      });
      if (fin) {
        // À la fin, les cartes se rangent dans le bon ordre.
        cartesO.forEach(function (_, ci) { zoneO.appendChild(boutons[ci].parentNode); });
      }
      var reste = ESSAIS_O - etat.essais.length;
      var termine = !!etat.fini || !!fin;
      infoO.textContent = termine ? '' : String(T.essais || '{k}').replace('{k}', reste);
      valider.disabled = termine || places.indexOf(null) !== -1;
      valider.hidden = termine;
    };
    var detailO = function () { return cartesO.map(function (c, i) { return (i + 1) + '. ' + c.t; }).join('\n'); };
    var partageO = function () {
      return etat.essais.map(function (bons) { var l = ''; for (var i = 0; i < N; i++) l += bons.indexOf(i) !== -1 ? '🟩' : '⬜'; return l; }).join('\n');
    };
    zoneO.addEventListener('click', function (e) {
      var b = e.target.closest('.ord-carte');
      if (!b || etat.fini) return;
      var ci = Number(b.getAttribute('data-c'));
      if (fixe(ci)) return;
      lancer();
      var r = places.indexOf(ci);
      if (r !== -1) places[r] = null;
      else { var libre = places.indexOf(null); if (libre !== -1) places[libre] = ci; }
      dessinerO();
    });
    valider.addEventListener('click', function () {
      if (etat.fini || places.indexOf(null) !== -1) return;
      var bons = [];
      places.forEach(function (ci, r) { if (ci === r) bons.push(r); });
      etat.essais.push(bons);
      places.forEach(function (ci, r) {
        if (ci === r) { etat.fixes[r] = ci; }
        else {
          var b = boutons[ci];
          b.classList.remove('faux'); void b.offsetWidth; b.classList.add('faux');
          places[r] = null;
        }
      });
      sauver();
      if (bons.length === N) { dessinerO(true); finir(true, detailO(), partageO()); }
      else if (etat.essais.length >= ESSAIS_O) {
        etat.fixes = cartesO.map(function (_, i) { return i; });
        places = cartesO.map(function (_, i) { return i; });
        dessinerO(true); finir(false, detailO(), partageO());
      } else dessinerO();
    });
    if (etat.fini) {
      places = cartesO.map(function (_, i) { return i; });
      dessinerO(true);
      montrerFin(detailO(), partageO());
    } else dessinerO();
    return;
  }

  /* ---------- Question mystère : 3 questions par jour ---------- */
  if (type === 'quiz') {
    var Q = [];
    try { Q = JSON.parse($('quiz-liste').textContent) || []; } catch (e) { Q = []; }
    if (Q.length < 3) return;
    /* Chaque « tour » de la liste est mélangé une fois ; on avance de 3 questions par jour. */
    var debutQ = (n - 1) * 3;
    var serie = [];
    for (var q = 0; q < 3; q++) {
      var pos = debutQ + q, tour = Math.floor(pos / Q.length);
      var hq = (function (s) { var g = s * 2246822519 % 4294967296; return function () { g = (g + 0x6D2B79F5) | 0; var t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })(tour + 7);
      var ord = melanger(Q.map(function (_, i) { return i; }), hq);
      serie.push(Q[ord[pos % Q.length]]);
    }
    etat.rep = etat.rep || [];
    var hc = graineDe(3);
    // Facile : 2 réponses au choix ; moyen : 3 ; difficile : 4.
    var nbRep = { facile: 2, moyen: 3, difficile: 4 }[niveau];
    var options = serie.map(function (x) { return melanger(x.r.map(function (_, i) { return i; }).slice(0, Math.max(2, Math.min(nbRep, x.r.length))), hc); });
    var points = $('quiz-points').children;
    var zq = $('quiz-q'), zc = $('quiz-choix'), zb = $('quiz-bref'), suiv = $('quiz-suivant');
    var score = function () { return etat.rep.filter(function (v) { return v === 0; }).length; };
    var actuelle = Math.min(etat.rep.length, 2);
    var montrer = function (iq) {
      actuelle = iq;
      var x = serie[iq];
      zq.textContent = x.q;
      vider(zc);
      options[iq].forEach(function (ri) {
        var b = el('button', 'quiz-rep', x.r[ri]); b.type = 'button'; b.setAttribute('data-r', ri); zc.appendChild(b);
      });
      zb.hidden = true; suiv.hidden = true;
      for (var k = 0; k < 3; k++) {
        points[k].className = k < etat.rep.length ? (etat.rep[k] === 0 ? 'bien' : 'faux') : (k === iq ? 'actif' : '');
      }
      if (etat.rep[iq] != null) corriger(iq, etat.rep[iq]);
    };
    var corriger = function (iq, choix) {
      Array.prototype.forEach.call(zc.children, function (b) {
        var ri = Number(b.getAttribute('data-r'));
        b.disabled = true;
        if (ri === 0) b.classList.add('bien');
        else if (ri === choix) b.classList.add('faux');
      });
      points[iq].className = choix === 0 ? 'bien' : 'faux';
      zb.textContent = serie[iq].bref; zb.hidden = false;
      suiv.textContent = iq < 2 ? suiv.getAttribute('data-suivant') : suiv.getAttribute('data-fin');
      suiv.hidden = false;
    };
    zc.addEventListener('click', function (e) {
      var b = e.target.closest('.quiz-rep'); if (!b || b.disabled) return;
      lancer();
      var ch = Number(b.getAttribute('data-r'));
      etat.rep[actuelle] = ch; sauver();
      corriger(actuelle, ch);
    });
    var bilan = function () { return (T.score || '{k}/3').split('{k}').join(score()); };
    suiv.addEventListener('click', function () {
      if (actuelle < 2) montrer(actuelle + 1);
      else {
        suiv.hidden = true;
        if (!etat.fini) finir(score() >= 2, bilan(), bilan());
      }
    });
    if (etat.fini) { montrer(2); suiv.hidden = true; etat.gagne = score() >= 2; montrerFin(bilan(), bilan()); }
    else montrer(actuelle);
  }
})();
