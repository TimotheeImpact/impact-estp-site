/* Page d'arrivée de l'Administration (Timo, 23 déc. 2026) : chacun choisit parmi ses outils, et n'en voit pas d'autres.
   Sans accès, on demande le sien ; l'administrateur choisit et valide (/administration/acces/). Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-accueil'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h;
  var ORDRE = ['salles', 'materiel', 'evenements', 'dossiers', 'stages', 'annonces', 'classements', 'questions', 'acces'];
  var DEMANDABLES = ['salles', 'materiel', 'evenements', 'dossiers', 'stages', 'annonces', 'classements'];

  function carte(k, o) {
    var d = A.OUTILS[k], n = o.attente || 0;
    return h('a', { class: 'ah-carte' + (n ? ' attend' : ''), href: d[0] },
      h('b', { class: 'pi pi-' + d[3] }, d[1]), h('span', null, d[2]),
      n ? h('em', { class: 'adm-bdg' }, n + (k === 'acces' ? ' à valider' : ' à traiter')) : null);
  }
  function demande(r, seul) {
    var libres = DEMANDABLES.filter(function (k) { return !r.outils[k]; });
    if (!libres.length) return null;
    var outil = h('select', { 'aria-label': 'Outil' }, libres.map(function (k) { return h('option', { value: k }, A.OUTILS[k][1]); }));
    var campus = A.choixCampus(Object.keys(A.CAMPUS), '', 'Tous les campus');
    var mot = h('input', { type: 'text', maxlength: '300', placeholder: 'Votre fonction à l’école', 'aria-label': 'Votre fonction à l’école' });
    var msg = h('p', { class: 'adm-s', role: 'status' });
    var REP = { ok: 'Demande envoyée. Vous recevrez un mail quand votre accès sera ouvert.', deja: 'Cette demande est déjà en attente.', limite: 'Trop de demandes cette semaine. Écrivez à contact@impactestp.fr.' };
    var form = h('form', { class: 'adm-row ah-demande' }, outil, campus, mot, h('button', { type: 'submit', class: 'p' }, 'Demander l’accès'));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.textContent = 'Envoi…';
      A.rpc('admin_acces_demander', { p_outil: outil.value, p_campus: outil.value === 'stages' || outil.value === 'classements' ? '' : campus.value, p_message: mot.value })
        .then(function (x) { msg.textContent = REP[x] || 'Refusé.'; }).catch(function () { msg.textContent = 'La demande n’est pas partie. Réessayez.'; });
    });
    var attente = (r.demandes || []).length ? h('p', { class: 'adm-note' }, 'En attente de validation : ' + r.demandes.map(function (d) { return A.OUTILS[d.outil][1] + (d.campus ? ' (' + A.CAMPUS[d.campus] + ')' : ''); }).join(', ') + '.') : null;
    return seul ? h('section', null, attente, form, msg) : h('details', { class: 'ah-plus' }, h('summary', null, 'Demander un autre outil'), attente, form, msg);
  }

  if (!A.session()) { A.message(racine, 'Administration', 'Réservée aux équipes de l’école. Connectez-vous ou créez votre compte, puis revenez ici demander votre accès.', ['Se connecter', '/mon-profil/?espace=administration']); return; }
  A.rpc('admin_mes_outils').then(function (r) {
    A.memoriser(r);
    var miens = ORDRE.filter(function (k) { return r.outils[k]; });
    A.vider(racine);
    if (!miens.length) {
      A.ajouter(racine, [h('header', { class: 'adm-tete' }, h('h1', null, 'Administration'), h('p', null, 'Votre compte n’a pas encore d’accès. Choisissez l’outil dont vous vous occupez : Impact ESTP valide chaque demande.')), demande(r, true)]);
      return;
    }
    A.ajouter(racine, [
      h('header', { class: 'adm-tete' }, h('div', { class: 'adm-row adm-sp' }, h('h1', null, 'Administration'), A.cloche())),
      h('nav', { class: 'ah-grille', 'aria-label': 'Outils' }, miens.map(function (k) { return carte(k, r.outils[k]); })),
      r.role === 'admin' ? null : demande(r, false)]);
  }).catch(function (e) { A.message(racine, 'Administration', 'Impossible de charger : ' + e.message); });
})();
