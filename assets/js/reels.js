/* Reels de l'accueil : lecture automatique sans le son, en boucle, seulement quand le reel est à l'écran.
   Avec « réduire les animations » activé, rien ne démarre tout seul : un clic sur le reel le lance. */
(function () {
  'use strict';
  var videos = Array.prototype.slice.call(document.querySelectorAll('.reel-video'));
  if (!videos.length) return;
  var calme = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || document.documentElement.classList.contains('tel-site');
  // Lecture refusée (iPhone en mode économie d'énergie, par exemple) : on affiche ▶ et un toucher lance le reel.
  var aToucher = function (v) {
    var reel = v.closest('.reel');
    if (!reel || reel.classList.contains('reel-arret')) return;
    reel.classList.add('reel-arret');
    v.parentNode.addEventListener('click', function (ev) {
      if (v.paused) { ev.preventDefault(); v.play().then(function () { reel.classList.remove('reel-arret'); }).catch(function () { /* rien */ }); }
    });
  };
  var jouer = function (v) { var p = v.play(); if (p && p.catch) p.catch(function () { aToucher(v); }); };
  // Première image visible tout de suite (Safari n'affiche parfois rien tant que la vidéo n'a rien chargé),
  // mais seulement quand on approche des reels : ils sont bas dans la page (Timo, 25 déc., vitesse).
  var preparer = function (v) {
    var a = v.getAttribute('data-affiche');
    if (a) { v.poster = a; v.removeAttribute('data-affiche'); }
    if (v.preload === 'none') v.preload = 'metadata';
  };
  if ('IntersectionObserver' in window) {
    var proche = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) { if (e.isIntersecting) { proche.unobserve(e.target); preparer(e.target); } });
    }, { rootMargin: '600px 300px' });
    videos.forEach(function (v) { proche.observe(v); });
  } else videos.forEach(preparer);

  if (!calme && 'IntersectionObserver' in window) {
    var obs = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting && e.intersectionRatio > 0.4) { if (v.preload === 'none') v.preload = 'auto'; jouer(v); } else { v.pause(); }
      });
    }, { threshold: [0, 0.4, 0.8] });
    videos.forEach(function (v) { obs.observe(v); });
  } else {
    videos.forEach(aToucher);
  }

  /* Bouton son : un seul reel parle à la fois */
  document.querySelectorAll('.reel-son').forEach(function (b) {
    var v = b.parentNode.querySelector('.reel-video');
    b.addEventListener('click', function () {
      var allumer = v.muted;
      videos.forEach(function (x) {
        x.muted = true;
        var bx = x.closest('.reel').querySelector('.reel-son');
        bx.setAttribute('aria-pressed', 'false');
        bx.textContent = bx.getAttribute('data-on');
      });
      if (allumer) {
        v.muted = false;
        v.currentTime = 0;
        jouer(v);
        b.setAttribute('aria-pressed', 'true');
        b.textContent = b.getAttribute('data-off');
      }
    });
  });
})();
