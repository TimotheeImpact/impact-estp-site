/* Mon agenda : emploi du temps MyESTP + évènements Impact, façon appli calendrier
   (bandeau de la semaine, journée choisie, prochain cours en haut). Composant autonome : _includes/agenda-eleve.html.
   L'élève colle le lien d'export de MyESTP (table agendas_eleves, supabase/15-agenda-eleves.sql) ;
   la fonction Supabase « agenda » lit le calendrier côté serveur et renvoie les cours du semestre (20 semaines).
   Évènements Impact filtrés par zone (_data/zones.yml), au choix de l'élève dans les réglages (gardé sur l'appareil).
   Même principe que favoris.js : session lue dans le navigateur, appels directs à l'API de Supabase.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var bloc = document.getElementById('agenda');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('agenda-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  if (!cfg.url || !cfg.cle) return;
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
      method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { if (!r.ok) throw new Error('session'); return r.json(); }).then(function (n) {
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE, JSON.stringify(neuve)); } catch (e) { /* rien */ }
      return neuve;
    });
  };
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = Object.assign({ apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, o.headers || {});
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body });
    });
  };

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var msg = $('agenda-msg');
  var message = function (texte, type) {
    msg.textContent = texte || '';
    msg.hidden = !texte;
    msg.classList.toggle('erreur', type === 'erreur');
    msg.classList.toggle('ok', type === 'ok');
  };
  var langue = document.documentElement.lang || 'fr';
  var fmt = function (o) { try { return new Intl.DateTimeFormat(langue, o); } catch (e) { return null; } };
  var fHeure = fmt({ hour: '2-digit', minute: '2-digit' });
  var fJourCourt = fmt({ weekday: 'short' });
  var fMois = fmt({ month: 'long', year: 'numeric' });
  var fJourLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
  var heure = function (d) { return fHeure ? fHeure.format(d) : d.toTimeString().slice(0, 5); };
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  var cleJour = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var minuit = function (d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  var ajoute = function (d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; };
  var lundi = function (d) { var x = minuit(d); var j = (x.getDay() + 6) % 7; return ajoute(x, -j); };
  var HOTE = /^https:\/\/connecteur\.alcuin\.com\/[^\s<>"]+$/i;
  // Affiches des évènements : seulement le stockage public des assos (supabase/29).
  var AFFICHE = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/assos\/[A-Za-z0-9._\/-]+$/;

  // Une couleur douce et stable par matière (même titre = même couleur).
  var teinte = function (titre) {
    var base = String(titre || '').toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/^\s*(cm|td|tp|ed|cours|tutorat|projet|examen|exam|ds|partiel|soutenance|rattrapage|contr[ôo]le|[ée]valuation)\b[^-]*-\s*/i, '').replace(/\s*-\s*(cm|td|tp|cours)\b.*$/i, '').trim();
    var h = 0;
    for (var i = 0; i < base.length; i++) h = (h * 31 + base.charCodeAt(i)) >>> 0;
    return 'agenda-c' + (h % 12);
  };

  // Évaluations (examens, partiels, DS, soutenances…) en rouge dans l'agenda (Timo, 20 déc.).
  var EVAL = /\b(exam(en)?s?|[ée]valuations?|partiels?|ds|contr[ôo]les?|soutenances?|rattrapages?|qcm|midterm|final exam|assessment|jury)\b/i;
  var estEval = function (x) { return !!x && !x.perso && !x.impact && !x.asso && !x.alumni && !x.sport && EVAL.test(String(x.titre || '') + ' ' + String(x.type || '')); };
  var couleur = function (x) { return estEval(x) ? 'agenda-eval' : teinte(x.titre); };

  /* ---------- Zone des évènements (Île-de-France, Troyes…) ---------- */
  var Z = { partout: [], zones: [] };
  try { Z = JSON.parse($('agenda-zones').textContent) || Z; } catch (e) { /* rien */ }
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  var zoneChoisie = function () { try { return window.localStorage.getItem('impact-zone') || ''; } catch (e) { return ''; } };
  var zoneDeduite = 'idf';
  var zone = function () { return zoneChoisie() || zoneDeduite; };
  var dansZone = function (ville) {
    var z = zone();
    if (z === 'france') return true;
    var v = norm(ville);
    if (!v || Z.partout.some(function (m) { return v.indexOf(m) !== -1; })) return true;
    var def = Z.zones.filter(function (x) { return x.id === z; })[0];
    return !!def && def.villes.some(function (m) { return v.indexOf(m) !== -1; });
  };
  // Assos, entreprises, ESTP Alumni (Timo, 15 déc.) : lieu en texte libre. Caché s'il nomme une ville d'une autre zone
  // (ex. « Palais des Ducs de Bourgogne, Dijon » pour l'Île-de-France) ; gardé si aucune ville connue (amphi, en ligne…).
  var zoneDuLieu = function (lieu) {
    var v = norm(lieu);
    if (!v || Z.partout.some(function (m) { return v.indexOf(m) !== -1; })) return '';
    var t = Z.zones.filter(function (x) { return x.id !== 'france' && x.villes.some(function (m) { return v.indexOf(m) !== -1; }); })[0];
    return t ? t.id : '';
  };
  var garderLieu = function (e) {
    if (e.impact) return dansZone(e.ville);
    if (filtreAsso || zone() === 'france') return true;
    var z = zoneDuLieu(e.lieu);
    return !z || z === zone();
  };
  // Sans choix de l'élève : la ville de ses cours (Troyes, Dijon, Orléans), sinon l'Île-de-France.
  var deduireZone = function (cours) {
    var compte = {};
    (cours || []).forEach(function (c) {
      var l = norm(c.lieu);
      Z.zones.forEach(function (x) { if (x.id !== 'idf' && x.id !== 'france' && x.villes.some(function (m) { return l.indexOf(m) !== -1; })) compte[x.id] = (compte[x.id] || 0) + 1; });
    });
    var best = Object.keys(compte).sort(function (a, b) { return compte[b] - compte[a]; })[0];
    zoneDeduite = best || 'idf';
    try { window.localStorage.setItem('impact-zone-auto', zoneDeduite); } catch (e) { /* rien */ }
  };

  var aLien = false;
  // Calendrier perso (Timo, 17 déc.) : lien secret iCal de Google Agenda, Outlook ou iCloud (table agendas_perso, SQL 34).
  var C = {};
  try { C = JSON.parse(document.getElementById('calendrier-textes').textContent) || {}; } catch (e) { C = {}; }
  var ct = function (k) { return C[k] || ''; };
  var HOTE_PERSO = /^https:\/\/(calendar\.google\.com|outlook\.office365\.com|outlook\.office\.com|outlook\.live\.com|[a-z0-9-]+\.icloud\.com)\/[^\s<>"]+$/i;
  var aPerso = false, brutPerso = [];
  var limite = null;
  var brutCours = [], brutImpact = [];
  var tout = [];
  var parJour = {};
  var auj = minuit(new Date());
  var debutSemaine = lundi(auj);
  var choisi = auj;
  var relier = $('agenda-relier');

  /* ---------- Données ---------- */
  var evtsImpact = function () {
    var page = bloc.getAttribute('data-evts-page') || '';
    return Promise.all([
      fetch(bloc.getAttribute('data-evenements')).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
      api('/rest/v1/evenements_participants?select=evenement_id').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
    ]).then(function (res) {
      var vais = {};
      (res[1] || []).forEach(function (x) { vais[x.evenement_id] = true; });
      return (res[0] || []).map(function (e) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.debut || '');
        if (!m) return null;
        var d = new Date(+m[1], +m[2] - 1, +m[3]);
        return {
          // Forums entreprises et job datings : leur propre couleur et leur calendrier dans « Voir » (Timo 22 déc).
          debut: d, fin: ajoute(d, 1), journee: true, impact: true, forum: e.type === 'forum-etudiant' || e.type === 'job-dating', vais: !!vais[e.id],
          titre: (e.titre && (e.titre[langue] || e.titre.fr)) || '', lieu: [e.lieu, e.ville].filter(Boolean).join(', '), ville: e.ville || '',
          lien: page + '#' + e.id
        };
      }).filter(Boolean);
    });
  };

  // Évènements publics de toutes les assos (supabase/18 et 22) : ceux des assos suivies en grand, les autres en petit.
  var evtsAssos = function () {
    var json = function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    var depuis = new Date(Date.now() - 86400000).toISOString();
    return Promise.all([
      api('/rest/v1/assos_abonnes?select=asso_id').then(json).catch(function () { return []; }),
      // affiche et annulés (SQL 29), places et prix (SQL 25), visibilite (SQL 28) : sans elles, on relit sans ces colonnes.
      api('/rest/v1/assos_evenements?select=id,titre,debut,fin,lieu,lien,description,asso_id,places,prix,visibilite,affiche,statut,cree_le&statut=in.(publie,annule)&fin=gte.' + depuis + '&order=debut.asc&limit=400').then(json)
        .catch(function () { return api('/rest/v1/assos_evenements?select=id,titre,debut,fin,lieu,lien,description,asso_id,places,prix,visibilite,cree_le&statut=eq.publie&fin=gte.' + depuis + '&order=debut.asc&limit=400').then(json); })
        .catch(function () { return api('/rest/v1/assos_evenements?select=id,titre,debut,fin,lieu,lien,description,asso_id,places,prix&statut=eq.publie&fin=gte.' + depuis + '&order=debut.asc&limit=400').then(json); })
        .catch(function () { return api('/rest/v1/assos_evenements?select=id,titre,debut,fin,lieu,lien,description,asso_id&statut=eq.publie&fin=gte.' + depuis + '&order=debut.asc&limit=400').then(json); }),
      // lien_inscription arrive avec le SQL 22, logo avec le SQL 18 : sans eux, on se contente du nom.
      api('/rest/v1/assos?select=id,nom,logo,lien_inscription&order=nom.asc').then(json)
        .catch(function () { return api('/rest/v1/assos?select=id,nom,lien_inscription').then(json); })
        .catch(function () { return api('/rest/v1/assos?select=id,nom').then(json); })
    ]).then(function (res) {
      var suivies = {}, assos = {};
      (res[0] || []).forEach(function (x) { suivies[x.asso_id] = true; });
      (res[2] || []).forEach(function (a) { assos[a.id] = a; });
      // Pour le choix d'une asso : toutes les assos, même sans évènement.
      listeAssos = (res[2] || []).filter(function (a) { return a && a.id && a.nom; });
      assosSuivies = suivies;
      var sur = function (u) { return /^https:\/\/[^\s<>"]+$/.test(u || '') ? u : ''; };
      return (res[1] || []).map(function (e) {
        var d = new Date(e.debut), f = new Date(e.fin);
        if (isNaN(d) || isNaN(f)) return null;
        var a = assos[e.asso_id] || {};
        return {
          debut: d, fin: f, journee: false, asso: true, suivie: !!suivies[e.asso_id] || e.visibilite === 'membres', membres: e.visibilite === 'membres', assoId: e.asso_id, assoNom: a.nom || '',
          titre: e.titre, lieu: e.lieu || '', ville: '', description: e.description || '',
          lien: sur(e.lien) || sur(a.lien_inscription),
          evtId: e.id, places: e.places == null ? null : e.places, prix: e.prix || null, lienEvt: sur(e.lien),
          annule: e.statut === 'annule', affiche: AFFICHE.test(e.affiche || '') ? e.affiche : '',
          nouveau: e.statut !== 'annule' && !!e.cree_le && Date.now() - new Date(e.cree_le) < 3 * 864e5
        };
      }).filter(Boolean);
    }).catch(function () { return []; });
  };
  // Évènements des entreprises suivies (supabase/24-suivre-notifs.sql) : en grand, comme les assos suivies.
  var evtsEntreprises = function () {
    var json = function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    return api('/rest/v1/entreprises_abonnes?select=entreprise_id').then(json).then(function (abos) {
      var ids = (abos || []).map(function (x) { return x.entreprise_id; }).filter(function (x) { return /^[a-z0-9-]{1,120}$/.test(x); });
      if (!ids.length) return [];
      var depuis = new Date(Date.now() - 86400000).toISOString();
      return Promise.all([
        api('/rest/v1/entreprises_evenements?select=id,titre,debut,fin,lieu,lien,description,entreprise_id&statut=eq.publie&fin=gte.' + depuis + '&entreprise_id=in.(' + ids.join(',') + ')&order=debut.asc&limit=200').then(json),
        fetch('/entreprises.json').then(json).catch(function () { return {}; })
      ]).then(function (res) {
        var noms = res[1] || {};
        return (res[0] || []).map(function (e) {
          var d = new Date(e.debut), f = new Date(e.fin);
          if (isNaN(d) || isNaN(f)) return null;
          return {
            debut: d, fin: f, journee: false, asso: true, suivie: true, entreprise: e.entreprise_id, assoNom: noms[e.entreprise_id] || e.entreprise_id,
            titre: e.titre, lieu: e.lieu || '', ville: '', description: e.description || '',
            lien: /^https:\/\/[^\s<>"]+$/.test(e.lien || '') ? e.lien : ''
          };
        }).filter(Boolean);
      });
    }).catch(function () { return []; });
  };
  // Évènements ESTP Alumni (table alumni_evenements, SQL 31 : élèves ESTP vérifiés seulement).
  var evtsAlumni = function () {
    var depuis = new Date(Date.now() - 86400000).toISOString();
    return api('/rest/v1/alumni_evenements?select=debut,fin,titre,lieu,groupe,lien&order=debut.asc&limit=200&fin=gt.' + encodeURIComponent(depuis))
      .then(function (r) { return r.ok ? r.json() : []; }).then(function (l) {
        return (l || []).map(function (e) {
          var d = new Date(e.debut), f = new Date(e.fin);
          if (isNaN(d.getTime())) return null;
          if (isNaN(f.getTime()) || f < d) f = new Date(d.getTime() + 3600000);
          return {
            debut: d, fin: f, journee: false, asso: true, suivie: true, alumni: true, assoNom: 'ESTP Alumni',
            titre: String(e.titre || '').slice(0, 200), lieu: String(e.lieu || '').slice(0, 200), ville: '', description: String(e.groupe || '').slice(0, 120),
            lien: /^https:\/\/www\.estp-alumni\.org\/[^\s<>"]*$/.test(e.lien || '') ? e.lien : ''
          };
        }).filter(Boolean);
      }).catch(function () { return []; });
  };
  // Sport (SQL 33) : les sports suivis, leurs entraînements de la semaine (répétés sur 16 semaines) et leurs matchs.
  var evtsSports = function () {
    var json = function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    return api('/rest/v1/sports_suivis?select=sport_id').then(json).then(function (suivis) {
      var ids = (suivis || []).map(function (x) { return x.sport_id; }).filter(function (x) { return /^[0-9a-f-]{36}$/.test(x); });
      if (!ids.length) return [];
      var depuis = new Date(Date.now() - 86400000).toISOString();
      return api('/rest/v1/sports?select=id,nom,asso_id,assos(nom),sports_creneaux(jour,debut,fin,lieu),sports_matchs(id,debut,adversaire,lieu,domicile)&id=in.(' + ids.join(',') + ')'
        + '&sports_matchs.debut=gte.' + encodeURIComponent(depuis) + '&sports_matchs.order=debut.asc&sports_matchs.limit=50').then(json).then(function (sports) {
        var out = [], l0 = lundi(new Date());
        var hm = function (t) { var m = /^(\d{2}):(\d{2})/.exec(t || ''); return m ? [+m[1], +m[2]] : null; };
        (sports || []).forEach(function (sp) {
          var nomAsso = (sp.assos && sp.assos.nom) || '';
          var base = { journee: false, asso: true, suivie: true, sport: true, assoId: sp.asso_id, assoNom: sp.nom + (nomAsso ? ' · ' + nomAsso : ''), ville: '', description: '', lien: '' };
          (sp.sports_creneaux || []).forEach(function (c) {
            var h1 = hm(c.debut), h2 = hm(c.fin);
            if (!h1 || !h2 || !(c.jour >= 1 && c.jour <= 7)) return;
            for (var w = 0; w < 16; w++) {
              var j = ajoute(l0, w * 7 + c.jour - 1);
              var d = new Date(j); d.setHours(h1[0], h1[1], 0, 0);
              var f = new Date(j); f.setHours(h2[0], h2[1], 0, 0);
              out.push(Object.assign({}, base, { debut: d, fin: f, titre: txt('entrainement'), lieu: String(c.lieu || '').slice(0, 120) }));
            }
          });
          (sp.sports_matchs || []).forEach(function (m) {
            var d = new Date(m.debut);
            if (isNaN(d.getTime())) return;
            out.push(Object.assign({}, base, {
              debut: d, fin: new Date(d.getTime() + 2 * 3600000),
              titre: txt('match') + (m.adversaire ? ' ' + txt('contre') + ' ' + String(m.adversaire).slice(0, 80) : ''),
              lieu: String(m.lieu || '').slice(0, 120)
            }));
          });
        });
        return out;
      });
    }).catch(function () { return []; });
  };
  var evtsTous = function () {
    return Promise.all([evtsImpact(), evtsAssos(), evtsEntreprises(), evtsAlumni(), evtsSports()]).then(function (r) { return r[0].concat(r[1], r[2], r[3], r[4]); });
  };

  // Calendriers affichés (cases à cocher) : cours MyESTP, évènements du secteur, assos suivies.
  var CLE_CALS = 'impact-agenda-cals';
  var cals = { cours: true, secteur: true, forums: true, assos: true, autres: true, alumni: true, sport: true, perso: true };
  try { var c0 = JSON.parse(window.localStorage.getItem(CLE_CALS) || 'null'); if (c0) Object.keys(cals).forEach(function (k) { if (c0[k] === false) cals[k] = false; }); } catch (e) { /* rien */ }
  var CLE_FILTRE = 'impact-agenda-asso';
  var filtreAsso = '';
  try { filtreAsso = window.localStorage.getItem(CLE_FILTRE) || ''; } catch (e) { /* rien */ }
  var montre = function (x) {
    if (filtreAsso) return !!x.asso && x.assoId === filtreAsso;
    if (x.perso) return cals.perso;
    if (x.alumni) return cals.alumni;
    if (x.sport) return cals.sport;
    if (x.forum) return cals.forums;
    return x.asso ? (x.suivie ? cals.assos : cals.autres) : x.impact ? cals.secteur : cals.cours;
  };
  // Choix d'une asso (Timo 14 déc) : toutes les assos, les siennes d'abord, avec logo, recherche et nombre d'évènements à venir.
  var listeAssos = [], assosSuivies = {};
  var LOGO = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/assos\/[A-Za-z0-9._\/-]+$/;
  var COULEURS = ['#2f7d6d', '#4f6fb3', '#b0573a', '#7a5cad', '#3f8f4f', '#a8692a', '#326c99', '#9b4a6e'];
  var pastille = function (boite, a) {
    vider(boite);
    boite.style.removeProperty('--aa');
    boite.classList.remove('agenda-asso-logo-img', 'agenda-asso-logo-tout');
    if (!a) { boite.classList.add('agenda-asso-logo-tout'); return; }
    if (LOGO.test(a.logo || '')) {
      var img = el('img'); img.src = a.logo; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      boite.classList.add('agenda-asso-logo-img'); boite.appendChild(img); return;
    }
    var mots = String(a.nom || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
    boite.textContent = (mots.length > 1 ? mots[0][0] + mots[1][0] : String(mots[0] || '?').slice(0, 2)).toUpperCase();
    var h = 0; String(a.id || a.nom).split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) % 997; });
    boite.style.setProperty('--aa', COULEURS[h % COULEURS.length]);
  };
  var panneauAsso = $('agenda-asso-panneau'), boutonAsso = $('agenda-asso-btn'), chercheAsso = $('agenda-asso-q');
  var ouvrirAssos = function (oui) {
    if (!panneauAsso) return;
    panneauAsso.hidden = !oui;
    boutonAsso.setAttribute('aria-expanded', oui ? 'true' : 'false');
    if (oui) { chercheAsso.value = ''; listerAssos(); if (window.matchMedia('(hover: hover)').matches) chercheAsso.focus(); }
  };
  var choisirAsso = function (id) {
    filtreAsso = id || '';
    try { if (filtreAsso) window.localStorage.setItem(CLE_FILTRE, filtreAsso); else window.localStorage.removeItem(CLE_FILTRE); } catch (e) { /* rien */ }
    ouvrirAssos(false);
    remplirFiltre();
    ranger(); dessiner();
    if (boutonAsso) boutonAsso.focus();
  };
  var listerAssos = function () {
    var ul = $('agenda-asso-liste');
    if (!ul) return;
    vider(ul);
    var q = norm(chercheAsso ? chercheAsso.value : '').trim();
    var maintenant = new Date();
    var aVenir = {};
    brutImpact.forEach(function (x) { if (x.asso && x.assoId && x.fin > maintenant && !x.annule) aVenir[x.assoId] = (aVenir[x.assoId] || 0) + 1; });
    var ligneAsso = function (a) {
      var li = el('li');
      var b = el('button', 'agenda-asso-opt');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', (a ? a.id : '') === filtreAsso ? 'true' : 'false');
      var lg = el('span', 'agenda-asso-logo');
      lg.setAttribute('aria-hidden', 'true');
      pastille(lg, a);
      b.appendChild(lg);
      var t = el('span', 'agenda-asso-opt-t');
      t.appendChild(el('span', 'agenda-asso-opt-n', a ? a.nom : txt('toutes_assos')));
      if (a && aVenir[a.id]) t.appendChild(el('span', 'agenda-asso-opt-s', txt('n_a_venir').replace('%n', aVenir[a.id])));
      b.appendChild(t);
      b.addEventListener('click', function () { choisirAsso(a ? a.id : ''); });
      li.appendChild(b);
      return li;
    };
    var trouvees = listeAssos.filter(function (a) { return !q || norm(a.nom).indexOf(q) !== -1; });
    var tri = function (x, y) { return (aVenir[y.id] ? 1 : 0) - (aVenir[x.id] ? 1 : 0) || x.nom.localeCompare(y.nom); };
    var miennes = trouvees.filter(function (a) { return assosSuivies[a.id]; }).sort(tri);
    var autres = trouvees.filter(function (a) { return !assosSuivies[a.id]; }).sort(tri);
    if (!q) ul.appendChild(ligneAsso(null));
    if (miennes.length) { ul.appendChild(el('li', 'agenda-asso-sep', txt('tes_assos'))); miennes.forEach(function (a) { ul.appendChild(ligneAsso(a)); }); }
    if (autres.length) { ul.appendChild(el('li', 'agenda-asso-sep', miennes.length ? txt('autres_assos_t') : txt('toutes_assos'))); autres.forEach(function (a) { ul.appendChild(ligneAsso(a)); }); }
    if (!miennes.length && !autres.length) ul.appendChild(el('li', 'agenda-asso-vide', txt('aucune_asso')));
  };
  if (boutonAsso) {
    boutonAsso.addEventListener('click', function () { ouvrirAssos(panneauAsso.hidden); });
    chercheAsso.addEventListener('input', listerAssos);
    chercheAsso.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { var b1 = panneauAsso.querySelector('.agenda-asso-opt'); if (b1) { ev.preventDefault(); b1.click(); } }
    });
    document.addEventListener('click', function (ev) { if (!panneauAsso.hidden && !$('agenda-asso-bloc').contains(ev.target)) ouvrirAssos(false); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !panneauAsso.hidden) { ouvrirAssos(false); boutonAsso.focus(); } });
  }
  var remplirFiltre = function () {
    var bloc2 = $('agenda-asso-bloc');
    if (!bloc2) return;
    // Sans la liste des assos (pas encore chargée), on garde au moins celles qui ont des évènements.
    if (!listeAssos.length) {
      var vus = {};
      brutImpact.forEach(function (x) { if (x.asso && x.assoId && !vus[x.assoId]) { vus[x.assoId] = true; listeAssos.push({ id: x.assoId, nom: x.assoNom || x.assoId }); } });
    }
    var choisie = listeAssos.filter(function (a) { return a.id === filtreAsso; })[0];
    if (filtreAsso && !choisie) { filtreAsso = ''; try { window.localStorage.removeItem(CLE_FILTRE); } catch (e) { /* rien */ } }
    pastille($('agenda-asso-logo'), choisie || null);
    $('agenda-asso-nom').textContent = choisie ? choisie.nom : txt('toutes_assos');
    bloc2.hidden = !listeAssos.length;
    bloc.classList.toggle('agenda-filtre-actif', !!filtreAsso);
    if (panneauAsso && !panneauAsso.hidden) listerAssos();
  };
  var ranger = function (cours, impact, perso) {
    if (cours) brutCours = cours;
    if (impact) brutImpact = impact;
    if (perso) brutPerso = perso;
    var fin = limite || ajoute(debutSemaine, 7 * 20);
    tout = brutCours.map(function (c) {
      return { debut: new Date(c.debut), fin: new Date(c.fin), journee: c.journee, titre: c.titre, lieu: c.lieu };
    }).concat(brutPerso.map(function (c) {
      return { debut: new Date(c.debut), fin: new Date(c.fin), journee: c.journee, titre: c.titre, lieu: c.lieu, perso: true };
    })).concat(brutImpact.filter(function (e) { return e.debut >= debutSemaine && e.debut < fin && garderLieu(e); }));
    tout = tout.filter(montre);
    // Une asso choisie : tous ses évènements en grand, même sans la suivre.
    if (filtreAsso) tout = tout.map(function (x) { return x.suivie ? x : Object.assign({}, x, { suivie: true }); });
    tout.sort(function (a, b) { return (b.journee ? 1 : 0) - (a.journee ? 1 : 0) || a.debut - b.debut; });
    parJour = {};
    tout.forEach(function (x) { var k = cleJour(x.debut); (parJour[k] = parJour[k] || []).push(x); });
  };

  /* ---------- Affichage ---------- */
  var semaineAffichee = function () { return lundi(choisi); };

  var dessinerSemaine = function () {
    var barre = $('agenda-semaine');
    vider(barre);
    var l = semaineAffichee();
    $('agenda-mois').textContent = cap(fMois ? fMois.format(ajoute(l, 3)) : '');
    for (var i = 0; i < 7; i++) {
      (function (d) {
        var k = cleJour(d);
        var b = el('button', 'agenda-jour');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        var actif = k === cleJour(choisi);
        b.setAttribute('aria-selected', actif ? 'true' : 'false');
        b.tabIndex = actif ? 0 : -1;
        if (k === cleJour(auj)) b.classList.add('agenda-aujourdhui');
        if (d < auj) b.classList.add('agenda-passe');
        b.setAttribute('aria-label', cap(fJourLong ? fJourLong.format(d) : k));
        b.appendChild(el('span', 'agenda-jour-nom', (fJourCourt ? fJourCourt.format(d) : '').replace('.', '').slice(0, 3)));
        b.appendChild(el('span', 'agenda-jour-num', String(d.getDate())));
        var points = el('span', 'agenda-points');
        var items = parJour[k] || [];
        var nCours = items.filter(function (x) { return !x.impact && !x.asso; }).length;
        if (nCours) points.appendChild(el('span', 'agenda-point'));
        if (items.some(estEval)) points.appendChild(el('span', 'agenda-point agenda-point-eval'));
        if (items.some(function (x) { return x.asso && x.suivie; })) points.appendChild(el('span', 'agenda-point agenda-point-asso'));
        if (items.some(function (x) { return x.impact && !x.forum; })) points.appendChild(el('span', 'agenda-point agenda-point-impact'));
        if (items.some(function (x) { return x.forum; })) points.appendChild(el('span', 'agenda-point agenda-point-forum'));
        b.appendChild(points);
        b.addEventListener('click', function () {
          choisi = d;
          dessiner();
          if (vue === 'semaine') { var j = $('agenda-j-' + cleJour(d)); if (j && j.scrollIntoView) j.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        });
        b.addEventListener('keydown', function (ev) {
          var dx = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
          if (!dx) return;
          ev.preventDefault();
          choisi = ajoute(d, dx);
          dessiner();
          var x = barre.querySelector('[aria-selected="true"]');
          if (x) x.focus();
        });
        barre.appendChild(b);
      })(ajoute(l, i));
    }
    $('agenda-prec').disabled = semaineAffichee() <= debutSemaine;
    $('agenda-suiv').disabled = ajoute(semaineAffichee(), 7) >= (limite || ajoute(debutSemaine, 7 * 20));
  };

  // Vue : « semaine » (toute la semaine en colonne, par défaut), « mois » (grille) ou « jour ».
  var CLE_VUE = 'impact-agenda-vue';
  var VUES = ['semaine', 'mois', 'jour'];
  var vue = 'semaine';
  try { var v0 = window.localStorage.getItem(CLE_VUE); if (VUES.indexOf(v0) !== -1) vue = v0; } catch (e) { /* rien */ }
  var vueSuivante = function () { return VUES[(VUES.indexOf(vue) + 1) % VUES.length]; };
  var debutMois = function (d) { return new Date(d.getFullYear(), d.getMonth(), 1); };

  var ligne = function (x, maintenant) {
    var li = el('li', 'agenda-item ' + (x.perso ? 'agenda-perso' : x.forum ? 'agenda-impact agenda-forum' : x.impact ? 'agenda-impact' : x.alumni ? 'agenda-asso agenda-alumni' : x.sport ? 'agenda-asso agenda-sport' : x.asso ? 'agenda-asso' : couleur(x)));
    if (!x.journee && x.fin <= maintenant) li.classList.add('agenda-fini');
    if (!x.journee && x.debut <= maintenant && x.fin > maintenant) li.classList.add('agenda-encours');
    var h = el('span', 'agenda-heures');
    if (x.journee) h.appendChild(el('span', 'agenda-h1', txt('journee')));
    else { h.appendChild(el('span', 'agenda-h1', heure(x.debut))); h.appendChild(el('span', 'agenda-h2', heure(x.fin))); }
    li.appendChild(h);
    var corps = el('span', 'agenda-corps');
    if (x.impact && x.lien) { var a = el('a', 'agenda-t', x.titre); a.href = x.lien; corps.appendChild(a); }
    else if (x.asso) { var ax = el('button', 'agenda-t agenda-t-btn', x.titre); ax.type = 'button'; ax.addEventListener('click', function () { fiche(x); }); corps.appendChild(ax); }
    else corps.appendChild(el('span', 'agenda-t', x.titre));
    if (x.lieu) corps.appendChild(el('span', 'agenda-l', x.lieu));
    etiquettes(x, corps);
    if (x.annule) li.classList.add('agenda-annule');
    li.appendChild(corps);
    if (x.impact) li.appendChild(el('span', 'agenda-badge' + (x.vais ? ' agenda-badge-vais' : x.forum ? ' agenda-badge-forum' : ''), x.vais ? txt('jy_vais') : x.forum ? txt('forum') : 'Impact'));
    else if (x.asso) {
      var bx = el('span', 'agenda-badge agenda-badge-asso', x.assoNom || txt('asso'));
      if (x.membres) { bx.classList.add('agenda-badge-membres'); bx.title = txt('membres'); bx.setAttribute('aria-label', (x.assoNom || txt('asso')) + ' · ' + txt('membres')); }
      li.appendChild(bx);
    }
    else if (x.perso) li.appendChild(el('span', 'agenda-badge', ct('perso') || 'Perso'));
    else if (li.classList.contains('agenda-encours')) li.appendChild(el('span', 'agenda-badge agenda-badge-live', txt('maintenant')));
    return li;
  };

  // « Nouveau » (publié il y a moins de 3 jours) et « Annulé ».
  var etiquettes = function (x, parent) {
    if (!x.annule && !x.nouveau) return;
    var t = el('span', 'agenda-etiq' + (x.annule ? ' agenda-etiq-annule' : ' agenda-etiq-nouveau'), txt(x.annule ? 'annule' : 'nouveau'));
    parent.appendChild(t);
  };

  var petit = function (x) {
    var li = el('li', 'agenda-petit');
    if (x.annule) li.classList.add('agenda-annule');
    var b = el('button', 'agenda-petit-btn');
    b.type = 'button';
    b.appendChild(el('span', 'agenda-petit-h', heure(x.debut)));
    b.appendChild(el('span', 'agenda-petit-t', x.titre));
    b.appendChild(el('span', 'agenda-petit-a', x.assoNom));
    etiquettes(x, b);
    b.addEventListener('click', function () { fiche(x); });
    li.appendChild(b);
    return li;
  };

  var remplir = function (liste, boitePetits, tousJour, maintenant) {
    tousJour.filter(function (x) { return !x.asso || x.suivie; }).forEach(function (x) { liste.appendChild(ligne(x, maintenant)); });
    var petits = tousJour.filter(function (x) { return x.asso && !x.suivie; });
    petits.forEach(function (x) { boitePetits.appendChild(petit(x)); });
    boitePetits.hidden = !petits.length;
  };

  var dessinerColonne = function (maintenant) {
    var col = $('agenda-colonne');
    vider(col);
    var l = semaineAffichee(), n = 0;
    for (var i = 0; i < 7; i++) {
      var d = ajoute(l, i), k = cleJour(d), tousJour = parJour[k] || [];
      n += tousJour.length;
      var bloc2 = el('section', 'agenda-sjour');
      bloc2.id = 'agenda-j-' + k;
      if (k === cleJour(auj)) bloc2.classList.add('agenda-sjour-auj');
      if (d < auj) bloc2.classList.add('agenda-sjour-passe');
      if (!tousJour.length) bloc2.classList.add('agenda-sjour-vide');
      bloc2.appendChild(el('h3', 'agenda-sjour-t', cap(fJourLong ? fJourLong.format(d) : k)));
      if (tousJour.length) {
        var ol = el('ol', 'agenda-liste'), ul = el('ul', 'agenda-autres');
        remplir(ol, ul, tousJour, maintenant);
        bloc2.appendChild(ol);
        bloc2.appendChild(ul);
      }
      col.appendChild(bloc2);
    }
    return n;
  };

  // Vue du mois : une case par jour, les évènements en toutes lettres sur grand écran, en points sur téléphone.
  var dessinerMois = function (grille) {
    var m0 = debutMois(choisi), l = lundi(m0), n = 0;
    var tete = el('div', 'agenda-g-tete');
    for (var j = 0; j < 7; j++) tete.appendChild(el('span', '', (fJourCourt ? fJourCourt.format(ajoute(l, j)) : '').replace('.', '').slice(0, 3)));
    grille.appendChild(tete);
    var corps = el('div', 'agenda-g-corps');
    for (var i = 0; i < 42; i++) {
      var d = ajoute(l, i);
      if (i >= 35 && d.getMonth() !== m0.getMonth()) break;
      (function (d) {
        var k = cleJour(d), items = parJour[k] || [];
        var c = el('button', 'agenda-g-case');
        c.type = 'button';
        c.setAttribute('aria-label', cap(fJourLong ? fJourLong.format(d) : k) + (items.length ? ' · ' + items.length : ''));
        if (d.getMonth() !== m0.getMonth()) c.classList.add('agenda-g-hors');
        if (k === cleJour(auj)) c.classList.add('agenda-g-auj');
        if (d < auj) c.classList.add('agenda-passe');
        c.appendChild(el('span', 'agenda-g-num', String(d.getDate())));
        var evs = items.filter(function (x) { return x.asso || x.impact || x.perso; });
        var nCours = items.length - evs.length;
        n += evs.length;
        var ul = el('span', 'agenda-g-evts');
        evs.slice(0, 3).forEach(function (x) {
          var e = el('span', 'agenda-g-evt ' + (x.perso ? 'agenda-g-perso' : x.forum ? 'agenda-g-forum' : x.impact ? 'agenda-g-impact' : x.suivie ? 'agenda-g-asso' : 'agenda-g-autre'));
          if (x.annule) e.classList.add('agenda-annule');
          e.appendChild(el('span', 'agenda-g-h', x.journee ? '' : heure(x.debut)));
          e.appendChild(el('span', 'agenda-g-t', x.titre));
          ul.appendChild(e);
        });
        if (evs.length > 3) ul.appendChild(el('span', 'agenda-g-plus', txt('plus').replace('%n', evs.length - 3)));
        c.appendChild(ul);
        if (nCours) c.appendChild(el('span', 'agenda-g-cours', String(nCours)));
        c.addEventListener('click', function () {
          choisi = d < debutSemaine ? debutSemaine : d;
          vue = 'semaine';
          try { window.localStorage.setItem(CLE_VUE, vue); } catch (e) { /* rien */ }
          dessiner();
          var j = $('agenda-j-' + cleJour(choisi)); if (j && j.scrollIntoView) j.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
        corps.appendChild(c);
      })(d);
    }
    grille.appendChild(corps);
    return n;
  };

  var dessinerJournee = function () {
    var liste = $('agenda-liste'), boitePetits = $('agenda-autres'), col = $('agenda-colonne');
    vider(liste);
    vider(boitePetits);
    var maintenant = new Date();
    var n;
    var grille = $('agenda-grille');
    var mois = vue === 'mois' && grille;
    var semaine = vue === 'semaine' && col;
    if (col) col.hidden = !semaine;
    if (grille) grille.hidden = !mois;
    liste.hidden = !!(semaine || mois);
    $('agenda-semaine').hidden = !!mois;
    if (mois) { boitePetits.hidden = true; vider(grille); n = dessinerMois(grille); }
    else if (semaine) { boitePetits.hidden = true; n = dessinerColonne(maintenant); }
    else { var tousJour = parJour[cleJour(choisi)] || []; n = tousJour.length; remplir(liste, boitePetits, tousJour, maintenant); }
    var rien = $('agenda-rien');
    rien.hidden = n > 0 || !!mois;
    rien.textContent = aLien ? txt(semaine ? 'rien_semaine' : 'rien_jour') : txt('rien_sans_lien');
    var bv = $('agenda-vue');
    if (bv) {
      bv.setAttribute('data-vue', vue);
      var cible = vueSuivante();
      bv.setAttribute('aria-label', txt(cible === 'mois' ? 'vue_mois' : cible === 'jour' ? 'vue_jour' : 'vue_semaine'));
      bv.title = bv.getAttribute('aria-label');
    }
  };

  // Fiche d'un évènement d'asso : description, lieu, lien d'inscription (LeaderPlanning ou autre) et page de l'asso.
  var feuille = null;
  var fiche = function (x) {
    if (!feuille) {
      feuille = document.createElement('dialog');
      feuille.className = 'agenda-fiche';
      feuille.addEventListener('click', function (ev) { if (ev.target === feuille) feuille.close(); });
      document.body.appendChild(feuille);
    }
    vider(feuille);
    var boite = el('div', 'agenda-fiche-boite');
    var fermer = el('button', 'agenda-fiche-x');
    fermer.type = 'button';
    fermer.setAttribute('aria-label', txt('fermer'));
    fermer.textContent = '×';
    fermer.addEventListener('click', function () { feuille.close(); });
    boite.appendChild(fermer);
    if (x.affiche) {
      var img = el('img', 'agenda-fiche-affiche');
      img.src = x.affiche; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      boite.appendChild(img);
    }
    boite.appendChild(el('p', 'agenda-fiche-a', x.assoNom));
    boite.appendChild(el('h3', 'agenda-fiche-t', x.titre));
    boite.appendChild(el('p', 'agenda-fiche-q', cap(fJourLong ? fJourLong.format(x.debut) : '') + ' · ' + heure(x.debut) + ' – ' + heure(x.fin) + (x.lieu ? ' · ' + x.lieu : '')));
    if (x.annule) boite.appendChild(el('p', 'agenda-fiche-annule', txt('annule')));
    if (x.description) boite.appendChild(el('p', 'agenda-fiche-d', x.description));
    var actions = el('p', 'agenda-fiche-actions');
    // Billetterie des assos (assets/js/billets.js) : billet QR gratuit ou lien HelloAsso ; sinon le lien d'inscription.
    var B = window.ImpactBillets;
    var billet = x.annule || (B && x.evtId && B.boutons({ id: x.evtId, titre: x.titre, debut: x.debut, lieu: x.lieu, places: x.places, prix: x.prix, lien: x.lienEvt, asso_nom: x.assoNom }, actions));
    if (!billet && x.lien) { var a = el('a', 'btn primary small pi pi-billet', txt('inscrire')); a.href = x.lien; a.target = '_blank'; a.rel = 'noopener'; actions.appendChild(a); }
    var base = (({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)] || '') + '/assos/fiche/';
    if (base && x.assoId) { var v = el('a', 'btn small pi pi-oeil', txt('voir_asso')); v.href = base + '?id=' + encodeURIComponent(x.assoId); actions.appendChild(v); }
    if (x.entreprise && /^[a-z0-9-]{1,120}$/.test(x.entreprise)) { var w = el('a', 'btn small pi pi-oeil', txt('voir_page')); var fi = ({ fr: '', en: '/en', it: '/it', de: '/de' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)]; if (fi === undefined) fi = '/en'; w.href = fi + '/entreprises/' + x.entreprise.replace(/[^a-z0-9-]/g, '') + '/'; actions.appendChild(w); }
    // Ajouter CET évènement à son calendrier perso (un par un, jamais d'export groupé).
    if (!x.annule && B && B.calendrier) B.calendrier({ id: x.evtId || x.id, titre: x.titre, debut: x.debut, fin: x.fin, lieu: x.lieu, description: x.description, asso_nom: x.assoNom }, actions);
    boite.appendChild(actions);
    feuille.appendChild(boite);
    if (feuille.showModal) feuille.showModal(); else feuille.setAttribute('open', '');
  };

  var dessinerProchain = function () {
    var p = $('agenda-prochain');
    vider(p);
    var maintenant = new Date();
    var cours = tout.filter(function (x) { return !x.impact && !x.asso && !x.journee && x.fin > maintenant; });
    var x = cours[0];
    if (!x) { p.hidden = true; return; }
    var etiquette;
    if (x.debut <= maintenant) etiquette = txt('en_cours').replace('%h', heure(x.fin));
    else {
      var min = Math.round((x.debut - maintenant) / 60000);
      if (cleJour(x.debut) === cleJour(maintenant)) etiquette = min < 60 ? txt('dans_min').replace('%n', min) : txt('aujourdhui_a').replace('%h', heure(x.debut));
      else if (cleJour(x.debut) === cleJour(ajoute(auj, 1))) etiquette = txt('demain_a').replace('%h', heure(x.debut));
      else etiquette = cap(fJourLong ? fJourLong.format(x.debut) : '') + ', ' + heure(x.debut);
    }
    p.appendChild(el('span', 'agenda-prochain-q', etiquette));
    p.appendChild(el('span', 'agenda-prochain-t', x.titre));
    if (x.lieu) p.appendChild(el('span', 'agenda-prochain-l', x.lieu));
    p.className = 'agenda-prochain ' + couleur(x);
    p.hidden = false;
  };

  var dessiner = function () {
    if (choisi < debutSemaine) choisi = debutSemaine;
    dessinerSemaine();
    if (vue === 'mois') {
      var m0 = debutMois(choisi), fin = limite || ajoute(debutSemaine, 7 * 20);
      $('agenda-mois').textContent = cap(fMois ? fMois.format(m0) : '');
      $('agenda-prec').disabled = m0 <= debutSemaine;
      $('agenda-suiv').disabled = new Date(m0.getFullYear(), m0.getMonth() + 1, 1) >= fin;
    }
    dessinerJournee();
    dessinerProchain();
    placerAujourdhui();
  };
  // Vue semaine dans l'onglet Agenda : on arrive sur aujourd'hui, les jours passés restent au-dessus (Timo, 17 déc.).
  // Tant que l'élève n'a pas fait défiler lui-même, on garde aujourd'hui en haut même quand les cours arrivent.
  var aBouge = false, pageAgenda = /\/evenements\/$/.test(window.location.pathname);
  ['touchstart', 'wheel', 'keydown'].forEach(function (t) { window.addEventListener(t, function () { aBouge = true; }, { passive: true, once: true }); });
  var placerAujourdhui = function () {
    if (!pageAgenda || aBouge || vue !== 'semaine' || window.location.hash) return;
    var j = $('agenda-j-' + cleJour(auj));
    if (j && j.scrollIntoView && cleJour(semaineAffichee()) === cleJour(lundi(auj))) j.scrollIntoView({ block: 'start' });
  };

  $('agenda-prec').addEventListener('click', function () {
    if (vue === 'mois') { var m = debutMois(choisi); choisi = new Date(m.getFullYear(), m.getMonth() - 1, 1); if (choisi < auj) choisi = auj; dessiner(); return; }
    choisi = ajoute(semaineAffichee(), -7); if (choisi < auj && semaineAffichee() <= lundi(auj)) choisi = auj; dessiner();
  });
  $('agenda-suiv').addEventListener('click', function () {
    if (vue === 'mois') { var m = debutMois(choisi); choisi = new Date(m.getFullYear(), m.getMonth() + 1, 1); dessiner(); return; }
    choisi = ajoute(semaineAffichee(), 7); dessiner();
  });
  if ($('agenda-vue')) $('agenda-vue').addEventListener('click', function () {
    vue = vueSuivante();
    try { window.localStorage.setItem(CLE_VUE, vue); } catch (e) { /* rien */ }
    aBouge = false;
    dessiner();
    aBouge = true;
  });

  /* ---------- Réglages (roue) ---------- */
  var roue = $('agenda-roue');
  // Menu « Voir » : tout, ou un seul calendrier (les cases d'avant restent lues pour ne rien perdre).
  var CLE_VOIR = 'impact-agenda-voir';
  var voir = $('agenda-voir');
  var appliquerVoir = function (v) {
    Object.keys(cals).forEach(function (k) {
      cals[k] = v === 'tout' || k === v || (v === 'toutes' && (k === 'assos' || k === 'autres'));
    });
  };
  if (voir) {
    var v0 = null;
    try { v0 = window.localStorage.getItem(CLE_VOIR); } catch (e) { /* rien */ }
    voir.value = v0 && voir.querySelector('option[value="' + v0.replace(/[^a-z]/g, '') + '"]') ? v0 : 'tout';
    appliquerVoir(voir.value);
    voir.addEventListener('change', function () {
      try { window.localStorage.setItem(CLE_VOIR, voir.value); } catch (e) { /* rien */ }
      appliquerVoir(voir.value);
      ranger(); dessiner();
    });
  }
  var reglages = $('agenda-reglages');
  var ouvrirReglages = function (oui) {
    reglages.hidden = !oui;
    roue.setAttribute('aria-expanded', oui ? 'true' : 'false');
  };
  roue.addEventListener('click', function () { ouvrirReglages(reglages.hidden); });
  // Lien direct depuis l'accueil guidé de l'appli : réglages ouverts pour coller le lien MyESTP.
  if (window.location.hash === '#agenda-relier') { ouvrirReglages(true); bloc.scrollIntoView({ block: 'start' }); }
  else if (window.location.hash === '#agenda') bloc.scrollIntoView({ block: 'start' });
  // Applis : sur téléphone, ouvrir directement la fiche du store quand il n'y a pas de site web.
  var android = /Android/i.test(navigator.userAgent);
  var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  Array.prototype.forEach.call(bloc.querySelectorAll('.agenda-appli'), function (a) {
    var cible = (android && a.getAttribute('data-android')) || (ios && a.getAttribute('data-ios')) || '';
    if (cible) a.href = cible;
  });

  $('agenda-zone').addEventListener('change', function () {
    try { window.localStorage.setItem('impact-zone', this.value); } catch (e) { /* rien */ }
    ranger(null, null);
    dessiner();
  });

  /* ---------- Dernière version des cours (si MyESTP ne répond pas, on garde l'agenda affiché) ---------- */
  var CLE_COURS = 'impact-agenda-cours';
  var garder = function (d) {
    try {
      var s = lire();
      window.localStorage.setItem(CLE_COURS, JSON.stringify({ u: s && s.user ? s.user.id : '', t: Date.now(), d: d }));
    } catch (e) { /* stockage plein ou refusé : tant pis */ }
  };
  var secours = function (texte) {
    try {
      var s = lire();
      var c = JSON.parse(window.localStorage.getItem(CLE_COURS) || 'null');
      if (c && c.d && c.u === (s && s.user ? s.user.id : '')) {
        var quand = new Date(c.t);
        var jour = fJourLong ? fJourLong.format(quand) : quand.toLocaleDateString();
        return { evenements: c.d.evenements || [], jusqu: c.d.jusqu, erreur: texte + ' ' + txt('cours_du').replace('{date}', jour + ', ' + heure(quand)) };
      }
    } catch (e) { /* rien */ }
    return { erreur: texte };
  };

  /* ---------- Affichage immédiat (vitesse) ----------
     À l'ouverture, l'agenda montre tout de suite la dernière version gardée sur l'appareil (cours + évènements),
     puis se met à jour quand MyESTP et Supabase ont répondu. */
  var CLE_EVTS = 'impact-agenda-evts';
  var moi = function () { var s = lire(); return s && s.user ? s.user.id : ''; };
  var garderEvts = function (liste) {
    try { window.localStorage.setItem(CLE_EVTS, JSON.stringify({ u: moi(), t: Date.now(), d: liste })); } catch (e) { /* stockage plein : tant pis */ }
  };
  var dejaAffiche = false;
  var depuisAppareil = function () {
    if (dejaAffiche) return;
    dejaAffiche = true;
    var u = moi(), ev = null, c = null;
    try {
      var x = JSON.parse(window.localStorage.getItem(CLE_EVTS) || 'null');
      if (x && x.u === u && Date.now() - x.t < 7 * 864e5 && Array.isArray(x.d)) {
        ev = x.d.map(function (e) { return Object.assign({}, e, { debut: new Date(e.debut), fin: new Date(e.fin) }); });
      }
      var y = JSON.parse(window.localStorage.getItem(CLE_COURS) || 'null');
      if (y && y.u === u && y.d) c = y.d;
    } catch (e) { return; }
    var pc = persoAppareil();
    if (pc) { brutPerso = pc; aPerso = true; montrerPerso(); }
    if (!ev && !c) return;
    aLien = !!c;
    limite = c && c.jusqu ? new Date(c.jusqu) : null;
    $('agenda-zone').value = zone();
    ranger((c && c.evenements) || [], ev || []);
    remplirFiltre();
    dessiner();
  };

  /* ---------- Calendrier perso ---------- */
  var CLE_PERSO = 'impact-agenda-perso';
  var formPerso = $('agenda-perso-form'), actuelPerso = $('agenda-perso-actuel'), casePerso = $('agenda-cal-perso');
  var montrerPerso = function () {
    if (formPerso) formPerso.hidden = aPerso;
    if (actuelPerso) actuelPerso.hidden = !aPerso;
    if (casePerso) casePerso.hidden = !aPerso;
  };
  var persoAppareil = function () {
    try {
      var x = JSON.parse(window.localStorage.getItem(CLE_PERSO) || 'null');
      if (x && x.u === moi() && Array.isArray(x.d)) return x.d;
    } catch (e) { /* rien */ }
    return null;
  };
  var chargerPerso = function () {
    if (!formPerso) return;
    api('/rest/v1/agendas_perso?select=url').then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (rows) {
      aPerso = !!(rows && rows.length);
      montrerPerso();
      if (!aPerso) { brutPerso = []; try { window.localStorage.removeItem(CLE_PERSO); } catch (e) { /* rien */ } ranger(null, null); dessiner(); return; }
      $('agenda-perso-url').value = rows[0].url;
      return api('/functions/v1/agenda?source=perso').then(function (r) {
        return r.json().then(function (d) {
          if (!r.ok || !d || !Array.isArray(d.evenements)) throw new Error('perso');
          try { window.localStorage.setItem(CLE_PERSO, JSON.stringify({ u: moi(), t: Date.now(), d: d.evenements })); } catch (e) { /* stockage plein */ }
          ranger(null, null, d.evenements); dessiner();
        });
      }).catch(function () {
        var copie = persoAppareil();
        if (copie) { ranger(null, null, copie); dessiner(); }
        message(ct('perso_erreur'), 'erreur');
      });
    }).catch(function () { /* table pas encore créée (SQL 34) ou hors connexion : on garde la copie */ });
  };
  if (formPerso) {
    formPerso.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var champ = $('agenda-perso-url');
      var url = champ.value.trim().replace(/^webcal:\/\//i, 'https://');
      if (!HOTE_PERSO.test(url) || url.length > 600) { message(ct('perso_invalide'), 'erreur'); champ.focus(); return; }
      var s = lire();
      var b = formPerso.querySelector('button');
      b.disabled = true;
      message(txt('enregistrement'));
      var req = aPerso
        ? api('/rest/v1/agendas_perso?etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ url: url }) })
        : api('/rest/v1/agendas_perso', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ etudiant_id: s.user.id, url: url }) });
      req.then(function (r) {
        b.disabled = false;
        if (!r.ok) { message(txt('erreur_enregistrement'), 'erreur'); return; }
        message(ct('perso_ok'), 'ok');
        cals.perso = true;
        if (voir) { voir.value = 'tout'; appliquerVoir('tout'); }
        chargerPerso();
      }).catch(function () { b.disabled = false; message(txt('erreur_enregistrement'), 'erreur'); });
    });
    $('agenda-perso-changer').addEventListener('click', function () { formPerso.hidden = false; $('agenda-perso-url').focus(); });
    $('agenda-perso-retirer').addEventListener('click', function () {
      var s = lire();
      api('/rest/v1/agendas_perso?etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'DELETE' }).then(function (r) {
        if (!r.ok) { message(txt('erreur_enregistrement'), 'erreur'); return; }
        $('agenda-perso-url').value = '';
        message(ct('perso_retire'), 'ok');
        chargerPerso();
      });
    });
  }

  /* ---------- Chargement ---------- */
  var charger = function () {
    depuisAppareil();
    message('');
    chargerPerso();
    api('/rest/v1/agendas_eleves?select=url').then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (rows) {
      aLien = !!(rows && rows.length);
      relier.hidden = aLien;
      $('agenda-lien-actuel').hidden = !aLien;
      if (aLien) $('agenda-url').value = rows[0].url;
      var cours = aLien
        ? api('/functions/v1/agenda').then(function (r) {
            if (r.status === 404) return { erreur: txt('erreur_bientot') };
            return r.json().then(function (d) {
              if (r.ok) { garder(d); return d; }
              var e = d && d.erreur;
              return secours(e === 'lien_perime' ? txt('erreur_lien_perime') : e === 'ecole' ? txt('erreur_ecole') : txt('erreur_lecture'));
            });
          }).catch(function () { return secours(txt('erreur_ecole')); })
        : Promise.resolve({ evenements: [] });
      return Promise.all([cours, evtsTous()]).then(function (res) {
        limite = res[0].jusqu ? new Date(res[0].jusqu) : null;
        deduireZone(res[0].evenements);
        $('agenda-zone').value = zone();
        ranger(res[0].evenements || [], res[1]);
        garderEvts(res[1]);
        remplirFiltre();
        // Le week-end sans rien de prévu : on montre directement lundi.
        var j = auj.getDay();
        if ((j === 6 || j === 0) && !(parJour[cleJour(auj)] || []).length) choisi = ajoute(auj, j === 6 ? 2 : 1);
        dessiner();
        if (res[0].erreur) message(res[0].erreur, 'erreur');
      });
    }).catch(function () {
      relier.hidden = true;
      evtsTous().then(function (impact) { $('agenda-zone').value = zone(); ranger([], impact); remplirFiltre(); dessiner(); });
    });
  };

  relier.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var champ = $('agenda-url');
    var url = champ.value.trim().replace(/^webcal:\/\//i, 'https://');
    if (!HOTE.test(url)) { message(txt('lien_invalide'), 'erreur'); champ.focus(); return; }
    var s = lire();
    var b = relier.querySelector('button');
    b.disabled = true;
    message(txt('enregistrement'));
    var req = aLien
      ? api('/rest/v1/agendas_eleves?etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ url: url }) })
      : api('/rest/v1/agendas_eleves', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ etudiant_id: s.user.id, url: url }) });
    req.then(function (r) {
      b.disabled = false;
      if (!r.ok) { message(txt('erreur_enregistrement'), 'erreur'); return; }
      message(txt('relie_ok'), 'ok');
      ouvrirReglages(false);
      charger();
    }).catch(function () { b.disabled = false; message(txt('erreur_enregistrement'), 'erreur'); });
  });
  $('agenda-changer').addEventListener('click', function () { relier.hidden = false; $('agenda-url').focus(); });
  $('agenda-retirer').addEventListener('click', function () {
    var s = lire();
    api('/rest/v1/agendas_eleves?etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'DELETE' }).then(function (r) {
      if (!r.ok) { message(txt('erreur_enregistrement'), 'erreur'); return; }
      $('agenda-url').value = '';
      message(txt('retire_ok'), 'ok');
      ouvrirReglages(false);
      charger();
    });
  });

  // Élève connecté seulement (pas les comptes entreprise). La session peut arriver un peu après (lien magique).
  var essais = 0;
  var demarrer = function () {
    var role = '';
    try { role = window.localStorage.getItem('impact-role') || ''; } catch (e) { /* rien */ }
    var verrou = $('agenda-verrou');
    if (lire() && role !== 'entreprise') {
      if (verrou) verrou.hidden = true;
      // Réservé aux élèves ESTP vérifiés (SQL 31). Le serveur ne renvoie rien aux autres ; ici on affiche l'encart.
      var deja = false;
      try { deja = window.localStorage.getItem('impact-eleve') === '1'; } catch (e) { /* rien */ }
      if (deja) { bloc.hidden = false; charger(); }
      api('/rest/v1/rpc/est_eleve', { method: 'POST', body: '{}' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (ok) {
        if (ok === null) return;
        try {
          if (ok === true) window.localStorage.setItem('impact-eleve', '1');
          else ['impact-eleve', 'impact-agenda-cours', 'impact-agenda-evts'].forEach(function (k) { window.localStorage.removeItem(k); });
        } catch (e) { /* rien */ }
        if (ok === true) { if (!deja) { bloc.hidden = false; charger(); } return; }
        bloc.hidden = true;
        if ($('agenda-verrou')) $('agenda-verrou').hidden = false;
      }).catch(function () { /* hors connexion : on garde l'état connu */ });
      return;
    }
    if (role === 'entreprise') return;
    // Page Évènements sans compte : dire que l'agenda existe et comment l'ouvrir.
    if (!essais && verrou && verrou.closest('.evts-agenda')) {
      var bv = verrou.querySelector('[data-verrou-btn]');
      if (bv) bv.textContent = bv.getAttribute('data-connexion');
      verrou.hidden = false;
    }
    if (++essais < 20) window.setTimeout(demarrer, 500);
  };
  demarrer();
  // Une asso suivie ou retirée dans « Mes assos », ou un évènement publié : on recharge.
  document.addEventListener('impact:assos', function () { if (!bloc.hidden) charger(); });
  // Rafraîchit « maintenant » et le prochain cours chaque minute.
  window.setInterval(function () { if (!bloc.hidden && tout.length) { auj = minuit(new Date()); dessinerJournee(); dessinerProchain(); } }, 60000);
})();
