// Vidéo de présentation du site (_includes/presentation-video.html).
// - Bulle en bas à gauche à chaque visite tant que la vidéo n'a pas été regardée (pas dans l'appli, qui a son arrivée guidée).
// - La croix range la bulle pour cette visite seulement (sessionStorage) ; elle revient à la suivante.
// - Regardée = 15 secondes vues ou fin atteinte : la bulle ne revient plus (localStorage « impact-presentation »).
// - « Revoir la présentation » est ajouté dans Paramètres (roue), partout.
(function () {
  'use strict';
  var racine = document.documentElement;
  var bulle = document.getElementById('pv-bulle');
  var fond = document.getElementById('pv');
  if (!bulle || !fond) return;
  var video = fond.querySelector('video');
  var test = fond.hasAttribute('data-test');
  var ls = function (k, v) { try { if (v === undefined) return window.localStorage.getItem(k); window.localStorage.setItem(k, v); } catch (e) { return null; } };
  var ss = function (k, v) { try { if (v === undefined) return window.sessionStorage.getItem(k); window.sessionStorage.setItem(k, v); } catch (e) { return null; } };
  var vue = function () { return ls('impact-presentation') === 'vu'; };
  var avant = null;
  var vertical = function () { return window.matchMedia && window.matchMedia('(max-width: 700px) and (orientation: portrait)').matches; };

  var montrerBulle = function () {
    var ok = test || (!vue() && ss('pv-ferme') !== '1' && !racine.classList.contains('en-appli'));
    bulle.hidden = !ok;
  };
  var ouvrir = function () {
    bulle.hidden = true;
    var v = vertical();
    var src = v ? fond.getAttribute('data-src-vertical') : fond.getAttribute('data-src');
    if (video.getAttribute('src') !== src) {
      video.setAttribute('src', src);
      video.setAttribute('poster', v ? fond.getAttribute('data-poster-vertical') : fond.getAttribute('data-poster'));
    }
    fond.classList.toggle('pv-vertical', v);
    avant = document.activeElement;
    fond.hidden = false;
    document.body.classList.add('pv-ouvert');
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
    if (video.textTracks && video.textTracks[0]) video.textTracks[0].mode = 'showing';
    var f = fond.querySelector('.pv-fermer');
    if (f) f.focus({ preventScroll: true });
  };
  var fermer = function () {
    if (fond.hidden) return;
    video.pause();
    fond.hidden = true;
    document.body.classList.remove('pv-ouvert');
    if (avant && avant.focus) avant.focus({ preventScroll: true });
    montrerBulle();
  };
  video.addEventListener('timeupdate', function () { if (video.currentTime >= 15) ls('impact-presentation', 'vu'); });
  video.addEventListener('ended', function () { ls('impact-presentation', 'vu'); window.setTimeout(fermer, 700); });

  document.addEventListener('click', function (e) {
    var c = e.target;
    if (!c || !c.closest) return;
    if (c.closest('[data-presentation]')) {
      e.preventDefault();
      var reg = c.closest('details.reglages-site');
      if (reg) reg.removeAttribute('open');
      ouvrir();
      return;
    }
    if (c.closest('[data-presentation-non]')) { ss('pv-ferme', '1'); bulle.hidden = true; return; }
    if (c.closest('[data-presentation-fermer]') || c === fond) fermer();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermer(); });

  // Paramètres (roue) : « Revoir la présentation », juste après « Installer l'appli » / « Revoir le guide ».
  var guide = document.getElementById('regl-guide');
  var liste = guide && guide.closest('ul');
  if (liste) {
    var li = document.createElement('li');
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-presentation', '');
    var s = document.createElement('span');
    s.textContent = fond.getAttribute('data-revoir');
    b.appendChild(s);
    var chev = guide.querySelector('.regl-chev');
    if (chev) b.appendChild(chev.cloneNode(true));
    li.appendChild(b);
    liste.insertBefore(li, guide.closest('li').nextSibling);
  }

  window.setTimeout(montrerBulle, test ? 300 : 1500);
})();
