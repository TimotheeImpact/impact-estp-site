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

  /* L'accueil au premier lancement (3 touches : se connecter, relier MyESTP, suivre ses assos) est dans demarrage.js. */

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
