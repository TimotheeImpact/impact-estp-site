/* Mon profil : quatre onglets (Accueil, Stages, Assos, Compte), un seul visible à la fois (Timo, 23 déc. 2026).
   L'onglet suit l'adresse : #mes-stages, #assos, #mon-compte, ou l'identifiant d'un élément rangé dans un onglet
   (#c-candidatures, #ecole, #c-g-visibilite…, utilisés dans les mails et les notifications).
   Les autres scripts passent par window.ImpactProfil : montrer('compte') ou vers(element). */
(function () {
  'use strict';
  var espace = document.getElementById('c-espace');
  if (!espace) return;
  var boutons = Array.prototype.slice.call(espace.querySelectorAll('[data-onglet]'));
  var vues = Array.prototype.slice.call(espace.querySelectorAll('[data-panneau]'));
  var ANCRES = { accueil: '', stages: '#mes-stages', assos: '#assos', compte: '#mon-compte' };

  var montrer = function (nom) {
    if (!(nom in ANCRES)) return;
    boutons.forEach(function (b) {
      var oui = b.getAttribute('data-onglet') === nom;
      b.setAttribute('aria-selected', oui ? 'true' : 'false');
      b.tabIndex = oui ? 0 : -1;
    });
    vues.forEach(function (v) { v.hidden = v.getAttribute('data-panneau') !== nom; });
  };
  var vers = function (el) {
    var v = el && el.closest ? el.closest('[data-panneau]') : null;
    if (v && v.hidden) montrer(v.getAttribute('data-panneau'));
  };
  window.ImpactProfil = { montrer: montrer, vers: vers };

  var suivreAdresse = function () {
    var h = window.location.hash;
    var nom = Object.keys(ANCRES).filter(function (k) { return ANCRES[k] && ANCRES[k] === h; })[0];
    if (nom) { montrer(nom); return; }
    if (/^#[a-z][a-z0-9-]{1,40}$/.test(h)) vers(document.getElementById(h.slice(1)));
  };
  var choisir = function (nom) {
    montrer(nom);
    if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + window.location.search + ANCRES[nom]);
  };

  boutons.forEach(function (b, i) {
    b.addEventListener('click', function () { choisir(b.getAttribute('data-onglet')); });
    b.addEventListener('keydown', function (e) {
      var pas = e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowLeft' ? -1 : 0);
      if (!pas) return;
      e.preventDefault();
      var n = boutons[(i + pas + boutons.length) % boutons.length];
      choisir(n.getAttribute('data-onglet'));
      n.focus();
    });
  });
  document.getElementById('mp-completer').addEventListener('click', function (e) {
    e.preventDefault();
    choisir('stages');
    espace.scrollIntoView({ block: 'start' });
  });
  // « Langue, thème, notifications » : ouvre les Paramètres (la roue en haut de la page).
  document.getElementById('mp-reglages').addEventListener('click', function (e) {
    var roue = document.querySelector('details.reglages-site');
    if (!roue) return;
    e.stopPropagation(); // sinon le clic « en dehors » refermerait aussitôt le panneau
    document.documentElement.classList.remove('top-cache');
    roue.open = true;
    roue.querySelector('summary').focus();
  });
  window.addEventListener('hashchange', suivreAdresse);
  suivreAdresse();
})();
