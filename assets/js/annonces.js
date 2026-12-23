/* /annonces/ (Timo, 23 déc. 2026) : les annonces officielles de l'école, pour les élèves à l'adresse d'école confirmée.
   L'élève indique son campus et choisit s'il veut les notifications. Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('annonces'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h;
  if (!A.session()) { A.message(racine, 'Annonces de l’école', 'Connecte-toi avec ton adresse ESTP pour les lire.', ['Se connecter', '/mon-profil/']); return; }
  function charger() {
    return A.rpc('annonces_mes').then(function (r) {
      var camp = A.choixCampus(Object.keys(A.CAMPUS), r.campus, 'Choisis ton campus', 'Ton campus');
      camp.addEventListener('change', function () { A.rpc('mon_campus_regler', { p_campus: camp.value }).then(charger); });
      var notif = h('input', { type: 'checkbox', checked: r.notifs, onchange: function (e) { A.rpc('annonces_notifs_regler', { p_oui: e.target.checked }); } });
      A.vider(racine);
      A.ajouter(racine, [h('header', { class: 'adm-tete' }, h('h1', null, 'Annonces de l’école')),
        h('div', { class: 'adm-row as-filtres' }, camp, h('label', { class: 'adm-row adm-s' }, notif, 'Me prévenir')),
        r.annonces.length ? r.annonces.map(function (a) {
          return h('article', { class: 'an-lue' }, h('p', { class: 'as-heure' }, A.quand(a.cree_le) + (a.campus ? ' · ' + A.CAMPUS[a.campus] : '')), h('h2', null, a.titre), h('p', { class: 'an-corps' }, a.corps),
            /^https:\/\//.test(a.lien) ? h('p', null, h('a', { href: a.lien, target: '_blank', rel: 'noopener' }, 'En savoir plus')) : null);
        }) : h('p', { class: 'as-vide' }, 'Aucune annonce en ce moment.')]);
    });
  }
  charger().catch(function (e) { A.message(racine, 'Annonces de l’école', /reserve/.test(e.message) ? 'Réservé aux élèves dont l’adresse ESTP est confirmée.' : 'Impossible de charger. Réessaie dans un instant.', ['Mon profil', '/mon-profil/']); });
})();
