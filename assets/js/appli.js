/* Appli installée (classe en-appli) : comportement façon Instagram.
   - l'en-tête se cache quand on descend et revient quand on remonte ;
   - toucher l'onglet de la page en cours remonte en haut de la page ;
   - page Réels marquée pour le plein écran. */
(function () {
  'use strict';
  var racine = document.documentElement;
  if (!racine.classList.contains('en-appli')) return;
  if (document.getElementById('fil-reels')) racine.classList.add('page-reels');

  // Dans l'appli, la première partie dépliable d'une page est ouverte : on voit le contenu tout de suite
  // (sur le site, tout reste fermé à l'arrivée).
  var premiere = document.querySelector('main details.fold');
  var agendaEnTete = document.querySelector('.evts-agenda') && racine.classList.contains('a-compte');
  if (premiere && !window.location.hash && !agendaEnTete) premiere.open = true;

  var dernier = window.scrollY, attente = false;
  window.addEventListener('scroll', function () {
    if (attente) return;
    attente = true;
    window.requestAnimationFrame(function () {
      var y = window.scrollY;
      if (y > dernier + 6 && y > 80) racine.classList.add('top-cache');
      else if (y < dernier - 6 || y < 80) racine.classList.remove('top-cache');
      dernier = y;
      attente = false;
    });
  }, { passive: true });
  // La recherche ou les réglages ouverts : l'en-tête reste visible.
  document.addEventListener('focusin', function (e) { if (e.target.closest && e.target.closest('.top')) racine.classList.remove('top-cache'); });

  Array.prototype.forEach.call(document.querySelectorAll('.barre-appli a[aria-current="page"]'), function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var fil = document.getElementById('fil-reels');
      if (fil) fil.scrollTo({ top: 0, behavior: 'smooth' });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  /* ---------- Accueil guidé au premier lancement (une seule fois sur ce téléphone) ---------- */
  var cfgEl = document.getElementById('guide-appli');
  var dejaVu = false;
  try { dejaVu = window.localStorage.getItem('impact-guide') === 'vu'; } catch (e) { dejaVu = true; }
  if (cfgEl && !dejaVu && !racine.classList.contains('page-reels')) {
    var cfg = {};
    try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { cfg = {}; }
    var T = cfg.textes || {};
    var connecte = racine.classList.contains('a-compte');
    var etapes = connecte
      ? [{ t: T.g1_t, d: T.g1_d, bati: true },
         { t: T.g2_t, d: T.g2_d, b: T.g2_b, lien: cfg.agenda, ico: 'agenda' },
         { t: T.g3_t, d: T.g3_d, b: T.g3_b, lien: cfg.assos, ico: 'assos' },
         { t: T.g4_t, d: T.g4_d, b: T.g4_b, lien: cfg.notifs, ico: 'notifs' }]
      : [{ t: T.g1_t, d: T.g1_d, bati: true },
         { t: T.g0_t, d: T.g0_d, b: T.g0_b, lien: cfg.compte, ico: 'compte' }];
    var mk = function (tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt) n.textContent = txt; return n; };
    var fini = function () { try { window.localStorage.setItem('impact-guide', 'vu'); } catch (e) { /* rien */ } };
    var montrer = function () {
      var fond = mk('div', 'guide');
      fond.setAttribute('role', 'dialog');
      fond.setAttribute('aria-modal', 'true');
      var carte = mk('div', 'guide-carte');
      fond.appendChild(carte);
      var i = 0;
      var fermer = function () { fini(); fond.classList.add('guide-part'); window.setTimeout(function () { fond.remove(); }, 250); };
      var dessiner = function () {
        var e = etapes[i];
        carte.replaceChildren();
        if (e.bati) {
          var img = mk('img', 'guide-bati');
          img.src = cfg.bati; img.alt = ''; img.width = 110; img.height = 128;
          carte.appendChild(img);
        } else {
          carte.appendChild(mk('span', 'guide-ico guide-ico-' + e.ico));
        }
        var h = mk('h2', 'guide-t', e.t);
        h.id = 'guide-t';
        fond.setAttribute('aria-labelledby', 'guide-t');
        carte.appendChild(h);
        carte.appendChild(mk('p', 'guide-d', e.d));
        var pts = mk('div', 'guide-points');
        etapes.forEach(function (x, k) { pts.appendChild(mk('span', k === i ? 'actif' : '')); });
        carte.appendChild(pts);
        var bas = mk('div', 'guide-bas');
        var dernier = i === etapes.length - 1;
        if (e.lien) {
          var a = mk('a', 'btn primary', e.b);
          a.href = e.lien;
          a.addEventListener('click', fini);
          bas.appendChild(a);
          var suite = mk('button', 'guide-lien', dernier ? T.g_fin : T.g_plus_tard);
          suite.type = 'button';
          suite.addEventListener('click', function () { if (dernier) fermer(); else { i++; dessiner(); } });
          bas.appendChild(suite);
        } else {
          var b = mk('button', 'btn primary', dernier ? T.g_fin : T.g_suivant);
          b.type = 'button';
          b.addEventListener('click', function () { if (dernier) fermer(); else { i++; dessiner(); } });
          bas.appendChild(b);
          var passer = mk('button', 'guide-lien', T.g_passer);
          passer.type = 'button';
          passer.addEventListener('click', fermer);
          bas.appendChild(passer);
        }
        carte.appendChild(bas);
        var focus = carte.querySelector('.btn');
        if (focus) focus.focus();
      };
      dessiner();
      document.body.appendChild(fond);
    };
    window.setTimeout(montrer, racine.classList.contains('ouverture') ? 2300 : 400);
  }

  /* ---------- Hors connexion : le service worker garde les pages et fichiers déjà vus (sw.js) ---------- */
  if ('serviceWorker' in navigator) {
    try {
      var pol = window.impactPolitiqueSw || null;
      if (!pol && window.trustedTypes && window.trustedTypes.createPolicy) {
        pol = window.impactPolitiqueSw = window.trustedTypes.createPolicy('impact-sw', {
          createScriptURL: function (u) { if (u !== '/sw.js') throw new Error('adresse refusée'); return u; }
        });
      }
      navigator.serviceWorker.register(pol ? pol.createScriptURL('/sw.js') : '/sw.js', { scope: '/' }).catch(function () { /* rien */ });
    } catch (e) { /* rien */ }
  }
  var horsLigne = function () { racine.classList.toggle('hors-ligne', !navigator.onLine); };
  window.addEventListener('online', horsLigne);
  window.addEventListener('offline', horsLigne);
  horsLigne();
})();
