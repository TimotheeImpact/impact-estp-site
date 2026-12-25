/* Espace des assos (Timo, 13 déc. 2026) : liste publique, page d'une asso, gestion par l'équipe, liens d'équipe.
   Base : supabase/18-assos.sql + 22-assos-comptes.sql. Appels directs à l'API de Supabase avec la session du navigateur.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.getElementById('ae');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('ae-textes').textContent) || {}; } catch (e) { T = {}; }
  if (!cfg.url || !cfg.cle) return;
  var mode = racine.getAttribute('data-mode');
  var langue = racine.getAttribute('data-langue') || 'fr';
  // Adresses internes construites ici (et non lues dans la page) : préfixe de langue pris dans une liste fixe.
  var PREFIXE = ({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[langue] || '';
  var URL_COMPTE = PREFIXE + '/mon-profil/';
  var URL_FICHE = PREFIXE + '/assos/fiche/';
  var URL_REJOINDRE = 'https://impactestp.fr' + PREFIXE + '/assos/rejoindre/';
  var txt = function (k) { return T[k] || k; };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };

  /* ---------- Session et API ---------- */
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
  // api('/rest/v1/…', { method, body, prefer }) : renvoie le JSON (ou null) ; rejette avec le code HTTP et le message.
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle) };
      if (o.type) h['Content-Type'] = o.type; else if (o.body !== undefined) h['Content-Type'] = 'application/json';
      if (o.prefer) h.Prefer = o.prefer;
      if (o.upsert) h['x-upsert'] = 'true';
      if (o.garder) h['cache-control'] = 'max-age=31536000'; // le nom du fichier change à chaque envoi : l'appareil peut le garder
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
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };
  var moi = function () { var s = session(); return s ? s.user.id : null; };

  /* ---------- Réservé aux élèves ESTP vérifiés (SQL 31) ----------
     Le serveur ne renvoie rien aux autres ; ici on montre l'encart à la place de la page.
     La gestion (/assos/gerer/) reste ouverte à l'équipe d'une asso. */
  // Le lien privé d'un président (rejoindre) gère lui-même la connexion et l'adresse @estp.fr, sans encart.
  if (mode !== 'gerer' && mode !== 'rejoindre' && $('ae-verrou')) {
    var verrou = $('ae-verrou');
    var reserver = function (oui) { racine.classList.toggle('ae-reserve', oui); verrou.hidden = !oui; };
    var deja = false;
    try { deja = window.localStorage.getItem('impact-eleve') === '1'; } catch (e) { /* rien */ }
    // Lien d'adhésion (?membre=1) : texte dédié, et retour sur la fiche après la création du compte.
    var lienMembre = new URLSearchParams(window.location.search).get('membre') === '1';
    if (lienMembre) {
      verrou.querySelector('p').textContent = txt('membre_lien_cnx');
      verrou.querySelector('[data-verrou-btn]').setAttribute('data-connexion', txt('membre_lien_btn'));
      try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + '?id=' + encodeURIComponent(new URLSearchParams(window.location.search).get('id') || '') + '&membre=1', t: Date.now() })); } catch (e) { /* rien */ }
    }
    // Lien direct vers un campus (/assos/?campus=dijon) : retour sur ce campus après la connexion.
    if (!lienMembre && /^(cachan|troyes|dijon|orleans|aix)$/.test(new URLSearchParams(window.location.search).get('campus') || '')) {
      try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (e) { /* rien */ }
    }
    if (!session()) {
      var bv = verrou.querySelector('[data-verrou-btn]');
      bv.textContent = bv.getAttribute('data-connexion');
      reserver(true);
    } else {
      if (!deja) reserver(true);
      rpc('est_eleve').then(function (ok) {
        try { if (ok === true) window.localStorage.setItem('impact-eleve', '1'); else window.localStorage.removeItem('impact-eleve'); } catch (e) { /* rien */ }
        reserver(ok !== true);
      }).catch(function () { /* hors connexion : on garde l'état connu */ });
    }
  }

  var boiteMsg = $('ae-msg');
  var minuteurMsg = null;
  var message = function (texte, type) {
    boiteMsg.textContent = texte || '';
    boiteMsg.className = 'compte-msg ae-toast' + (type ? ' compte-msg-' + type : '');
    boiteMsg.hidden = !texte;
    clearTimeout(minuteurMsg);
    if (texte) minuteurMsg = setTimeout(function () { boiteMsg.hidden = true; }, 3500);
  };
  var erreur = function (e) { message(e && /limite/.test(e.message || '') ? txt('limite') : txt('erreur'), 'erreur'); };
  var connexion = function () {
    $('ae-connexion').hidden = false;
    var q = new URLSearchParams(window.location.search);
    var suite = q.get('c') ? '?c=' + q.get('c') : q.get('id') ? '?id=' + q.get('id') + (q.get('membre') === '1' ? '&membre=1' : '') : '';
    try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + suite, t: Date.now() })); } catch (e) { /* rien */ }
  };

  /* ---------- Petits outils d'affichage ---------- */
  var COULEURS = ['#2f7d6d', '#4f6fb3', '#b0573a', '#7a5cad', '#3f8f4f', '#a8692a', '#326c99', '#9b4a6e'];
  var logo = function (boite, a) {
    vider(boite);
    boite.classList.toggle('ae-logo-img', !!a.logo);
    if (a.logo) {
      var img = el('img');
      img.src = a.logo; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      boite.appendChild(img);
      boite.style.removeProperty('--ae-c');
    } else {
      var mots = String(a.nom || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
      boite.textContent = (mots.length > 1 ? mots[0][0] + mots[1][0] : String(mots[0] || '?').slice(0, 2)).toUpperCase();
      var h = 0; String(a.id || a.nom).split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) % 997; });
      boite.style.setProperty('--ae-c', COULEURS[h % COULEURS.length]);
    }
  };
  var abonnesTxt = function (n) { n = Number(n) || 0; return n === 1 ? txt('abonne1') : txt('abonnes').replace('%n', String(n)); };
  var metaTxt = function (a) {
    var m = [];
    if (a.categorie && a.categorie !== 'autre') m.push(txt('cat_' + a.categorie));
    if (a.campus) m.push(txt('camp_' + a.campus));
    return m.join(' · ');
  };
  var fJour = null, fHeure = null;
  try {
    fJour = new Intl.DateTimeFormat(langue, { weekday: 'short', day: 'numeric', month: 'short' });
    fHeure = new Intl.DateTimeFormat(langue, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch (e) { /* rien */ }
  var jour = function (d) { return fJour ? fJour.format(d) : d.toLocaleDateString(); };
  var heure = function (d) { return fHeure ? fHeure.format(d) : d.toLocaleTimeString(); };

  /* ---------- Sport (SQL 33, Timo 15 déc. 2026) : créneaux de la semaine et matchs ---------- */
  var fJourSem = null;
  try { fJourSem = new Intl.DateTimeFormat(langue, { weekday: 'long' }); } catch (e) { /* rien */ }
  // jour 1 = lundi : le 1er janvier 2024 était un lundi.
  var nomJour = function (j) { var d = new Date(2024, 0, j); var n = fJourSem ? fJourSem.format(d) : String(j); return n.charAt(0).toUpperCase() + n.slice(1); };
  var hm = function (t) { return String(t || '').slice(0, 5); };
  var texteCreneau = function (c) { return nomJour(c.jour) + ' · ' + hm(c.debut) + '–' + hm(c.fin) + (c.lieu ? ' · ' + c.lieu : ''); };
  var texteMatch = function (m) {
    var d = new Date(m.debut);
    return jour(d) + ' · ' + heure(d) + (m.adversaire ? ' · ' + m.adversaire : '') + ' · ' + txt(m.domicile ? 'sp_domicile' : 'sp_exterieur') + (m.lieu ? ' · ' + m.lieu : '');
  };
  var SELECT_SPORTS = 'id,nom,asso_id,sports_creneaux(id,jour,debut,fin,lieu),sports_matchs(id,debut,adversaire,lieu,domicile)';
  var sportsAsso = function (id, nbMatchs) {
    return api('/rest/v1/sports?select=' + SELECT_SPORTS + '&asso_id=eq.' + encodeURIComponent(id) + '&order=nom.asc'
      + '&sports_creneaux.order=jour.asc,debut.asc&sports_matchs.debut=gte.' + encodeURIComponent(new Date(Date.now() - 3 * 3600000).toISOString())
      + '&sports_matchs.order=debut.asc&sports_matchs.limit=' + (nbMatchs || 20));
  };
  var icoSuivre = function (b) {
    var ns = 'http://www.w3.org/2000/svg';
    var ic = document.createElementNS(ns, 'svg');
    ic.setAttribute('class', 'ico-suivre'); ic.setAttribute('viewBox', '0 0 24 24'); ic.setAttribute('aria-hidden', 'true');
    [['i-plus', 'M12 5v14M5 12h14'], ['i-ok', 'M5 12.5l4.5 4.5L19 7.5']].forEach(function (x) {
      var pa = document.createElementNS(ns, 'path'); pa.setAttribute('class', x[0]); pa.setAttribute('d', x[1]); ic.appendChild(pa);
    });
    b.appendChild(ic);
  };
  var lienSur = function (u) {
    if (typeof u !== 'string' || !/^https:\/\/[^\s<>"]+$/.test(u)) return '';
    try { var x = new URL(u); return x.protocol === 'https:' ? 'https://' + x.host + x.pathname + x.search + x.hash : ''; } catch (e) { return ''; }
  };
  var AFFICHE = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/assos\/[A-Za-z0-9._\/-]+$/;
  // Adresse fixe (pas lue dans la page) : l'image d'aperçu ne peut venir que de la fonction apercu-site.
  var APERCU_SITE = 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/apercu-site?asso=';
  var urlFiche = function (id) { return URL_FICHE + '?id=' + encodeURIComponent(id); };
  var normal = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };

  // Évènements : places et prix arrivent avec le SQL 25 ; sans lui, on relit sans ces colonnes.
  var evts = function (filtre) {
    var base = '/rest/v1/assos_evenements?select=id,asso_id,titre,debut,fin,lieu,lien,description';
    var repli = function (er) { if (er.statut !== 400) throw er; };
    // affiche et annulés : SQL 29 ; sans lui, on ne garde que les évènements publiés.
    var publies = filtre.replace('statut=in.(publie,annule)', 'statut=eq.publie');
    return api(base + ',places,prix,visibilite,affiche,statut,paiement,admission,inscriptions_fin,questions,sondage&' + filtre)
      .catch(function (er) { repli(er); return api(base + ',places,prix,visibilite,affiche,statut,paiement,admission,inscriptions_fin&' + filtre); })
      .catch(function (er) { repli(er); return api(base + ',places,prix,visibilite,affiche,statut,paiement&' + filtre); })
      .catch(function (er) { repli(er); return api(base + ',places,prix,visibilite,affiche,statut&' + filtre); })
      .catch(function (er) { repli(er); return api(base + ',places,prix,visibilite&' + publies); })
      .catch(function (er) { repli(er); return api(base + ',places,prix&' + publies); })
      .catch(function (er) { repli(er); return api(base + '&' + publies); });
  };

  /* Évènements inter-assos (Timo, 23 déc., SQL 56) : une asso organise, les autres sont partenaires.
     « filtre » choisit les lignes de la table des partenaires. Sans le SQL 56 : liste vide, tout le reste marche. */
  var partenaires = function (filtre) {
    return api('/rest/v1/assos_evenements_partenaires?select=evenement_id,asso_id,role,statut,assos(id,nom,logo)&' + filtre + '&limit=300').then(function (l) {
      return (l || []).filter(function (x) { return x && x.assos && x.assos.nom; });
    }).catch(function () { return []; });
  };
  // Ajoute à chaque évènement ses partenaires (« avec ») et, si ce n'est pas l'asso affichée, l'asso qui organise (« orga »).
  var completer = function (l, idAsso) {
    l = l || [];
    if (!l.length) return Promise.resolve(l);
    var autres = l.map(function (e) { return e.asso_id; }).filter(function (x, i, t) { return x && x !== idAsso && t.indexOf(x) === i; });
    return Promise.all([
      partenaires('evenement_id=in.(' + l.map(function (e) { return e.id; }).join(',') + ')'),
      autres.length ? api('/rest/v1/assos?select=id,nom,logo,lien_inscription&id=in.(' + autres.map(encodeURIComponent).join(',') + ')').catch(function () { return []; }) : Promise.resolve([])
    ]).then(function (r) {
      l.forEach(function (e) {
        e.avec = r[0].filter(function (x) { return x.evenement_id === e.id; }).map(function (x) { return { id: x.asso_id, nom: x.assos.nom, logo: x.assos.logo, role: x.role || '', statut: x.statut }; });
        e.orga = (r[1] || []).filter(function (a) { return a.id === e.asso_id && a.id !== idAsso; })[0] || null;
      });
      return l;
    });
  };
  // Évènements d'une asso : les siens et ceux où elle est partenaire, du plus proche au plus lointain.
  var evtsDe = function (idAsso, limite) {
    var suite = '&statut=in.(publie,annule)&fin=gte.' + new Date().toISOString() + '&order=debut.asc&limit=' + limite;
    return Promise.all([
      evts('asso_id=eq.' + encodeURIComponent(idAsso) + suite),
      partenaires('asso_id=eq.' + encodeURIComponent(idAsso) + '&statut=eq.accepte').then(function (p) {
        return p.length ? evts('id=in.(' + p.map(function (x) { return x.evenement_id; }).join(',') + ')' + suite) : [];
      }).catch(function () { return []; })
    ]).then(function (r) {
      var l = (r[0] || []).concat(r[1] || []).sort(function (a, b) { return new Date(a.debut) - new Date(b.debut); });
      return completer(l, idAsso);
    });
  };
  // « Organisé par Rock N'Dance » puis « Avec Gourmet (Banquet), Classik (Concert) », chaque nom ouvre la page de l'asso.
  var ligneAssos = function (e, idAsso) {
    var avec = (e.avec || []).filter(function (x) { return x.statut === 'accepte' && x.id !== idAsso; });
    if (!e.orga && !avec.length) return null;
    var p = el('p', 'ae-evt-q ae-evt-avec');
    var lien = function (a) { var k = el('a', '', a.nom); k.href = urlFiche(a.id); return k; };
    if (e.orga) {
      var m = txt('e_orga').split('%a');
      p.appendChild(document.createTextNode(m[0])); p.appendChild(lien(e.orga)); p.appendChild(document.createTextNode(m[1] || ''));
    }
    if (avec.length) {
      p.appendChild(document.createTextNode((e.orga ? ' · ' : '') + txt('e_avec') + ' '));
      avec.forEach(function (a, i) {
        if (i) p.appendChild(document.createTextNode(', '));
        p.appendChild(lien(a));
        if (a.role) p.appendChild(document.createTextNode(' (' + a.role + ')'));
      });
    }
    return p;
  };
  // Heures d'un évènement ; sur plusieurs jours, le dernier jour est écrit (une soirée qui finit à 3 h reste « 19:00 – 03:00 »).
  var plusieursJours = function (d, f) { return f - d > 864e5; };
  // De 00:00 à 23:59 : l'heure n'est pas encore connue, on ne l'affiche pas.
  var sansHeure = function (d, f) { return d.getHours() + d.getMinutes() === 0 && f - d >= 828e5 && f - d <= 864e5; };
  var horaires = function (d, f) { return sansHeure(d, f) ? '' : heure(d) + ' – ' + (plusieursJours(d, f) ? jour(f) + ' ' : '') + heure(f); };

  /* Évènement (page de l'asso et gestion) */
  var voirAffiche = function (src) {
    var d = el('dialog', 'ae-affiche-dlg');
    var im = el('img'); im.src = src; im.alt = '';
    var x = el('button', 'ae-affiche-x', '×'); x.type = 'button'; x.setAttribute('aria-label', txt('fermer'));
    d.appendChild(im); d.appendChild(x);
    d.addEventListener('click', function () { d.close(); });
    d.addEventListener('close', function () { if (d.parentNode) d.parentNode.removeChild(d); });
    document.body.appendChild(d); d.showModal();
  };
  var carteEvt = function (e, asso, gestion, apercu) {
    var li = el('li', 'ae-evt');
    var d = new Date(e.debut), f = new Date(e.fin);
    var date = el('div', 'ae-evt-date');
    date.appendChild(el('span', 'ae-evt-j', String(d.getDate())));
    date.appendChild(el('span', 'ae-evt-m', jour(d).replace(String(d.getDate()), '').replace(/[.,]/g, ' ').trim()));
    li.appendChild(date);
    var corps = el('div', 'ae-evt-corps');
    var t = el('p', 'ae-evt-t', e.titre);
    if (e.visibilite === 'membres') { var cad = el('span', 'ae-cadenas'); cad.setAttribute('role', 'img'); cad.setAttribute('aria-label', txt('membres_seuls')); cad.title = txt('membres_seuls'); t.insertBefore(cad, t.firstChild); }
    var annule = e.statut === 'annule';
    if (annule) { li.classList.add('ae-evt-annule'); t.appendChild(el('span', 'agenda-etiq agenda-etiq-annule', txt('annule'))); }
    corps.appendChild(t);
    // Affiche en vignette à droite (Timo, 22 déc. : en grand, elle prenait trop de place) ; un appui l'ouvre en entier.
    if (AFFICHE.test(e.affiche || '')) {
      var vg = el('button', 'ae-evt-vignette'); vg.type = 'button';
      vg.setAttribute('aria-label', txt('voir_affiche'));
      var img = el('img'); img.src = e.affiche; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      vg.appendChild(img);
      vg.addEventListener('click', function () { voirAffiche(e.affiche); });
      li.appendChild(vg);
    }
    corps.appendChild(el('p', 'ae-evt-q', [horaires(d, f), e.lieu].filter(Boolean).join(' · ')));
    var la = ligneAssos(e, asso && asso.id);
    if (la) corps.appendChild(la);
    if (e.description) {
      var desc = el('p', 'ae-evt-d', e.description);
      corps.appendChild(desc);
      // Fiche de l'asso : date, titre, heure, lieu ; la description derrière une petite flèche (Timo, 17 déc.).
      if (!apercu) {
        desc.hidden = true;
        var plus = el('button', 'ae-evt-plus');
        plus.type = 'button';
        plus.setAttribute('aria-expanded', 'false');
        plus.setAttribute('aria-label', txt('details'));
        plus.addEventListener('click', function () { var o = desc.hidden; desc.hidden = !o; plus.setAttribute('aria-expanded', String(o)); });
        corps.insertBefore(plus, desc);
      }
    }
    li.appendChild(corps);
    if (apercu) return li; // récapitulatif de l'assistant : pas encore de billets
    // Billetterie (supabase/25) : billet QR gratuit ou lien HelloAsso payant ; sinon le lien d'inscription habituel.
    var B = window.ImpactBillets;
    // Évènement d'une autre asso : le billet et l'inscription sont ceux de l'asso qui organise.
    if (e.orga) asso = e.orga;
    var ev = { id: e.id, titre: e.titre, debut: e.debut, lieu: e.lieu, places: e.places, prix: e.prix, lien: e.lien, asso_nom: asso && asso.nom };
    if (gestion) { if (B && !annule) B.gestion(ev, li); return li; }
    if (annule) return li;
    // Ajouter cet évènement à son calendrier perso (un par un).
    if (B && B.calendrier) B.calendrier({ id: e.id, titre: e.titre, debut: e.debut, fin: e.fin, lieu: e.lieu, description: e.description, asso_nom: asso && asso.nom }, li);
    if (B && B.boutons(ev, li)) return li;
    var lien = lienSur(e.lien) || lienSur(asso && asso.lien_inscription);
    if (lien) {
      var a = el('a', 'btn small primary ae-evt-btn pi pi-billet', txt('inscrire'));
      a.href = lien; a.target = '_blank'; a.rel = 'noopener';
      li.appendChild(a);
    }
    return li;
  };

  // Aperçu du site internet de l'asso (Timo, 15 déc.) : titre, description et image lus par la fonction apercu-site.
  // Texte à gauche, image à droite ; toute la carte ouvre le site. Rien si le site ne donne rien.
  var apercuSite = function (boite, a, apres) {
    vider(boite); boite.hidden = true;
    var lien = lienSur(a && a.site_web);
    if (!lien || !/^[a-z0-9-]{1,60}$/.test(a.id || '')) return;
    var base = APERCU_SITE + encodeURIComponent(a.id);
    fetch(base, { headers: { apikey: cfg.cle } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (x) {
      if (!x || (!x.titre && !x.image)) return;
      var c = el('a', 'ae-site'); c.href = lien; c.target = '_blank'; c.rel = 'noopener';
      var t = el('span', 'ae-site-txt');
      t.appendChild(el('span', 'ae-site-t', x.titre || x.site));
      if (x.description) t.appendChild(el('span', 'ae-site-d', x.description));
      t.appendChild(el('span', 'ae-site-u', String(x.site || '') + ' ↗'));
      c.appendChild(t);
      if (x.image) {
        var im = el('img', 'ae-site-img'); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
        im.addEventListener('error', function () { if (im.parentNode) im.parentNode.removeChild(im); });
        im.src = base + '&img=1';
        c.appendChild(im);
      }
      boite.appendChild(c); boite.hidden = false;
      if (apres) apres();
    }).catch(function () { /* site injoignable : le lien simple reste */ });
  };

  /* Sondage (page de l'asso et gestion) */
  var carteSondage = function (s, res, gestion, apres) {
    var bloc = el('div', 'ae-sondage');
    bloc.appendChild(el('p', 'ae-sondage-q', s.question));
    var compte = {}, total = 0, monChoix = null;
    (res || []).forEach(function (r) { if (r.sondage_id === s.id) { compte[r.choix] = Number(r.n); total += Number(r.n); if (r.mon_choix != null) monChoix = r.mon_choix; } });
    var peutVoter = !gestion && !s.ferme && monChoix == null && !!session();
    s.options.forEach(function (o, i) {
      if (peutVoter) {
        var b = el('button', 'ae-sondage-opt', o);
        b.type = 'button';
        b.addEventListener('click', function () {
          bloc.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
          api('/rest/v1/assos_sondages_votes', { method: 'POST', body: { sondage_id: s.id, choix: i }, prefer: 'return=minimal' })
            .then(apres).catch(function (e) { erreur(e); bloc.querySelectorAll('button').forEach(function (x) { x.disabled = false; }); });
        });
        bloc.appendChild(b);
      } else {
        var n = compte[i] || 0, pc = total ? Math.round(n * 100 / total) : 0;
        var ligne = el('div', 'ae-sondage-res' + (monChoix === i ? ' ae-sondage-moi' : ''));
        var barre = el('span', 'ae-sondage-barre');
        barre.style.setProperty('--pc', pc + '%');
        ligne.appendChild(barre);
        ligne.appendChild(el('span', 'ae-sondage-o', o));
        ligne.appendChild(el('span', 'ae-sondage-pc', pc + ' %'));
        bloc.appendChild(ligne);
      }
    });
    var pied = (total === 1 ? txt('vote1') : txt('votes').replace('%n', String(total))) + (s.ferme ? ' · ' + txt('termine') : '');
    bloc.appendChild(el('p', 'ae-petit', pied));
    if (!peutVoter && !gestion && !session() && !s.ferme) {
      var c = el('a', 'ae-petit-lien', txt('se_connecter'));
      c.href = URL_COMPTE;
      c.addEventListener('click', connexion);
      bloc.appendChild(c);
    }
    return bloc;
  };

  /* Suivre / ne plus suivre */
  var suivre = function (id, oui) {
    var s = session();
    if (!s) { connexion(); window.location.href = URL_COMPTE; return Promise.reject(new Error('session')); }
    return oui
      ? api('/rest/v1/assos_abonnes', { method: 'POST', body: { asso_id: id }, prefer: 'return=minimal,resolution=ignore-duplicates' })
      : api('/rest/v1/assos_abonnes?asso_id=eq.' + encodeURIComponent(id) + '&etudiant_id=eq.' + s.user.id, { method: 'DELETE' });
  };
  // Ligne « Je veux suivre / Je suis membre / … » de la fiche : libellé long sur ordinateur, court sur téléphone.
  var rang = function (b, long, court, info) {
    b.querySelector('.ae-rang-l').textContent = long;
    b.querySelector('.ae-rang-c').textContent = court;
    b.title = info || long; b.setAttribute('aria-label', info || long);
  };
  // Demande envoyée : le bouton reste à sa place, grisé.
  var rangAttente = function (b, info) {
    rang(b, txt('role_ok'), txt('rg_attente_c'), info);
    b.setAttribute('data-etat', 'en_attente'); b.disabled = true;
  };
  var boutonSuivre = function (b, a, apres) {
    // Pictogramme seul : + pour suivre, coche une fois abonné (Timo, 14 déc. 2026).
    if (!b.querySelector('svg')) {
      var ns = 'http://www.w3.org/2000/svg';
      var ic = document.createElementNS(ns, 'svg');
      ic.setAttribute('class', 'ico-suivre'); ic.setAttribute('viewBox', '0 0 24 24'); ic.setAttribute('aria-hidden', 'true');
      [['i-plus', 'M12 5v14M5 12h14'], ['i-ok', 'M5 12.5l4.5 4.5L19 7.5']].forEach(function (x) {
        var pa = document.createElementNS(ns, 'path'); pa.setAttribute('class', x[0]); pa.setAttribute('d', x[1]); ic.appendChild(pa);
      });
      b.appendChild(ic);
    }
    var enLigne = b.classList.contains('ae-rang');
    if (!enLigne) b.classList.add('btn-ico');
    var peindre = function () {
      if (enLigne) {
        rang(b, a.suivie ? txt('suivie') : txt('rg_suivre'), a.suivie ? txt('suivie') : txt('suivre'));
        b.setAttribute('aria-pressed', a.suivie ? 'true' : 'false');
        return;
      }
      b.setAttribute('aria-label', a.suivie ? txt('suivie') : txt('suivre'));
      b.title = b.getAttribute('aria-label');
      b.setAttribute('aria-pressed', a.suivie ? 'true' : 'false');
      b.classList.toggle('primary', !a.suivie);
    };
    peindre();
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      var avant = a.suivie;
      a.suivie = !avant; a.abonnes = Math.max(0, (Number(a.abonnes) || 0) + (a.suivie ? 1 : -1));
      peindre(); if (apres) apres();
      suivre(a.id, a.suivie).catch(function (e) {
        a.suivie = avant; a.abonnes = Math.max(0, (Number(a.abonnes) || 0) + (avant ? 1 : -1));
        peindre(); if (apres) apres();
        if (e.message !== 'session') erreur(e);
      });
    });
  };

  // Membre d'une asso (supabase/28) : l'élève se déclare, l'équipe valide. 3 états.
  var boutonMembre = function (b, id) {
    if (!b) return;
    var etat = '';
    var peindre = function () {
      b.setAttribute('data-etat', etat || 'non');
      b.setAttribute('aria-pressed', etat === 'valide' ? 'true' : 'false');
      if (etat === 'valide') rang(b, txt('membre_oui'), txt('rg_membre_c'));
      else if (etat === 'en_attente') rang(b, txt('role_ok'), txt('rg_attente_c'), txt('membre_attente'));
      else rang(b, txt('membre_dire'), txt('rg_membre_c'));
    };
    var montrer = function () { peindre(); b.hidden = false; };
    // Lien d'adhésion (/assos/fiche/?id=…&membre=1, Timo 15 déc.) : on crée son compte puis la demande part toute seule.
    var parLien = new URLSearchParams(window.location.search).get('membre') === '1';
    var oterParam = function () { try { var u = new URL(window.location.href); u.searchParams.delete('membre'); window.history.replaceState(null, '', u.pathname + u.search); } catch (e) { /* rien */ } };
    if (!session()) {
      montrer(); b.addEventListener('click', function () { connexion(); window.location.href = URL_COMPTE; });
      if (parLien) { connexion(); $('ae-connexion-txt').textContent = txt('membre_lien_cnx'); $('ae-connexion-btn').textContent = txt('membre_lien_btn'); $('ae-fiche').insertBefore($('ae-connexion'), $('ae-desc')); }
      return;
    }
    Promise.all([
      api('/rest/v1/assos_adherents?select=statut&asso_id=eq.' + id),
      rpc('mes_assos_gerees').catch(function () { return []; })
    ]).then(function (r) {
      if ((r[1] || []).some(function (x) { return x.asso_id === id; })) { if (parLien) oterParam(); return; } // l'équipe est déjà membre
      etat = ((r[0] || [])[0] || {}).statut || '';
      montrer();
      if (parLien) { oterParam(); if (!etat) b.click(); else message(etat === 'valide' ? txt('membre_oui') : txt('membre_attente'), 'ok'); }
    }).catch(function () { /* SQL 28 pas encore collé : pas de bouton */ });
    b.addEventListener('click', function () {
      b.disabled = true;
      var fin = function () { b.disabled = false; peindre(); };
      if (!etat) {
        api('/rest/v1/assos_adherents', { method: 'POST', body: { asso_id: id }, prefer: 'return=minimal' })
          .then(function () { etat = 'en_attente'; message(txt('membre_envoye'), 'ok'); }).catch(erreur).then(fin);
      } else {
        if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); message(txt('membre_quitter'), 'info'); b.disabled = false; return; }
        b.removeAttribute('data-ok');
        api('/rest/v1/assos_adherents?asso_id=eq.' + id, { method: 'DELETE' })
          .then(function () { etat = ''; }).catch(erreur).then(fin);
      }
    });
  };

  // Une asso : colonnes publiques seulement (le mail de l'asso reste privé, SQL 29). LinkedIn arrive avec le SQL 29,
  // le groupe WhatsApp avec le SQL 32 (lisible par les comptes connectés seulement) : sans eux, on relit sans.
  var COLS_ASSO = 'id,nom,description,logo,campus,categorie,instagram,site_web,lien_inscription';
  var uneAsso = function (id) {
    var u = '/rest/v1/assos?id=eq.' + encodeURIComponent(id) + '&select=';
    var refus = function (er) { return er && er.statut >= 400 && er.statut < 500; };
    // « On recrute » arrive avec le SQL 47.
    return api(u + COLS_ASSO + ',linkedin,whatsapp,recrute,recrute_texte')
      .catch(function (er) { if (!refus(er)) throw er; return api(u + COLS_ASSO + ',linkedin,whatsapp'); })
      .catch(function (er) { if (!refus(er)) throw er; return api(u + COLS_ASSO + ',linkedin'); })
      .catch(function (er) { if (!refus(er)) throw er; return api(u + COLS_ASSO); });
  };
  var WA = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,64}$/;
  // Logos des liens de la fiche (Timo, 15 déc. : les logos seuls, sans texte). Simple Icons 9.21, licence CC0.
  var LOGOS = {
    whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z',
    instagram: 'M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12s.015 3.667.072 4.947c.06 1.277.261 2.148.558 2.913.306.788.717 1.459 1.384 2.126.667.666 1.336 1.079 2.126 1.384.766.296 1.636.499 2.913.558C8.333 23.988 8.74 24 12 24s3.667-.015 4.947-.072c1.277-.06 2.148-.262 2.913-.558.788-.306 1.459-.718 2.126-1.384.666-.667 1.079-1.335 1.384-2.126.296-.765.499-1.636.558-2.913.06-1.28.072-1.687.072-4.947s-.015-3.667-.072-4.947c-.06-1.277-.262-2.149-.558-2.913-.306-.789-.718-1.459-1.384-2.126C21.319 1.347 20.651.935 19.86.63c-.765-.297-1.636-.499-2.913-.558C15.667.012 15.26 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 1.17.055 1.805.249 2.227.415.562.217.96.477 1.382.896.419.42.679.819.896 1.381.164.422.36 1.057.413 2.227.057 1.266.07 1.646.07 4.85s-.015 3.585-.074 4.85c-.061 1.17-.256 1.805-.421 2.227-.224.562-.479.96-.899 1.382-.419.419-.824.679-1.38.896-.42.164-1.065.36-2.235.413-1.274.057-1.649.07-4.859.07-3.211 0-3.586-.015-4.859-.074-1.171-.061-1.816-.256-2.236-.421-.569-.224-.96-.479-1.379-.899-.421-.419-.69-.824-.9-1.38-.165-.42-.359-1.065-.42-2.235-.045-1.26-.061-1.649-.061-4.844 0-3.196.016-3.586.061-4.861.061-1.17.255-1.814.42-2.234.21-.57.479-.96.9-1.381.419-.419.81-.689 1.379-.898.42-.166 1.051-.361 2.221-.421 1.275-.045 1.65-.06 4.859-.06l.045.03zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm7.846-10.405c0 .795-.646 1.44-1.44 1.44-.795 0-1.44-.646-1.44-1.44 0-.794.646-1.439 1.44-1.439.793-.001 1.44.645 1.44 1.439z',
    linkedin: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
    site_web: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20zM2 12h20M12 2c2.6 2.8 4 6.3 4 10s-1.4 7.2-4 10c-2.6-2.8-4-6.3-4-10s1.4-7.2 4-10z'
  };
  var lienLogo = function (cle, url, nom) {
    var l = el('a', 'ae-ico ae-ico-' + cle.replace('_', '-')); l.href = url; l.target = '_blank'; l.rel = 'noopener';
    l.setAttribute('aria-label', nom); l.title = nom;
    var sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('aria-hidden', 'true');
    var pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', LOGOS[cle]); sv.appendChild(pa); l.appendChild(sv);
    return l;
  };

  var listeAssos = function () {
    return rpc('assos_liste').catch(function () {
      // SQL 22 pas encore collé : la liste simple de SQL 18.
      return api('/rest/v1/assos?select=id,nom&order=nom.asc');
    }).then(function (l) {
      // Les logos connus servent à l'animation d'arrivée, qui part ainsi sans attendre le réseau.
      var g = {};
      (l || []).forEach(function (a) { if (a.logo) g[a.id] = a.logo; });
      try { window.localStorage.setItem('impact-assos-logos', JSON.stringify(g)); } catch (e) { /* rien */ }
      return l;
    });
  };
  var logosGardes = function () {
    try {
      var g = JSON.parse(window.localStorage.getItem('impact-assos-logos') || '{}') || {}, r = {};
      Object.keys(g).forEach(function (k) { if (String(g[k]).indexOf(cfg.url + '/storage/v1/object/public/assos/') === 0) r[k] = g[k]; });
      return r;
    } catch (e) { return {}; }
  };

  // Rôle : liste de rôles courants + rôles déjà créés par l'asso + « Autre » / « Créer un rôle » (texte libre).
  var choixRole = function (valeur, aria, creer, perso) {
    var roles = (T.roles_bureau || []).slice();
    (perso || []).concat(valeur ? [valeur] : []).forEach(function (r) { if (r && roles.indexOf(r) === -1) roles.push(r); });
    var boite = el('span', 'ae-role-choix');
    var sel = el('select', 'ae-role-sel');
    if (aria) sel.setAttribute('aria-label', aria);
    var vide = el('option', '', '—'); vide.value = ''; sel.appendChild(vide);
    roles.forEach(function (r) { var o = el('option', '', r); o.value = r; sel.appendChild(o); });
    var autre = el('option', '', creer ? txt('role_creer') : txt('role_autre')); autre.value = '__autre'; sel.appendChild(autre);
    var libre = el('input', 'ae-role-libre'); libre.type = 'text'; libre.maxLength = 40; libre.placeholder = creer ? txt('role_nom') : txt('role'); libre.hidden = true;
    if (aria) libre.setAttribute('aria-label', aria);
    if (valeur && roles.indexOf(valeur) === -1) { sel.value = '__autre'; libre.value = valeur; libre.hidden = false; } else sel.value = valeur || '';
    sel.addEventListener('change', function () { libre.hidden = sel.value !== '__autre'; if (!libre.hidden) libre.focus(); });
    boite.appendChild(sel); boite.appendChild(libre);
    return { node: boite, sel: sel, libre: libre, get: function () { return (sel.value === '__autre' ? libre.value : sel.value).trim().slice(0, 40); } };
  };

  /* ---------- Liste (/assos/) ---------- */
  if (mode === 'liste') {
    var grille = $('ae-grille');
    var tout = [];
    var campus = '';
    var dessiner = function () {
      vider(grille);
      var q = normal($('ae-cherche').value.trim());
      var l = tout.filter(function (a) {
        if (campus === 'suivies') { if (!a.suivie) return false; }
        else if (campus && a.campus && a.campus !== campus && a.campus !== 'tous') return false;
        return !q || normal(a.nom + ' ' + (a.description || '') + ' ' + txt('cat_' + a.categorie)).indexOf(q) !== -1;
      });
      var dom = '';
      l.forEach(function (a) {
        // Tri par domaine : un intertitre par catégorie.
        if (tri === 'domaine' && a.categorie !== dom) { dom = a.categorie; grille.appendChild(el('li', 'ae-domaine', txt('cat_' + dom))); }
        var li = el('li', 'ae-carte');
        var lien = el('a', 'ae-carte-lien');
        lien.href = urlFiche(a.id);
        var lg = el('span', 'ae-logo'); logo(lg, a); lien.appendChild(lg);
        var tx = el('span', 'ae-carte-txt');
        tx.appendChild(el('span', 'ae-carte-nom', a.nom));
        var meta = metaTxt(a);
        if (meta) tx.appendChild(el('span', 'ae-carte-meta', meta));
        var ch = el('span', 'ae-carte-chiffres');
        var majCh = function () {
          var m = [];
          if (Number(a.membres)) m.push(txt('membres_n').replace('%n', a.membres));
          m.push(abonnesTxt(a.abonnes));
          if (a.prochain) m.push(txt('prochain_le').replace('%d', jour(new Date(a.prochain))));
          else if (Number(a.a_venir)) m.push(txt('a_venir_n').replace('%n', a.a_venir));
          ch.textContent = m.join(' · ');
        };
        majCh();
        tx.appendChild(ch);
        lien.appendChild(tx);
        li.appendChild(lien);
        var b = el('button', 'btn ae-carte-suivre');
        b.type = 'button';
        boutonSuivre(b, a, majCh);
        li.appendChild(b);
        grille.appendChild(li);
      });
      $('ae-vide').hidden = l.length > 0;
    };
    $('ae-cherche').addEventListener('input', dessiner);
    $('ae-campus').querySelectorAll('button[data-campus]').forEach(function (b) {
      b.addEventListener('click', function () {
        campus = b.getAttribute('data-campus');
        $('ae-campus').querySelectorAll('button[data-campus]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        dessiner();
      });
    });
    var choisirPuce = function (valeur) {
      campus = valeur;
      $('ae-campus').querySelectorAll('button[data-campus]').forEach(function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-campus') === valeur ? 'true' : 'false'); });
    };
    // Lien direct vers un campus : /assos/?campus=dijon (mails aux directeurs de campus)
    var campusLien = new URLSearchParams(window.location.search).get('campus');
    if (/^(cachan|troyes|dijon|orleans|aix)$/.test(campusLien || '')) choisirPuce(campusLien);
    // Paramètres > Mes assos : /assos/?suivies
    if (session()) {
      $('ae-p-suivies').hidden = false;
      if (/[?&]suivies\b/.test(window.location.search)) choisirPuce('suivies');
      rpc('mes_assos_gerees').then(function (m) { if ((m || []).length) $('ae-l-gerer').hidden = false; }).catch(function () { /* rien */ });
    }
    // Tri : prochain évènement (par défaut), membres, abonnés (Timo, 21 déc.), domaine, A-Z. Gardé sur l'appareil.
    var CLE_TRI = 'impact-assos-tri';
    var tri = 'prochain';
    try { tri = window.localStorage.getItem(CLE_TRI) || 'prochain'; } catch (e) { /* rien */ }
    var nomCmp = function (x, y) { return String(x.nom).localeCompare(String(y.nom), langue); };
    var pop = function (a) { return (Number(a.membres) || 0) * 3 + (Number(a.abonnes) || 0); };
    var ORDRE = {
      prochain: function (x, y) {
        var dx = x.prochain ? new Date(x.prochain).getTime() : Infinity, dy = y.prochain ? new Date(y.prochain).getTime() : Infinity;
        return (dx === dy ? 0 : dx < dy ? -1 : 1) || pop(y) - pop(x) || nomCmp(x, y);
      },
      membres: function (x, y) { return pop(y) - pop(x) || nomCmp(x, y); },
      abonnes: function (x, y) { return (Number(y.abonnes) || 0) - (Number(x.abonnes) || 0) || pop(y) - pop(x) || nomCmp(x, y); },
      domaine: function (x, y) { return String(txt('cat_' + x.categorie)).localeCompare(String(txt('cat_' + y.categorie)), langue) || pop(y) - pop(x) || nomCmp(x, y); },
      nom: nomCmp
    };
    var trier = function () { tout.sort(ORDRE[tri] || ORDRE.prochain); };
    var selTri = $('ae-tri');
    if (selTri) {
      if (!ORDRE[tri]) tri = 'prochain';
      selTri.value = tri;
      selTri.addEventListener('change', function () {
        tri = selTri.value;
        try { window.localStorage.setItem(CLE_TRI, tri); } catch (e) { /* rien */ }
        trier(); dessiner();
      });
    }
    listeAssos().then(function (l) {
      tout = (l || []).slice();
      trier();
      dessiner();
    }).catch(function () { $('ae-vide').hidden = false; });

    /* Bouton + : un président propose une asso absente de la liste ; Impact valide (Table Editor > assos_demandes). */
    var dlg = $('ae-dlg-ajout');
    var attente = function () {
      if (!session()) return;
      rpc('mes_demandes_assos').then(function (l) {
        var b = $('ae-attente');
        b.textContent = (l || []).length ? txt('en_attente').replace('%a', l.map(function (x) { return x.nom; }).join(', ')) : '';
        b.hidden = !(l || []).length;
      }).catch(function () { /* SQL 26 pas encore collé */ });
    };
    attente();
    var existante = function (nom) {
      var n = normal(nom).replace(/[^a-z0-9]+/g, ' ').trim();
      if (n.length < 3) return null;
      return tout.filter(function (a) { return normal(a.nom).replace(/[^a-z0-9]+/g, ' ').trim() === n; })[0] || null;
    };
    $('ae-ajouter').addEventListener('click', function () {
      if (!session()) { connexion(); window.location.href = URL_COMPTE; return; }
      $('ae-f-ajout').reset(); $('ae-n-existe').hidden = true;
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
      $('ae-n-nom').focus();
    });
    $('ae-n-annuler').addEventListener('click', function () { dlg.close ? dlg.close() : dlg.removeAttribute('open'); });
    $('ae-n-nom').addEventListener('input', function () {
      var a = existante(this.value);
      $('ae-n-existe').textContent = a ? txt('existe').replace('%a', a.nom) : '';
      $('ae-n-existe').hidden = !a;
    });
    $('ae-f-ajout').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nom = $('ae-n-nom').value.trim().replace(/\s+/g, ' ');
      if (nom.length < 2) { $('ae-n-nom').focus(); return; }
      if (existante(nom)) { $('ae-n-nom').focus(); return; }
      var mail = $('ae-n-mail').value.trim().toLowerCase();
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(mail) || mail.length > 160) { $('ae-n-mail').focus(); $('ae-n-mail').setAttribute('aria-invalid', 'true'); return; }
      $('ae-n-mail').removeAttribute('aria-invalid');
      var b = $('ae-n-envoyer'); b.disabled = true;
      api('/rest/v1/assos_demandes', { method: 'POST', prefer: 'return=minimal', body: {
        nom_asso: nom, role: $('ae-n-role').value.trim().slice(0, 40), campus: $('ae-n-campus').value, categorie: $('ae-n-cat').value, email_asso: mail
      } }).then(function () {
        dlg.close ? dlg.close() : dlg.removeAttribute('open');
        message(txt('demande_ok'), 'ok');
        attente();
      }).catch(erreur).then(function () { b.disabled = false; });
    });
    return;
  }

  /* ---------- Page d'une asso (/assos/fiche/?id=…) ---------- */
  if (mode === 'fiche') {
    var idF = new URLSearchParams(window.location.search).get('id') || '';
    if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(idF)) { $('ae-vide').hidden = false; return; }
    var assoF = null;
    // Vues de la page (SQL 44) : une par jour et par téléphone, pour le tableau de bord du bureau.
    (function () {
      var cleVue = 'impact-vue-asso-' + idF, auj = new Date().toISOString().slice(0, 10);
      try { if (window.localStorage.getItem(cleVue) === auj) return; window.localStorage.setItem(cleVue, auj); } catch (e) { return; }
      rpc('asso_vue', { p_asso: idF }).catch(function () { /* SQL 44 pas encore collé */ });
    })();
    var attenteRecl = function () { rangAttente($('ae-reclamer'), txt('reclamer_attente')); };
    var chargerSondages = function () {
      Promise.all([
        api('/rest/v1/assos_sondages?select=id,question,options,ferme&asso_id=eq.' + idF + '&order=cree_le.desc&limit=10'),
        rpc('asso_sondages_resultats', { p_asso: idF }).catch(function () { return []; })
      ]).then(function (r) {
        var boite = $('ae-sondages');
        vider(boite);
        (r[0] || []).forEach(function (s) { boite.appendChild(carteSondage(s, r[1], false, chargerSondages)); });
        $('ae-b-sond').hidden = !(r[0] || []).length;
      }).catch(function () { /* SQL 22 pas encore collé */ });
    };
    var chargerSportsFiche = function () {
      Promise.all([
        sportsAsso(idF, 3),
        session() ? api('/rest/v1/sports_suivis?select=sport_id').catch(function () { return []; }) : Promise.resolve([])
      ]).then(function (r) {
        var ul = $('ae-sports'); vider(ul);
        var suivis = {};
        (r[1] || []).forEach(function (x) { suivis[x.sport_id] = true; });
        (r[0] || []).forEach(function (sp) {
          var li = el('li', 'ae-sport');
          var tete = el('div', 'ae-sport-tete');
          tete.appendChild(el('h3', 'ae-sport-nom', sp.nom));
          var b = el('button', 'btn btn-ico ae-suivre ae-sport-suivre'); b.type = 'button'; icoSuivre(b);
          var peindre = function () {
            var oui = !!suivis[sp.id];
            b.setAttribute('aria-pressed', oui ? 'true' : 'false');
            b.setAttribute('aria-label', txt(oui ? 'sp_suivi' : 'sp_suivre')); b.title = b.getAttribute('aria-label');
            b.classList.toggle('primary', !oui);
          };
          peindre();
          b.addEventListener('click', function () {
            var s = session();
            if (!s) { connexion(); window.location.href = URL_COMPTE; return; }
            var avant = !!suivis[sp.id];
            suivis[sp.id] = !avant; peindre();
            (avant
              ? api('/rest/v1/sports_suivis?sport_id=eq.' + sp.id + '&etudiant_id=eq.' + s.user.id, { method: 'DELETE' })
              : api('/rest/v1/sports_suivis', { method: 'POST', body: { sport_id: sp.id }, prefer: 'return=minimal,resolution=ignore-duplicates' })
            ).then(function () { document.dispatchEvent(new CustomEvent('impact:assos')); })
              .catch(function (e) { suivis[sp.id] = avant; peindre(); erreur(e); });
          });
          tete.appendChild(b);
          li.appendChild(tete);
          (sp.sports_creneaux || []).forEach(function (c) { li.appendChild(el('p', 'ae-sport-l', texteCreneau(c))); });
          var m = sp.sports_matchs || [];
          if (m.length) {
            li.appendChild(el('p', 'ae-sport-st', txt('sp_matchs')));
            m.forEach(function (x) { li.appendChild(el('p', 'ae-sport-l ae-sport-match', texteMatch(x))); });
          }
          ul.appendChild(li);
        });
        $('ae-b-sport').hidden = !ul.children.length;
      }).catch(function () { /* SQL 33 pas encore collé */ });
    };
    /* Arrivée sur la page d'une asso (Timo, 23 et 25 déc. 2026) : chaque asso a ses dessins (_data/assos_motifs.yml),
       des violons pour Classik, des voiliers pour le Défi Voile. Impact garde ses tours qui montent.
       Le logo, ou le premier dessin si l'asso n'en a pas, apparaît au centre puis rejoint sa place dans un éclat de dessins.
       Elle joue pendant que la page charge, une fois par visite et par asso, sans rien bloquer (pointer-events: none).
       Rien du tout si l'élève a réduit les animations. */
    var arriver = (function () {
      var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var imp = idF === 'impact-estp', theme = null, vue = false;
      try { theme = JSON.parse($('ae-motifs').textContent); } catch (e) { /* rien */ }
      if (theme) theme = Object.prototype.hasOwnProperty.call(theme, idF) ? theme[idF] : theme.autre;
      try { vue = window.sessionStorage.getItem('ae-entree-' + idF) === '1'; } catch (e) { /* rien */ }
      if ((!imp && !theme) || calme || vue || !document.body.animate) return function () {};
      try { window.sessionStorage.setItem('ae-entree-' + idF, '1'); } catch (e) { /* rien */ }
      var TEINTES = ['#5c9d3d', '#14586a', '#7fbf5a', '#1b6d82', '#f4c542'];
      var motifs = imp ? [] : theme.slice(2);
      var image = function (nom) { return '/assets/img/motifs/' + encodeURIComponent(nom) + '.svg'; };
      var source = imp ? '/assets/img/icon-192.png' : (logosGardes()[idF] || '');
      var fond = el('div', 'ae-entree'), lg = el('img', 'ae-entree-logo');
      fond.setAttribute('aria-hidden', 'true');
      var dessin = function (i, cls) {
        var m = el('img', cls); m.alt = '';
        m.src = image(motifs[i % motifs.length]);
        return m;
      };
      var L = window.innerWidth, H = window.innerHeight;
      if (imp) {
        var tours = el('div', 'ae-entree-tours');
        [38, 64, 48, 82, 58, 96, 70, 44, 76].forEach(function (h, i) {
          var t = el('span');
          t.style.setProperty('--t', h + '%'); t.style.setProperty('--f', TEINTES[i % TEINTES.length]);
          t.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.06)', offset: 0.8 }, { transform: 'scaleY(1)' }], { duration: 480, delay: i * 35, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
          tours.appendChild(t);
        });
        fond.appendChild(tours);
      } else {
        fond.style.setProperty('background', theme[1]);
        // Les dessins jaillissent du bas, tombent, ou traversent l'écran, selon l'asso.
        var N = L < 700 ? 14 : 22, taille = L < 700 ? 54 : 74;
        for (var i = 0; i < N; i++) {
          var m = dessin(i, 'ae-motif'), rang = (i + 0.5) / N, k = 0.75 + Math.random() * 0.6, tour = (i % 2 ? 1 : -1) * (12 + Math.random() * 26);
          var x = rang * L - taille / 2, y = Math.random() * H * 0.8 + H * 0.05, etapes;
          if (theme[0] === 'tombe') etapes = [[x, -taille * 1.5 - Math.random() * H * 0.5, -tour * 3], [x + tour, H + taille, tour * 3]];
          else if (theme[0] === 'passe') { y = rang * (H - taille); x = -taille * 1.5 - Math.random() * L * 0.7; etapes = [[x, y, 0], [(x + L) / 2, y - 26, tour / 3], [L + taille, y, 0]]; }
          else etapes = [[x, H + taille, -tour], [x + tour, y, tour], [x + tour * 1.4, y + H * 0.1, tour * 1.5]];
          m.width = m.height = taille;
          m.animate(etapes.map(function (e) { return { transform: 'translate(' + e[0] + 'px,' + e[1] + 'px) rotate(' + e[2] + 'deg) scale(' + k + ')' }; }),
            { duration: theme[0] === 'monte' ? 1300 : 1500, delay: theme[0] === 'monte' ? (i * 7 % N) * 28 : 0, easing: theme[0] === 'monte' ? 'cubic-bezier(.12,.75,.3,1)' : 'linear', fill: 'both' });
          fond.appendChild(m);
        }
      }
      lg.alt = '';
      // Pas de logo, ou logo introuvable : le dessin principal de l'asso prend sa place.
      var sansLogo = function () { lg.classList.add('ae-entree-dessin'); lg.src = image(motifs[0]); };
      if (source) {
        if (!imp) lg.addEventListener('error', sansLogo, { once: true });
        lg.src = source;
      } else sansLogo();
      lg.animate([{ transform: 'scale(0) rotate(-25deg)' }, { transform: 'scale(1.14) rotate(4deg)', offset: 0.7 }, { transform: 'none' }], { duration: 520, delay: 160, easing: 'ease-out', fill: 'backwards' });
      fond.appendChild(lg);
      document.body.appendChild(fond);
      var debut = Date.now(), parti = false;
      var eclat = function (x, y) {
        for (var i = 0; i < (imp ? 18 : 12); i++) {
          var b = imp ? el('span', 'ae-brique') : dessin(i, 'ae-brique ae-brique-motif'), a = i / (imp ? 18 : 12) * Math.PI * 2, f = 60 + Math.random() * 70;
          b.setAttribute('aria-hidden', 'true');
          b.style.setProperty('left', x + 'px'); b.style.setProperty('top', y + 'px');
          if (imp) b.style.setProperty('background-color', TEINTES[i % TEINTES.length]);
          document.body.appendChild(b);
          b.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + Math.cos(a) * f + 'px,' + (Math.sin(a) * f + 40) + 'px) rotate(' + (imp ? 180 + i * 20 : (i % 2 ? 40 : -40)) + 'deg)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' })
            .onfinish = function () { this.remove(); }.bind(b);
        }
      };
      var finir = function () {
        if (parti) return;
        parti = true;
        window.setTimeout(function () {
          var cible = $('ae-logo'), r = cible.getBoundingClientRect(), d = lg.getBoundingClientRect();
          if (!r.width || !lg.naturalWidth) { fond.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).onfinish = function () { fond.remove(); }; return; }
          var x = r.left + r.width / 2, y = r.top + r.height / 2;
          lg.animate([{ transform: 'none' }, { transform: 'translate(' + (x - d.left - d.width / 2) + 'px,' + (y - d.top - d.height / 2) + 'px) scale(' + r.width / d.width + ')' }], { duration: 460, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' });
          fond.animate([{ clipPath: 'circle(150vmax at ' + x + 'px ' + y + 'px)' }, { clipPath: 'circle(' + r.width / 2 + 'px at ' + x + 'px ' + y + 'px)' }], { duration: 480, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' })
            .onfinish = function () {
              fond.remove();
              cible.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
              eclat(x, y);
            };
        }, Math.max(0, (imp ? 760 : 1050) - (Date.now() - debut)));
      };
      window.setTimeout(finir, 1500); // réseau lent : la page n'attend pas
      return finir;
    })();
    Promise.all([
      uneAsso(idF),
      listeAssos().catch(function () { return []; })
    ]).then(function (r) {
      var a = (r[0] || [])[0];
      if (!a) { $('ae-vide').hidden = false; arriver(); return; }
      var info = (r[1] || []).filter(function (x) { return x.id === idF; })[0] || {};
      assoF = Object.assign({ abonnes: 0, suivie: false }, a, { abonnes: info.abonnes || 0, suivie: !!info.suivie });
      document.title = a.nom + ' · Impact ESTP';
      logo($('ae-logo'), assoF);
      $('ae-nom').textContent = a.nom;
      $('ae-meta').textContent = metaTxt(a);
      var majCh = function () { $('ae-chiffres').textContent = abonnesTxt(assoF.abonnes); };
      majCh();
      boutonSuivre($('ae-suivre'), assoF, majCh);
      boutonMembre($('ae-membre'), idF);
      $('ae-desc').textContent = a.description || '';
      $('ae-desc').hidden = !a.description;
      // « On recrute » (SQL 47) : bandeau et bouton « Je candidate » (demande de rôle, l'admin accepte).
      if (a.recrute && $('ae-recrute')) {
        var rx = String(a.recrute_texte || '').trim();
        $('ae-recrute-x').textContent = rx; $('ae-recrute-x').hidden = !rx;
        $('ae-recrute').hidden = false;
      }
      var liens = $('ae-liens');
      [['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['site_web', txt('site')]].forEach(function (x) {
        var u = lienSur(a[x[0]]);
        if (!u) return;
        var l = lienLogo(x[0], u, x[1]);
        if (x[0] === 'site_web') l.id = 'ae-lien-site';
        liens.appendChild(l);
      });
      // La carte d'aperçu remplace le simple lien « Site ».
      apercuSite($('ae-site'), a, function () { var ls = $('ae-lien-site'); if (ls) ls.parentNode.removeChild(ls); });
      // Groupe WhatsApp de l'asso (Timo, 15 déc.) : pour rejoindre la communauté sans connaître personne.
      if (WA.test(a.whatsapp || '')) {
        liens.insertBefore(lienLogo('whatsapp', 'https://chat.whatsapp.com/' + a.whatsapp.slice(26), txt('wa_rejoindre')), liens.firstChild);
      }
      liens.hidden = !liens.children.length;
      $('ae-fiche').hidden = false;
      arriver();
      chargerSportsFiche();
      // Évènements à venir
      evtsDe(a.id, 30).then(function (l) {
        var ul = $('ae-evts'); vider(ul);
        (l || []).forEach(function (e) { ul.appendChild(carteEvt(e, a, false)); });
        if (!ul.children.length) ul.appendChild(el('li', 'ae-petit', txt('rien')));
      }).catch(function () { /* rien */ });
      // Annonces
      api('/rest/v1/assos_annonces?select=id,texte,lien,cree_le&asso_id=eq.' + idF + '&order=cree_le.desc&limit=20').then(function (l) {
        var ul = $('ae-annonces'); vider(ul);
        (l || []).forEach(function (x) {
          var li = el('li', 'ae-annonce');
          li.appendChild(el('p', 'ae-annonce-d', jour(new Date(x.cree_le))));
          li.appendChild(el('p', 'ae-annonce-t', x.texte));
          if (lienSur(x.lien)) { var k = el('a', 'ae-lien', x.lien.replace(/^https:\/\/(www\.)?/, '').slice(0, 50)); k.href = x.lien; k.target = '_blank'; k.rel = 'noopener'; li.appendChild(k); }
          ul.appendChild(li);
        });
        if (!ul.children.length) ul.appendChild(el('li', 'ae-petit', txt('rien')));
      }).catch(function () { $('ae-annonces').appendChild(el('li', 'ae-petit', txt('rien'))); });
      chargerSondages();
      // Lien « Mon asso » pour l'équipe ; sinon bouton « Je préside cette asso » (demande validée par Impact).
      var reclamer = function (geree) {
        if (geree) return;
        roleFiche();
        // Président déjà validé par Impact (SQL 30) : plus de bouton. Sans le SQL 30, on l'affiche comme avant.
        rpc('asso_a_responsable', { p_asso: idF }).catch(function () { return false; }).then(function (deja) {
          if (deja === true) return;
          montrerReclamer();
        });
      };
      var enAttenteRecrute = function () { if ($('ae-recrute-btn')) { $('ae-recrute-btn').hidden = true; $('ae-recrute-att').hidden = false; } };
      var roleFiche = function () {
        $('ae-role-dem').hidden = false;
        if ($('ae-recrute-btn')) $('ae-recrute-btn').hidden = false;
        if (session()) api('/rest/v1/assos_roles_demandes?select=titre&asso_id=eq.' + encodeURIComponent(idF)).then(function (l) {
          if ((l || []).length) { rangAttente($('ae-role-dem'), txt('role_attente')); enAttenteRecrute(); }
        }).catch(function () { /* SQL 42 pas encore collé */ });
      };
      var montrerReclamer = function () {
        $('ae-reclamer').hidden = false;
        if (session()) rpc('mes_demandes_assos').then(function (l) {
          if ((l || []).some(function (x) { return x.asso_id === idF; })) attenteRecl();
        }).catch(function () { /* rien */ });
      };
      if (session()) rpc('mes_assos_gerees').then(function (m) {
        var geree = (m || []).some(function (x) { return x.asso_id === idF; });
        if (geree) { var g = $('ae-gerer'); g.href = g.getAttribute('href') + '?id=' + idF; g.hidden = false; }
        reclamer(geree);
      }).catch(function () { reclamer(false); });
      else reclamer(false);
    }).catch(function () { $('ae-vide').hidden = false; });
    // Partager la page de l'asso : feuille de partage du téléphone, sinon WhatsApp ou copier le lien.
    var menuP = $('ae-partage-menu'), boutonP = $('ae-partager');
    var adresseFiche = function () { return window.location.origin + window.location.pathname + '?id=' + encodeURIComponent(idF); };
    var ouvrirP = function (oui) { menuP.hidden = !oui; boutonP.setAttribute('aria-expanded', oui ? 'true' : 'false'); };
    boutonP.addEventListener('click', function () {
      var nom = $('ae-nom').textContent || '';
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        navigator.share({ title: nom, url: adresseFiche() }).catch(function () { /* annulé */ });
        return;
      }
      $('ae-partage-wa').href = 'https://wa.me/?text=' + encodeURIComponent((nom ? nom + ' : ' : '') + adresseFiche());
      ouvrirP(menuP.hidden);
    });
    $('ae-partage-wa').addEventListener('click', function () { ouvrirP(false); });
    $('ae-partage-copier').addEventListener('click', function () {
      ouvrirP(false);
      if (navigator.clipboard) navigator.clipboard.writeText(adresseFiche()).then(function () { message(txt('lien_copie'), 'ok'); }).catch(function () { /* rien */ });
    });
    document.addEventListener('click', function (ev) { if (!menuP.hidden && !ev.target.closest('.ae-partage')) ouvrirP(false); });
    var dlgR = $('ae-dlg-recl');
    var fermerR = function () { if (dlgR.close) dlgR.close(); else dlgR.removeAttribute('open'); };
    $('ae-reclamer').addEventListener('click', function () {
      if (!session()) { connexion(); window.location.href = URL_COMPTE; return; }
      $('ae-f-recl').reset();
      if (dlgR.showModal) dlgR.showModal(); else dlgR.setAttribute('open', '');
      $('ae-r-mail').focus();
    });
    $('ae-r-annuler').addEventListener('click', fermerR);
    $('ae-f-recl').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var mail = $('ae-r-mail').value.trim().toLowerCase();
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(mail) || mail.length > 160) { $('ae-r-mail').setAttribute('aria-invalid', 'true'); $('ae-r-mail').focus(); return; }
      $('ae-r-mail').removeAttribute('aria-invalid');
      var b = $('ae-r-envoyer'); b.disabled = true;
      api('/rest/v1/assos_demandes', { method: 'POST', prefer: 'return=minimal', body: {
        asso_id: idF, role: $('ae-r-role').value.trim().slice(0, 40) || 'Président', email_asso: mail
      } }).then(function () {
        fermerR(); attenteRecl(); message(txt('demande_ok'), 'ok');
      }).catch(function (e) {
        // Déjà une demande en attente pour cette asso (index unique) : on l'affiche comme telle.
        if (e && e.statut === 409) { fermerR(); attenteRecl(); return; }
        erreur(e);
      }).then(function () { b.disabled = false; });
    });
    // « Je fais partie du bureau » (SQL 42) : l'élève choisit son rôle, l'admin de la page accepte ou refuse.
    var dlgRole = $('ae-dlg-role');
    if (dlgRole) {
      var roleDem = choixRole('', txt('role'));
      $('ae-role-l').appendChild(roleDem.node);
      var titreRole = $('ae-role-t').textContent;
      var fermerRole = function () { if (dlgRole.close) dlgRole.close(); else dlgRole.removeAttribute('open'); $('ae-role-t').textContent = titreRole; };
      dlgRole.addEventListener('close', function () { $('ae-role-t').textContent = titreRole; });
      // « Je candidate » du bandeau « On recrute » : la même demande de rôle, avec un autre titre.
      if ($('ae-recrute-btn')) $('ae-recrute-btn').addEventListener('click', function () {
        if (!session()) { connexion(); window.location.href = URL_COMPTE; return; }
        $('ae-role-dem').click();
        $('ae-role-t').textContent = txt('recrute_dlg');
      });
      $('ae-role-dem').addEventListener('click', function () {
        if (!session()) { connexion(); window.location.href = URL_COMPTE; return; }
        if (dlgRole.showModal) dlgRole.showModal(); else dlgRole.setAttribute('open', '');
        roleDem.sel.focus();
      });
      $('ae-role-annuler').addEventListener('click', fermerRole);
      $('ae-f-role').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var v = roleDem.get();
        if (!v) { roleDem.sel.focus(); return; }
        var b = $('ae-role-envoyer'); b.disabled = true;
        rpc('asso_role_demander', { p_asso: idF, p_titre: v }).then(function () {
          fermerRole(); rangAttente($('ae-role-dem'), txt('role_attente')); enAttenteRecrute(); message(txt('role_ok'), 'ok');
        }).catch(erreur).then(function () { b.disabled = false; });
      });
    }
    return;
  }

  /* ---------- Rejoindre (/assos/rejoindre/?c=…) ----------
     Timo, 21 déc. 2026 : « hyper simple, sans friction ». Tout se fait sur cette page, sans aller dans Mon profil :
     1. pas connecté : adresse @estp.fr puis code reçu par mail (même onglet, aucun lien à ouvrir ailleurs) ;
     2. connecté avec une autre adresse : confirmation de l'adresse @estp.fr, la page attend toute seule le clic sur le lien ;
     3. élève vérifié : la demande part, Impact la valide. */
  if (mode === 'rejoindre') {
    var code = new URLSearchParams(window.location.search).get('c') || '';
    var rmsg = $('ae-r-msg');
    var dire = function (t, genre) { rmsg.textContent = t || ''; rmsg.className = genre ? 'compte-msg ' + genre : ''; };
    if (!/^[A-Za-z0-9]{10,40}$/.test(code)) { dire(txt('r_inconnu')); return; }
    var fMail = $('ae-r-form'), fCode = $('ae-r-code-form'), champM = $('ae-r-mail-cnx'), champC = $('ae-r-code');
    var ESTP = /^[^@\s]{1,100}@([a-z0-9-]+\.)*estp\.fr$/i;
    var memo = function (m) { try { if (m) window.localStorage.setItem('impact-mail-connexion', m); return window.localStorage.getItem('impact-mail-connexion') || ''; } catch (e) { return m || ''; } };
    // Si la personne passe quand même par le lien du mail ou par Mon profil, elle revient ici.
    try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + '?c=' + code, t: Date.now() })); } catch (e) { /* rien */ }

    // Nom et logo de l'asso dès l'arrivée (SQL 39). Sans réponse : le titre de la page reste.
    rpc('asso_par_code', { p_code: code }).then(function (r) {
      var x = (r || [])[0];
      if (!x || !x.nom) return;
      $('ae-r-titre').textContent = txt('r_titre').replace('%a', x.nom);
      var lg = $('ae-r-logo'); logo(lg, x); lg.hidden = false;
    }).catch(function () { /* rien */ });

    var demander = function () {
      fMail.hidden = true; fCode.hidden = true;
      dire(txt('r_envoi'));
      return rpc('asso_rejoindre', { p_code: code }).then(function (r) {
        var x = (r || [])[0] || { resultat: 'inconnu' };
        var nom = x.nom || '';
        dire(txt('r_' + x.resultat).replace('%a', nom), x.resultat === 'inconnu' || x.resultat === 'expire' ? 'erreur' : 'ok');
        if (x.resultat === 'membre' || x.resultat === 'deja') {
          var b = $('ae-r-btn'); b.href = b.getAttribute('href') + '?id=' + encodeURIComponent(x.asso_id); b.hidden = false;
        }
        try { window.localStorage.removeItem('impact-apres-connexion'); } catch (e) { /* rien */ }
      });
    };

    // Étape 2 : connecté mais adresse d'école pas encore confirmée.
    var attente = null;
    var etapeEcole = function () {
      fCode.hidden = true; fMail.hidden = false;
      $('ae-r-mail-btn').textContent = txt('r_ecole_btn');
      dire(txt('r_ecole_txt'));
      if (!champM.value) { var s = session(); var m0 = s && s.user && s.user.email; if (m0 && ESTP.test(m0)) champM.value = m0; }
      fMail.onsubmit = function (ev) {
        ev.preventDefault();
        var m = champM.value.trim().toLowerCase();
        if (!ESTP.test(m)) { dire(txt('r_pas_estp'), 'erreur'); champM.focus(); return; }
        var b = $('ae-r-mail-btn'); b.disabled = true;
        rpc('ecole_demander', { p_email: m }).then(function (r) {
          if (r === 'deja') { return verifier(); }
          if (r === 'attends') { dire(txt('r_trop'), 'erreur'); return; }
          if (r !== 'envoye') { dire(txt('r_pas_estp'), 'erreur'); return; }
          fMail.hidden = true;
          dire(txt('r_ecole_attente').replace('%m', m), 'ok');
          // La page continue seule dès que le lien du mail est touché (sur ce téléphone ou ailleurs).
          clearInterval(attente);
          var n = 0;
          attente = setInterval(function () {
            if (++n > 300) { clearInterval(attente); return; }
            rpc('est_eleve').then(function (ok) { if (ok === true) { clearInterval(attente); demander(); } }).catch(function () { /* on réessaie */ });
          }, 4000);
        }).catch(function () { dire(txt('erreur'), 'erreur'); }).then(function () { b.disabled = false; });
      };
    };
    var verifier = function () {
      return rpc('est_eleve').then(function (ok) {
        if (ok === true) return demander();
        etapeEcole();
      }).catch(function () { dire(txt('erreur'), 'erreur'); });
    };

    // Étape 1 : connexion par code, sur cette page (Turnstile si la clé est posée, comme Mon profil).
    var auth = function (chemin, corps) {
      return fetch(cfg.url + '/auth/v1/' + chemin, {
        method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' }, body: JSON.stringify(corps)
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, statut: r.status, d: d || {} }; }); });
    };
    var etapeConnexion = function () {
      fMail.hidden = false; fCode.hidden = true;
      $('ae-r-mail-btn').textContent = txt('r_mail_btn');
      dire('');
      if (!champM.value) champM.value = memo();
      champM.addEventListener('focus', function () { if (window.ImpactTs) window.ImpactTs.preparer('ae-r-ts'); });
      fMail.onsubmit = function (ev) {
        ev.preventDefault();
        var m = champM.value.trim().toLowerCase();
        if (!ESTP.test(m)) { dire(txt('r_pas_estp'), 'erreur'); champM.focus(); return; }
        var b = $('ae-r-mail-btn'); b.disabled = true;
        dire(txt('r_envoi'));
        var ts = window.ImpactTs ? window.ImpactTs.jeton('ae-r-ts') : Promise.resolve('');
        ts.then(function (jt) {
          var corps = { email: m, create_user: true, data: { langue: langue } };
          if (jt) corps.gotrue_meta_security = { captcha_token: jt };
          return auth('otp?redirect_to=' + encodeURIComponent('https://impactestp.fr' + URL_COMPTE), corps);
        }).then(function (r) {
          if (window.ImpactTs) window.ImpactTs.reset('ae-r-ts');
          if (!r.ok) { dire(r.statut === 429 ? txt('r_trop') : txt('erreur'), 'erreur'); return; }
          memo(m);
          fMail.hidden = true; fCode.hidden = false;
          dire(txt('r_code_envoye').replace('%m', m), 'ok');
          champC.focus();
        }).catch(function () { dire(txt('erreur'), 'erreur'); }).then(function () { b.disabled = false; });
      };
      fCode.onsubmit = function (ev) {
        ev.preventDefault();
        var m = champM.value.trim().toLowerCase() || memo();
        var c = (champC.value || '').replace(/\D/g, '');
        if (c.length < 6) { dire(txt('r_code_faux'), 'erreur'); champC.focus(); return; }
        var b = $('ae-r-code-btn'); b.disabled = true;
        auth('verify', { type: 'email', email: m, token: c }).then(function (r) {
          if (!r.ok || !r.d.access_token || !r.d.user) { dire(txt('r_code_faux'), 'erreur'); return; }
          var s = r.d;
          if (!s.expires_at && s.expires_in) s.expires_at = Math.floor(Date.now() / 1000) + s.expires_in;
          // Même format que supabase-js : le reste du site retrouve la session.
          try { window.localStorage.setItem(CLE, JSON.stringify(s)); } catch (e) { /* rien */ }
          return verifier();
        }).catch(function () { dire(txt('erreur'), 'erreur'); }).then(function () { b.disabled = false; });
      };
      $('ae-r-autre').addEventListener('click', function () { fCode.hidden = true; fMail.hidden = false; champC.value = ''; dire(''); champM.focus(); });
    };

    if (session()) verifier(); else etapeConnexion();
    return;
  }

  /* ---------- Gestion (/assos/gerer/) ---------- */
  if (mode !== 'gerer') return;
  // Démo de la trésorerie, sans compte (Timo, 22 déc.) : /assos/gerer/?demo=tresorerie. Données fictives, rien n'est enregistré.
  // Même principe pour les outils du bureau : /assos/gerer/?demo=bureau.
  var demo = (/(?:^|[?&])demo=(tresorerie|bureau|tableau)(?:&|$)/.exec(window.location.search) || [])[1];
  if (demo) {
    var panneauDemo = demo === 'bureau' ? 'bureau' : demo === 'tableau' ? 'tableau' : 'tresor';
    $('ae-g-titre').textContent = txt('demo_titre');
    $('ae-onglets').hidden = true;
    racine.querySelectorAll('.ae-panneau').forEach(function (p) { p.hidden = p.getAttribute('data-panneau') !== panneauDemo; });
    $('ae-g').hidden = false;
    var bandeau = $('ae-demo'); if (bandeau) bandeau.hidden = false;
    // tresorerie.js (chargé après ce script) lance la démo lui-même avec ce nom.
    if ($('tr')) $('tr').setAttribute('data-nom', txt('demo_asso'));
    if ($('bu')) $('bu').setAttribute('data-nom', txt('demo_asso'));
    if ($('tb')) $('tb').setAttribute('data-nom', txt('demo_asso'));
    return;
  }
  if (!session()) { connexion(); return; }
  var mes = [], courante = null, asso = null, admin = false, tresorier = false;
  var TRESORIER = /(tr[eé]sor|treasur|tesor|schatz|sayman|arkëtar|skarbnik|कोषाध्यक्ष)/i;
  var choix = $('ae-g-choix');

  // 4 onglets (Timo, 25 déc.) : Page montre aussi le départ en 3 étapes et les chiffres ; les autres outils s'ouvrent depuis « Plus ».
  var HAUT = ['page', 'evts', 'equipe', 'plus'];
  var onglet = function (nom, partie) {
    var outil = HAUT.indexOf(nom) === -1, carte = outil ? racine.querySelector('.ae-plus [data-vers="' + nom + '"] .ae-plus-n') : null;
    $('ae-onglets').querySelectorAll('[role="tab"]').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-onglet') === (outil ? 'plus' : nom) ? 'true' : 'false'); });
    racine.querySelectorAll('.ae-panneau').forEach(function (p) {
      var k = p.getAttribute('data-panneau');
      p.hidden = k === 'depart' ? nom !== 'page' || !departOuvert : k === 'tableau' ? nom !== 'page' : k !== nom;
    });
    $('ae-sous').hidden = !outil;
    $('ae-sous-t').textContent = carte ? carte.textContent : '';
    if (nom === 'evts') chargerEvts();
    // Tableau de bord : assets/js/tableau.js (vues, abonnés, billets, à faire, prochains évènements).
    if (nom === 'page') document.dispatchEvent(new CustomEvent('ae-tableau', { detail: { asso: courante, admin: admin, tresorier: tresorier, nom: asso ? asso.nom : '' } }));
    if (nom === 'ann') chargerAnn();
    if (nom === 'sport') chargerSports();
    if (nom === 'sond') chargerSond();
    if (nom === 'equipe') { chargerEquipe(); chargerAdherents(); }
    // Trésorerie : assets/js/tresorerie.js remplit l'onglet pour l'asso choisie.
    if (nom === 'tresor') document.dispatchEvent(new CustomEvent('ae-tresor', { detail: { asso: courante, admin: admin, tresorier: tresorier, nom: asso ? asso.nom : '' } }));
    // Outils du bureau : assets/js/bureau.js (tâches, sponsors, venue, passation).
    if (nom === 'bureau') document.dispatchEvent(new CustomEvent('ae-bureau', { detail: { asso: courante, admin: admin, tresorier: tresorier, nom: asso ? asso.nom : '', section: partie || '' } }));
  };
  $('ae-sous-r').addEventListener('click', function () { onglet('plus'); });
  racine.querySelectorAll('.ae-plus [data-vers]').forEach(function (b) {
    b.addEventListener('click', function () { onglet(b.getAttribute('data-vers')); });
  });
  $('ae-onglets').querySelectorAll('[role="tab"]').forEach(function (b) {
    b.addEventListener('click', function () { onglet(b.getAttribute('data-onglet')); });
  });
  // Le tableau de bord envoie vers un onglet (et peut ouvrir un nouvel évènement).
  document.addEventListener('ae-aller', function (ev) {
    var d = ev.detail || {};
    if (!courante || !/^(page|evts|tresor|bureau|ann|sond|sport|equipe)$/.test(d.onglet || '')) return;
    onglet(d.onglet, /^(taches|sponsors|venue)$/.test(d.section || '') ? d.section : '');
    if (d.onglet === 'evts' && d.nouvel) ouvrirAs();
    var o = $('ae-onglets'); if (o && o.scrollIntoView) o.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  var remplirPage = function () {
    logo($('ae-g-logo'), asso);
    $('ae-p-nom').value = asso.nom || '';
    $('ae-p-desc').value = asso.description || '';
    $('ae-p-campus').value = asso.campus || 'cachan';
    $('ae-p-cat').value = asso.categorie || 'autre';
    $('ae-p-insta').value = asso.instagram || '';
    $('ae-p-site').value = asso.site_web || '';
    if ($('ae-p-linkedin')) $('ae-p-linkedin').value = asso.linkedin || '';
    $('ae-p-inscr').value = asso.lien_inscription || '';
    $('ae-p-wa').value = asso.whatsapp || '';
    if ($('ae-p-recrute-b')) {
      $('ae-p-recrute-b').hidden = !('recrute' in asso);
      $('ae-p-recrute').checked = !!asso.recrute;
      $('ae-p-recrute-t').value = asso.recrute_texte || '';
      $('ae-p-recrute-l').hidden = !asso.recrute;
    }
    $('ae-p-wa').closest('label').hidden = !('whatsapp' in asso);
    apercuSite($('ae-p-site-apercu'), asso);
    var v = $('ae-g-voir'); v.href = urlFiche(asso.id); v.hidden = false;
    $('ae-g-titre').textContent = asso.nom;
    majDepart();
  };
  /* Départ en 3 étapes (Timo, 25 déc.) : logo, une phrase, premier évènement. La carte disparaît une fois les trois faites. */
  var departOuvert = false, aEvt = null;
  var majDepart = function () {
    var fait = { logo: !!asso.logo, desc: !!(asso.description || '').trim(), evt: aEvt !== false };
    racine.querySelectorAll('.ae-dep').forEach(function (li) {
      var ok = fait[li.getAttribute('data-dep')];
      li.classList.toggle('ae-dep-ok', ok);
      li.querySelector('.ae-dep-act').hidden = ok;
      li.querySelector('.ae-dep-n').textContent = ok ? '✓' : String(['logo', 'desc', 'evt'].indexOf(li.getAttribute('data-dep')) + 1);
    });
    departOuvert = aEvt !== null && !(fait.logo && fait.desc && fait.evt);
    $('ae-depart').hidden = !departOuvert || $('ae-onglets').querySelector('[data-onglet="page"]').getAttribute('aria-selected') !== 'true';
  };
  var chargerDepart = function () {
    var id = courante;
    api('/rest/v1/assos_evenements?select=id&asso_id=eq.' + encodeURIComponent(id) + '&limit=1').then(function (l) {
      if (id !== courante) return;
      aEvt = !!(l || []).length;
      majDepart();
    }).catch(function () { /* la carte reste cachée */ });
  };
  $('ae-f-dep').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = $('ae-dep-phrase').value.trim(), b = ev.target.querySelector('button');
    if (v.length < 3) { $('ae-dep-phrase').focus(); return; }
    b.disabled = true;
    api('/rest/v1/assos?id=eq.' + encodeURIComponent(courante), { method: 'PATCH', body: { description: v }, prefer: 'return=minimal' }).then(function () {
      asso.description = v; $('ae-p-desc').value = v; $('ae-dep-phrase').value = '';
      majDepart(); message(txt('enregistre'), 'ok');
    }).catch(erreur).then(function () { b.disabled = false; });
  });
  $('ae-dep-evt').addEventListener('click', function () { onglet('evts'); ouvrirAs(); });
  var nouvelDemande = new URLSearchParams(window.location.search).get('nouvel') === '1';
  var retourStripe = !!new URLSearchParams(window.location.search).get('stripe');
  var ouvrir = function (id) {
    courante = id; aEvt = null;
    admin = !!(mes.filter(function (m) { return m.asso_id === id; })[0] || {}).admin;
    try { window.localStorage.setItem('impact-asso-geree', id); } catch (e) { /* rien */ }
    uneAsso(id).then(function (l) {
      asso = (l || [])[0];
      if (!asso) return;
      remplirPage();
      chargerDepart();
      $('ae-onglet-sport').hidden = ['sport', 'bde'].indexOf(asso.categorie) === -1;
      $('ae-g').hidden = false;
      chargerInvites();
      chargerAdherents();
      // Tout le bureau arrive sur le tableau de bord (Timo, 22 déc. : « tout voir, super rapidement »).
      tresorier = false;
      var direct = !nouvelDemande && !retourStripe;
      if (direct) onglet('page');
      rpc('asso_equipe', { p_asso: id }).then(function (l) {
        var m = (l || []).filter(function (x) { return x.moi; })[0];
        tresorier = !!(m && TRESORIER.test(m.titre || ''));
      }).catch(function () { /* rien */ });
      // Depuis « Mes assos » du profil (?nouvel=1) : l'assistant d'évènement s'ouvre tout de suite.
      if (nouvelDemande) { nouvelDemande = false; onglet('evts'); ouvrirAs(); }
      else if (retourStripe) { retourStripe = false; onglet('evts'); }
    }).catch(erreur);
  };
  choix.addEventListener('change', function () { ouvrir(choix.value); });
  if ($('ae-p-recrute')) $('ae-p-recrute').addEventListener('change', function () {
    $('ae-p-recrute-l').hidden = !$('ae-p-recrute').checked;
    if ($('ae-p-recrute').checked) $('ae-p-recrute-t').focus();
  });

  // Page : enregistrer
  var verifLien = function (id) { var v = $(id).value.trim(); if (v && !/^https:\/\//.test(v)) v = 'https://' + v.replace(/^http:\/\//, ''); $(id).value = v; return v; };
  $('ae-f-page').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nom = $('ae-p-nom').value.trim();
    if (nom.length < 2) { $('ae-p-nom').focus(); return; }
    var corps = {
      nom: nom, description: $('ae-p-desc').value.trim(), campus: $('ae-p-campus').value, categorie: $('ae-p-cat').value,
      instagram: verifLien('ae-p-insta'), site_web: verifLien('ae-p-site'), lien_inscription: verifLien('ae-p-inscr')
    };
    if ('linkedin' in asso) {
      var li = verifLien('ae-p-linkedin');
      if (li && !/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//.test(li)) { $('ae-p-infos').open = true; $('ae-p-linkedin').focus(); return; }
      corps.linkedin = li;
    }
    if ('recrute' in asso && $('ae-p-recrute')) {
      corps.recrute = $('ae-p-recrute').checked;
      corps.recrute_texte = $('ae-p-recrute-t').value.trim().slice(0, 160);
    }
    if ('whatsapp' in asso) {
      var wa = verifLien('ae-p-wa');
      if (wa && !WA.test(wa)) { $('ae-p-infos').open = true; $('ae-p-wa').focus(); return; }
      corps.whatsapp = wa;
    }
    var b = ev.target.querySelector('[type="submit"]'); b.disabled = true;
    api('/rest/v1/assos?id=eq.' + encodeURIComponent(courante), { method: 'PATCH', body: corps, prefer: 'return=minimal' }).then(function () {
      message(txt('enregistre'), 'ok');
      uneAsso(courante).then(function (l) { if (l && l[0]) { asso = l[0]; remplirPage(); } }).catch(function () { /* rien */ });
      var o = choix.querySelector('option[value="' + courante + '"]'); if (o) o.textContent = nom;
    }).catch(erreur).then(function () { b.disabled = false; });
  });

  // Logo : recadré en carré 320 px, envoyé en WebP dans le stockage de l'asso
  var changerLogo = function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f || !window.createImageBitmap) return;
    createImageBitmap(f).then(function (img) {
      var c = document.createElement('canvas'); c.width = 320; c.height = 320;
      var cote = Math.min(img.width, img.height);
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 320, 320);
      ctx.drawImage(img, (img.width - cote) / 2, (img.height - cote) / 2, cote, cote, 0, 0, 320, 320);
      return new Promise(function (ok) { c.toBlob(ok, 'image/webp', 0.86); });
    }).then(function (blob) {
      if (!blob) throw new Error('image');
      var chemin = courante + '/logo-' + Date.now() + '.webp';
      return api('/storage/v1/object/assos/' + chemin, { method: 'POST', body: blob, type: 'image/webp', garder: true }).then(function () {
        var url = cfg.url + '/storage/v1/object/public/assos/' + chemin;
        return api('/rest/v1/assos?id=eq.' + encodeURIComponent(courante), { method: 'PATCH', body: { logo: url }, prefer: 'return=minimal' }).then(function () { asso.logo = url; remplirPage(); message(txt('enregistre'), 'ok'); });
      });
    }).catch(erreur);
  };
  $('ae-g-fichier').addEventListener('change', changerLogo);
  $('ae-dep-fichier').addEventListener('change', changerLogo);

  // Affiche d'un évènement : réduite à 1080 px de large en WebP (moins de 500 Ko), dans le dossier de l'asso.
  var envoyerAffiche = function (f) {
    if (!window.createImageBitmap) return Promise.reject(new Error('image'));
    return createImageBitmap(f).then(function (img) {
      var essai = function (larg, q) {
        var w = Math.min(larg, img.width), h = Math.round(img.height * w / img.width);
        if (h > 1600) { w = Math.round(w * 1600 / h); h = 1600; }
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        return new Promise(function (ok) { c.toBlob(ok, 'image/webp', q); }).then(function (blob) {
          if (!blob) throw new Error('image');
          return blob.size > 500000 && larg > 500 ? essai(Math.round(larg * 0.75), 0.75) : blob;
        });
      };
      return essai(1080, 0.82);
    }).then(function (blob) {
      var chemin = courante + '/affiche-' + Date.now() + '.webp';
      return api('/storage/v1/object/assos/' + chemin, { method: 'POST', body: blob, type: 'image/webp', garder: true }).then(function () {
        return cfg.url + '/storage/v1/object/public/assos/' + chemin;
      });
    });
  };
  // Évènements
  // Carte d'un évènement dans la gestion (Timo, 15 déc.) : affiche en vignette, infos sur deux lignes, actions en pictogrammes.
  var SVG = 'http://www.w3.org/2000/svg';
  var ICO_G = {
    modifier: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
    annuler: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM6 6l12 12',
    retirer: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6'
  };
  var boutonG = function (nom, aria, cls) {
    var b = el('button', 'btn btn-ico ae-g-act ' + (cls || '')); b.type = 'button';
    b.setAttribute('aria-label', aria); b.title = aria;
    var sv = document.createElementNS(SVG, 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('aria-hidden', 'true');
    var pa = document.createElementNS(SVG, 'path'); pa.setAttribute('d', ICO_G[nom]); sv.appendChild(pa); b.appendChild(sv);
    return b;
  };
  // Deux touches pour les actions définitives : la première arme le bouton (rouge), la seconde confirme.
  var confirmer = function (b, faire) {
    b.addEventListener('click', function () {
      if (b.getAttribute('data-ok') !== '1') {
        b.setAttribute('data-ok', '1'); b.setAttribute('aria-label', txt('confirmer')); b.title = txt('confirmer');
        setTimeout(function () { b.removeAttribute('data-ok'); }, 4000);
        return;
      }
      faire();
    });
  };
  // Réponse de l'asso à une invitation (ou retrait plus tard).
  var repondre = function (evt, ok) { return api('/rest/v1/rpc/partenaire_repondre', { method: 'POST', body: { p_evt: evt, p_asso: courante, p_ok: ok } }); };
  // Invitations reçues : au-dessus des onglets, pour les voir dès l'arrivée.
  var chargerInvites = function () {
    var z = $('ae-invites'), demandee = courante;
    vider(z); z.hidden = true;
    partenaires('asso_id=eq.' + encodeURIComponent(courante) + '&statut=eq.invite').then(function (p) {
      if (!p.length || demandee !== courante) return;
      return evts('id=in.(' + p.map(function (x) { return x.evenement_id; }).join(',') + ')&statut=eq.publie&fin=gte.' + new Date().toISOString() + '&order=debut.asc').then(function (l) { return completer(l, courante); }).then(function (l) {
        if (demandee !== courante) return;
        vider(z);
        l.forEach(function (e) {
          if (!e.orga) return;
          var moi = e.avec.filter(function (x) { return x.id === courante; })[0] || {}, d = new Date(e.debut);
          var li = el('li', 'ae-invite');
          var c = el('div', 'ae-invite-corps');
          c.appendChild(el('p', 'ae-invite-a', txt('p_invite').replace('%a', e.orga.nom)));
          c.appendChild(el('p', 'ae-gc-t', e.titre));
          c.appendChild(el('p', 'ae-gc-q', [jour(d), horaires(d, new Date(e.fin)), moi.role].filter(Boolean).join(' · ')));
          li.appendChild(c);
          var b = el('div', 'ae-invite-b');
          [['p_accepter', true, 'btn small primary'], ['p_refuser', false, 'btn small']].forEach(function (x) {
            var k = el('button', x[2], txt(x[0])); k.type = 'button';
            k.addEventListener('click', function () {
              b.querySelectorAll('button').forEach(function (y) { y.disabled = true; });
              repondre(e.id, x[1]).then(function () {
                chargerInvites();
                if (x[1]) onglet('evts');
              }).catch(function (er) { b.querySelectorAll('button').forEach(function (y) { y.disabled = false; }); erreur(er); });
            });
            b.appendChild(k);
          });
          li.appendChild(b);
          z.appendChild(li);
        });
        z.hidden = !z.children.length;
      });
    }).catch(function () { /* rien */ });
  };
  var carteGestion = function (e) {
    var li = el('li', 'ae-gc');
    var d = new Date(e.debut), f = new Date(e.fin), annule = e.statut === 'annule';
    if (annule) li.classList.add('ae-gc-annule');
    var vis = el('div', 'ae-gc-vis');
    if (AFFICHE.test(e.affiche || '')) {
      var img = el('img'); img.src = e.affiche; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; vis.appendChild(img);
    } else {
      vis.classList.add('ae-gc-date');
      vis.appendChild(el('span', 'ae-evt-j', String(d.getDate())));
      vis.appendChild(el('span', 'ae-evt-m', new Intl.DateTimeFormat(langue, { month: 'short' }).format(d).replace('.', '')));
    }
    li.appendChild(vis);
    var corps = el('div', 'ae-gc-corps');
    var t = el('p', 'ae-gc-t', e.titre);
    corps.appendChild(t);
    corps.appendChild(el('p', 'ae-gc-q', [jour(d), horaires(d, f)].filter(Boolean).join(' · ')));
    if (e.lieu) corps.appendChild(el('p', 'ae-gc-q', e.lieu));
    var tags = el('p', 'ae-gc-tags');
    if (annule) tags.appendChild(el('span', 'ae-gc-tag ae-gc-tag-rouge', txt('annule')));
    if (e.visibilite === 'membres') tags.appendChild(el('span', 'ae-gc-tag', txt('e_vis_membres')));
    if (Number(e.prix) > 0) tags.appendChild(el('span', 'ae-gc-tag', String(e.prix).replace('.', ',') + ' €' + (e.paiement === 'impact' ? ' · ' + txt('e_paie_carte') : '')));
    else if (e.places != null) tags.appendChild(el('span', 'ae-gc-tag', txt('gratuit')));
    if (e.places != null && e.places >= ILLIMITE) tags.appendChild(el('span', 'ae-gc-tag', txt('e_illimite')));
    if (e.admission === 'validation') tags.appendChild(el('span', 'ae-gc-tag ae-gc-tag-valide', txt('e_adm_tag')));
    if (e.inscriptions_fin) {
      var lf = new Date(e.inscriptions_fin);
      tags.appendChild(el('span', 'ae-gc-tag', lf < new Date() ? txt('e_clos_tag') : txt('e_limite_tag').replace('%d', jour(lf))));
    }
    if (e.questions && e.questions.length) tags.appendChild(el('span', 'ae-gc-tag', txt('e_q_tag').replace('%n', e.questions.length)));
    // Assos partenaires : le bureau qui organise voit aussi celles qui n'ont pas encore répondu.
    (e.avec || []).forEach(function (x) {
      if (x.id === courante || (e.orga && x.statut !== 'accepte')) return;
      tags.appendChild(el('span', 'ae-gc-tag ae-gc-tag-asso' + (x.statut === 'accepte' ? ' ae-gc-tag-ok' : ''), x.nom + (x.role ? ' (' + x.role + ')' : '') + (x.statut === 'invite' ? ' · ' + txt('p_attente') : x.statut === 'refuse' ? ' · ' + txt('p_refuse') : '')));
    });
    if (e.orga) corps.insertBefore(el('p', 'ae-gc-q', txt('e_orga').replace('%a', e.orga.nom)), t.nextSibling);
    if (tags.children.length) corps.appendChild(tags);
    li.appendChild(corps);
    var bas = el('div', 'ae-gc-bas');
    var B = window.ImpactBillets;
    // Évènement d'une autre asso : scanner les billets à l'entrée, ou se retirer. Le reste appartient à l'asso qui organise.
    if (e.orga) {
      if (B && !annule && e.places != null) B.gestion({ id: e.id, titre: e.titre, debut: e.debut, fin: e.fin, lieu: e.lieu, places: e.places, prix: null, lien: e.lien, asso_nom: e.orga.nom, scanSeul: true }, bas);
      if (!annule) {
        var za = el('span', 'ae-gc-acts'), q = boutonG('annuler', txt('p_quitter'));
        confirmer(q, function () { repondre(e.id, false).then(chargerEvts).catch(erreur); });
        za.appendChild(q); bas.appendChild(za);
      }
      if (bas.children.length) li.appendChild(bas);
      return li;
    }
    if (B && !annule && e.places != null) B.gestion({ id: e.id, titre: e.titre, debut: e.debut, fin: e.fin, lieu: e.lieu, places: e.places, prix: null, lien: e.lien, asso_nom: asso && asso.nom, admission: e.admission }, bas);
    var acts = el('span', 'ae-gc-acts');
    if (!annule) {
      var m = boutonG('modifier', txt('modifier'), 'ae-g-modifier');
      m.addEventListener('click', function () { ouvrirAs(e); });
      acts.appendChild(m);
      var an = boutonG('annuler', txt('annuler_evt'));
      confirmer(an, function () { api('/rest/v1/assos_evenements?id=eq.' + e.id, { method: 'PATCH', body: { statut: 'annule' }, prefer: 'return=minimal' }).then(chargerEvts).catch(erreur); });
      acts.appendChild(an);
    }
    var r = boutonG('retirer', txt('retirer'));
    confirmer(r, function () { api('/rest/v1/assos_evenements?id=eq.' + e.id, { method: 'PATCH', body: { statut: 'retire' }, prefer: 'return=minimal' }).then(chargerEvts).catch(erreur); });
    acts.appendChild(r);
    bas.appendChild(acts);
    li.appendChild(bas);
    return li;
  };
  /* Paiement par carte dans l'appli (Stripe Connect, SQL 40, 22 déc.) : l'asso relie SON compte Stripe une fois,
     puis choisit « Carte bancaire dans l'appli » dans la billetterie d'un évènement. L'argent va sur son compte Stripe. */
  var STRIPE = !!document.getElementById('billets-stripe');
  var stripePret = false;
  var paiements = function (corps) {
    return jeton().then(function (s) {
      if (!s) throw new Error('connexion');
      return fetch(cfg.url + '/functions/v1/paiements', {
        method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(corps)
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error((d && d.erreur) || String(r.status)); return d; });
    });
  };
  /* Billetterie d'un évènement (Timo, 22 déc.) : un seul choix, puis seulement les champs utiles.
     aucune : pas d'inscription ; appli : gratuit, billet QR ; carte : payant par carte dans l'appli ; lien : HelloAsso ou autre. */
  var ILLIMITE = 5000; // « Places illimitées » = 5 000 places (les fonctions SQL comptent toujours des places)
  var stripeEtat = {};
  var modeEvt = function () { return $('ae-e-mode') ? $('ae-e-mode').value : 'aucune'; };
  var nombreChamp = function (id) { return parseFloat(String($(id).value).replace(',', '.')); };
  var majMode = function () {
    var m = modeEvt();
    var opt = $('ae-e-mode').querySelector('option[value="carte"]');
    if (opt) { opt.hidden = !STRIPE; opt.disabled = !STRIPE; }
    var billets = m === 'appli' || m === 'carte';
    $('ae-e-places-l').hidden = !billets;
    $('ae-e-prix-l').hidden = !(m === 'carte' || m === 'lien');
    $('ae-e-adm-l').hidden = m !== 'appli';
    $('ae-e-limite-l').hidden = !billets;
    $('ae-e-lien-l').hidden = m !== 'lien';
    // Carte choisie mais pas encore activée pour l'asso : on le dit, avec le bouton d'activation (admin ou trésorier).
    var off = m === 'carte' && !stripePret;
    $('ae-e-carte-off').hidden = !off;
    var gere = typeof stripeEtat.peut === 'boolean' ? stripeEtat.peut : admin;
    $('ae-e-carte-activer').hidden = !gere;
    $('ae-e-carte-txt').textContent = stripeEtat.compte ? txt('stripe_attente') : gere ? txt('e_carte_off') : txt('e_carte_demander');
    var il = $('ae-e-illimite').checked;
    $('ae-e-places').disabled = il; $('ae-e-places').hidden = il;
    if (il) $('ae-e-places').value = '';
  };
  var majPaie = majMode;
  // Simulateur de frais (carte dans l'appli / HelloAsso) : estimation, le vrai calcul est fait par la fonction paiements.
  var simFrais = function () {
    var d = $('ae-frais'), inp = $('ae-frais-prix'), nbi = $('ae-frais-nb');
    if (!d || !inp || !nbi || d.getAttribute('data-ok')) return;
    d.setAttribute('data-ok', '1');
    var pc = Number(d.getAttribute('data-pc'));
    if (!(pc >= 0)) pc = 0;
    var eur = function (c) { return (c / 100).toLocaleString(document.documentElement.lang || 'fr', { style: 'currency', currency: 'EUR' }); };
    var nombre = function (x, max) { return Math.min(max, Math.max(0, Number(String(x).replace(',', '.')) || 0)); };
    var maj = function () {
      var p = Math.round(nombre(inp.value, 1000) * 100);
      var n = Math.max(1, Math.round(nombre(nbi.value, 100000)));
      // Par billet (en centimes), comme la fonction paiements ; puis multiplié par le nombre de billets.
      var st = p ? Math.round(p * 0.015 + 25) : 0;
      var im = Math.max(0, Math.min(Math.round(p * pc / 100), Math.floor(p / 2)));
      var v = { paie: p * n, stripe: st * n, impact: im * n, asso: Math.max(0, p - st - im) * n, zero: 0 };
      d.querySelectorAll('[data-f]').forEach(function (td) {
        var k = td.getAttribute('data-f'), moins = k.charAt(0) === '-';
        if (moins) k = k.slice(1);
        td.textContent = (moins && v[k] ? '− ' : '') + eur(v[k]);
      });
      $('ae-frais-total-titre').textContent = txt('frais_total').replace('%n%', n.toLocaleString(document.documentElement.lang || 'fr'));
      $('ae-frais-diff').textContent = txt('frais_diff').replace('%d%', eur(v.paie - v.asso));
    };
    inp.addEventListener('input', maj);
    nbi.addEventListener('input', maj);
    maj();
    var bt = $('ae-frais-btn');
    if (bt) bt.addEventListener('click', function () {
      d.hidden = !d.hidden;
      bt.setAttribute('aria-expanded', d.hidden ? 'false' : 'true');
      if (!d.hidden) inp.focus();
    });
  };
  // Lien d'inscription Stripe (adresse renvoyée par notre fonction, toujours connect.stripe.com).
  // Depuis l'assistant « Nouvel évènement » : dans un nouvel onglet, pour ne pas perdre l'évènement en cours.
  var activerStripe = function (b, onglet) {
    b.disabled = true;
    var fen = onglet ? window.open('', '_blank') : null;
    if (fen) fen.opener = null;
    paiements({ action: 'compte', asso: courante, langue: langue }).then(function (r) {
      if (!(r && typeof r.url === 'string' && /^https:\/\/connect\.stripe\.com\/[A-Za-z0-9/_.~?=&%-]+$/.test(r.url))) throw new Error('stripe');
      if (fen) { fen.location.href = r.url; b.disabled = false; } else window.location.assign(r.url);
    }).catch(function (er) { if (fen) fen.close(); b.disabled = false; erreur(er); });
  };
  var chargerStripe = function () {
    var z = $('ae-stripe');
    if (!z || !STRIPE) return;
    var id = courante;
    paiements({ action: 'etat', asso: id }).then(function (d) {
      if (id !== courante) return;
      vider(z); z.hidden = false;
      stripePret = !!d.pret; stripeEtat = d || {};
      majPaie();
      if (d.pret) {
        z.appendChild(el('span', 'ae-stripe-ok', '✓ ' + txt('stripe_ok')));
        var a = el('a', 'lien-btn pi pi-tableau', txt('stripe_tableau') + ' ↗');
        a.href = 'https://dashboard.stripe.com/'; a.target = '_blank'; a.rel = 'noopener';
        z.appendChild(a);
        return;
      }
      // Admin de la page ou trésorier de l'équipe (réponse « peut » de la fonction paiements).
      var gere = typeof d.peut === 'boolean' ? d.peut : admin;
      if (!gere) { if (d.compte) z.appendChild(el('span', 'ae-petit', txt('stripe_attente'))); else z.hidden = true; return; }
      var b = el('button', 'btn small pi pi-carte', d.compte ? txt('stripe_attente') : txt('stripe_activer'));
      b.type = 'button';
      b.addEventListener('click', function () { activerStripe(b, false); });
      z.appendChild(b);
    }).catch(function () { z.hidden = true; stripePret = false; majPaie(); });
  };
  var chargerEvts = function () {
    if (aEvt === false) chargerDepart();
    chargerStripe();
    simFrais();
    var demandee = courante;
    evtsDe(courante, 40).then(function (l) {
      if (demandee !== courante) return;
      var ul = $('ae-g-evts'); vider(ul);
      (l || []).forEach(function (e) { ul.appendChild(carteGestion(e)); });
      if (!ul.children.length) ul.appendChild(el('li', 'ae-petit', txt('rien')));
    }).catch(erreur);
  };
  /* Assistant « Nouvel évènement » (Timo, 15 déc.) : plein écran, une question par écran, Suivant, puis Publier. */
  var dlgAs = $('ae-as'), formEvt = $('ae-f-evt');
  var ETAPES = ['titre', 'quand', 'lieu', 'affiche', 'desc', 'assos', 'billets', 'questions', 'recap'];
  var FACULTATIVES = { lieu: 'ae-e-lieu', desc: 'ae-e-desc' };
  var etapeAs = 0, imageAs = null, edition = null;
  var champsEtape = function (nom) { return formEvt.querySelector('[data-etape="' + nom + '"]'); };
  // Valeurs saisies -> évènement (null si une valeur obligatoire manque ; focus sur le champ concerné).
  var lireEvt = function (focus) {
    var titre = $('ae-e-titre').value.trim(), date = $('ae-e-date').value, h1 = $('ae-e-h1').value, h2 = $('ae-e-h2').value;
    if (titre.length < 3) { if (focus) $('ae-e-titre').focus(); return null; }
    if (!date || !h1 || !h2) { if (focus) (!date ? $('ae-e-date') : !h1 ? $('ae-e-h1') : $('ae-e-h2')).focus(); return null; }
    var d = new Date(date + 'T' + h1), f = new Date(date + 'T' + h2);
    var date2 = $('ae-e-date2').value;
    if (date2 > date) f = new Date(date2 + 'T' + h2);
    else if (f <= d) f = new Date(f.getTime() + 864e5);
    var corps = { asso_id: courante, titre: titre, debut: d.toISOString(), fin: f.toISOString(), lieu: $('ae-e-lieu').value.trim(), lien: verifLien('ae-e-lien'), description: $('ae-e-desc').value.trim() };
    if ($('ae-e-vis').value === 'membres') corps.visibilite = 'membres';
    // Billetterie (Timo, 22 déc.) : selon le choix, places (ou illimitées), prix par personne, lien HelloAsso.
    var m = modeEvt(), billets = m === 'appli' || m === 'carte';
    var places = $('ae-e-illimite').checked ? ILLIMITE : parseInt($('ae-e-places').value, 10), prix = nombreChamp('ae-e-prix');
    corps.lien = m === 'lien' ? verifLien('ae-e-lien') : null;
    if (billets) {
      if (!(places > 0)) { if (focus) $('ae-e-places').focus(); return null; }
      corps.places = Math.min(places, ILLIMITE);
    }
    // Carte dans l'appli (SQL 40) : prix d'au moins 1 €.
    if (m === 'carte') {
      if (!(prix >= 1)) { if (focus) $('ae-e-prix').focus(); return null; }
      corps.paiement = 'impact';
      corps.prix = Math.min(Math.round(prix * 100) / 100, 1000);
    }
    if (m === 'lien') {
      if (!corps.lien) { if (focus) $('ae-e-lien').focus(); return null; }
      if (prix > 0) corps.prix = Math.min(Math.round(prix * 100) / 100, 1000);
    }
    // Admission (SQL 44) : le bureau valide chaque inscription (gratuit dans l'appli seulement), date limite.
    if (admissionValide()) corps.admission = 'validation';
    var lim = billets && $('ae-e-limite') ? $('ae-e-limite').value : '';
    if (lim) {
      var lf = new Date(lim + 'T23:59');
      if (lf > d) lf = d;
      corps.inscriptions_fin = lf.toISOString();
    }
    var qs = lireQ(), sond = $('ae-e-sondage').value.trim().slice(0, 160);
    if (corps.places && qs.length) corps.questions = qs;
    if (corps.places && sond) corps.sondage = sond;
    return corps;
  };
  /* Étape « Avec d'autres assos ? » (SQL 56) : chercher, toucher pour ajouter, écrire son rôle si on veut. 8 assos au plus. */
  var toutesAssos = null, choisies = [];
  var lireAssos = function () { return choisies.map(function (a) { return { id: a.id, role: a.role.trim().replace(/\s+/g, ' ').slice(0, 40) }; }); };
  var chargerAssos = function () {
    if (toutesAssos) return;
    toutesAssos = [];
    api('/rest/v1/assos?select=id,nom,logo,campus&active=eq.true&order=nom.asc&limit=500').then(function (l) { toutesAssos = l || []; dessinerTrouvees(); }).catch(function () { toutesAssos = null; });
  };
  var majSuivant = function () { formEvt.dispatchEvent(new Event('input')); };
  var dessinerTrouvees = function () {
    var ul = $('ae-e-assos-l'), q = normal($('ae-e-assos-q').value).trim();
    vider(ul);
    if (!q || choisies.length >= 8) return;
    (toutesAssos || []).filter(function (a) {
      return a.id !== courante && normal(a.nom).indexOf(q) > -1 && !choisies.some(function (c) { return c.id === a.id; });
    }).sort(function (a, b) {
      // Les assos du même campus d'abord.
      var c = asso && asso.campus;
      return (b.campus === c ? 1 : 0) - (a.campus === c ? 1 : 0) || a.nom.localeCompare(b.nom);
    }).slice(0, 5).forEach(function (a) {
      var li = el('li'), b = el('button', 'ae-assos-opt'); b.type = 'button';
      var lg = el('span', 'ae-logo ae-assos-logo'); logo(lg, a); lg.setAttribute('aria-hidden', 'true');
      b.appendChild(lg); b.appendChild(el('span', '', a.nom));
      b.addEventListener('click', function () {
        choisies.push({ id: a.id, nom: a.nom, logo: a.logo, role: '' });
        $('ae-e-assos-q').value = '';
        dessinerChoisies(); dessinerTrouvees(); majSuivant();
        $('ae-e-assos-q').focus();
      });
      li.appendChild(b); ul.appendChild(li);
    });
  };
  var dessinerChoisies = function () {
    var ul = $('ae-e-assos-c'); vider(ul);
    choisies.forEach(function (a) {
      var li = el('li', 'ae-assos-l');
      var lg = el('span', 'ae-logo ae-assos-logo'); logo(lg, a); lg.setAttribute('aria-hidden', 'true');
      li.appendChild(lg); li.appendChild(el('span', 'ae-assos-nom', a.nom));
      var i = el('input'); i.type = 'text'; i.maxLength = 40; i.autocomplete = 'off'; i.value = a.role; i.placeholder = txt('as_role_ex');
      i.setAttribute('aria-label', txt('as_role').replace('%a', a.nom));
      i.addEventListener('input', function () { a.role = i.value; });
      li.appendChild(i);
      var x = el('button', 'ae-petit-btn ae-q-x', '×'); x.type = 'button';
      x.setAttribute('aria-label', txt('retirer') + ' ' + a.nom); x.title = txt('retirer');
      x.addEventListener('click', function () { choisies = choisies.filter(function (c) { return c !== a; }); dessinerChoisies(); dessinerTrouvees(); majSuivant(); });
      li.appendChild(x); ul.appendChild(li);
    });
    $('ae-e-assos-q').hidden = choisies.length >= 8;
  };
  $('ae-e-assos-q').addEventListener('input', dessinerTrouvees);
  // Entrée ajoute la première asso trouvée au lieu de passer à l'étape suivante.
  $('ae-e-assos-q').addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || !this.value.trim()) return;
    ev.preventDefault();
    var b = $('ae-e-assos-l').querySelector('button'); if (b) b.click();
  });
  // Questions à l'inscription (SQL 45) : jusqu'à 5 champs, et la question posée après l'évènement.
  var champsQ = function () { return Array.prototype.slice.call($('ae-e-qs').querySelectorAll('input')); };
  var ajouterQ = function (v) {
    if (champsQ().length >= 5) return null;
    var l = el('div', 'ae-q-ligne');
    var i = el('input', 'ae-q');
    i.type = 'text'; i.maxLength = 200; i.autocomplete = 'off'; i.placeholder = txt('e_q_ex');
    i.setAttribute('aria-label', txt('e_questions'));
    if (v) i.value = v;
    var x = el('button', 'ae-petit-btn ae-q-x', '×'); x.type = 'button';
    x.setAttribute('aria-label', txt('e_q_retirer')); x.title = txt('e_q_retirer');
    x.addEventListener('click', function () { l.parentNode.removeChild(l); majQ(); formEvt.dispatchEvent(new Event('input')); });
    l.appendChild(i); l.appendChild(x);
    $('ae-e-qs').appendChild(l);
    majQ();
    return i;
  };
  var majQ = function () { $('ae-e-q-plus').hidden = champsQ().length >= 5; };
  var lireQ = function () { return champsQ().map(function (i) { return i.value.trim().slice(0, 200); }).filter(Boolean).slice(0, 5); };
  // Questions et avis n'ont de sens qu'avec des billets (places ou paiement par carte).
  var avecBillets = function () { var m = modeEvt(); return m === 'appli' || m === 'carte'; };
  $('ae-e-q-plus').addEventListener('click', function () { var i = ajouterQ(''); if (i) i.focus(); });
  var admissionValide = function () { return modeEvt() === 'appli' && !!$('ae-e-adm') && $('ae-e-adm').value === 'validation'; };
  var majAdm = majMode;
  var etapeValide = function (nom) {
    if (nom === 'titre') return $('ae-e-titre').value.trim().length >= 3 || ($('ae-e-titre').focus(), false);
    if (nom === 'quand') {
      var v = ['ae-e-date', 'ae-e-h1', 'ae-e-h2'].filter(function (i) { return !$(i).value; })[0];
      if (v) { $(v).focus(); return false; }
    }
    if (nom === 'billets') return !!lireEvt(true);
    return true;
  };
  var vide = function (nom) {
    if (FACULTATIVES[nom]) return !$(FACULTATIVES[nom]).value.trim();
    if (nom === 'affiche') return !imageAs && !(edition && edition.affiche);
    if (nom === 'assos') return !choisies.length;
    if (nom === 'questions') return !lireQ().length && !$('ae-e-sondage').value.trim();
    if (nom === 'billets') return modeEvt() === 'aucune' && $('ae-e-vis').value === 'public';
    return false;
  };
  var montrerEtape = function (i, sens) {
    // Pas de billets : l'étape des questions ne sert à rien, on la saute.
    if (ETAPES[i] === 'questions' && !avecBillets()) i += (sens || 1);
    etapeAs = Math.max(0, Math.min(ETAPES.length - 1, i));
    $('ae-as-msg').textContent = '';
    var nom = ETAPES[etapeAs];
    ETAPES.forEach(function (n) { champsEtape(n).hidden = n !== nom; });
    $('ae-as-prog').style.width = Math.round((etapeAs + 1) / ETAPES.length * 100) + '%';
    $('ae-as-num').textContent = (etapeAs + 1) + '/' + ETAPES.length;
    $('ae-as-retour').hidden = etapeAs === 0;
    var b = $('ae-as-suivant');
    b.textContent = nom === 'recap' ? (edition ? txt('enregistrer') : txt('publier')) : vide(nom) ? txt('as_passer') : txt('as_suivant');
    b.classList.toggle('ae-as-passer', nom !== 'recap' && vide(nom));
    if (nom === 'assos') chargerAssos();
    if (nom === 'recap') {
      var ul = $('ae-as-recap'); vider(ul);
      var e = lireEvt(false);
      if (e) {
        var li = carteEvt(Object.assign({ statut: 'publie', avec: choisies.map(function (x) { return { id: x.id, nom: x.nom, role: x.role.trim(), statut: 'accepte' }; }) }, e), asso, false, true);
        if (!imageAs && edition && AFFICHE.test(edition.affiche || '')) { var im = el('img', 'ae-evt-affiche'); im.src = edition.affiche; im.alt = ''; li.querySelector('.ae-evt-corps').insertBefore(im, li.querySelector('.ae-evt-q')); }
        if (imageAs) { var c = el('canvas', 'ae-evt-affiche'); c.width = imageAs.width; c.height = imageAs.height; c.getContext('2d').drawImage(imageAs, 0, 0); li.querySelector('.ae-evt-corps').insertBefore(c, li.querySelector('.ae-evt-q')); }
        var tg = [];
        if (e.admission === 'validation') tg.push(txt('e_adm_tag'));
        if (e.inscriptions_fin) tg.push(txt('e_limite_tag').replace('%d', jour(new Date(e.inscriptions_fin))));
        if (e.questions && e.questions.length) tg.push(txt('e_q_tag').replace('%n', e.questions.length));
        if (tg.length) {
          var pt = el('p', 'ae-gc-tags');
          tg.forEach(function (x) { pt.appendChild(el('span', 'ae-gc-tag', x)); });
          (li.querySelector('.ae-evt-corps') || li).appendChild(pt);
        }
        ul.appendChild(li);
      }
    }
    var champ = champsEtape(nom).querySelector('input:not([type="file"]), textarea');
    if (champ && window.matchMedia('(pointer: fine)').matches) champ.focus();
  };
  /* Calendrier commun (Timo, 22 déc.) : en choisissant la date, on prévient si une autre asso du campus
     ou les Alumni de la région ont déjà un évènement ce jour-là. Simple alerte, rien n'est bloqué. */
  var REGIONS = {
    cachan: /paris|cachan|[iî]le-de-france|idf|hauts-de-seine|val-de-marne|essonne|yvelines|seine/i,
    troyes: /troyes|grand[ -]est|aube|champagne|reims/i,
    dijon: /dijon|bourgogne|franche-comt/i,
    orleans: /orl[ée]ans|centre|loiret|tours|blois/i,
    aix: /aix|marseille|provence|paca|toulon|nice|azur/i
  };
  var conflitN = 0;
  var conflits = function () {
    var z = $('ae-e-conflit'); if (!z) return;
    var v = $('ae-e-date').value, n = ++conflitN;
    vider(z); z.hidden = true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    var d0 = new Date(v + 'T00:00'), d1 = new Date(d0.getTime() + 864e5);
    var campus = asso && asso.campus, reg = REGIONS[campus] || null;
    var entre = 'debut=gte.' + encodeURIComponent(d0.toISOString()) + '&debut=lt.' + encodeURIComponent(d1.toISOString());
    Promise.all([
      api('/rest/v1/assos_evenements?select=id,titre,debut,asso_id,assos!inner(nom,campus)&statut=eq.publie&' + entre + (campus ? '&assos.campus=eq.' + encodeURIComponent(campus) : '') + '&limit=20').catch(function () { return []; }),
      reg ? api('/rest/v1/alumni_evenements?select=titre,debut,lieu,groupe&' + entre + '&limit=20').catch(function () { return []; }) : Promise.resolve([])
    ]).then(function (r) {
      if (n !== conflitN) return;
      var l = [];
      (r[0] || []).forEach(function (x) {
        if (x.asso_id === courante || (edition && x.id === edition.id)) return;
        l.push([x.titre, (x.assos && x.assos.nom) || '', x.debut]);
      });
      (r[1] || []).forEach(function (x) {
        if (reg.test(String(x.lieu || '') + ' ' + String(x.groupe || ''))) l.push([x.titre, 'ESTP Alumni', x.debut]);
      });
      if (!l.length) return;
      z.appendChild(el('p', 'ae-conflit-t', txt('conflit_titre')));
      var ul = el('ul', 'ae-conflit-l');
      l.slice(0, 4).forEach(function (x) { ul.appendChild(el('li', '', heure(new Date(x[2])) + ' · ' + x[0] + (x[1] ? ' (' + x[1] + ')' : ''))); });
      z.appendChild(ul);
      z.hidden = false;
    });
  };
  $('ae-e-date').addEventListener('change', conflits);
  var reinitAs = function () {
    formEvt.reset(); imageAs = null; edition = null;
    choisies = []; dessinerChoisies(); dessinerTrouvees();
    vider($('ae-e-qs')); majQ();
    vider($('ae-e-conflit')); $('ae-e-conflit').hidden = true;
    $('ae-as-apercu').hidden = true; $('ae-as-image').classList.remove('ae-as-image-ok');
    $('ae-as-img').hidden = true; $('ae-as-img').removeAttribute('src');
  };
  var deux = function (n) { return (n < 10 ? '0' : '') + n; };
  var dateLocale = function (d) { return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()); };
  var heureLocale = function (d) { return deux(d.getHours()) + ':' + deux(d.getMinutes()); };
  // Sans argument : nouvel évènement. Avec un évènement : modification, champs préremplis.
  var ouvrirAs = function (e) {
    reinitAs();
    if (e && e.id) {
      edition = e;
      var d = new Date(e.debut), f = new Date(e.fin);
      $('ae-e-titre').value = e.titre || '';
      $('ae-e-date').value = dateLocale(d); $('ae-e-h1').value = heureLocale(d); $('ae-e-h2').value = heureLocale(f);
      // Sur plusieurs jours : le dernier jour, pour ne pas le perdre en modifiant l'évènement.
      if (plusieursJours(d, f)) $('ae-e-date2').value = dateLocale(f);
      choisies = (e.avec || []).map(function (x) { return { id: x.id, nom: x.nom, logo: x.logo, role: x.role }; });
      dessinerChoisies();
      conflits();
      $('ae-e-lieu').value = e.lieu || ''; $('ae-e-desc').value = e.description || '';
      $('ae-e-vis').value = e.visibilite === 'membres' ? 'membres' : 'public';
      $('ae-e-mode').value = e.paiement === 'impact' ? 'carte' : e.places != null ? 'appli' : lienSur(e.lien) ? 'lien' : 'aucune';
      $('ae-e-illimite').checked = e.places != null && e.places >= ILLIMITE;
      $('ae-e-places').value = e.places != null && e.places < ILLIMITE ? e.places : '';
      $('ae-e-prix').value = Number(e.prix) > 0 ? e.prix : '';
      $('ae-e-lien').value = e.lien || '';
      if ($('ae-e-adm')) $('ae-e-adm').value = e.admission === 'validation' ? 'validation' : '';
      if ($('ae-e-limite') && e.inscriptions_fin) $('ae-e-limite').value = dateLocale(new Date(e.inscriptions_fin));
      (e.questions || []).forEach(function (q) { ajouterQ(q); });
      $('ae-e-sondage').value = e.sondage || '';
      if (AFFICHE.test(e.affiche || '')) { $('ae-as-img').src = e.affiche; $('ae-as-img').hidden = false; $('ae-as-image').classList.add('ae-as-image-ok'); }
    }
    majPaie(); majAdm();
    $('ae-as-titre').textContent = edition ? txt('modifier') : txt('nouvel_evt');
    montrerEtape(0); dlgAs.showModal(); document.documentElement.classList.add('ae-as-ouvert');
  };
  var fermerAs = function () { if (dlgAs.open) dlgAs.close(); };
  dlgAs.addEventListener('close', function () { document.documentElement.classList.remove('ae-as-ouvert'); });
  $('ae-e-ouvrir').addEventListener('click', function () { ouvrirAs(); });
  $('ae-as-fermer').addEventListener('click', fermerAs);
  $('ae-as-retour').addEventListener('click', function () { montrerEtape(etapeAs - 1, -1); });
  $('ae-e-mode').addEventListener('change', function () { majMode(); if (modeEvt() === 'carte' && !stripePret) chargerStripe(); });
  $('ae-e-illimite').addEventListener('change', majMode);
  $('ae-e-carte-activer').addEventListener('click', function () { activerStripe($('ae-e-carte-activer'), true); });
  // Le bouton change entre « Suivant » et « Passer » pendant la saisie.
  formEvt.addEventListener('input', function () {
    var nom = ETAPES[etapeAs];
    if (nom === 'recap') return;
    var b = $('ae-as-suivant'), v = vide(nom);
    b.textContent = v ? txt('as_passer') : txt('as_suivant'); b.classList.toggle('ae-as-passer', v);
  });
  // Aperçu de l'affiche dessiné dans un canvas (pas d'adresse blob: à autoriser dans la CSP).
  $('ae-e-affiche').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f || !window.createImageBitmap) return;
    createImageBitmap(f).then(function (bmp) {
      var cv = $('ae-as-apercu'), k = Math.min(1, 1080 / Math.max(bmp.width, bmp.height));
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      imageAs = cv; cv.hidden = false; $('ae-as-img').hidden = true; $('ae-as-image').classList.add('ae-as-image-ok');
      montrerEtape(etapeAs);
    }).catch(function () { /* image illisible : pas d'aperçu */ });
  });
  formEvt.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nom = ETAPES[etapeAs];
    if (nom !== 'recap') { if (etapeValide(nom)) montrerEtape(etapeAs + 1); return; }
    var corps = lireEvt(true);
    if (!corps) { montrerEtape(ETAPES.indexOf(!$('ae-e-titre').value.trim() ? 'titre' : 'quand')); return; }
    var b = $('ae-as-suivant'); b.disabled = true;
    var fAff = $('ae-e-affiche').files && $('ae-e-affiche').files[0];
    (fAff ? envoyerAffiche(fAff).then(function (url) { corps.affiche = url; }) : Promise.resolve()).then(function () {
      if (edition) { delete corps.asso_id; if (!corps.places) corps.places = null; if (!corps.prix) corps.prix = null; if (!corps.visibilite) corps.visibilite = 'public'; if (STRIPE && !corps.paiement) corps.paiement = null; if (!corps.admission) corps.admission = null; if (!corps.inscriptions_fin) corps.inscriptions_fin = null; if (!corps.questions) corps.questions = null; if (!corps.sondage) corps.sondage = null; }
      return edition
        ? api('/rest/v1/assos_evenements?id=eq.' + edition.id, { method: 'PATCH', body: corps, prefer: 'return=minimal' })
        : api('/rest/v1/assos_evenements?select=id', { method: 'POST', body: corps, prefer: 'return=representation' });
    }).then(function (r) {
      // Assos partenaires : seulement si la liste a changé.
      var id = edition ? edition.id : r && r[0] && r[0].id, l = lireAssos();
      var avant = edition ? (edition.avec || []).map(function (x) { return { id: x.id, role: x.role }; }) : [];
      if (!id || JSON.stringify(l) === JSON.stringify(avant)) return;
      // L'évènement est déjà enregistré : une erreur ici ferme l'assistant quand même, sinon un second appui le créerait en double.
      return api('/rest/v1/rpc/evenement_partenaires', { method: 'POST', body: { p_evt: id, p_assos: l } }).catch(function (e) { return { echec: e }; });
    }).then(function (r) {
      fermerAs(); reinitAs(); chargerEvts();
      if (r && r.echec) erreur(r.echec); else message(txt('enregistre'), 'ok');
    }).catch(function (e) { erreur(e); $('ae-as-msg').textContent = $('ae-msg').textContent; }).then(function () { b.disabled = false; });
  });

  // Sport (SQL 33) : sports, créneaux de la semaine, matchs.
  var champ = function (lab, n) { var l = el('label', '', lab); l.appendChild(n); return l; };
  var entree = function (type, max) { var i = el('input'); i.type = type; if (max) i.maxLength = max; return i; };
  var supprimable = function (texte, chemin) {
    var li = el('li', 'ae-sp-ligne');
    li.appendChild(el('span', '', texte));
    var x = el('button', 'ae-petit-btn ae-sp-x', '×'); x.type = 'button';
    x.setAttribute('aria-label', txt('supprimer')); x.title = txt('supprimer');
    x.addEventListener('click', function () { api(chemin, { method: 'DELETE' }).then(chargerSports).catch(erreur); });
    li.appendChild(x);
    return li;
  };
  var carteSportG = function (sp) {
    var li = el('li', 'ae-sp-carte');
    var tete = el('div', 'ae-sport-tete');
    tete.appendChild(el('h3', 'ae-sport-nom', sp.nom));
    var del = el('button', 'ae-petit-btn', txt('sp_supprimer')); del.type = 'button';
    del.addEventListener('click', function () {
      if (del.getAttribute('data-ok') !== '1') { del.setAttribute('data-ok', '1'); del.textContent = txt('confirmer'); return; }
      api('/rest/v1/sports?id=eq.' + sp.id, { method: 'DELETE' }).then(chargerSports).catch(erreur);
    });
    tete.appendChild(del);
    li.appendChild(tete);

    // Entraînements
    li.appendChild(el('p', 'ae-sport-st', txt('sp_entrainements')));
    var ulc = el('ul', 'ae-sp-lignes');
    (sp.sports_creneaux || []).forEach(function (c) { ulc.appendChild(supprimable(texteCreneau(c), '/rest/v1/sports_creneaux?id=eq.' + c.id)); });
    li.appendChild(ulc);
    var fc = el('form', 'ae-sp-form'); fc.noValidate = true;
    var sj = el('select');
    for (var j = 1; j <= 7; j++) { var o = el('option', '', nomJour(j)); o.value = String(j); sj.appendChild(o); }
    var hd = entree('time'), hf = entree('time'), lc = entree('text', 120);
    hd.value = '18:00'; hf.value = '20:00';
    fc.appendChild(champ(txt('sp_jour'), sj)); fc.appendChild(champ(txt('sp_debut'), hd)); fc.appendChild(champ(txt('sp_fin'), hf)); fc.appendChild(champ(txt('sp_lieu'), lc));
    var bc = el('button', 'btn primary small pi pi-plus', txt('sp_ajouter')); bc.type = 'submit'; fc.appendChild(bc);
    fc.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!/^\d{2}:\d{2}$/.test(hd.value) || !/^\d{2}:\d{2}$/.test(hf.value) || hf.value <= hd.value) { hf.setAttribute('aria-invalid', 'true'); hf.focus(); return; }
      hf.removeAttribute('aria-invalid'); bc.disabled = true;
      api('/rest/v1/sports_creneaux', { method: 'POST', prefer: 'return=minimal', body: { sport_id: sp.id, jour: Number(sj.value), debut: hd.value, fin: hf.value, lieu: lc.value.trim() } })
        .then(chargerSports).catch(erreur).then(function () { bc.disabled = false; });
    });
    li.appendChild(fc);

    // Matchs
    li.appendChild(el('p', 'ae-sport-st', txt('sp_matchs')));
    var ulm = el('ul', 'ae-sp-lignes');
    (sp.sports_matchs || []).forEach(function (m) { ulm.appendChild(supprimable(texteMatch(m), '/rest/v1/sports_matchs?id=eq.' + m.id)); });
    li.appendChild(ulm);
    var fm = el('form', 'ae-sp-form'); fm.noValidate = true;
    var md = entree('date'), mh = entree('time'), ma = entree('text', 80), ml = entree('text', 120), mdom = el('select');
    mh.value = '14:00';
    [['1', 'sp_domicile'], ['0', 'sp_exterieur']].forEach(function (x) { var o = el('option', '', txt(x[1])); o.value = x[0]; mdom.appendChild(o); });
    fm.appendChild(champ(txt('sp_date'), md)); fm.appendChild(champ(txt('sp_heure'), mh)); fm.appendChild(champ(txt('sp_adversaire'), ma));
    fm.appendChild(champ(txt('sp_lieu'), ml)); fm.appendChild(champ(' ', mdom));
    var bm = el('button', 'btn primary small pi pi-plus', txt('sp_ajouter')); bm.type = 'submit'; fm.appendChild(bm);
    fm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var d = new Date(md.value + 'T' + (mh.value || '00:00'));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(md.value) || isNaN(d.getTime())) { md.setAttribute('aria-invalid', 'true'); md.focus(); return; }
      md.removeAttribute('aria-invalid'); bm.disabled = true;
      api('/rest/v1/sports_matchs', { method: 'POST', prefer: 'return=minimal', body: { sport_id: sp.id, debut: d.toISOString(), adversaire: ma.value.trim(), lieu: ml.value.trim(), domicile: mdom.value === '1' } })
        .then(chargerSports).catch(erreur).then(function () { bm.disabled = false; });
    });
    li.appendChild(fm);
    return li;
  };
  var chargerSports = function () {
    sportsAsso(courante, 20).then(function (l) {
      var ul = $('ae-g-sports'); vider(ul);
      (l || []).forEach(function (sp) { ul.appendChild(carteSportG(sp)); });
      if (!ul.children.length) ul.appendChild(el('li', 'ae-petit', txt('sp_aucun')));
    }).catch(erreur);
  };
  $('ae-f-sport').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var n = $('ae-sp-nom').value.trim();
    if (n.length < 2) { $('ae-sp-nom').focus(); return; }
    var b = ev.target.querySelector('[type="submit"]'); b.disabled = true;
    api('/rest/v1/sports', { method: 'POST', prefer: 'return=minimal', body: { asso_id: courante, nom: n.slice(0, 40) } }).then(function () {
      ev.target.reset(); chargerSports();
    }).catch(erreur).then(function () { b.disabled = false; });
  });

  // Annonces
  var chargerAnn = function () {
    api('/rest/v1/assos_annonces?select=id,texte,lien,cree_le&asso_id=eq.' + encodeURIComponent(courante) + '&order=cree_le.desc&limit=30').then(function (l) {
      var ul = $('ae-g-ann'); vider(ul);
      (l || []).forEach(function (x) {
        var li = el('li', 'ae-annonce');
        li.appendChild(el('p', 'ae-annonce-d', jour(new Date(x.cree_le))));
        li.appendChild(el('p', 'ae-annonce-t', x.texte));
        var r = el('button', 'ae-petit-btn', txt('supprimer')); r.type = 'button';
        r.addEventListener('click', function () {
          if (r.getAttribute('data-ok') !== '1') { r.setAttribute('data-ok', '1'); r.textContent = txt('confirmer'); return; }
          api('/rest/v1/assos_annonces?id=eq.' + x.id, { method: 'DELETE' }).then(chargerAnn).catch(erreur);
        });
        li.appendChild(r);
        ul.appendChild(li);
      });
    }).catch(erreur);
  };
  $('ae-f-ann').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var t = $('ae-a-texte').value.trim();
    if (!t) { $('ae-a-texte').focus(); return; }
    var b = ev.target.querySelector('[type="submit"]'); b.disabled = true;
    api('/rest/v1/assos_annonces', { method: 'POST', body: { asso_id: courante, texte: t, lien: verifLien('ae-a-lien') }, prefer: 'return=minimal' }).then(function () {
      ev.target.reset(); chargerAnn();
    }).catch(erreur).then(function () { b.disabled = false; });
  });

  // Sondages
  var boiteOptions = $('ae-s-options');
  var ajouterOption = function () {
    if (boiteOptions.children.length >= 6) return;
    var i = boiteOptions.children.length + 1;
    var lab = el('label', '', txt('s_option') + ' ' + i);
    var inp = el('input'); inp.type = 'text'; inp.maxLength = 80;
    lab.appendChild(inp);
    boiteOptions.appendChild(lab);
    $('ae-s-plus').hidden = boiteOptions.children.length >= 6;
  };
  ajouterOption(); ajouterOption();
  $('ae-s-plus').addEventListener('click', function () { ajouterOption(); boiteOptions.lastChild.querySelector('input').focus(); });
  var chargerSond = function () {
    Promise.all([
      api('/rest/v1/assos_sondages?select=id,question,options,ferme&asso_id=eq.' + encodeURIComponent(courante) + '&order=cree_le.desc&limit=20'),
      rpc('asso_sondages_resultats', { p_asso: courante }).catch(function () { return []; })
    ]).then(function (r) {
      var ul = $('ae-g-sond'); vider(ul);
      (r[0] || []).forEach(function (s) {
        var li = el('li', 'ae-g-sond');
        li.appendChild(carteSondage(s, r[1], true));
        var act = el('p', 'ae-s-actions');
        if (!s.ferme) {
          var c = el('button', 'ae-petit-btn', txt('clore')); c.type = 'button';
          c.addEventListener('click', function () { api('/rest/v1/assos_sondages?id=eq.' + s.id, { method: 'PATCH', body: { ferme: true }, prefer: 'return=minimal' }).then(chargerSond).catch(erreur); });
          act.appendChild(c);
        }
        var d = el('button', 'ae-petit-btn', txt('supprimer')); d.type = 'button';
        d.addEventListener('click', function () {
          if (d.getAttribute('data-ok') !== '1') { d.setAttribute('data-ok', '1'); d.textContent = txt('confirmer'); return; }
          api('/rest/v1/assos_sondages?id=eq.' + s.id, { method: 'DELETE' }).then(chargerSond).catch(erreur);
        });
        act.appendChild(d);
        li.appendChild(act);
        ul.appendChild(li);
      });
    }).catch(erreur);
  };
  $('ae-f-sond').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var q = $('ae-s-q').value.trim();
    var opts = Array.prototype.map.call(boiteOptions.querySelectorAll('input'), function (i) { return i.value.trim(); }).filter(Boolean);
    if (q.length < 3) { $('ae-s-q').focus(); return; }
    if (opts.length < 2) { boiteOptions.querySelector('input').focus(); return; }
    var b = ev.target.querySelector('[type="submit"]'); b.disabled = true;
    api('/rest/v1/assos_sondages', { method: 'POST', body: { asso_id: courante, question: q, options: opts }, prefer: 'return=minimal' }).then(function () {
      ev.target.reset(); vider(boiteOptions); ajouterOption(); ajouterOption(); chargerSond();
    }).catch(erreur).then(function () { b.disabled = false; });
  });

  // Équipe : chaque asso nomme ses rôles comme elle veut (titre libre) ; les admins gèrent l'équipe.
  var rolesPerso = [];
  /* Photo de chaque membre (Timo, 25 déc., SQL 60) : chacun ajoute la sienne, dossier privé « membres ».
     Les adresses sont temporaires et demandées en une seule fois pour toute l'équipe. */
  var PHOTO = /^[0-9a-f-]{36}\/[0-9]{10,16}\.(?:webp|jpg)$/;
  var initiales = function (nom) {
    var mots = String(nom || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
    return ((mots[0] || '?').charAt(0) + (mots.length > 1 ? mots[mots.length - 1].charAt(0) : '')).toUpperCase();
  };
  var retirerFichierPhoto = function (chemin) {
    if (!PHOTO.test(chemin || '')) return Promise.resolve();
    return api('/storage/v1/object/membres/' + chemin, { method: 'DELETE' }).catch(function () { /* fichier déjà parti */ });
  };
  var envoyerPhoto = function (f, ancienne) {
    if (!f || !window.createImageBitmap) return Promise.reject(new Error('image'));
    return createImageBitmap(f).then(function (img) {
      var c = document.createElement('canvas'); c.width = 320; c.height = 320;
      var cote = Math.min(img.width, img.height), ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 320, 320);
      // Portrait en hauteur : on garde plutôt le haut de l'image, où se trouve le visage.
      ctx.drawImage(img, (img.width - cote) / 2, (img.height - cote) / 4, cote, cote, 0, 0, 320, 320);
      var en = function (type) { return new Promise(function (ok) { c.toBlob(ok, type, 0.85); }); };
      // Safari ne sait pas toujours écrire du WebP : il rend alors un PNG, on passe en JPEG.
      return en('image/webp').then(function (b) { return b && b.type === 'image/webp' ? b : en('image/jpeg'); });
    }).then(function (blob) {
      if (!blob) throw new Error('image');
      var chemin = moi() + '/' + Date.now() + (blob.type === 'image/webp' ? '.webp' : '.jpg');
      return api('/storage/v1/object/membres/' + chemin, { method: 'POST', body: blob, type: blob.type }).then(function () {
        return rpc('ma_photo_regler', { p_chemin: chemin }).catch(function (e) { return retirerFichierPhoto(chemin).then(function () { throw e; }); });
      }).then(function () { return retirerFichierPhoto(ancienne); });
    });
  };
  var afficherPhotos = function (boites) {
    var chemins = Object.keys(boites);
    if (!chemins.length) return;
    api('/storage/v1/object/sign/membres', { method: 'POST', body: { expiresIn: 3600, paths: chemins } }).then(function (l) {
      (l || []).forEach(function (x) {
        var b = boites[x.path], u = x.signedURL || x.signedUrl;
        if (!b || !u || u.indexOf('/object/sign/membres/') !== 0) return;
        var img = el('img'); img.alt = ''; img.decoding = 'async'; img.width = 88; img.height = 88;
        img.addEventListener('load', function () { vider(b); b.appendChild(img); });
        img.src = cfg.url + '/storage/v1' + u;
      });
    }).catch(function () { /* les initiales restent */ });
  };
  // Le rond d'un membre : sa photo ou ses initiales. Le mien est un bouton qui ouvre l'appareil photo ou la galerie.
  var rondMembre = function (m) {
    var rond = el('span', 'ae-eq-photo', initiales(m.nom));
    if (!m.moi || !('photo' in m)) { rond.setAttribute('aria-hidden', 'true'); return { node: rond, rond: rond }; }
    var boite = el('div', 'ae-eq-moi');
    var lab = el('label', 'ae-eq-choix');
    var f = el('input', 'visually-hidden'); f.type = 'file'; f.accept = 'image/*';
    var t = m.photo ? txt('photo_changer') : txt('photo_ajouter');
    f.setAttribute('aria-label', t); lab.title = t;
    lab.appendChild(f); lab.appendChild(rond);
    var plus = el('span', 'ae-eq-plus pi ' + (m.photo ? 'pi-stylo' : 'pi-plus')); plus.setAttribute('aria-hidden', 'true'); lab.appendChild(plus);
    boite.appendChild(lab);
    f.addEventListener('change', function () {
      var img = f.files && f.files[0]; f.value = '';
      if (!img) return;
      lab.classList.add('envoi'); f.disabled = true;
      envoyerPhoto(img, m.photo).then(function () { message(txt('enregistre'), 'ok'); chargerEquipe(); })
        .catch(function (e) { lab.classList.remove('envoi'); f.disabled = false; erreur(e); });
    });
    if (m.photo) {
      var x = el('button', 'ae-eq-ot', '✕'); x.type = 'button'; x.title = txt('photo_retirer'); x.setAttribute('aria-label', txt('photo_retirer'));
      x.addEventListener('click', function () {
        x.disabled = true;
        rpc('ma_photo_regler', { p_chemin: '' }).then(function () { return retirerFichierPhoto(m.photo); }).then(chargerEquipe).catch(function (e) { x.disabled = false; erreur(e); });
      });
      boite.appendChild(x);
    }
    return { node: boite, rond: rond };
  };
  var chargerEquipe = function () {
    $('ae-inviter').hidden = !admin;
    $('ae-f-ajout').hidden = !admin;
    rpc('asso_equipe', { p_asso: courante }).then(function (l) {
      var ul = $('ae-g-equipe'); vider(ul);
      // Rôles créés par l'asso (Timo, 22 déc. : « chaque asso est différente ») : proposés ensuite dans toutes les listes.
      rolesPerso = [];
      (l || []).forEach(function (m) { if (m.titre && (T.roles_bureau || []).indexOf(m.titre) === -1 && rolesPerso.indexOf(m.titre) === -1) rolesPerso.push(m.titre); });
      majRoleAjout();
      var photos = {};
      (l || []).forEach(function (m) {
        var li = el('li', 'ae-membre ae-eq-carte ae-eq-carre' + (m.admin ? ' ae-eq-admin' : ''));
        var ph = rondMembre(m);
        li.appendChild(ph.node);
        if (PHOTO.test(m.photo || '')) photos[m.photo] = ph.rond;
        var tete = el('div', 'ae-membre-tete');
        tete.appendChild(el('span', 'ae-membre-nom', m.nom + (m.moi ? ' (' + txt('moi') + ')' : '')));
        if (m.admin) tete.appendChild(el('span', 'ae-tag ae-tag-p', txt('admin')));
        else if (m.tresorier) tete.appendChild(el('span', 'ae-tag ae-tag-tresor', txt('tag_tresor')));
        li.appendChild(tete);
        if (admin) {
          // L'admin choisit un rôle de la liste ou en crée un. Choisir « Trésorier(e) » ouvre la trésorerie (SQL 45).
          var r = choixRole(m.titre || '', txt('role') + ' · ' + m.nom, true, rolesPerso);
          var garder = function () {
            var v = r.get();
            if (v === (m.titre || '')) return;
            var nouveau = v && (T.roles_bureau || []).indexOf(v) === -1 && rolesPerso.indexOf(v) === -1;
            rpc('asso_membre', { p_asso: courante, p_membre: m.membre_id, p_titre: v }).then(function () {
              m.titre = v; message(txt('enregistre'), 'ok');
              if (nouveau || /tr[eé]sor|treasur|tesor|schatz|sayman|arkëtar|skarbnik/i.test(v)) chargerEquipe();
            }).catch(erreur);
          };
          r.sel.addEventListener('change', function () { if (r.sel.value !== '__autre') garder(); });
          r.libre.addEventListener('change', garder);
          li.appendChild(r.node);
        } else if (m.moi) {
          // Chaque membre écrit son propre titre (Timo, 22 déc.). Ça ne change pas ses accès.
          var mt = el('input', 'ae-role-libre ae-mon-titre');
          mt.type = 'text'; mt.maxLength = 40; mt.value = m.titre || ''; mt.placeholder = txt('mon_titre');
          mt.setAttribute('aria-label', txt('mon_titre'));
          mt.addEventListener('change', function () {
            var v = mt.value.trim().slice(0, 40);
            if (v === (m.titre || '')) return;
            rpc('mon_titre', { p_asso: courante, p_titre: v }).then(function () { m.titre = v; message(txt('enregistre'), 'ok'); }).catch(erreur);
          });
          li.appendChild(mt);
        } else {
          li.appendChild(el('span', 'ae-membre-role', m.titre || '—'));
        }
        if (admin && !m.moi) {
          var act = el('span', 'ae-membre-act');
          var faire = function (texte, cls, args, confirmer) {
            // Pictogramme seul, le nom de l'action au survol et pour les lecteurs d'écran.
            var b = el('button', 'btn btn-ico small ' + cls); b.type = 'button';
            b.title = texte; b.setAttribute('aria-label', texte + ' · ' + m.nom);
            b.addEventListener('click', function () {
              if (confirmer && b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.classList.remove('btn-ico'); b.removeAttribute('aria-label'); b.textContent = txt('confirmer'); b.classList.add('ae-danger'); return; }
              rpc('asso_membre', Object.assign({ p_asso: courante, p_membre: m.membre_id }, args)).then(chargerEquipe).catch(erreur);
            });
            act.appendChild(b);
          };
          faire(m.admin ? txt('retirer_admin') : txt('rendre_admin'), 'pi pi-cle' + (m.admin ? ' ae-actif' : ''), { p_admin: !m.admin }, m.admin);
          // Accès à la trésorerie pour n'importe quel rôle (les admins l'ont déjà).
          if (!m.admin && m.tresorier != null) {
            var tb = el('button', 'btn btn-ico small pi pi-calcul' + (m.tresorier ? ' ae-actif' : '')); tb.type = 'button';
            tb.title = m.tresorier ? txt('tresor_retirer') : txt('tresor_donner'); tb.setAttribute('aria-label', tb.title + ' · ' + m.nom);
            tb.addEventListener('click', function () { tb.disabled = true; rpc('asso_tresorier', { p_asso: courante, p_membre: m.membre_id, p_ok: !m.tresorier }).then(chargerEquipe).catch(function (er) { tb.disabled = false; erreur(er); }); });
            act.appendChild(tb);
          }
          faire(txt('retirer_membre'), 'pi pi-corbeille', { p_retirer: true }, true);
          li.appendChild(act);
        }
        ul.appendChild(li);
      });
      afficherPhotos(photos);
    }).catch(erreur);
    chargerRoles();
  };
  // Demandes de rôle envoyées depuis la page de l'asso (SQL 42) : l'admin accepte ou refuse.
  var nbRoles = 0;
  var chargerRoles = function () {
    var ul = $('ae-g-roles');
    if (!ul || !admin) { if ($('ae-eq-demandes')) $('ae-eq-demandes').hidden = true; nbRoles = 0; pastilleEquipe(); return; }
    rpc('asso_roles_demandes', { p_asso: courante }).then(function (l) {
      vider(ul);
      nbRoles = (l || []).length;
      (l || []).forEach(function (x) {
        var li = el('li', 'ae-membre ae-eq-carte ae-eq-demande');
        var tete = el('div', 'ae-membre-tete');
        tete.appendChild(el('span', 'ae-membre-nom', x.nom));
        tete.appendChild(el('span', 'ae-tag', x.titre));
        li.appendChild(tete);
        var act = el('span', 'ae-membre-act');
        [[true, txt('eq_accepter'), 'primary pi pi-valider'], [false, txt('eq_refuser'), 'pi pi-annuler']].forEach(function (c) {
          var b = el('button', 'btn small ' + c[2], c[1]); b.type = 'button';
          b.addEventListener('click', function () {
            b.disabled = true;
            rpc('asso_role_traiter', { p_asso: courante, p_etudiant: x.etudiant_id, p_ok: c[0] }).then(chargerEquipe).catch(erreur);
          });
          act.appendChild(b);
        });
        li.appendChild(act);
        ul.appendChild(li);
      });
      $('ae-eq-demandes').hidden = !nbRoles;
      pastilleEquipe();
    }).catch(function () { $('ae-eq-demandes').hidden = true; });
  };
  var nbAdh = 0;
  var pastilleEquipe = function () {
    var pastille = document.querySelector('[data-onglet="equipe"] .ae-pastille');
    var n = nbAdh + nbRoles;
    if (pastille) { pastille.textContent = n ? String(n) : ''; pastille.hidden = !n; }
  };
  // Ajouter un camarade par son adresse @estp.fr ; sans compte : lien d'invitation à lui envoyer.
  var roleAjout = choixRole('', txt('role'), true);
  if ($('ae-aj-role-l')) $('ae-aj-role-l').appendChild(roleAjout.node);
  // La liste « Rôle » du formulaire d'ajout reprend les rôles créés par l'asso.
  var majRoleAjout = function () {
    var lab = $('ae-aj-role-l');
    if (!lab || roleAjout.sel.value) return;
    var neuf = choixRole('', txt('role'), true, rolesPerso);
    lab.replaceChild(neuf.node, roleAjout.node);
    roleAjout = neuf;
  };
  if ($('ae-f-ajout')) $('ae-f-ajout').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var mail = $('ae-aj-mail').value.trim().toLowerCase();
    var msg = $('ae-aj-msg');
    if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(mail) || mail.length > 160) { $('ae-aj-mail').focus(); return; }
    var b = $('ae-aj-btn'); b.disabled = true; msg.textContent = '';
    rpc('asso_ajouter', { p_asso: courante, p_email: mail, p_titre: roleAjout.get() }).then(function (r) {
      if (r === 'inconnu') { msg.textContent = txt('eq_inconnu'); $('ae-inviter').click(); return; }
      msg.textContent = r === 'invite' ? txt('eq_invite').replace('%m', mail) : r === 'invite_deja' ? txt('eq_invite_deja') : r === 'deja' ? txt('eq_deja') : txt('eq_ajoute');
      $('ae-aj-mail').value = ''; roleAjout.sel.value = ''; roleAjout.libre.hidden = true;
      chargerEquipe();
    }).catch(erreur).then(function () { b.disabled = false; });
  });
  // Membres (supabase/28) : demandes à valider, puis membres validés.
  var chargerAdherents = function () {
    var ul = $('ae-g-adh');
    if (!ul) return;
    rpc('asso_adherents', { p_asso: courante }).then(function (l) {
      vider(ul);
      var n = 0;
      (l || []).forEach(function (x) {
        var li = el('li', 'ae-membre ae-adh' + (x.statut === 'en_attente' ? ' ae-adh-attente' : ''));
        var tete = el('div', 'ae-membre-tete');
        tete.appendChild(el('span', 'ae-membre-nom', x.nom));
        if (x.statut === 'en_attente') { n++; tete.appendChild(el('span', 'ae-tag', txt('a_valider'))); }
        li.appendChild(tete);
        var act = el('span', 'ae-membre-act');
        var bouton = function (cls, label, ok) {
          var b = el('button', 'btn btn-ico small ' + cls); b.type = 'button';
          b.setAttribute('aria-label', label + ' · ' + x.nom); b.title = label;
          b.textContent = ok ? '✓' : '✕';
          b.addEventListener('click', function () {
            if (!ok && b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.classList.add('ae-danger'); return; }
            b.disabled = true;
            rpc('asso_adherent', { p_asso: courante, p_etudiant: x.etudiant_id, p_ok: ok }).then(chargerAdherents).catch(erreur);
          });
          act.appendChild(b);
        };
        if (x.statut === 'en_attente') bouton('primary', txt('valider_membre'), true);
        bouton('', txt('retirer_membre'), false);
        li.appendChild(act);
        ul.appendChild(li);
      });
      $('ae-adh-bloc').hidden = !ul.children.length;
      nbAdh = n; pastilleEquipe();
    }).catch(function () { var b = $('ae-adh-bloc'); if (b) b.hidden = true; });
  };

  $('ae-inviter').addEventListener('click', function () {
    var b = this; b.disabled = true;
    rpc('asso_inviter', { p_asso: courante }).then(function (code) {
      var url = URL_REJOINDRE + '?c=' + encodeURIComponent(code);
      var texte = txt('invite_texte').replace('%a', asso.nom);
      var boite = $('ae-invite-lien'); boite.textContent = url; boite.hidden = false;
      if (navigator.share) return navigator.share({ title: asso.nom, text: texte, url: url }).catch(function () { /* annulé */ });
      if (navigator.clipboard) return navigator.clipboard.writeText(texte + ' ' + url).then(function () { message(txt('lien_copie'), 'ok'); });
    }).catch(erreur).then(function () { b.disabled = false; });
  });
  $('ae-quitter').addEventListener('click', function () {
    var b = this;
    if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = txt('confirmer'); return; }
    rpc('asso_quitter', { p_asso: courante }).then(function () { try { window.localStorage.removeItem('impact-asso-geree'); } catch (e) { /* rien */ } window.location.reload(); }).catch(erreur);
  });

  // Démarrage
  rpc('mes_assos_gerees').then(function (l) {
    mes = l || [];
    if (!mes.length) { $('ae-g-vide').hidden = false; return; }
    vider(choix);
    mes.forEach(function (m) { var o = el('option', '', m.nom); o.value = m.asso_id; choix.appendChild(o); });
    choix.hidden = mes.length < 2;
    var voulu = new URLSearchParams(window.location.search).get('id');
    var garde = null;
    try { garde = window.localStorage.getItem('impact-asso-geree'); } catch (e) { /* rien */ }
    var ids = mes.map(function (m) { return m.asso_id; });
    var id = ids.indexOf(voulu) !== -1 ? voulu : ids.indexOf(garde) !== -1 ? garde : ids[0];
    choix.value = id;
    ouvrir(id);
  }).catch(function () { $('ae-g-vide').hidden = false; });
})();
