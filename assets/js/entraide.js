/* Entraide (Timo, 22 déc. 2026) : page /entraide/.
   Logements et colocs entre élèves, fiches et annales rangées par spécialité, matière et dossier. Réservé aux élèves ESTP vérifiés (SQL 48 et 49).
   Tout paraît tout de suite ; masqué après 3 signalements. Fichiers dans le seau privé « entraide » (un dossier par élève).
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement et textContent seulement. */
(function () {
  'use strict';
  var racine = document.getElementById('ed');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var CLE = 'sb-unongkmijrgveiwumrmt-auth-token';
  // Adresse du stockage prise dans une liste fixe (jamais construite à partir du texte de la page, CodeQL).
  var SUPA = { 'https://unongkmijrgveiwumrmt.supabase.co': 'https://unongkmijrgveiwumrmt.supabase.co' };

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var normal = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var T = {};
  try { T = JSON.parse($('ed-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  var langue = racine.getAttribute('data-langue') || 'fr';
  var PREFIXE = ({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)] || '';

  var session = function () {
    try {
      if (window.localStorage.getItem('impact-role') === 'entreprise') return null;
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.user ? s : null;
    } catch (e) { return null; }
  };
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
  // o.fichier : envoi brut (Blob) avec son type ; sinon JSON.
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle) };
      var corps;
      if (o.fichier) { h['Content-Type'] = o.type; h['x-upsert'] = 'false'; corps = o.fichier; }
      else if (o.body !== undefined) { h['Content-Type'] = 'application/json'; corps = JSON.stringify(o.body); }
      if (o.prefer) h.Prefer = o.prefer;
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: corps });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; err.code = d && d.code; throw err; }
        return d;
      });
    });
  };
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };

  var boiteMsg = $('ed-msg');
  var minuteur = null;
  var message = function (texte, type) {
    boiteMsg.textContent = texte || '';
    boiteMsg.className = 'compte-msg ae-toast' + (type ? ' compte-msg-' + type : '');
    boiteMsg.hidden = !texte;
    clearTimeout(minuteur);
    if (texte) minuteur = setTimeout(function () { boiteMsg.hidden = true; }, 3500);
  };
  var allerConnexion = function () {
    try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (e) { /* rien */ }
    window.location.href = PREFIXE + '/mon-profil/';
  };

  var s0 = session();
  if (!s0) {
    $('ed-connexion').hidden = false;
    $('ed-ajouter').addEventListener('click', allerConnexion);
    return;
  }
  var moi = String(s0.user.id || '');
  if (!/^[0-9a-f-]{36}$/.test(moi)) moi = '';

  /* ---------- Formats ---------- */
  var nf, fMois, fJour, rel;
  try { nf = new Intl.NumberFormat(langue); } catch (e) { nf = { format: String }; }
  try { fMois = new Intl.DateTimeFormat(langue, { month: 'long', year: 'numeric' }); } catch (e) { fMois = null; }
  try { fJour = new Intl.DateTimeFormat(langue, { day: 'numeric', month: 'short' }); } catch (e) { fJour = null; }
  try { rel = new Intl.RelativeTimeFormat(langue, { numeric: 'auto' }); } catch (e) { rel = null; }
  var depuis = function (iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var j = Math.round((d - Date.now()) / 86400000);
    if (rel && j > -7) return rel.format(j, 'day');
    return fJour ? fJour.format(d) : d.toISOString().slice(0, 10);
  };
  var moisDe = function (ymd) {
    var m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(ymd || ''));
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    return fMois ? fMois.format(d) : m[2] + '/' + m[1];
  };
  var taille = function (o) { o = Number(o) || 0; return o >= 1048576 ? nf.format(Math.round(o / 104857.6) / 10) + ' Mo' : nf.format(Math.max(1, Math.round(o / 1024))) + ' Ko'; };

  /* ---------- Contact : téléphone → WhatsApp, adresse → mail, sinon texte ---------- */
  var lienContact = function (c) {
    c = String(c || '').trim();
    var chiffres = c.replace(/[\s.\-()]/g, '');
    if (/^(\+|00)?\d{9,15}$/.test(chiffres)) {
      var n = chiffres.replace(/^00/, '').replace(/^\+/, '');
      if (/^0\d{9}$/.test(n)) n = '33' + n.slice(1);
      if (/^\d{9,15}$/.test(n)) return 'https://wa.me/' + n;
    }
    if (/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,24}$/.test(c)) return 'mailto:' + encodeURIComponent(c).replace(/%40/g, '@');
    return '';
  };

  // Filtre de mots de la base (SQL 50).
  var motRefuse = function (e) { return !!e && /mots refuses/.test(e.message || ''); };

  /* ---------- Boutons communs ---------- */
  var boutonConfirme = function (cls, texte, action, question) {
    var b = el('button', 'ae-petit-btn ' + cls, texte);
    b.type = 'button';
    b.addEventListener('click', function () {
      if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = question || txt('confirmer'); return; }
      b.disabled = true;
      action().catch(function () { b.disabled = false; message(txt('erreur'), 'erreur'); });
    });
    return b;
  };
  var pied = function (x, cible, retirer) {
    var p = el('p', 'ed-pied');
    p.appendChild(el('span', 'ed-auteur', [x.auteur, depuis(x.cree_le)].filter(Boolean).join(' · ')));
    if (x.masque) p.appendChild(el('span', 'tag ed-masque', txt('masque')));
    if (x.mien) p.appendChild(boutonConfirme('pi pi-corbeille', txt('retirer'), retirer));
    else {
      p.appendChild(boutonConfirme('pi pi-drapeau ed-signaler', txt('signaler'), function () {
        return rpc('entraide_signaler', { p_cible: cible, p_id: Number(x.id) }).then(function () {
          message(txt('signale'));
          if (cible === 'logement') chargerLog(); else chargerFic();
        });
      }));
      // Bloquer la personne (SQL 50) : ses annonces et ses documents disparaissent pour moi.
      p.appendChild(boutonConfirme('pi pi-bloquer ed-signaler', txt('bloquer'), function () {
        return rpc('bloquer_auteur', { p_type: cible, p_id: Number(x.id) }).then(function () {
          message(txt('bloque'));
          chargerLog(); chargerFic();
        });
      }, txt('bloquer_sur')));
    }
    return p;
  };

  /* ---------- Logements ---------- */
  var logs = [];
  var fl = { type: '', campus: '' };
  var carteLog = function (x) {
    var li = el('li', 'ed-carte ed-t-' + (/^(propose|cherche|coloc)$/.test(x.type) ? x.type : 'propose'));
    var haut = el('p', 'ed-haut');
    haut.appendChild(el('span', 'ed-badge', txt('t_' + x.type)));
    haut.appendChild(el('span', 'ed-lieu', [txt('c_' + x.campus), x.ville].filter(Boolean).join(' · ')));
    li.appendChild(haut);
    li.appendChild(el('h3', 'ed-titre', x.titre));
    var puces = el('p', 'rt-puces');
    if (x.loyer != null) puces.appendChild(el('span', 'rt-puce ed-puce-loyer', nf.format(x.loyer) + ' ' + txt('par_mois')));
    if (x.debut) puces.appendChild(el('span', 'rt-puce', txt('des').replace('%m', moisDe(x.debut))));
    if (x.meuble) puces.appendChild(el('span', 'rt-puce', txt('meuble')));
    if (puces.firstChild) li.appendChild(puces);
    if (x.texte) li.appendChild(el('p', 'ed-texte', x.texte));
    var c = el('p', 'ed-contact');
    var lien = lienContact(x.contact);
    if (lien) {
      var a = el('a', 'btn small primary pi pi-envoyer', txt('contacter'));
      a.href = lien;
      if (lien.indexOf('https:') === 0) { a.target = '_blank'; a.rel = 'noopener'; }
      c.appendChild(a);
    }
    c.appendChild(el('span', 'ed-contact-t', x.contact));
    li.appendChild(c);
    li.appendChild(pied(x, 'logement', function () {
      return api('/rest/v1/entraide_logements?id=eq.' + Number(x.id), { method: 'DELETE' }).then(chargerLog);
    }));
    return li;
  };
  var dessinerLog = function () {
    fl.campus = $('ed-campus').value;
    var l = logs.filter(function (x) { return (!fl.type || x.type === fl.type) && (!fl.campus || x.campus === fl.campus); });
    var ul = $('ed-log-liste');
    vider(ul);
    l.forEach(function (x) { ul.appendChild(carteLog(x)); });
    $('ed-log-n').textContent = l.length === 1 ? txt('n_log1') : txt('n_log').replace('%n', nf.format(l.length));
    $('ed-log-n').hidden = !logs.length;
    $('ed-log-vide').textContent = logs.length ? txt('vide_filtre') : txt('vide_log');
    $('ed-log-vide').hidden = l.length > 0;
  };
  var chargerLog = function () {
    return rpc('entraide_logements_liste', {}).then(function (l) { logs = l || []; dessinerLog(); }).catch(erreurListe);
  };

  /* ---------- Fiches et annales ---------- */
  var fics = [];
  var ff = { type: '' };
  var ouvrir = function (x, bouton) {
    var propre = String(x.chemin || '').split('/').filter(function (s) { return /^[\w.-]+$/.test(s); }).map(encodeURIComponent).join('/');
    var base = SUPA[cfg.url];
    if (!propre || !base) return;
    var fen = window.open('', '_blank');
    bouton.disabled = true;
    api('/storage/v1/object/sign/entraide/' + propre, { method: 'POST', body: { expiresIn: 600 } }).then(function (d) {
      var u = d && (d.signedURL || d.signedUrl);
      if (!u || !/^\/object\/sign\/entraide\/[\w./%-]+\?token=[\w.-]+$/.test(u)) throw new Error('lien');
      if (fen) { fen.opener = null; fen.location.href = base + '/storage/v1' + u; } else window.location.href = base + '/storage/v1' + u;
      if (!x.mien) rpc('entraide_ouverte', { p_id: Number(x.id) }).catch(function () { /* rien */ });
    }).catch(function () { if (fen) fen.close(); message(txt('erreur'), 'erreur'); }).then(function () { bouton.disabled = false; });
  };
  var carteFic = function (x) {
    var li = el('li', 'ed-carte ed-f-' + (/^(fiche|annale|corrige|exercices)$/.test(x.type) ? x.type : 'fiche'));
    var haut = el('p', 'ed-haut');
    haut.appendChild(el('span', 'ed-badge', txt('t_' + x.type)));
    haut.appendChild(el('span', 'ed-lieu', [cheminDe(x.dossier_id).slice(-2).map(function (d) { return d.nom; }).join(' › ') || x.matiere, txt('a_' + x.annee)].filter(Boolean).join(' · ')));
    li.appendChild(haut);
    li.appendChild(el('h3', 'ed-titre', x.titre));
    var c = el('p', 'ed-contact');
    var b = el('button', 'btn small primary pi pi-oeil', txt('ouvrir'));
    b.type = 'button';
    b.addEventListener('click', function () { ouvrir(x, b); });
    c.appendChild(b);
    var info = [/\.pdf$/.test(x.chemin) ? 'PDF' : 'Photo', x.taille ? taille(x.taille) : ''];
    var n = Number(x.telechargements) || 0;
    if (n) info.push(n === 1 ? txt('ouvertures1') : txt('ouvertures').replace('%n', nf.format(n)));
    c.appendChild(el('span', 'ed-contact-t', info.filter(Boolean).join(' · ')));
    li.appendChild(c);
    li.appendChild(pied(x, 'fiche', function () {
      var propre = String(x.chemin || '').split('/').filter(function (s) { return /^[\w.-]+$/.test(s); }).map(encodeURIComponent).join('/');
      return api('/storage/v1/object/entraide/' + propre, { method: 'DELETE' }).catch(function () { /* fichier déjà parti */ })
        .then(function () { return api('/rest/v1/entraide_fiches?id=eq.' + Number(x.id), { method: 'DELETE' }); }).then(chargerFic);
    }));
    return li;
  };
  /* Rangement : spécialité > matière > dossier. Tout élève peut en créer ; « ici » = dossier ouvert (0 = racine). */
  var dossiers = [], parId = {}, ici = 0;
  var ENFANT = { '': 'specialite', specialite: 'matiere', matiere: 'dossier' };
  var enfants = function (id) { return dossiers.filter(function (d) { return (d.parent_id || 0) === id; }); };
  var cheminDe = function (id) {
    var l = [], d = parId[id], n = 0;
    while (d && n < 4) { l.unshift(d); d = parId[d.parent_id]; n += 1; }
    return l;
  };
  var compter = function (id) {
    return fics.filter(function (x) { return cheminDe(x.dossier_id).some(function (d) { return d.id === id; }); }).length;
  };
  var aller = function (id, ecrire) {
    ici = parId[id] ? id : 0;
    $('ed-cherche').value = '';
    dessinerFic();
    if (ecrire) {
      try { window.history.pushState({ d: ici }, '', window.location.pathname + '?onglet=fiches' + (ici ? '&d=' + ici : '')); } catch (e) { /* rien */ }
    }
  };
  var dessinerFil = function () {
    var nav = $('ed-fil');
    vider(nav);
    var pas = cheminDe(ici);
    nav.hidden = !pas.length;
    [{ id: 0, nom: txt('toutes_spe') }].concat(pas).forEach(function (d, i, l) {
      if (i === l.length - 1) { var s = el('span', 'ed-fil-ici', d.nom); s.setAttribute('aria-current', 'page'); nav.appendChild(s); return; }
      var b = el('button', 'ed-fil-b', d.nom);
      b.type = 'button';
      b.addEventListener('click', function () { aller(d.id, true); });
      nav.appendChild(b);
    });
    var d = parId[ici];
    if (!d) return;
    if (d.mien && !enfants(ici).length && !compter(ici)) {
      nav.appendChild(boutonConfirme('pi pi-corbeille ed-fil-act', txt('retirer'), function () {
        return rpc('entraide_dossier_retirer', { p_id: ici }).then(function () { ici = d.parent_id || 0; return chargerFic(); });
      }));
    } else if (d.signalable) {
      nav.appendChild(boutonConfirme('pi pi-drapeau ed-signaler ed-fil-act', txt('signaler'), function () {
        return rpc('entraide_signaler', { p_cible: 'dossier', p_id: ici }).then(function () { message(txt('signale')); return chargerFic(); });
      }));
    }
  };
  var tuile = function (d, avecChemin) {
    var li = el('li');
    var b = el('button', 'ed-dossier ed-n-' + d.niveau);
    b.type = 'button';
    b.appendChild(el('span', 'ed-dossier-t', d.nom));
    var n = compter(d.id);
    var sous = avecChemin ? cheminDe(d.parent_id).map(function (x) { return x.nom; }).join(' › ') : '';
    b.appendChild(el('span', 'ed-dossier-n', [sous, n === 1 ? txt('n_fic1') : n ? txt('n_fic').replace('%n', nf.format(n)) : ''].filter(Boolean).join(' · ')));
    b.addEventListener('click', function () { aller(d.id, true); });
    li.appendChild(b);
    return li;
  };
  var dessinerFic = function () {
    var q = normal($('ed-cherche').value.trim());
    var an = $('ed-annee').value;
    var d = parId[ici];
    dessinerFil();
    if (q) $('ed-fil').hidden = true;
    // Dossiers : ceux d'ici, ou tous ceux qui portent le mot cherché.
    var ud = $('ed-dossiers');
    vider(ud);
    var ld = q ? dossiers.filter(function (x) { return normal(x.nom).indexOf(q) !== -1; }).slice(0, 12) : enfants(ici);
    ld.forEach(function (x) { ud.appendChild(tuile(x, !!q)); });
    var niveau = q ? '' : ENFANT[d ? d.niveau : ''];
    if (niveau) {
      var li = el('li'), plus = el('button', 'ed-dossier ed-dossier-plus pi pi-plus', txt('n_' + niveau));
      plus.type = 'button';
      plus.addEventListener('click', function () { creerIci(niveau); });
      li.appendChild(plus);
      ud.appendChild(li);
    }
    // Documents : ceux du dossier ouvert ; à la racine, les derniers déposés.
    var base = q ? fics.filter(function (x) { return normal(cheminDe(x.dossier_id).map(function (y) { return y.nom; }).join(' ') + ' ' + x.titre).indexOf(q) !== -1; })
      : ici ? fics.filter(function (x) { return x.dossier_id === ici; }) : fics.slice(0, 4);
    var filtrable = !!(q || ici) && base.length > 1;
    $('ed-fic-filtres').hidden = !filtrable;
    var l = filtrable ? base.filter(function (x) { return (!ff.type || x.type === ff.type) && (!an || x.annee === an); }) : base;
    var ul = $('ed-fic-liste');
    vider(ul);
    l.forEach(function (x) { ul.appendChild(carteFic(x)); });
    var rangeable = !!d && d.niveau !== 'specialite';
    $('ed-fic-n').textContent = !q && !ici ? txt('derniers') : l.length === 1 ? txt('n_fic1') : txt('n_fic').replace('%n', nf.format(l.length));
    $('ed-fic-n').hidden = !base.length;
    $('ed-fic-vide').textContent = q || base.length ? txt('vide_filtre') : rangeable ? txt('vide_fic') : ici ? txt('vide_spe') : '';
    $('ed-fic-vide').hidden = l.length > 0 || (q ? ld.length > 0 : !rangeable && (!ici || ld.length > 0));
    $('ed-deposer-p').hidden = !!q || !rangeable;
  };
  var chargerFic = function () {
    return Promise.all([rpc('entraide_dossiers_liste', {}), rpc('entraide_fiches_liste', {})]).then(function (r) {
      dossiers = r[0] || [];
      fics = r[1] || [];
      parId = {};
      dossiers.sort(function (a, b) { return a.nom.localeCompare(b.nom, langue, { numeric: true }); }).forEach(function (d) { parId[d.id] = d; });
      if (!parId[ici]) ici = 0;
      dessinerFic();
    }).catch(erreurListe);
  };

  /* ---------- Accès ---------- */
  var bloque = false;
  var erreurListe = function (e) {
    if (bloque) return;
    if (e && e.statut === 401) { bloque = true; $('ed-zone').hidden = true; $('ed-connexion').hidden = false; return; }
    if (e && (e.statut === 403 || e.code === '42501')) { bloque = true; verrouiller(); return; }
    message(txt('erreur'), 'erreur');
  };
  var verrouiller = function () {
    $('ed-zone').hidden = true;
    var v = $('ed-verrou');
    if (v) v.hidden = false;
    $('ed-ajouter').hidden = true;
  };

  /* ---------- Onglets (?onglet=fiches) ---------- */
  var params = new URLSearchParams(window.location.search);
  var onglet = params.get('onglet') === 'fiches' ? 'fic' : 'log';
  ici = Number(params.get('d')) || 0;
  window.addEventListener('popstate', function () {
    var q = new URLSearchParams(window.location.search);
    montrer(q.get('onglet') === 'fiches' ? 'fic' : 'log', false);
    aller(Number(q.get('d')) || 0, false);
  });
  var montrer = function (o, ecrire) {
    onglet = o;
    ['log', 'fic'].forEach(function (k) {
      var b = $('ed-o-' + k);
      b.setAttribute('aria-selected', k === o ? 'true' : 'false');
      b.tabIndex = k === o ? 0 : -1;
      $('ed-p-' + k).hidden = k !== o;
    });
    var titre = o === 'fic' ? txt('dl_fic') : txt('dl_log');
    $('ed-ajouter').setAttribute('aria-label', titre);
    $('ed-ajouter').title = titre;
    if (ecrire) {
      try { window.history.replaceState(null, '', window.location.pathname + (o === 'fic' ? '?onglet=fiches' + (ici ? '&d=' + ici : '') : '')); } catch (e) { /* rien */ }
    }
  };
  ['log', 'fic'].forEach(function (k) {
    $('ed-o-' + k).addEventListener('click', function () { montrer(k, true); });
    $('ed-o-' + k).addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { var a = k === 'log' ? 'fic' : 'log'; montrer(a, true); $('ed-o-' + a).focus(); }
    });
  });
  var puces = function (id, rappel) {
    $(id).querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        $(id).querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        rappel(b.getAttribute('data-v') || '');
      });
    });
  };
  puces('ed-types', function (v) { fl.type = v; dessinerLog(); });
  puces('ed-ftypes', function (v) { ff.type = v; dessinerFic(); });
  $('ed-campus').addEventListener('change', dessinerLog);
  $('ed-annee').addEventListener('change', dessinerFic);
  $('ed-cherche').addEventListener('input', dessinerFic);

  /* ---------- Dialogues ---------- */
  var ouvrirDlg = function (d) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
  var fermerDlg = function (d) { if (d.close) d.close(); else d.removeAttribute('open'); };
  document.querySelectorAll('.ed-dlg [data-fermer]').forEach(function (b) {
    b.addEventListener('click', function () { fermerDlg(b.closest('dialog')); });
  });
  var msgDlg = function (id, texte, type) { var m = $(id); m.textContent = texte || ''; m.hidden = !texte; m.className = 'full compte-msg' + (type ? ' compte-msg-' + type : ''); };

  // Mois de disponibilité : les 12 prochains mois (jamais d'heure ni de format américain).
  (function () {
    var sel = $('ed-l-debut');
    var d = new Date();
    for (var i = 0; i < 12; i++) {
      var m = new Date(d.getFullYear(), d.getMonth() + i, 1);
      var o = el('option', '', fMois ? fMois.format(m) : (m.getMonth() + 1) + '/' + m.getFullYear());
      o.value = m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0') + '-01';
      sel.appendChild(o);
    }
  })();
  var typeLog = 'propose';
  $('ed-l-type').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      typeLog = b.getAttribute('data-v');
      $('ed-l-type').querySelectorAll('button').forEach(function (x) { var on = x === b; x.setAttribute('aria-checked', on ? 'true' : 'false'); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    });
  });

  $('ed-ajouter').addEventListener('click', function () {
    if (onglet === 'fic') {
      ouvrirDepot();
    } else {
      msgDlg('ed-l-msg', '');
      var c = $('ed-campus').value;
      if (c) $('ed-l-campus').value = c;
      ouvrirDlg($('ed-dlg-log'));
    }
  });

  $('ed-form-log').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var titre = $('ed-l-titre').value.trim(), contact = $('ed-l-contact').value.trim();
    if (titre.length < 3 || contact.length < 3) { msgDlg('ed-l-msg', txt('err_champs'), 'erreur'); return; }
    var loyer = $('ed-l-loyer').value === '' ? null : Math.max(0, Math.min(5000, Math.round(Number($('ed-l-loyer').value) || 0)));
    var b = $('ed-l-ok');
    b.disabled = true;
    msgDlg('ed-l-msg', txt('envoi'));
    api('/rest/v1/entraide_logements', { method: 'POST', prefer: 'return=minimal', body: {
      type: typeLog, campus: $('ed-l-campus').value, ville: $('ed-l-ville').value.trim(), titre: titre,
      texte: $('ed-l-texte').value.trim(), loyer: loyer, debut: $('ed-l-debut').value || null,
      meuble: $('ed-l-meuble').checked, contact: contact
    } }).then(function () {
      fermerDlg($('ed-dlg-log'));
      $('ed-form-log').reset();
      message(txt('ok_log'));
      return chargerLog();
    }).catch(function (e) {
      msgDlg('ed-l-msg', motRefuse(e) ? txt('err_mots') : e && (e.statut === 403 || e.code === '42501') ? txt('err_limite_log') : txt('erreur'), 'erreur');
    }).then(function () { b.disabled = false; });
  });

  /* Créer une spécialité, une matière ou un dossier à l'endroit ouvert. Un nom déjà pris ouvre simplement l'existant. */
  var creerIci = function (niveau) {
    $('ed-form-dos').reset(); msgDlg('ed-d-msg', '');
    $('ed-d-t').textContent = txt('n_' + niveau);
    $('ed-d-nom').placeholder = txt('d_ph_' + niveau);
    ouvrirDlg($('ed-dlg-dos'));
    $('ed-d-nom').focus();
  };
  var creerDossier = function (parent, nom) { return rpc('entraide_dossier_creer', { p_parent: parent || null, p_nom: nom }); };
  var erreurDossier = function (e) { return motRefuse(e) ? txt('err_mots') : e && /limite/.test(e.message) ? txt('err_limite_fic') : e && e.message === 'nom' ? txt('err_nom') : txt('erreur'); };
  $('ed-form-dos').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nom = $('ed-d-nom').value.trim();
    if (nom.length < 2) { msgDlg('ed-d-msg', txt('err_nom'), 'erreur'); return; }
    var b = $('ed-d-ok');
    b.disabled = true;
    creerDossier(ici, nom).then(function (id) {
      fermerDlg($('ed-dlg-dos'));
      return chargerFic().then(function () { aller(Number(id), true); });
    }).catch(function (e) { msgDlg('ed-d-msg', erreurDossier(e), 'erreur'); }).then(function () { b.disabled = false; });
  });

  /* Dépôt : on part du dossier ouvert ; « + Nouvelle… » dans une liste fait apparaître un champ. */
  var NIVEAUX = ['specialite', 'matiere', 'dossier'];
  var remplirNiveau = function (i, parent, valeur) {
    var k = NIVEAUX[i], sel = $('ed-s-' + k);
    vider(sel);
    var opt = function (v, t) { var o = el('option', '', t); o.value = v; sel.appendChild(o); };
    opt('', txt(k === 'dossier' ? 'sans_dossier' : 'choisir_opt'));
    if (parent !== null) enfants(parent).forEach(function (d) { opt(String(d.id), d.nom); });
    opt('+', '+ ' + txt('n_' + k));
    sel.value = valeur || '';
  };
  var majNiveaux = function (depuis) {
    NIVEAUX.forEach(function (k, i) {
      var v = i ? $('ed-s-' + NIVEAUX[i - 1]).value : '0';
      if (i > depuis) remplirNiveau(i, v === '+' || v === '' ? null : Number(v), v === '+' && k === 'matiere' ? '+' : '');
      $('ed-n-' + k).hidden = i > 0 && (!v || $('ed-n-' + NIVEAUX[i - 1]).hidden);
      $('ed-nl-' + k).hidden = $('ed-s-' + k).value !== '+';
    });
  };
  NIVEAUX.forEach(function (k, i) {
    $('ed-s-' + k).addEventListener('change', function () { majNiveaux(i); if (this.value === '+') $('ed-ni-' + k).focus(); });
  });
  var majFichiers = function () {
    var n = ($('ed-f-fichier').files || []).length;
    $('ed-f-nom').textContent = n === 1 ? $('ed-f-fichier').files[0].name : n ? txt('n_fichiers').replace('%n', n) : txt('f_aucun');
    $('ed-f-titre-l').hidden = n > 1;
    $('ed-f-multi').hidden = n < 2;
  };
  var ouvrirDepot = function () {
    $('ed-form-fic').reset(); majFichiers(); msgDlg('ed-f-msg', '');
    var pas = cheminDe(ici);
    remplirNiveau(0, 0, pas[0] ? String(pas[0].id) : '');
    majNiveaux(0);
    [1, 2].forEach(function (i) { if (pas[i]) { $('ed-s-' + NIVEAUX[i]).value = String(pas[i].id); majNiveaux(i); } });
    ouvrirDlg($('ed-dlg-fic'));
  };
  $('ed-deposer').addEventListener('click', ouvrirDepot);
  $('ed-f-fichier').addEventListener('change', majFichiers);
  // RGPD (Timo, 25 déc. 2026) : avant l'envoi, un PDF perd ses infos cachées (auteur, logiciel, commentaires, pièces jointes, lieu des photos).
  // Les pages sont recopiées dans un PDF neuf ; un PDF protégé par mot de passe ne peut pas l'être : il est refusé.
  var CACHEES = ['Metadata', 'PieceInfo', 'LastModified', 'Thumb'];
  // JPEG dans un PDF : on retire les blocs EXIF, XMP, IPTC et les commentaires, sans toucher à l'image.
  var jpegPropre = function (o) {
    if (o.length < 4 || o[0] !== 0xFF || o[1] !== 0xD8) return o;
    var gardes = [o.subarray(0, 2)], i = 2, total = 2, retire = false;
    while (i + 4 <= o.length && o[i] === 0xFF) {
      var m = o[i + 1];
      if (m === 0xDA) break;
      var fin = i + 2 + (o[i + 2] << 8) + o[i + 3];
      if (fin <= i + 3 || fin > o.length) return o;
      if (m === 0xE1 || m === 0xED || m === 0xFE) retire = true;
      else { gardes.push(o.subarray(i, fin)); total += fin - i; }
      i = fin;
    }
    if (!retire) return o;
    gardes.push(o.subarray(i)); total += o.length - i;
    var s = new Uint8Array(total), p = 0;
    gardes.forEach(function (g) { s.set(g, p); p += g.length; });
    return s;
  };
  var pdfPropre = function (f) {
    return Promise.all([import('/assets/js/lib/pdf-lib-1.17.1.esm.js'), f.arrayBuffer()]).then(function (x) {
      var L = x[0], nom = function (n) { return L.PDFName.of(n); };
      return Promise.all([L.PDFDocument.load(x[1], { updateMetadata: false }), L.PDFDocument.create({ updateMetadata: false })]).then(function (d) {
        var neuf = d[1];
        // Avant la copie : ce qui n'est plus relié à une page ne part pas dans le PDF neuf.
        d[0].context.enumerateIndirectObjects().forEach(function (e) {
          var dict = e[1] instanceof L.PDFDict ? e[1] : e[1] && e[1].dict;
          if (dict) CACHEES.forEach(function (c) { dict.delete(nom(c)); });
        });
        // Commentaires, tampons et champs remplis (souvent signés) : retirés avant la copie, seuls les liens restent.
        d[0].getPages().forEach(function (pg) {
          var notes = pg.node.Annots();
          if (!notes) return;
          for (var i = notes.size() - 1; i >= 0; i--) {
            var a = notes.lookup(i);
            if (!(a instanceof L.PDFDict) || a.get(nom('Subtype')) !== nom('Link')) notes.remove(i);
          }
        });
        return neuf.copyPages(d[0], d[0].getPageIndices()).then(function (pages) {
          pages.forEach(function (pg) { neuf.addPage(pg); });
          neuf.context.enumerateIndirectObjects().forEach(function (e) {
            var o = e[1];
            if (!(o instanceof L.PDFRawStream) || o.dict.get(nom('Filter')) !== nom('DCTDecode')) return;
            var b = jpegPropre(o.contents);
            if (b !== o.contents) neuf.context.assign(e[0], L.PDFRawStream.of(o.dict, b));
          });
          return neuf.save({ addDefaultPage: false, updateFieldAppearances: false });
        });
      });
    }).then(function (o) { return new Blob([o], { type: 'application/pdf' }); });
  };
  // PDF nettoyé ; photo recompressée en JPEG (2000 px au plus, sans le lieu ni l'appareil).
  var preparer = function (f) {
    if (!f) return Promise.resolve(null);
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      if (f.size > 10485760) return Promise.resolve(null);
      return pdfPropre(f).then(function (b) { return b.size <= 10485760 ? { blob: b, ext: 'pdf', type: 'application/pdf' } : null; }).catch(function (x) {
        var e = new Error('pdf'); e.fichier = true; e.protege = /encrypt/i.test(String(x && x.message)); throw e;
      });
    }
    if (!/^image\//.test(f.type) || !window.createImageBitmap) return Promise.resolve(null);
    return createImageBitmap(f).then(function (img) {
      var r = Math.min(1, 2000 / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      var ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.85); });
    }).then(function (b) { return b && b.size <= 10485760 ? { blob: b, ext: 'jpg', type: 'image/jpeg' } : null; }).catch(function () { return null; });
  };
  var hasard = function () {
    var a = new Uint8Array(6), s = '', alpha = 'abcdefghijklmnopqrstuvwxyz0123456789';
    (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); });
    for (var i = 0; i < 6; i++) s += alpha[a[i] % 36];
    return s;
  };
  var titreDe = function (f) {
    var t = String(f.name || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    return t.length >= 3 ? t : (txt('t_' + $('ed-f-type').value) + ' ' + t).trim();
  };
  var deposer = function (f, titre, dossier) {
    return preparer(f).then(function (p) {
      if (!p) { var e = new Error('fichier'); e.fichier = true; throw e; }
      var chemin = moi + '/' + Date.now() + '-' + hasard() + '.' + p.ext;
      return api('/storage/v1/object/entraide/' + chemin, { method: 'POST', fichier: p.blob, type: p.type }).then(function () {
        return api('/rest/v1/entraide_fiches', { method: 'POST', prefer: 'return=minimal', body: {
          dossier_id: dossier, matiere: '-', type: $('ed-f-type').value, annee: $('ed-f-annee').value, titre: titre, chemin: chemin, taille: p.blob.size
        } }).catch(function (e) {
          // Fiche refusée (limite du jour) : on retire le fichier déjà envoyé.
          return api('/storage/v1/object/entraide/' + chemin, { method: 'DELETE' }).catch(function () { /* rien */ }).then(function () { throw e; });
        });
      });
    });
  };
  $('ed-form-fic').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var liste = Array.prototype.slice.call($('ed-f-fichier').files || []);
    if (!liste.length) { msgDlg('ed-f-msg', txt('err_fichier'), 'erreur'); return; }
    // Chaque niveau : un dossier existant, ou un nom à créer.
    var vals = NIVEAUX.map(function (k) { var v = $('ed-n-' + k).hidden ? '' : $('ed-s-' + k).value; return v === '+' ? { nom: $('ed-ni-' + k).value.trim() } : { id: Number(v) || 0 }; });
    var manque = vals.some(function (v, i) { return v.nom !== undefined ? v.nom.length < 2 : i < 2 && !v.id; });
    if (manque) { msgDlg('ed-f-msg', txt('err_ranger'), 'erreur'); return; }
    if (!$('ed-f-droit').checked) { msgDlg('ed-f-msg', txt('err_droit'), 'erreur'); return; }
    if (!moi) { allerConnexion(); return; }
    var seul = liste.length === 1 ? $('ed-f-titre').value.trim() : '';
    var b = $('ed-f-ok');
    b.disabled = true;
    msgDlg('ed-f-msg', txt('envoi'));
    var fini = 0, refuses = 0, proteges = 0, cible = 0;
    vals.reduce(function (p, v) {
      return p.then(function (parent) {
        if (v.nom === undefined) return v.id || parent;
        return creerDossier(parent, v.nom).then(Number);
      });
    }, Promise.resolve(0)).then(function (id) {
      cible = id;
      return liste.reduce(function (p, f, i) {
        return p.then(function () {
          if (liste.length > 1) msgDlg('ed-f-msg', txt('envoi_n').replace('%i', i + 1).replace('%n', liste.length));
          return deposer(f, seul.length >= 3 ? seul : titreDe(f), cible).then(function () { fini += 1; }, function (e) { if (e && e.fichier) { refuses += 1; if (e.protege) proteges += 1; } else throw e; });
        });
      }, Promise.resolve());
    }).then(function () {
      if (!fini) { var e = new Error('fichier'); e.fichier = true; e.protege = proteges > 0; throw e; }
      fermerDlg($('ed-dlg-fic'));
      message((fini === 1 ? txt('ok_fic') : txt('ok_fics').replace('%n', fini)) + (refuses ? ' ' + txt('err_certains').replace('%n', refuses) : ''), refuses ? 'erreur' : '');
      return chargerFic().then(function () { aller(cible, true); });
    }).catch(function (e) {
      msgDlg('ed-f-msg', motRefuse(e) ? txt('err_mots') : e && e.fichier ? txt(e.protege ? 'err_protege' : 'err_fichier') : e && (e.statut === 403 || e.code === '42501') ? txt('err_limite_fic') : e && e.message === 'nom' ? txt('err_nom') : txt('erreur'), 'erreur');
      if (fini || cible) chargerFic();
    }).then(function () { b.disabled = false; });
  });

  /* ---------- Démarrage ---------- */
  montrer(onglet, false);
  $('ed-zone').hidden = false;
  rpc('est_eleve', {}).then(function (ok) {
    if (ok !== true) { bloque = true; verrouiller(); return; }
    chargerLog();
    chargerFic();
  }).catch(function (e) { erreurListe(e); });
})();
