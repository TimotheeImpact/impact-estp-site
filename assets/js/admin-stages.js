/* Administration > Tableau des stages (Timo, 23 déc. 2026) : des totaux tirés des retours de stage publiés, sans aucun nom.
   Durée, note et gratification seulement à partir de 3 retours. Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-stages'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h, corps, R = null, annee = null;
  var TYPES = { ouvrier: 'Stage ouvrier', assistant: 'Assistant ingénieur', ingenieur: 'Stage ingénieur', cesure: 'Césure', alternance: 'Alternance' };
  var nb = function (x, u) { return x == null ? '·' : String(x).replace('.', ',') + (u || ''); };
  var de = function (par) { return R.lignes.filter(function (l) { return l.par === par; }); };
  function tableau(titre, l, noms) {
    var max = Math.max.apply(null, l.map(function (x) { return x.n; }).concat([1]));
    return h('section', null, h('h2', { class: 'adm-h2' }, titre), h('table', { class: 'adm-t adm-stack' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Stages'), h('th', { class: 'n' }, 'Durée'), h('th', { class: 'n' }, 'Gratification'), h('th', { class: 'n' }, 'Note'), h('th', { class: 'n' }, 'Recommandé'))),
      h('tbody', null, l.map(function (x) {
        var i = h('i'); i.style.width = 100 * x.n / max + '%';
        return h('tr', null, h('td', { 'data-l': titre }, (noms && noms[x.nom]) || x.nom), h('td', { 'data-l': 'Stages', class: 'sg-n' }, h('span', null, x.n), h('div', { class: 'adm-bar' }, i)),
          h('td', { 'data-l': 'Durée', class: 'n' }, nb(x.duree, ' mois')), h('td', { 'data-l': 'Gratification', class: 'n' }, nb(x.grat, ' €')), h('td', { 'data-l': 'Note', class: 'n' }, nb(x.note, ' / 5')), h('td', { 'data-l': 'Recommandé', class: 'n' }, nb(x.reco, ' %')));
      }))));
  }
  function exporter() {
    var sur = function (v) { var t = String(v == null ? '' : v); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var l = [['Vue', 'Nom', 'Stages', 'Durée moyenne (mois)', 'Gratification médiane (€)', 'Note', 'Recommandé (%)']].concat(R.lignes.map(function (x) { return [x.par, TYPES[x.nom] || x.nom, x.n, nb(x.duree), x.grat, nb(x.note), x.reco].map(function (v) { return v === '·' ? '' : v; }); }));
    var a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + l.map(function (r) { return r.map(sur).join(';'); }).join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: 'stages-estp' + (annee ? '-' + annee : '') + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function dessiner() {
    A.vider(corps);
    var t = de('total')[0];
    if (!t || !t.n) { corps.appendChild(h('p', { class: 'as-vide' }, 'Aucun retour de stage publié pour l’instant. Le tableau se remplit tout seul à chaque retour validé.')); return; }
    A.ajouter(corps, [h('div', { class: 'adm-kpis adm-g3' },
      [[t.n, 'stages racontés'], [nb(t.duree, ' mois'), 'durée moyenne'], [nb(t.grat, ' €'), 'gratification médiane par mois']].map(function (k) { return h('div', { class: 'adm-k m' }, h('b', null, k[0]), k[1]); })),
      tableau('Entreprise', de('entreprise').slice(0, 100)), tableau('Type de stage', de('type'), TYPES), annee ? null : tableau('Année', de('annee').sort(function (a, b) { return b.nom - a.nom; })),
      h('p', { class: 'adm-s adm-marge' }, 'Un point remplace les moyennes quand il y a moins de 3 retours.')]);
  }
  function charger() { return A.rpc('admin_stages', { p_annee: annee }).then(function (r) { R = r; dessiner(); }); }
  A.ouvrir(racine, 'stages', function () {
    corps = h('div');
    return A.rpc('admin_stages', { p_annee: null }).then(function (r) {
      R = r;
      var s = h('select', { 'aria-label': 'Année', onchange: function (e) { annee = e.target.value ? Number(e.target.value) : null; charger(); } }, h('option', { value: '' }, 'Toutes les années'), r.annees.sort().reverse().map(function (a) { return h('option', { value: String(a) }, a); }));
      A.vider(racine);
      A.ajouter(racine, [A.entete('Tableau des stages', '', h('div', { class: 'adm-row' }, r.annees.length ? s : null, r.annees.length ? h('button', { type: 'button', onclick: exporter }, 'Exporter pour Excel') : null)), corps]);
      dessiner();
    });
  });
})();
