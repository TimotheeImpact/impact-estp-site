/* Administration > Annonces officielles (Timo, 23 déc. 2026) : un message de l'école à un campus ou à une promo, en notification et sur /annonces/.
   On voit combien d'élèves sont concernés avant d'envoyer, et l'envoi demande une confirmation. Base : supabase/57-administration-outils.sql. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-annonces'), A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h, CAMPUS = [], liste;
  var ANNEES = ['1re année', '2e année', '3e année', '4e année', '5e année', 'Césure'];
  function cible(a) { return (a.campus ? A.CAMPUS[a.campus] : 'Tous les campus') + ' · ' + (a.annees.length ? a.annees.join(', ') : 'toutes les promos'); }
  function formulaire() {
    var titre = h('input', { type: 'text', maxlength: '90', required: true, placeholder: 'Ex. Fermeture du campus lundi' }), corps = h('textarea', { rows: '4', maxlength: '1500', required: true });
    var lien = h('input', { type: 'url', maxlength: '400', placeholder: 'https://' }), camp = A.choixCampus(CAMPUS, CAMPUS.length === 5 ? '' : CAMPUS[0], CAMPUS.length === 5 ? 'Tous les campus' : null);
    var cases = ANNEES.map(function (a) { return h('input', { type: 'checkbox', value: a }); });
    var portee = h('p', { class: 'adm-note', role: 'status' }), msg = h('p', { class: 'adm-msg', role: 'status' }), bouton = h('button', { type: 'submit', class: 'p' }, 'Envoyer'), n = 0, tour = 0;
    var annees = function () { return cases.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }); };
    var desarmer = function () { bouton.removeAttribute('data-ok'); bouton.textContent = 'Envoyer'; };
    var compter = function () {
      var t = ++tour; desarmer();
      A.rpc('admin_annonce_portee', { p_campus: camp.value, p_annees: annees() }).then(function (r) {
        if (t !== tour) return;
        n = r.eleves;
        portee.textContent = r.eleves + ' élève' + (r.eleves > 1 ? 's' : '') + ' concerné' + (r.eleves > 1 ? 's' : '') + ', dont ' + r.telephones + ' avec les notifications.' + (r.sans_campus ? ' ' + r.sans_campus + ' autre' + (r.sans_campus > 1 ? 's n’ont' : ' n’a') + ' pas encore indiqué son campus.' : '');
      }).catch(function (e) { portee.textContent = 'Échec : ' + e.message; });
    };
    var f = h('form', { class: 'an-form' }, h('label', null, 'Titre', titre), h('label', null, 'Message', corps), h('label', null, 'Lien (facultatif)', lien), h('label', null, 'Campus', camp),
      h('fieldset', null, h('legend', null, 'Promos (aucune case = toutes)'), h('div', { class: 'adm-row' }, ANNEES.map(function (a, i) { return h('label', { class: 'adm-row' }, cases[i], a); }))), portee, h('p', { class: 'adm-row' }, bouton), msg);
    f.noValidate = true;
    f.addEventListener('change', function (e) { if (e.target === camp || cases.indexOf(e.target) >= 0) compter(); });
    f.addEventListener('input', desarmer);
    f.addEventListener('submit', function (e) {
      e.preventDefault(); msg.textContent = '';
      if (titre.value.trim().length < 3) { titre.focus(); msg.textContent = 'Écrivez un titre.'; return; }
      if (corps.value.trim().length < 3) { corps.focus(); msg.textContent = 'Écrivez le message.'; return; }
      if (bouton.getAttribute('data-ok') !== '1') { bouton.setAttribute('data-ok', '1'); bouton.textContent = 'Confirmer l’envoi à ' + n + ' élève' + (n > 1 ? 's' : ''); return; }
      bouton.disabled = true;
      A.rpc('admin_annonce_envoyer', { p_titre: titre.value, p_corps: corps.value, p_lien: lien.value.trim(), p_campus: camp.value, p_annees: annees() }).then(function (r) {
        bouton.disabled = false; desarmer();
        msg.textContent = { ok: 'Annonce envoyée.', texte: 'Le titre ou le message est trop court ou trop long.', lien: 'Le lien doit commencer par https://', limite: 'Cinq annonces par jour au plus.' }[r] || 'Refusé.';
        if (r === 'ok') { titre.value = corps.value = lien.value = ''; return charger(); }
      }).catch(function (x) { bouton.disabled = false; desarmer(); msg.textContent = 'Échec : ' + x.message; });
    });
    compter();
    return f;
  }
  function charger() {
    return A.rpc('admin_annonces_liste').then(function (l) {
      A.vider(liste);
      if (!l.length) { liste.appendChild(h('p', { class: 'as-vide' }, 'Aucune annonce envoyée.')); return; }
      l.forEach(function (a) {
        liste.appendChild(h('article', { class: 'as-dem ' + (a.retiree ? 'annulee' : 'accordee') }, h('div', { class: 'as-info' }, h('p', { class: 'as-heure' }, A.quand(a.cree_le)), h('h3', null, a.titre), h('p', { class: 'an-corps' }, a.corps)),
          h('div', { class: 'as-cote' }, h('p', { class: 'adm-s' }, cible(a)), h('p', { class: 'adm-s' }, a.eleves + ' élève' + (a.eleves > 1 ? 's' : '') + (a.auteur ? ' · ' + a.auteur : '')),
            a.retiree ? h('p', { class: 'as-statut refusee' }, 'Retirée') : h('button', { type: 'button', class: 'as-lien', onclick: function () { A.rpc('admin_annonce_retirer', { p_id: a.id }).then(charger); } }, 'Retirer de la page des élèves'))));
      });
    });
  }
  A.ouvrir(racine, 'annonces', function (o) {
    CAMPUS = o.campus; liste = h('div');
    A.vider(racine);
    A.ajouter(racine, [A.entete('Annonces officielles', A.nomCampus(CAMPUS)), formulaire(), h('h2', { class: 'adm-h2' }, 'Envoyées'), liste]);
    return charger();
  });
})();
