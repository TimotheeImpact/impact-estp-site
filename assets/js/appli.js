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
  if (premiere && !window.location.hash) premiere.open = true;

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
})();
