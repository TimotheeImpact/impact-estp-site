/* Trésorerie des assos (Timo, 22 déc. 2026) : onglet « Trésorerie » de /assos/gerer/.
   Livre de caisse, ventes de billets par carte comptées seules, budget d'un évènement, notes de frais, export Excel et PDF.
   Base : supabase/42-tresorerie.sql. Réservé à l'équipe de l'asso. Impact ne touche jamais l'argent.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent.
   assets/js/assos-espace.js envoie l'évènement « ae-tresor » (asso choisie) quand l'onglet s'ouvre. */
(function () {
  'use strict';
  var racine = document.getElementById('tr');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('tr-textes').textContent) || {}; } catch (e) { T = {}; }
  if (!cfg.url || !cfg.cle) return;
  var DEMO = /(?:^|[?&])demo=tresorerie(?:&|$)/.test(window.location.search);
  var LANGUE = document.documentElement.lang || 'fr';
  var PC = Number(racine.getAttribute('data-pc'));
  if (!(PC >= 0)) PC = 3;
  var CATS = ['cotisations', 'subvention', 'sponsor', 'billetterie', 'ventes', 'achats', 'nourriture', 'transport', 'location', 'communication', 'remboursement', 'banque', 'autre'];
  var txt = function (k) { return T[k] || k; };
  var cat = function (k) { return (T.cats || {})[k] || k; };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var eur = function (c) { return (c / 100).toLocaleString(LANGUE, { style: 'currency', currency: 'EUR' }); };
  var dateTxt = function (d) { try { return new Date(d + (String(d).length === 10 ? 'T12:00:00' : '')).toLocaleDateString(LANGUE, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return d; } };
  var aujourdhui = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var centimes = function (v) { var n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) : 0; };
  // Frais d'un billet payé par carte, comme la fonction paiements et le simulateur (en centimes).
  var frais = function (m) { return Math.round(m * 0.015 + 25) + Math.max(0, Math.min(Math.round(m * PC / 100), Math.floor(m / 2))); };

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
      var corps = o.body === undefined ? undefined : (o.type ? o.body : JSON.stringify(o.body));
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: corps });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; throw err; }
        return d;
      });
    });
  };
  /* ---------- Démo (/assos/gerer/?demo=tresorerie) : données fictives en mémoire, rien n'est envoyé ----------
     Timo, 22 déc. : un lien pour montrer l'outil (ex. au trésorier du BLOC) sans compte. */
  if (DEMO) {
    var J = function (n) { var d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    var D = {
      moi: 'demo-moi',
      evts: [{ id: 'e1', titre: 'Gala de printemps', debut: J(-80) + 'T19:00:00Z' }, { id: 'e2', titre: 'Soirée jeux', debut: J(38) + 'T19:00:00Z' }],
      lignes: [
        { id: 'l1', date_op: J(6), libelle: 'Sponsor : PME du BTP', montant: 80000, categorie: 'sponsor', evenement_id: 'e1', cree_par: 'demo-moi' },
        { id: 'l2', date_op: J(38), libelle: 'Pizzas et boissons', montant: -21450, categorie: 'nourriture', evenement_id: 'e2', cree_par: 'demo-moi' },
        { id: 'l3', date_op: J(42), libelle: 'Location de la salle', montant: -32000, categorie: 'location', evenement_id: 'e2', justificatif: 'demo/facture.jpg', cree_par: 'demo-moi' },
        { id: 'l4', date_op: J(60), libelle: 'Affiches et flyers', montant: -8900, categorie: 'communication', evenement_id: null, cree_par: 'demo-moi' },
        { id: 'l5', date_op: J(75), libelle: 'Subvention de l\'école', montant: 150000, categorie: 'subvention', evenement_id: null, cree_par: 'demo-moi' }],
      billets: [{ evenement_id: 'e2', titre: 'Soirée jeux', debut: J(38) + 'T19:00:00Z', n: 62, brut: 31000 }],
      notes: [
        { id: 'n1', demandeur: 'demo-2', demandeur_nom: 'Léa', date_achat: J(3), libelle: 'Courses pour le gala', montant: 4790, evenement_id: 'e1', statut: 'attente', cree_le: J(3) },
        { id: 'n2', demandeur: 'demo-3', demandeur_nom: 'Hugo', date_achat: J(39), libelle: 'Dés et cartes', montant: 1990, evenement_id: 'e2', statut: 'remboursee', cree_le: J(39) }],
      budgets: { e1: [{ id: 'b1', libelle: 'Location de la salle', montant: -120000 }, { id: 'b2', libelle: 'Traiteur', montant: -90000 }, { id: 'b3', libelle: 'Billets (200 × 25 €)', montant: 500000 }], e2: [{ id: 'b4', libelle: 'Salle', montant: -30000 }, { id: 'b5', libelle: 'Billets (60 × 5 €)', montant: 30000 }] }
    };
    var nId = 0;
    api = function (chemin, o) {
      o = o || {};
      var m = o.method || 'GET', b = o.body || {};
      var id = (/[?&]id=eq\.([\w-]+)/.exec(chemin) || [])[1];
      var evt = (/evenement_id=eq\.([\w-]+)/.exec(chemin) || [])[1];
      var r = null;
      if (/^\/rest\/v1\/rpc\/tresor_billets/.test(chemin)) r = D.billets;
      else if (/^\/rest\/v1\/rpc\/tresor_note_statut/.test(chemin)) {
        D.notes.forEach(function (n) {
          if (n.id !== b.p_note) return;
          n.statut = b.p_statut;
          if (b.p_statut === 'remboursee') D.lignes.unshift({ id: 'x' + (++nId), date_op: J(0), libelle: 'Note de frais : ' + n.libelle + ' (' + n.demandeur_nom + ')', montant: -n.montant, categorie: 'remboursement', evenement_id: n.evenement_id, note_id: n.id, cree_par: D.moi });
        });
      } else if (/^\/rest\/v1\/tresor_lignes/.test(chemin)) {
        if (m === 'POST') D.lignes.unshift(Object.assign({ id: 'x' + (++nId) }, b));
        else if (m === 'DELETE') D.lignes = D.lignes.filter(function (x) { return x.id !== id; });
        else r = D.lignes.slice().sort(function (a, c) { return a.date_op < c.date_op ? 1 : -1; });
      } else if (/^\/rest\/v1\/tresor_notes/.test(chemin)) {
        if (m === 'POST') D.notes.unshift(Object.assign({ id: 'x' + (++nId), statut: 'attente', cree_le: J(0) }, b));
        else if (m === 'DELETE') D.notes = D.notes.filter(function (x) { return x.id !== id; });
        else r = D.notes;
      } else if (/^\/rest\/v1\/tresor_budgets/.test(chemin)) {
        var cle = evt || b.evenement_id;
        D.budgets[cle] = D.budgets[cle] || [];
        if (m === 'POST') D.budgets[cle].push(Object.assign({ id: 'x' + (++nId) }, b));
        else if (m === 'DELETE') Object.keys(D.budgets).forEach(function (k) { D.budgets[k] = D.budgets[k].filter(function (x) { return x.id !== id; }); });
        else r = D.budgets[cle];
      } else if (/^\/rest\/v1\/assos_evenements/.test(chemin)) r = D.evts;
      else if (/^\/storage\//.test(chemin)) return Promise.reject(new Error('demo'));
      return new Promise(function (ok) { setTimeout(function () { ok(r); }, 120); });
    };
  }
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };
  var moi = function () { if (DEMO) return 'demo-moi'; var s = session(); return s ? s.user.id : null; };
  var monNom = function () {
    var s = session(), m = (s && s.user && s.user.user_metadata) || {};
    return String(m.prenom || m.full_name || m.name || '').slice(0, 80) || null;
  };

  /* ---------- État ---------- */
  var asso = null, assoNom = '', peut = false;
  var lignes = [], billets = [], notes = [], evts = [], budgets = [];
  var debutExo = function (annee) { return annee + '-09-01'; };
  var finExo = function (annee) { return (annee + 1) + '-08-31'; };
  var exoCourant = function () { var d = new Date(); return d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1; };
  var exo = exoCourant();
  var dansExo = function (d) { if (exo === 'tout') return true; var j = String(d).slice(0, 10); return j >= debutExo(exo) && j <= finExo(exo); };
  var exoTxt = function () { return exo === 'tout' ? txt('tout') : exo + '-' + (exo + 1); };
  var nomEvt = function (id) { var e = evts.filter(function (x) { return x.id === id; })[0]; return e ? e.titre : ''; };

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
  var choixEvt = function (vide) {
    var s = el('select');
    var o0 = el('option', '', vide || txt('aucun_evt')); o0.value = ''; s.appendChild(o0);
    evts.forEach(function (e) { var o = el('option', '', e.titre + ' · ' + dateTxt(String(e.debut).slice(0, 10))); o.value = e.id; s.appendChild(o); });
    return s;
  };

  /* ---------- Justificatifs (photo réduite ou PDF, seau privé « tresorerie ») ---------- */
  var preparer = function (f) {
    if (!f) return Promise.resolve(null);
    if (f.type === 'application/pdf') return Promise.resolve(f.size <= 5242880 ? { blob: f, ext: 'pdf', type: 'application/pdf' } : null);
    if (!window.createImageBitmap) return Promise.resolve(null);
    return createImageBitmap(f).then(function (img) {
      var r = Math.min(1, 1600 / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      var ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.82); });
    }).then(function (b) { return b ? { blob: b, ext: 'jpg', type: 'image/jpeg' } : null; });
  };
  var deposer = function (f) {
    if (DEMO) return Promise.resolve(null);
    return preparer(f).then(function (p) {
      if (!p) return null;
      var chemin = asso + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + p.ext;
      return api('/storage/v1/object/tresorerie/' + chemin, { method: 'POST', body: p.blob, type: p.type }).then(function () { return chemin; });
    });
  };
  var SUPA = { 'https://unongkmijrgveiwumrmt.supabase.co': 'https://unongkmijrgveiwumrmt.supabase.co' };
  var voirJustif = function (chemin) {
    // Lien signé de 5 minutes ; le chemin vient de la base, découpé et réencodé morceau par morceau.
    var propre = String(chemin).split('/').filter(function (x) { return /^[\w.-]+$/.test(x); }).map(encodeURIComponent).join('/');
    if (!propre || DEMO) return;
    var fen = window.open('', '_blank');
    api('/storage/v1/object/sign/tresorerie/' + propre, { method: 'POST', body: { expiresIn: 300 } }).then(function (d) {
      var u = d && (d.signedURL || d.signedUrl);
      if (!u || !/^\/object\/sign\/tresorerie\/[\w./%-]+\?token=[\w.-]+$/.test(u)) throw new Error('lien');
      // Adresse du stockage prise dans une liste fixe (pas construite à partir du texte de la page, CodeQL).
      var base = SUPA[cfg.url];
      if (!base) throw new Error('base');
      if (fen) { fen.opener = null; fen.location.href = base + '/storage/v1' + u; } else window.location.href = base + '/storage/v1' + u;
    }).catch(function () { if (fen) fen.close(); });
  };
  var boutonJustif = function (chemin) {
    var b = el('button', 'tr-lien pi pi-oeil', txt('voir_justif')); b.type = 'button';
    b.addEventListener('click', function () { voirJustif(chemin); });
    return b;
  };

  /* ---------- Chargement ---------- */
  var zones = {};
  var construire = function () {
    vider(racine);
    var tete = el('div', 'tr-tete');
    var exoSel = el('select', 'tr-exo');
    exoSel.setAttribute('aria-label', txt('exercice'));
    var a0 = exoCourant();
    [a0, a0 - 1, a0 - 2].forEach(function (a) { var o = el('option', '', txt('exercice') + ' ' + a + '-' + (a + 1)); o.value = String(a); exoSel.appendChild(o); });
    var ot = el('option', '', txt('tout')); ot.value = 'tout'; exoSel.appendChild(ot);
    exoSel.value = String(exo);
    exoSel.addEventListener('change', function () { exo = exoSel.value === 'tout' ? 'tout' : Number(exoSel.value); afficherLivre(); });
    tete.appendChild(exoSel);
    racine.appendChild(tete);
    var act = el('p', 'tr-actions');
    var bE = el('button', 'btn primary small pi pi-plus', txt('entree')); bE.type = 'button';
    var bS = el('button', 'btn small tr-btn-sortie', '− ' + txt('sortie')); bS.type = 'button';
    bE.addEventListener('click', function () { formLigne(1); });
    bS.addEventListener('click', function () { formLigne(-1); });
    act.appendChild(bE); act.appendChild(bS);
    var bI = el('button', 'btn small pi pi-telecharger', txt('im_bouton')); bI.type = 'button';
    bI.addEventListener('click', formReleve);
    if (window.impactReleve) act.appendChild(bI);
    // Entrée / Sortie en haut à droite (Timo, 22 déc.) ; seulement pour l'admin et le trésorier.
    if (peut) tete.appendChild(act);
    zones.chiffres = el('div', 'tr-chiffres'); racine.appendChild(zones.chiffres);
    zones.form = el('div', 'tr-form-zone'); racine.appendChild(zones.form);
    zones.livre = el('div', 'tr-bloc'); racine.appendChild(zones.livre);
    zones.budget = el('details', 'tr-bloc tr-pli'); racine.appendChild(zones.budget);
    zones.notes = el('details', 'tr-bloc tr-pli'); racine.appendChild(zones.notes);
    zones.export = el('details', 'tr-bloc tr-pli'); racine.appendChild(zones.export);
    racine.appendChild(el('p', 'tr-note-impact', txt('note_impact')));
  };

  var charger = function () {
    var id = asso;
    return Promise.all([
      api('/rest/v1/tresor_lignes?select=id,date_op,libelle,montant,categorie,evenement_id,justificatif,note_id,cree_par,import_ref&asso_id=eq.' + encodeURIComponent(id) + '&order=date_op.desc,cree_le.desc&limit=2000'),
      rpc('tresor_billets', { p_asso: id }).catch(function () { return []; }),
      api('/rest/v1/tresor_notes?select=id,demandeur,demandeur_nom,date_achat,libelle,montant,evenement_id,justificatif,statut,cree_le&asso_id=eq.' + encodeURIComponent(id) + '&order=cree_le.desc&limit=200'),
      api('/rest/v1/assos_evenements?select=id,titre,debut&asso_id=eq.' + encodeURIComponent(id) + '&statut=neq.retire&order=debut.desc&limit=80').catch(function () { return []; })
    ]).then(function (r) {
      if (id !== asso) return;
      lignes = r[0] || []; billets = r[1] || []; notes = r[2] || []; evts = r[3] || [];
      afficherLivre(); afficherBudget(); afficherNotes(); afficherExport();
    });
  };

  // Toutes les opérations de l'exercice : lignes du livre + billets par carte (vente et frais), du plus récent au plus ancien.
  var operations = function () {
    var ops = lignes.filter(function (l) { return dansExo(l.date_op); }).map(function (l) {
      return { date: l.date_op, libelle: l.libelle, montant: l.montant, categorie: l.categorie, evt: l.evenement_id, justif: l.justificatif, id: l.id, note: l.note_id };
    });
    billets.forEach(function (b) {
      var j = String(b.debut).slice(0, 10);
      if (!dansExo(j) || !b.brut) return;
      var f = 0;
      // Frais estimés billet par billet au prix moyen (les billets d'un évènement ont le même prix).
      var prix = Math.round(Number(b.brut) / Math.max(1, b.n));
      f = frais(prix) * b.n;
      ops.push({ date: j, libelle: txt('billets_ligne').replace('%t', b.titre).replace('%n', b.n), montant: Number(b.brut), categorie: 'billetterie', evt: b.evenement_id, auto: true });
      ops.push({ date: j, libelle: txt('frais_ligne').replace('%t', b.titre), montant: -f, categorie: 'banque', evt: b.evenement_id, auto: true });
    });
    ops.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    return ops;
  };

  var afficherLivre = function () {
    var ops = operations();
    var ent = 0, sor = 0;
    ops.forEach(function (o) { if (o.montant > 0) ent += o.montant; else sor += -o.montant; });
    vider(zones.chiffres);
    [['solde', ent - sor, 'tr-c-solde'], ['entrees', ent, 'tr-c-plus'], ['sorties', sor, 'tr-c-moins']].forEach(function (c) {
      var d = el('div', 'tr-chiffre ' + c[2]);
      d.appendChild(el('span', 'tr-chiffre-l', txt(c[0])));
      d.appendChild(el('b', '', eur(c[1])));
      zones.chiffres.appendChild(d);
    });
    var attente = notes.filter(function (n) { return n.statut === 'validee' || n.statut === 'attente'; }).reduce(function (s, n) { return s + n.montant; }, 0);
    if (attente) zones.chiffres.appendChild(el('p', 'tr-petit', txt('a_rembourser').replace('%m', eur(attente))));
    vider(zones.livre);
    zones.livre.appendChild(el('h3', 'tr-h3', txt('operations')));
    if (!ops.length) { zones.livre.appendChild(el('p', 'tr-vide', txt('vide'))); return; }
    var ul = el('ul', 'tr-ops');
    ops.forEach(function (o) {
      var li = el('li', 'tr-op ' + (o.montant > 0 ? 'tr-op-plus' : 'tr-op-moins'));
      var g = el('div', 'tr-op-g');
      g.appendChild(el('span', 'tr-op-lib', o.libelle));
      var meta = dateTxt(o.date) + ' · ' + cat(o.categorie) + (o.evt && nomEvt(o.evt) && !o.auto ? ' · ' + nomEvt(o.evt) : '');
      g.appendChild(el('span', 'tr-op-meta', meta));
      var outils = el('span', 'tr-op-outils');
      if (o.auto) outils.appendChild(el('span', 'tr-tag', txt('auto')));
      if (o.justif) outils.appendChild(boutonJustif(o.justif));
      if (o.id && !o.note && peut) {
        var x = el('button', 'tr-lien tr-retirer pi pi-corbeille', txt('retirer')); x.type = 'button';
        x.addEventListener('click', function () {
          if (!window.confirm(txt('retirer_ok'))) return;
          api('/rest/v1/tresor_lignes?id=eq.' + encodeURIComponent(o.id), { method: 'DELETE' }).then(charger).catch(function () { message(zones.livre, txt('erreur'), 'erreur'); });
        });
        outils.appendChild(x);
      }
      if (outils.firstChild) g.appendChild(outils);
      li.appendChild(g);
      li.appendChild(el('b', 'tr-op-m', (o.montant > 0 ? '+' : '−') + ' ' + eur(Math.abs(o.montant))));
      ul.appendChild(li);
    });
    zones.livre.appendChild(ul);
  };

  /* ---------- Ajouter une entrée ou une sortie ---------- */
  var formLigne = function (sens) {
    vider(zones.form);
    var f = el('form', 'tr-form ' + (sens > 0 ? 'tr-form-plus' : 'tr-form-moins'));
    f.noValidate = true;
    f.appendChild(el('h3', 'tr-h3', sens > 0 ? txt('entree') : txt('sortie')));
    var lib = entree('text', { maxLength: 160, required: true, placeholder: txt(sens > 0 ? 'entree_ex' : 'sortie_ex') });
    var mt = entree('text', { inputMode: 'decimal', required: true, placeholder: '0,00' });
    var dt = entree('date', { value: aujourdhui(), required: true });
    var ct = el('select');
    CATS.forEach(function (k) { var o = el('option', '', cat(k)); o.value = k; ct.appendChild(o); });
    ct.value = sens > 0 ? 'cotisations' : 'achats';
    var ev = choixEvt();
    var fi = entree('file', { accept: 'image/*,application/pdf' });
    var g = el('div', 'tr-grille');
    [champ(txt('libelle'), lib, 'tr-large'), champ(txt('montant'), mt), champ(txt('date'), dt), champ(txt('categorie'), ct), champ(txt('evenement'), ev),
      champ(txt('justificatif'), fi, 'tr-large')].forEach(function (c) { g.appendChild(c); });
    f.appendChild(g);
    var bas = el('p', 'tr-actions');
    var an = el('button', 'btn small pi pi-annuler', txt('annuler')); an.type = 'button';
    an.addEventListener('click', function () { vider(zones.form); });
    var ok = el('button', 'btn primary small pi pi-valider', txt('enregistrer')); ok.type = 'submit';
    bas.appendChild(an); bas.appendChild(ok);
    f.appendChild(bas);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = centimes(mt.value);
      if (!lib.value.trim()) { lib.focus(); return; }
      if (!(m > 0)) { mt.focus(); return; }
      ok.disabled = true;
      deposer(fi.files && fi.files[0]).then(function (chemin) {
        return api('/rest/v1/tresor_lignes', {
          method: 'POST', prefer: 'return=minimal',
          body: { asso_id: asso, date_op: dt.value || aujourdhui(), libelle: lib.value.trim().slice(0, 160), montant: sens * m, categorie: ct.value, evenement_id: ev.value || null, justificatif: chemin, cree_par: moi() }
        });
      }).then(function () { vider(zones.form); return charger(); }).catch(function () { ok.disabled = false; message(f, txt('erreur'), 'erreur'); });
    });
    zones.form.appendChild(f);
    lib.focus();
  };

  /* ---------- Importer le relevé de la banque (assets/js/releve.js) ----------
     Le fichier est lu dans le navigateur, jamais envoyé. Seules les opérations cochées entrent dans le livre, une seule fois (import_ref). */
  var formReleve = function () {
    vider(zones.form);
    var f = el('form', 'tr-form tr-releve');
    f.noValidate = true;
    f.appendChild(el('h3', 'tr-h3', txt('im_titre')));
    f.appendChild(el('p', 'tr-petit', txt('im_aide')));
    var fi = entree('file', { accept: '.csv,.ofx,.txt,text/csv' });
    f.appendChild(champ(txt('im_fichier'), fi, 'tr-large'));
    var corps = el('div', 'tr-releve-corps'); f.appendChild(corps);
    var bas = el('p', 'tr-actions');
    var an = el('button', 'btn small pi pi-annuler', txt('annuler')); an.type = 'button';
    an.addEventListener('click', function () { vider(zones.form); });
    var ok = el('button', 'btn primary small pi pi-valider', txt('im_ajouter').replace('%n', 0)); ok.type = 'submit'; ok.disabled = true;
    bas.appendChild(an); bas.appendChild(ok); f.appendChild(bas);
    var rangs = [];
    var maj = function () {
      var n = rangs.filter(function (r) { return r.c.checked; }).length;
      ok.textContent = n === 1 ? txt('im_ajouter1') : txt('im_ajouter').replace('%n', n);
      ok.disabled = !n;
    };
    var jours = function (a, b) { return Math.abs(new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 86400000; };
    var montrer = function (ops) {
      vider(corps); rangs = [];
      message(f, '');
      if (!ops.length) { message(f, txt('im_illisible'), 'erreur'); maj(); return; }
      var connus = {};
      lignes.forEach(function (l) { if (l.import_ref) connus[l.import_ref] = 1; });
      var neuves = ops.filter(function (o) { return !connus[o.ref]; }).slice(0, 500);
      var deja = ops.length - ops.filter(function (o) { return !connus[o.ref]; }).length;
      if (deja) corps.appendChild(el('p', 'tr-petit', deja === 1 ? txt('im_deja1') : txt('im_deja').replace('%n', deja)));
      if (!neuves.length) { maj(); return; }
      // Une opération saisie à la main ressemble à celle-ci (même montant, 5 jours d'écart) : décochée d'office, comme les virements Stripe déjà comptés avec les billets.
      var libres = lignes.filter(function (l) { return !l.import_ref; });
      var ul = el('ul', 'tr-ops');
      neuves.forEach(function (o) {
        var k = -1;
        libres.some(function (l, i) { if (l.montant === o.montant && jours(l.date_op, o.date) <= 5) { k = i; return true; } return false; });
        if (k >= 0) libres.splice(k, 1);
        var billet = !!billets.length && o.montant > 0 && /stripe/i.test(o.libelle);
        var li = el('li', 'tr-op tr-releve-op ' + (o.montant > 0 ? 'tr-op-plus' : 'tr-op-moins'));
        var c = entree('checkbox', { checked: k < 0 && !billet });
        c.className = 'bu-coche';
        c.setAttribute('aria-label', o.libelle);
        c.addEventListener('change', maj);
        var g = el('div', 'tr-op-g');
        g.appendChild(el('span', 'tr-op-lib', o.libelle));
        g.appendChild(el('span', 'tr-op-meta', dateTxt(o.date) + (k >= 0 ? ' · ' + txt('im_doublon') : billet ? ' · ' + txt('im_billets') : '')));
        var s = el('select', 'tr-releve-cat');
        s.setAttribute('aria-label', txt('categorie'));
        CATS.forEach(function (x) { var op = el('option', '', cat(x)); op.value = x; s.appendChild(op); });
        s.value = o.categorie;
        li.appendChild(c); li.appendChild(g);
        li.appendChild(el('b', 'tr-op-m', (o.montant > 0 ? '+' : '−') + ' ' + eur(Math.abs(o.montant))));
        li.appendChild(s);
        ul.appendChild(li);
        rangs.push({ o: o, c: c, s: s });
      });
      corps.appendChild(ul);
      maj();
    };
    fi.addEventListener('change', function () {
      var x = fi.files && fi.files[0];
      if (!x) return;
      if (x.size > 5242880) { message(f, txt('im_illisible'), 'erreur'); return; }
      x.arrayBuffer().then(function (b) { montrer(window.impactReleve.lire(window.impactReleve.decoder(b))); }).catch(function () { message(f, txt('im_illisible'), 'erreur'); });
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var corpsReq = rangs.filter(function (r) { return r.c.checked; }).map(function (r) {
        return { asso_id: asso, date_op: r.o.date, libelle: r.o.libelle, montant: r.o.montant, categorie: r.s.value, import_ref: r.o.ref, cree_par: moi() };
      });
      if (!corpsReq.length) return;
      ok.disabled = true;
      var envoi = DEMO ? corpsReq.reduce(function (p, l) { return p.then(function () { return api('/rest/v1/tresor_lignes', { method: 'POST', body: l }); }); }, Promise.resolve())
        : api('/rest/v1/tresor_lignes?on_conflict=asso_id,import_ref', { method: 'POST', prefer: 'return=minimal,resolution=ignore-duplicates', body: corpsReq });
      envoi.then(function () { vider(zones.form); return charger(); }).catch(function () { ok.disabled = false; message(f, txt('erreur'), 'erreur'); });
    });
    zones.form.appendChild(f);
  };

  /* ---------- Budget d'un évènement ---------- */
  var evtBudget = '';
  var afficherBudget = function () {
    var z = zones.budget;
    var ouvert = z.open;
    vider(z);
    var s = el('summary', 'pi pi-tableau', txt('budget_titre'));
    z.appendChild(s);
    z.open = ouvert;
    if (!evts.length) { z.appendChild(el('p', 'tr-vide', txt('budget_aucun'))); return; }
    var sel = choixEvt(txt('budget_choisir'));
    sel.value = evtBudget;
    sel.addEventListener('change', function () { evtBudget = sel.value; afficherBudget(); });
    z.appendChild(champ(txt('evenement_seul'), sel, 'tr-large'));
    if (!evtBudget) return;
    var corps = el('div', 'tr-budget');
    z.appendChild(corps);
    api('/rest/v1/tresor_budgets?select=id,libelle,montant&evenement_id=eq.' + encodeURIComponent(evtBudget) + '&order=cree_le.asc').then(function (l) {
      budgets = l || [];
      var reel = lignes.filter(function (x) { return x.evenement_id === evtBudget; }).map(function (x) { return { libelle: x.libelle, montant: x.montant }; });
      billets.filter(function (b) { return b.evenement_id === evtBudget && b.brut; }).forEach(function (b) {
        var prix = Math.round(Number(b.brut) / Math.max(1, b.n));
        reel.push({ libelle: txt('billets_court').replace('%n', b.n), montant: Number(b.brut) });
        reel.push({ libelle: txt('frais_court'), montant: -frais(prix) * b.n });
      });
      var somme = function (arr) { return arr.reduce(function (a, x) { return a + x.montant; }, 0); };
      var cols = el('div', 'tr-budget-cols');
      [[txt('budget_prevu'), budgets, true], [txt('budget_reel'), reel, false]].forEach(function (c) {
        var col = el('div', 'tr-budget-col');
        col.appendChild(el('h4', 'tr-h4', c[0]));
        var ul = el('ul', 'tr-ops tr-ops-mini');
        c[1].forEach(function (x) {
          var li = el('li', 'tr-op ' + (x.montant > 0 ? 'tr-op-plus' : 'tr-op-moins'));
          var g = el('div', 'tr-op-g'); g.appendChild(el('span', 'tr-op-lib', x.libelle));
          if (c[2] && x.id && peut) {
            var r = el('button', 'tr-lien tr-retirer', txt('retirer')); r.type = 'button';
            r.addEventListener('click', function () { api('/rest/v1/tresor_budgets?id=eq.' + encodeURIComponent(x.id), { method: 'DELETE' }).then(afficherBudget).catch(function () { /* rien */ }); });
            g.appendChild(r);
          }
          li.appendChild(g);
          li.appendChild(el('b', 'tr-op-m', (x.montant > 0 ? '+' : '−') + ' ' + eur(Math.abs(x.montant))));
          ul.appendChild(li);
        });
        if (!c[1].length) ul.appendChild(el('li', 'tr-vide', '—'));
        col.appendChild(ul);
        var res = somme(c[1]);
        col.appendChild(el('p', 'tr-resultat ' + (res >= 0 ? 'tr-c-plus' : 'tr-c-moins'), (res >= 0 ? txt('benefice') : txt('perte')) + ' : ' + eur(Math.abs(res))));
        cols.appendChild(col);
      });
      corps.appendChild(cols);
      // Ajouter une ligne prévue
      if (!peut) return;
      var f = el('form', 'tr-form tr-form-ligne'); f.noValidate = true;
      var lib = entree('text', { maxLength: 120, placeholder: txt('budget_ex'), required: true });
      var mt = entree('text', { inputMode: 'decimal', placeholder: '0,00', required: true });
      var sens = el('select');
      [['-1', txt('budget_depense')], ['1', txt('budget_recette')]].forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; sens.appendChild(x); });
      var ok = el('button', 'btn small pi pi-plus', txt('budget_ajout')); ok.type = 'submit';
      [champ(txt('libelle'), lib, 'tr-large'), champ(txt('montant'), mt), champ(txt('budget_sens'), sens)].forEach(function (c) { f.appendChild(c); });
      f.appendChild(ok);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = centimes(mt.value);
        if (!lib.value.trim() || !(m > 0)) return;
        ok.disabled = true;
        api('/rest/v1/tresor_budgets', { method: 'POST', prefer: 'return=minimal', body: { asso_id: asso, evenement_id: evtBudget, libelle: lib.value.trim().slice(0, 120), montant: Number(sens.value) * m } })
          .then(afficherBudget).catch(function () { ok.disabled = false; message(f, txt('erreur'), 'erreur'); });
      });
      corps.appendChild(f);
    }).catch(function () { corps.appendChild(el('p', 'tr-vide', txt('erreur'))); });
  };

  /* ---------- Notes de frais ---------- */
  var afficherNotes = function () {
    var z = zones.notes;
    var ouvert = z.open;
    vider(z);
    var enAttente = notes.filter(function (n) { return n.statut === 'attente' && n.demandeur !== moi(); }).length;
    var s = el('summary', 'pi pi-billet', txt('notes_titre'));
    if (enAttente) s.appendChild(el('span', 'tr-pastille', String(enAttente)));
    z.appendChild(s);
    z.open = ouvert || enAttente > 0;
    var bNote = el('button', 'btn primary small pi pi-plus', txt('note_nouvelle')); bNote.type = 'button';
    var zf = el('div');
    bNote.addEventListener('click', function () {
      vider(zf);
      var f = el('form', 'tr-form tr-form-moins'); f.noValidate = true;
      var lib = entree('text', { maxLength: 160, required: true, placeholder: txt('note_ex') });
      var mt = entree('text', { inputMode: 'decimal', required: true, placeholder: '0,00' });
      var dt = entree('date', { value: aujourdhui(), required: true });
      var ev = choixEvt();
      var fi = entree('file', { accept: 'image/*,application/pdf' });
      var g = el('div', 'tr-grille');
      [champ(txt('libelle'), lib, 'tr-large'), champ(txt('montant'), mt), champ(txt('date'), dt), champ(txt('evenement'), ev), champ(txt('justificatif'), fi, 'tr-large')]
        .forEach(function (c) { g.appendChild(c); });
      f.appendChild(g);
      f.appendChild(el('p', 'tr-petit', txt('note_soi')));
      var ok = el('button', 'btn primary small pi pi-envoyer', txt('note_envoyer')); ok.type = 'submit';
      f.appendChild(ok);
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = centimes(mt.value);
        if (!lib.value.trim()) { lib.focus(); return; }
        if (!(m > 0)) { mt.focus(); return; }
        ok.disabled = true;
        deposer(fi.files && fi.files[0]).then(function (chemin) {
          return api('/rest/v1/tresor_notes', { method: 'POST', prefer: 'return=minimal', body: {
            asso_id: asso, demandeur: moi(), demandeur_nom: monNom(), date_achat: dt.value || aujourdhui(), libelle: lib.value.trim().slice(0, 160), montant: m, evenement_id: ev.value || null, justificatif: chemin
          } });
        }).then(function () { vider(zf); return charger(); }).catch(function () { ok.disabled = false; message(f, txt('erreur'), 'erreur'); });
      });
      zf.appendChild(f);
      lib.focus();
    });
    var p = el('p', 'tr-actions'); p.appendChild(bNote); z.appendChild(p);
    z.appendChild(zf);
    if (!notes.length) { z.appendChild(el('p', 'tr-vide', txt('note_vide'))); return; }
    var ul = el('ul', 'tr-ops');
    notes.forEach(function (n) {
      var li = el('li', 'tr-op tr-note-' + n.statut);
      var g = el('div', 'tr-op-g');
      g.appendChild(el('span', 'tr-op-lib', n.libelle));
      g.appendChild(el('span', 'tr-op-meta', (n.demandeur_nom ? n.demandeur_nom + ' · ' : '') + dateTxt(n.date_achat) + (n.evenement_id && nomEvt(n.evenement_id) ? ' · ' + nomEvt(n.evenement_id) : '')));
      var outils = el('span', 'tr-op-outils');
      outils.appendChild(el('span', 'tr-tag tr-tag-' + n.statut, (T.statuts || {})[n.statut] || n.statut));
      if (n.justificatif) outils.appendChild(boutonJustif(n.justificatif));
      var action = function (libelle, statut, cls) {
        var b = el('button', 'tr-lien ' + (cls || ''), libelle); b.type = 'button';
        b.addEventListener('click', function () {
          b.disabled = true;
          rpc('tresor_note_statut', { p_note: n.id, p_statut: statut }).then(charger).catch(function () { b.disabled = false; message(z, txt('erreur'), 'erreur'); });
        });
        outils.appendChild(b);
      };
      if (n.demandeur !== moi() && peut) {
        if (n.statut === 'attente') { action(txt('valider'), 'validee', 'pi pi-valider'); action(txt('refuser'), 'refusee', 'pi pi-annuler'); }
        if (n.statut === 'validee') action(txt('rembourser'), 'remboursee', 'pi pi-carte');
      } else if (n.demandeur === moi() && n.statut === 'attente') {
        var r = el('button', 'tr-lien pi pi-corbeille', txt('retirer')); r.type = 'button';
        r.addEventListener('click', function () { api('/rest/v1/tresor_notes?id=eq.' + encodeURIComponent(n.id), { method: 'DELETE' }).then(charger).catch(function () { /* rien */ }); });
        outils.appendChild(r);
      }
      g.appendChild(outils);
      li.appendChild(g);
      li.appendChild(el('b', 'tr-op-m', eur(n.montant)));
      ul.appendChild(li);
    });
    z.appendChild(ul);
  };

  /* ---------- Export Excel (CSV) et PDF (impression) ---------- */
  var telecharger = function (nom, contenu, type) {
    var blob = new Blob([contenu], { type: type });
    var a = el('a'); a.href = URL.createObjectURL(blob); a.download = nom;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
  var nomFichier = function (ext) { return ('tresorerie-' + assoNom + '-' + exoTxt()).toLowerCase().normalize('NFD').replace(/[^\w-]+/g, '-').replace(/-+/g, '-') + '.' + ext; };
  var csv = function () {
    var q = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var nb = function (c) { return (c / 100).toFixed(2).replace('.', ','); };
    var rangs = [[txt('date'), txt('libelle'), txt('categorie'), txt('evenement_seul'), txt('entrees'), txt('sorties'), txt('justificatif')]];
    var ops = operations().slice().reverse();
    ops.forEach(function (o) { rangs.push([o.date, o.libelle, cat(o.categorie), o.evt ? nomEvt(o.evt) : '', o.montant > 0 ? nb(o.montant) : '', o.montant < 0 ? nb(-o.montant) : '', o.justif ? txt('oui') : '']); });
    var ent = 0, sor = 0; ops.forEach(function (o) { if (o.montant > 0) ent += o.montant; else sor -= o.montant; });
    rangs.push([]); rangs.push(['', txt('total'), '', '', nb(ent), nb(sor), '']); rangs.push(['', txt('solde'), '', '', nb(ent - sor), '', '']);
    if (notes.length) {
      rangs.push([]); rangs.push([txt('notes_titre')]);
      notes.forEach(function (n) { rangs.push([n.date_achat, n.libelle, n.demandeur_nom || '', n.evenement_id ? nomEvt(n.evenement_id) : '', '', nb(n.montant), (T.statuts || {})[n.statut] || n.statut]); });
    }
    return '\ufeff' + rangs.map(function (r) { return r.map(q).join(';'); }).join('\r\n');
  };
  var imprimer = function () {
    var vieux = document.getElementById('tr-rapport'); if (vieux) vieux.remove();
    var r = el('div', 'tr-rapport'); r.id = 'tr-rapport';
    r.appendChild(el('h1', '', txt('rapport_titre').replace('%a', assoNom)));
    r.appendChild(el('p', '', txt('exercice') + ' ' + exoTxt() + ' · ' + dateTxt(aujourdhui())));
    var ops = operations().slice().reverse();
    var ent = 0, sor = 0; ops.forEach(function (o) { if (o.montant > 0) ent += o.montant; else sor -= o.montant; });
    var res = el('p', 'tr-rapport-res'); res.textContent = txt('entrees') + ' ' + eur(ent) + ' · ' + txt('sorties') + ' ' + eur(sor) + ' · ' + txt('solde') + ' ' + eur(ent - sor);
    r.appendChild(res);
    // Par catégorie
    var parCat = {};
    ops.forEach(function (o) { parCat[o.categorie] = (parCat[o.categorie] || 0) + o.montant; });
    var tc = el('table'); var th = el('tr'); [txt('categorie'), txt('montant_seul')].forEach(function (x) { th.appendChild(el('th', '', x)); }); tc.appendChild(th);
    Object.keys(parCat).forEach(function (k) { var tr = el('tr'); tr.appendChild(el('td', '', cat(k))); tr.appendChild(el('td', 'tr-num', (parCat[k] < 0 ? '− ' : '+ ') + eur(Math.abs(parCat[k])))); tc.appendChild(tr); });
    r.appendChild(el('h2', '', txt('par_categorie'))); r.appendChild(tc);
    var t = el('table'); var h = el('tr');
    [txt('date'), txt('libelle'), txt('categorie'), txt('entrees'), txt('sorties')].forEach(function (x) { h.appendChild(el('th', '', x)); }); t.appendChild(h);
    ops.forEach(function (o) {
      var tr = el('tr');
      [dateTxt(o.date), o.libelle, cat(o.categorie)].forEach(function (x) { tr.appendChild(el('td', '', x)); });
      tr.appendChild(el('td', 'tr-num', o.montant > 0 ? eur(o.montant) : ''));
      tr.appendChild(el('td', 'tr-num', o.montant < 0 ? eur(-o.montant) : ''));
      t.appendChild(tr);
    });
    r.appendChild(el('h2', '', txt('operations'))); r.appendChild(t);
    r.appendChild(el('p', 'tr-rapport-pied', txt('rapport_pied')));
    document.body.appendChild(r);
    document.documentElement.classList.add('tr-impression');
    var fin = function () { document.documentElement.classList.remove('tr-impression'); r.remove(); window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    window.print();
  };
  var afficherExport = function () {
    var z = zones.export;
    var ouvert = z.open;
    vider(z);
    z.appendChild(el('summary', 'pi pi-telecharger', txt('export_titre')));
    z.open = ouvert;
    z.appendChild(el('p', 'tr-petit', txt('export_aide')));
    var p = el('p', 'tr-actions');
    var bx = el('button', 'btn small pi pi-tableau', txt('export_excel')); bx.type = 'button';
    bx.addEventListener('click', function () { telecharger(nomFichier('csv'), csv(), 'text/csv;charset=utf-8'); });
    var bp = el('button', 'btn small pi pi-telecharger', txt('export_pdf')); bp.type = 'button';
    bp.addEventListener('click', imprimer);
    p.appendChild(bx); p.appendChild(bp);
    z.appendChild(p);
  };

  /* ---------- Ouverture de l'onglet ---------- */
  document.addEventListener('ae-tresor', function (e) {
    var d = e.detail || {};
    if (!d.asso || (!session() && !DEMO)) return;
    var p2 = !!(d.admin || d.tresorier || DEMO);
    if (d.asso !== asso || p2 !== peut) { asso = d.asso; assoNom = d.nom || ''; peut = p2; evtBudget = ''; construire(); }
    vider(zones.livre); zones.livre.appendChild(el('p', 'tr-vide', '…'));
    charger().catch(function (err) {
      vider(zones.livre);
      // Tables absentes (SQL 42 pas encore collé) : message simple, rien d'autre.
      zones.livre.appendChild(el('p', 'tr-vide', err && (err.statut === 404 || /does not exist|schema cache/i.test(err.message)) ? txt('pas_pret') : txt('erreur')));
    });
  });
  // Démo : ce script est chargé après assos-espace.js, il lance donc la démo lui-même.
  if (DEMO) document.dispatchEvent(new CustomEvent('ae-tresor', { detail: { asso: 'demo', admin: true, nom: racine.getAttribute('data-nom') || 'Demo' } }));
})();
