/* Mon agenda : emploi du temps MyESTP + évènements Impact, façon appli calendrier
   (« le fil de ta journée » : bandeau de la semaine, puis tout dans l'ordre des heures, et les prochains évènements à côté). Composant autonome : _includes/agenda-eleve.html.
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
  // Réglages ouverts : le message s'affiche dans leur fenêtre, sinon sous l'agenda.
  var message = function (texte, type) {
    var ici = $('agenda-reglages').open ? $('agenda-msg-r') : msg;
    [msg, $('agenda-msg-r')].forEach(function (m) {
      m.textContent = (m === ici && texte) || '';
      m.hidden = !m.textContent;
      m.classList.toggle('erreur', type === 'erreur');
      m.classList.toggle('ok', type === 'ok');
    });
  };
  var langue = document.documentElement.lang || 'fr';
  var fmt = function (o) { try { return new Intl.DateTimeFormat(langue, o); } catch (e) { return null; } };
  var fHeure = fmt({ hour: '2-digit', minute: '2-digit' });
  var fJourCourt = fmt({ weekday: 'short' });
  var fMois = fmt({ month: 'long', year: 'numeric' });
  var fJourMois = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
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

  // Titres de MyESTP : « CM - Acoustics », « TD Groupe 3 - … », « Eval : CT - Session 1 - … ». Une couleur par genre, partiels en rouge (Timo, 23 déc.).
  var sansAccent = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
  var EVAL = /\b(exams?|examens?|evals?|evaluations?|partiels?|ds|controles?|soutenances?|rattrapages?|qcm|midterm|assessment|jury)\b/;
  var decouper = function (brut) {
    var t = String(brut || '').trim(), n = sansAccent(t), m = /^(cm|td|tp|projet|eval)\b/.exec(n);
    if (/^(vacances|conges|ferie|jour ferie)\b/.test(n)) return { genre: 'libre', titre: t, tag: '', groupe: '' };
    var genre = m && m[1].length === 2 ? m[1] : '';
    // « CM - Contrôle qualité » est un cours : après CM, TD ou TP, seuls « examen » et « partiel » comptent.
    var ev = genre ? /\b(examens?|partiels?)\b/.test(n) : EVAL.test(n);
    var r = { genre: ev ? 'eval' : genre || 'cours', titre: t, tag: ev ? txt(/\b(ct|partiels?|exams?|examens?)\b/.test(n) ? 'partiel' : 'evaluation') : genre.toUpperCase(), groupe: '' };
    var parts = t.split(/\s+-\s+/);
    if (!m || parts.length < 2) return r;
    var debut = parts.shift();
    if (m[1] === 'eval') { if (parts.length > 1 && /^session\b/i.test(parts[0])) r.groupe = parts.shift(); }
    else r.groupe = debut.slice(m[1].length).trim();
    if (m[1] === 'projet' && !ev) r.tag = debut.slice(0, 6);
    r.titre = parts.join(' - ');
    return r;
  };
  var estEval = function (x) { return !!x && x.genre === 'eval'; };
  // La même couleur partout : cartes, grille, mois, points de la semaine.
  var type = function (x) {
    return 'ag-' + (x.perso ? 'perso' : x.impact || x.entreprise ? 'forum' : x.alumni ? 'alumni' : x.asso ? 'asso' : x.genre || 'cours');
  };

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
  var aPerso = false, brutPerso = [], avecMiens = false;
  var limite = null;
  var brutCours = [], brutImpact = [], brutMiens = [];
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
          lien: page + '#evt-' + e.id
        };
      }).filter(Boolean);
    });
  };

  // De 00:00 à 23:59 : l'heure n'est pas encore connue, l'évènement est posé sur la journée.
  var sansHeure = function (d, f) { return d.getHours() + d.getMinutes() === 0 && f - d >= 828e5 && f - d <= 864e5; };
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
        .catch(function () { return api('/rest/v1/assos?select=id,nom').then(json); }),
      // Évènements inter-assos (SQL 56) : les assos partenaires qui ont accepté.
      api('/rest/v1/assos_evenements_partenaires?select=evenement_id,asso_id,role,assos_evenements!inner(fin)&statut=eq.accepte&assos_evenements.fin=gte.' + depuis + '&limit=1000').then(json).catch(function () { return []; })
    ]).then(function (res) {
      var suivies = {}, assos = {}, avec = {};
      (res[3] || []).forEach(function (x) { (avec[x.evenement_id] = avec[x.evenement_id] || []).push(x); });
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
        var avecE = (avec[e.id] || []).filter(function (x) { return assos[x.asso_id]; }).map(function (x) { return { id: x.asso_id, nom: assos[x.asso_id].nom, role: x.role || '' }; });
        return {
          avec: avecE,
          debut: d, fin: f, journee: sansHeure(d, f), asso: true, suivie: !!suivies[e.asso_id] || e.visibilite === 'membres' || avecE.some(function (x) { return suivies[x.id]; }), membres: e.visibilite === 'membres', assoId: e.asso_id, assoNom: a.nom || '',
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

  // Calendriers affichés : tous, sauf ceux que l'élève a cachés (puces en haut de l'agenda).
  var cals = { cours: true, secteur: true, forums: true, assos: true, autres: true, alumni: true, sport: true, perso: true };
  var CLE_FILTRE = 'impact-agenda-asso';
  var filtreAsso = '';
  try { filtreAsso = window.localStorage.getItem(CLE_FILTRE) || ''; } catch (e) { /* rien */ }
  // L'asso qui organise, puis ses partenaires.
  var assosDe = function (x) { return [x.assoId].concat((x.avec || []).map(function (a) { return a.id; })); };
  var montre = function (x) {
    if (x.perso) return cals.perso;
    if (x.alumni) return cals.alumni;
    if (x.sport) return cals.sport;
    if (x.forum || x.entreprise) return cals.forums;
    if (x.asso && filtreAsso && assosDe(x).indexOf(filtreAsso) < 0) return false;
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
    brutImpact.forEach(function (x) { if (x.asso && x.assoId && x.fin > maintenant && !x.annule) assosDe(x).forEach(function (i) { aVenir[i] = (aVenir[i] || 0) + 1; }); });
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
    bloc2.closest('.agenda-reglage').hidden = bloc2.hidden = !listeAssos.length;
    bloc.classList.toggle('agenda-filtre-actif', !!filtreAsso);
    // Une seule asso choisie : la puce porte son nom.
    var pa = bloc.querySelector('[data-voir="assos"]');
    if (!pa.hasAttribute('data-nom')) pa.setAttribute('data-nom', pa.textContent);
    pa.textContent = choisie ? choisie.nom : pa.getAttribute('data-nom');
    if (panneauAsso && !panneauAsso.hidden) listerAssos();
  };
  var surPlusieursJours = function (x) { return !!x.asso && !x.journee && x.fin - x.debut > 864e5; };
  // « jusqu'à 23:00 », ou « jusqu'au mar. 2 févr. » pour un évènement sur plusieurs jours.
  var finTxt = function (x) { return surPlusieursJours(x) && fJourMois ? txt('jusquau').replace('%d', fJourMois.format(x.fin)) : txt('jusqua').replace('%h', heure(x.fin)); };
  // Ses propres évènements ; « chaque semaine » : répété jusqu'à la fin de l'agenda.
  var repeter = function (m, fin) {
    var d = new Date(m.debut), f = new Date(m.fin), out = [];
    for (var n = 0; n < 60; n++) {
      var a = ajoute(d, 7 * n), b = ajoute(f, 7 * n);
      if (n && a >= fin) break;
      if (b >= debutSemaine) out.push({ debut: a, fin: b, journee: !!m.journee, titre: m.titre, lieu: m.lieu || '', perso: true, mien: m });
      if (!m.hebdo) break;
    }
    return out;
  };
  var ranger = function (cours, impact, perso) {
    if (cours) brutCours = cours;
    if (impact) brutImpact = impact;
    if (perso) brutPerso = perso;
    var fin = limite || ajoute(debutSemaine, 7 * 20);
    tout = brutCours.map(function (c) {
      return Object.assign({ debut: new Date(c.debut), fin: new Date(c.fin), journee: c.journee, lieu: c.lieu }, decouper(c.titre));
    }).concat(brutPerso.map(function (c) {
      return { debut: new Date(c.debut), fin: new Date(c.fin), journee: c.journee, titre: c.titre, lieu: c.lieu, perso: true };
    })).concat(brutMiens.reduce(function (l, m) { return l.concat(repeter(m, fin)); }, [])).concat(brutImpact.filter(function (e) { return e.debut >= debutSemaine && e.debut < fin && garderLieu(e); }));
    tout = tout.filter(montre);
    // Une asso choisie : tous ses évènements en grand, même sans la suivre.
    if (filtreAsso) tout = tout.map(function (x) { return x.suivie || !x.asso ? x : Object.assign({}, x, { suivie: true }); });
    tout.sort(function (a, b) { return (b.journee ? 1 : 0) - (a.journee ? 1 : 0) || a.debut - b.debut; });
    parJour = {};
    var poser = function (d, x) { var k = cleJour(d); (parJour[k] = parJour[k] || []).push(x); };
    // Évènement d'asso sur plusieurs jours (voyage) : en entier le premier jour, puis « Journée » les jours suivants.
    tout.forEach(function (x) {
      if (!surPlusieursJours(x)) return;
      var suite = Object.assign({}, x, { journee: true });
      for (var j = ajoute(new Date(x.debut.getFullYear(), x.debut.getMonth(), x.debut.getDate()), 1), n = 0; j < x.fin && n < 30; j = ajoute(j, 1), n++) poser(j, suite);
    });
    tout.forEach(function (x) { poser(x.debut, x); });
  };

  /* ---------- Affichage ---------- */
  var vues = Array.prototype.slice.call(bloc.querySelectorAll('.agenda-vues [data-vue]'));
  var semaineAffichee = function () { return lundi(choisi); };

  var dessinerSemaine = function () {
    var barre = $('agenda-semaine');
    vider(barre);
    var l = semaineAffichee();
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
        var items = (parJour[k] || []).filter(function (x) { return !x.annule; });
        ['ag-eval', 'ag-cm', 'ag-td', 'ag-tp', 'ag-cours', 'ag-asso', 'ag-alumni', 'ag-forum', 'ag-perso'].forEach(function (t) {
          if (items.some(function (x) { return type(x) === t; })) points.appendChild(el('span', 'agenda-point ' + t));
        });
        b.appendChild(points);
        b.addEventListener('click', function () {
          choisi = d;
          dessiner();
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

  // Vue : « jour » (le fil de la journée), « semaine » (grille horaire) ou « mois ». Le choix jour ou semaine est gardé (Timo, 23 déc.).
  var CLE_VUE = 'impact-agenda-vue';
  var vue = 'jour';
  try { if (window.localStorage.getItem(CLE_VUE) === 'semaine') vue = 'semaine'; } catch (e) { /* rien */ }
  var base = vue;
  var debutMois = function (d) { return new Date(d.getFullYear(), d.getMonth(), 1); };
  var allerA = function (d) { choisi = d < debutSemaine ? debutSemaine : d; vue = 'jour'; dessiner(); };

  // Titre cliquable d'un évènement : fiche (assos, Alumni, entreprises) ou page Évènements (salons, forums).
  var titreDe = function (x, cls) {
    if (x.mien) { var p = el('button', cls + ' aj-btn', x.titre); p.type = 'button'; p.addEventListener('click', function (ev) { ev.stopPropagation(); ouvrirAjout(x); }); return p; }
    if (x.impact && x.lien) { var a = el('a', cls, x.titre); a.href = x.lien; return a; }
    if (x.asso) { var b = el('button', cls + ' aj-btn', x.titre); b.type = 'button'; b.addEventListener('click', function () { fiche(x); }); return b; }
    return el('span', cls, x.titre);
  };
  // Qui organise : la première information d'un évènement d'asso, d'entreprise ou d'Alumni (Timo, 23 déc.).
  var orgaDe = function (x) { return x.asso ? [x.assoNom].concat((x.avec || []).map(function (a) { return a.nom; })).filter(Boolean).join(' × ') : ''; };
  var ligneOrga = function (x) {
    var nom = orgaDe(x);
    if (!nom) return null;
    var p = el('p', 'aj-o');
    if (x.assoId && !x.sport) {
      var lg = el('span', 'agenda-asso-logo');
      lg.setAttribute('aria-hidden', 'true');
      pastille(lg, listeAssos.filter(function (a) { return a.id === x.assoId; })[0] || { id: x.assoId, nom: x.assoNom });
      p.appendChild(lg);
    }
    p.appendChild(el('span', '', nom));
    return p;
  };
  var billetDe = function (x, zoneB) {
    var B = window.ImpactBillets;
    if (B && x.evtId && B.boutons({ id: x.evtId, titre: x.titre, debut: x.debut, lieu: x.lieu, places: x.places, prix: x.prix, lien: x.lienEvt, asso_nom: x.assoNom }, zoneB)) return true;
    return false;
  };

  /* ---------- Plan du campus (_includes/plan-campus.html) ----------
     Salles de MyESTP : « CA-Laplace 25 » (CA = Cachan). Évènements : le bâtiment cité avec « amphi », « salle », « ESTP »… */
  var plan = $('plan-campus');
  var bats = plan ? Array.prototype.map.call(plan.querySelectorAll('[data-bat]'), function (g) { return { g: g, noms: g.getAttribute('data-noms').split(',') }; }) : [];
  var batimentDe = function (x) {
    var l = norm(x.lieu);
    if (!l || (x.perso && !x.mien) || x.alumni) return null;
    var evt = x.asso || x.impact || x.mien;
    // « Belgrand 03 » suffit pour une asso ; une adresse ou une autre ville (« 12 rue Colbert, Lyon ») ne montre pas le plan, sauf si l'école est citée.
    if (evt ? !/\b(estp|cachan)\b/.test(l) && (/\d{5}|\b(rue|avenue|av|boulevard|bd|place|quai|allee|impasse|cours|paris|troyes|dijon|orleans|aix)\b/.test(l) || zoneDuLieu(x.lieu)) : !/(^|[\s;,])ca-/.test(l)) return null;
    return bats.filter(function (b) { return b.noms.some(function (n) { return new RegExp('(^|[^a-z])' + n + '([^a-z]|$)').test(l); }); })[0] || null;
  };
  var sansCampus = function (l) { return String(l || '').replace(/(^|[\s;,])CA-/g, '$1'); };
  var ouvrirPlan = function (x, b) {
    bats.forEach(function (o) { o.g.classList.toggle('actif', o === b); });
    var px = +b.g.getAttribute('data-x'), py = +b.g.getAttribute('data-y');
    $('plan-epingle').setAttribute('transform', 'translate(' + px + ' ' + (py - 14) + ')');
    $('plan-t').textContent = sansCampus(x.lieu);
    if (plan.showModal) plan.showModal(); else plan.setAttribute('open', '');
    var z = $('plan-zone'), svg = z.querySelector('svg'), vb = svg.viewBox.baseVal;
    z.scrollLeft = (px - vb.x) / vb.width * svg.clientWidth - z.clientWidth / 2;
    z.scrollTop = (py - vb.y) / vb.height * svg.clientHeight - z.clientHeight / 2;
  };
  var boutonPlan = function (x) {
    var b = batimentDe(x);
    if (!b) return null;
    var n = el('button', 'aj-plan');
    n.type = 'button';
    n.setAttribute('aria-label', txt('plan') + ' : ' + x.lieu);
    n.title = txt('plan');
    n.addEventListener('click', function (ev) { ev.stopPropagation(); ouvrirPlan(x, b); });
    return n;
  };
  if (plan) {
    $('plan-x').addEventListener('click', function () { plan.close(); });
    plan.addEventListener('click', function (ev) { if (ev.target === plan) plan.close(); });
  }

  /* ---------- Le fil de la journée ---------- */
  var ligne = function (x, maintenant, suivant) {
    var petit = x.asso && !x.suivie;
    var li = el('li', 'aj-l' + (petit ? ' aj-petit' : ''));
    var fini = !x.journee && x.fin <= maintenant, encours = !x.journee && x.debut <= maintenant && x.fin > maintenant;
    if (fini) li.classList.add('aj-fini');
    if (x.annule) li.classList.add('aj-annule');
    li.appendChild(el('span', x.journee ? 'aj-h aj-h-j' : 'aj-h', x.journee ? txt('journee') : heure(x.debut)));
    var c = el('div', 'aj-c ' + type(x));
    if (!petit && !x.journee) c.style.minHeight = Math.max(52, Math.min(96, Math.round((x.fin - x.debut) / 60000 * 0.5))) + 'px';
    var o = ligneOrga(x);
    if (o) c.appendChild(o);
    var t = el('p', 'aj-t');
    if (x.tag) t.appendChild(el('span', 'aj-tag', x.tag));
    t.appendChild(titreDe(x, 'aj-titre'));
    etiquettes(x, t);
    c.appendChild(t);
    var sous = [x.groupe, sansCampus(x.lieu), x.journee ? '' : finTxt(x)].filter(Boolean).join(' · ');
    var s = el('p', 'aj-s', sous);
    var bp = boutonPlan(x);
    if (bp) { c.classList.add('aj-avec-plan'); c.appendChild(bp); }
    if (x.membres) s.appendChild(el('span', 'aj-membres', txt('membres')));
    c.appendChild(s);
    if (encours) c.appendChild(el('p', 'aj-q', txt('maintenant')));
    else if (x === suivant) {
      var min = Math.round((x.debut - maintenant) / 60000);
      if (min <= 90) c.appendChild(el('p', 'aj-q', txt('dans_min').replace('%n', Math.max(1, min))));
    }
    if (x.vais) c.appendChild(el('p', 'aj-q', txt('jy_vais')));
    if (x.asso && !petit && !fini && !x.annule) {
      var z = el('p', 'aj-a');
      if (!billetDe(x, z) && x.lien) { var a = el('a', 'btn primary small', txt('inscrire')); a.href = x.lien; a.target = '_blank'; a.rel = 'noopener'; z.appendChild(a); }
      if (z.firstChild) c.appendChild(z);
    }
    li.appendChild(c);
    return li;
  };

  var dessinerFil = function (maintenant) {
    var liste = $('agenda-liste');
    vider(liste);
    var items = parJour[cleJour(choisi)] || [];
    var estAuj = cleJour(choisi) === cleJour(maintenant);
    var suivant = estAuj ? items.filter(function (x) { return !x.journee && !x.annule && x.debut > maintenant; })[0] : null;
    var trait = function () {
      var li = el('li', 'aj-l aj-trait');
      li.appendChild(el('span', 'aj-h', heure(maintenant)));
      var b = el('span', 'aj-barre');
      b.setAttribute('role', 'img');
      b.setAttribute('aria-label', txt('maintenant'));
      li.appendChild(b);
      liste.appendChild(li);
    };
    var minutes = items.filter(function (x) { return !x.journee; });
    var pose = !estAuj || !minutes.length || minutes.some(function (x) { return x.debut <= maintenant && x.fin > maintenant; });
    items.forEach(function (x) {
      if (!pose && !x.journee && x.debut > maintenant) { trait(); pose = true; }
      liste.appendChild(ligne(x, maintenant, suivant));
    });
    if (!pose) trait();
    liste.hidden = !items.length;
  };

  // Une phrase courte sous la date : « 2 cours et 1 évènement ». Journée finie ou vide : le premier cours de demain.
  var phrase = function (maintenant) {
    var items = (parJour[cleJour(choisi)] || []).filter(function (x) { return !x.annule; });
    var n = { cours: 0, exam: 0, evt: 0 };
    items.forEach(function (x) { if (x.genre !== 'libre') n[estEval(x) ? 'exam' : x.asso || x.impact || x.perso ? 'evt' : 'cours']++; });
    var parts = ['exam', 'cours', 'evt'].filter(function (k) { return n[k]; }).map(function (k) { return txt((n[k] > 1 ? 'n_' : 'un_') + k).replace('%n', n[k]); });
    var fin = parts.pop();
    var p = fin ? (parts.length ? parts.join(', ') + ' ' + txt('et') + ' ' + fin : fin) + '.' : txt('rien');
    if (cleJour(choisi) === cleJour(maintenant) && !items.some(function (x) { return !x.journee && x.fin > maintenant; })) {
      var d = (parJour[cleJour(ajoute(choisi, 1))] || []).filter(function (x) { return !x.journee && !x.asso && !x.impact && !x.perso && x.genre !== 'libre'; })[0];
      if (d) p += ' ' + txt('demain_a').replace('%h', heure(d.debut)) + '.';
    }
    return p;
  };

  // « À venir » : les prochains évènements et évaluations, pas les cours ni les entraînements de la semaine.
  var dessinerSuite = function (maintenant) {
    var ul = $('agenda-suite-l'), apres = ajoute(minuit(choisi), 1);
    vider(ul);
    var l = tout.filter(function (x) {
      return !x.annule && x.debut >= apres && x.fin > maintenant && (estEval(x) || x.impact || (x.mien && !x.mien.hebdo) || (x.asso && !(x.sport && x.titre === txt('entrainement'))));
    });
    var forts = l.filter(function (x) { return !x.asso || x.suivie; });
    if (forts.length < 5) forts = forts.concat(l.filter(function (x) { return x.asso && !x.suivie; }).sort(function (a, b) { return a.debut - b.debut; }).slice(0, 5 - forts.length));
    forts.sort(function (a, b) { return a.debut - b.debut; }).slice(0, 5).forEach(function (x) {
      var li = el('li', 'aj-c aj-suite-c ' + type(x));
      var o = ligneOrga(x);
      if (o) li.appendChild(o);
      var libre = !x.asso && !x.impact && !x.mien;
      var t = libre ? el('button', 'aj-titre aj-btn', (x.tag ? x.tag + ' · ' : '') + x.titre) : titreDe(x, 'aj-titre');
      if (libre) { t.type = 'button'; t.addEventListener('click', function () { allerA(minuit(x.debut)); }); }
      li.appendChild(t);
      li.appendChild(el('span', 'aj-s', [(fJourMois ? fJourMois.format(x.debut) : '') + (x.journee ? '' : ', ' + heure(x.debut)), sansCampus(x.lieu)].filter(Boolean).join(' · ')));
      var bp = boutonPlan(x);
      if (bp) { li.classList.add('aj-avec-plan'); li.appendChild(bp); }
      ul.appendChild(li);
    });
    $('agenda-suite').hidden = !ul.firstChild;
  };

  // « Nouveau » (publié il y a moins de 3 jours) et « Annulé ».
  var etiquettes = function (x, parent) {
    if (!x.annule && !x.nouveau) return;
    var t = el('span', 'agenda-etiq' + (x.annule ? ' agenda-etiq-annule' : ' agenda-etiq-nouveau'), txt(x.annule ? 'annule' : 'nouveau'));
    parent.appendChild(t);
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
        var evs = items.filter(function (x) { return x.asso || x.impact || x.perso || estEval(x); });
        var nCours = items.filter(function (x) { return evs.indexOf(x) < 0 && x.genre !== 'libre'; }).length;
        n += evs.length;
        var ul = el('span', 'agenda-g-evts');
        evs.slice(0, 3).forEach(function (x) {
          var e = el('span', 'agenda-g-evt ' + type(x) + (x.asso && !x.suivie ? ' agenda-g-autre' : ''));
          if (x.annule) e.classList.add('agenda-annule');
          e.appendChild(el('span', 'agenda-g-h', x.journee ? '' : heure(x.debut)));
          var qui = orgaDe(x) || x.tag;
          if (qui) e.appendChild(el('b', 'agenda-g-o', qui));
          e.appendChild(el('span', 'agenda-g-t', x.titre));
          ul.appendChild(e);
        });
        if (evs.length > 3) ul.appendChild(el('span', 'agenda-g-plus', txt('plus').replace('%n', evs.length - 3)));
        c.appendChild(ul);
        if (nCours) c.appendChild(el('span', 'agenda-g-cours', String(nCours)));
        c.addEventListener('click', function () { allerA(d); });
        corps.appendChild(c);
      })(d);
    }
    // Le mois tient dans l'écran (page Évènements).
    var place = placeSous(grille, 28);
    if (place) corps.style.setProperty('--case', Math.max(58, Math.min(130, Math.floor(place / Math.ceil(corps.children.length / 7)) - 4)) + 'px');
    grille.appendChild(corps);
    return n;
  };

  // Hauteur libre sous un élément jusqu'au bas de l'écran, page en haut (0 hors de la page Évènements).
  var placeSous = function (n, entete) {
    if (!bloc.closest('.evts-agenda')) return 0;
    var bas = document.documentElement.classList.contains('en-appli') ? 96 : 30;
    return Math.max(1, window.innerHeight - (n.getBoundingClientRect().top + window.scrollY) - entete - bas);
  };

  /* ---------- La semaine en grille : une colonne par jour, 3 jours à la fois quand la place manque ---------- */
  var etroit = function () { return bloc.clientWidth < 640; };
  var joursGrille = function () {
    var j = [], i;
    if (etroit()) { for (i = 0; i < 3; i++) j.push(ajoute(choisi, i)); return j; }
    var l = semaineAffichee();
    for (i = 0; i < 7; i++) { var d = ajoute(l, i); if (i < 5 || (parJour[cleJour(d)] || []).length) j.push(d); }
    return j;
  };
  var titreGrille = function (j) {
    var a = j[0], b = j[j.length - 1], f = fmt({ day: 'numeric', month: 'long' });
    try { return f.formatRange(a, b); } catch (e) { return f ? f.format(a) + ' – ' + f.format(b) : ''; }
  };
  var minutesDe = function (d, jour) { return Math.max(0, Math.min(1440, (d - jour) / 60000)); };
  // Évènements au même moment : côte à côte. Au-delà de la place disponible, un « +n » ouvre la journée.
  var couloirs = function (items, max) {
    var paquets = [], cur = null;
    items.slice().sort(function (a, b) { return a.debut - b.debut; }).forEach(function (x) {
      if (!cur || x.debut >= cur.fin) { cur = { items: [], fin: x.fin }; paquets.push(cur); }
      cur.items.push(x); if (x.fin > cur.fin) cur.fin = x.fin;
    });
    paquets.forEach(function (p) {
      p.voies = []; p.places = []; p.reste = 0;
      // Ses cours et ses assos passent avant les évènements des assos qu'on ne suit pas.
      p.items.sort(function (a, b) { return (a.asso && !a.suivie ? 1 : 0) - (b.asso && !b.suivie ? 1 : 0) || a.debut - b.debut; }).forEach(function (x) {
        for (var v = 0; v < max; v++) {
          var libre = !(p.voies[v] || []).some(function (y) { return y.debut < x.fin && y.fin > x.debut; });
          if (libre) { (p.voies[v] = p.voies[v] || []).push(x); p.places.push({ x: x, v: v }); return; }
        }
        p.reste++;
      });
    });
    return paquets;
  };
  var dessinerGrille = function (grille, maintenant) {
    var jours = joursGrille(), petit = etroit(), PX = petit ? 50 : 54, h0 = 8, h1 = 18;
    var minutes = {};
    jours.forEach(function (j) {
      minutes[cleJour(j)] = (parJour[cleJour(j)] || []).filter(function (x) { return !x.journee; });
      minutes[cleJour(j)].forEach(function (x) { h0 = Math.min(h0, Math.floor(minutesDe(x.debut, j) / 60)); h1 = Math.max(h1, Math.ceil(minutesDe(x.fin, j) / 60)); });
    });
    // Toute la journée tient dans l'écran : la hauteur d'une heure s'adapte.
    var bandeaux = Math.max.apply(null, jours.map(function (j) { return Math.min(3, (parJour[cleJour(j)] || []).filter(function (x) { return x.journee; }).length); }));
    var place = placeSous(grille, 46 + (bandeaux ? bandeaux * 26 + 6 : 0));
    if (place) PX = Math.max(petit ? 30 : 27, Math.min(64, Math.floor(place / (h1 - h0))));
    var g = el('div', 'ae');
    g.style.setProperty('--n', jours.length);
    g.style.setProperty('--h', PX + 'px');
    g.appendChild(el('span', 'ae-coin'));
    jours.forEach(function (j) {
      var t = el('button', 'ae-tete', cap((petit ? fJourCourt : fmt({ weekday: 'long' })).format(j)).replace('.', '') + ' ' + j.getDate());
      t.type = 'button';
      if (cleJour(j) === cleJour(auj)) t.classList.add('ae-auj');
      t.setAttribute('aria-label', cap(fJourLong ? fJourLong.format(j) : cleJour(j)));
      t.addEventListener('click', function () { allerA(j); });
      g.appendChild(t);
    });
    if (jours.some(function (j) { return (parJour[cleJour(j)] || []).some(function (x) { return x.journee; }); })) {
      g.appendChild(el('span', 'ae-coin'));
      jours.forEach(function (j) {
        var c = el('div', 'ae-journee'), l = (parJour[cleJour(j)] || []).filter(function (x) { return x.journee; });
        l.slice(0, 2).forEach(function (x) { var t = titreDe(x, 'ae-jt ' + type(x)); t.title = x.titre; if (orgaDe(x)) t.insertBefore(el('b', 'ae-jo', orgaDe(x)), t.firstChild); c.appendChild(t); });
        if (l.length > 2) { var p = el('button', 'ae-plus', txt('plus').replace('%n', l.length - 2)); p.type = 'button'; p.addEventListener('click', function () { allerA(j); }); c.appendChild(p); }
        g.appendChild(c);
      });
    }
    var heures = el('div', 'ae-heures'), h, cartes = [];
    heures.style.height = (h1 - h0) * PX + 'px';
    for (h = h0; h < h1; h++) { var e = el('span', '', h + ' h'); e.style.top = (h - h0) * PX + 'px'; heures.appendChild(e); }
    g.appendChild(heures);
    jours.forEach(function (j) {
      var col = el('div', 'ae-col');
      // Toucher un créneau vide : y ajouter quelque chose à soi.
      if (avecMiens) col.addEventListener('click', function (ev) {
        if (ev.target !== col) return;
        var h = Math.max(0, Math.min(23, h0 + Math.floor((ev.clientY - col.getBoundingClientRect().top) / PX)));
        ouvrirAjout(null, j, h);
      });
      col.style.height = (h1 - h0) * PX + 'px';
      couloirs(minutes[cleJour(j)], petit ? 1 : 3).forEach(function (p) {
        var n = p.voies.length;
        p.places.forEach(function (o) {
          var x = o.x, a = minutesDe(x.debut, j), b = minutesDe(x.fin, j), haut = Math.max(24, (b - a) / 60 * PX - 3);
          var c = el('div', 'ae-c ' + type(x) + (x.asso && !x.suivie ? ' ae-autre' : '') + (x.annule ? ' aj-annule' : '') + (x.fin <= maintenant ? ' aj-fini' : ''));
          c.style.top = (a / 60 - h0) * PX + 'px'; c.style.height = haut + 'px';
          c.style.left = 'calc(' + (o.v * 100 / n) + '% + ' + (o.v ? 2 : 0) + 'px)'; c.style.width = 'calc(' + (100 / n) + '% - ' + (n > 1 ? 2 : 0) + 'px)';
          c.title = (orgaDe(x) || x.tag ? (orgaDe(x) || x.tag) + ' · ' : '') + x.titre + ' · ' + heure(x.debut) + ' – ' + heure(x.fin) + (x.lieu ? ' · ' + x.lieu : '');
          var qui = orgaDe(x) || x.tag;
          if (qui) c.appendChild(el('span', 'ae-k' + (haut < 40 ? ' ae-k-court' : ''), qui));
          var ti = titreDe(x, 'aj-titre'), avecLieu = haut > 58 && x.lieu;
          // Le titre s'arrête à une ligne entière, jamais au milieu des lettres.
          ti.style.setProperty('-webkit-line-clamp', String(Math.max(1, Math.floor((haut - 9 - (qui && haut >= 40 ? 15 : 0) - (avecLieu ? 16 : 0)) / 17))));
          c.appendChild(ti);
          if (avecLieu) c.appendChild(el('span', 'ae-lieu', sansCampus(x.lieu)));
          var bp = haut > 74 && (n === 1 || (n === 2 && !petit)) ? boutonPlan(x) : null;
          if (bp) { c.classList.add('ae-avec-plan'); c.appendChild(bp); }
          c.addEventListener('click', function (ev) { if (!ev.target.closest('a, button')) details(x); });
          cartes.push({ c: c, x: x });
          col.appendChild(c);
        });
        if (p.reste) {
          var r = el('button', 'ae-plus ae-plus-c', txt('plus').replace('%n', p.reste));
          r.type = 'button';
          r.style.top = (minutesDe(p.fin, j) / 60 - h0) * PX - 24 + 'px';
          r.addEventListener('click', function () { allerA(j); });
          col.appendChild(r);
        }
      });
      var m = minutesDe(maintenant, j) / 60;
      if (cleJour(j) === cleJour(maintenant) && m >= h0 && m <= h1) { var t = el('span', 'ae-trait'); t.style.top = (m - h0) * PX + 'px'; col.appendChild(t); }
      g.appendChild(col);
    });
    grille.appendChild(g);
    // Texte coupé : un petit chevron ouvre toutes les informations (Timo, 23 déc.).
    cartes.filter(function (o) {
      return Array.prototype.some.call(o.c.children, function (n) { return !n.classList.contains('aj-plan') && (n.scrollHeight > n.clientHeight + 2 || n.scrollWidth > n.clientWidth + 1); }) || o.c.scrollHeight > o.c.clientHeight + 2;
    }).forEach(function (o) {
      var b = el('button', 'ae-chevron');
      b.type = 'button';
      b.setAttribute('aria-label', txt('details') + ' : ' + o.x.titre);
      b.title = txt('details');
      b.addEventListener('click', function (ev) { ev.stopPropagation(); details(o.x); });
      o.c.appendChild(b);
    });
  };

  var dessinerJournee = function () {
    var maintenant = new Date(), mois = vue === 'mois', sem = vue === 'semaine', grille = $('agenda-grille');
    grille.hidden = !mois && !sem;
    $('agenda-semaine').hidden = mois || sem;
    $('agenda-mois').hidden = !mois && !sem;
    bloc.classList.toggle('agenda-en-mois', mois || sem);
    if (mois || sem) {
      vider(grille);
      if (sem) dessinerGrille(grille, maintenant); else dessinerMois(grille);
      $('agenda-liste').hidden = true;
      $('agenda-suite').hidden = true;
      $('t-agenda').textContent = bloc.getAttribute('data-titre');
      $('agenda-phrase').textContent = '';
    } else {
      dessinerFil(maintenant);
      dessinerSuite(maintenant);
      $('t-agenda').textContent = cap(fJourLong ? fJourLong.format(choisi) : cleJour(choisi));
      $('agenda-phrase').textContent = phrase(maintenant);
    }
    $('agenda-auj').hidden = sem ? joursGrille().some(function (j) { return cleJour(j) === cleJour(auj); }) : mois ? debutMois(choisi) <= auj && cleJour(debutMois(choisi)) === cleJour(debutMois(auj)) : cleJour(choisi) === cleJour(auj);
    vues.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-vue') === vue ? 'true' : 'false'); });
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
    var qui = x.asso ? x.assoNom : [x.tag, x.groupe].filter(Boolean).join(' · ');
    if (qui) boite.appendChild(el('p', 'agenda-fiche-a', qui));
    boite.appendChild(el('h3', 'agenda-fiche-t', x.titre));
    boite.appendChild(el('p', 'agenda-fiche-q', cap(fJourLong ? fJourLong.format(x.debut) : '') + (x.journee && x.fin - x.debut <= 864e5 ? '' : ' · ' + heure(x.debut) + ' – ' + (x.fin - x.debut > 864e5 && fJourMois ? fJourMois.format(x.fin) + ' ' : '') + heure(x.fin)) + (x.lieu ? ' · ' + sansCampus(x.lieu) : '')));
    var bp = boutonPlan(x);
    if (bp) boite.lastChild.appendChild(bp);
    var base = (({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)] || '') + '/assos/fiche/';
    // Assos partenaires : « Avec Gourmet (Banquet), Classik (Concert) », chaque nom ouvre la page de l'asso.
    if (x.avec && x.avec.length) {
      var pa = el('p', 'agenda-fiche-q', txt('avec') + ' ');
      x.avec.forEach(function (y, i) {
        if (i) pa.appendChild(document.createTextNode(', '));
        var k = el('a', '', y.nom); k.href = base + '?id=' + encodeURIComponent(y.id); pa.appendChild(k);
        if (y.role) pa.appendChild(document.createTextNode(' (' + y.role + ')'));
      });
      boite.appendChild(pa);
    }
    if (x.annule) boite.appendChild(el('p', 'agenda-fiche-annule', txt('annule')));
    if (x.description) boite.appendChild(el('p', 'agenda-fiche-d', x.description));
    var actions = el('p', 'agenda-fiche-actions');
    // Billetterie des assos (assets/js/billets.js) : billet QR gratuit ou lien HelloAsso ; sinon le lien d'inscription.
    var B = window.ImpactBillets;
    var billet = x.annule || (B && x.evtId && B.boutons({ id: x.evtId, titre: x.titre, debut: x.debut, lieu: x.lieu, places: x.places, prix: x.prix, lien: x.lienEvt, asso_nom: x.assoNom }, actions));
    if (!billet && x.lien && !x.impact) { var a = el('a', 'btn primary small pi pi-billet', txt('inscrire')); a.href = x.lien; a.target = '_blank'; a.rel = 'noopener'; actions.appendChild(a); }
    if (base && x.assoId) { var v = el('a', 'btn small pi pi-oeil', txt('voir_asso')); v.href = base + '?id=' + encodeURIComponent(x.assoId); actions.appendChild(v); }
    if (x.entreprise && /^[a-z0-9-]{1,120}$/.test(x.entreprise)) { var w = el('a', 'btn small pi pi-oeil', txt('voir_page')); var fi = ({ fr: '', en: '/en', it: '/it', de: '/de' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)]; if (fi === undefined) fi = '/en'; w.href = fi + '/entreprises/' + x.entreprise.replace(/[^a-z0-9-]/g, '') + '/'; actions.appendChild(w); }
    // Ajouter CET évènement à son calendrier perso (un par un, jamais d'export groupé).
    if (x.impact && x.lien) { var vi = el('a', 'btn small pi pi-oeil', txt('voir_page')); vi.href = x.lien; actions.appendChild(vi); }
    if ((x.asso || x.impact) && !x.annule && B && B.calendrier) B.calendrier({ id: x.evtId || x.id, titre: x.titre, debut: x.debut, fin: x.fin, lieu: x.lieu, description: x.description, asso_nom: x.assoNom }, actions);
    boite.appendChild(actions);
    feuille.appendChild(boite);
    if (feuille.showModal) feuille.showModal(); else feuille.setAttribute('open', '');
  };

  // Toutes les informations d'une case de la semaine : la fiche, ou le formulaire pour ses propres évènements.
  var details = function (x) { if (x.mien) ouvrirAjout(x); else fiche(x); };

  /* ---------- Les partiels qui restent (Timo, 23 déc.) : la liste, avec la date et la salle ---------- */
  var exams = $('agenda-exams'), dlgExams = $('agenda-partiels');
  var resteExams = function () {
    var t = Date.now();
    return brutCours.map(function (c) {
      return Object.assign({ debut: new Date(c.debut), fin: new Date(c.fin), journee: c.journee, lieu: c.lieu }, decouper(c.titre));
    }).filter(function (x) { return estEval(x) && x.fin.getTime() > t; }).sort(function (a, b) { return a.debut - b.debut; });
  };
  var majExams = function () {
    exams.hidden = !brutCours.length;
    var n = brutCours.length ? resteExams().length : 0;
    $('agenda-exams-n').textContent = n ? String(n) : '';
  };
  var fRelatif = (function () { try { return new Intl.RelativeTimeFormat(langue, { numeric: 'auto' }); } catch (e) { return null; } })();
  exams.addEventListener('click', function () {
    var ul = $('agenda-partiels-l'), l = resteExams();
    vider(ul);
    l.forEach(function (x) {
      var li = el('li', 'aj-c ag-eval');
      var j = Math.round((minuit(x.debut) - minuit(new Date())) / 864e5);
      li.appendChild(el('p', 'aj-o', cap(fJourLong ? fJourLong.format(x.debut) : cleJour(x.debut)) + (fRelatif ? ' · ' + fRelatif.format(j, 'day') : '')));
      li.appendChild(el('p', 'aj-t aj-titre', x.titre));
      li.appendChild(el('p', 'aj-s', [x.tag, x.journee ? '' : heure(x.debut) + ' – ' + heure(x.fin), sansCampus(x.lieu)].filter(Boolean).join(' · ')));
      var bp = boutonPlan(x);
      if (bp) { li.classList.add('aj-avec-plan'); li.appendChild(bp); }
      ul.appendChild(li);
    });
    $('agenda-partiels-0').hidden = !!l.length;
    if (dlgExams.showModal) dlgExams.showModal(); else dlgExams.setAttribute('open', '');
  });
  $('agenda-partiels-x').addEventListener('click', function () { dlgExams.close(); });
  dlgExams.addEventListener('click', function (ev) { if (ev.target === dlgExams) dlgExams.close(); });

  var dessiner = function () {
    majExams();
    if (choisi < debutSemaine) choisi = debutSemaine;
    dessinerSemaine();
    if (vue === 'semaine') {
      var js = joursGrille();
      $('agenda-mois').textContent = titreGrille(js);
      if (etroit()) { $('agenda-prec').disabled = choisi <= debutSemaine; $('agenda-suiv').disabled = ajoute(choisi, 3) >= (limite || ajoute(debutSemaine, 7 * 20)); }
    }
    if (vue === 'mois') {
      var m0 = debutMois(choisi), fin = limite || ajoute(debutSemaine, 7 * 20);
      $('agenda-mois').textContent = cap(fMois ? fMois.format(m0) : '');
      $('agenda-prec').disabled = m0 <= debutSemaine;
      $('agenda-suiv').disabled = new Date(m0.getFullYear(), m0.getMonth() + 1, 1) >= fin;
    }
    dessinerJournee();
  };

  $('agenda-prec').addEventListener('click', function () {
    if (vue === 'mois') { var m = debutMois(choisi); choisi = new Date(m.getFullYear(), m.getMonth() - 1, 1); if (choisi < auj) choisi = auj; dessiner(); return; }
    if (vue === 'semaine' && etroit()) { choisi = ajoute(choisi, -3); dessiner(); return; }
    choisi = ajoute(semaineAffichee(), -7); if (choisi < auj && semaineAffichee() <= lundi(auj)) choisi = auj; dessiner();
  });
  $('agenda-suiv').addEventListener('click', function () {
    if (vue === 'mois') { var m = debutMois(choisi); choisi = new Date(m.getFullYear(), m.getMonth() + 1, 1); dessiner(); return; }
    if (vue === 'semaine' && etroit()) { choisi = ajoute(choisi, 3); dessiner(); return; }
    choisi = ajoute(semaineAffichee(), 7); dessiner();
  });
  vues.forEach(function (b) {
    b.addEventListener('click', function () {
      vue = b.getAttribute('data-vue');
      if (vue !== 'mois') { base = vue; try { window.localStorage.setItem(CLE_VUE, vue); } catch (e) { /* rien */ } }
      dessiner();
    });
  });
  $('agenda-auj').addEventListener('click', function () { choisi = auj; if (vue === 'mois') vue = base; dessiner(); });
  // La grille passe de 3 jours à la semaine entière quand la largeur change (téléphone tourné).
  var large = !etroit();
  window.addEventListener('resize', function () { if (vue === 'semaine' && !bloc.hidden && large === etroit()) { large = !etroit(); dessiner(); } });
  // Sur téléphone : glisser vers la gauche ou la droite change de jour.
  var glisse = null, zoneFil = $('agenda-journee');
  zoneFil.addEventListener('touchstart', function (ev) {
    var t = ev.touches[0];
    glisse = ev.touches.length === 1 && vue !== 'mois' && t.clientX > 24 && t.clientX < window.innerWidth - 24 ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  zoneFil.addEventListener('touchend', function (ev) {
    if (!glisse) return;
    var t = ev.changedTouches[0], dx = t.clientX - glisse.x, dy = t.clientY - glisse.y;
    glisse = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) / 2) return;
    var d = ajoute(choisi, (dx < 0 ? 1 : -1) * (vue === 'jour' ? 1 : etroit() ? 3 : 7));
    if (d < debutSemaine || d >= (limite || ajoute(debutSemaine, 7 * 20))) return;
    choisi = d; dessiner();
  }, { passive: true });

  /* ---------- Réglages (roue) ---------- */
  var roue = $('agenda-roue');
  // Filtres (puces) : tout est affiché, chaque puce cache ou remontre son calendrier sans toucher aux autres (Timo, 23 déc.).
  var CLE_CACHES = 'impact-agenda-caches';
  var DANS = { cours: ['cours'], assos: ['assos', 'autres', 'sport'], alumni: ['alumni'], forums: ['forums', 'secteur'], perso: ['perso'] };
  var puces = Array.prototype.slice.call(bloc.querySelectorAll('[data-voir]'));
  var afficherCal = function (v, oui) {
    DANS[v].forEach(function (k) { cals[k] = oui; });
    puces.forEach(function (b) { b.setAttribute('aria-pressed', cals[DANS[b.getAttribute('data-voir')][0]] ? 'true' : 'false'); });
    try { window.localStorage.setItem(CLE_CACHES, Object.keys(DANS).filter(function (k) { return !cals[DANS[k][0]]; }).join(',')); } catch (e) { /* rien */ }
  };
  try { (window.localStorage.getItem(CLE_CACHES) || '').split(',').forEach(function (v) { if (DANS[v]) afficherCal(v, false); }); } catch (e) { /* rien */ }
  puces.forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('data-voir');
      afficherCal(v, !cals[DANS[v][0]]);
      ranger(); dessiner();
    });
  });
  // Réglages : fenêtre ouverte juste sous la roue sur grand écran, en bas de l'écran sur téléphone.
  var reglages = $('agenda-reglages');
  var placerReglages = function () {
    ['left', 'top', 'max-height'].forEach(function (k) { reglages.style.removeProperty(k); });
    if (window.innerWidth < 700) return;
    var r = roue.getBoundingClientRect(), l = reglages.offsetWidth;
    var haut = Math.max(12, Math.min(r.bottom + 8, window.innerHeight - Math.min(reglages.scrollHeight, 420) - 12));
    reglages.style.left = Math.max(12, Math.min(r.right - l, window.innerWidth - l - 12)) + 'px';
    reglages.style.top = haut + 'px';
    reglages.style.maxHeight = window.innerHeight - haut - 12 + 'px';
  };
  var ouvrirReglages = function (oui) {
    if (oui && !reglages.open) {
      if (reglages.showModal) reglages.showModal(); else reglages.setAttribute('open', '');
      placerReglages();
      reglages.querySelector('.agenda-reglages-b').scrollTop = 0;
    } else if (!oui && reglages.open) {
      if (reglages.close) reglages.close(); else reglages.removeAttribute('open');
    }
    roue.setAttribute('aria-expanded', oui ? 'true' : 'false');
  };
  reglages.addEventListener('close', function () { roue.setAttribute('aria-expanded', 'false'); ouvrirAssos(false); $('agenda-msg-r').hidden = true; relier.hidden = aLien; if (formPerso) formPerso.hidden = aPerso; });
  reglages.addEventListener('click', function (ev) { if (ev.target === reglages) ouvrirReglages(false); });
  $('agenda-reglages-x').addEventListener('click', function () { ouvrirReglages(false); });
  window.addEventListener('resize', function () { if (reglages.open) placerReglages(); });
  roue.addEventListener('click', function () { ouvrirReglages(true); });
  $('agenda-relier-btn').addEventListener('click', function () { ouvrirReglages(true); $('agenda-url').focus(); });
  // Lien direct depuis l'accueil guidé de l'appli : réglages ouverts pour coller le lien MyESTP.
  // Agenda encore caché (session en cours de lecture) : les réglages s'ouvrent dès qu'il s'affiche.
  var relierDes = false;
  var allerRelier = function () { if (bloc.hidden) { relierDes = true; return; } bloc.scrollIntoView({ block: 'start' }); if (bloc.getClientRects().length) ouvrirReglages(true); };
  var afficherBloc = function () { bloc.hidden = false; charger(); if (relierDes) { relierDes = false; allerRelier(); } };
  if (window.location.hash === '#agenda-relier') allerRelier();
  else if (window.location.hash === '#agenda') bloc.scrollIntoView({ block: 'start' });
  document.addEventListener('impact:relier', allerRelier);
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
    var mm = miensAppareil();
    if (mm) brutMiens = mm;
    if (!ev && !c && !mm) return;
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
    if (casePerso) casePerso.hidden = !aPerso && !avecMiens;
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
        afficherCal('perso', true);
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

  /* ---------- Ses propres évènements (table agenda_evenements, SQL 58) ---------- */
  var CLE_MIENS = 'impact-agenda-miens', TABLE_MIENS = '/rest/v1/agenda_evenements';
  var ajout = $('agenda-ajout'), enCours = null;
  var miensAppareil = function () {
    try { var x = JSON.parse(window.localStorage.getItem(CLE_MIENS) || 'null'); return x && x.u === moi() && Array.isArray(x.d) ? x.d : null; } catch (e) { return null; }
  };
  var garderMiens = function () {
    try { window.localStorage.setItem(CLE_MIENS, JSON.stringify({ u: moi(), d: brutMiens })); } catch (e) { /* stockage plein */ }
  };
  var chargerMiens = function () {
    return api(TABLE_MIENS + '?select=id,titre,lieu,debut,fin,journee,hebdo&order=debut.asc&limit=500').then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (l) {
      avecMiens = true;
      $('agenda-ajouter').hidden = false;
      brutMiens = l || [];
      garderMiens();
      montrerPerso(); ranger(); dessiner();
    }).catch(function () { /* table pas encore créée ou hors connexion : on garde la copie */ });
  };
  var hm = function (d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  var fermerAjout = function () { if (ajout.close) ajout.close(); else ajout.removeAttribute('open'); };
  var erreurAjout = function (t) { $('agenda-a-msg').textContent = t || ''; $('agenda-a-msg').hidden = !t; };
  var majJournee = function () { $('agenda-a-heures').hidden = $('agenda-a-journee').checked; };
  // Sans évènement : un nouveau, au jour affiché (ou au créneau touché dans la grille).
  var ouvrirAjout = function (x, jour, h) {
    var m = x && x.mien;
    enCours = m || null;
    var d = m ? new Date(m.debut) : new Date(jour || choisi);
    if (!m) d.setHours(h === undefined ? 18 : h, 0, 0, 0);
    var f = m ? new Date(m.fin) : new Date(d.getTime() + 3600000);
    $('agenda-ajout-t').textContent = txt(m ? 'modifier' : 'nouvel');
    $('agenda-a-titre').value = m ? m.titre : '';
    $('agenda-a-date').value = cleJour(d);
    $('agenda-a-h1').value = m && m.journee ? '18:00' : hm(d);
    $('agenda-a-h2').value = m && m.journee ? '19:00' : hm(f);
    $('agenda-a-journee').checked = !!(m && m.journee);
    $('agenda-a-hebdo').checked = !!(m && m.hebdo);
    $('agenda-a-lieu').value = (m && m.lieu) || '';
    $('agenda-a-suppr').hidden = !m;
    erreurAjout(''); majJournee();
    if (ajout.showModal) ajout.showModal(); else ajout.setAttribute('open', '');
    if (!m) $('agenda-a-titre').focus();
  };
  var apresAjout = function (jour) {
    fermerAjout();
    afficherCal('perso', true);
    if (jour) choisi = jour < debutSemaine ? debutSemaine : jour;
    garderMiens(); ranger(); dessiner();
  };
  $('agenda-ajouter').addEventListener('click', function () { ouvrirAjout(null); });
  $('agenda-ajout-x').addEventListener('click', fermerAjout);
  ajout.addEventListener('click', function (ev) { if (ev.target === ajout) fermerAjout(); });
  $('agenda-a-journee').addEventListener('change', majJournee);
  $('agenda-ajout-f').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var titre = $('agenda-a-titre').value.trim(), j = /^(\d{4})-(\d{2})-(\d{2})$/.exec($('agenda-a-date').value);
    var entier = $('agenda-a-journee').checked;
    var h1 = /^(\d{2}):(\d{2})/.exec($('agenda-a-h1').value), h2 = /^(\d{2}):(\d{2})/.exec($('agenda-a-h2').value);
    if (!titre || !j || (!entier && !h1)) { erreurAjout(txt('champs_manquants')); if (!titre) $('agenda-a-titre').focus(); return; }
    var jour = new Date(+j[1], +j[2] - 1, +j[3]), d = new Date(jour), f;
    if (entier) f = ajoute(jour, 1);
    else {
      d.setHours(+h1[1], +h1[2], 0, 0);
      f = h2 ? new Date(jour) : new Date(d.getTime() + 3600000);
      if (h2) { f.setHours(+h2[1], +h2[2], 0, 0); if (f <= d) f = ajoute(f, 1); }
    }
    var corps = { titre: titre, lieu: $('agenda-a-lieu').value.trim(), debut: d.toISOString(), fin: f.toISOString(), journee: entier, hebdo: $('agenda-a-hebdo').checked };
    var b = ev.target.querySelector('[type="submit"]'), m = enCours;
    b.disabled = true;
    api(TABLE_MIENS + (m ? '?id=eq.' + encodeURIComponent(m.id) + '&' : '?') + 'select=id,titre,lieu,debut,fin,journee,hebdo', { method: m ? 'PATCH' : 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(corps) })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (l) {
        if (!l || !l[0]) throw new Error('vide');
        brutMiens = brutMiens.filter(function (y) { return !m || y.id !== m.id; }).concat(l[0]);
        apresAjout(jour);
      }).catch(function () { erreurAjout(txt('erreur_enregistrement')); }).then(function () { b.disabled = false; });
  });
  $('agenda-a-suppr').addEventListener('click', function () {
    var m = enCours, b = this;
    if (!m) return;
    b.disabled = true;
    api(TABLE_MIENS + '?id=eq.' + encodeURIComponent(m.id), { method: 'DELETE' }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      brutMiens = brutMiens.filter(function (y) { return y.id !== m.id; });
      apresAjout();
    }).catch(function () { erreurAjout(txt('erreur_enregistrement')); }).then(function () { b.disabled = false; });
  });

  /* ---------- Chargement ---------- */
  var charger = function () {
    depuisAppareil();
    message('');
    chargerPerso();
    chargerMiens();
    api('/rest/v1/agendas_eleves?select=url').then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (rows) {
      aLien = !!(rows && rows.length);
      relier.hidden = aLien;
      $('agenda-relier-btn').hidden = aLien;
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
      document.dispatchEvent(new CustomEvent('impact:myestp'));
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
      if (deja) afficherBloc();
      api('/rest/v1/rpc/est_eleve', { method: 'POST', body: '{}' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (ok) {
        if (ok === null) return;
        try {
          if (ok === true) window.localStorage.setItem('impact-eleve', '1');
          else ['impact-eleve', 'impact-agenda-cours', 'impact-agenda-evts'].forEach(function (k) { window.localStorage.removeItem(k); });
        } catch (e) { /* rien */ }
        if (ok === true) { if (!deja) afficherBloc(); return; }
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
  window.setInterval(function () { if (!bloc.hidden && tout.length) { auj = minuit(new Date()); if (vue === 'semaine' || (vue === 'jour' && cleJour(choisi) === cleJour(auj))) dessinerJournee(); } }, 60000);
})();
