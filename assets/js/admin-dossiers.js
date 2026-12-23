/* Administration > Dossiers des assos (Timo, 23 déc. 2026) : qui a ses statuts, une assurance de moins d'un an, une assemblée générale récente et un bureau.
   L'école voit l'existence et la date des documents, jamais les fichiers. Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-dossiers'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h, LISTE = [], CAMPUS = [], filtre = 'tout', campus = '', corps, resume;
  // [clé, nom, durée de validité en jours (0 = sans limite)]
  var PIECES = [['statuts', 'Statuts', 0], ['assurance', 'Assurance', 365], ['ag', 'Assemblée générale', 400]];
  function etat(a, p) { if (!a[p[0]]) return 'non'; return p[2] && (Date.now() - new Date(a[p[0]])) / 86400000 > p[2] ? 'vieux' : 'oui'; }
  function manque(a) { return PIECES.filter(function (p) { return etat(a, p) !== 'oui'; }).map(function (p) { return p[0]; }); }
  function aJour(a) { return !manque(a).length && a.bureau > 0; }
  function case_(a, p) {
    var e = etat(a, p);
    return h('td', { 'data-l': p[1] }, h('span', { class: 'do-' + e }, e === 'non' ? 'Manque' : A.date(a[p[0]]) + (e === 'vieux' ? ', à refaire' : '')));
  }
  function ligne(a) {
    var m = manque(a), msg = h('small', { role: 'status' }, a.relance ? 'Relancée le ' + A.date(a.relance) : '');
    var recent = a.relance && Date.now() - new Date(a.relance) < 7 * 86400000;
    return h('tr', { class: aJour(a) ? 'st-valide' : '' }, h('td', { 'data-l': 'Asso' }, h('b', null, a.nom), CAMPUS.length > 1 ? h('small', null, ' ' + (A.CAMPUS[a.campus] || 'Tous les campus')) : null),
      PIECES.map(function (p) { return case_(a, p); }),
      h('td', { 'data-l': 'Bureau' }, a.bureau ? h('span', { class: 'do-oui' }, a.bureau + ' responsable' + (a.bureau > 1 ? 's' : '')) : h('span', { class: 'do-non' }, 'Page sans responsable')),
      h('td', null, m.length && a.bureau && !recent ? h('button', { type: 'button', class: 'adm-mini', onclick: function (e) {
        e.target.disabled = true;
        A.rpc('admin_dossier_relancer', { p_asso: a.id, p_manque: m }).then(function (r) { e.target.hidden = true; msg.textContent = r === 'ok' ? 'Demande envoyée' : r === 'deja' ? 'Déjà relancée cette semaine' : 'Personne à prévenir'; }).catch(function (x) { e.target.disabled = false; msg.textContent = 'Échec : ' + x.message; });
      } }, 'Demander') : null, ' ', msg));
  }
  function dessiner() {
    A.vider(corps);
    var l = LISTE.filter(function (a) { return !campus || a.campus === campus || a.campus === 'tous'; });
    var ok = l.filter(aJour).length;
    resume.textContent = ok + ' asso' + (ok > 1 ? 's' : '') + ' à jour sur ' + l.length;
    var vus = l.filter(function (a) { return filtre === 'tout' || (filtre === 'ok') === aJour(a); });
    corps.appendChild(vus.length ? h('table', { class: 'adm-t adm-stack' }, h('thead', null, h('tr', null, ['Asso'].concat(PIECES.map(function (p) { return p[1]; }), ['Bureau', '']).map(function (t) { return h('th', null, t); }))), h('tbody', null, vus.map(ligne))) : h('p', { class: 'as-vide' }, 'Aucune asso ici.'));
  }
  A.ouvrir(racine, 'dossiers', function (o) {
    CAMPUS = o.campus; corps = h('div', { class: 'adm-scroll' }); resume = h('p', { class: 'adm-big do-resume' });
    var sf = h('select', { 'aria-label': 'Afficher', onchange: function (e) { filtre = e.target.value; dessiner(); } }, h('option', { value: 'tout' }, 'Toutes les assos'), h('option', { value: 'non' }, 'Dossier incomplet'), h('option', { value: 'ok' }, 'À jour'));
    var sc = A.choixCampus(CAMPUS, '', 'Tous les campus'); sc.addEventListener('change', function () { campus = sc.value; dessiner(); });
    A.vider(racine);
    A.ajouter(racine, [A.entete('Dossiers des assos', A.nomCampus(CAMPUS)), resume, h('div', { class: 'adm-row as-filtres' }, sf, CAMPUS.length > 1 ? sc : null),
      h('p', { class: 'adm-s' }, 'Les assos déposent leurs documents dans leur espace. Vous voyez qu’ils existent et leur date, pas leur contenu.'), corps]);
    return A.rpc('admin_dossiers').then(function (l) { LISTE = l || []; dessiner(); });
  });
})();
