/* Administration > Prêt de matériel, et Évènements des assos (Timo, 23 déc. 2026). La page dit lequel : data-outil sur #adm-demarches.
   L'école voit les demandes de ses campus et répond ; l'élève est prévenu dans l'appli. Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-demarches'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h, outil = racine.getAttribute('data-outil') === 'materiel' ? 'materiel' : 'evenements', mat = outil === 'materiel';
  var STATUT = { attente: 'Sans réponse', accordee: mat ? 'Accordé' : 'Validé', refusee: 'Refusé', annulee: 'Annulé par l’asso', rendue: 'Rendu' };
  var CAMPUS = [], LISTE = [], STOCK = [], vue = 'attente', passees = false, ouvert = null, corps, compteur;
  var finie = function (d) { return new Date(d.fin) < new Date(); };

  function carte(d) {
    var x = d.details || {}, manque = mat && (x.lignes || []).some(function (l) { return l.n > l.libre; });
    var info = h('div', { class: 'as-info' },
      h('p', { class: 'as-heure' }, A.quand(d.debut) + ' – ' + A.quand(d.fin) + (CAMPUS.length > 1 ? ' · ' + A.CAMPUS[d.campus] : '')),
      h('h3', null, d.asso + ' · ' + d.objet),
      h('p', { class: 'adm-s' }, [d.personnes ? d.personnes + ' personnes' : '', d.evenement && d.evenement !== d.objet ? 'évènement « ' + d.evenement + ' »' : '', d.demandeur ? 'par ' + d.demandeur : ''].filter(Boolean).join(' · ')),
      mat ? h('ul', { class: 'ad-lignes' }, (x.lignes || []).map(function (l) {
        return h('li', { class: d.statut === 'attente' && l.n > l.libre ? 'adm-bad' : '' }, l.n + ' × ' + l.nom, d.statut === 'attente' ? h('span', { class: 'adm-s' }, ' ' + l.libre + ' libre' + (l.libre > 1 ? 's' : '') + ' à ces dates') : null);
      })) : [
        h('p', { class: 'ad-puces' }, h('span', { class: x.alcool ? 'fort' : '' }, x.alcool ? 'Avec alcool' : 'Sans alcool'), h('span', { class: x.exterieurs ? 'fort' : '' }, x.exterieurs ? 'Ouvert à des extérieurs' : 'Élèves seulement'), h('span', null, x.lieu)),
        x.securite ? h('p', { class: 'as-besoins' }, 'Sécurité : ' + x.securite) : h('p', { class: 'as-besoins adm-bad' }, 'Aucune mesure de sécurité indiquée.'),
        h('p', { class: 'as-besoins' }, 'Responsable : ' + x.responsable + ', ', h('a', { href: 'tel:' + String(x.telephone).replace(/[^0-9+]/g, '') }, x.telephone))]);
    var cote = h('div', { class: 'as-cote' });
    if ((d.statut === 'attente' && !finie(d)) || ouvert === d.id) {
      var mot = h('textarea', { rows: '2', maxlength: '600', placeholder: mat ? 'Où et quand le retirer, ou pourquoi c’est non' : 'Conditions, ou pourquoi c’est non', 'aria-label': 'Mot pour l’asso' }, d.reponse || '');
      var msg = h('p', { class: 'adm-s as-msg', role: 'status' });
      var repondre = function (statut) {
        if (statut === 'refusee' && !mot.value.trim()) { msg.textContent = 'Dites en un mot pourquoi, l’asso le lira.'; mot.focus(); return; }
        msg.textContent = 'Envoi…';
        A.rpc('admin_demarche_repondre', { p_id: d.id, p_statut: statut, p_reponse: mot.value }).then(function (r) {
          if (r !== 'ok') { msg.textContent = { mot: 'Dites en un mot pourquoi.', stock: 'Il n’en reste plus assez à ces dates.', annulee: 'L’asso a annulé.', passee: 'La date est passée.' }[r] || 'Refusé.'; return; }
          ouvert = null; return charger();
        }).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
      };
      A.ajouter(cote, [mot, h('p', { class: 'adm-row' }, h('button', { type: 'button', class: 'p', disabled: manque, onclick: function () { repondre('accordee'); } }, mat ? 'Accorder' : 'Valider'),
        h('button', { type: 'button', onclick: function () { repondre('refusee'); } }, 'Refuser'),
        ouvert === d.id ? h('button', { type: 'button', class: 'as-lien', onclick: function () { ouvert = null; dessiner(); } }, 'Annuler') : null), msg]);
    } else {
      A.ajouter(cote, [h('p', { class: 'as-statut ' + d.statut }, STATUT[d.statut] + (mat && d.statut === 'accordee' && finie(d) ? ', à rendre' : '')),
        d.reponse ? h('p', { class: 'adm-s' }, '« ' + d.reponse + ' »') : null, d.repondu_par ? h('p', { class: 'adm-s' }, d.repondu_par + ', ' + A.quand(d.repondu_le)) : null,
        h('p', { class: 'adm-row' }, mat && d.statut === 'accordee' ? h('button', { type: 'button', onclick: function (e) {
          e.target.disabled = true;
          A.rpc('admin_demarche_repondre', { p_id: d.id, p_statut: 'rendue', p_reponse: '' }).then(charger).catch(function () { e.target.disabled = false; });
        } }, 'Matériel rendu') : null,
        (d.statut === 'accordee' || d.statut === 'refusee') && !finie(d) ? h('button', { type: 'button', class: 'as-lien', onclick: function () { ouvert = d.id; dessiner(); } }, 'Modifier la réponse') : null)]);
    }
    return h('article', { class: 'as-dem ' + d.statut }, info, cote);
  }

  function stock() {
    var nom = h('input', { type: 'text', maxlength: '80', placeholder: 'Ex. Vidéoprojecteur', 'aria-label': 'Nom du matériel' });
    var n = h('input', { type: 'number', min: '0', max: '9999', value: '1', 'aria-label': 'Quantité' }), sc = A.choixCampus(CAMPUS, CAMPUS[0]);
    var msg = h('p', { class: 'adm-s', role: 'status' });
    var regler = function (c, m, q) {
      return A.rpc('admin_materiel_regler', { p_campus: c, p_nom: m, p_quantite: q }).then(function (r) { if (r !== 'ok') { msg.textContent = 'Indiquez un nom et une quantité.'; return; } return charger(); }).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
    };
    return h('section', { class: 'as-gestion' }, h('h2', null, 'Le matériel de l’école'),
      STOCK.length ? h('ul', { class: 'as-gens' }, STOCK.map(function (m) {
        var q = h('input', { type: 'number', min: '0', max: '9999', value: String(m.quantite), 'aria-label': 'Quantité de ' + m.nom });
        q.addEventListener('change', function () { var v = Math.round(Number(q.value)); if (v >= 0 && q.value !== '') regler(m.campus, m.nom, v); });
        return h('li', null, h('span', null, m.nom + (CAMPUS.length > 1 ? ' · ' + A.CAMPUS[m.campus] : ''), m.sorti ? h('span', { class: 'adm-s' }, ' · ' + m.sorti + ' sorti' + (m.sorti > 1 ? 's' : '') + ' en ce moment') : null), q);
      })) : h('p', null, 'Ajoutez ce que vous prêtez : les assos ne peuvent demander que ce qui est dans cette liste.'),
      h('div', { class: 'adm-row as-ajout' }, nom, n, CAMPUS.length > 1 ? sc : null, h('button', { type: 'button', class: 'p', onclick: function () { regler(sc.value || CAMPUS[0], nom.value, Math.round(Number(n.value))); } }, 'Ajouter')),
      h('p', { class: 'adm-s' }, 'Une quantité à 0 retire l’objet de la liste.'), msg);
  }

  function dessiner() {
    A.vider(corps);
    var aFaire = LISTE.filter(function (d) { return d.statut === 'attente' && !finie(d); }).length;
    compteur.textContent = aFaire ? aFaire + ' à traiter' : 'Tout est traité';
    compteur.className = 'adm-bdg' + (aFaire ? '' : ' ok');
    var vus = LISTE.filter(function (d) { return vue === 'attente' ? d.statut === 'attente' && !finie(d) : vue === 'accordee' ? d.statut === 'accordee' : true; });
    if (!vus.length) corps.appendChild(h('p', { class: 'as-vide' }, vue === 'attente' ? 'Aucune demande en attente.' : 'Rien à afficher.'));
    vus.forEach(function (d) { corps.appendChild(carte(d)); });
    if (mat) corps.appendChild(stock());
  }
  function charger() {
    return Promise.all([A.rpc('admin_demarches_liste', { p_outil: outil, p_passees: passees }), mat ? A.rpc('admin_materiel_liste') : []]).then(function (r) { LISTE = r[0] || []; STOCK = r[1] || []; dessiner(); });
  }

  A.ouvrir(racine, outil, function (o) {
    CAMPUS = o.campus; compteur = h('span', { class: 'adm-bdg' }); corps = h('div', { class: 'as-liste' });
    var seg = h('div', { class: 'as-seg', role: 'group', 'aria-label': 'Afficher' });
    [['attente', 'À traiter'], ['accordee', mat ? 'Accordés' : 'Validés'], ['tout', 'Tous']].forEach(function (v) {
      seg.appendChild(h('button', { type: 'button', 'aria-pressed': v[0] === vue ? 'true' : 'false', onclick: function (e) {
        vue = v[0]; seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b === e.target ? 'true' : 'false'); }); dessiner();
      } }, v[1]));
    });
    A.vider(racine);
    A.ajouter(racine, [A.entete(h('span', null, A.OUTILS[outil][1] + ' ', compteur), A.nomCampus(CAMPUS), A.cloche()),
      h('div', { class: 'adm-row as-filtres' }, seg, h('label', { class: 'adm-s adm-row' }, h('input', { type: 'checkbox', onchange: function (e) { passees = e.target.checked; charger(); } }), 'Montrer les jours passés')), corps]);
    return charger();
  });
})();
