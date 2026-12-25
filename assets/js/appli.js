/* Appli installée (classe en-appli) : comportement façon Instagram.
   - l'en-tête se cache quand on descend et revient quand on remonte ;
   - toucher l'onglet de la page en cours remonte en haut de la page ;
   - page Réels marquée pour le plein écran ;
   - glisser le doigt de côté passe d'un onglet à l'autre. */
(function () {
  'use strict';
  var racine = document.documentElement;
  if (!racine.classList.contains('en-appli')) return;
  if (document.getElementById('fil-reels')) racine.classList.add('page-reels');

  // Les réels montent en haut de l'accueil dans l'appli (Timo, 17 déc. 2026 : l'onglet Réels laisse la place à Parcours).
  // Le site garde son ordre.
  var reelsAcc = document.querySelector('main section.block.reels');
  var repere = document.querySelector('main [data-demarrage]') || document.querySelector('main .stories-appli');
  if (reelsAcc && repere) { repere.after(reelsAcc); reelsAcc.classList.add('reels-haut'); }

  // Dans l'appli, la première partie dépliable d'une page est ouverte : on voit le contenu tout de suite
  // (sur le site, tout reste fermé à l'arrivée).
  var premiere = document.querySelector('main details.fold');
  var agendaEnTete = document.querySelector('.evts-agenda') && racine.classList.contains('a-compte');
  // Sauf « Rejoins le vivier » : sur la page des offres, elle reste repliée (Timo, 23 déc. 2026).
  if (premiere && premiere.id !== 'vivier' && !window.location.hash && !agendaEnTete) premiere.open = true;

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

  /* ---------- Glisser le doigt vers la gauche ou la droite : onglet suivant ou précédent (Timo, 16 déc. 2026) ----------
     Ordre de la barre de la partie ouverte (média ou appli étudiante). On ignore un geste qui part d'un bord (retour du téléphone),
     d'un champ, d'une zone qui défile de côté, ou quand une fenêtre est ouverte. */
  var onglets = Array.prototype.slice.call(document.querySelectorAll('.barre-appli a[data-onglet]'));
  var actuel = -1;
  onglets.forEach(function (a, i) { if (a.getAttribute('aria-current') === 'page') actuel = i; });
  var main = document.getElementById('contenu');
  var defileDeCote = function (n) {
    for (; n && n !== document.body; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 4) {
        var ox = window.getComputedStyle(n).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
    }
    return false;
  };
  var bloque = function (cible) {
    if (!cible || !cible.closest) return true;
    if (cible.closest('input, textarea, select, [contenteditable], dialog, canvas, .guide, .pas-glisser, .top, .barre-appli')) return true;
    if (document.querySelector('dialog[open], .guide')) return true;
    return defileDeCote(cible);
  };
  if (actuel !== -1 && main) {
    var dx0 = 0, dy0 = 0, t0 = 0, suivi = false;
    document.addEventListener('touchstart', function (e) {
      suivi = false;
      if (e.touches.length !== 1) return;
      var x = e.touches[0].clientX;
      if (x < 24 || x > window.innerWidth - 24 || bloque(e.target)) return;
      dx0 = x; dy0 = e.touches[0].clientY; t0 = Date.now(); suivi = true;
    }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!suivi) return;
      suivi = false;
      var t = e.changedTouches[0];
      var dx = t.clientX - dx0, dy = t.clientY - dy0;
      if (Date.now() - t0 > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      var vers = dx < 0 ? actuel + 1 : actuel - 1;
      if (vers < 0 || vers >= onglets.length) return;
      main.classList.add(dx < 0 ? 'glisse-g' : 'glisse-d');
      window.setTimeout(function () { window.location.href = onglets[vers].href; }, 120);
    }, { passive: true });
    // Retour arrière vers une page quittée en glissant : elle revient à sa place.
    window.addEventListener('pageshow', function () { main.classList.remove('glisse-g', 'glisse-d'); });
  }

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
  // Bandeau « Hors connexion » au-dessus des onglets ; s'il montre des données gardées, on ajoute leur date.
  var barre = document.querySelector('.barre-appli');
  var texteBase = barre ? (barre.getAttribute('data-hors-ligne') || '') : '';
  var copieVue = false;
  var horsLigne = function () { racine.classList.toggle('hors-ligne', !navigator.onLine || copieVue); };
  window.addEventListener('online', function () { copieVue = false; horsLigne(); });
  window.addEventListener('offline', horsLigne);
  horsLigne();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      var d = e.data || {};
      if (d.type !== 'impact-copie' || !barre) return;
      copieVue = true;
      if (d.t) {
        try {
          var f = new Intl.DateTimeFormat(racine.lang || 'fr', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          barre.setAttribute('data-hors-ligne', texteBase + ' (' + f.format(new Date(d.t)) + ')');
        } catch (err) { /* texte seul */ }
      }
      horsLigne();
    });

    // Préchargement, une fois par jour (Wi-Fi ou données mobiles, sauf « économie de données ») :
    // les onglets, les assos, les jeux, les fiches entreprises et les listes du site.
    try {
      var c = navigator.connection;
      var jour = new Date().toISOString().slice(0, 10);
      if (!(c && c.saveData) && navigator.onLine && window.localStorage.getItem('impact-precharge') !== jour) {
        var pages = [];
        var lang = (racine.getAttribute('lang') || 'fr').slice(0, 2);
        var prefixe = ({ en: '/en/', it: '/it/', de: '/de/', es: '/es/', pt: '/pt/', tr: '/tr/', sq: '/sq/', hi: '/hi/', pl: '/pl/' })[lang] || '/';
        ['', 'interviews/', 'reels/', 'podcast/', 'evenements/', 'assos/', 'stages/', 'parcours/', 'mon-profil/', 'entraide/', 'jeux/', 'entreprises/'].forEach(function (p) { pages.push(prefixe + p); });
        ['/offres.json', '/evenements.json', '/entreprises.json', '/recherche.json'].forEach(function (p) { pages.push(p); });
        // Feuilles de style propres aux onglets (sorties de site.css pour la vitesse) : gardées pour le hors connexion.
        ['compte', 'agenda', 'billets', 'assos', 'parcours', 'jeux', 'entraide'].forEach(function (f) { pages.push('/assets/css/' + f + '.min.css'); });
        fetch('/entreprises.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (ent) {
          Object.keys(ent || {}).forEach(function (slug) { if (/^[a-z0-9-]+$/.test(slug)) pages.push(prefixe + 'entreprises/' + slug + '/'); });
          return navigator.serviceWorker.ready;
        }).then(function (reg) {
          if (!reg.active) return;
          reg.active.postMessage({ type: 'impact-precharger', pages: pages });
          window.localStorage.setItem('impact-precharge', jour);
        }).catch(function () { /* rien */ });
      }
    } catch (e) { /* rien */ }
  }
})();
