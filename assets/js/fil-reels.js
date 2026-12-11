/* Fil de réels infini (/reels/) : plein écran, on glisse vers le haut, lecture automatique sans le son.
   Les réels (_data/reels.yml) sont mélangés, puis la liste est rejouée dans un nouvel ordre à l'infini.
   Seuls le réel à l'écran et ses voisins chargent leur vidéo, pour rester léger sur téléphone. */
(function () {
  'use strict';
  var fil = document.getElementById('fil-reels');
  if (!fil) return;
  var lire = function (id) { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  var reels = lire('reels-donnees') || [];
  var T = lire('reels-textes') || {};
  if (!reels.length) return;

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte) n.textContent = texte;
    return n;
  };

  // Le fil occupe tout l'écran sous l'en-tête.
  var tete = document.querySelector('.top');
  var caler = function () { fil.style.top = (tete ? Math.max(0, tete.getBoundingClientRect().bottom) : 0) + 'px'; };
  caler();
  window.addEventListener('resize', caler);

  var son = false;
  var melanger = function (a) {
    var b = a.slice();
    for (var i = b.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = b[i]; b[i] = b[j]; b[j] = x; }
    return b;
  };
  var dernier = null;
  var tour = function () {
    var l = melanger(reels);
    // Pas deux fois le même réel d'affilée entre deux tours.
    if (l.length > 1 && dernier && l[0].video === dernier) l.push(l.shift());
    dernier = l[l.length - 1].video;
    return l;
  };

  var boutonsSon = [];
  var majSon = function () {
    fil.querySelectorAll('video').forEach(function (v) { v.muted = !son; });
    boutonsSon.forEach(function (b) {
      b.setAttribute('aria-pressed', son ? 'true' : 'false');
      b.setAttribute('aria-label', son ? T.son_off : T.son_on);
      b.classList.toggle('actif', son);
    });
  };

  var partager = function (r, b) {
    var url = new URL(r.url, window.location.href).href;
    if (navigator.share) { navigator.share({ title: r.titre, url: url }).catch(function () { /* annulé */ }); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () {
      var avant = b.getAttribute('aria-label');
      b.setAttribute('aria-label', T.copie);
      b.classList.add('ok');
      setTimeout(function () { b.setAttribute('aria-label', avant); b.classList.remove('ok'); }, 1500);
    });
  };

  var carte = function (r) {
    var art = el('article', 'fil-reel');
    var v = el('video', 'fil-video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'none';
    v.poster = r.affiche;
    v.setAttribute('data-src', r.video);
    v.setAttribute('aria-label', r.titre);
    art.appendChild(v);

    // Appui sur la vidéo : pause / lecture.
    v.addEventListener('click', function () { if (v.paused) jouer(v); else v.pause(); art.classList.toggle('en-pause', v.paused); });

    var bas = el('div', 'fil-infos');
    if (r.invite) bas.appendChild(el('p', 'fil-qui', r.invite + (r.entreprise ? ' · ' + r.entreprise : '')));
    bas.appendChild(el('p', 'fil-titre', r.titre));
    var actions = el('div', 'fil-actions');
    var voir = el('a', 'btn small fil-voir', r.interview ? T.voir_interview : T.voir);
    voir.href = r.url;
    actions.appendChild(voir);
    if (r.interview && r.entreprise) {
      var post = el('a', 'btn small fil-postuler', (T.postuler || '').replace('%e', r.entreprise));
      post.href = r.url + '#postuler';
      actions.appendChild(post);
    }
    bas.appendChild(actions);
    art.appendChild(bas);

    var cote = el('div', 'fil-cote');
    var bSon = el('button', 'fil-rond fil-son');
    bSon.type = 'button';
    bSon.appendChild(el('span', 'fil-ico', ''));
    bSon.addEventListener('click', function () { son = !son; majSon(); if (son) jouer(v); });
    boutonsSon.push(bSon);
    cote.appendChild(bSon);
    var bPart = el('button', 'fil-rond fil-partage');
    bPart.type = 'button';
    bPart.setAttribute('aria-label', T.partager);
    bPart.appendChild(el('span', 'fil-ico', ''));
    bPart.addEventListener('click', function () { partager(r, bPart); });
    cote.appendChild(bPart);
    art.appendChild(cote);
    return art;
  };

  var jouer = function (v) {
    if (!v.src) v.src = v.getAttribute('data-src');
    v.muted = !son;
    var p = v.play();
    if (p && p.catch) p.catch(function () {
      // Lecture avec le son refusée par le navigateur : on relance sans le son.
      if (!v.muted) { son = false; majSon(); v.play().catch(function () { /* l'affiche reste */ }); }
    });
  };

  var cartes = [];
  var ajouterTour = function () {
    tour().forEach(function (r) { var c = carte(r); fil.appendChild(c); cartes.push(c); obs && obs.observe(c); });
    majSon();
  };

  var obs = null;
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if ('IntersectionObserver' in window) {
    obs = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        var c = e.target;
        var v = c.querySelector('video');
        var i = cartes.indexOf(c);
        if (e.isIntersecting && e.intersectionRatio > 0.6) {
          c.classList.remove('en-pause');
          if (!calme) jouer(v); else if (!v.src) v.src = v.getAttribute('data-src');
          // Préparer le suivant ; recharger un tour quand on approche de la fin.
          var suiv = cartes[i + 1];
          if (suiv) { var vs = suiv.querySelector('video'); if (!vs.src) { vs.src = vs.getAttribute('data-src'); vs.preload = 'auto'; } }
          if (i >= cartes.length - 2) ajouterTour();
          if (i > 0) document.getElementById('fil-glisse') && document.getElementById('fil-glisse').classList.add('cache');
        } else {
          v.pause();
          // Loin de l'écran : on libère la vidéo.
          var cur = cartes.filter(function (x) { return x.classList.contains('vu'); });
          if (cur.length && Math.abs(i - cartes.indexOf(cur[0])) > 3 && v.src) { v.removeAttribute('src'); v.load(); }
        }
        c.classList.toggle('vu', e.isIntersecting && e.intersectionRatio > 0.6);
      });
    }, { root: fil, threshold: [0, 0.6, 1] });
  }
  ajouterTour();
  if (!obs) cartes.forEach(function (c) { c.querySelector('video').src = c.querySelector('video').getAttribute('data-src'); });

  // Clavier : flèches haut / bas.
  fil.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'PageDown' && e.key !== 'PageUp') return;
    e.preventDefault();
    var bas = e.key === 'ArrowDown' || e.key === 'PageDown';
    fil.scrollBy({ top: (bas ? 1 : -1) * fil.clientHeight, behavior: calme ? 'auto' : 'smooth' });
  });
  fil.focus({ preventScroll: true });
})();
