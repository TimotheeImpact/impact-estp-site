/* Parcours thématiques façon Duolingo (Timo, 16 déc. 2026). TEST CACHÉ avec la MAF.
   - La page /parcours/ n'a aucun lien et n'est pas indexée. Elle ne s'ouvre qu'avec le lien secret
     /parcours/?test=<CODE> : le téléphone s'en souvient (localStorage), sinon on voit « Page introuvable ».
   - Une carte façon Duolingo : modules en chemin, XP, niveaux, badges. Chaque module = suite d'étapes plein écran
     (leçon, extrait d'interview, quiz, vrai/faux, paires, remettre dans l'ordre). Une erreur revient à la fin du module.
   - Fin du parcours : badge final et accès aux offres de l'entreprise guide.
   Contenu : _data/parcours/*.json. Progression : localStorage (impact-parcours-<slug>).
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement et textContent seulement. */
(function () {
  'use strict';
  var CODE = 'maf-pilote-27';
  var ACCES = 'impact-parcours-test';
  var lireLs = function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  var ecrireLs = function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* rien */ } };

  var params = new URLSearchParams(window.location.search);
  if (params.get('test') === CODE) {
    ecrireLs(ACCES, '1');
    var garderP = /^[a-z0-9-]+$/.test(params.get('p') || '') ? '?p=' + params.get('p') : '';
    try { window.history.replaceState(null, '', window.location.pathname + garderP); } catch (e) { /* rien */ }
  }
  if (params.get('test') === 'fin') { try { window.localStorage.removeItem(ACCES); } catch (e) { /* rien */ } }
  var racine = document.getElementById('parcours');
  var ferme = document.getElementById('parcours-ferme');
  var dataEl = document.getElementById('parcours-data');
  if (!racine || !dataEl || lireLs(ACCES) !== '1') return;

  var tous = {};
  try { tous = JSON.parse(dataEl.textContent) || {}; } catch (e) { return; }
  var slugs = Object.keys(tous);
  if (!slugs.length) return;
  var P = tous[params.get('p')] || tous[slugs[0]];
  if (!P || !P.modules) return;
  ferme.hidden = true;
  racine.hidden = false;
  document.title = P.titre + ' · Impact ESTP';

  /* ---------- Outils ---------- */
  var mk = function (tag, cls, t) { var n = document.createElement(tag); if (cls) n.className = cls; if (t !== undefined && t !== null && t !== '') n.textContent = t; return n; };
  var bouton = function (cls, t) { var b = mk('button', cls, t); b.type = 'button'; return b; };
  var melanger = function (l) { var a = l.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; };
  var vibrer = function () { try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) { /* rien */ } };
  var CLE = 'impact-parcours-' + P.slug;
  var prog = (function () { try { return JSON.parse(lireLs(CLE) || 'null') || {}; } catch (e) { return {}; } })();
  prog.fait = prog.fait || {};
  prog.xp = prog.xp || 0;
  var sauver = function () { ecrireLs(CLE, JSON.stringify(prog)); };
  var niveau = function (xp) {
    var n = P.niveaux[0], suivant = null;
    P.niveaux.forEach(function (x, i) { if (xp >= x.xp) { n = x; suivant = P.niveaux[i + 1] || null; } });
    return { nom: n.nom, depuis: n.xp, vers: suivant ? suivant.xp : null, suivantNom: suivant ? suivant.nom : '' };
  };
  var nbFaits = function () { return P.modules.filter(function (m) { return prog.fait[m.id]; }).length; };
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

  /* ---------- La carte du parcours ---------- */
  var carte = function () {
    racine.replaceChildren();
    var tete = mk('header', 'pc-tete');
    // Plusieurs parcours : on passe de l'un à l'autre.
    if (slugs.length > 1) {
      var autres = mk('nav', 'pc-autres');
      slugs.forEach(function (s) {
        if (!/^[a-z0-9-]+$/.test(s) || !tous[s] || !tous[s].titre) return;
        var a = mk('a', 'pc-autre', (tous[s].badge_final ? tous[s].badge_final.emoji + ' ' : '') + tous[s].titre);
        a.href = '?p=' + s;
        if (tous[s] === P) a.setAttribute('aria-current', 'page');
        autres.appendChild(a);
      });
      tete.appendChild(autres);
    }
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
    xp.appendChild(mk('span', 'pc-stat-v', '⚡ ' + prog.xp));
    xp.appendChild(mk('span', 'pc-stat-l', 'XP'));
    var lv = mk('div', 'pc-stat pc-stat-niveau');
    lv.appendChild(mk('span', 'pc-stat-v', nv.nom));
    var barre = mk('span', 'pc-barre');
    var rempli = mk('span');
    rempli.style.width = (nv.vers ? Math.min(100, Math.round((prog.xp - nv.depuis) / (nv.vers - nv.depuis) * 100)) : 100) + '%';
    barre.appendChild(rempli);
    lv.appendChild(barre);
    lv.appendChild(mk('span', 'pc-stat-l', nv.vers ? (nv.vers - prog.xp) + ' XP avant ' + nv.suivantNom : 'Niveau max'));
    var bd = mk('div', 'pc-stat');
    bd.appendChild(mk('span', 'pc-stat-v', '🏅 ' + nbFaits() + '/' + P.modules.length));
    bd.appendChild(mk('span', 'pc-stat-l', 'Badges'));
    stats.appendChild(xp); stats.appendChild(lv); stats.appendChild(bd);
    racine.appendChild(stats);

    // Le chemin
    var chemin = mk('ol', 'pc-chemin');
    var actuelTrouve = false;
    P.modules.forEach(function (m, i) {
      var fait = !!prog.fait[m.id];
      var actuel = !fait && !actuelTrouve;
      if (actuel) actuelTrouve = true;
      var li = mk('li', 'pc-noeud pc-pos-' + (i % 4) + (fait ? ' fait' : actuel ? ' actuel' : ' verrou'));
      var b = bouton('pc-rond');
      b.appendChild(mk('span', 'pc-emoji', fait || actuel ? m.emoji : '🔒'));
      b.setAttribute('aria-label', m.titre + (fait ? ' (terminé)' : actuel ? '' : ' (verrouillé)'));
      if (fait || actuel) b.addEventListener('click', function () { lecon(m); });
      else b.disabled = true;
      if (actuel) li.appendChild(mk('span', 'pc-bulle', i === 0 && !prog.xp ? 'Commencer' : 'Suivant'));
      li.appendChild(b);
      li.appendChild(mk('span', 'pc-nom', m.titre));
      if (fait) li.appendChild(mk('span', 'pc-badge-mini', '🏅 ' + m.badge));
      chemin.appendChild(li);
    });
    // Trophée final
    var fini = nbFaits() === P.modules.length;
    var tro = mk('li', 'pc-noeud pc-trophee' + (fini ? ' fait' : ' verrou'));
    var tb = mk('span', 'pc-rond pc-rond-trophee');
    tb.appendChild(mk('span', 'pc-emoji', fini ? P.badge_final.emoji : '🏆'));
    tro.appendChild(tb);
    tro.appendChild(mk('span', 'pc-nom', P.badge_final.nom));
    chemin.appendChild(tro);
    var bati = mk('img', 'pc-bati');
    bati.src = '/assets/img/bati.svg'; bati.alt = ''; bati.width = 90; bati.height = 105;
    var zone = mk('div', 'pc-zone');
    zone.appendChild(chemin);
    zone.appendChild(bati);
    racine.appendChild(zone);

    // Fin : les offres de l'entreprise guide
    if (fini) {
      var fin = mk('section', 'pc-fin');
      fin.appendChild(mk('p', 'pc-fin-emoji', P.badge_final.emoji));
      fin.appendChild(mk('h2', '', 'Parcours terminé !'));
      fin.appendChild(mk('p', '', 'Tu as débloqué les offres ' + (P.guide.de || ('de ' + P.guide.nom)) + '.'));
      var a = mk('a', 'btn primary pc-gros', 'Voir les offres ' + (P.guide.de || ('de ' + P.guide.nom)));
      a.href = ficheGuide();
      fin.appendChild(a);
      racine.appendChild(fin);
    } else {
      var verrou = mk('p', 'pc-offres-verrou', '🔒 Termine le parcours pour débloquer les offres ' + (P.guide.de || ('de ' + P.guide.nom)) + '.');
      racine.appendChild(verrou);
    }
  };

  /* ---------- Une leçon (plein écran) ---------- */
  var lecon = function (m) {
    var file = m.etapes.map(function (e) { return { e: e, rejoue: false }; });
    var total = file.length, faites = 0, gagne = 0, erreurs = 0;
    var fond = mk('div', 'pc-lecon');
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-label', m.titre);
    var haut = mk('div', 'pc-l-haut');
    var quitter = bouton('pc-quitter', '✕');
    quitter.setAttribute('aria-label', 'Quitter');
    var pb = mk('div', 'pc-l-prog');
    var pbr = mk('span');
    pb.appendChild(pbr);
    var xpEl = mk('span', 'pc-l-xp', '⚡ 0');
    haut.appendChild(quitter); haut.appendChild(pb); haut.appendChild(xpEl);
    var corps = mk('div', 'pc-l-corps');
    var bas = mk('div', 'pc-l-bas');
    var retour = mk('div', 'pc-l-retour');
    retour.setAttribute('aria-live', 'polite');
    var action = bouton('pc-l-action', 'Vérifier');
    bas.appendChild(retour); bas.appendChild(action);
    fond.appendChild(haut); fond.appendChild(corps); fond.appendChild(bas);
    document.body.appendChild(fond);
    document.documentElement.classList.add('pc-lecon-ouverte');
    var fermer = function () {
      fond.remove();
      document.documentElement.classList.remove('pc-lecon-ouverte');
      carte();
      window.scrollTo(0, 0);
    };
    quitter.addEventListener('click', fermer);

    var suite = null; // ce que fait le bouton
    var majProg = function () { pbr.style.width = Math.round(faites / total * 100) + '%'; xpEl.textContent = '⚡ ' + gagne; };
    var etatBouton = function (texte, actif, fn) { action.textContent = texte; action.disabled = !actif; suite = fn; };
    action.addEventListener('click', function () { if (suite) suite(); });
    var resultat = function (ok, item, bonneTexte, explication, points) {
      bas.className = 'pc-l-bas ' + (ok ? 'ok' : 'ko');
      retour.replaceChildren();
      retour.appendChild(mk('strong', '', ok ? ['Bravo !', 'Exact !', 'Bien joué !', 'Parfait !'][Math.floor(Math.random() * 4)] : 'Pas tout à fait…'));
      if (!ok && bonneTexte) retour.appendChild(mk('span', 'pc-l-bonne', 'Bonne réponse : ' + bonneTexte));
      if (explication) retour.appendChild(mk('span', 'pc-l-expl', explication));
      if (ok) { gagne += points; faites++; } else { erreurs++; vibrer(); if (!item.rejoue) { item.rejoue = true; file.push(item); total++; } else faites++; }
      majProg();
      etatBouton('Continuer', true, etape);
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
        etatBouton('Continuer', true, function () { faites++; majProg(); etape(); });
      } else if (e.type === 'extrait') {
        corps.appendChild(mk('p', 'pc-l-type', 'Extrait d\'interview'));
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
          ph.appendChild(mk('span', '', 'Interview ' + P.guide.nom + ' : bientôt en vidéo'));
          corps.appendChild(ph);
        }
        etatBouton('Continuer', true, function () { faites++; majProg(); etape(); });
      } else if (e.type === 'qcm' || e.type === 'vf') {
        var vf = e.type === 'vf';
        corps.appendChild(mk('p', 'pc-l-type', vf ? 'Vrai ou faux ?' : 'Choisis la bonne réponse'));
        corps.appendChild(mk('h2', 'pc-l-q', vf ? e.affirmation : e.question));
        var choix = vf ? [{ t: 'Vrai', ok: e.vrai === true }, { t: 'Faux', ok: e.vrai === false }]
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
            etatBouton('Vérifier', true, verifier);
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
        etatBouton('Vérifier', false, null);
      } else if (e.type === 'paires') {
        corps.appendChild(mk('p', 'pc-l-type', 'Associe'));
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
        etatBouton('Vérifier', false, null);
      } else if (e.type === 'ordre') {
        corps.appendChild(mk('p', 'pc-l-type', 'Défi'));
        corps.appendChild(mk('h2', 'pc-l-q', e.consigne));
        var reponse = mk('ol', 'pc-l-reponse');
        var reserve = mk('div', 'pc-l-reserve');
        var maj = function () { etatBouton('Vérifier', reponse.children.length === e.elements.length, verifierOrdre); };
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
      var premier = !prog.fait[m.id];
      // Bonus de module terminé (une seule fois) ; un module refait rapporte ses XP de réponses.
      var bonus = premier ? 20 : 0;
      prog.xp += gagne + bonus;
      prog.fait[m.id] = true;
      sauver();
      pbr.style.width = '100%';
      var f = mk('div', 'pc-l-fin');
      f.appendChild(mk('p', 'pc-l-fin-badge', '🏅'));
      f.appendChild(mk('h2', '', premier ? 'Badge « ' + m.badge + ' » débloqué !' : 'Module terminé !'));
      var r = mk('div', 'pc-l-fin-stats');
      var s1 = mk('div', 'pc-l-fin-stat');
      s1.appendChild(mk('span', 'pc-stat-l', 'XP gagnés'));
      s1.appendChild(mk('span', 'pc-stat-v', '⚡ ' + (gagne + bonus)));
      var s2 = mk('div', 'pc-l-fin-stat');
      s2.appendChild(mk('span', 'pc-stat-l', 'Précision'));
      var juste = Math.max(0, total - erreurs);
      s2.appendChild(mk('span', 'pc-stat-v', '🎯 ' + Math.round(juste / Math.max(1, total) * 100) + ' %'));
      r.appendChild(s1); r.appendChild(s2);
      f.appendChild(r);
      corps.appendChild(f);
      etatBouton('Continuer', true, fermer);
    };

    majProg();
    etape();
  };

  carte();
})();
