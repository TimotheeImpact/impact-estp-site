/* Administration > Accès (Timo, 23 déc. 2026) : l'administrateur valide les demandes et choisit qui utilise quel outil, sur quel campus.
   Les salles et les classements sont séparés : on ne voit que les outils reçus. Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-acces'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h, corps, etat = '';
  var DROITS = [['salles', 'Demandes de salle'], ['materiel', 'Prêt de matériel'], ['evenements', 'Évènements des assos'], ['dossiers', 'Dossiers des assos'], ['stages', 'Tableau des stages'],
    ['annonces', 'Annonces officielles'], ['saisie', 'Classements : saisie'], ['direction', 'Classements : direction'], ['admin', 'Administrateur : tout']];
  var NOM = {}; DROITS.forEach(function (d) { NOM[d[0]] = d[1]; });
  var SANS_CAMPUS = { saisie: 1, direction: 1, admin: 1, stages: 1 }, AVEC_MAIL = { salles: 1, materiel: 1, evenements: 1 };
  var REP = { compte_inconnu: 'Aucun compte avec cette adresse : la personne doit d’abord se connecter une fois depuis la page Administration.', dernier_admin: 'Il faut garder au moins un administrateur.', deja: 'Cette demande est déjà traitée.', demo: 'Un compte de démonstration ne peut pas avoir d’accès.' };

  // Outil + campus + mail, réutilisé pour valider une demande et pour donner un accès.
  function reglage(outil, campus) {
    var so = h('select', { 'aria-label': 'Outil' }, DROITS.map(function (d) { return h('option', { value: d[0], selected: d[0] === outil }, d[1]); }));
    var sc = A.choixCampus(Object.keys(A.CAMPUS), campus, 'Tous les campus');
    var cm = h('input', { type: 'checkbox', checked: true }), lm = h('label', { class: 'adm-s adm-row' }, cm, 'Mail à chaque demande');
    var suivre = function () { sc.hidden = !!SANS_CAMPUS[so.value]; lm.hidden = !AVEC_MAIL[so.value]; };
    so.addEventListener('change', suivre); suivre();
    return { champs: [so, sc, lm], lire: function () { return { p_outil: so.value, p_campus: SANS_CAMPUS[so.value] ? '' : sc.value, p_mail: cm.checked }; } };
  }
  function agir(nom, args, dit) {
    return A.rpc(nom, args).then(function (r) { etat = r === 'ok' ? dit : (REP[r] || 'Refusé : ' + r); return charger(); }).catch(function (e) { etat = 'Échec : ' + e.message; return charger(); });
  }

  function dessiner(r) {
    A.vider(corps);
    var gens = {}, ordre = [];
    r.acces.forEach(function (a) { if (!gens[a.user_id]) { gens[a.user_id] = { email: a.email, nom: a.nom, l: [] }; ordre.push(a.user_id); } gens[a.user_id].l.push(a); });
    var mail = h('input', { type: 'email', placeholder: 'adresse@estp.fr', 'aria-label': 'Adresse du compte', autocomplete: 'off' }), neuf = reglage('salles', 'cachan');
    A.ajouter(corps, [
      h('p', { class: 'adm-msg', role: 'status' }, etat),
      r.demandes.length ? [h('h2', null, 'À valider'), r.demandes.map(function (d) {
        var g = reglage(d.outil === 'classements' ? 'saisie' : d.outil, d.campus);
        return h('article', { class: 'as-dem attente' }, h('div', { class: 'as-info' }, h('h3', null, d.nom || d.email), h('p', { class: 'adm-s' }, d.email + ' · ' + A.quand(d.cree_le)),
          h('p', null, 'Demande : ' + A.OUTILS[d.outil][1] + (d.campus ? ', ' + A.CAMPUS[d.campus] : '')), d.message ? h('p', { class: 'as-besoins' }, '« ' + d.message + ' »') : null),
          h('div', { class: 'as-cote' }, h('div', { class: 'adm-row' }, g.champs), h('p', { class: 'adm-row' },
            h('button', { type: 'button', class: 'p', onclick: function () { agir('admin_acces_decider', Object.assign({ p_id: d.id, p_oui: true }, g.lire()), 'Accès ouvert pour ' + d.email + '.'); } }, 'Valider'),
            h('button', { type: 'button', onclick: function () { agir('admin_acces_decider', Object.assign({ p_id: d.id, p_oui: false }, g.lire()), 'Demande refusée.'); } }, 'Refuser'))));
      })] : null,
      h('h2', { class: 'adm-h2' }, 'Donner un accès'),
      h('p', { class: 'adm-s' }, 'La personne crée d’abord son compte depuis la page Administration. Elle ne voit que les outils que vous lui donnez.'),
      h('div', { class: 'adm-row as-ajout' }, mail, neuf.champs, h('button', { type: 'button', class: 'p', onclick: function () {
        if (!mail.value.trim()) { mail.focus(); return; }
        agir('admin_acces_regler', Object.assign({ p_email: mail.value }, neuf.lire()), 'Accès donné à ' + mail.value.trim() + '.');
      } }, 'Donner l’accès')),
      h('h2', { class: 'adm-h2' }, 'Qui a accès'),
      h('ul', { class: 'as-gens' }, ordre.map(function (id) {
        var g = gens[id];
        return h('li', { class: 'ac-gens' }, h('div', null, h('b', null, g.nom || g.email), g.nom ? h('span', { class: 'adm-s' }, g.email) : null),
          h('div', { class: 'adm-row' }, g.l.map(function (a) {
            var b = h('button', { type: 'button', class: 'ac-puce', title: 'Retirer cet accès' }, NOM[a.outil] + (SANS_CAMPUS[a.outil] ? '' : ' · ' + (a.campus ? A.CAMPUS[a.campus] : 'tous les campus')) + (a.mail && AVEC_MAIL[a.outil] ? ' · mail' : ''), h('i', { 'aria-hidden': 'true' }, ' ×'));
            b.addEventListener('click', function () {
              if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = 'Retirer ' + NOM[a.outil] + ' ?'; return; }
              agir('admin_acces_oter', { p_user: id, p_outil: a.outil, p_campus: a.campus }, 'Accès retiré.');
            });
            return b;
          })));
      }))]);
    etat = '';
  }
  function charger() { return A.rpc('admin_acces_tout').then(dessiner); }

  A.ouvrir(racine, 'acces', function () {
    corps = h('div');
    A.vider(racine);
    A.ajouter(racine, [A.entete('Accès', '', A.cloche()), corps]);
    return charger();
  });
})();
