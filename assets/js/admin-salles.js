/* Administration d'Impact : demandes de salle des assos (Timo, 23 déc. 2026). Page /administration/salles/.
   La personne qui gère les salles d'un campus voit les demandes, avec ce qui est déjà accordé le même jour,
   puis accorde (avec le nom de la salle) ou refuse (avec un mot). L'asso est prévenue dans l'appli.
   Base : supabase/49-dossiers-documents-salles.sql (demandes) et supabase/55-administration-salles.sql (gestion). Qui gère les salles se règle dans /administration/acces/.
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement seulement. */
(function () {
  'use strict';
  var racine = document.getElementById('adm-salles');
  var A = window.ImpactAdmin;
  if (!racine || !A) return;
  var h = A.h, ajouter = A.ajouter, vider = A.vider, rpc = A.rpc, CAMPUS = A.CAMPUS;

  /* ---------- Données ---------- */
  var STATUT = { attente: 'À traiter', accordee: 'Accordée', refusee: 'Refusée', annulee: 'Annulée par l’asso' };
  var MES = [], LISTE = [];
  var etat = { campus: '', vue: 'attente', passees: false, ouvert: null };
  try { var m = JSON.parse(window.localStorage.getItem('impact-admin-salles') || 'null'); if (m) { etat.campus = m.campus || ''; etat.vue = m.vue || 'attente'; } } catch (e) { /* rien */ }
  function garder() { try { window.localStorage.setItem('impact-admin-salles', JSON.stringify({ campus: etat.campus, vue: etat.vue })); } catch (e) { /* rien */ } }

  function minutes(t) { var p = String(t || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function jour(d) {
    var x = new Date(d + 'T12:00:00');
    var s = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(x);
    var auj = new Date(); auj.setHours(12, 0, 0, 0);
    var ecart = Math.round((x - auj) / 86400000);
    return (ecart === 0 ? 'Aujourd’hui, ' : ecart === 1 ? 'Demain, ' : '') + s;
  }
  function quand(ts) { return ts ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)) : ''; }
  function passee(s) { var a = new Date(); a.setHours(0, 0, 0, 0); return new Date(s.date_salle + 'T23:59:00') < a; }

  // Ce qui chevauche la demande s le même jour sur le même campus.
  function chevauchements(s) {
    var d = minutes(s.debut), f = minutes(s.fin);
    return LISTE.filter(function (o) {
      return o.id !== s.id && o.campus === s.campus && o.date_salle === s.date_salle && (o.statut === 'accordee' || o.statut === 'attente') &&
        minutes(o.debut) < f && minutes(o.fin) > d;
    });
  }
  // Salles déjà accordées sur ce campus, pour les proposer à la saisie.
  function sallesConnues(campus) {
    var vu = {};
    LISTE.forEach(function (o) { if (o.campus === campus && o.salle) vu[o.salle] = 1; });
    return Object.keys(vu).sort();
  }

  /* ---------- Écran ---------- */
  var corps, compteur;
  function carte(s) {
    var autres = chevauchements(s), ouvert = etat.ouvert === s.id, fini = passee(s);
    var art = h('article', { class: 'as-dem ' + s.statut });
    var info = h('div', { class: 'as-info' },
      h('p', { class: 'as-heure' }, s.debut + ' – ' + s.fin, MES.length > 1 ? ' · ' + (CAMPUS[s.campus] || s.campus) : ''),
      h('h3', null, s.asso, ' · ', s.objet),
      h('p', { class: 'adm-s' }, s.personnes + ' personne' + (s.personnes > 1 ? 's' : ''),
        s.evenement ? ' · évènement « ' + s.evenement + ' »' : '',
        s.demandeur ? ' · demandé par ' + s.demandeur : '', ' · le ' + quand(s.cree_le)),
      s.besoins ? h('p', { class: 'as-besoins' }, 'Besoins : ', s.besoins) : null,
      autres.length ? h('ul', { class: 'as-conflits' }, autres.map(function (o) {
        return h('li', null, o.statut === 'accordee' ? (o.salle || 'Une salle') + ' déjà accordée à ' + o.asso : 'Autre demande en attente : ' + o.asso,
          ' (' + o.debut + ' – ' + o.fin + ')');
      })) : null);
    var cote = h('div', { class: 'as-cote' });
    if (s.statut === 'attente' && !fini || ouvert) {
      var idl = 'as-l-' + s.id;
      var salle = h('input', { type: 'text', maxlength: '80', list: idl, placeholder: 'Ex. B204, amphi Eiffel', 'aria-label': 'Salle accordée', value: s.salle || '' });
      var mot = h('textarea', { rows: '2', maxlength: '600', placeholder: 'Un mot pour l’asso (facultatif pour accorder)', 'aria-label': 'Mot pour l’asso' }, s.reponse || '');
      var msg = h('p', { class: 'adm-s as-msg', role: 'status' });
      var envoyer = function (statut) {
        if (statut === 'accordee' && !salle.value.trim()) { msg.textContent = 'Indiquez la salle.'; salle.focus(); return; }
        if (statut === 'refusee' && !mot.value.trim()) { msg.textContent = 'Dites en un mot pourquoi, l’asso le lira.'; mot.focus(); return; }
        msg.textContent = 'Envoi…';
        rpc('admin_salle_repondre', { p_id: s.id, p_statut: statut, p_salle: salle.value, p_reponse: mot.value }).then(function (r) {
          if (r !== 'ok') { msg.textContent = { salle: 'Indiquez la salle.', annulee: 'L’asso a annulé cette demande.', passee: 'La date est passée.' }[r] || 'Refusé.'; return; }
          etat.ouvert = null;
          return charger();
        }).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
      };
      ajouter(cote, [
        h('label', { class: 'adm-s' }, 'Salle', salle),
        h('datalist', { id: idl }, sallesConnues(s.campus).map(function (n) { return h('option', { value: n }); })),
        mot,
        h('p', { class: 'adm-row' },
          h('button', { type: 'button', class: 'p', onclick: function () { envoyer('accordee'); } }, 'Accorder'),
          h('button', { type: 'button', onclick: function () { envoyer('refusee'); } }, 'Refuser'),
          ouvert ? h('button', { type: 'button', class: 'as-lien', onclick: function () { etat.ouvert = null; dessiner(); } }, 'Annuler') : null),
        msg]);
    } else {
      ajouter(cote, [
        h('p', { class: 'as-statut ' + s.statut }, s.statut === 'attente' ? 'Sans réponse' : STATUT[s.statut], s.statut === 'accordee' && s.salle ? ' : ' + s.salle : ''),
        s.reponse ? h('p', { class: 'adm-s' }, '« ' + s.reponse + ' »') : null,
        s.repondu_par ? h('p', { class: 'adm-s' }, s.repondu_par + (s.repondu_le ? ', ' + quand(s.repondu_le) : '')) : null,
        (s.statut === 'accordee' || s.statut === 'refusee') && !fini
          ? h('button', { type: 'button', class: 'as-lien', onclick: function () { etat.ouvert = s.id; dessiner(); } }, 'Modifier la réponse') : null]);
    }
    return ajouter(art, [info, cote]);
  }

  function dessiner() {
    vider(corps);
    var visibles = LISTE.filter(function (s) {
      if (etat.campus && s.campus !== etat.campus) return false;
      if (etat.vue === 'attente') return s.statut === 'attente' && !passee(s);
      if (etat.vue === 'accordee') return s.statut === 'accordee';
      return true;
    });
    var aTraiter = LISTE.filter(function (s) { return s.statut === 'attente' && !passee(s) && (!etat.campus || s.campus === etat.campus); }).length;
    compteur.textContent = aTraiter ? aTraiter + ' à traiter' : 'Tout est traité';
    compteur.className = 'adm-bdg' + (aTraiter ? '' : ' ok');
    if (!visibles.length) {
      ajouter(corps, [h('p', { class: 'as-vide' }, etat.vue === 'attente' ? 'Aucune demande en attente. Les nouvelles arrivent ici dès qu’une asso les envoie.' : 'Rien à afficher.')]);
    }
    var dernier = '';
    visibles.forEach(function (s) {
      if (s.date_salle !== dernier) { dernier = s.date_salle; corps.appendChild(h('h2', { class: 'as-jour' }, jour(s.date_salle))); }
      corps.appendChild(carte(s));
    });
  }

  function construire() {
    vider(racine);
    compteur = h('span', { class: 'adm-bdg' });
    corps = h('div', { class: 'as-liste' });
    if (etat.campus && MES.indexOf(etat.campus) < 0) etat.campus = '';
    var vues = [['attente', 'À traiter'], ['accordee', 'Accordées'], ['tout', 'Toutes']];
    var barre = h('div', { class: 'adm-row as-filtres' },
      h('div', { class: 'as-seg', role: 'group', 'aria-label': 'Afficher' }, vues.map(function (v) {
        return h('button', { type: 'button', 'aria-pressed': etat.vue === v[0] ? 'true' : 'false', onclick: function () { etat.vue = v[0]; garder(); construire(); } }, v[1]);
      })),
      MES.length > 1 ? h('select', { 'aria-label': 'Campus', onchange: function (e) { etat.campus = e.target.value; garder(); dessiner(); } },
        h('option', { value: '' }, 'Tous les campus'),
        MES.map(function (k) { return h('option', { value: k, selected: etat.campus === k }, CAMPUS[k] || k); })) : null,
      h('label', { class: 'adm-s adm-row' }, h('input', { type: 'checkbox', checked: etat.passees, onchange: function (e) { etat.passees = e.target.checked; charger(); } }), 'Montrer les jours passés'));
    ajouter(racine, [A.entete(h('span', null, 'Demandes de salle ', compteur), A.nomCampus(MES), A.cloche()),
      barre, corps]);
    dessiner();
  }

  function charger() {
    return rpc('admin_salles_liste', { p_passees: etat.passees }).then(function (l) { LISTE = l || []; if (corps) dessiner(); else construire(); });
  }

  A.ouvrir(racine, 'salles', function (o) { MES = o.campus; return charger(); });
  // Les nouvelles demandes arrivent sans recharger la page.
  setInterval(function () { if (corps && !etat.ouvert && document.visibilityState === 'visible' && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) charger().catch(function () { /* rien */ }); }, 60000);
})();
