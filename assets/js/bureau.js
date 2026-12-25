/* Outils du bureau des assos (Timo, 22 déc. 2026) : onglet « Bureau » de /assos/gerer/.
   Tâches par évènement (responsable, échéance, rappel la veille), modèles d'évènement, sponsors reliés à la trésorerie,
   documents du bureau, demandes de salle, statistiques de venue, passation en un clic.
   Base : supabase/43-assos-outils.sql et supabase/49-dossiers-documents-salles.sql.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent.
   assets/js/assos-espace.js envoie l'évènement « ae-bureau » (asso choisie) quand l'onglet s'ouvre. */
(function () {
  'use strict';
  var racine = document.getElementById('bu');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('bu-textes').textContent) || {}; } catch (e) { T = {}; }
  try { T = Object.assign({}, T, JSON.parse(document.getElementById('bu-demarches').textContent) || {}); } catch (e) { /* rien */ }
  if (!cfg.url || !cfg.cle) return;
  var DEMO = /(?:^|[?&])demo=bureau(?:&|$)/.test(window.location.search);
  var LANGUE = document.documentElement.lang || 'fr';
  var txt = function (k) { return T[k] || k; };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var bouton = function (cls, texte, aria) {
    var b = el('button', cls, texte); b.type = 'button';
    if (aria) b.setAttribute('aria-label', aria);
    return b;
  };
  var eur = function (c) { return (c / 100).toLocaleString(LANGUE, { style: 'currency', currency: 'EUR' }); };
  var jour = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var aujourdhui = function () { return jour(new Date()); };
  var dateTxt = function (d) { try { return new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(LANGUE, { day: 'numeric', month: 'short' }); } catch (e) { return d; } };
  var centimes = function (v) { var n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) && n > 0 ? Math.round(n * 100) : null; };
  var moinsJours = function (iso, j) { var d = new Date(iso); d.setDate(d.getDate() - j); return jour(d); };
  var joursAvant = function (iso, ech) { return Math.round((new Date(String(iso).slice(0, 10) + 'T12:00:00') - new Date(ech + 'T12:00:00')) / 86400000); };

  /* ---------- Session et API (même principe que assos-espace.js) ---------- */
  var CLE = '';
  try { CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { return; }
  var session = function () {
    try { var s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); return s && s.access_token && s.user ? s : null; } catch (e) { return null; }
  };
  var jeton = function () {
    var s = session();
    if (!s) return Promise.resolve(null);
    if (!s.expires_at || s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      if (!n) return null;
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE, JSON.stringify(neuve)); } catch (e) { /* rien */ }
      return neuve;
    }).catch(function () { return null; });
  };
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle) };
      if (o.type) h['Content-Type'] = o.type; else if (o.body !== undefined) h['Content-Type'] = 'application/json';
      if (o.prefer) h.Prefer = o.prefer;
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body === undefined ? undefined : o.type ? o.body : JSON.stringify(o.body) });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; throw err; }
        return d;
      });
    });
  };

  /* ---------- Démo (/assos/gerer/?demo=bureau) : données fictives en mémoire, rien n'est envoyé ---------- */
  if (DEMO) {
    var J = function (n) { var d = new Date(); d.setDate(d.getDate() + n); return d.toISOString(); };
    var D = {
      equipe: [{ membre_id: 'm1', nom: 'Toi', titre: 'Président(e)', admin: true, moi: true }, { membre_id: 'm2', nom: 'Léa', titre: 'Trésorier(e)' }, { membre_id: 'm3', nom: 'Hugo', titre: 'Respo com' }],
      evts: [{ id: 'e1', titre: 'Gala de printemps', debut: J(45), places: 200 }, { id: 'e2', titre: 'Soirée jeux', debut: J(-20), places: 60 }, { id: 'e3', titre: 'Visite de chantier', debut: J(-50), places: 25 }],
      taches: [
        { id: 't1', evenement_id: 'e1', titre: 'Réserver la salle', responsable: 'm1', echeance: J(-2).slice(0, 10), fait: true, ordre: 1 },
        { id: 't2', evenement_id: 'e1', titre: 'Demander l\'accord de l\'école', responsable: 'm1', echeance: J(5).slice(0, 10), fait: false, ordre: 2 },
        { id: 't3', evenement_id: 'e1', titre: 'Trouver un traiteur', responsable: 'm2', echeance: J(15).slice(0, 10), fait: false, ordre: 3 },
        { id: 't4', evenement_id: 'e1', titre: 'Affiche et post Instagram', responsable: 'm3', echeance: J(25).slice(0, 10), fait: false, ordre: 4 }],
      modeles: [],
      documents: [
        { id: 'd1', categorie: 'statuts', titre: 'Statuts signés', date_doc: J(-420).slice(0, 10), chemin: 'demo/1-aaaaaa.pdf', taille: 412000, depose_nom: 'Léa', depose_par: 'm2' },
        { id: 'd2', categorie: 'ag', titre: 'PV de l\'assemblée générale', date_doc: J(-95).slice(0, 10), chemin: 'demo/2-aaaaaa.pdf', taille: 188000, depose_nom: 'Toi', depose_par: 'm1' },
        { id: 'd3', categorie: 'pv', titre: 'Réunion du bureau de novembre', date_doc: J(-30).slice(0, 10), chemin: 'demo/3-aaaaaa.docx', taille: 46000, depose_nom: 'Hugo', depose_par: 'm3' }],
      demarches: [
        { id: 1, type: 'materiel', campus: 'cachan', objet: 'Soirée jeux', debut: J(8), fin: J(9), details: { lignes: [{ id: 1, nom: 'Enceinte', n: 2 }] }, statut: 'accordee', reponse: 'À retirer à l\'accueil', demandeur_nom: 'Toi' }],
      salles: [
        { id: 1, evenement_id: 'e1', campus: 'cachan', objet: 'Gala de printemps', date_salle: J(45).slice(0, 10), debut: '19:00:00', fin: '23:00:00', personnes: 200, besoins: 'Sono et vestiaire', statut: 'attente', salle: '', envoi: 'asso', demandeur_nom: 'Toi' },
        { id: 2, evenement_id: null, campus: 'cachan', objet: 'Réunion du bureau', date_salle: J(6).slice(0, 10), debut: '18:00:00', fin: '19:30:00', personnes: 12, besoins: '', statut: 'accordee', salle: 'B12', envoi: 'asso', demandeur_nom: 'Léa' }],
      sponsors: [
        { id: 's1', nom: 'PME du BTP', montant: 80000, statut: 'paye', contact: 'Mme Martin', contrepartie: 'Logo sur l\'affiche du gala', evenement_id: 'e1' },
        { id: 's2', nom: 'Banque du campus', montant: 50000, statut: 'signe', contact: 'M. Bernard', contrepartie: 'Stand au gala', evenement_id: 'e1' },
        { id: 's3', nom: 'Bureau d\'études', montant: 30000, statut: 'discussion', contact: '', contrepartie: '' }],
      stats: [
        { evenement_id: 'e1', titre: 'Gala de printemps', debut: J(45), places: 200, inscrits: 200, venus: 0, attente: 14, passe: false },
        { evenement_id: 'e2', titre: 'Soirée jeux', debut: J(-20), places: 60, inscrits: 58, venus: 49, attente: 0, passe: true },
        { evenement_id: 'e3', titre: 'Visite de chantier', debut: J(-50), places: 25, inscrits: 25, venus: 17, attente: 3, passe: true }]
    };
    var nId = 0;
    api = function (chemin, o) {
      o = o || {};
      var m = o.method || 'GET', b = o.body || {};
      var id = (/[?&]id=eq\.([\w-]+)/.exec(chemin) || [])[1];
      var r = null;
      var table = function (nom) {
        if (m === 'POST') { var n = Object.assign({ id: 'x' + (++nId), fait: false }, b); D[nom].push(n); r = [n]; }
        else if (m === 'PATCH') D[nom].forEach(function (x) { if (x.id === id) Object.assign(x, b); });
        else if (m === 'DELETE') D[nom] = D[nom].filter(function (x) { return x.id !== id; });
        else r = D[nom];
      };
      if (/rpc\/asso_equipe/.test(chemin)) r = D.equipe;
      else if (/rpc\/asso_stats_venue/.test(chemin)) r = D.stats;
      else if (/rpc\/sponsor_encaisser/.test(chemin)) D.sponsors.forEach(function (s) { if (s.id === b.p_id) s.statut = 'paye'; });
      else if (/rpc\/sponsor_annuler/.test(chemin)) D.sponsors.forEach(function (s) { if (s.id === b.p_id) s.statut = 'signe'; });
      else if (/rpc\/asso_passation/.test(chemin)) r = 'demo';
      else if (/rpc\/salle_noter/.test(chemin)) D.salles.forEach(function (s) { if (s.id === b.p_id) { s.statut = b.p_statut; s.salle = b.p_salle || ''; } });
      else if (/rpc\/demarches_ouvertes/.test(chemin)) r = { materiel: ['cachan'], evenement: ['cachan'] };
      else if (/rpc\/materiel_dispo/.test(chemin)) r = [{ id: 1, nom: 'Enceinte', quantite: 4, libre: 2 }, { id: 2, nom: 'Vidéoprojecteur', quantite: 3, libre: 3 }];
      else if (/rpc\/demarche_envoyer/.test(chemin)) { D.demarches.push({ id: 100 + (++nId), type: b.p_type, campus: b.p_campus, objet: b.p_objet, debut: b.p_debut, fin: b.p_fin, details: b.p_type === 'materiel' ? { lignes: b.p_details.lignes.map(function (l) { return { n: l.n, nom: l.id === 1 ? 'Enceinte' : 'Vidéoprojecteur' }; }) } : b.p_details, statut: 'attente', reponse: '' }); r = 'ok'; }
      else if (/rpc\/demarche_annuler/.test(chemin)) D.demarches = D.demarches.filter(function (x) { return x.id !== b.p_id; });
      else if (/assos_demarches/.test(chemin)) r = D.demarches.filter(function (x) { return chemin.indexOf('type=eq.' + x.type) > 0; });
      else if (/^\/storage\//.test(chemin)) return m === 'POST' && /sign/.test(chemin) ? Promise.reject(new Error('demo')) : Promise.resolve(null);
      else if (/assos_documents/.test(chemin)) { if (m === 'POST') Object.assign(b, { depose_nom: 'Toi', depose_par: 'm1' }); table('documents'); }
      else if (/assos_salles/.test(chemin)) { if (m === 'POST') Object.assign(b, { id: 100 + (++nId), statut: 'attente', salle: '', envoi: 'asso', demandeur_nom: 'Toi' }); table('salles'); }
      else if (/assos_evenements/.test(chemin)) r = D.evts;
      else if (/assos_taches/.test(chemin)) table('taches');
      else if (/assos_modeles/.test(chemin)) table('modeles');
      else if (/assos_sponsors/.test(chemin)) table('sponsors');
      return new Promise(function (ok) { setTimeout(function () { ok(r); }, 100); });
    };
  }
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };

  /* ---------- État ---------- */
  var asso = null, assoNom = '', admin = false, tresorier = false, section = 'taches';
  var equipe = [], evts = [], taches = [], modeles = [], sponsors = [], stats = [];
  var evtChoisi = '', ouvertes = {};
  var nomDe = function (id) { var m = equipe.filter(function (x) { return x.membre_id === id; })[0]; return m ? m.nom : ''; };
  var evtDe = function (id) { return evts.filter(function (x) { return x.id === id; })[0] || null; };
  var message = function (zone, t, genre) {
    var p = zone.querySelector('.tr-msg');
    if (!p) { p = el('p', 'tr-msg'); p.setAttribute('role', 'status'); zone.appendChild(p); }
    p.textContent = t || '';
    p.className = 'tr-msg' + (genre ? ' tr-msg-' + genre : '');
  };
  var champ = function (libelle, input, cls) {
    var l = el('label', 'tr-champ' + (cls ? ' ' + cls : ''));
    l.appendChild(el('span', 'tr-champ-l', libelle));
    l.appendChild(input);
    return l;
  };
  var entree = function (type, attrs) {
    var i = el('input'); i.type = type;
    Object.keys(attrs || {}).forEach(function (k) { i[k] = attrs[k]; });
    return i;
  };
  var choix = function (options, valeur) {
    var s = el('select');
    options.forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; s.appendChild(x); });
    s.value = valeur || '';
    return s;
  };
  var choixEvt = function (valeur) {
    return choix([['', txt('sans_evt')]].concat(evts.map(function (e) { return [e.id, e.titre + ' · ' + dateTxt(e.debut)]; })), valeur);
  };
  // Retirer en deux temps : un premier clic demande « Sûr ? ».
  var retirer = function (faire) {
    var b = bouton('tr-lien tr-retirer pi pi-corbeille', '', txt('retirer'));
    b.addEventListener('click', function () {
      if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = txt('confirmer'); return; }
      b.disabled = true;
      faire();
    });
    return b;
  };
  var erreurTxt = function (err) {
    return err && (err.statut === 404 || /does not exist|schema cache|Could not find/i.test(err.message)) ? txt('pas_pret') : txt('erreur');
  };

  /* ---------- Squelette : sélecteur de section ---------- */
  var zones = {};
  var construire = function () {
    vider(racine);
    var nav = el('div', 'bu-nav');
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', txt('onglet'));
    var secs = [['taches', 'pi-valider'], ['salles', 'pi-accueil'], ['materiel', 'pi-offres'], ['declaration', 'pi-agenda'], ['documents', 'pi-copier'], ['sponsors', 'pi-drapeau'], ['venue', 'pi-tableau'], ['passation', 'pi-cle']];
    secs.forEach(function (s) {
      var b = bouton('bu-nav-b pi ' + s[1], txt('s_' + s[0]));
      b.setAttribute('aria-pressed', s[0] === section ? 'true' : 'false');
      b.addEventListener('click', function () { section = s[0]; nav.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); afficher(); });
      // Matériel et déclarations : seulement si quelqu'un de l'école s'en occupe (demarches_ouvertes, SQL 57).
      if (s[0] === 'materiel' || s[0] === 'declaration') { b.hidden = true; zones[s[0]] = b; }
      nav.appendChild(b);
    });
    racine.appendChild(nav);
    zones.corps = el('div', 'bu-corps');
    racine.appendChild(zones.corps);
  };
  var afficher = function () {
    vider(zones.corps);
    zones.corps.appendChild(el('p', 'tr-vide', '…'));
    var f = { taches: afficherTaches, salles: afficherSalles, materiel: function () { return afficherDemarches('materiel'); }, declaration: function () { return afficherDemarches('evenement'); }, documents: afficherDocuments, sponsors: afficherSponsors, venue: afficherVenue, passation: afficherPassation }[section];
    f().catch(function (err) { vider(zones.corps); zones.corps.appendChild(el('p', 'tr-vide', erreurTxt(err))); });
  };

  var chargerBase = function () {
    return Promise.all([
      rpc('asso_equipe', { p_asso: asso }).catch(function () { return []; }),
      api('/rest/v1/assos_evenements?select=id,titre,debut,fin,places&asso_id=eq.' + encodeURIComponent(asso) + '&statut=not.in.(annule,retire)&order=debut.desc&limit=60').catch(function () { return []; }),
      rpc('demarches_ouvertes').catch(function () { return null; })
    ]).then(function (r) {
      equipe = r[0] || [];
      ouvertes = r[2] || {};
      if (zones.materiel) zones.materiel.hidden = !(ouvertes.materiel || []).length;
      if (zones.declaration) zones.declaration.hidden = !(ouvertes.evenement || []).length;
      evts = r[1] || [];
      if (!evtChoisi) {
        // Par défaut : le prochain évènement.
        var futurs = evts.filter(function (e) { return new Date(e.debut) > new Date(); });
        evtChoisi = futurs.length ? futurs[futurs.length - 1].id : '';
      }
    });
  };

  /* ---------- 1. Tâches et modèles ---------- */
  var MODELES_BASE = function () { return T.modeles_base || {}; };
  var afficherTaches = function () {
    var filtre = evtChoisi ? 'evenement_id=eq.' + encodeURIComponent(evtChoisi) : 'evenement_id=is.null';
    return Promise.all([
      api('/rest/v1/assos_taches?select=id,evenement_id,titre,responsable,echeance,fait,ordre&asso_id=eq.' + encodeURIComponent(asso) + '&' + filtre + '&order=fait.asc,echeance.asc.nullslast,ordre.asc'),
      api('/rest/v1/assos_modeles?select=id,nom,taches&asso_id=eq.' + encodeURIComponent(asso) + '&order=nom.asc').catch(function () { return []; })
    ]).then(function (r) {
      taches = (r[0] || []).filter(function (t) { return (t.evenement_id || '') === evtChoisi; });
      if (DEMO) taches.sort(function (a, b) { return (a.fait - b.fait) || String(a.echeance).localeCompare(String(b.echeance)); });
      modeles = r[1] || [];
      var z = zones.corps;
      vider(z);
      var tete = el('div', 'tr-tete');
      var se = choixEvt(evtChoisi);
      se.className = 'tr-exo';
      se.setAttribute('aria-label', txt('evt'));
      se.addEventListener('change', function () { evtChoisi = se.value; afficher(); });
      tete.appendChild(se);
      var faites = taches.filter(function (t) { return t.fait; }).length;
      if (taches.length) {
        var prog = el('div', 'bu-prog');
        prog.appendChild(el('span', 'bu-prog-t', txt('faites').replace('%f', faites).replace('%n', taches.length)));
        var barre = el('span', 'bu-barre'); var plein = el('span', 'bu-barre-plein');
        plein.style.width = Math.round(100 * faites / taches.length) + '%';
        barre.appendChild(plein); prog.appendChild(barre);
        tete.appendChild(prog);
      }
      z.appendChild(tete);

      var ul = el('ul', 'tr-ops');
      if (!taches.length) z.appendChild(el('p', 'tr-vide', txt('aucune_tache')));
      var auj = aujourdhui();
      taches.forEach(function (t) {
        var retard = !t.fait && t.echeance && t.echeance < auj;
        var li = el('li', 'tr-op bu-tache' + (t.fait ? ' bu-fait' : retard ? ' bu-retard' : ''));
        var c = entree('checkbox', { checked: !!t.fait });
        c.className = 'bu-coche';
        c.setAttribute('aria-label', t.titre);
        c.addEventListener('change', function () {
          c.disabled = true;
          api('/rest/v1/assos_taches?id=eq.' + encodeURIComponent(t.id), { method: 'PATCH', body: { fait: c.checked } }).then(afficher).catch(function () { c.disabled = false; c.checked = !c.checked; });
        });
        li.appendChild(c);
        var g = el('div', 'tr-op-g');
        g.appendChild(el('span', 'tr-op-lib', t.titre));
        var meta = [];
        if (t.responsable) meta.push(nomDe(t.responsable) || '·');
        if (t.echeance) meta.push(dateTxt(t.echeance));
        if (meta.length) g.appendChild(el('span', 'tr-op-meta', meta.join(' · ')));
        li.appendChild(g);
        var outils = el('div', 'tr-op-outils');
        if (retard) outils.appendChild(el('span', 'tr-tag tr-tag-attente', txt('en_retard')));
        outils.appendChild(retirer(function () { api('/rest/v1/assos_taches?id=eq.' + encodeURIComponent(t.id), { method: 'DELETE' }).then(afficher).catch(afficher); }));
        li.appendChild(outils);
        ul.appendChild(li);
      });
      z.appendChild(ul);

      // Ajouter une tâche
      var f = el('form', 'tr-form bu-form');
      f.noValidate = true;
      var grille = el('div', 'tr-grille');
      var iT = entree('text', { maxLength: 160, required: true });
      var sR = choix([['', txt('personne')]].concat(equipe.map(function (m) { return [m.membre_id, m.nom + (m.titre ? ' · ' + m.titre : '')]; })), '');
      var iE = entree('date', {});
      grille.appendChild(champ(txt('t_titre'), iT, 'tr-large'));
      grille.appendChild(champ(txt('t_resp'), sR));
      grille.appendChild(champ(txt('t_echeance'), iE));
      f.appendChild(grille);
      var pa = el('p', 'tr-actions');
      var bA = el('button', 'btn primary small pi pi-plus', txt('ajouter')); bA.type = 'submit';
      pa.appendChild(bA);
      f.appendChild(pa);
      f.appendChild(el('p', 'tr-petit', txt('rappel_note')));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (!iT.value.trim()) { iT.focus(); return; }
        bA.disabled = true;
        api('/rest/v1/assos_taches', { method: 'POST', prefer: 'return=minimal', body: { asso_id: asso, evenement_id: evtChoisi || null, titre: iT.value.trim().slice(0, 160), responsable: sR.value || null, echeance: iE.value || null, ordre: taches.length + 1 } })
          .then(afficher).catch(function (err) { bA.disabled = false; message(f, erreurTxt(err), 'erreur'); });
      });
      z.appendChild(f);

      // Modèles
      var pli = el('details', 'tr-pli');
      pli.appendChild(el('summary', 'pi pi-copier', txt('modeles')));
      pli.appendChild(el('p', 'tr-petit', txt('modele_aide')));
      var rangee = el('div', 'bu-modeles');
      var base = MODELES_BASE();
      var appliquer = function (liste, b) {
        var e = evtDe(evtChoisi);
        var deja = taches.map(function (t) { return t.titre.toLowerCase(); });
        var neuves = liste.filter(function (x) { return x && x.t && deja.indexOf(String(x.t).toLowerCase()) < 0; }).map(function (x, i) {
          return { asso_id: asso, evenement_id: evtChoisi || null, titre: String(x.t).slice(0, 160), echeance: e && x.j != null ? moinsJours(e.debut, Number(x.j) || 0) : null, ordre: taches.length + i + 1 };
        });
        if (!neuves.length) { afficher(); return; }
        b.disabled = true;
        var suite = DEMO ? neuves.reduce(function (p, n) { return p.then(function () { return api('/rest/v1/assos_taches', { method: 'POST', body: n }); }); }, Promise.resolve())
          : api('/rest/v1/assos_taches', { method: 'POST', prefer: 'return=minimal', body: neuves });
        suite.then(afficher).catch(function (err) { b.disabled = false; message(pli, erreurTxt(err), 'erreur'); });
      };
      Object.keys(base).forEach(function (k) {
        var m = base[k];
        var b = bouton('btn small bu-modele pi pi-copier', m.nom);
        b.addEventListener('click', function () { appliquer((m.taches || []).map(function (x) { return { t: x[0], j: x[1] }; }), b); });
        rangee.appendChild(b);
      });
      modeles.forEach(function (m) {
        var b = bouton('btn small bu-modele bu-modele-perso pi pi-copier', m.nom);
        b.addEventListener('click', function () { appliquer(m.taches || [], b); });
        rangee.appendChild(b);
        rangee.appendChild(retirer(function () { api('/rest/v1/assos_modeles?id=eq.' + encodeURIComponent(m.id), { method: 'DELETE' }).then(afficher).catch(afficher); }));
      });
      pli.appendChild(rangee);
      if (taches.length) {
        var fm = el('form', 'bu-modele-form');
        fm.noValidate = true;
        var iN = entree('text', { maxLength: 60, required: true });
        var bE = el('button', 'btn small pi pi-plus', txt('enregistrer_modele')); bE.type = 'submit';
        fm.appendChild(champ(txt('nom_modele'), iN));
        fm.appendChild(bE);
        fm.addEventListener('submit', function (ev) {
          ev.preventDefault();
          if (!iN.value.trim()) { iN.focus(); return; }
          var e = evtDe(evtChoisi);
          var liste = taches.map(function (t) { return { t: t.titre, j: e && t.echeance ? Math.max(0, joursAvant(e.debut, t.echeance)) : null }; });
          bE.disabled = true;
          api('/rest/v1/assos_modeles', { method: 'POST', prefer: 'return=minimal', body: { asso_id: asso, nom: iN.value.trim().slice(0, 60), taches: liste } })
            .then(afficher).catch(function (err) { bE.disabled = false; message(fm, erreurTxt(err), 'erreur'); });
        });
        pli.appendChild(fm);
      }
      pli.open = !taches.length;
      z.appendChild(pli);
    });
  };

  /* ---------- 2. Demandes de salle ----------
     Sans contact de l'école enregistré : l'asso envoie un mail déjà écrit et note la réponse.
     Avec un contact (table salles_contacts) : Impact envoie la demande, l'école répond par un lien (/salle/). */
  var CAMPUS = ['cachan', 'troyes', 'dijon', 'orleans', 'aix'];
  var campusTxt = function (c) { return (T.campus || {})[c] || c; };
  var heure = function (h) { return String(h || '').slice(0, 5); };
  var dateLongue = function (d) { try { return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };
  var deux = function (n) { return String(n).padStart(2, '0'); };
  // Le mail part à l'école : toujours en français.
  var mailSalle = function (s) {
    var sujet = 'Demande de salle : ' + assoNom + ', ' + dateLongue(s.date_salle);
    var corps = ['Bonjour,', '', 'L\'association ' + assoNom + ' souhaite réserver une salle sur le campus de ' + campusTxt(s.campus) + '.', '',
      'Objet : ' + s.objet, 'Date : ' + dateLongue(s.date_salle), 'Horaires : ' + heure(s.debut) + ' à ' + heure(s.fin), 'Nombre de personnes : ' + s.personnes]
      .concat(s.besoins ? ['Besoins : ' + s.besoins] : []).concat(['', 'Pouvez-vous nous dire si c\'est possible, et dans quelle salle ?', '', 'Bien cordialement,', s.demandeur_nom || '', assoNom]).join('\n');
    return { sujet: sujet, corps: corps };
  };
  var afficherSalles = function () {
    return api('/rest/v1/assos_salles?select=id,evenement_id,campus,objet,date_salle,debut,fin,personnes,besoins,statut,salle,reponse,repondu_par,envoi,demandeur_nom&asso_id=eq.' + encodeURIComponent(asso) + '&statut=neq.annulee&order=date_salle.desc&limit=60').then(function (l) {
      var auj = aujourdhui();
      l = (l || []).filter(function (s) { return s.statut !== 'annulee'; });
      // À venir d'abord (la plus proche en tête), puis les passées.
      var avenir = l.filter(function (s) { return s.date_salle >= auj; }).sort(function (a, b) { return a.date_salle < b.date_salle ? -1 : 1; });
      var z = zones.corps;
      vider(z);
      if (!avenir.length) z.appendChild(el('p', 'tr-vide', txt('sa_vide')));
      var ul = el('ul', 'tr-ops');
      avenir.forEach(function (s) {
        var li = el('li', 'tr-op bu-salle bu-salle-' + s.statut);
        var g = el('div', 'tr-op-g');
        g.appendChild(el('span', 'tr-op-lib', s.objet));
        g.appendChild(el('span', 'tr-op-meta', [dateTxt(s.date_salle), heure(s.debut) + ' – ' + heure(s.fin), campusTxt(s.campus), txt('sa_pers').replace('%n', s.personnes)].join(' · ')));
        if (s.reponse) g.appendChild(el('span', 'tr-op-meta', '« ' + s.reponse + ' »' + (s.repondu_par ? ' ' + s.repondu_par : '')));
        li.appendChild(g);
        li.appendChild(el('span', 'tr-tag bu-salle-tag', s.statut === 'accordee' ? s.salle || txt('sa_accordee') : txt('sa_' + s.statut)));
        var outils = el('div', 'tr-op-outils');
        if (s.statut === 'attente' && s.envoi === 'impact') outils.appendChild(el('span', 'tr-petit', txt('sa_envoyee')));
        if (s.statut === 'attente' && s.envoi === 'asso') {
          var m = mailSalle(s);
          var a = el('a', 'btn small primary pi pi-mail', txt('sa_mail'));
          a.href = 'mailto:?subject=' + encodeURIComponent(m.sujet) + '&body=' + encodeURIComponent(m.corps);
          outils.appendChild(a);
          var bC = bouton('btn small pi pi-copier', txt('sa_copier'));
          bC.addEventListener('click', function () {
            if (!navigator.clipboard) return;
            navigator.clipboard.writeText(m.sujet + '\n\n' + m.corps).then(function () { bC.textContent = txt('sa_copie'); }).catch(function () { /* rien */ });
          });
          outils.appendChild(bC);
          var bO = bouton('btn small pi pi-valider', txt('sa_accordee'));
          bO.addEventListener('click', function () {
            if (li.querySelector('.bu-salle-form')) return;
            var f = el('form', 'bu-modele-form bu-salle-form');
            f.noValidate = true;
            var iS = entree('text', { maxLength: 80 });
            var ok = el('button', 'btn small primary pi pi-valider', txt('sa_noter')); ok.type = 'submit';
            f.appendChild(champ(txt('sa_quelle'), iS)); f.appendChild(ok);
            f.addEventListener('submit', function (ev) {
              ev.preventDefault();
              ok.disabled = true;
              rpc('salle_noter', { p_id: s.id, p_statut: 'accordee', p_salle: iS.value.trim() }).then(afficher).catch(function (err) { ok.disabled = false; message(f, erreurTxt(err), 'erreur'); });
            });
            li.appendChild(f);
            iS.focus();
          });
          outils.appendChild(bO);
          var bN = bouton('btn small pi pi-annuler', txt('sa_refusee'));
          bN.addEventListener('click', function () { bN.disabled = true; rpc('salle_noter', { p_id: s.id, p_statut: 'refusee', p_salle: '' }).then(afficher).catch(afficher); });
          outils.appendChild(bN);
        }
        outils.appendChild(retirer(function () { rpc('salle_noter', { p_id: s.id, p_statut: 'annulee', p_salle: '' }).then(afficher).catch(afficher); }));
        li.appendChild(outils);
        ul.appendChild(li);
      });
      z.appendChild(ul);

      var f = el('form', 'tr-form bu-form');
      f.noValidate = true;
      f.appendChild(el('p', 'tr-op-lib', txt('sa_nouvelle')));
      var gr = el('div', 'tr-grille');
      var sE = choixEvt('');
      var iO = entree('text', { maxLength: 120, required: true, placeholder: txt('sa_objet_ex') });
      var memo = '';
      try { memo = window.localStorage.getItem('impact-salle-campus') || ''; } catch (e) { /* rien */ }
      var sC = choix(CAMPUS.map(function (c) { return [c, campusTxt(c)]; }), CAMPUS.indexOf(memo) >= 0 ? memo : 'cachan');
      var iD = entree('date', { min: auj, required: true });
      var iA = entree('time', { value: '18:00', required: true });
      var iB = entree('time', { value: '20:00', required: true });
      var iP = entree('number', { min: 1, max: 5000, inputMode: 'numeric', required: true });
      var iX = entree('text', { maxLength: 600, placeholder: txt('sa_besoins_ex') });
      // Choisir un évènement remplit le reste.
      sE.addEventListener('change', function () {
        var e = evtDe(sE.value);
        if (!e) return;
        var d = new Date(e.debut), fin = e.fin ? new Date(e.fin) : null;
        iO.value = String(e.titre).slice(0, 120);
        iD.value = jour(d);
        iA.value = deux(d.getHours()) + ':' + deux(d.getMinutes());
        if (fin && jour(fin) === jour(d) && fin > d) iB.value = deux(fin.getHours()) + ':' + deux(fin.getMinutes()); else iB.value = '23:59';
        if (e.places && e.places < 5000) iP.value = e.places;
        [iD, iA, iB].forEach(function (i) { i.dispatchEvent(new Event('change', { bubbles: true })); });
      });
      gr.appendChild(champ(txt('evt'), sE, 'tr-large'));
      gr.appendChild(champ(txt('sa_objet'), iO, 'tr-large'));
      gr.appendChild(champ(txt('sa_campus'), sC));
      gr.appendChild(champ(txt('sa_date'), iD));
      gr.appendChild(champ(txt('sa_de'), iA));
      gr.appendChild(champ(txt('sa_a'), iB));
      gr.appendChild(champ(txt('sa_nb'), iP));
      gr.appendChild(champ(txt('sa_besoins'), iX));
      f.appendChild(gr);
      var pa = el('p', 'tr-actions');
      var bA = el('button', 'btn primary small pi pi-envoyer', txt('sa_demander')); bA.type = 'submit';
      pa.appendChild(bA);
      f.appendChild(pa);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var n = Math.round(Number(iP.value));
        if (iO.value.trim().length < 2) { iO.focus(); return; }
        if (!iD.value || iD.value < auj) { message(f, txt('sa_err_date'), 'erreur'); return; }
        if (!iA.value || !iB.value || iB.value <= iA.value) { message(f, txt('sa_err_heure'), 'erreur'); return; }
        if (!(n >= 1 && n <= 5000)) { iP.focus(); message(f, txt('sa_err_nb'), 'erreur'); return; }
        bA.disabled = true;
        try { window.localStorage.setItem('impact-salle-campus', sC.value); } catch (e) { /* rien */ }
        api('/rest/v1/assos_salles', { method: 'POST', prefer: 'return=minimal', body: { asso_id: asso, evenement_id: sE.value || null, campus: sC.value, objet: iO.value.trim().slice(0, 120), date_salle: iD.value, debut: iA.value, fin: iB.value, personnes: n, besoins: iX.value.trim().slice(0, 600) } })
          .then(afficher).catch(function (err) { bA.disabled = false; message(f, erreurTxt(err), 'erreur'); });
      });
      z.appendChild(f);
    });
  };

  /* ---------- 2 bis. Matériel de l'école et déclaration d'évènement (SQL 57) ---------- */
  var afficherDemarches = function (type) {
    var mat = type === 'materiel', camps = ouvertes[type] || [];
    return api('/rest/v1/assos_demarches?select=id,type,campus,objet,debut,fin,personnes,details,statut,reponse,demandeur_nom&asso_id=eq.' + encodeURIComponent(asso) + '&type=eq.' + type + '&statut=neq.annulee&order=debut.desc&limit=60').then(function (l) {
      var z = zones.corps, ul = el('ul', 'tr-ops');
      vider(z);
      l = (l || []).filter(function (d) { return new Date(d.fin) > new Date() || (mat && d.statut === 'accordee'); }).sort(function (a, b) { return a.debut < b.debut ? -1 : 1; });
      if (!l.length) z.appendChild(el('p', 'tr-vide', txt(mat ? 'dm_vide' : 'de_vide')));
      l.forEach(function (d) {
        var li = el('li', 'tr-op bu-salle bu-salle-' + d.statut), g = el('div', 'tr-op-g'), x = d.details || {};
        g.appendChild(el('span', 'tr-op-lib', d.objet));
        g.appendChild(el('span', 'tr-op-meta', [dateTxt(d.debut) + ' – ' + dateTxt(d.fin), campusTxt(d.campus), mat ? (x.lignes || []).map(function (i) { return i.n + ' × ' + i.nom; }).join(', ') : x.lieu].filter(Boolean).join(' · ')));
        if (d.reponse) g.appendChild(el('span', 'tr-op-meta', '« ' + d.reponse + ' »'));
        li.appendChild(g);
        li.appendChild(el('span', 'tr-tag bu-salle-tag', d.statut === 'rendue' ? txt('dm_rendue') : txt('sa_' + d.statut)));
        if (d.statut !== 'rendue') { var o = el('div', 'tr-op-outils'); o.appendChild(retirer(function () { rpc('demarche_annuler', { p_id: d.id }).then(afficher).catch(afficher); })); li.appendChild(o); }
        ul.appendChild(li);
      });
      z.appendChild(ul);

      var f = el('form', 'tr-form bu-form'); f.noValidate = true;
      f.appendChild(el('p', 'tr-op-lib', txt(mat ? 'dm_nouveau' : 'de_nouveau')));
      var gr = el('div', 'tr-grille'), memo = '';
      try { memo = window.localStorage.getItem('impact-salle-campus') || ''; } catch (e) { /* rien */ }
      var sE = choixEvt(''), iO = entree('text', { maxLength: 120, required: true }), sC = choix(camps.map(function (c) { return [c, campusTxt(c)]; }), camps.indexOf(memo) >= 0 ? memo : camps[0]);
      var iA = entree('datetime-local', { required: true }), iB = entree('datetime-local', { required: true });
      var local = function (d) { return jour(d) + 'T' + deux(d.getHours()) + ':' + deux(d.getMinutes()); };
      var iP = entree('number', { min: 1, max: 20000, inputMode: 'numeric' }), iL = entree('text', { maxLength: 120 }), iS = entree('text', { maxLength: 600, placeholder: txt('de_secu_ex') });
      var iR = entree('text', { maxLength: 80, autocomplete: 'name' }), iT = entree('tel', { maxLength: 20, autocomplete: 'tel' }), cA = entree('checkbox', {}), cX = entree('checkbox', {});
      var objets = el('div', 'bu-objets'), tour = 0;
      var stock = function () {
        if (!mat) return;
        var t = ++tour, ok = iA.value && iB.value && iB.value > iA.value, garde = {};
        objets.querySelectorAll('input').forEach(function (i) { garde[i.name] = i.value; });
        rpc('materiel_dispo', { p_campus: sC.value, p_debut: ok ? new Date(iA.value).toISOString() : null, p_fin: ok ? new Date(iB.value).toISOString() : null }).then(function (m) {
          if (t !== tour) return;
          vider(objets);
          (m || []).forEach(function (o) {
            var i = entree('number', { min: 0, max: o.libre, name: 'o' + o.id, inputMode: 'numeric', placeholder: '0', disabled: !o.libre });
            i.setAttribute('data-id', o.id);
            if (garde[i.name] && Number(garde[i.name]) <= o.libre) i.value = garde[i.name];
            objets.appendChild(champ(o.nom + ' · ' + txt('dm_libre').replace('%n', o.libre), i));
          });
        }).catch(function (err) { message(f, erreurTxt(err), 'erreur'); });
      };
      sE.addEventListener('change', function () {
        var e = evtDe(sE.value);
        if (!e) return;
        var d = new Date(e.debut);
        iO.value = String(e.titre).slice(0, 120); iA.value = local(d); iB.value = local(e.fin && new Date(e.fin) > d ? new Date(e.fin) : new Date(d.getTime() + 14400000));
        if (e.places) iP.value = e.places;
        stock();
      });
      [sC, iA, iB].forEach(function (i) { i.addEventListener('change', stock); });
      gr.appendChild(champ(txt('evt'), sE, 'tr-large'));
      gr.appendChild(champ(txt('sa_objet'), iO, 'tr-large'));
      gr.appendChild(champ(txt('sa_campus'), sC));
      gr.appendChild(champ(txt(mat ? 'dm_retrait' : 'de_debut'), iA));
      gr.appendChild(champ(txt(mat ? 'dm_retour' : 'de_fin'), iB));
      if (!mat) {
        gr.appendChild(champ(txt('sa_nb'), iP)); gr.appendChild(champ(txt('de_lieu'), iL)); gr.appendChild(champ(txt('de_resp'), iR)); gr.appendChild(champ(txt('de_tel'), iT)); gr.appendChild(champ(txt('de_secu'), iS, 'tr-large'));
      }
      f.appendChild(gr);
      if (mat) f.appendChild(objets);
      else [[cA, 'de_alcool'], [cX, 'de_ext']].forEach(function (c) { var lab = el('label', 'bu-case'); lab.appendChild(c[0]); lab.appendChild(el('span', '', txt(c[1]))); f.appendChild(lab); });
      var pa = el('p', 'tr-actions'), bA = el('button', 'btn primary small pi pi-envoyer', txt('dm_envoyer')); bA.type = 'submit';
      pa.appendChild(bA); f.appendChild(pa);
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (iO.value.trim().length < 2) { iO.focus(); return; }
        if (!iA.value || !iB.value || iB.value <= iA.value || new Date(iA.value) < new Date()) { message(f, txt('dm_err_date'), 'erreur'); return; }
        var det, n = Math.round(Number(iP.value));
        if (mat) {
          det = { lignes: [].slice.call(objets.querySelectorAll('input')).map(function (i) { return { id: Number(i.getAttribute('data-id')), n: Math.min(Number(i.max), Math.max(0, Math.round(Number(i.value) || 0))) }; }).filter(function (i) { return i.n > 0; }) };
          if (!det.lignes.length) { message(f, txt('dm_err_vide'), 'erreur'); return; }
        } else {
          if (!iL.value.trim() || !(n >= 1 && n <= 20000) || !iR.value.trim() || iT.value.replace(/\D/g, '').length < 6) { message(f, txt('de_err'), 'erreur'); return; }
          det = { lieu: iL.value, alcool: cA.checked, exterieurs: cX.checked, securite: iS.value, responsable: iR.value, telephone: iT.value };
        }
        bA.disabled = true;
        try { window.localStorage.setItem('impact-salle-campus', sC.value); } catch (e) { /* rien */ }
        rpc('demarche_envoyer', { p_type: type, p_asso: asso, p_evenement: sE.value || null, p_campus: sC.value, p_objet: iO.value.trim(), p_debut: new Date(iA.value).toISOString(), p_fin: new Date(iB.value).toISOString(), p_personnes: mat ? null : n, p_details: det }).then(function (r) {
          if (r === 'ok') { afficher(); return; }
          bA.disabled = false;
          message(f, txt({ vide: mat ? 'dm_err_vide' : 'de_err', date: 'dm_err_date', limite: 'dm_limite' }[r] || 'erreur'), 'erreur');
        }).catch(function (err) { bA.disabled = false; message(f, erreurTxt(err), 'erreur'); });
      });
      z.appendChild(f);
      stock();
    });
  };

  /* ---------- 3. Documents du bureau (seau privé « assos-docs », lu par l'équipe seulement) ---------- */
  var CATS_DOC = ['statuts', 'ag', 'pv', 'assurance', 'contrat', 'finances', 'autre'];
  var ESSENTIELS = ['statuts', 'ag', 'assurance'];
  var docCat = function (c) { return (T.do_cats || {})[c] || c; };
  var TYPES_DOC = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    odt: 'application/vnd.oasis.opendocument.text',
    ods: 'application/vnd.oasis.opendocument.spreadsheet'
  };
  var MAX_DOC = 20971520;
  var SUPA = { 'https://unongkmijrgveiwumrmt.supabase.co': 'https://unongkmijrgveiwumrmt.supabase.co' };
  var propreChemin = function (c) { return String(c || '').split('/').filter(function (x) { return /^[\w.-]+$/.test(x); }).map(encodeURIComponent).join('/'); };
  var preparerDoc = function (f) {
    var ext = (/\.([a-z0-9]+)$/i.exec(f.name) || [])[1];
    ext = String(ext || '').toLowerCase();
    if (TYPES_DOC[ext]) return Promise.resolve(f.size <= MAX_DOC ? { blob: f, ext: ext, type: TYPES_DOC[ext] } : null);
    if (!/^image\//.test(f.type) || !window.createImageBitmap) return Promise.resolve(null);
    return createImageBitmap(f).then(function (img) {
      var r = Math.min(1, 2200 / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      var ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.85); });
    }).then(function (b) { return b ? { blob: b, ext: 'jpg', type: 'image/jpeg' } : null; }).catch(function () { return null; });
  };
  var ouvrirDoc = function (d, b) {
    var propre = propreChemin(d.chemin), base = SUPA[cfg.url];
    if (!propre || !base || DEMO) return;
    var fen = window.open('', '_blank');
    b.disabled = true;
    api('/storage/v1/object/sign/assos-docs/' + propre, { method: 'POST', body: { expiresIn: 300 } }).then(function (r) {
      var u = r && (r.signedURL || r.signedUrl);
      if (!u || !/^\/object\/sign\/assos-docs\/[\w./%-]+\?token=[\w.-]+$/.test(u)) throw new Error('lien');
      if (fen) { fen.opener = null; fen.location.href = base + '/storage/v1' + u; } else window.location.href = base + '/storage/v1' + u;
    }).catch(function () { if (fen) fen.close(); message(zones.corps, txt('erreur'), 'erreur'); }).then(function () { b.disabled = false; });
  };
  var afficherDocuments = function () {
    return api('/rest/v1/assos_documents?select=id,categorie,titre,date_doc,chemin,taille,depose_nom,depose_par&asso_id=eq.' + encodeURIComponent(asso) + '&order=date_doc.desc,cree_le.desc&limit=500').then(function (l) {
      l = l || [];
      var z = zones.corps;
      vider(z);
      var s0 = session(), moi = DEMO ? 'm1' : s0 && s0.user ? s0.user.id : '';
      // Les trois papiers qu'une asso doit toujours avoir sous la main.
      var ess = el('ul', 'bu-essentiels');
      ESSENTIELS.forEach(function (c) {
        var a = l.some(function (d) { return d.categorie === c; });
        ess.appendChild(el('li', 'pi ' + (a ? 'bu-ess-ok pi-valider' : 'pi-plus'), docCat(c)));
      });
      z.appendChild(ess);
      if (!l.length) z.appendChild(el('p', 'tr-vide', txt('do_vide')));
      CATS_DOC.forEach(function (c) {
        var lc = l.filter(function (d) { return d.categorie === c; });
        if (!lc.length) return;
        z.appendChild(el('h3', 'tr-h3', docCat(c)));
        var ul = el('ul', 'tr-ops');
        lc.forEach(function (d) {
          var li = el('li', 'tr-op bu-doc');
          var g = el('div', 'tr-op-g');
          g.appendChild(el('span', 'tr-op-lib', d.titre));
          g.appendChild(el('span', 'tr-op-meta', [new Date(d.date_doc + 'T12:00:00').toLocaleDateString(LANGUE, { day: 'numeric', month: 'short', year: 'numeric' }), (/\.([a-z]+)$/.exec(d.chemin) || ['', ''])[1].toUpperCase(), d.depose_nom].filter(Boolean).join(' · ')));
          li.appendChild(g);
          var outils = el('div', 'tr-op-outils');
          var bO = bouton('btn small pi pi-oeil', txt('do_ouvrir'));
          bO.addEventListener('click', function () { ouvrirDoc(d, bO); });
          outils.appendChild(bO);
          if (admin || d.depose_par === moi) outils.appendChild(retirer(function () {
            api('/storage/v1/object/assos-docs/' + propreChemin(d.chemin), { method: 'DELETE' }).catch(function () { /* fichier déjà parti */ })
              .then(function () { return api('/rest/v1/assos_documents?id=eq.' + encodeURIComponent(d.id), { method: 'DELETE' }); }).then(afficher).catch(afficher);
          }));
          li.appendChild(outils);
          ul.appendChild(li);
        });
        z.appendChild(ul);
      });

      var f = el('form', 'tr-form bu-form');
      f.noValidate = true;
      f.appendChild(el('p', 'tr-op-lib', txt('do_ajouter')));
      var gr = el('div', 'tr-grille');
      var iF = entree('file', { accept: '.pdf,.docx,.xlsx,.pptx,.odt,.ods,image/*', required: true });
      var manque = ESSENTIELS.filter(function (c) { return !l.some(function (d) { return d.categorie === c; }); })[0];
      var sC = choix(CATS_DOC.map(function (c) { return [c, docCat(c)]; }), manque || 'pv');
      var iT = entree('text', { maxLength: 120, required: true, placeholder: txt('do_titre_ex') });
      var iD = entree('date', { value: aujourdhui() });
      iF.addEventListener('change', function () {
        var x = iF.files && iF.files[0];
        if (x && !iT.value.trim()) iT.value = x.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').slice(0, 120);
      });
      gr.appendChild(champ(txt('do_fichier'), iF, 'tr-large'));
      gr.appendChild(champ(txt('do_type'), sC));
      gr.appendChild(champ(txt('do_date'), iD));
      gr.appendChild(champ(txt('do_titre'), iT, 'tr-large'));
      f.appendChild(gr);
      var pa = el('p', 'tr-actions');
      var bA = el('button', 'btn primary small pi pi-publier', txt('do_deposer')); bA.type = 'submit';
      pa.appendChild(bA);
      f.appendChild(pa);
      f.appendChild(el('p', 'tr-petit', txt('do_note')));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var x = iF.files && iF.files[0];
        if (!x) { message(f, txt('do_err_fichier'), 'erreur'); return; }
        if (iT.value.trim().length < 2) { iT.focus(); return; }
        bA.disabled = true;
        message(f, txt('do_envoi'));
        preparerDoc(x).then(function (p) {
          if (!p) { message(f, txt('do_err_fichier'), 'erreur'); bA.disabled = false; return null; }
          var chemin = asso + '/' + Date.now() + '-' + (Math.random().toString(36) + 'aaaaaa').slice(2, 8) + '.' + p.ext;
          return api('/storage/v1/object/assos-docs/' + chemin, { method: 'POST', body: p.blob, type: p.type }).then(function () {
            return api('/rest/v1/assos_documents', { method: 'POST', prefer: 'return=minimal', body: { asso_id: asso, categorie: sC.value, titre: iT.value.trim().slice(0, 120), date_doc: iD.value || aujourdhui(), chemin: chemin, taille: p.blob.size } }).catch(function (e) {
              return api('/storage/v1/object/assos-docs/' + chemin, { method: 'DELETE' }).catch(function () { /* rien */ }).then(function () { throw e; });
            });
          }).then(afficher);
        }).catch(function (err) { bA.disabled = false; message(f, erreurTxt(err), 'erreur'); });
      });
      z.appendChild(f);
    });
  };

  /* ---------- 4. Sponsors (reliés à la trésorerie) ---------- */
  var STATUTS = ['piste', 'discussion', 'signe', 'paye', 'perdu'];
  var statutTxt = function (s) { return (T.sp_statuts || {})[s] || s; };
  var afficherSponsors = function () {
    return api('/rest/v1/assos_sponsors?select=id,nom,contact,montant,statut,contrepartie,evenement_id&asso_id=eq.' + encodeURIComponent(asso) + '&order=cree_le.desc').then(function (l) {
      sponsors = l || [];
      var z = zones.corps;
      vider(z);
      var somme = function (st) { return sponsors.filter(function (s) { return st.indexOf(s.statut) >= 0 && s.montant; }).reduce(function (a, s) { return a + s.montant; }, 0); };
      var ch = el('div', 'tr-chiffres');
      [['discussion', ['piste', 'discussion'], 'tr-c-solde'], ['signe', ['signe'], ''], ['paye', ['paye'], 'tr-c-plus']].forEach(function (c) {
        var d = el('div', 'tr-chiffre ' + c[2]);
        d.appendChild(el('span', 'tr-chiffre-l', statutTxt(c[0])));
        d.appendChild(el('b', '', eur(somme(c[1]))));
        ch.appendChild(d);
      });
      z.appendChild(ch);
      var ul = el('ul', 'tr-ops');
      if (!sponsors.length) z.appendChild(el('p', 'tr-vide', txt('aucun_sponsor')));
      sponsors.forEach(function (s) {
        var li = el('li', 'tr-op bu-sp bu-sp-' + s.statut);
        var g = el('div', 'tr-op-g');
        g.appendChild(el('span', 'tr-op-lib', s.nom));
        var meta = [s.contact, s.contrepartie, s.evenement_id && evtDe(s.evenement_id) ? evtDe(s.evenement_id).titre : ''].filter(Boolean);
        if (meta.length) g.appendChild(el('span', 'tr-op-meta', meta.join(' · ')));
        li.appendChild(g);
        if (s.montant) li.appendChild(el('span', 'tr-op-m', eur(s.montant)));
        var outils = el('div', 'tr-op-outils');
        if (s.statut === 'paye') {
          outils.appendChild(el('span', 'tr-tag tr-tag-remboursee', statutTxt('paye')));
          if (tresorier) {
            var bAn = bouton('tr-lien', txt('sp_annuler'));
            bAn.addEventListener('click', function () { bAn.disabled = true; rpc('sponsor_annuler_encaissement', { p_id: s.id }).then(afficher).catch(afficher); });
            outils.appendChild(bAn);
          }
        } else {
          var sel = choix(STATUTS.filter(function (x) { return x !== 'paye'; }).map(function (x) { return [x, statutTxt(x)]; }), s.statut);
          sel.className = 'bu-statut';
          sel.setAttribute('aria-label', txt('sp_statut'));
          sel.addEventListener('change', function () {
            sel.disabled = true;
            api('/rest/v1/assos_sponsors?id=eq.' + encodeURIComponent(s.id), { method: 'PATCH', body: { statut: sel.value } }).then(afficher).catch(afficher);
          });
          outils.appendChild(sel);
          if (tresorier && s.statut === 'signe' && s.montant) {
            var bEn = bouton('btn small primary pi pi-valider', txt('sp_encaisser'));
            bEn.addEventListener('click', function () {
              bEn.disabled = true;
              rpc('sponsor_encaisser', { p_id: s.id, p_libelle: (txt('sp_libelle') || '%s').replace('%s', s.nom) }).then(function () {
                return afficher();
              }).catch(function (err) { bEn.disabled = false; message(li, erreurTxt(err), 'erreur'); });
            });
            outils.appendChild(bEn);
          }
          if (tresorier) outils.appendChild(retirer(function () { api('/rest/v1/assos_sponsors?id=eq.' + encodeURIComponent(s.id), { method: 'DELETE' }).then(afficher).catch(afficher); }));
        }
        li.appendChild(outils);
        ul.appendChild(li);
      });
      z.appendChild(ul);

      var f = el('form', 'tr-form bu-form');
      f.noValidate = true;
      var gr = el('div', 'tr-grille');
      var iN = entree('text', { maxLength: 100, required: true });
      var iM = entree('text', { inputMode: 'decimal', maxLength: 12 });
      var iC = entree('text', { maxLength: 160 });
      var iX = entree('text', { maxLength: 300 });
      var sE = choixEvt('');
      gr.appendChild(champ(txt('sp_nom'), iN));
      gr.appendChild(champ(txt('sp_montant'), iM));
      gr.appendChild(champ(txt('sp_contact'), iC));
      gr.appendChild(champ(txt('evt'), sE));
      gr.appendChild(champ(txt('sp_contre'), iX, 'tr-large'));
      f.appendChild(gr);
      var pa = el('p', 'tr-actions');
      var bA = el('button', 'btn primary small pi pi-plus', txt('ajouter')); bA.type = 'submit';
      pa.appendChild(bA);
      f.appendChild(pa);
      f.appendChild(el('p', 'tr-petit', txt('sp_tresorier')));
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (!iN.value.trim()) { iN.focus(); return; }
        bA.disabled = true;
        api('/rest/v1/assos_sponsors', { method: 'POST', prefer: 'return=minimal', body: { asso_id: asso, nom: iN.value.trim().slice(0, 100), montant: centimes(iM.value), contact: iC.value.trim() || null, contrepartie: iX.value.trim() || null, evenement_id: sE.value || null, statut: 'piste' } })
          .then(afficher).catch(function (err) { bA.disabled = false; message(f, erreurTxt(err), 'erreur'); });
      });
      z.appendChild(f);
    });
  };

  /* ---------- 5. Statistiques de venue ---------- */
  var afficherVenue = function () {
    return rpc('asso_stats_venue', { p_asso: asso }).then(function (l) {
      stats = l || [];
      var z = zones.corps;
      vider(z);
      if (!stats.length) { z.appendChild(el('p', 'tr-vide', txt('aucun_venue'))); return; }
      var passes = stats.filter(function (s) { return s.passe && s.inscrits > 0; });
      var ins = passes.reduce(function (a, s) { return a + s.inscrits; }, 0);
      var ven = passes.reduce(function (a, s) { return a + s.venus; }, 0);
      var att = stats.filter(function (s) { return !s.passe; }).reduce(function (a, s) { return a + (s.attente || 0); }, 0);
      var ch = el('div', 'tr-chiffres');
      [[txt('v_taux'), ins ? Math.round(100 * ven / ins) + ' %' : '–', 'tr-c-plus'], [txt('v_inscrits'), String(stats.reduce(function (a, s) { return a + s.inscrits; }, 0)), 'tr-c-solde'], [txt('v_attente'), String(att), '']].forEach(function (c) {
        var d = el('div', 'tr-chiffre ' + c[2]);
        d.appendChild(el('span', 'tr-chiffre-l', c[0]));
        d.appendChild(el('b', '', c[1]));
        ch.appendChild(d);
      });
      z.appendChild(ch);
      var ul = el('ul', 'tr-ops');
      stats.forEach(function (s) {
        var taux = s.inscrits ? Math.round(100 * s.venus / s.inscrits) : 0;
        var li = el('li', 'tr-op bu-venue ' + (!s.passe ? 'bu-venue-avenir' : taux >= 75 ? 'bu-venue-bien' : taux >= 50 ? 'bu-venue-moyen' : 'bu-venue-bas'));
        var g = el('div', 'tr-op-g');
        g.appendChild(el('span', 'tr-op-lib', s.titre));
        var meta = [dateTxt(s.debut), s.places && s.places < 5000 ? s.inscrits + ' / ' + s.places : String(s.inscrits)];
        if (s.attente) meta.push(txt('v_attente_n').replace('%n', s.attente));
        g.appendChild(el('span', 'tr-op-meta', meta.join(' · ')));
        if (s.passe) {
          var barre = el('span', 'bu-barre'); var plein = el('span', 'bu-barre-plein');
          plein.style.width = taux + '%';
          barre.appendChild(plein); g.appendChild(barre);
        }
        li.appendChild(g);
        li.appendChild(el('span', 'tr-op-m', s.passe ? taux + ' %' : txt('v_a_venir')));
        if (s.passe) li.setAttribute('title', txt('v_ligne').replace('%v', s.venus).replace('%i', s.inscrits));
        ul.appendChild(li);
      });
      z.appendChild(ul);
      z.appendChild(el('p', 'tr-petit', txt('v_aide')));
    });
  };

  /* ---------- 6. Passation en un clic ---------- */
  var afficherPassation = function () {
    var z = zones.corps;
    vider(z);
    // Dossier : tout le monde dans l'équipe peut l'imprimer.
    var pd = el('div', 'tr-form bu-form bu-dossier-boite');
    pd.appendChild(el('p', 'tr-op-lib', txt('pa_dossier')));
    pd.appendChild(el('p', 'tr-petit', txt('pa_dossier_aide')));
    var pp = el('p', 'tr-actions');
    var bD = bouton('btn small pi pi-telecharger', txt('pa_dossier_btn'));
    bD.addEventListener('click', function () { bD.disabled = true; dossier().then(function () { bD.disabled = false; }).catch(function () { bD.disabled = false; }); });
    pp.appendChild(bD);
    pd.appendChild(pp);
    if (!admin) {
      z.appendChild(pd);
      z.appendChild(el('p', 'tr-vide', txt('pa_admin')));
      return Promise.resolve();
    }
    var f = el('form', 'tr-form bu-form bu-passation');
    f.noValidate = true;
    f.appendChild(el('p', 'tr-op-lib', txt('s_passation')));
    f.appendChild(el('p', 'tr-petit', txt('pa_aide')));
    var iM = entree('email', { maxLength: 160, required: true, autocomplete: 'off', placeholder: 'prenom.nom@estp.fr' });
    var sT = choix((T.pa_roles || []).map(function (r) { return [r, r]; }), (T.pa_roles || [])[0]);
    var gr = el('div', 'tr-grille');
    gr.appendChild(champ(txt('pa_mail'), iM, 'tr-large'));
    gr.appendChild(champ(txt('pa_role'), sT));
    f.appendChild(gr);
    var lr = el('label', 'bu-coche-l');
    var cR = entree('checkbox', { checked: true });
    lr.appendChild(cR);
    lr.appendChild(el('span', '', txt('pa_rester')));
    f.appendChild(lr);
    var pa = el('p', 'tr-actions');
    var bP = el('button', 'btn primary small pi pi-cle', txt('pa_go')); bP.type = 'submit';
    pa.appendChild(bP);
    f.appendChild(pa);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var mail = iM.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { iM.focus(); return; }
      if (bP.getAttribute('data-ok') !== '1') { bP.setAttribute('data-ok', '1'); message(f, txt('pa_sur'), 'erreur'); return; }
      bP.disabled = true;
      rpc('asso_passation', { p_asso: asso, p_email: mail, p_titre: sT.value, p_ancien: txt('pa_ancien'), p_rester: cR.checked }).then(function (r) {
        if (r === 'inconnu' || r === 'moi') { bP.disabled = false; bP.removeAttribute('data-ok'); message(f, txt('pa_' + r), 'erreur'); return; }
        message(f, txt('pa_ok'), 'ok');
        if (!DEMO) setTimeout(function () { window.location.reload(); }, 2500);
      }).catch(function (err) { bP.disabled = false; bP.removeAttribute('data-ok'); message(f, erreurTxt(err), 'erreur'); });
    });
    z.appendChild(f);
    z.appendChild(pd);
    return Promise.resolve();
  };

  // Dossier de passation à imprimer (PDF) : équipe, tâches en cours, sponsors, venue.
  var dossier = function () {
    return Promise.all([
      api('/rest/v1/assos_taches?select=titre,responsable,echeance,evenement_id&asso_id=eq.' + encodeURIComponent(asso) + '&fait=eq.false&order=echeance.asc.nullslast').catch(function () { return []; }),
      api('/rest/v1/assos_sponsors?select=nom,contact,montant,statut,contrepartie&asso_id=eq.' + encodeURIComponent(asso) + '&order=cree_le.desc').catch(function () { return []; }),
      rpc('asso_stats_venue', { p_asso: asso }).catch(function () { return []; })
    ]).then(function (r) {
      var vieux = document.getElementById('tr-rapport'); if (vieux) vieux.remove();
      var d = el('div', 'tr-rapport'); d.id = 'tr-rapport';
      d.appendChild(el('h1', '', txt('dossier_titre').replace('%a', assoNom)));
      var tableau = function (titre, entetes, lignes) {
        d.appendChild(el('h2', '', titre));
        if (!lignes.length) { d.appendChild(el('p', '', '–')); return; }
        var t = el('table'); var h = el('tr');
        entetes.forEach(function (x) { h.appendChild(el('th', '', x)); }); t.appendChild(h);
        lignes.forEach(function (l) { var tr = el('tr'); l.forEach(function (x) { tr.appendChild(el('td', '', x == null ? '' : String(x))); }); t.appendChild(tr); });
        d.appendChild(t);
      };
      tableau(txt('equipe'), [txt('nom'), txt('t_role')], equipe.map(function (m) { return [m.nom, m.titre || '']; }));
      tableau(txt('taches_ouvertes'), [txt('t_titre'), txt('t_resp'), txt('t_echeance'), txt('evt')], (r[0] || []).map(function (t) {
        return [t.titre, nomDe(t.responsable), t.echeance ? dateTxt(t.echeance) : '', t.evenement_id && evtDe(t.evenement_id) ? evtDe(t.evenement_id).titre : ''];
      }));
      tableau(txt('s_sponsors'), [txt('sp_nom'), txt('sp_contact'), txt('sp_montant'), txt('sp_statut'), txt('sp_contre')], (r[1] || []).map(function (s) {
        return [s.nom, s.contact, s.montant ? eur(s.montant) : '', statutTxt(s.statut), s.contrepartie];
      }));
      tableau(txt('s_venue'), [txt('evt'), txt('v_inscrits'), txt('v_venus'), txt('v_taux')], (r[2] || []).filter(function (s) { return s.passe; }).map(function (s) {
        return [s.titre + ' (' + dateTxt(s.debut) + ')', s.inscrits, s.venus, s.inscrits ? Math.round(100 * s.venus / s.inscrits) + ' %' : ''];
      }));
      d.appendChild(el('p', 'tr-rapport-pied', txt('genere').replace('%d', new Date().toLocaleDateString(LANGUE))));
      document.body.appendChild(d);
      document.documentElement.classList.add('tr-impression');
      var fin = function () { document.documentElement.classList.remove('tr-impression'); d.remove(); window.removeEventListener('afterprint', fin); };
      window.addEventListener('afterprint', fin);
      window.print();
    });
  };

  /* ---------- Ouverture de l'onglet ---------- */
  document.addEventListener('ae-bureau', function (e) {
    var d = e.detail || {};
    if (!d.asso || (!session() && !DEMO)) return;
    if (d.asso !== asso || !zones.corps || d.section) {
      asso = d.asso; evtChoisi = '';
      if (d.section) section = d.section;
      else if (section === 'materiel' || section === 'declaration') section = 'taches';
      construire();
    }
    assoNom = d.nom || '';
    admin = !!(d.admin || DEMO);
    tresorier = !!(d.admin || d.tresorier || DEMO);
    vider(zones.corps);
    zones.corps.appendChild(el('p', 'tr-vide', '…'));
    chargerBase().then(afficher).catch(function (err) { vider(zones.corps); zones.corps.appendChild(el('p', 'tr-vide', erreurTxt(err))); });
  });
  // Démo : ce script est chargé après assos-espace.js, il lance donc la démo lui-même.
  if (DEMO) { var tt = document.getElementById('ae-g-titre'); if (tt) tt.textContent = txt('demo_titre'); }
  if (DEMO) document.dispatchEvent(new CustomEvent('ae-bureau', { detail: { asso: 'demo', admin: true, nom: racine.getAttribute('data-nom') || 'Demo' } }));
})();
