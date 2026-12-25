/* Tableau de bord du bureau d'une asso (Timo, 22 déc. 2026) : en haut de l'onglet Page de /assos/gerer/.
   Tout voir d'un coup d'œil : vues de la page, abonnés, billets, taux de venue, solde (trésorier), ce qu'il reste à faire,
   prochains évènements avec leurs places et les demandes d'inscription à valider. Base : supabase/44-inscriptions-tableau.sql.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent.
   assets/js/assos-espace.js envoie « ae-tableau » (asso choisie) ; ce script renvoie « ae-aller » pour changer d'onglet. */
(function () {
  'use strict';
  var racine = document.getElementById('tb');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('tb-textes').textContent) || {}; } catch (e) { T = {}; }
  if (!cfg.url || !cfg.cle) return;
  var DEMO = /(?:^|[?&])demo=tableau(?:&|$)/.test(window.location.search);
  var LANGUE = document.documentElement.lang || 'fr';
  var txt = function (k) { return T[k] || k; };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var nombre = function (n) { try { return Number(n || 0).toLocaleString(LANGUE); } catch (e) { return String(n || 0); } };
  var eur = function (c) { try { return (c / 100).toLocaleString(LANGUE, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }); } catch (e) { return Math.round(c / 100) + ' €'; } };
  var jourCourt = function (d) { try { return new Date(d).toLocaleDateString(LANGUE, { day: 'numeric', month: 'short' }); } catch (e) { return String(d).slice(0, 10); } };
  var quand = function (d) { try { return new Date(d).toLocaleString(LANGUE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d); } };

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
  var rpc = function (nom, args) {
    return jeton().then(function (s) {
      return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
        method: 'POST',
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle), 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {})
      });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; throw err; }
        return d;
      });
    });
  };

  /* ---------- Démo (/assos/gerer/?demo=tableau) : données fictives, rien n'est envoyé ---------- */
  if (DEMO) {
    var J = function (n, h) { var d = new Date(); d.setDate(d.getDate() + n); d.setHours(h || 19, 0, 0, 0); return d.toISOString(); };
    var serie = [];
    for (var i = 0; i < 30; i++) serie.push(Math.max(0, Math.round(18 + 10 * Math.sin(i / 3) + i * 0.8 + (i % 7 === 2 ? 25 : 0))));
    var noms = [['Léa', 'Martin', '2A', 'TP', 3, 0], ['Hugo', 'Bernard', '3A', 'GC', 0, 2], ['Inès', 'Petit', '1A', '', 1, 0], ['Yanis', 'Robert', '2A', 'TP', 0, 0], ['Chloé', 'Richard', '3A', 'MMB', 2, 1], ['Adam', 'Durand', '2A', 'GE', 0, 0]];
    var demandesDemo = noms.map(function (x, k) { return { etudiant_id: 'd' + k, prenom: x[0], nom: x[1], annee: x[2], specialite: x[3], statut: 'attente', venus: x[4], absents: x[5] }; });
    var demoReseaux = { comptes: { instagram: 'finance.estp', linkedin: 'finance-estp' },
      instagram: { n: 1240, avant: 1172, jour: J(0).slice(0, 10) }, linkedin: { n: 386, avant: 351, jour: J(-3).slice(0, 10) } };
    var demoInscrits = noms.slice(0, 4).map(function (x, k) { return { etudiant_id: 'i' + k, prenom: x[0], nom: x[1], annee: x[2], specialite: x[3], scanne_le: null, montant: null }; });
    rpc = function (nom, args) {
      if (nom === 'asso_reseaux') return Promise.resolve(demoReseaux);
      if (nom === 'asso_reseau_noter') { var r = demoReseaux[args.p_reseau] || (demoReseaux[args.p_reseau] = { avant: args.p_abonnes }); r.n = args.p_abonnes; return Promise.resolve(null); }
      return new Promise(function (ok) {
        setTimeout(function () {
          ok({
            vues_7: serie.slice(-7).reduce(function (a, b) { return a + b; }, 0), vues_30: serie.reduce(function (a, b) { return a + b; }, 0), vues_30_avant: 610, serie: serie,
            abonnes: 412, abonnes_30: 37, equipe: 9, billets_30: 146, venus: 151, inscrits_passes: 188,
            demandes: demandesDemo.length, taches_ouvertes: 11, taches_retard: 2, mes_taches: 3, sponsors_signes: 130000, sponsors_en_cours: 2,
            roles: 1, notes: 2, solde: 284650, admin: true, tresorier: true,
            evts: [
              { id: 'v1', titre: 'Visite des bureaux de Clipperton', debut: J(12, 17), places: 25, billets: 9, demandes: demandesDemo.length, attente: 0, admission: 'validation', inscriptions_fin: J(5, 23), demo: true },
              { id: 'v2', titre: 'Afterwork rentrée', debut: J(19), places: 120, billets: 87, demandes: 0, attente: 0, admission: null, inscriptions_fin: null },
              { id: 'v3', titre: 'Gala de printemps', debut: J(45, 20), places: 300, billets: 300, demandes: 0, attente: 14, admission: null, inscriptions_fin: null, prix: 25 }
            ]
          });
        }, 120);
      });
    };
    var demoDemandes = { liste: demandesDemo, pris: 9, questions: ['Année et spécialité ?', 'Pourquoi cette visite ?'],
      reponses: { d0: ['2A TP', 'Je vise un stage en fusions-acquisitions.'], d1: ['3A GC', 'Découvrir le métier de banquier d’affaires.'], d2: ['1A', 'Curiosité !'],
                  d3: ['2A TP', 'Préparer ma césure.'], d4: ['3A MMB', 'Rencontrer l’équipe avant de postuler.'], d5: ['2A GE', 'Comprendre les levées de fonds.'] } };
  }

  /* ---------- Affichage ---------- */
  var asso = null, assoNom = '';
  var donnees = null, ouvert = DEMO ? 'billets' : '';
  var aller = function (onglet, nouvel, section) {
    document.dispatchEvent(new CustomEvent('ae-aller', { detail: { onglet: onglet, nouvel: !!nouvel, section: section || '' } }));
  };
  // Une carte chiffre : bande de couleur à gauche (Timo aime ces bandes), libellé avec picto, grand nombre, sous-ligne.
  // Au clic : le détail s'ouvre dessous (flèche vers le bas) ou l'outil correspondant s'ouvre (flèche vers la droite).
  var chiffre = function (genre, picto, titre, n, sous, onglet, section) {
    var bas = !!DETAILS[genre];
    var c = el(bas || !DEMO ? 'button' : 'div', 'tb-chiffre tb-c-' + genre);
    if (c.tagName === 'BUTTON') {
      c.type = 'button';
      if (bas) { c.setAttribute('data-genre', genre); c.setAttribute('aria-controls', 'tb-detail'); c.setAttribute('aria-expanded', 'false'); }
      c.addEventListener('click', function () { if (bas) deplier(genre); else aller(onglet, false, section); });
      c.appendChild(el('span', 'tb-c-fl' + (bas ? ' tb-c-fl-bas' : '')));
    }
    c.appendChild(el('span', 'tb-c-t pi pi-' + picto, titre));
    c.appendChild(el('span', 'tb-c-n', n));
    if (sous) c.appendChild(el('span', 'tb-c-s', sous));
    return c;
  };
  // 30 petites barres (une par jour), hauteurs posées par le CSSOM (pas de style écrit dans la page).
  var courbe = function (serie) {
    var s = el('span', 'tb-courbe');
    s.setAttribute('aria-hidden', 'true');
    var max = Math.max.apply(null, (serie || []).concat([1]));
    (serie || []).forEach(function (v, k) {
      var b = el('span', 'tb-barre' + (k >= serie.length - 7 ? ' tb-barre-7' : ''));
      b.style.height = Math.max(4, Math.round(100 * v / max)) + '%';
      s.appendChild(b);
    });
    return s;
  };
  var ligneFaire = function (genre, picto, texte, faire) {
    var li = el('li', 'tb-faire-l tb-f-' + genre);
    var b = el('button', 'tb-faire-b');
    b.type = 'button';
    b.appendChild(el('span', 'tb-faire-tx pi pi-' + picto, texte));
    b.appendChild(el('span', 'tb-faire-fl', '›'));
    b.addEventListener('click', faire);
    li.appendChild(b);
    return li;
  };
  var B = function () { return window.ImpactBillets; };
  var ouvrirDemandes = function (e) {
    var b = B();
    if (!b || !b.candidatures) { aller('evts'); return; }
    var ev = { id: e.id, titre: e.titre, places: e.places };
    if (DEMO && e.demo) ev.demo = demoDemandes;
    b.candidatures(ev, charger);
  };
  var ouvrirInscrits = function (e) {
    var b = B();
    if (!b || !b.liste) { aller('evts'); return; }
    var ev = { id: e.id, titre: e.titre, places: e.places };
    if (DEMO) ev.demo = { inscrits: demoInscrits };
    b.liste(ev, charger);
  };
  // Abonnés Instagram / LinkedIn (SQL 46) : notés par le bureau, évolution sur 30 jours.
  var RES = null;
  var carteReseaux = function (res, ch) {
    var c = el('div', 'tb-chiffre tb-c-reseaux');
    c.appendChild(el('span', 'tb-c-t pi pi-partager', txt('reseaux')));
    var total = 0, vu = false;
    var lignes = el('span', 'tb-res');
    [['instagram', 'Instagram'], ['linkedin', 'LinkedIn']].forEach(function (k) {
      var x = res[k[0]];
      if (!x && !(res.comptes || {})[k[0]]) return;
      var l = el('span', 'tb-res-l');
      l.appendChild(el('span', 'tb-res-nom', k[1]));
      if (x) {
        vu = true; total += x.n;
        l.appendChild(el('span', 'tb-res-n', nombre(x.n)));
        if (x.avant != null && x.avant !== x.n) {
          var dif = x.n - x.avant;
          l.appendChild(el('span', 'tb-res-e ' + (dif >= 0 ? 'tb-hausse' : 'tb-baisse'), (dif >= 0 ? '+' : '−') + nombre(Math.abs(dif))));
        }
      } else l.appendChild(el('span', 'tb-res-n', '–'));
      lignes.appendChild(l);
    });
    c.appendChild(el('span', 'tb-c-n', vu ? nombre(total) : '–'));
    c.appendChild(lignes);
    var maj = el('button', 'btn btn-ico tb-c-edit pi pi-stylo');
    maj.type = 'button'; maj.setAttribute('aria-label', txt('reseaux_maj')); maj.title = txt('reseaux_maj');
    c.appendChild(maj);
    // Petit formulaire sous la ligne des chiffres.
    var f = el('form', 'tb-res-f');
    f.hidden = true; f.noValidate = true;
    f.appendChild(el('p', 'tb-res-f-t', txt('reseaux_aide')));
    var champs = {};
    ['instagram', 'linkedin'].forEach(function (k) {
      var lab = el('label', 'tb-res-champ');
      lab.appendChild(el('span', '', k === 'instagram' ? 'Instagram' : 'LinkedIn'));
      var i = el('input', '');
      i.type = 'number'; i.min = '0'; i.max = '100000000'; i.inputMode = 'numeric';
      if (res[k]) i.value = String(res[k].n);
      lab.appendChild(i); champs[k] = i;
      f.appendChild(lab);
    });
    var ok = el('button', 'btn small primary pi pi-valider', txt('reseaux_ok'));
    ok.type = 'submit';
    f.appendChild(ok);
    maj.addEventListener('click', function () { f.hidden = !f.hidden; if (!f.hidden) champs.instagram.focus(); });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      ok.disabled = true;
      var envois = [];
      Object.keys(champs).forEach(function (k) {
        var v = champs[k].value.trim();
        if (v !== '' && /^\d{1,9}$/.test(v) && (!res[k] || Number(v) !== res[k].n)) envois.push(rpc('asso_reseau_noter', { p_asso: asso, p_reseau: k, p_abonnes: Number(v) }));
      });
      Promise.all(envois).then(charger).catch(function () { ok.disabled = false; });
    });
    ch.appendChild(c);
    return f;
  };

  // Prochains évènements, places prises et demandes : s'ouvre sous « Billets pris ».
  var detailBillets = function (d) {
    var be = el('section', 'tb-bloc');
    var tete = el('div', 'tb-tete');
    tete.appendChild(el('h3', 'tb-h', txt('prochains')));
    var nv = el('button', 'btn small primary pi pi-plus', txt('nouvel'));
    nv.type = 'button';
    nv.addEventListener('click', function () { if (!DEMO) aller('evts', true); });
    tete.appendChild(nv);
    be.appendChild(tete);
    var ue = el('ul', 'tb-evts');
    (d.evts || []).forEach(function (e) {
      var li = el('li', 'tb-evt' + (e.admission === 'validation' ? ' tb-evt-valide' : ''));
      var dt = new Date(e.debut);
      var date = el('span', 'tb-evt-date');
      date.appendChild(el('span', 'tb-evt-j', String(dt.getDate())));
      date.appendChild(el('span', 'tb-evt-m', dt.toLocaleDateString(LANGUE, { month: 'short' }).replace('.', '')));
      li.appendChild(date);
      var corps = el('div', 'tb-evt-corps');
      corps.appendChild(el('p', 'tb-evt-t', e.titre));
      corps.appendChild(el('p', 'tb-evt-q', quand(e.debut)));
      if (e.places != null && e.places >= 5000) corps.appendChild(el('p', 'tb-evt-q', txt('inscrits_n').replace('%b', nombre(e.billets || 0))));
      else if (e.places != null) {
        var barre = el('span', 'tb-jauge');
        var plein = el('span', 'tb-jauge-plein');
        plein.style.width = Math.min(100, Math.round(100 * (e.billets || 0) / Math.max(1, e.places))) + '%';
        if ((e.billets || 0) >= e.places) barre.classList.add('tb-jauge-complet');
        barre.appendChild(plein);
        var lj = el('p', 'tb-evt-places');
        lj.appendChild(barre);
        lj.appendChild(el('span', 'tb-evt-n', txt('places').replace('%b', nombre(e.billets)).replace('%p', nombre(e.places))));
        corps.appendChild(lj);
      } else corps.appendChild(el('p', 'tb-evt-q', txt('sans_billet')));
      var tags = el('p', 'tb-tags');
      if (e.admission === 'validation') tags.appendChild(el('span', 'tb-tag tb-tag-valide', txt('valide')));
      if (e.inscriptions_fin) {
        var clos = new Date(e.inscriptions_fin) < new Date();
        tags.appendChild(el('span', 'tb-tag' + (clos ? ' tb-tag-clos' : ''), clos ? txt('clos') : txt('jusquau').replace('%d', jourCourt(e.inscriptions_fin))));
      }
      if (e.attente > 0) tags.appendChild(el('span', 'tb-tag', txt('attente').replace('%n', e.attente)));
      if (tags.firstChild) corps.appendChild(tags);
      li.appendChild(corps);
      var act = el('div', 'tb-evt-act');
      if (e.admission === 'validation') {
        var dm = el('button', 'btn small tb-demandes pi pi-valider' + (e.demandes > 0 ? ' primary' : ''), e.demandes > 0 ? txt('demandes').replace('%n', e.demandes) : txt('demandes_0'));
        dm.type = 'button';
        dm.addEventListener('click', function () { ouvrirDemandes(e); });
        act.appendChild(dm);
      }
      if (e.places != null) {
        var ins = el('button', 'btn small tb-inscrits pi pi-ajout-personne', txt('inscrits'));
        ins.type = 'button';
        ins.addEventListener('click', function () { ouvrirInscrits(e); });
        act.appendChild(ins);
      }
      if (act.firstChild) li.appendChild(act);
      ue.appendChild(li);
    });
    if (!ue.firstChild) ue.appendChild(el('li', 'tb-rien', txt('aucun_evt')));
    be.appendChild(ue);
    return be;
  };
  // Les 30 jours en grand : toucher une barre donne le nombre de vues de ce jour.
  var detailVues = function (d) {
    var serie = d.serie || [], boite = el('section', 'tb-bloc'), max = Math.max.apply(null, serie.concat([1]));
    var dateDe = function (k) { var j = new Date(); j.setDate(j.getDate() - (serie.length - 1 - k)); return jourCourt(j); };
    var fort = serie.indexOf(Math.max.apply(null, serie.concat([0])));
    var dire = el('p', 'tb-v-dire', serie[fort] > 0 ? txt('meilleur').replace('%d', dateDe(fort)).replace('%n', nombre(serie[fort])) : txt('note'));
    dire.setAttribute('aria-live', 'polite');
    boite.appendChild(dire);
    var gr = el('div', 'tb-v-graphe');
    serie.forEach(function (v, k) {
      var c = el('button', 'tb-v-jour'), b = el('span', 'tb-barre' + (k >= serie.length - 7 ? ' tb-barre-7' : ''));
      var t = dateDe(k) + ' : ' + nombre(v);
      c.type = 'button'; c.title = t; c.setAttribute('aria-label', t);
      b.style.height = Math.max(2, Math.round(100 * v / max)) + '%';
      c.appendChild(b);
      c.addEventListener('click', function () { dire.textContent = t; });
      gr.appendChild(c);
    });
    boite.appendChild(gr);
    var ax = el('p', 'tb-v-axe');
    ax.appendChild(el('span', '', dateDe(0))); ax.appendChild(el('span', '', dateDe(serie.length - 1)));
    boite.appendChild(ax);
    if (serie[fort] > 0) boite.appendChild(el('p', 'tb-note', txt('note')));
    return boite;
  };
  // Gagner des abonnés : partager la page, écrire une annonce.
  var detailAbonnes = function () {
    var boite = el('section', 'tb-bloc'), act = el('p', 'tb-d-act');
    var pa = el('button', 'btn small primary pi pi-partager', txt('partager')), an = el('button', 'btn small pi pi-publier', txt('annonce'));
    pa.type = an.type = 'button';
    pa.addEventListener('click', function () {
      var url = document.getElementById('ae-g-voir').href;
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { navigator.share({ title: assoNom, url: url }).catch(function () { /* annulé */ }); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { pa.textContent = txt('copie'); setTimeout(function () { pa.textContent = txt('partager'); }, 2500); }).catch(function () { /* rien */ });
    });
    an.addEventListener('click', function () { aller('ann'); });
    act.appendChild(pa); act.appendChild(an);
    boite.appendChild(act);
    return boite;
  };
  /* Toucher un chiffre (Timo, 25 déc.) : le détail s'ouvre juste en dessous ; retoucher le referme. */
  var DETAILS = { vues: detailVues, abonnes: detailAbonnes, billets: detailBillets };
  var deplier = function (genre, garder) {
    var zone = document.getElementById('tb-detail');
    if (!zone || !donnees) return;
    ouvert = !garder && ouvert === genre ? '' : genre;
    vider(zone);
    racine.querySelectorAll('[aria-controls="tb-detail"]').forEach(function (b) { b.setAttribute('aria-expanded', b.getAttribute('data-genre') === ouvert ? 'true' : 'false'); });
    zone.hidden = !ouvert;
    if (ouvert) zone.appendChild(DETAILS[ouvert](donnees));
  };

  var afficher = function (d) {
    donnees = d;
    vider(racine);
    // 1. Les chiffres
    var ch = el('div', 'tb-chiffres');
    var vues = chiffre('vues', 'oeil', txt('vues'), nombre(d.vues_30), txt('vues_7').replace('%n', nombre(d.vues_7)));
    if (d.vues_30_avant > 0) {
      var pc = Math.round(100 * (d.vues_30 - d.vues_30_avant) / d.vues_30_avant);
      vues.appendChild(el('span', 'tb-tendance ' + (pc >= 0 ? 'tb-hausse' : 'tb-baisse'), (pc >= 0 ? '+' : '−') + Math.abs(pc) + ' %'));
    }
    vues.appendChild(courbe(d.serie || []));
    ch.appendChild(vues);
    ch.appendChild(chiffre('abonnes', 'ajout-personne', txt('abonnes'), nombre(d.abonnes), d.abonnes_30 ? txt('abonnes_30').replace('%n', nombre(d.abonnes_30)) : ''));
    ch.appendChild(chiffre('billets', 'billet', txt('billets'), nombre(d.billets_30), txt('jours_30')));
    var taux = d.inscrits_passes ? Math.round(100 * d.venus / d.inscrits_passes) + ' %' : '–';
    ch.appendChild(chiffre('venue', 'valider', txt('venue'), taux, d.inscrits_passes ? txt('venue_s').replace('%v', nombre(d.venus)).replace('%i', nombre(d.inscrits_passes)) : txt('venue_vide'), 'bureau', 'venue'));
    if (d.tresorier && d.solde != null) ch.appendChild(chiffre('solde', 'calcul', txt('solde'), eur(d.solde), '', 'tresor'));
    if (d.sponsors_signes > 0) ch.appendChild(chiffre('sponsors', 'cle', txt('sponsors'), eur(d.sponsors_signes), d.sponsors_en_cours ? txt('sponsors_s').replace('%n', d.sponsors_en_cours) : '', 'bureau', 'sponsors'));
    var formRes = RES && (RES.instagram || RES.linkedin || (RES.comptes || {}).instagram || (RES.comptes || {}).linkedin) ? carteReseaux(RES, ch) : null;
    racine.appendChild(ch);
    var zone = el('div', 'tb-detail');
    zone.id = 'tb-detail'; zone.hidden = true;
    racine.appendChild(zone);
    if (formRes) racine.appendChild(formRes);

    // 2. À faire
    var bloc = el('section', 'tb-bloc');
    bloc.appendChild(el('h3', 'tb-h', txt('a_faire')));
    var ul = el('ul', 'tb-faire');
    var avecDemandes = (d.evts || []).filter(function (e) { return e.demandes > 0; });
    if (d.demandes > 0) ul.appendChild(ligneFaire('demandes', 'valider', txt('f_demandes').replace('%n', d.demandes), function () {
      if (avecDemandes.length === 1) ouvrirDemandes(avecDemandes[0]); else aller('evts');
    }));
    if (d.taches_retard > 0) ul.appendChild(ligneFaire('retard', 'drapeau', txt('f_retard').replace('%n', d.taches_retard), function () { aller('bureau', false, 'taches'); }));
    if (d.mes_taches > 0) ul.appendChild(ligneFaire('miennes', 'stylo', txt('f_miennes').replace('%n', d.mes_taches), function () { aller('bureau', false, 'taches'); }));
    if (d.roles > 0) ul.appendChild(ligneFaire('roles', 'ajout-personne', txt('f_roles').replace('%n', d.roles), function () { aller('equipe'); }));
    if (d.notes > 0) ul.appendChild(ligneFaire('notes', 'calcul', txt('f_notes').replace('%n', d.notes), function () { aller('tresor'); }));
    bloc.appendChild(ul);
    if (ul.firstChild) racine.appendChild(bloc);

    if (ouvert) deplier(ouvert, true);
  };

  var charger = function () {
    if (!asso) return;
    if (!racine.firstChild) racine.appendChild(el('p', 'tr-vide', '…'));
    Promise.all([rpc('asso_tableau', { p_asso: asso }), rpc('asso_reseaux', { p_asso: asso }).catch(function () { return null; })]).then(function (r) {
      var d = r[0];
      RES = r[1];
      if (!d) throw new Error('vide');
      if (DEMO && demoDemandes) {
        var att = demoDemandes.liste.filter(function (x) { return x.statut === 'attente'; }).length;
        d.demandes = att; d.evts[0].demandes = att; d.evts[0].billets = demoDemandes.pris;
      }
      afficher(d);
    }).catch(function (err) {
      vider(racine);
      racine.appendChild(el('p', 'tr-vide', /reserve|42501|403/.test(String(err && err.message) + (err && err.statut)) ? txt('reserve') : txt('erreur')));
    });
  };

  document.addEventListener('ae-tableau', function (e) {
    var d = e.detail || {};
    if (!d.asso || (!session() && !DEMO)) return;
    if (d.asso !== asso) { vider(racine); donnees = null; if (!DEMO) ouvert = ''; }
    asso = d.asso;
    assoNom = d.nom || '';
    charger();
  });
  if (DEMO) { var tt = document.getElementById('ae-g-titre'); if (tt) tt.textContent = txt('demo_titre'); }
  if (DEMO) document.dispatchEvent(new CustomEvent('ae-tableau', { detail: { asso: 'demo', admin: true, nom: racine.getAttribute('data-nom') || 'Demo' } }));
})();
