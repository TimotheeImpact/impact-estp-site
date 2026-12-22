/* Outils élèves : classement des employeurs préférés, baromètre des gratifications, mentorat (pilote).
   Même principe que favoris.js : session lue dans le navigateur, appels directs à l'API de Supabase.
   Sécurité côté base (supabase/09-…sql) : résultats publics seulement agrégés, chaque élève ne voit que ses propres lignes.
   Pas d'innerHTML (politique de sécurité du site) : tout est construit avec createElement. */
(function () {
  'use strict';
  var racine = document.getElementById('outil');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {}, ENTS = [];
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('outil-textes').textContent) || {}; } catch (e) { /* rien */ }
  try { ENTS = JSON.parse((document.getElementById('outil-entreprises') || {}).textContent || '[]'); } catch (e) { ENTS = []; }
  if (!cfg.url || !cfg.cle) return;
  var K = racine.getAttribute('data-outil');
  var ANNEE = Number(racine.getAttribute('data-annee')) || new Date().getFullYear();
  var langue = (document.documentElement.lang || 'fr').slice(0, 2);
  var nf = function (n) { try { return Number(n).toLocaleString(langue); } catch (e) { return String(n); } };
  var txt = function (k, n) { var v = T[k] || k; return n === undefined ? v : String(v).replace('%n%', nf(n)); };

  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var lire = function () {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  var jeton = function () {
    var s = lire();
    if (!s) return Promise.reject(new Error('session'));
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: cfg.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { if (!r.ok) throw new Error('session'); return r.json(); }).then(function (n) {
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE, JSON.stringify(neuve)); } catch (e) { /* rien */ }
      return neuve;
    });
  };
  // Appel à l'API : connecte = true pour envoyer le jeton de l'élève.
  var api = function (chemin, o) {
    o = o || {};
    var avant = o.connecte ? jeton() : Promise.resolve(null);
    return avant.then(function (s) {
      var h = { apikey: cfg.cle, 'Content-Type': 'application/json' };
      if (s) h.Authorization = 'Bearer ' + s.access_token;
      Object.assign(h, o.headers || {});
      return fetch(cfg.url + '/rest/v1/' + chemin, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined });
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { var e = new Error(t || String(r.status)); e.status = r.status; throw e; });
      return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  };
  var rpc = function (nom, corps, connecte) { return api('rpc/' + nom, { method: 'POST', body: corps || {}, connecte: connecte }); };

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null) n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var champ = function (libelle, input) {
    var l = el('label', 'outil-champ');
    l.appendChild(el('span', 'outil-champ-l', libelle));
    l.appendChild(input);
    return l;
  };
  var select = function (options, vide) {
    var s = el('select');
    if (vide) { var o0 = el('option', '', vide); o0.value = ''; s.appendChild(o0); }
    options.forEach(function (o) { var x = el('option', '', o[1]); x.value = o[0]; s.appendChild(x); });
    return s;
  };
  var message = function (zone, texte, genre) {
    var m = zone.querySelector('.outil-msg');
    if (!m) { m = el('p', 'outil-msg'); m.setAttribute('role', 'status'); zone.appendChild(m); }
    m.textContent = texte;
    m.className = 'outil-msg' + (genre ? ' ' + genre : '');
  };
  var raison = function (e) {
    var t = String((e && e.message) || '');
    if (t.indexOf('reserve aux eleves') >= 0 || t.indexOf('row-level security') >= 0) return txt('erreur_eleve');
    return txt('erreur');
  };
  var optsEnts = ENTS.map(function (e) { return [e.id, e.nom]; });
  var nomEnt = function (id) { for (var i = 0; i < ENTS.length; i++) if (ENTS[i].id === id) return ENTS[i].nom; return ''; };


  /* Recherche d'entreprise : d'abord les fiches du site, puis toutes les entreprises de France
     (annuaire public de l'État, recherche-entreprises.api.gouv.fr : gratuit, sans clé, données publiques). */
  var sansAccents = function (t) { return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var MINUS = ['de', 'des', 'du', 'la', 'le', 'les', 'et', 'en', 'sur', 'au', 'aux'];
  var joli = function (t) {
    return String(t || '').toLowerCase().split(' ').map(function (m, i) {
      if (/^\(.*\)$/.test(m)) return m.toUpperCase();
      if (i > 0 && MINUS.indexOf(m) >= 0) return m;
      return m.replace(/(^|[-'’])(\S)/g, function (x, a, b) { return a + b.toUpperCase(); });
    }).join(' ');
  };
  var chercheur = function () {
    var box = el('div', 'outil-cherche');
    var input = el('input');
    input.type = 'search'; input.autocomplete = 'off'; input.spellcheck = false;
    input.placeholder = txt('recherche');
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-autocomplete', 'list');
    var liste = el('ul', 'outil-sugg'); liste.setAttribute('role', 'listbox'); liste.hidden = true;
    box.appendChild(input); box.appendChild(liste);
    var choix = null, minuteur = null, numero = 0;
    var fermer = function () { liste.hidden = true; input.setAttribute('aria-expanded', 'false'); };
    var montrer = function (items, q) {
      vider(liste);
      if (!items.length) { liste.appendChild(el('li', 'outil-sugg-vide', txt('recherche_aucune'))); }
      items.slice(0, 10).forEach(function (it) {
        var li = el('li'); li.setAttribute('role', 'option');
        var b = el('button', 'outil-sugg-b'); b.type = 'button';
        b.appendChild(el('span', 'outil-sugg-nom', it.nom));
        if (it.detail) b.appendChild(el('span', 'outil-sugg-detail', it.detail));
        b.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
        b.addEventListener('click', function () { choix = { id: it.id, nom: it.nom }; input.value = it.nom; fermer(); });
        li.appendChild(b); liste.appendChild(li);
      });
      liste.hidden = false; input.setAttribute('aria-expanded', 'true');
    };
    var chercher = function () {
      var q = input.value.trim();
      if (q.length < 2) { fermer(); return; }
      var n = ++numero, qs = sansAccents(q);
      var locaux = ENTS.filter(function (e) { return sansAccents(e.nom + ' ' + (e.complet || '')).indexOf(qs) >= 0; }).map(function (e) { return { id: e.id, nom: e.nom, detail: e.complet || '' }; });
      montrer(locaux.length ? locaux : [], q);
      fetch('https://recherche-entreprises.api.gouv.fr/search?per_page=8&page=1&q=' + encodeURIComponent(q))
        .then(function (r) { return r.ok ? r.json() : { results: [] }; })
        .then(function (d) {
          if (n !== numero) return;
          var vus = locaux.map(function (e) { return sansAccents(e.nom); }).concat(locaux.map(function (e) { return sansAccents(e.detail); }));
          var deja = function (nom) { var n = sansAccents(nom); return vus.some(function (v) { return v && (n === v || n.indexOf(v + ' (') === 0 || n.indexOf('(' + v + ')') >= 0); }); };
          var ext = ((d && d.results) || []).map(function (r) {
            return { id: 'siren:' + r.siren, nom: joli(r.nom_complet || r.nom_raison_sociale || ''), detail: (r.siege && r.siege.libelle_commune) ? joli(r.siege.libelle_commune) : '' };
          }).map(function (e) {
            // Même entreprise qu'une fiche du site (ex. « Mutuelle des Architectes Français (MAF) ») : on garde la fiche du site.
            var n = sansAccents(e.nom), sp = n.replace(/\s*\(.*\)\s*$/, '');
            for (var i = 0; i < ENTS.length; i++) {
              var c = sansAccents(ENTS[i].complet), m = sansAccents(ENTS[i].nom);
              if ((c && c === sp) || n.indexOf('(' + m + ')') >= 0 || n === m) return { id: ENTS[i].id, nom: ENTS[i].nom, detail: ENTS[i].complet || e.detail, local: true };
            }
            return e;
          }).filter(function (e) { return e.nom && (e.local ? !locaux.some(function (l) { return l.id === e.id; }) : !deja(e.nom)); });
          montrer(locaux.concat(ext), q);
        }).catch(function () { if (n === numero && !locaux.length) montrer([], q); });
    };
    input.addEventListener('input', function () { choix = null; clearTimeout(minuteur); minuteur = setTimeout(chercher, 280); });
    input.addEventListener('blur', function () { setTimeout(fermer, 150); });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') fermer(); });
    return {
      node: box, input: input,
      get: function () { return choix; },
      set: function (id, nom) { choix = { id: id, nom: nom }; input.value = nom; }
    };
  };

  var res = document.getElementById('outil-res');
  var form = document.getElementById('outil-form');
  var verrou = document.getElementById('outil-verrou');
  var session = lire();
  try { if (window.localStorage.getItem('impact-role') === 'entreprise') session = null; } catch (e) { /* rien */ }
  if (session) { verrou.hidden = true; form.hidden = false; }

  /* ---------- 1. Classement ---------- */
  var classement = function () {
    var afficher = function () {
      rpc('classement_resultats', { p_annee: ANNEE }).then(function (d) {
        vider(res);
        var n = (d && d.votants) || 0;
        var liste = (d && d.classement) || [];
        // Sans compte et sans classement publié : on n'affiche rien (Timo, 2026-12-04).
        if (!liste.length && !session) { res.closest('.outil-resultats').hidden = true; return; }
        res.closest('.outil-resultats').hidden = false;
        res.appendChild(el('p', 'outil-compteur', txt('c_votants', n)));
        if (!liste.length) {
          var j = el('div', 'outil-jauge');
          var b = el('span'); b.style.setProperty('width', Math.min(100, n * 5) + '%');
          j.appendChild(b); res.appendChild(j);
          res.appendChild(el('p', 'outil-vide', txt('c_seuil', Math.max(0, 20 - n))));
          return;
        }
        var ol = el('ol', 'outil-podium');
        liste.forEach(function (r, i) {
          var li = el('li', i < 3 ? 'outil-top' : '');
          li.appendChild(el('span', 'outil-rang', String(i + 1)));
          li.appendChild(el('span', 'outil-nom', nomEnt(r.id) || r.nom || r.id));
          li.appendChild(el('span', 'outil-pts', nf(r.points) + ' ' + txt('c_pts')));
          ol.appendChild(li);
        });
        res.appendChild(ol);
      }).catch(function () { vider(res); res.appendChild(el('p', 'outil-vide', txt('erreur'))); });
    };
    afficher();
    if (!session) return;
    var f = el('form', 'outil-carte');
    f.appendChild(el('h2', 'outil-h2', txt('c_vote')));
    var choix = [0, 1, 2].map(function (i) {
      var c = chercheur();
      f.appendChild(champ(T.c_rangs[i], c.node));
      return c;
    });
    f.appendChild(el('p', 'outil-aide', txt('recherche_aide')));
    var btn = el('button', 'btn primary', txt('c_btn'));
    btn.type = 'submit';
    f.appendChild(btn);
    form.appendChild(f);
    rpc('mon_classement', { p_annee: ANNEE }, true).then(function (l) {
      (l || []).forEach(function (c, i) { if (choix[i]) choix[i].set(c.id, nomEnt(c.id) || c.nom); });
      if (l && l.length) message(f, txt('c_deja'), 'ok');
    }).catch(function () { /* rien */ });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      for (var k = 0; k < 3; k++) if (choix[k].input.value.trim() && !choix[k].get()) { message(f, txt('recherche_choisir'), 'erreur'); choix[k].input.focus(); return; }
      var vals = choix.map(function (c) { return c.get(); }).filter(Boolean);
      if (!vals.length) { message(f, txt('recherche_choisir'), 'erreur'); return; }
      var ids = vals.map(function (v) { return v.id; });
      for (var i = 0; i < ids.length; i++) if (ids.indexOf(ids[i]) !== i) { message(f, txt('c_doublon'), 'erreur'); return; }
      btn.disabled = true;
      rpc('classement_voter', { p_annee: ANNEE, p_choix: vals }, true)
        .then(function () { message(f, txt('c_deja'), 'ok'); afficher(); })
        .catch(function (e) { message(f, raison(e), 'erreur'); })
        .then(function () { btn.disabled = false; });
    });
  };

  /* ---------- 2. Baromètre des stages et emplois ---------- */
  var TYPES = ['ouvrier', 'assistant', 'ingenieur', 'cesure', 'alternance', 'emploi', 'vie'];
  var euros = function (n) { return nf(n) + ' €'; };
  var tableau = function (titre, entetes, lignes) {
    var bloc = el('div', 'outil-tableau');
    bloc.appendChild(el('h3', 'outil-h3', titre));
    var tb = el('table');
    var tr = el('tr');
    entetes.forEach(function (h) { var th = el('th', '', h); th.scope = 'col'; tr.appendChild(th); });
    var th0 = el('thead'); th0.appendChild(tr); tb.appendChild(th0);
    var bd = el('tbody');
    lignes.forEach(function (l) {
      var r = el('tr');
      l.forEach(function (c, i) { r.appendChild(el(i ? 'td' : 'th', '', c)); });
      bd.appendChild(r);
    });
    tb.appendChild(bd);
    bloc.appendChild(tb);
    return bloc;
  };
  var gratifications = function () {
    var afficher = function () {
      rpc('barometre', {}, true).then(function (d) {
        vider(res);
        d = d || {};
        res.appendChild(el('p', 'outil-compteur', txt('g_total', d.total || 0)));
        var pt = d.par_type || [], pe = d.par_entreprise || [];
        if (!pt.length && !pe.length) { res.appendChild(el('p', 'outil-vide', txt('g_vide'))); return; }
        if (pt.length) {
          pt.sort(function (a, b) { return TYPES.indexOf(a.type) - TYPES.indexOf(b.type); });
          res.appendChild(tableau(txt('g_par_type'), [txt('g_col_type'), txt('g_col_moy'), txt('g_col_med'), txt('g_col_n')],
            pt.map(function (x) { return [(T.g_types || {})[x.type] || x.type, euros(x.moyenne), euros(x.mediane), nf(x.n)]; })));
        }
        if (pe.length) {
          res.appendChild(tableau(txt('g_par_ent'), [txt('g_col_ent'), txt('g_col_moy'), txt('g_col_n')],
            pe.map(function (x) { return [nomEnt(x.id) || x.nom, euros(x.moyenne), nf(x.n)]; })));
        }
        res.appendChild(el('p', 'outil-unite', txt('g_mois_unite')));
      }).catch(function () { vider(res); res.appendChild(el('p', 'outil-vide', txt('g_vide'))); });
    };
    afficher();
    if (!session) return;
    var f = el('form', 'outil-carte');
    f.appendChild(el('h2', 'outil-h2', txt('g_f_titre')));
    var ent = chercheur();
    ent.input.required = true;
    var type = select(TYPES.map(function (k) { return [k, (T.g_types || {})[k] || k]; }));
    var metier = el('input'); metier.type = 'text'; metier.maxLength = 120; metier.required = true;
    var ville = el('input'); ville.type = 'text'; ville.maxLength = 80; ville.required = true;
    var annee = el('input'); annee.type = 'number'; annee.min = '2015'; annee.max = String(ANNEE + 1); annee.value = String(ANNEE); annee.required = true;
    var semaines = el('input'); semaines.type = 'number'; semaines.min = '1'; semaines.max = '156'; semaines.value = '8'; semaines.required = true; semaines.inputMode = 'numeric';
    var montant = el('input'); montant.type = 'number'; montant.min = '0'; montant.max = '15000'; montant.step = '1'; montant.required = true; montant.inputMode = 'numeric';
    var avantages = el('input'); avantages.type = 'text'; avantages.maxLength = 200;
    var lEnt = champ(txt('g_f_entreprise'), ent.node); lEnt.className += ' outil-large';
    f.appendChild(lEnt);
    var g1 = el('div', 'outil-grille');
    [champ(txt('g_f_type'), type), champ(txt('g_f_montant'), montant), champ(txt('g_f_metier'), metier), champ(txt('g_f_ville'), ville),
      champ(txt('g_f_semaines'), semaines), champ(txt('g_f_annee'), annee)]
      .forEach(function (c) { g1.appendChild(c); });
    f.appendChild(g1);
    var lav = champ(txt('g_f_avantages'), avantages); lav.className += ' outil-large';
    f.appendChild(lav);
    var btn = el('button', 'btn primary', txt('g_f_btn')); btn.type = 'submit';
    f.appendChild(btn);
    form.appendChild(f);
    var mes = el('div', 'outil-carte outil-mes'); mes.hidden = true;
    form.appendChild(mes);
    var chargerMes = function () {
      api('gratifications?select=id,entreprise_id,entreprise_nom,type_stage,annee_stage,semaines,montant&order=cree_le.desc', { connecte: true }).then(function (l) {
        vider(mes);
        if (!l || !l.length) { mes.hidden = true; return; }
        mes.hidden = false;
        mes.appendChild(el('h3', 'outil-h3', txt('g_mes')));
        var ul = el('ul', 'outil-liste');
        l.forEach(function (x) {
          var li = el('li');
          li.appendChild(el('span', '', (nomEnt(x.entreprise_id) || x.entreprise_nom) + ' · ' + ((T.g_types || {})[x.type_stage] || x.type_stage) + ' · ' + x.annee_stage + ' · ' + euros(x.montant)));
          var b = el('button', 'outil-retirer', txt('g_retirer')); b.type = 'button';
          b.addEventListener('click', function () {
            b.disabled = true;
            api('gratifications?id=eq.' + Number(x.id), { method: 'DELETE', connecte: true }).then(function () { chargerMes(); afficher(); }).catch(function () { b.disabled = false; });
          });
          li.appendChild(b);
          ul.appendChild(li);
        });
        mes.appendChild(ul);
      }).catch(function () { mes.hidden = true; });
    };
    chargerMes();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var c = ent.get();
      if (!c) { message(f, txt('recherche_choisir'), 'erreur'); ent.input.focus(); return; }
      btn.disabled = true;
      api('gratifications', {
        method: 'POST', connecte: true, headers: { Prefer: 'return=minimal' },
        body: {
          entreprise_id: String(c.id).slice(0, 80), entreprise_nom: c.nom.slice(0, 120), type_stage: type.value,
          metier: metier.value.trim().slice(0, 120), ville: ville.value.trim().slice(0, 80),
          annee_stage: Number(annee.value), semaines: Number(semaines.value), montant: Math.round(Number(montant.value)),
          avantages: avantages.value.trim().slice(0, 200)
        }
      }).then(function () {
        message(f, txt('envoye'), 'ok');
        montant.value = ''; metier.value = ''; ville.value = ''; avantages.value = '';
        chargerMes(); afficher();
      }).catch(function (e) { message(f, raison(e), 'erreur'); }).then(function () { btn.disabled = false; });
    });
  };

  /* ---------- 3. Mentorat (pilote) ---------- */
  var mentorat = function () {
    if (!session) return;
    var f = el('form', 'outil-carte');
    f.appendChild(el('h2', 'outil-h2', txt('m_f_titre')));
    var doms = T.m_domaines || [];
    var dom = select(doms.map(function (d) { return [d, d]; }));
    var autre = el('input'); autre.type = 'text'; autre.maxLength = 100;
    var lAutre = champ(txt('m_f_autre'), autre); lAutre.hidden = true;
    var majAutre = function () { var a = dom.value === doms[doms.length - 1]; lAutre.hidden = !a; autre.required = a; };
    dom.addEventListener('change', majAutre);
    var g = el('div', 'outil-grille');
    g.appendChild(champ(txt('m_f_domaine'), dom)); g.appendChild(lAutre);
    f.appendChild(g);
    var qs = (T.m_questions || []).map(function (q) {
      var a = el('textarea'); a.rows = 2; a.maxLength = 600; a.required = true; a.minLength = 3;
      var l = champ(q, a); l.className += ' outil-large';
      f.appendChild(l);
      return { q: q, a: a };
    });
    var libre = el('textarea'); libre.rows = 3; libre.maxLength = 1000;
    var lLibre = champ(txt('m_f_libre'), libre); lLibre.className += ' outil-large';
    f.appendChild(lLibre);
    var btn = el('button', 'btn primary', txt('m_f_btn')); btn.type = 'submit';
    f.appendChild(btn);
    form.appendChild(f);
    var mes = el('div', 'outil-carte outil-mes'); mes.hidden = true;
    form.appendChild(mes);
    var chargerMes = function () {
      api('mentorat_demandes?select=id,domaine,statut,cree_le&order=cree_le.desc', { connecte: true }).then(function (l) {
        vider(mes);
        if (!l || !l.length) { mes.hidden = true; return; }
        mes.hidden = false;
        mes.appendChild(el('h3', 'outil-h3', txt('m_mes')));
        var ul = el('ul', 'outil-liste');
        l.forEach(function (x) {
          var li = el('li');
          var d = new Date(x.cree_le);
          li.appendChild(el('span', '', x.domaine + ' · ' + d.toLocaleDateString(langue)));
          li.appendChild(el('span', 'tag outil-statut outil-' + x.statut, (T.m_statuts || {})[x.statut] || x.statut));
          ul.appendChild(li);
        });
        mes.appendChild(ul);
      }).catch(function () { mes.hidden = true; });
    };
    chargerMes();
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var domaine = dom.value === doms[doms.length - 1] ? (dom.value + ' : ' + autre.value.trim()) : dom.value;
      var corps = qs.map(function (x) { return x.q + '\n' + x.a.value.trim(); });
      if (libre.value.trim()) corps.push(txt('m_f_libre') + '\n' + libre.value.trim());
      var m = corps.join('\n\n');
      btn.disabled = true;
      api('mentorat_demandes', { method: 'POST', connecte: true, headers: { Prefer: 'return=minimal' }, body: { domaine: domaine.slice(0, 160), message: m.slice(0, 3000) } })
        .then(function () { message(f, txt('envoye'), 'ok'); qs.forEach(function (x) { x.a.value = ''; }); libre.value = ''; chargerMes(); })
        .catch(function (e) {
          var t = String((e && e.message) || '');
          if (t.indexOf('row-level security') >= 0) {
            api('mentorat_demandes?select=id&statut=eq.nouvelle', { connecte: true }).then(function (l) {
              message(f, l && l.length >= 3 ? txt('m_trop') : txt('erreur_eleve'), 'erreur');
            }).catch(function () { message(f, txt('erreur'), 'erreur'); });
          } else message(f, txt('erreur'), 'erreur');
        })
        .then(function () { btn.disabled = false; });
    });
  };

  // Adresse d'école confirmée obligatoire pour le classement (vote) et le baromètre (lecture et déclaration).
  var E = {};
  try { E = JSON.parse((document.getElementById('ecole-textes') || {}).textContent || '{}'); } catch (e) { E = {}; }
  var verrouEcole = function () {
    vider(verrou);
    verrou.appendChild(el('p', 'outil-verrou-t', E.titre || ''));
    verrou.appendChild(el('p', '', E.texte || ''));
    var pa = el('p', 'outil-verrou-actions');
    var a = el('a', 'btn primary', E.btn || '');
    a.href = cfg.profil + '#ecole';
    pa.appendChild(a); verrou.appendChild(pa);
    verrou.hidden = false; form.hidden = true;
  };
  var lancer = function () {
    if (K === 'classement') classement();
    else if (K === 'gratifications') gratifications();
    else if (K === 'mentorat') mentorat();
  };
  if (K === 'gratifications' && !session) { res.closest('.outil-resultats').hidden = true; }
  else if (session && K !== 'mentorat') {
    rpc('est_eleve', {}, true).then(function (ok) {
      if (ok) { lancer(); return; }
      session = null;
      verrouEcole();
      if (K === 'classement') classement(); else res.closest('.outil-resultats').hidden = true;
    }).catch(function () { lancer(); });
  } else lancer();
})();
