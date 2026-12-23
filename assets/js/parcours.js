/* Onglet Parcours de l'appli, façon Duolingo (Timo, 16 et 17 déc. 2026).
   - Accueil de l'onglet : « Mes cours » (l'élève choisit son année et son cursus, voit les matières par semestre,
     touche une matière pour lancer son parcours) et « Parcours entreprises ».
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
  var SEM = 'impact-cursus-semestre';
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
  // Deux espaces (Timo, 20 déc.) : académique (cours, partiels, classement) et entreprise. ?vue=academique / ?vue=entreprise
  // Puis, dans l'académique, deux moitiés d'écran : partiels et cours (Timo, 20 déc.). Le classement a son bouton.
  var VUES = { academique: '?vue=academique', entreprise: '?vue=entreprise', partiels: '?vue=partiels', cours: '?vue=cours', classement: '?vue=classement' };
  var vue = Object.prototype.hasOwnProperty.call(VUES, params.get('vue') || '') ? params.get('vue') : '';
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
  // Partiels : filtres (matière, niveau) et dernier parcours ouvert (bulle « Reprendre »).
  var FILTRES = 'impact-partiel-filtres';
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
  var choisirCursus = function (zone, annee) {
    zone.appendChild(mk('p', 'pc-q', tx('ton_cursus')));
    var annees = mk('div', 'pc-puces');
    [1, 2, 3].forEach(function (n) {
      var b = bouton('pc-puce', tx('annee' + n));
      b.setAttribute('aria-pressed', String(annee === n));
      b.addEventListener('click', function () { zone.replaceChildren(); choisirCursus(zone, n); });
      annees.appendChild(b);
    });
    zone.appendChild(annees);
    if (!annee) return;
    var dispo = Object.keys(cursusData).filter(function (c) { return cursusData[c].annee === annee; });
    if (!dispo.length) { zone.appendChild(mk('p', 'pc-vide', tx('bientot_cursus'))); return; }
    var liste = mk('div', 'pc-puces');
    dispo.forEach(function (c) {
      var b = bouton('pc-puce pc-puce-cursus', cursusData[c].classe + ' · ' + cursusData[c].nom);
      b.addEventListener('click', function () { ecrireLs(CURSUS, JSON.stringify({ cursus: c, annee: annee })); accueil(); });
      liste.appendChild(b);
    });
    zone.appendChild(liste);
  };
  var mesCours = function (zone, choix) {
    var C = cursusData[choix.cursus];
    var tete = mk('div', 'pc-cursus');
    tete.appendChild(mk('span', 'pc-classe', C.classe + ' · ' + C.nom));
    var ch = bouton('pc-changer', tx('changer'));
    ch.addEventListener('click', function () { oublierLs(CURSUS); accueil(); });
    tete.appendChild(ch);
    zone.appendChild(tete);
    var sems = C.semestres || [];
    var semId = lireLs(SEM);
    if (!sems.some(function (x) { return x.id === semId; })) semId = C.semestre_actuel || (sems[0] && sems[0].id);
    var onglets = mk('div', 'pc-puces pc-semestres');
    var grille = mk('div', 'pc-matieres');
    var montrer = function (id) {
      semId = id; ecrireLs(SEM, id);
      Array.prototype.forEach.call(onglets.children, function (b) { b.setAttribute('aria-pressed', String(b._id === id)); });
      grille.replaceChildren();
      var S = sems.filter(function (x) { return x.id === id; })[0];
      if (!S) return;
      var slugDe = function (m) { return visible('cours-' + m.id) ? 'cours-' + m.id : visible('partiel-' + m.id) ? 'partiel-' + m.id : ''; };
      var prets = S.matieres.filter(function (m) { return slugDe(m); });
      var plusTard = S.matieres.filter(function (m) { return !slugDe(m); });
      if (!S.matieres.length) grille.appendChild(mk('p', 'pc-vide', tx('semestre_vide')));
      prets.forEach(function (m) { grille.appendChild(carteMini(slugDe(m), m.emoji, m.titre, '')); });
      plusTard.forEach(function (m) {
        var d = mk('div', 'pc-matiere bientot');
        d.appendChild(mk('span', 'pc-m-emoji', m.emoji));
        var mots = mk('span', 'pc-m-mots');
        mots.appendChild(mk('span', 'pc-m-titre', m.titre));
        d.appendChild(mots);
        d.appendChild(mk('span', 'pc-m-compte', tx('bientot')));
        grille.appendChild(d);
      });
    };
    sems.forEach(function (x) {
      var b = bouton('pc-puce', x.id);
      b._id = x.id;
      b.addEventListener('click', function () { montrer(x.id); });
      onglets.appendChild(b);
    });
    zone.appendChild(onglets);
    zone.appendChild(grille);
    if (semId) montrer(semId);
  };
  var choixSelect = function (cls, options, val, fn) {
    var sel = mk('select', cls);
    options.forEach(function (o) { var op = mk('option', '', o[1]); op.value = o[0]; sel.appendChild(op); });
    sel.value = val;
    sel.addEventListener('change', function () { fn(sel.value); });
    return sel;
  };
  var listePartiels = function (choix) { return choix ? Object.keys(tous).filter(function (s) { return visible(s) && tous[s].type === 'partiel' && tous[s].cursus === choix.cursus; }) : []; };
  var partiels = function (sec, choix) {
    var liste = listePartiels(choix);
    if (!liste.length) return;
    var C = cursusData[choix.cursus];
    var info = {};
    (C.semestres || []).forEach(function (S) { S.matieres.forEach(function (m) { info[m.id] = m; }); });
    var g = mk('div', 'pc-matieres');
    var dessiner = function () {
      g.replaceChildren();
      liste.filter(function (s) { return !filtres.matiere || tous[s].matiere === filtres.matiere; }).forEach(function (s) {
        var x = tous[s], m = info[x.matiere] || {};
        var a = (x.annales || []).join(' · ');
        g.appendChild(carteMini(s, m.emoji || (x.badge_final && x.badge_final.emoji) || '📝', m.titre || x.titre, a ? tx('annales', { a: a }) : ''));
      });
    };
    var barre = mk('div', 'pc-filtres');
    var mats = [['', tx('toutes_matieres')]].concat(liste.map(function (s) { var m = info[tous[s].matiere] || {}; return [tous[s].matiere, m.titre || tous[s].titre]; }));
    if (!mats.some(function (o) { return o[0] === filtres.matiere; })) filtres.matiere = '';
    barre.appendChild(choixSelect('pc-filtre', mats, filtres.matiere || '', function (v) { filtres.matiere = v; garderFiltres(); dessiner(); }));
    barre.appendChild(choixSelect('pc-filtre', [['0', tx('niveau_tous')], ['1', tx('niveau1')], ['2', tx('niveau2')]], String(Number(filtres.niveau) || 0), function (v) { filtres.niveau = Number(v); garderFiltres(); dessiner(); }));
    sec.appendChild(barre);
    sec.appendChild(g);
    dessiner();
  };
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
        [[false, cursusData[choix.cursus] ? cursusData[choix.cursus].classe : ''], [true, tx('tous')]].forEach(function (o) {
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
  var reprendre = function () {
    var s = lireLs(DERNIER) || '';
    if (!visible(s)) return;
    var x = tous[s], pr = lireProg(s);
    if (nbFaitsDe(x, pr) >= parNiveau(x).length) return;
    var a = mk('a', 'pc-reprendre');
    a.href = lienParcours(s);
    a.appendChild(mk('span', 'pc-reprendre-ico', '▶'));
    var mots = mk('span', 'pc-reprendre-mots');
    mots.appendChild(mk('span', 'pc-reprendre-t', tx('reprendre')));
    mots.appendChild(mk('span', 'pc-reprendre-n', x.titre));
    a.appendChild(mots);
    var faits = nbFaitsDe(x, pr), total = parNiveau(x).length;
    a.appendChild(mk('span', 'pc-reprendre-ou', faits + '/' + total));
    racine.appendChild(a);
  };
  var enTete = function (titre, retour, outil) {
    var ret = mk('a', 'pc-retour', '← ' + (retour === VUES.academique ? tx('academiques') : tx('retour')));
    ret.href = retour;
    racine.appendChild(ret);
    var t = mk('div', 'pc-vue-tete');
    t.appendChild(mk('h1', 'pc-accueil-t', titre));
    if (outil) t.appendChild(outil);
    racine.appendChild(t);
  };
  var listeEntreprises = function () { return Object.keys(tous).filter(function (s) { return visible(s) && !estAcademique(tous[s]); }); };
  var nbCours = function (choix) { return choix ? Object.keys(tous).filter(function (s) { return visible(s) && tous[s].type === 'cours' && tous[s].cursus === choix.cursus; }).length : 0; };
  // Deux grandes tuiles qui se partagent la hauteur de l'écran, entre le titre et la barre d'onglets (Timo, 20 déc.).
  var tuiles = function (items) {
    var deux = mk('div', 'pc-deux');
    items.forEach(function (o, i) {
      var a = mk('a', 'pc-espace pc-espace-' + o.cle);
      a.href = VUES[o.cle];
      a.appendChild(mk('span', 'pc-espace-num', String(i + 1).padStart(2, '0') + (o.n ? ' · ' + o.n : '')));
      a.appendChild(mk('span', 'pc-espace-t', o.titre));
      if (o.d) a.appendChild(mk('span', 'pc-espace-d', o.d));
      a.appendChild(mk('span', 'pc-espace-fleche', '→'));
      deux.appendChild(a);
    });
    racine.appendChild(deux);
    var ajuster = function () {
      // Tablette et ordinateur : cartes à taille normale (feuille parcours.css), pas étirées sur tout l'écran.
      if (window.innerWidth >= (document.documentElement.classList.contains('en-appli') ? 700 : 901)) { deux.style.height = ''; return; }
      var barre = document.querySelector('.barre-appli');
      var bas = barre && barre.getClientRects().length ? barre.getBoundingClientRect().height : 0;
      var haut = deux.getBoundingClientRect().top + window.scrollY;
      deux.style.height = Math.max(340, window.innerHeight - haut - bas - 18) + 'px';
    };
    ajuster();
    window.addEventListener('resize', ajuster);
  };
  var contexte = function (c) { racine.className = 'parcours pc-v-' + c; };
  /* ---------- Réservé aux élèves ESTP (Timo 22 déc.) : cours, partiels et classement ----------
     Les parcours entreprises restent ouverts à tous. On montre l'encart « Réservé aux élèves ESTP » à la place. */
  var RES = lireJson('parcours-reserve');
  var dejaEleve = lireLs('impact-eleve') === '1';
  var verrouiller = function (connecte) {
    racine.replaceChildren();
    contexte('reserve');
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
    var retour = mk('a', 'pc-reserve-retour', '← ' + tx('entreprises'));
    retour.href = VUES.entreprise;
    sec.appendChild(retour);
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
    IP.eleve().then(function (ok) { if (ok === true) { dejaEleve = true; racine.replaceChildren(); contexte(vue || 'accueil'); suite(); } });
  };

  var accueil = function () {
    P = null;
    document.title = titrePage;
    racine.replaceChildren();
    contexte(vue || 'accueil');
    if (vue === 'academique') return reserve(vueAcademique);
    if (vue === 'entreprise') return vueEntreprise();
    if (vue === 'partiels') return reserve(vuePartiels);
    if (vue === 'cours') return reserve(vueCours);
    if (vue === 'classement') return reserve(vueClassement);
    var jeux = mk('a', 'pc-outil pc-outil-jeux');
    jeux.href = '../jeux/';
    jeux.appendChild(mk('span', '', '🎲'));
    jeux.appendChild(mk('span', 'pc-outil-mot', tx('jeux')));
    var t0 = mk('div', 'pc-vue-tete');
    t0.appendChild(mk('h1', 'pc-accueil-t', tx('titre')));
    t0.appendChild(jeux);
    racine.appendChild(t0);
    reprendre();
    tuiles([
      { cle: 'academique', titre: tx('academiques'), d: tx('academiques_d') },
      { cle: 'entreprise', titre: tx('entreprises'), d: tx('entreprises_d'), n: listeEntreprises().length }
    ]);
  };
  var vueAcademique = function () {
    var choix = lireCursus();
    var coupe = null;
    if (window.ImpactPoints && window.ImpactPoints.connecte()) {
      coupe = mk('a', 'pc-outil', '🏆');
      coupe.href = VUES.classement;
      coupe.setAttribute('aria-label', tx('classement'));
    }
    enTete(tx('academiques'), './', coupe);
    var C = choix ? cursusData[choix.cursus] : null;
    tuiles([
      { cle: 'partiels', titre: tx('partiels'), n: listePartiels(choix).length || '' },
      { cle: 'cours', titre: tx('mes_cours'), d: C ? C.classe + ' · ' + C.nom : tx('ton_cursus'), n: nbCours(choix) || '' }
    ]);
  };
  var vuePartiels = function () {
    enTete(tx('partiels'), VUES.academique);
    var choix = lireCursus();
    var zone = mk('div', 'pc-zone-cours');
    racine.appendChild(zone);
    if (!choix) { choisirCursus(zone, null); return; }
    if (!listePartiels(choix).length) { zone.appendChild(mk('p', 'pc-vide', tx('bientot_cursus'))); return; }
    var eb = bouton('pc-matiere pc-examen-carte');
    eb.appendChild(mk('span', 'pc-m-emoji', '📝'));
    var ebm = mk('span', 'pc-m-mots');
    ebm.appendChild(mk('span', 'pc-m-titre', tx('examen_blanc')));
    ebm.appendChild(mk('span', 'pc-m-sous', tx('examen_d')));
    eb.appendChild(ebm);
    eb.appendChild(mk('span', 'pc-bulle', tx('commencer')));
    eb.addEventListener('click', function () { examenBlanc(choix); });
    zone.appendChild(eb);
    partiels(zone, choix);
  };
  var vueCours = function () {
    enTete(tx('mes_cours'), VUES.academique);
    var choix = lireCursus();
    var zone = mk('div', 'pc-zone-cours');
    racine.appendChild(zone);
    if (choix) mesCours(zone, choix); else choisirCursus(zone, null);
  };
  var vueClassement = function () {
    enTete(tx('classement'), VUES.academique);
    var zone = mk('div', 'pc-zone-classement');
    racine.appendChild(zone);
    classement(zone, lireCursus());
  };
  var vueEntreprise = function () {
    enTete(tx('entreprises'), './');
    var liste = listeEntreprises();
    if (!liste.length) { racine.appendChild(mk('p', 'pc-vide', tx('entreprises_vide'))); return; }
    var g = mk('div', 'pc-matieres');
    liste.forEach(function (s) { g.appendChild(carteMini(s, tous[s].badge_final ? tous[s].badge_final.emoji : '🏗️', tous[s].titre, tous[s].guide ? tous[s].guide.nom : '')); });
    racine.appendChild(g);
  };

  /* ---------- La carte du parcours ---------- */
  var carte = function () {
    ici = P.type === 'partiel' ? VUES.partiels : P.type === 'cours' ? VUES.cours : VUES.entreprise;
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
      if (m.libre) accueil(); else carte();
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
    prog = lireProg(P.slug);
    ecrireLs(DERNIER, P.slug);
    document.title = P.titre + ' · Impact ESTP';
    carte();
  };
  var demande = params.get('p') || '';
  if (visible(demande)) ouvrir(demande); else accueil();
})();
