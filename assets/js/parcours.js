/* Onglet Parcours de l'appli, façon Duolingo (Timo, 16 et 17 déc. 2026).
   - Accueil de l'onglet (Timo, 23 déc.) : une seule leçon à faire aujourd'hui, choisie selon le prochain partiel ou le prochain
     cours de l'agenda, puis « Mes matières » et leurs leçons. L'élève choisit campus, formation et classe. Une puce en haut pour passer aux parcours entreprises.
   - Le pilote MAF (cache: true) reste caché : il ne s'ouvre qu'avec le lien secret /parcours/?test=<CODE>
     (le téléphone s'en souvient). ?test=fin le retire.
   - Un parcours : carte avec modules en chemin, XP, niveaux, badges. Chaque module = suite d'étapes plein écran
     (leçon, extrait d'interview, quiz, vrai/faux, paires, remettre dans l'ordre). Une erreur revient à la fin du module.
   Contenu : _data/parcours/*.json et _data/cursus.json. Textes : _data/textes/*.yml (parcours).
   Progression : localStorage (impact-parcours-<slug>), cursus choisi : impact-cursus.
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement et textContent seulement. */
(function () {
  'use strict';
  var CODE = 'maf-pilote-27';
  var ACCES = 'impact-parcours-test';
  var CURSUS = 'impact-cursus';
  var lireLs = function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  var ecrireLs = function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* rien */ } };
  var oublierLs = function (k) { try { window.localStorage.removeItem(k); } catch (e) { /* rien */ } };
  var lireJson = function (id) { var el = document.getElementById(id); try { return el ? JSON.parse(el.textContent) || {} : {}; } catch (e) { return {}; } };

  var params = new URLSearchParams(window.location.search);
  var SLUG_OK = /^[a-z0-9-]{1,60}$/;
  if (params.get('test') === CODE) {
    ecrireLs(ACCES, '1');
    var garderP = SLUG_OK.test(params.get('p') || '') ? '?p=' + params.get('p') : '';
    try { window.history.replaceState(null, '', window.location.pathname + garderP); } catch (e) { /* rien */ }
  }
  if (params.get('test') === 'fin') oublierLs(ACCES);
  var racine = document.getElementById('parcours');
  if (!racine) return;
  var tous = lireJson('parcours-data');
  var cursusData = lireJson('parcours-cursus');
  var TX = lireJson('parcours-textes');
  var tx = function (k, o) {
    var t = String(TX[k] || k);
    if (o) Object.keys(o).forEach(function (x) { t = t.split('{' + x + '}').join(o[x]); });
    return t;
  };
  var acces = lireLs(ACCES) === '1';
  var visible = function (s) { var x = SLUG_OK.test(s) && tous[s]; return !!(x && x.modules && x.titre && (!x.cache || acces)); };
  // Liens relatifs à la page de l'onglet (/parcours/, /en/parcours/…) : « ./ » pour l'accueil de l'onglet, « ?p= » pour un parcours.
  var ici = './';
  // Anciennes adresses gardées : ?vue=academique, ?vue=partiels et ?vue=cours ouvrent « Mes matières ».
  var VUES = { academique: '?vue=cours', partiels: '?vue=cours', cours: '?vue=cours', entreprise: '?vue=entreprise', classement: '?vue=classement' };
  var vue = Object.prototype.hasOwnProperty.call(VUES, params.get('vue') || '') ? params.get('vue') : '';
  if (vue === 'academique' || vue === 'partiels') vue = 'cours';
  var depuisAccueil = false; // une leçon lancée depuis l'accueil y revient
  var estAcademique = function (x) { return x && (x.type === 'cours' || x.type === 'partiel'); };
  var lienParcours = function (s) { var m = /^([a-z0-9-]{1,60})$/.exec(String(s)); return m ? '?p=' + encodeURIComponent(m[1]) : './'; };
  var titrePage = document.title;
  var P = null;

  /* ---------- Outils ---------- */
  var mk = function (tag, cls, t) { var n = document.createElement(tag); if (cls) n.className = cls; if (t !== undefined && t !== null && t !== '') n.textContent = t; return n; };
  var bouton = function (cls, t) { var b = mk('button', cls, t); b.type = 'button'; return b; };
  var melanger = function (l) { var a = l.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
  var vibrer = function () { try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) { /* rien */ } };
  var lireProg = function (slug) {
    var x = (function () { try { return JSON.parse(lireLs('impact-parcours-' + slug) || 'null') || {}; } catch (e) { return {}; } })();
    x.fait = x.fait || {}; x.xp = x.xp || 0;
    return x;
  };
  var prog = null;
  // Partiels : filtres (matière, niveau) et dernier parcours ouvert (repris par la leçon du jour).
  var FILTRES = 'impact-partiel-filtres';
  var DU_JOUR = 'impact-parcours-jour'; // jour de la dernière leçon terminée
  var DERNIER = 'impact-parcours-dernier';
  var filtres = (function () { try { return JSON.parse(lireLs(FILTRES) || 'null') || {}; } catch (e) { return {}; } })();
  var garderFiltres = function () { ecrireLs(FILTRES, JSON.stringify(filtres)); };
  var parNiveau = function (x) { var n = Number(filtres.niveau) || 0; return x.type !== 'partiel' || !n ? x.modules : x.modules.filter(function (m) { return Number(m.niveau) === n; }); };
  var sauver = function () { ecrireLs('impact-parcours-' + P.slug, JSON.stringify(prog)); };
  var niveau = function (xp) {
    var n = P.niveaux[0], suivant = null;
    P.niveaux.forEach(function (x, i) { if (xp >= x.xp) { n = x; suivant = P.niveaux[i + 1] || null; } });
    return { nom: n.nom, depuis: n.xp, vers: suivant ? suivant.xp : null, suivantNom: suivant ? suivant.nom : '' };
  };
  var nbFaits = function () { return parNiveau(P).filter(function (m) { return prog.fait[m.id]; }).length; };
  var nbFaitsDe = function (x, pr) { return parNiveau(x).filter(function (m) { return pr.fait[m.id]; }).length; };
  var logoGuide = function (cls) {
    var img = mk('img', cls);
    // Adresse fixe : seuls les logos du site (assets/img/logos/) sont acceptés.
    var nom = String((P.guide && P.guide.logo) || '').split('/').pop();
    if (!/^[a-z0-9-]+\.(png|svg|jpg|webp)$/.test(nom)) return null;
    img.src = '/assets/img/logos/' + nom;
    img.alt = P.guide.nom;
    return img;
  };
  var ficheGuide = function () {
    var f = String((P.guide && P.guide.fiche) || '');
    if (f === '/stages/') return '/stages/';
    var m = /^\/entreprises\/([a-z0-9-]+)\/$/.exec(f);
    return m ? '/entreprises/' + m[1] + '/' : '/entreprises/';
  };

  /* ---------- Accueil de l'onglet : mes cours et parcours entreprises ---------- */
  var lireCursus = function () { try { var c = JSON.parse(lireLs(CURSUS) || 'null'); return c && cursusData[c.cursus] ? c : null; } catch (e) { return null; } };
  var carteMini = function (s, emoji, titre, sous) {
    var x = tous[s], pr = lireProg(s), n = nbFaitsDe(x, pr), nb = Math.max(1, parNiveau(x).length);
    var a = mk('a', 'pc-matiere' + (n === nb ? ' fini' : ''));
    a.href = lienParcours(s);
    a.appendChild(mk('span', 'pc-m-emoji', emoji));
    var mots = mk('span', 'pc-m-mots');
    mots.appendChild(mk('span', 'pc-m-titre', titre));
    if (sous) mots.appendChild(mk('span', 'pc-m-sous', sous));
    var barre = mk('span', 'pc-barre pc-m-barre');
    var rempli = mk('span');
    rempli.style.width = Math.round(n / nb * 100) + '%';
    barre.appendChild(rempli);
    mots.appendChild(barre);
    a.appendChild(mots);
    a.appendChild(mk('span', 'pc-m-compte', n === nb ? '✓' : n + '/' + nb));
    return a;
  };
  // Son campus, sa formation, puis sa classe : une question à la fois (Timo, 23 déc.). Classes : _data/cursus.json.
  var CAMPUS = { cachan: 'Cachan', troyes: 'Troyes', dijon: 'Dijon', orleans: 'Orléans' };
  var FORMATIONS = ['pge', 'bachelor', 'archi'];
  var choisirCursus = function (zone, campus, formation) {
    zone.replaceChildren();
    var ligne = function (titre, valeurs, nom, actif, suite) {
      zone.appendChild(mk('p', 'pc-q', titre));
      var l = mk('div', 'pc-puces');
      valeurs.forEach(function (v) {
        var b = bouton('pc-puce', nom(v));
        if (actif !== undefined) b.setAttribute('aria-pressed', String(v === actif));
        b.addEventListener('click', function () { suite(v); });
        l.appendChild(b);
      });
      zone.appendChild(l);
    };
    ligne(tx('ton_campus'), Object.keys(CAMPUS), function (c) { return CAMPUS[c]; }, campus || null, function (c) { choisirCursus(zone, c); });
    if (!campus) return;
    var ici2 = Object.keys(cursusData).filter(function (c) { return cursusData[c].campus === campus; });
    var formations = FORMATIONS.filter(function (f) { return ici2.some(function (c) { return cursusData[c].formation === f; }); });
    if (formations.length > 1) ligne(tx('ta_formation'), formations, function (f) { return tx('f_' + f); }, formation || null, function (f) { choisirCursus(zone, campus, f); });
    else formation = formations[0];
    if (!formation) return;
    var classes = ici2.filter(function (c) { return cursusData[c].formation === formation; });
    var garder = function (c) { ecrireLs(CURSUS, JSON.stringify({ cursus: c, annee: cursusData[c].annee || 0 })); accueil(); };
    var nomClasse = function (c) { return cursusData[c].formation === 'autre' ? tx('autre_classe') : cursusData[c].nom ? cursusData[c].classe + ' · ' + cursusData[c].nom : cursusData[c].classe; };
    zone.appendChild(mk('p', 'pc-q', tx('ta_classe')));
    [1, 2, 3, 0].forEach(function (n) {
      var l = classes.filter(function (c) { return (cursusData[c].annee || 0) === n; });
      if (!n) l.push('autre-' + campus);
      if (!l.length) return;
      var g = mk('div', 'pc-puces pc-puces-annee');
      if (n) g.appendChild(mk('span', 'pc-annee', tx('annee' + n)));
      l.forEach(function (c) {
        var b = bouton('pc-puce pc-puce-cursus', nomClasse(c));
        b.addEventListener('click', function () { garder(c); });
        g.appendChild(b);
      });
      zone.appendChild(g);
    });
  };
  /* ---------- L'agenda gardé sur l'appareil (agenda.js) : prochain cours et prochain partiel de chaque matière ---------- */
  var langue = document.documentElement.lang || 'fr';
  var fmt = function (o) { try { return new Intl.DateTimeFormat(langue, o); } catch (e) { return new Intl.DateTimeFormat('fr', o); } };
  var fHeure = fmt({ hour: '2-digit', minute: '2-digit' }), fJour = fmt({ weekday: 'long' }), fDate = fmt({ day: 'numeric', month: 'short' });
  var minuit = function (d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  var dansJours = function (d) { return Math.round((minuit(d) - minuit(new Date())) / 864e5); };
  var quand = function (d) {
    var n = dansJours(d);
    if (n <= 0) return fHeure.format(d);
    if (n === 1) { try { return new Intl.RelativeTimeFormat(langue, { numeric: 'auto' }).format(1, 'day') + ', ' + fHeure.format(d); } catch (e) { /* rien */ } }
    return n < 7 ? fJour.format(d) + ', ' + fHeure.format(d) : fDate.format(d);
  };
  var VIDES = /^(and|the|for|other|with|des|les|une|dans|pour|avec|cm|td|tp|ed|cours|class|lecture|exam|examen|partiel|ds|final|midterm|principles|principes|introduction|project|projects|projet|structures?)$/;
  var EVAL = /\b(exam(en)?s?|[ée]val(uation)?s?|partiels?|ds|contr[ôo]les?|soutenances?|rattrapages?|midterm|assessment)\b/i;
  var mots = function (t) {
    return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(function (x) { return x.length > 2 && !VIDES.test(x); });
  };
  var lireCours = function () {
    try {
      var c = JSON.parse(lireLs('impact-agenda-cours') || 'null');
      var l = (c && c.d && c.d.evenements) || [], t = Date.now();
      return l.map(function (e) { return { d: new Date(e.debut), titre: String(e.titre || ''), mots: mots(e.titre) }; })
        .filter(function (e) { return e.d.getTime() > t && e.mots.length; }).sort(function (a, b) { return a.d - b.d; });
    } catch (e) { return []; }
  };
  // Un cours de l'agenda va avec une matière quand la plupart de ses mots s'y retrouvent (« TD - Geotechnics »).
  var pourMatiere = function (cours, m) {
    var ref = mots(m.titre + ' ' + m.id);
    return cours.filter(function (c) { return c.mots.filter(function (x) { return ref.indexOf(x) !== -1; }).length / c.mots.length >= 0.6; });
  };

  /* ---------- Mes matières ---------- */
  // Les leçons d'une matière : le cours, puis la préparation du partiel.
  var lecons = function (m) {
    var l = [];
    ['cours-' + m.id, 'partiel-' + m.id].forEach(function (s) {
      if (!visible(s)) return;
      var pr = lireProg(s);
      tous[s].modules.forEach(function (x) { l.push({ slug: s, partiel: tous[s].type === 'partiel', mod: x, fait: !!pr.fait[x.id] }); });
    });
    return l;
  };
  var matieresDe = function (choix) {
    var C = cursusData[choix.cursus], cours = lireCours();
    var S = (C.semestres || []).filter(function (x) { return x.id === C.semestre_actuel; })[0] || (C.semestres || [])[0] || { matieres: [] };
    return S.matieres.map(function (m) {
      var l = lecons(m), dates = pourMatiere(cours, m);
      return {
        id: m.id, titre: m.titre, lecons: l, faites: l.filter(function (x) { return x.fait; }).length,
        cours: dates.filter(function (c) { return !EVAL.test(c.titre); })[0] || null,
        partiel: dates.filter(function (c) { return EVAL.test(c.titre); })[0] || null
      };
    });
  };
  // La leçon du jour : un partiel dans les trois semaines, sinon le prochain cours, sinon là où l'élève s'était arrêté.
  var duJour = function (liste) {
    var l = liste.filter(function (m) { return m.faites < m.lecons.length; });
    if (!l.length) return null;
    var par = function (k, max) {
      return l.filter(function (m) { return m[k] && dansJours(m[k].d) <= max; }).sort(function (a, b) { return a[k].d - b[k].d; })[0];
    };
    var x = par('partiel', 21), raison = '';
    if (x) raison = tx('raison_partiel', { d: quand(x.partiel.d) });
    else if ((x = par('cours', 7))) raison = tx('raison_cours', { d: quand(x.cours.d) });
    else {
      var dernier = String(lireLs(DERNIER) || '').replace(/^(cours|partiel)-/, '');
      x = l.filter(function (m) { return m.id === dernier; })[0] || l.filter(function (m) { return m.faites; })[0] || l[0];
    }
    var reste = x.lecons.filter(function (y) { return !y.fait; });
    // Partiel proche : d'abord les leçons de partiel.
    return { m: x, l: (raison && x.partiel && dansJours(x.partiel.d) <= 21 && reste.filter(function (y) { return y.partiel; })[0]) || reste[0], raison: raison };
  };
  var lancer = function (l) {
    P = tous[l.slug];
    prog = lireProg(P.slug);
    ecrireLs(DERNIER, P.slug);
    depuisAccueil = true;
    lecon(l.mod);
  };
  var aujourdhui = function () { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  var carteDuJour = function (j) {
    var fait = lireLs(DU_JOUR) === aujourdhui();
    var c = mk('section', 'pc-jour' + (fait ? ' pc-jour-fait' : ''));
    var t = mk('div', 'pc-jour-mots');
    t.appendChild(mk('p', 'pc-jour-l', tx(fait ? 'du_jour_fait' : 'du_jour')));
    t.appendChild(mk('h2', 'pc-jour-t', j.l.mod.titre));
    t.appendChild(mk('p', 'pc-jour-s', [j.m.titre, j.raison].filter(Boolean).join(' · ')));
    c.appendChild(t);
    var b = bouton('pc-jour-b', tx(fait ? 'encore' : 'commencer'));
    b.addEventListener('click', function () { lancer(j.l); });
    c.appendChild(b);
    return c;
  };
  var large = window.matchMedia('(min-width: 860px)');
  var ouverte = null; // matière dont on voit les leçons
  var teteClasse = function (zone, C) {
    var tete = mk('div', 'pc-cursus');
    tete.appendChild(mk('h2', 'pc-soustitre', tx('puce_matieres')));
    tete.appendChild(mk('span', 'pc-classe', C.formation === 'autre' ? CAMPUS[C.campus] : [C.classe, CAMPUS[C.campus]].filter(Boolean).join(' · ')));
    var ch = bouton('pc-changer', tx('changer'));
    ch.addEventListener('click', function () { oublierLs(CURSUS); accueil(); });
    tete.appendChild(ch);
    zone.appendChild(tete);
  };
  // Les matières d'une classe sans leçons d'Impact : celles de son emploi du temps, avec le prochain cours et le prochain partiel.
  var PREFIXE = /^\s*(cm|td|tp|ed|projet|[ée]val)\b.*?\s-\s+/i;
  var matieresAgenda = function () {
    var par = {}, l = [];
    lireCours().forEach(function (c) {
      if (!PREFIXE.test(c.titre)) return;
      var ev = /^\s*[ée]val/i.test(c.titre) || EVAL.test(c.titre);
      var t = c.titre.replace(PREFIXE, '').replace(/^session\b.*?\s-\s+/i, '').trim(), k = mots(t).join(' ');
      if (!k) return;
      if (!par[k]) { par[k] = { titre: t, cours: null, partiel: null }; l.push(par[k]); }
      if (ev) par[k].partiel = par[k].partiel || c; else par[k].cours = par[k].cours || c;
    });
    return l.sort(function (a, b) { return (a.partiel ? a.partiel.d.getTime() : 9e15) - (b.partiel ? b.partiel.d.getTime() : 9e15) || a.titre.localeCompare(b.titre, langue); });
  };
  var aDesLecons = function (choix) { return matieresDe(choix).some(function (m) { return m.lecons.length; }); };
  var maClasse = function (zone, choix) {
    teteClasse(zone, cursusData[choix.cursus]);
    var l = matieresAgenda();
    if (l.length) {
      var ul = mk('ul', 'pc-liste pc-agenda');
      l.forEach(function (m) {
        var li = mk('li', 'pc-mat pc-mat-fixe');
        li.appendChild(mk('span', 'pc-mat-t', m.titre));
        if (m.partiel) li.appendChild(mk('span', 'pc-mat-e pc-mat-partiel', tx('raison_partiel', { d: dansJours(m.partiel.d) < 7 ? quand(m.partiel.d) : fDate.format(m.partiel.d) })));
        else if (m.cours) li.appendChild(mk('span', 'pc-mat-e', tx('raison_cours', { d: quand(m.cours.d) })));
        ul.appendChild(li);
      });
      zone.appendChild(ul);
    } else {
      var p = mk('p', 'pc-vide', tx('relier_agenda') + ' ');
      var a = mk('a', '', tx('ouvrir_agenda'));
      a.href = '../evenements/';
      p.appendChild(a);
      zone.appendChild(p);
    }
    // Les leçons déjà écrites restent ouvertes à toutes les classes.
    var avec = Object.keys(cursusData).filter(function (c) { return aDesLecons({ cursus: c }); })[0];
    if (avec) {
      zone.appendChild(mk('h2', 'pc-soustitre pc-ouvertes', tx('lecons_ouvertes')));
      mesMatieres(zone, { cursus: avec }, true);
    }
  };
  // emprunt : les leçons d'une autre classe, sans l'en-tête ni la leçon du jour.
  var mesMatieres = function (zone, choix, emprunt) {
    var C = cursusData[choix.cursus], liste = matieresDe(choix);
    var prets = liste.filter(function (m) { return m.lecons.length; }), attente = emprunt ? [] : liste.filter(function (m) { return !m.lecons.length; });
    var j = emprunt ? null : duJour(prets);
    if (j) zone.appendChild(carteDuJour(j));
    if (!emprunt) teteClasse(zone, C);
    var deux = mk('div', 'pc-duo'), ul = mk('ul', 'pc-liste'), fil = mk('section', 'pc-fil');
    var lignes = {};
    // Les partiels qui arrivent en premier, puis l'ordre du programme.
    prets.sort(function (a, b) { return (a.partiel ? a.partiel.d.getTime() : 9e15) - (b.partiel ? b.partiel.d.getTime() : 9e15); });
    var placer = function () {
      Object.keys(lignes).forEach(function (id) { lignes[id].b.setAttribute('aria-expanded', String(id === ouverte)); });
      fil.hidden = !lignes[ouverte];
      if (fil.hidden) return;
      if (large.matches) deux.appendChild(fil); else lignes[ouverte].li.appendChild(fil);
      fil.replaceChildren();
      var m = lignes[ouverte].m, suivante = m.lecons.filter(function (x) { return !x.fait; })[0], n = 0;
      if (large.matches) fil.appendChild(mk('h3', 'pc-soustitre', m.titre));
      [false, true].forEach(function (part) {
        var l = m.lecons.filter(function (x) { return x.partiel === part; });
        if (!l.length) return;
        if (part) fil.appendChild(mk('p', 'pc-fil-p', tx('prepa_partiel')));
        var ol = mk('ol', 'pc-fil-l');
        l.forEach(function (x) {
          n++;
          var li = mk('li', x.fait ? 'fait' : x === suivante ? 'actuel' : '');
          var b = bouton('pc-fil-b');
          b.appendChild(mk('span', 'pc-fil-r', x.fait ? '✓' : x === suivante ? '▶' : String(n)));
          b.appendChild(mk('span', 'pc-fil-t', x.mod.titre));
          if (x.fait) b.setAttribute('aria-label', x.mod.titre + ' ' + tx('termine'));
          b.addEventListener('click', function () { lancer(x); });
          li.appendChild(b);
          ol.appendChild(li);
        });
        fil.appendChild(ol);
      });
    };
    prets.forEach(function (m) {
      var li = mk('li'), b = bouton('pc-mat');
      b.appendChild(mk('span', 'pc-mat-t', m.titre));
      var fini = m.faites === m.lecons.length;
      b.appendChild(m.partiel && !fini ? mk('span', 'pc-mat-e pc-mat-partiel', tx('raison_partiel', { d: dansJours(m.partiel.d) < 7 ? quand(m.partiel.d) : fDate.format(m.partiel.d) }))
        : mk('span', 'pc-mat-e', fini ? tx('fini') : m.faites ? tx('n_sur', { n: m.faites, t: m.lecons.length }) : tx('a_commencer')));
      var barre = mk('span', 'pc-barre'), r = mk('span');
      r.style.width = Math.round(m.faites / m.lecons.length * 100) + '%';
      barre.appendChild(r);
      b.appendChild(barre);
      b.addEventListener('click', function () { ouverte = ouverte === m.id && !large.matches ? null : m.id; placer(); });
      li.appendChild(b);
      ul.appendChild(li);
      lignes[m.id] = { li: li, b: b, m: m };
    });
    if (!prets.length) zone.appendChild(mk('p', 'pc-vide', tx('bientot_cursus')));
    var gauche = mk('div');
    gauche.appendChild(ul);
    if (listePartiels(choix).length) {
      var eb = bouton('pc-mat pc-examen');
      eb.appendChild(mk('span', 'pc-mat-t', tx('examen_blanc')));
      eb.appendChild(mk('span', 'pc-mat-s', tx('examen_d')));
      eb.addEventListener('click', function () { examenBlanc(choix); });
      gauche.appendChild(eb);
    }
    if (attente.length) {
      var d = mk('details', 'pc-attente');
      d.appendChild(mk('summary', '', tx('bientot') + ' (' + attente.length + ')'));
      var ua = mk('ul');
      attente.forEach(function (m) { ua.appendChild(mk('li', '', m.titre)); });
      d.appendChild(ua);
      gauche.appendChild(d);
    }
    deux.appendChild(gauche);
    zone.appendChild(deux);
    if (!lignes[ouverte]) ouverte = large.matches && prets.length ? (j ? j.m.id : prets[0].id) : null;
    placer();
    surLargeur = function () { if (deux.isConnected) { if (!ouverte && large.matches && prets.length) ouverte = prets[0].id; placer(); } };
  };
  var surLargeur = null;
  if (large.addEventListener) large.addEventListener('change', function () { if (surLargeur) surLargeur(); });
  var listePartiels = function (choix) { return choix ? Object.keys(tous).filter(function (s) { return visible(s) && tous[s].type === 'partiel' && tous[s].cursus === choix.cursus; }) : []; };
  // Classement : podium par pseudo, mon cursus ou tous ; points des parcours et des jeux.
  var classement = function (zone, choix) {
    var IP = window.ImpactPoints;
    if (!IP || !IP.connecte()) return;
    var tousCursus = !choix;
    var dessiner = function (l) {
      zone.replaceChildren();
      if (!l || !l.length) { zone.appendChild(mk('p', 'pc-vide', tx('classement_vide'))); return; }
      var tete = mk('div', 'pc-classement-tete');
      if (choix) {
        var bas = mk('div', 'pc-puces pc-classement-choix');
        [[false, cursusData[choix.cursus] ? (/^PGE\d$/.test(cursusData[choix.cursus].classe) ? cursusData[choix.cursus].classe + ' ' + CAMPUS[cursusData[choix.cursus].campus] : cursusData[choix.cursus].classe) : ''], [true, tx('tous')]].forEach(function (o) {
          var b = bouton('pc-puce', o[1]);
          b.setAttribute('aria-pressed', String(tousCursus === o[0]));
          b.addEventListener('click', function () { tousCursus = o[0]; charger(); });
          bas.appendChild(b);
        });
        tete.appendChild(bas);
      }
      zone.appendChild(tete);
      var podium = mk('ol', 'pc-podium');
      [1, 0, 2].forEach(function (i) {
        var x = l.filter(function (y) { return Number(y.rang) <= 3; })[i];
        if (!x) return;
        var li = mk('li', 'pc-podium-' + (i + 1) + (x.moi ? ' moi' : ''));
        li.appendChild(mk('span', 'pc-podium-medaille', ['🥇', '🥈', '🥉'][Math.min(2, Number(x.rang) - 1)]));
        li.appendChild(mk('span', 'pc-podium-nom', x.pseudo));
        li.appendChild(mk('span', 'pc-podium-pts', tx('pts', { n: x.points })));
        li.appendChild(mk('span', 'pc-podium-marche'));
        podium.appendChild(li);
      });
      zone.appendChild(podium);
      var reste = l.filter(function (y) { return Number(y.rang) > 3; });
      if (reste.length) {
        var ol = mk('ol', 'pc-rangs');
        reste.forEach(function (x) {
          var li = mk('li', x.moi ? 'moi' : '');
          li.appendChild(mk('span', 'pc-rang', String(x.rang)));
          li.appendChild(mk('span', 'pc-rang-nom', x.pseudo));
          li.appendChild(mk('span', 'pc-rang-pts', tx('pts', { n: x.points })));
          ol.appendChild(li);
        });
        zone.appendChild(ol);
      }
    };
    var charger = function () { IP.top(tousCursus || !choix ? '' : choix.cursus).then(dessiner); };
    charger();
  };
  var enTete = function (titre) {
    var ret = mk('a', 'pc-retour', '← ' + tx('retour'));
    ret.href = VUES.cours;
    racine.appendChild(ret);
    racine.appendChild(mk('h1', 'pc-accueil-t', titre));
  };
  // Le haut de l'onglet : titre, « Mes matières » ou « Entreprises », jeux et classement.
  var haut = function (active) {
    var t = mk('div', 'pc-vue-tete');
    t.appendChild(mk('h1', 'pc-accueil-t', tx('titre')));
    var p = mk('div', 'pc-choix');
    p.setAttribute('role', 'group');
    [['cours', 'puce_matieres'], ['entreprise', 'puce_entreprises']].forEach(function (o) {
      var b = bouton('pc-puce', tx(o[1]));
      b.setAttribute('aria-pressed', String(active === o[0]));
      b.addEventListener('click', function () {
        vue = o[0];
        try { window.history.replaceState(null, '', VUES[vue]); } catch (e) { /* rien */ }
        accueil();
      });
      p.appendChild(b);
    });
    t.appendChild(p);
    var outils = mk('div', 'pc-outils');
    if (active === 'cours' && window.ImpactPoints && window.ImpactPoints.connecte()) {
      var coupe = mk('a', 'pc-outil', '🏆');
      coupe.href = VUES.classement;
      coupe.setAttribute('aria-label', tx('classement'));
      coupe.title = tx('classement');
      outils.appendChild(coupe);
    }
    var jeux = mk('a', 'pc-outil', '🎲');
    jeux.href = '../jeux/';
    jeux.setAttribute('aria-label', tx('jeux'));
    jeux.title = tx('jeux');
    outils.appendChild(jeux);
    t.appendChild(outils);
    racine.appendChild(t);
  };
  var listeEntreprises = function () { return Object.keys(tous).filter(function (s) { return visible(s) && !estAcademique(tous[s]); }); };
  var contexte = function (c) { racine.className = 'parcours pc-v-' + c; };
  /* ---------- Réservé aux élèves ESTP (Timo 22 déc.) : cours, partiels et classement ----------
     Les parcours entreprises restent ouverts à tous. On montre l'encart « Réservé aux élèves ESTP » à la place. */
  var RES = lireJson('parcours-reserve');
  var dejaEleve = lireLs('impact-eleve') === '1';
  var verrouiller = function (connecte) {
    racine.replaceChildren();
    contexte('reserve');
    haut('cours');
    var sec = mk('section', 'sheet verrou-estp pc-reserve');
    var ico = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ico.setAttribute('class', 'verrou-ico'); ico.setAttribute('viewBox', '0 0 24 24'); ico.setAttribute('aria-hidden', 'true');
    var r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    [['x', '5'], ['y', '11'], ['width', '14'], ['height', '10'], ['rx', '2']].forEach(function (x) { r.setAttribute(x[0], x[1]); });
    var pa = document.createElementNS('http://www.w3.org/2000/svg', 'path'); pa.setAttribute('d', 'M8 11V8a4 4 0 0 1 8 0v3');
    ico.appendChild(r); ico.appendChild(pa); sec.appendChild(ico);
    sec.appendChild(mk('h2', 'sheet-title', RES.titre || ''));
    sec.appendChild(mk('p', '', tx('reserve_texte')));
    var a = mk('a', 'btn primary', connecte ? RES.btn : RES.connexion);
    a.href = connecte ? '../mon-profil/#ecole' : '../mon-profil/';
    // Après la connexion, retour sur l'onglet Parcours.
    a.addEventListener('click', function () { ecrireLs('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); });
    sec.appendChild(a);
    racine.appendChild(sec);
  };
  // suite() n'est lancée que pour un élève ESTP vérifié.
  var reserve = function (suite) {
    var IP = window.ImpactPoints;
    if (!IP) return suite();
    if (dejaEleve) {
      suite();
      IP.eleve().then(function (ok) { if (ok === false) { dejaEleve = false; verrouiller(IP.connecte()); } });
      return;
    }
    if (!IP.connecte()) return verrouiller(false);
    verrouiller(true);
    IP.eleve().then(function (ok) { if (ok === true) { dejaEleve = true; racine.replaceChildren(); suite(); } });
  };

  var accueil = function () {
    P = null;
    document.title = titrePage;
    racine.replaceChildren();
    depuisAccueil = false;
    if (vue === 'entreprise') return vueEntreprise();
    if (vue === 'classement') return reserve(vueClassement);
    if (vue === 'cours' || dejaEleve) return reserve(vueCours);
    // Visiteur ou compte pas encore vérifié : les parcours entreprises, ouverts à tous. Un élève vérifié passe à ses matières.
    vueEntreprise();
    var IP = window.ImpactPoints;
    if (IP && IP.connecte()) IP.eleve().then(function (ok) { if (ok === true && !vue && !P) { dejaEleve = true; accueil(); } });
  };
  var vueCours = function () {
    contexte('cours');
    haut('cours');
    var choix = lireCursus();
    var zone = mk('div', 'pc-zone-cours');
    racine.appendChild(zone);
    if (!choix) choisirCursus(zone); else if (aDesLecons(choix)) mesMatieres(zone, choix); else maClasse(zone, choix);
  };
  var vueClassement = function () {
    contexte('classement');
    enTete(tx('classement'));
    var zone = mk('div', 'pc-zone-classement');
    racine.appendChild(zone);
    classement(zone, lireCursus());
  };
  var vueEntreprise = function () {
    contexte('entreprise');
    haut('entreprise');
    var liste = listeEntreprises();
    if (!liste.length) { racine.appendChild(mk('p', 'pc-vide', tx('entreprises_vide'))); return; }
    var g = mk('div', 'pc-matieres pc-matieres-duo');
    liste.forEach(function (s) { g.appendChild(carteMini(s, tous[s].badge_final ? tous[s].badge_final.emoji : '🏗️', tous[s].titre, tous[s].guide ? tous[s].guide.nom : '')); });
    racine.appendChild(g);
  };

  /* ---------- La carte du parcours ---------- */
  var carte = function () {
    ici = estAcademique(P) ? VUES.cours : VUES.entreprise;
    racine.replaceChildren();
    contexte(P.type === 'partiel' ? 'partiels' : P.type === 'cours' ? 'cours' : 'entreprise');
    var tete = mk('header', 'pc-tete');
    var ret = mk('a', 'pc-retour', '← ' + tx('retour'));
    ret.href = ici;
    tete.appendChild(ret);
    var guide = mk('div', 'pc-guide');
    var lg = logoGuide('pc-guide-logo');
    if (lg) guide.appendChild(lg);
    guide.appendChild(mk('span', '', P.guide.phrase));
    tete.appendChild(guide);
    tete.appendChild(mk('h1', 'pc-titre', P.titre));
    tete.appendChild(mk('p', 'pc-sous', P.sous_titre));
    racine.appendChild(tete);

    // XP, niveau, badges
    var nv = niveau(prog.xp);
    var stats = mk('div', 'pc-stats');
    var xp = mk('div', 'pc-stat');
    xp.appendChild(mk('span', 'pc-stat-v', String(prog.xp)));
    xp.appendChild(mk('span', 'pc-stat-l', 'XP'));
    var lv = mk('div', 'pc-stat pc-stat-niveau');
    lv.appendChild(mk('span', 'pc-stat-v', nv.nom));
    var barre = mk('span', 'pc-barre');
    var rempli = mk('span');
    rempli.style.width = (nv.vers ? Math.min(100, Math.round((prog.xp - nv.depuis) / (nv.vers - nv.depuis) * 100)) : 100) + '%';
    barre.appendChild(rempli);
    lv.appendChild(barre);
    lv.appendChild(mk('span', 'pc-stat-l', nv.vers ? tx('xp_avant', { n: nv.vers - prog.xp, niv: nv.suivantNom }) : tx('niveau_max')));
    var bd = mk('div', 'pc-stat');
    bd.appendChild(mk('span', 'pc-stat-v', nbFaits() + '/' + parNiveau(P).length));
    bd.appendChild(mk('span', 'pc-stat-l', tx('badges')));
    stats.appendChild(xp); stats.appendChild(lv); stats.appendChild(bd);
    racine.appendChild(stats);
    if (P.type === 'partiel') {
      var niv = mk('div', 'pc-puces pc-niveaux');
      [[0, 'niveau_tous'], [1, 'niveau1'], [2, 'niveau2']].forEach(function (o) {
        var b = bouton('pc-puce', tx(o[1]));
        b.setAttribute('aria-pressed', String((Number(filtres.niveau) || 0) === o[0]));
        b.addEventListener('click', function () { filtres.niveau = o[0]; garderFiltres(); carte(); });
        niv.appendChild(b);
      });
      racine.appendChild(niv);
    }

    // Le chemin
    var chemin = mk('ol', 'pc-chemin');
    var actuelTrouve = false;
    var mods = parNiveau(P);
    mods.forEach(function (m, i) {
      var fait = !!prog.fait[m.id];
      var actuel = !fait && !actuelTrouve;
      if (actuel) actuelTrouve = true;
      var li = mk('li', 'pc-noeud' + (fait ? ' fait' : actuel ? ' actuel' : ' verrou'));
      // Toute la ligne se touche : numéro (ou ✓), titre, puis badge gagné ou « Commencer ».
      var b = bouton('pc-ligne');
      b.appendChild(mk('span', 'pc-rond', fait ? '✓' : String(i + 1).padStart(2, '0')));
      var mots = mk('span', 'pc-n-mots');
      mots.appendChild(mk('span', 'pc-nom', m.titre));
      if (fait) mots.appendChild(mk('span', 'pc-badge-mini', m.emoji + ' ' + m.badge));
      b.appendChild(mots);
      // Action à droite, sous le pouce (Timo, 20 déc.).
      if (actuel) b.appendChild(mk('span', 'pc-bulle', i === 0 && !prog.xp ? tx('commencer') : tx('suivant')));
      else if (fait) b.appendChild(mk('span', 'pc-refaire', '↻'));
      b.setAttribute('aria-label', m.titre + (fait ? ' ' + tx('termine') : actuel ? '' : ' ' + tx('verrouille')));
      if (fait || actuel) b.addEventListener('click', function () { lecon(m); });
      else b.disabled = true;
      li.appendChild(b);
      chemin.appendChild(li);
    });
    // Badge final
    var fini = nbFaits() === mods.length;
    var tro = mk('li', 'pc-noeud pc-trophee' + (fini ? ' fait' : ' verrou'));
    var tb = mk('span', 'pc-ligne');
    tb.appendChild(mk('span', 'pc-rond', fini ? P.badge_final.emoji : '★'));
    var tm = mk('span', 'pc-n-mots');
    tm.appendChild(mk('span', 'pc-nom', P.badge_final.nom));
    tb.appendChild(tm);
    tro.appendChild(tb);
    chemin.appendChild(tro);
    var zone = mk('div', 'pc-zone');
    zone.appendChild(chemin);
    racine.appendChild(zone);

    // Fin : une matière révisée, ou les offres de l'entreprise guide
    var de = P.guide.de || ('de ' + P.guide.nom);
    if (P.type === 'cours' || P.type === 'partiel') {
      if (fini) {
        var finC = mk('section', 'pc-fin');
        finC.appendChild(mk('p', 'pc-fin-emoji', P.badge_final.emoji));
        finC.appendChild(mk('h2', '', tx('cours_fini')));
        var r2 = mk('a', 'btn primary pc-gros', tx('retour_cours'));
        r2.href = ici;
        finC.appendChild(r2);
        racine.appendChild(finC);
      }
    } else if (fini) {
      var fin = mk('section', 'pc-fin');
      fin.appendChild(mk('p', 'pc-fin-emoji', P.badge_final.emoji));
      fin.appendChild(mk('h2', '', tx('fini_t')));
      fin.appendChild(mk('p', '', tx('offres_debloquees', { de: de })));
      var a = mk('a', 'btn primary pc-gros', tx('voir_offres', { de: de }));
      a.href = ficheGuide();
      fin.appendChild(a);
      racine.appendChild(fin);
    } else {
      racine.appendChild(mk('p', 'pc-offres-verrou', '🔒 ' + tx('offres_verrou', { de: de })));
    }
  };

  /* ---------- Examen blanc (Timo, 20 déc.) ----------
     L'élève choisit la matière et le nombre de questions. Pas de correction pendant l'examen :
     à la fin, la note sur 20, ce qu'il faut réviser (modules) et un bouton pour revoir ses erreurs (avec correction). */
  var examenBlanc = function (choix) {
    var slugs = listePartiels(choix);
    var pool = function (mat) {
      var l = [];
      slugs.filter(function (s) { return !mat || tous[s].matiere === mat; }).forEach(function (s) {
        tous[s].modules.forEach(function (m) {
          m.etapes.forEach(function (e) { if (e.type === 'qcm' || e.type === 'vf') l.push({ e: e, slug: s, mod: m }); });
        });
      });
      return l;
    };
    var fond = mk('div', 'pc-lecon pc-v-partiels');
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-label', tx('examen_blanc'));
    var haut = mk('div', 'pc-l-haut');
    var quitter = bouton('pc-quitter', '✕');
    quitter.setAttribute('aria-label', tx('quitter'));
    var pb = mk('div', 'pc-l-prog');
    var pbr = mk('span');
    pb.appendChild(pbr);
    var compteur = mk('span', 'pc-l-xp', '');
    haut.appendChild(quitter); haut.appendChild(pb); haut.appendChild(compteur);
    var corps = mk('div', 'pc-l-corps');
    var bas = mk('div', 'pc-l-bas');
    var action = bouton('pc-l-action', tx('commencer'));
    bas.appendChild(action);
    fond.appendChild(haut); fond.appendChild(corps); fond.appendChild(bas);
    document.body.appendChild(fond);
    document.documentElement.classList.add('pc-lecon-ouverte');
    var fermer = function () { fond.remove(); document.documentElement.classList.remove('pc-lecon-ouverte'); };
    quitter.addEventListener('click', fermer);
    var suite = null;
    action.addEventListener('click', function () { if (suite) suite(); });

    // 1. Réglages : matière et nombre de questions
    var mat = '', nb = 20;
    var reglages = function () {
      corps.replaceChildren();
      corps.appendChild(mk('p', 'pc-l-type', tx('examen_d')));
      corps.appendChild(mk('h2', 'pc-l-q', tx('examen_blanc')));
      var C = cursusData[choix.cursus] || {};
      var info = {};
      (C.semestres || []).forEach(function (S) { S.matieres.forEach(function (m) { info[m.id] = m; }); });
      corps.appendChild(mk('p', 'pc-q', tx('matiere')));
      var mats = mk('div', 'pc-puces pc-puces-col');
      [['', tx('toutes_matieres')]].concat(slugs.map(function (s) { return [tous[s].matiere, (info[tous[s].matiere] || {}).titre || tous[s].titre]; })).forEach(function (o) {
        var b = bouton('pc-puce', o[1]);
        b.setAttribute('aria-pressed', String(mat === o[0]));
        b.addEventListener('click', function () { mat = o[0]; reglages(); });
        mats.appendChild(b);
      });
      corps.appendChild(mats);
      var max = pool(mat).length;
      corps.appendChild(mk('p', 'pc-q', tx('nb_questions')));
      var nbs = mk('div', 'pc-puces');
      var options = [10, 20, 30].filter(function (n) { return n < max; }).concat([max]);
      if (options.indexOf(nb) === -1) nb = options.filter(function (n) { return n <= 20; }).pop() || options[0];
      options.forEach(function (n) {
        var b = bouton('pc-puce', n === max ? tx('toutes_questions', { n: max }) : String(n));
        b.setAttribute('aria-pressed', String(nb === n));
        b.addEventListener('click', function () { nb = n; reglages(); });
        nbs.appendChild(b);
      });
      corps.appendChild(nbs);
      action.textContent = tx('commencer');
      action.disabled = !max;
      suite = function () { passer(melanger(pool(mat)).slice(0, nb)); };
    };

    // 2. Les questions, sans correction
    var passer = function (qs) {
      var i = 0;
      var question = function () {
        corps.replaceChildren();
        corps.scrollTop = 0;
        pbr.style.width = Math.round(i / qs.length * 100) + '%';
        compteur.textContent = (i + 1) + '/' + qs.length;
        if (i >= qs.length) return resultat(qs);
        var q = qs[i], e = q.e, vf = e.type === 'vf';
        corps.appendChild(mk('p', 'pc-l-type', q.mod.titre));
        corps.appendChild(mk('h2', 'pc-l-q', vf ? e.affirmation : e.question));
        var choixQ = vf ? [{ t: tx('vrai'), ok: e.vrai === true }, { t: tx('faux'), ok: e.vrai === false }]
          : melanger(e.choix.map(function (t, k) { return { t: t, ok: k === e.bonne }; }));
        var liste = mk('div', 'pc-l-choix' + (vf ? ' pc-l-vf' : ''));
        choixQ.forEach(function (c) {
          var b = bouton('pc-l-option', c.t);
          b.setAttribute('aria-pressed', 'false');
          b.addEventListener('click', function () {
            Array.prototype.forEach.call(liste.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
            b.setAttribute('aria-pressed', 'true');
            q.juste = c.ok;
            action.disabled = false;
          });
          liste.appendChild(b);
        });
        corps.appendChild(liste);
        action.textContent = i === qs.length - 1 ? tx('terminer') : tx('suivant');
        action.disabled = true;
        suite = function () { i++; question(); };
      };
      question();
    };

    // 3. Résultat : note sur 20, à réviser, revoir ses erreurs
    var resultat = function (qs) {
      pbr.style.width = '100%';
      compteur.textContent = '';
      var bonnes = qs.filter(function (q) { return q.juste; }).length;
      var note = Math.round(bonnes / qs.length * 40) / 2;
      var f = mk('div', 'pc-l-fin pc-examen-fin');
      f.appendChild(mk('p', 'pc-q', tx('ta_note')));
      var n = mk('p', 'pc-note');
      n.appendChild(mk('span', 'pc-note-v', String(note).replace('.', ',')));
      n.appendChild(mk('span', 'pc-note-sur', '/20'));
      f.appendChild(n);
      f.appendChild(mk('p', 'pc-m-sous', tx('bonnes', { n: bonnes, t: qs.length })));
      corps.replaceChildren(f);
      var faux = qs.filter(function (q) { return !q.juste; });
      if (!faux.length) {
        corps.appendChild(mk('p', 'pc-vide', tx('aucune_erreur')));
        action.textContent = tx('continuer');
        suite = fermer;
        return;
      }
      // Modules à réviser, du plus d'erreurs au moins
      var parMod = {};
      faux.forEach(function (q) { var k = q.slug + '|' + q.mod.id; (parMod[k] = parMod[k] || { q: q, n: 0 }).n++; });
      corps.appendChild(mk('h3', 'pc-section-t pc-a-reviser', tx('a_reviser')));
      var g = mk('div', 'pc-matieres');
      Object.keys(parMod).map(function (k) { return parMod[k]; }).sort(function (a, b) { return b.n - a.n; }).forEach(function (x) {
        var a = mk('a', 'pc-matiere');
        a.href = lienParcours(x.q.slug);
        a.appendChild(mk('span', 'pc-m-emoji', x.q.mod.emoji || '📌'));
        var mots = mk('span', 'pc-m-mots');
        mots.appendChild(mk('span', 'pc-m-titre', x.q.mod.titre));
        mots.appendChild(mk('span', 'pc-m-sous', tous[x.q.slug].titre));
        a.appendChild(mots);
        a.appendChild(mk('span', 'pc-m-compte', '✗ ' + x.n));
        g.appendChild(a);
      });
      corps.appendChild(g);
      action.textContent = tx('revoir_erreurs');
      action.disabled = false;
      suite = function () {
        fermer();
        lecon({ id: 'erreurs', libre: true, titre: tx('mes_erreurs'), emoji: '📝', badge: '', etapes: faux.map(function (q) { return q.e; }) });
      };
    };
    reglages();
  };

  /* ---------- Une leçon (plein écran) ---------- */
  var lecon = function (m) {
    // Extraits vidéo pas encore tournés (pas d'identifiant YouTube) : étape masquée (Timo, 18 déc.).
    var file = m.etapes.filter(function (e) { return e.type !== 'extrait' || /^[A-Za-z0-9_-]{11}$/.test(String(e.youtube || '')); })
      .map(function (e) { return { e: e, rejoue: false }; });
    var total = file.length, faites = 0, gagne = 0, erreurs = 0;
    var fond = mk('div', 'pc-lecon ' + racine.className.replace('parcours', '').trim());
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-label', m.titre);
    var haut = mk('div', 'pc-l-haut');
    var quitter = bouton('pc-quitter', '✕');
    quitter.setAttribute('aria-label', tx('quitter'));
    var pb = mk('div', 'pc-l-prog');
    var pbr = mk('span');
    pb.appendChild(pbr);
    var xpEl = mk('span', 'pc-l-xp', '0 XP');
    haut.appendChild(quitter); haut.appendChild(pb); haut.appendChild(xpEl);
    var corps = mk('div', 'pc-l-corps');
    var bas = mk('div', 'pc-l-bas');
    var retour = mk('div', 'pc-l-retour');
    retour.setAttribute('aria-live', 'polite');
    var action = bouton('pc-l-action', tx('verifier'));
    bas.appendChild(retour); bas.appendChild(action);
    fond.appendChild(haut); fond.appendChild(corps); fond.appendChild(bas);
    document.body.appendChild(fond);
    document.documentElement.classList.add('pc-lecon-ouverte');
    var fermer = function () {
      fond.remove();
      document.documentElement.classList.remove('pc-lecon-ouverte');
      if (m.libre || depuisAccueil) accueil(); else carte();
      window.scrollTo(0, 0);
    };
    quitter.addEventListener('click', fermer);

    var suite = null; // ce que fait le bouton
    var majProg = function () { pbr.style.width = Math.round(faites / total * 100) + '%'; xpEl.textContent = gagne + ' XP'; };
    var etatBouton = function (texte, actif, fn) { action.textContent = texte; action.disabled = !actif; suite = fn; };
    action.addEventListener('click', function () { if (suite) suite(); });
    var resultat = function (ok, item, bonneTexte, explication, points) {
      bas.className = 'pc-l-bas ' + (ok ? 'ok' : 'ko');
      retour.replaceChildren();
      retour.appendChild(mk('strong', '', ok ? tx('bravo' + (1 + Math.floor(Math.random() * 4))) : tx('pas_tout')));
      if (!ok && bonneTexte) retour.appendChild(mk('span', 'pc-l-bonne', tx('bonne') + bonneTexte));
      if (explication) retour.appendChild(mk('span', 'pc-l-expl', explication));
      if (ok) { gagne += points; faites++; } else { erreurs++; vibrer(); if (!item.rejoue) { item.rejoue = true; file.push(item); total++; } else faites++; }
      majProg();
      etatBouton(tx('continuer'), true, etape);
    };
    var neutre = function () { bas.className = 'pc-l-bas'; retour.replaceChildren(); };

    var etape = function () {
      neutre();
      corps.replaceChildren();
      corps.scrollTop = 0;
      var item = file.shift();
      if (!item) return finModule();
      var e = item.e;
      if (e.type === 'lecon') {
        corps.appendChild(mk('p', 'pc-l-emoji', m.emoji));
        corps.appendChild(mk('p', 'pc-l-texte', e.texte));
        etatBouton(tx('continuer'), true, function () { faites++; majProg(); etape(); });
      } else if (e.type === 'extrait') {
        corps.appendChild(mk('p', 'pc-l-type', tx('extrait')));
        corps.appendChild(mk('h2', 'pc-l-q', e.titre));
        var id = String(e.youtube || '');
        if (/^[A-Za-z0-9_-]{11}$/.test(id)) {
          var f = mk('iframe', 'pc-l-video');
          var q = '?rel=0&playsinline=1' + (e.debut ? '&start=' + (e.debut | 0) : '') + (e.fin ? '&end=' + (e.fin | 0) : '');
          f.src = 'https://www.youtube-nocookie.com/embed/' + id + q;
          f.title = e.titre;
          f.setAttribute('allow', 'encrypted-media; picture-in-picture; fullscreen');
          f.setAttribute('allowfullscreen', '');
          corps.appendChild(f);
        } else {
          var ph = mk('div', 'pc-l-bientot');
          var lg2 = logoGuide('pc-l-bientot-logo');
          if (lg2) ph.appendChild(lg2);
          ph.appendChild(mk('span', 'pc-l-play', '▶'));
          ph.appendChild(mk('span', '', tx('bientot_video', { nom: P.guide.nom })));
          corps.appendChild(ph);
        }
        etatBouton(tx('continuer'), true, function () { faites++; majProg(); etape(); });
      } else if (e.type === 'qcm' || e.type === 'vf') {
        var vf = e.type === 'vf';
        corps.appendChild(mk('p', 'pc-l-type', vf ? tx('vf') : tx('choisis')));
        corps.appendChild(mk('h2', 'pc-l-q', vf ? e.affirmation : e.question));
        var choix = vf ? [{ t: tx('vrai'), ok: e.vrai === true }, { t: tx('faux'), ok: e.vrai === false }]
          : melanger(e.choix.map(function (t, i) { return { t: t, ok: i === e.bonne }; }));
        var liste = mk('div', 'pc-l-choix' + (vf ? ' pc-l-vf' : ''));
        var pris = null;
        choix.forEach(function (c) {
          var b = bouton('pc-l-option', c.t);
          b.setAttribute('aria-pressed', 'false');
          b.addEventListener('click', function () {
            if (b.disabled) return;
            Array.prototype.forEach.call(liste.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
            b.setAttribute('aria-pressed', 'true');
            pris = { b: b, c: c };
            etatBouton(tx('verifier'), true, verifier);
          });
          c.b = b;
          liste.appendChild(b);
        });
        corps.appendChild(liste);
        var verifier = function () {
          Array.prototype.forEach.call(liste.children, function (x) { x.disabled = true; });
          var bonne = choix.filter(function (c) { return c.ok; })[0];
          bonne.b.classList.add('juste');
          if (!pris.c.ok) pris.b.classList.add('faux');
          resultat(pris.c.ok, item, bonne.t, e.explication, 10);
        };
        etatBouton(tx('verifier'), false, null);
      } else if (e.type === 'paires') {
        corps.appendChild(mk('p', 'pc-l-type', tx('associe')));
        corps.appendChild(mk('h2', 'pc-l-q', e.consigne));
        var grille = mk('div', 'pc-l-paires');
        var gauche = mk('div', 'pc-l-col'), droite = mk('div', 'pc-l-col');
        var sel = null, trouvees = 0, rates = 0;
        var cote = function (col, liste2, sens) {
          liste2.forEach(function (x) {
            var b = bouton('pc-l-option pc-l-paire', x.t);
            b._k = x.k; b._s = sens;
            b.addEventListener('click', function () {
              if (b.disabled) return;
              if (!sel || sel._s === sens) {
                if (sel) sel.setAttribute('aria-pressed', 'false');
                sel = b; b.setAttribute('aria-pressed', 'true'); return;
              }
              if (sel._k === b._k) {
                [sel, b].forEach(function (z) { z.disabled = true; z.setAttribute('aria-pressed', 'false'); z.classList.add('juste'); });
                trouvees++;
                sel = null;
                if (trouvees === e.paires.length) {
                  item.rejoue = true;
                  resultat(true, item, '', e.explication, rates ? 5 : 10);
                }
              } else {
                var a1 = sel, a2 = b;
                rates++; vibrer();
                [a1, a2].forEach(function (z) { z.classList.add('faux'); z.setAttribute('aria-pressed', 'false'); });
                window.setTimeout(function () { [a1, a2].forEach(function (z) { z.classList.remove('faux'); }); }, 500);
                sel = null;
              }
            });
            col.appendChild(b);
          });
        };
        cote(gauche, melanger(e.paires.map(function (p, i) { return { t: p[0], k: i }; })), 'g');
        cote(droite, melanger(e.paires.map(function (p, i) { return { t: p[1], k: i }; })), 'd');
        grille.appendChild(gauche); grille.appendChild(droite);
        corps.appendChild(grille);
        etatBouton(tx('verifier'), false, null);
      } else if (e.type === 'ordre') {
        corps.appendChild(mk('p', 'pc-l-type', tx('defi')));
        corps.appendChild(mk('h2', 'pc-l-q', e.consigne));
        var reponse = mk('ol', 'pc-l-reponse');
        var reserve = mk('div', 'pc-l-reserve');
        var maj = function () { etatBouton(tx('verifier'), reponse.children.length === e.elements.length, verifierOrdre); };
        melanger(e.elements.map(function (t, i) { return { t: t, i: i }; })).forEach(function (x) {
          var b = bouton('pc-l-option pc-l-morceau', x.t);
          b._i = x.i;
          b.addEventListener('click', function () {
            if (b.disabled) return;
            if (b.parentElement === reserve) { var li = mk('li'); li.appendChild(b); reponse.appendChild(li); }
            else { var li2 = b.parentElement; reserve.appendChild(b); li2.remove(); }
            maj();
          });
          reserve.appendChild(b);
        });
        corps.appendChild(reponse);
        corps.appendChild(reserve);
        var verifierOrdre = function () {
          var ok = true;
          Array.prototype.forEach.call(reponse.querySelectorAll('button'), function (b, k) {
            b.disabled = true;
            if (b._i === k) b.classList.add('juste'); else { b.classList.add('faux'); ok = false; }
          });
          resultat(ok, item, ok ? '' : e.elements.map(function (t, k) { return (k + 1) + '. ' + t; }).join(' → '), e.explication, 20);
        };
        maj();
      } else {
        faites++; etape();
      }
    };

    var finModule = function () {
      corps.replaceChildren();
      neutre();
      // Révision des erreurs d'un examen blanc (m.libre) : rien n'est gardé dans un parcours.
      var premier = !m.libre && !prog.fait[m.id];
      // Bonus de module terminé (une seule fois) ; un module refait rapporte ses XP de réponses.
      var bonus = premier ? 20 : 0;
      if (!m.libre) {
        prog.xp += gagne + bonus;
        prog.fait[m.id] = true;
        sauver();
        ecrireLs(DU_JOUR, aujourdhui());
      }
      // Classement : les XP comptent aussi en points (supabase/38-classement.sql).
      if (window.ImpactPoints) window.ImpactPoints.ajouter('parcours', gagne + bonus);
      pbr.style.width = '100%';
      var f = mk('div', 'pc-l-fin');
      f.appendChild(mk('p', 'pc-l-fin-badge', m.emoji));
      f.appendChild(mk('h2', '', m.libre ? tx('erreurs_revues') : premier ? tx('badge_debloque', { b: m.badge }) : tx('module_fini')));
      var r = mk('div', 'pc-l-fin-stats');
      var s1 = mk('div', 'pc-l-fin-stat');
      s1.appendChild(mk('span', 'pc-stat-l', tx('xp_gagnes')));
      s1.appendChild(mk('span', 'pc-stat-v', String(gagne + bonus)));
      var s2 = mk('div', 'pc-l-fin-stat');
      s2.appendChild(mk('span', 'pc-stat-l', tx('precision')));
      var juste = Math.max(0, total - erreurs);
      s2.appendChild(mk('span', 'pc-stat-v', '🎯 ' + Math.round(juste / Math.max(1, total) * 100) + ' %'));
      r.appendChild(s1); r.appendChild(s2);
      f.appendChild(r);
      corps.appendChild(f);
      etatBouton(tx('continuer'), true, fermer);
    };

    majProg();
    etape();
  };

  /* ---------- Ouvrir un parcours ou l'accueil de l'onglet ---------- */
  var ouvrir = function (s) {
    if (estAcademique(tous[s]) && !dejaEleve) {
      return reserve(function () { ouvrir(s); });
    }
    P = tous[s];
    depuisAccueil = false;
    prog = lireProg(P.slug);
    ecrireLs(DERNIER, P.slug);
    document.title = P.titre + ' · Impact ESTP';
    carte();
  };
  var demande = params.get('p') || '';
  if (visible(demande)) ouvrir(demande); else accueil();
})();
