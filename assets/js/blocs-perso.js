/* Mon profil : chaque élève range ses blocs comme il veut (glisser-déposer, ou flèches monter/descendre).
   Bouton « Organiser » ajouté à côté de la roue des paramètres. Ordre gardé sur l'appareil (localStorage).
   Les blocs sont les enfants directs de .compte-principal (sauf le message de bienvenue, toujours en tête).
   Aucun HTML écrit (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var col = document.querySelector('.compte-principal');
  var barre = document.querySelector('.compte-barre');
  if (!col || !barre) return;
  var T = {};
  try { T = JSON.parse(document.getElementById('blocs-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  var CLE = 'impact-ordre-profil';
  var FIXES = { 'c-bienvenue': true };

  var cle = function (b) { return b.id || (b.classList.contains('compte-bord') ? 'bord' : ''); };
  var blocs = function () {
    return Array.prototype.filter.call(col.children, function (b) {
      return b.tagName !== 'SCRIPT' && cle(b) && !FIXES[b.id];
    });
  };
  var visibles = function () { return blocs().filter(function (b) { return !b.hidden; }); };
  var defaut = blocs().map(cle);
  var titre = function (b) {
    var h = b.querySelector('h2, .compte-bloc-t, legend');
    return h ? h.textContent.trim() : cle(b);
  };

  var enregistrer = function () {
    try { window.localStorage.setItem(CLE, JSON.stringify(blocs().map(cle))); } catch (e) { /* rien */ }
  };
  var appliquer = function (ordre) {
    var parCle = {};
    blocs().forEach(function (b) { parCle[cle(b)] = b; });
    var fin = null;
    // On réinsère dans l'ordre voulu, à la place du premier bloc (le bienvenue et les scripts restent devant).
    var premier = blocs()[0];
    var ancre = premier ? premier.previousSibling : null;
    ordre.forEach(function (k) {
      var b = parCle[k];
      if (!b) return;
      if (fin) fin.after(b); else if (ancre) ancre.after(b); else col.prepend(b);
      fin = b;
      delete parCle[k];
    });
    // Les blocs nouveaux (pas encore dans l'ordre enregistré) gardent leur place relative, à la fin.
    Object.keys(parCle).forEach(function (k) { if (fin) { fin.after(parCle[k]); fin = parCle[k]; } });
  };
  try {
    var o = JSON.parse(window.localStorage.getItem(CLE) || 'null');
    if (Array.isArray(o) && o.length) appliquer(o);
  } catch (e) { /* rien */ }

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte) n.textContent = texte;
    return n;
  };
  var svg = function (d) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    s.appendChild(p);
    return s;
  };

  /* ---------- Bouton Organiser ---------- */
  var bouton = el('button', 'blocs-btn');
  bouton.type = 'button';
  bouton.setAttribute('aria-pressed', 'false');
  // Pictogramme seul (Timo, 14 déc. 2026) : trois traits = organiser, coche = terminé.
  var ICO_ORG = 'M4 7h16M4 12h16M4 17h16', ICO_OK = 'M5 12.5l4.5 4.5L19 7.5';
  var ico = svg(ICO_ORG);
  bouton.appendChild(ico);
  bouton.setAttribute('aria-label', txt('organiser'));
  bouton.title = txt('organiser');
  barre.prepend(bouton);

  var aide = el('div', 'blocs-aide');
  aide.hidden = true;
  var reinit = el('button', 'blocs-reinit');
  reinit.type = 'button';
  reinit.setAttribute('aria-label', txt('reinit'));
  reinit.title = txt('reinit');
  reinit.appendChild(svg('M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5'));
  aide.appendChild(reinit);
  col.prepend(aide);
  var annonce = el('p', 'visually-hidden');
  annonce.setAttribute('aria-live', 'polite');
  col.prepend(annonce);

  var edition = false;
  var liste = null;
  // En mode Organiser, les blocs sont repliés en une liste de lignes (titre, poignée, flèches) ; chaque ligne bouge son bloc.
  var lignes = function () { return liste ? Array.prototype.slice.call(liste.children) : []; };
  var blocDe = function (li) { return li._bloc; };
  var suivreLigne = function (li) {
    // Le bloc suit sa ligne : même voisin que dans la liste.
    var ls = lignes(), i = ls.indexOf(li);
    var b = blocDe(li);
    if (i > 0) blocDe(ls[i - 1]).after(b);
    else { var p = blocs().filter(function (x) { return x !== b; })[0]; if (p) p.before(b); }
  };
  var majFleches = function () {
    var ls = lignes();
    ls.forEach(function (li, i) {
      li.querySelector('.blocs-haut').disabled = i === 0;
      li.querySelector('.blocs-bas').disabled = i === ls.length - 1;
    });
  };
  var deplacer = function (li, sens) {
    var ls = lignes(), i = ls.indexOf(li), j = i + sens;
    if (j < 0 || j >= ls.length) return;
    if (sens < 0) ls[j].before(li); else ls[j].after(li);
    suivreLigne(li);
    enregistrer();
    majFleches();
    annonce.textContent = titre(blocDe(li)) + ' : ' + (lignes().indexOf(li) + 1) + '/' + ls.length;
  };

  /* Glisser : on suit le doigt ou la souris et on place la ligne au-dessus de la ligne survolée. */
  var glisser = function (li, ev) {
    ev.preventDefault();
    // Écoute sur la fenêtre : déplacer la ligne dans la page fait perdre la capture du pointeur.
    var poignee = window;
    li.classList.add('blocs-saisi');
    var bouger = function (e) {
      var y = e.clientY;
      var v = lignes().filter(function (x) { return x !== li; });
      var avant = null;
      for (var i = 0; i < v.length; i++) {
        var r = v[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) { avant = v[i]; break; }
      }
      if (avant) { if (li.nextElementSibling !== avant) avant.before(li); }
      else if (v.length && liste.lastElementChild !== li) liste.appendChild(li);
      if (y < 60) window.scrollBy(0, -12); else if (y > window.innerHeight - 60) window.scrollBy(0, 12);
    };
    var lacher = function () {
      li.classList.remove('blocs-saisi');
      poignee.removeEventListener('pointermove', bouger);
      poignee.removeEventListener('pointerup', lacher);
      poignee.removeEventListener('pointercancel', lacher);
      lignes().forEach(suivreLigne);
      enregistrer();
      majFleches();
    };
    poignee.addEventListener('pointermove', bouger);
    poignee.addEventListener('pointerup', lacher);
    poignee.addEventListener('pointercancel', lacher);
  };

  var ouvrir = function (oui) {
    edition = oui;
    col.classList.toggle('blocs-edition', oui);
    bouton.setAttribute('aria-pressed', oui ? 'true' : 'false');
    bouton.classList.toggle('blocs-btn-actif', oui);
    ico.firstChild.setAttribute('d', oui ? ICO_OK : ICO_ORG);
    bouton.setAttribute('aria-label', oui ? txt('termine') : txt('organiser'));
    bouton.title = bouton.getAttribute('aria-label');
    aide.hidden = !oui;
    if (liste) { liste.remove(); liste = null; }
    if (!oui) return;
    liste = el('ol', 'blocs-liste');
    visibles().forEach(function (b) {
      var li = el('li', 'blocs-ligne');
      li._bloc = b;
      var p = el('button', 'blocs-poignee');
      p.type = 'button';
      p.setAttribute('aria-label', txt('deplacer') + ' : ' + titre(b));
      p.appendChild(svg('M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'));
      p.addEventListener('pointerdown', function (ev) { glisser(li, ev); });
      var nom = el('span', 'blocs-nom', titre(b));
      var h = el('button', 'blocs-fleche blocs-haut');
      h.type = 'button'; h.setAttribute('aria-label', txt('monter') + ' : ' + titre(b));
      h.appendChild(svg('M6 15l6-6 6 6'));
      h.addEventListener('click', function () { deplacer(li, -1); h.focus(); });
      var d = el('button', 'blocs-fleche blocs-bas');
      d.type = 'button'; d.setAttribute('aria-label', txt('descendre') + ' : ' + titre(b));
      d.appendChild(svg('M6 9l6 6 6-6'));
      d.addEventListener('click', function () { deplacer(li, 1); d.focus(); });
      li.appendChild(p); li.appendChild(nom); li.appendChild(h); li.appendChild(d);
      liste.appendChild(li);
    });
    aide.after(liste);
    majFleches();
  };
  bouton.addEventListener('click', function () { ouvrir(!edition); });
  reinit.addEventListener('click', function () {
    try { window.localStorage.removeItem(CLE); } catch (e) { /* rien */ }
    ouvrir(false);
    appliquer(defaut);
    ouvrir(true);
  });
  document.addEventListener('keydown', function (e) { if (edition && e.key === 'Escape') ouvrir(false); });
})();
