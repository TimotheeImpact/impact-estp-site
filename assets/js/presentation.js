// Vidéo de présentation du site (_includes/presentation-video.html).
// Première visite sur le site web : une petite carte en bas, 2 secondes après l'arrivée. Pas dans l'appli, qui a son propre guide.
// Fermer la carte ou la vidéo la range pour de bon (localStorage « impact-presentation ») ; [data-presentation] la rouvre.
(function () {
  'use strict';
  var racine = document.documentElement;
  var carte = document.getElementById('pv-carte');
  var fond = document.getElementById('pv');
  if (!carte || !fond) return;
  var video = fond.querySelector('video');
  var test = fond.hasAttribute('data-test');
  var CLE = 'impact-presentation';
  var lire = function () { try { return window.localStorage.getItem(CLE); } catch (e) { return null; } };
  var vu = function () { try { window.localStorage.setItem(CLE, 'vu'); } catch (e) {} };
  var avant = null;

  var rangerCarte = function () { carte.hidden = true; };
  var ouvrir = function () {
    rangerCarte();
    vu();
    avant = document.activeElement;
    fond.hidden = false;
    document.body.classList.add('pv-ouvert');
    var f = fond.querySelector('.pv-fermer');
    if (f) f.focus();
    if (video) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
  };
  var fermer = function () {
    if (fond.hidden) return;
    if (video) video.pause();
    fond.hidden = true;
    document.body.classList.remove('pv-ouvert');
    if (avant && avant.focus) avant.focus();
  };

  document.addEventListener('click', function (e) {
    var c = e.target.closest ? e.target : null;
    if (!c) return;
    if (c.closest('[data-presentation]')) { e.preventDefault(); ouvrir(); return; }
    if (c.closest('[data-presentation-non]')) { vu(); rangerCarte(); return; }
    if (c.closest('[data-presentation-fermer]') || c === fond) fermer();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermer(); });
  if (video) video.addEventListener('ended', function () { window.setTimeout(fermer, 600); });

  var appli = racine.classList.contains('en-appli');
  if (test || (!appli && lire() !== 'vu' && !/[?&]sans-presentation\b/.test(window.location.search))) {
    window.setTimeout(function () { carte.hidden = false; }, test ? 300 : 2000);
  }
})();
