/* Retours de stage (Timo, 14 déc. 2026) : page /retours/ et encart sur la fiche entreprise.
   Lecture réservée aux élèves connectés (RPC retours_liste) ; montant et tri par gratification pour une adresse d'école confirmée.
   Écriture : adresse d'école confirmée, relue par Impact avant parution. Base : supabase/27-retours-stage.sql.
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement et textContent seulement. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('postuler-config');
  if (!cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var CLE = 'sb-unongkmijrgveiwumrmt-auth-token';

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var normal = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var session = function () {
    try {
      if (window.localStorage.getItem('impact-role') === 'entreprise') return null;
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  // Jeton à jour (renouvelé s'il expire dans moins d'une minute).
  var jeton = function () {
    var s = session();
    if (!s) return Promise.resolve(null);
    if (!s.expires_at || s.expires_at * 1000 > Date.now() + 60000 || !s.refresh_token) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      if (!n || !n.access_token) return s;
      var neuf = Object.assign({}, s, n, { expires_at: Math.floor(Date.now() / 1000) + (n.expires_in || 3600) });
      try { window.localStorage.setItem(CLE, JSON.stringify(neuf)); } catch (e) { /* rien */ }
      return neuf;
    }).catch(function () { return s; });
  };
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle) };
      if (o.body !== undefined) h['Content-Type'] = 'application/json';
      if (o.prefer) h.Prefer = o.prefer;
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; throw err; }
        return d;
      });
    });
  };
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };
  var etoiles = function (n) { n = Math.max(0, Math.min(5, Math.round(Number(n) || 0))); return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); };

  /* ---------- Fiche entreprise : nombre de retours et note ---------- */
  var encart = document.querySelector('[data-retours-entreprise]');
  if (encart) {
    var slugE = encart.getAttribute('data-retours-entreprise');
    rpc('retours_resume', { p_entreprise: slugE }).then(function (l) {
      var x = (l || [])[0];
      if (!x || !Number(x.n)) return;
      var n = Number(x.n);
      var lang = document.documentElement.lang || 'fr';
      var txtN = encart.getAttribute('data-n' + (n === 1 ? '1' : '')) || '';
      encart.querySelector('.co-retours-n').textContent = txtN.replace('%n', String(n));
      if (x.note != null) encart.querySelector('.co-retours-note').textContent = ' · ' + etoiles(x.note) + ' ' + Number(x.note).toLocaleString(lang);
      encart.hidden = false;
      // Élèves passés ici : ceux qui ont signé leur retour (jamais les anonymes), les plus récents d'abord.
      var zp = document.getElementById('co-passes-l');
      if (!zp) return;
      rpc('retours_liste', { p_entreprise: slugE }).then(function (rl) {
        var vus = {};
        (rl || []).filter(function (r) { return r.auteur && !vus[r.auteur] && (vus[r.auteur] = 1); }).slice(0, 8).forEach(function (r) {
          var li = el('li', 'co-passe');
          li.appendChild(el('span', 'co-passe-n', r.auteur));
          li.appendChild(el('span', 'co-passe-d', [r.poste, r.annee].filter(Boolean).join(' · ')));
          zp.appendChild(li);
        });
        if (zp.firstChild) document.getElementById('co-passes').hidden = false;
      }).catch(function () { /* rien */ });
    }).catch(function () { /* SQL 27 pas encore collé */ });
  }

  /* ---------- Page /retours/ ---------- */
  var racine = $('rt');
  if (!racine) return;
  var T = {};
  try { T = JSON.parse($('rt-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  var langue = racine.getAttribute('data-langue') || 'fr';
  // Adresses internes construites ici (jamais lues dans la page) : préfixe de langue pris dans une liste fixe.
  var PREFIXE = ({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)] || '';
  // Fiches entreprise : seulement en fr, en, it, de (les autres langues renvoient vers l’anglais).
  var FICHES = ({ fr: '', en: '/en', it: '/it', de: '/de' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)];
  if (FICHES === undefined) FICHES = '/en';
  var nf;
  try { nf = new Intl.NumberFormat(langue); } catch (e) { nf = { format: String }; }
  var fMois;
  try { fMois = new Intl.DateTimeFormat(langue, { month: 'short', year: 'numeric' }); } catch (e) { fMois = null; }
  var boiteMsg = $('rt-msg');
  var minuteur = null;
  var message = function (texte, type) {
    boiteMsg.textContent = texte || '';
    boiteMsg.className = 'compte-msg ae-toast' + (type ? ' compte-msg-' + type : '');
    boiteMsg.hidden = !texte;
    clearTimeout(minuteur);
    if (texte) minuteur = setTimeout(function () { boiteMsg.hidden = true; }, 4000);
  };
  var allerConnexion = function () {
    try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (e) { /* rien */ }
    window.location.href = PREFIXE + '/mon-profil/';
  };

  if (!session()) {
    $('rt-connexion').hidden = false;
    $('rt-ecrire').addEventListener('click', allerConnexion);
    return;
  }

  var tout = [];
  var eleve = false;
  var noms = {}; // slug -> nom des fiches entreprises
  var f = { type: '', entreprise: new URLSearchParams(window.location.search).get('e') || '' };
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(f.entreprise)) f.entreprise = '';

  var duree = function (m) { m = Number(m) || 0; return m <= 2 ? 'court' : m <= 5 ? 'moyen' : 'long'; };
  var periode = function (r) {
    if (r.mois_debut && fMois) return fMois.format(new Date(r.annee, r.mois_debut - 1, 1));
    return String(r.annee);
  };

  var carte = function (r) {
    var li = el('li', 'rt-carte');
    var d = el('details', 'rt-details');
    var s = el('summary', 'rt-resume');
    var tete = el('div', 'rt-tete');
    var titre = el('p', 'rt-poste', r.poste);
    tete.appendChild(titre);
    var ent = el('p', 'rt-entreprise');
    if (r.entreprise_id && /^[a-z0-9-]{1,120}$/.test(r.entreprise_id)) {
      var a = el('a', '', noms[r.entreprise_id] || r.entreprise_nom);
      a.href = FICHES + '/entreprises/' + r.entreprise_id.replace(/[^a-z0-9-]/g, '') + '/';
      a.addEventListener('click', function (ev) { ev.stopPropagation(); });
      ent.appendChild(a);
    } else ent.textContent = r.entreprise_nom;
    tete.appendChild(ent);
    s.appendChild(tete);
    var note = el('span', 'rt-note', etoiles(r.note));
    note.setAttribute('aria-label', r.note + '/5');
    s.appendChild(note);
    var meta = [txt('t_' + r.type_stage), r.ville, periode(r), r.duree_mois + ' ' + txt('mois')].filter(Boolean).join(' · ');
    s.appendChild(el('p', 'rt-meta', meta));
    var puces = el('p', 'rt-puces');
    if (r.gratification != null) puces.appendChild(el('span', 'rt-puce rt-puce-grat', nf.format(r.gratification) + ' ' + txt('par_mois')));
    if (r.heures_semaine) puces.appendChild(el('span', 'rt-puce', r.heures_semaine + ' ' + txt('h_sem')));
    if (r.teletravail && r.teletravail !== 'non') puces.appendChild(el('span', 'rt-puce', txt('teletravail') + ' : ' + txt('tt_' + r.teletravail)));
    puces.appendChild(el('span', 'rt-puce ' + (r.recommande ? 'rt-puce-oui' : 'rt-puce-non'), r.recommande ? '👍 ' + txt('recommande_oui') : '👎 ' + txt('recommande_non')));
    s.appendChild(puces);
    d.appendChild(s);

    var corps = el('div', 'rt-corps');
    var bloc = function (titreB, texte) {
      if (!texte) return;
      corps.appendChild(el('p', 'rt-corps-t', titreB));
      corps.appendChild(el('p', 'rt-corps-x', texte));
    };
    bloc(txt('missions'), r.missions);
    var notes = el('p', 'rt-sous-notes');
    notes.appendChild(el('span', '', txt('encadrement') + ' ' + etoiles(r.encadrement)));
    notes.appendChild(el('span', '', txt('ambiance') + ' ' + etoiles(r.ambiance)));
    corps.appendChild(notes);
    bloc(txt('avantages'), r.avantages);
    bloc(txt('conseil'), r.conseil);
    var pied = el('p', 'rt-auteur', r.auteur || txt('anonyme'));
    if (r.mien) {
      var b = el('button', 'ae-petit-btn', txt('retirer'));
      b.type = 'button';
      b.addEventListener('click', function () {
        if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = txt('confirmer'); return; }
        api('/rest/v1/retours_stage?id=eq.' + Number(r.id), { method: 'DELETE' }).then(charger).catch(function () { message(txt('erreur'), 'erreur'); });
      });
      pied.appendChild(b);
    }
    corps.appendChild(pied);
    d.appendChild(corps);
    li.appendChild(d);
    return li;
  };

  var lireFiltres = function () {
    f.q = normal($('rt-cherche').value.trim());
    f.tri = $('rt-tri').value;
    f.ville = $('rt-ville').value;
    f.duree = $('rt-duree').value;
    f.note = Number($('rt-note').value) || 0;
    f.annee = $('rt-annee').value;
    f.tt = $('rt-tt').value;
    f.grat = eleve ? Number($('rt-grat-min').value) || 0 : 0;
    f.reco = $('rt-reco').checked;
  };
  var dessiner = function () {
    lireFiltres();
    var l = tout.filter(function (r) {
      if (f.entreprise && r.entreprise_id !== f.entreprise) return false;
      if (f.type && r.type_stage !== f.type) return false;
      if (f.ville && normal(r.ville) !== f.ville) return false;
      if (f.duree && duree(r.duree_mois) !== f.duree) return false;
      if (f.note && r.note < f.note) return false;
      if (f.annee && String(r.annee) !== f.annee) return false;
      if (f.tt === 'oui' && r.teletravail === 'non') return false;
      if (f.tt === 'non' && r.teletravail !== 'non') return false;
      if (f.grat && !(r.gratification >= f.grat)) return false;
      if (f.reco && !r.recommande) return false;
      if (f.q && normal([r.entreprise_nom, noms[r.entreprise_id], r.poste, r.ville, r.missions].join(' ')).indexOf(f.q) === -1) return false;
      return true;
    });
    var g = function (r) { return r.gratification == null ? -1 : r.gratification; };
    if (f.tri === 'grat_desc' && eleve) l.sort(function (a, b) { return g(b) - g(a); });
    else if (f.tri === 'grat_asc' && eleve) l.sort(function (a, b) { return (a.gratification == null ? 1e9 : a.gratification) - (b.gratification == null ? 1e9 : b.gratification); });
    else if (f.tri === 'note') l.sort(function (a, b) { return b.note - a.note || b.encadrement - a.encadrement; });
    else if (f.tri === 'duree') l.sort(function (a, b) { return b.duree_mois - a.duree_mois; });
    var ul = $('rt-liste');
    vider(ul);
    l.forEach(function (r) { ul.appendChild(carte(r)); });
    $('rt-compte').textContent = l.length === 1 ? txt('n1') : txt('n').replace('%n', nf.format(l.length));
    $('rt-compte').hidden = !tout.length;
    $('rt-vide').textContent = tout.length ? txt('aucun_filtre') : txt('aucun');
    $('rt-vide').hidden = l.length > 0;
  };
  var remplirSelect = function (sel, valeurs) {
    var garde = sel.value;
    while (sel.options.length > 1) sel.remove(1);
    valeurs.forEach(function (v) { var o = el('option', '', typeof v === 'object' ? v.t : String(v)); o.value = typeof v === 'object' ? v.v : String(v); sel.appendChild(o); });
    sel.value = garde;
    if (sel.value !== garde) sel.value = '';
  };
  var montrerEntreprise = function () {
    $('rt-ent').hidden = !f.entreprise;
    if (!f.entreprise) return;
    var r = tout.filter(function (x) { return x.entreprise_id === f.entreprise; })[0];
    $('rt-ent-nom').textContent = noms[f.entreprise] || (r && r.entreprise_nom) || f.entreprise;
  };
  var charger = function () {
    rpc('retours_liste', {}).then(function (l) {
      tout = l || [];
      var villes = {};
      tout.forEach(function (r) { if (r.ville) villes[normal(r.ville)] = villes[normal(r.ville)] || r.ville.trim(); });
      remplirSelect($('rt-ville'), Object.keys(villes).sort().map(function (k) { return { v: k, t: villes[k] }; }));
      var annees = {};
      tout.forEach(function (r) { annees[r.annee] = 1; });
      remplirSelect($('rt-annee'), Object.keys(annees).sort().reverse());
      montrerEntreprise();
      dessiner();
      carteStages();
    }).catch(function (e) {
      if (e && e.statut === 401) { $('rt-zone').hidden = true; $('rt-connexion').hidden = false; return; }
      if (e && e.statut === 403) { verrouiller(); return; }
      $('rt-vide').textContent = txt('aucun'); $('rt-vide').hidden = false;
    });
    api('/rest/v1/retours_stage?select=id&statut=eq.en_attente').then(function (l) {
      var n = (l || []).length;
      $('rt-attente').textContent = n ? txt('en_attente').replace('%n', String(n)) : '';
      $('rt-attente').hidden = !n;
    }).catch(function () { /* rien */ });
  };

  /* ---------- Carte des stages (Timo 22 déc.) ----------
     Un point par ville connue (_includes/carte-france.html), sa taille suit le nombre de retours.
     Un appui choisit la ville dans les filtres et revient à la liste. Villes inconnues : listées sous la carte. */
  var VILLES = {};
  try { VILLES = JSON.parse(($('rt-villes') || {}).textContent || '{}'); } catch (er) { VILLES = {}; }
  var sansAccent = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  // « Paris 15e », « Lyon (69) », « Nanterre Cedex », « Saint Denis » : on garde la ville.
  var cleVille = function (s) {
    var v = sansAccent(s).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\bcedex\b.*$/, ' ').replace(/\b\d+\s*(e|er|eme)?\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (VILLES[v]) return v;
    var t = v.replace(/ /g, '-');
    if (VILLES[t]) return t;
    if (/^paris\b/.test(v)) return 'paris';
    if (/defense/.test(v)) return 'la defense';
    return '';
  };
  var SVGNS = 'http://www.w3.org/2000/svg';
  var carteStages = function () {
    var g = $('rt-carte-pts');
    if (!g) return;
    while (g.firstChild) g.removeChild(g.firstChild);
    var parVille = {}, autres = {};
    tout.forEach(function (r) {
      if (!r.ville) return;
      var k = cleVille(r.ville);
      if (k) { parVille[k] = parVille[k] || { n: 0, nom: r.ville.trim(), filtre: normal(r.ville) }; parVille[k].n++; }
      else { var a = r.ville.trim(); autres[a] = (autres[a] || 0) + 1; }
    });
    var cles = Object.keys(parVille);
    $('rt-btn-carte').hidden = !cles.length && !Object.keys(autres).length;
    cles.sort(function (a, b) { return parVille[b].n - parVille[a].n; }).forEach(function (k) {
      var v = parVille[k], p = VILLES[k];
      var a = document.createElementNS(SVGNS, 'g');
      a.setAttribute('class', 'rt-pt');
      a.setAttribute('tabindex', '0');
      a.setAttribute('role', 'button');
      var lib = v.nom + ' · ' + (v.n === 1 ? txt('carte_1') : txt('carte_n').replace('%n', String(v.n)));
      a.setAttribute('aria-label', lib);
      var titre = document.createElementNS(SVGNS, 'title'); titre.textContent = lib; a.appendChild(titre);
      var c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', String(p[0])); c.setAttribute('cy', String(p[1]));
      c.setAttribute('r', String(Math.min(42, 16 + Math.sqrt(v.n) * 7)));
      a.appendChild(c);
      if (v.n > 1) {
        var t = document.createElementNS(SVGNS, 'text');
        t.setAttribute('x', String(p[0])); t.setAttribute('y', String(p[1] + 8));
        t.textContent = String(v.n);
        a.appendChild(t);
      }
      var choisir = function () {
        $('rt-ville').value = v.filtre;
        basculerCarte(false);
        dessiner();
      };
      a.addEventListener('click', choisir);
      a.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choisir(); } });
      g.appendChild(a);
    });
    var la = Object.keys(autres).sort();
    $('rt-carte-autres').textContent = la.length ? txt('carte_autres') + ' ' + la.map(function (x) { return x + ' (' + autres[x] + ')'; }).join(', ') : '';
    $('rt-carte-autres').hidden = !la.length;
  };
  var basculerCarte = function (ouvrir) {
    $('rt-carte').hidden = !ouvrir;
    $('rt-btn-carte').setAttribute('aria-pressed', ouvrir ? 'true' : 'false');
    $('rt-btn-carte').classList.toggle('primary', ouvrir);
    $('rt-liste').hidden = ouvrir;
    $('rt-compte').hidden = ouvrir;
  };
  $('rt-btn-carte').addEventListener('click', function () { basculerCarte($('rt-carte').hidden); });

  $('rt-zone').hidden = false;
  $('rt-btn-filtres').hidden = false;
  $('rt-btn-filtres').addEventListener('click', function () {
    var ouvert = $('rt-filtres').hidden;
    $('rt-filtres').hidden = !ouvert;
    this.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
    this.classList.toggle('primary', ouvert);
  });
  $('rt-cherche').addEventListener('input', dessiner);
  ['rt-tri', 'rt-ville', 'rt-duree', 'rt-note', 'rt-annee', 'rt-tt', 'rt-reco'].forEach(function (id) { $(id).addEventListener('change', dessiner); });
  $('rt-grat-min').addEventListener('input', dessiner);
  $('rt-types').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      f.type = b.getAttribute('data-type');
      $('rt-types').querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      dessiner();
    });
  });
  $('rt-reinit').addEventListener('click', function () {
    $('rt-cherche').value = ''; $('rt-tri').value = 'recent'; $('rt-ville').value = ''; $('rt-duree').value = ''; $('rt-note').value = '0';
    $('rt-annee').value = ''; $('rt-tt').value = ''; $('rt-grat-min').value = ''; $('rt-reco').checked = false;
    f.entreprise = ''; montrerEntreprise(); dessiner();
  });
  $('rt-ent-effacer').addEventListener('click', function () {
    f.entreprise = '';
    if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname);
    montrerEntreprise(); dessiner();
  });

  // Gratification visible (montant, filtre, tri) seulement avec une adresse d'école confirmée.
  var reglerEleve = function () {
    $('rt-ecole').hidden = eleve;
    $('rt-grat-min-l').hidden = !eleve;
    $('rt-tri').querySelectorAll('[data-grat]').forEach(function (o) { o.hidden = !eleve; o.disabled = !eleve; });
  };
  reglerEleve();
  // Retours de stage réservés aux élèves ESTP vérifiés (SQL 31) : sinon l'encart « Réservé aux élèves ESTP ».
  var verrouiller = function () {
    $('rt-zone').hidden = true; $('rt-btn-filtres').hidden = true;
    if ($('rt-ecrire')) $('rt-ecrire').hidden = true;
    if ($('rt-verrou')) $('rt-verrou').hidden = false;
  };
  rpc('est_eleve', {}).then(function (ok) {
    eleve = ok === true;
    if (!eleve) { verrouiller(); return; }
    reglerEleve(); dessiner();
  }).catch(function () { /* rien */ });

  // Noms des fiches entreprises (liste de suggestions du formulaire, liens vers les fiches).
  fetch('/entreprises.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
    noms = j || {};
    var dl = $('rt-ents');
    Object.keys(noms).sort(function (a, b) { return String(noms[a]).localeCompare(String(noms[b]), langue); }).forEach(function (k) {
      var o = el('option'); o.value = noms[k]; dl.appendChild(o);
    });
    if (tout.length) { montrerEntreprise(); dessiner(); }
  }).catch(function () { /* rien */ });

  charger();

  /* ---------- Écrire un retour ---------- */
  var dlg = $('rt-dlg');
  var form = $('rt-form');
  var notes = {};
  form.querySelectorAll('.rt-etoiles').forEach(function (g) {
    var cle = g.getAttribute('data-note');
    var boutons = g.querySelectorAll('button');
    boutons.forEach(function (b) {
      b.addEventListener('click', function () {
        notes[cle] = Number(b.getAttribute('data-v'));
        boutons.forEach(function (x) {
          var v = Number(x.getAttribute('data-v'));
          x.classList.toggle('on', v <= notes[cle]);
          x.setAttribute('aria-checked', v === notes[cle] ? 'true' : 'false');
        });
      });
    });
  });
  var fMsg = $('rt-f-msg');
  var msgForm = function (texte, type) { fMsg.textContent = texte || ''; fMsg.hidden = !texte; fMsg.className = 'full compte-msg' + (type ? ' compte-msg-' + type : ''); };
  var fermer = function () { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); };
  $('rt-ecrire').addEventListener('click', function () {
    form.reset(); notes = {}; msgForm('');
    form.querySelectorAll('.rt-etoiles button').forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
    $('rt-f-annee').value = String(new Date().getFullYear());
    if (f.entreprise && noms[f.entreprise]) $('rt-f-ent').value = noms[f.entreprise];
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    (f.entreprise ? $('rt-f-poste') : $('rt-f-ent')).focus();
  });
  $('rt-f-annuler').addEventListener('click', fermer);
  var nombre = function (id) { var v = $(id).value.trim(); return v === '' ? null : Math.round(Number(v)); };
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var libelle = function (id) { var l = $(id).closest('label'); return l ? l.firstChild.textContent.trim() : ''; };
    var manque = function (id) { msgForm(txt('champ').replace('%c', libelle(id)), 'erreur'); $(id).focus(); };
    var entNom = $('rt-f-ent').value.trim().replace(/\s+/g, ' ');
    if (!entNom) return manque('rt-f-ent');
    var poste = $('rt-f-poste').value.trim();
    if (poste.length < 2) return manque('rt-f-poste');
    var annee = nombre('rt-f-annee');
    if (!annee || annee < 2015 || annee > 2100) return manque('rt-f-annee');
    var dureeM = nombre('rt-f-duree');
    if (!dureeM || dureeM < 1 || dureeM > 36) return manque('rt-f-duree');
    var missions = $('rt-f-missions').value.trim();
    if (missions.length < 30) return manque('rt-f-missions');
    var cles = ['note', 'encadrement', 'ambiance'];
    for (var i = 0; i < cles.length; i++) {
      if (!notes[cles[i]]) { msgForm(txt('champ').replace('%c', txt('f_' + cles[i])), 'erreur'); return; }
    }
    var heures = nombre('rt-f-heures');
    var grat = nombre('rt-f-grat');
    var id = '';
    var n = normal(entNom);
    Object.keys(noms).some(function (k) { if (normal(noms[k]) === n) { id = k; entNom = noms[k]; return true; } return false; });
    var corps = {
      entreprise_id: id, entreprise_nom: entNom.slice(0, 120), poste: poste.slice(0, 120), type_stage: $('rt-f-type').value,
      ville: $('rt-f-ville').value.trim().slice(0, 80), annee: annee, mois_debut: nombre('rt-f-mois'), duree_mois: dureeM,
      missions: missions.slice(0, 2000), encadrement: notes.encadrement, ambiance: notes.ambiance, note: notes.note,
      gratification: grat != null && grat >= 0 && grat <= 10000 ? grat : null,
      heures_semaine: heures != null && heures >= 10 && heures <= 80 ? heures : null,
      teletravail: $('rt-f-tt').value, avantages: $('rt-f-avantages').value.trim().slice(0, 300),
      conseil: $('rt-f-conseil').value.trim().slice(0, 800), recommande: $('rt-f-reco').checked, anonyme: $('rt-f-anonyme').checked
    };
    var b = $('rt-f-envoyer');
    b.disabled = true;
    msgForm('');
    api('/rest/v1/retours_stage', { method: 'POST', body: corps, prefer: 'return=minimal' }).then(function () {
      fermer();
      message(txt('envoye'), 'ok');
      charger();
    }).catch(function (e) {
      if (e && (e.statut === 403 || /row-level security/.test(e.message || ''))) msgForm(eleve ? txt('trop') : txt('ecole_requise'), 'erreur');
      else msgForm(txt('erreur'), 'erreur');
    }).then(function () { b.disabled = false; });
  });
})();
