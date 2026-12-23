/* Mon profil : bouton « Personnaliser » (idée d'Adrien, élève ; Timo, 23 déc. 2026).
   Un décor derrière « Bonjour Prénom » (assets/img/decors) et un effet quand on clique, sur la page Mon profil seulement.
   Le choix est gardé avec le compte (métadonnées Supabase, assets/js/compte.js) : il suit l'élève sur tous ses appareils.
   compte.js envoie « impact:compte » à la connexion ; ce script renvoie « impact:style » à chaque nouveau choix. */
(function () {
  'use strict';
  var tete = document.querySelector('.page-head');
  var bouton = document.getElementById('mp-perso');
  var panneau = document.getElementById('mp-perso-panneau');
  if (!tete || !bouton || !panneau) return;

  var DECORS = ['', 'chateau', 'chantier', 'montagne', 'mer', 'espace', 'pont', 'ville', 'festival'];
  var EFFETS = ['', 'eclair', 'etoile', 'confetti', 'flocon', 'artifice'];
  var style = { decor: '', effet: '' };
  var connecte = false;
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var appliquer = function () {
    if (style.decor) tete.setAttribute('data-decor', style.decor); else tete.removeAttribute('data-decor');
    [['decor', style.decor], ['effet', style.effet]].forEach(function (x) {
      panneau.querySelectorAll('input[name="mp-' + x[0] + '"]').forEach(function (i) { i.checked = i.value === x[1]; });
    });
  };

  document.addEventListener('impact:compte', function (e) {
    var s = (e.detail && e.detail.style) || {};
    style = { decor: DECORS.indexOf(s.decor) > 0 ? s.decor : '', effet: EFFETS.indexOf(s.effet) > 0 ? s.effet : '' };
    connecte = true;
    bouton.hidden = false;
    appliquer();
  });

  /* ---------- Décors à débloquer (Timo, 23 déc. 2026) ----------
     Points de Parcours et jeux, évènements passés où l'élève avait un billet : compte.js envoie « impact:acquis ».
     Les XP gardés sur l'appareil comptent aussi, pour un élève sans pseudo de classement. */
  var VUS = 'impact-decors-vus';
  var xpLocal = function () {
    var n = 0;
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (/^impact-parcours-/.test(k)) n += Number((JSON.parse(window.localStorage.getItem(k)) || {}).xp) || 0;
      }
    } catch (e) { /* rien */ }
    return n;
  };
  document.addEventListener('impact:acquis', function (e) {
    var d = e.detail || {};
    var acquis = { points: Math.max(Number(d.points) || 0, xpLocal()), evts: Number(d.evts) || 0 };
    var vus = [];
    try { vus = JSON.parse(window.localStorage.getItem(VUS) || '[]') || []; } catch (x) { vus = []; }
    var neufs = [];
    panneau.querySelectorAll('[data-verrou]').forEach(function (l) {
      var i = l.querySelector('input');
      // Un décor déjà porté reste ouvert, même si le compte ne répond pas.
      var ouvert = acquis[l.getAttribute('data-verrou')] >= Number(l.getAttribute('data-seuil')) || i.value === style.decor || i.value === style.effet;
      i.disabled = !ouvert;
      l.classList.toggle('ouvert', ouvert);
      if (ouvert && vus.indexOf(i.value) < 0) neufs.push(i.value);
    });
    if (!neufs.length) return;
    bouton.classList.add('nouveau');
    bouton.title = panneau.getAttribute('data-nouveau') || '';
    bouton.addEventListener('click', function () {
      bouton.classList.remove('nouveau');
      bouton.removeAttribute('title');
      try { window.localStorage.setItem(VUS, JSON.stringify(vus.concat(neufs))); } catch (x) { /* rien */ }
    }, { once: true });
  });

  bouton.addEventListener('click', function () {
    var ouvrir = panneau.hidden;
    panneau.hidden = !ouvrir;
    bouton.setAttribute('aria-expanded', ouvrir ? 'true' : 'false');
  });

  var attente = null;
  var dernier = null; // dernier clic dans le choix des effets
  panneau.addEventListener('change', function (e) {
    var i = e.target;
    if (i.name === 'mp-decor' && DECORS.indexOf(i.value) >= 0) style.decor = i.value;
    else if (i.name === 'mp-effet' && EFFETS.indexOf(i.value) >= 0) style.effet = i.value;
    else return;
    appliquer();
    // On montre tout de suite l'effet choisi, à l'endroit touché.
    if (i.name === 'mp-effet' && dernier && Date.now() - dernier.t < 800) jouer(dernier.x, dernier.y);
    window.clearTimeout(attente);
    attente = window.setTimeout(function () {
      document.dispatchEvent(new CustomEvent('impact:style', { detail: { decor: style.decor, effet: style.effet } }));
    }, 700);
  });

  /* ---------- Effets au clic ---------- */
  var SVG = 'http://www.w3.org/2000/svg';
  var hasard = function (a, b) { return a + Math.random() * (b - a); };
  var retirer = function (el, ms) { window.setTimeout(function () { el.remove(); }, ms); };

  // Un éclair en zigzag qui descend du haut jusqu'au doigt, avec une branche. Pas de flash plein écran.
  var eclair = function (x, y) {
    var haut = Math.max(0, y - 280);
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'mp-eclair');
    svg.setAttribute('aria-hidden', 'true');
    var pas = Math.max(3, Math.round((y - haut) / 38));
    var px = x + hasard(-50, 50);
    var points = [[px, haut]];
    for (var i = 1; i < pas; i++) {
      var t = i / pas;
      points.push([px + (x - px) * t + (i % 2 ? 1 : -1) * hasard(8, 24) * (1 - t * 0.5), haut + (y - haut) * t]);
    }
    points.push([x, y]);
    var depart = points[Math.floor(points.length / 2)];
    var sens = depart[0] > x ? 1 : -1;
    var branche = [depart, [depart[0] + sens * hasard(16, 28), depart[1] + 22], [depart[0] + sens * hasard(20, 34), depart[1] + 48]];
    [[points, 'halo'], [points, 'trait'], [branche, 'trait fin']].forEach(function (l) {
      var p = document.createElementNS(SVG, 'polyline');
      p.setAttribute('points', l[0].map(function (c) { return c[0].toFixed(1) + ',' + c[1].toFixed(1); }).join(' '));
      p.setAttribute('class', l[1]);
      svg.appendChild(p);
    });
    document.body.appendChild(svg);
    retirer(svg, 520);
  };

  var COULEURS = ['#d43c2f', '#f4c542', '#5c9d3d', '#3f8fd2', '#0b3e4a'];
  var pluie = function (x, y, nom, signe, n) {
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span');
      s.className = 'mp-grain mp-grain-' + nom;
      s.setAttribute('aria-hidden', 'true');
      if (signe) s.textContent = signe;
      var angle = (i / n) * Math.PI * 2 + hasard(-0.3, 0.3);
      var force = hasard(36, 84);
      s.style.setProperty('left', x + 'px');
      s.style.setProperty('top', y + 'px');
      s.style.setProperty('--dx', (Math.cos(angle) * force).toFixed(0) + 'px');
      s.style.setProperty('--dy', (Math.sin(angle) * force + (nom === 'etoile' || nom === 'artifice' ? 0 : 46)).toFixed(0) + 'px');
      s.style.setProperty('--tour', hasard(-260, 260).toFixed(0) + 'deg');
      if (nom === 'confetti' || nom === 'artifice') s.style.setProperty('background-color', COULEURS[i % COULEURS.length]);
      document.body.appendChild(s);
      retirer(s, 950);
    }
  };

  var jouer = function (x, y) {
    if (!connecte || !style.effet || calme) return;
    if (style.effet === 'eclair') eclair(x, y);
    else if (style.effet === 'etoile') pluie(x, y, 'etoile', '★', 9);
    else if (style.effet === 'artifice') {
      // Trois gerbes, l'une après l'autre, autour du doigt.
      [[0, 0], [-46, -58], [50, -40]].forEach(function (d, k) {
        window.setTimeout(function () { pluie(x + d[0], y + d[1], 'artifice', '', 14); }, k * 170);
      });
    } else if (style.effet === 'flocon') pluie(x, y, 'flocon', '❄\uFE0E', 9);
    else pluie(x, y, 'confetti', '', 16);
  };

  document.addEventListener('click', function (e) {
    // detail vaut 0 pour un clic au clavier : il n'a pas de position à l'écran.
    if (!e.isTrusted || !e.detail) return;
    // Sur un choix d'effet, le clic arrive avant le changement : jouer ici montrerait l'ancien effet (retour d'Adrien, 23 déc. 2026).
    var i = e.target && e.target.closest ? e.target.closest('.mp-choix-1') : null;
    i = i && i.querySelector('input[name="mp-effet"]');
    if (i && i.value !== style.effet) { dernier = { x: e.clientX, y: e.clientY, t: Date.now() }; return; }
    jouer(e.clientX, e.clientY);
  }, true);
})();
