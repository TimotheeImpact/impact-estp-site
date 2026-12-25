/* Fil de réels infini (/reels/) : plein écran, on glisse vers le haut, lecture automatique sans le son.
   Les réels (_data/reels.yml) sont mélangés, puis la liste est rejouée dans un nouvel ordre à l'infini.
   Seuls le réel à l'écran et ses voisins chargent leur vidéo, pour rester léger sur téléphone. */
(function () {
  'use strict';
  var fil = document.getElementById('fil-reels');
  if (!fil) return;
  var lire = function (id) { try { return JSON.parse(document.getElementById(id).textContent); } catch (e) { return null; } };
  var reels = lire('reels-donnees') || [];
  var T = lire('reels-textes') || {};
  if (!reels.length) return;

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte) n.textContent = texte;
    return n;
  };

  // Le fil occupe tout l'écran sous l'en-tête.
  var tete = document.querySelector('.top');
  var caler = function () { fil.style.top = (tete ? Math.max(0, tete.getBoundingClientRect().bottom) : 0) + 'px'; };
  caler();
  window.addEventListener('resize', caler);

  var son = false;
  var melanger = function (a) {
    var b = a.slice();
    for (var i = b.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = b[i]; b[i] = b[j]; b[j] = x; }
    return b;
  };
  var dernier = null;
  var tour = function () {
    var l = melanger(reels);
    // Pas deux fois le même réel d'affilée entre deux tours.
    if (l.length > 1 && dernier && l[0].video === dernier) l.push(l.shift());
    dernier = l[l.length - 1].video;
    return l;
  };

  var boutonsSon = [];
  var majSon = function () {
    fil.querySelectorAll('video').forEach(function (v) { v.muted = !son; });
    boutonsSon.forEach(function (b) {
      b.setAttribute('aria-pressed', son ? 'true' : 'false');
      b.setAttribute('aria-label', son ? T.son_off : T.son_on);
      b.classList.toggle('actif', son);
    });
  };

  var partager = function (r, b) {
    var url = new URL(r.url, window.location.href).href;
    if (navigator.share) { navigator.share({ title: r.titre, url: url }).catch(function () { /* annulé */ }); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () {
      var avant = b.getAttribute('aria-label');
      b.setAttribute('aria-label', T.copie);
      b.classList.add('ok');
      setTimeout(function () { b.setAttribute('aria-label', avant); b.classList.remove('ok'); }, 1500);
    });
  };

  // ---- J'aime, commentaires, enregistrer (SQL 21) ----
  var cfg = {};
  try { cfg = JSON.parse(document.getElementById('postuler-config').textContent) || {}; } catch (e) { cfg = {}; }
  var CLE = '';
  try { CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { CLE = ''; }
  var session = function () {
    try { var x = JSON.parse(window.localStorage.getItem(CLE) || 'null'); return x && x.access_token && x.user ? x : null; } catch (e) { return null; }
  };
  var jeton = function () {
    var x = session();
    if (!x) return Promise.resolve(null);
    if (!x.expires_at || x.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(x);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: x.refresh_token })
    }).then(function (r) { if (!r.ok) return null; return r.json(); }).then(function (n) {
      if (!n) return null;
      var neuve = Object.assign({}, x, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE, JSON.stringify(neuve)); } catch (e) { /* rien */ }
      return neuve;
    }).catch(function () { return null; });
  };
  var api = function (chemin, o) {
    o = o || {};
    if (!cfg.url || !cfg.cle) return Promise.reject(new Error('config'));
    return jeton().then(function (x) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (x ? x.access_token : cfg.cle), 'Content-Type': 'application/json' };
      if (o.prefer) h.Prefer = o.prefer;
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined });
    }).then(function (r) { if (!r.ok) return r.text().then(function (t) { var e = new Error(String(r.status)); e.corps = t; throw e; }); return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; }); });
  };
  var idReel = function (r) { return String(r.video).split('/').pop().replace(/\.[a-z0-9]+$/i, ''); };
  var etats = {}; // id -> { jaime, com, moiJ, moiE, cartes: [] }
  var etat = function (id) { return etats[id] || (etats[id] = { jaime: 0, com: 0, moiJ: false, moiE: false, cartes: [] }); };
  var social = false; // vrai quand le SQL 21 répond
  var nombre = function (n) { return n >= 1000 ? (Math.round(n / 100) / 10).toString().replace('.', ',') + ' k' : n ? String(n) : ''; };
  var peindre = function (id) {
    var e = etat(id);
    e.cartes.forEach(function (c) {
      var bj = c.querySelector('.fil-jaime'), be = c.querySelector('.fil-enreg');
      bj.classList.toggle('actif', e.moiJ); bj.setAttribute('aria-pressed', e.moiJ ? 'true' : 'false');
      be.classList.toggle('actif', e.moiE); be.setAttribute('aria-pressed', e.moiE ? 'true' : 'false');
      c.querySelector('.fil-n-jaime').textContent = social ? nombre(e.jaime) : '';
      c.querySelector('.fil-n-com').textContent = social ? nombre(e.com) : '';
    });
  };
  var charger = function (ids) {
    api('/rest/v1/rpc/reels_compteurs', { method: 'POST', body: { p_reels: ids } }).then(function (l) {
      social = true;
      (l || []).forEach(function (x) { var e = etat(x.reel); e.jaime = x.jaime; e.com = x.commentaires; e.moiJ = x.moi_jaime; e.moiE = x.moi_enregistre; peindre(x.reel); });
    }).catch(function () { /* SQL 21 pas encore collé : boutons sans compteurs */ });
  };
  // Petit message en bas (connexion, erreur)
  var bulle = el('div', 'fil-bulle');
  bulle.hidden = true;
  bulle.setAttribute('role', 'status');
  document.body.appendChild(bulle);
  var minuteurBulle = null;
  var dire = function (texte, lien) {
    bulle.textContent = '';
    bulle.appendChild(el('span', '', texte));
    if (lien) { var a = el('a', '', T.se_connecter); a.href = fil.getAttribute('data-compte') || '/mon-profil/'; bulle.appendChild(a); }
    bulle.hidden = false;
    clearTimeout(minuteurBulle);
    minuteurBulle = setTimeout(function () { bulle.hidden = true; }, 3500);
  };
  var basculer = function (id, quoi, force) {
    if (!session()) { dire(T.connexion, true); return; }
    var e = etat(id), moi = quoi === 'jaime' ? 'moiJ' : 'moiE';
    var oui = typeof force === 'boolean' ? force : !e[moi];
    if (oui === e[moi]) return;
    e[moi] = oui;
    if (quoi === 'jaime') e.jaime = Math.max(0, e.jaime + (oui ? 1 : -1));
    peindre(id);
    var table = quoi === 'jaime' ? 'reels_jaime' : 'reels_enregistres';
    var x = session();
    var req = oui
      ? api('/rest/v1/' + table, { method: 'POST', body: { reel: id }, prefer: 'return=minimal,resolution=ignore-duplicates' })
      : api('/rest/v1/' + table + '?reel=eq.' + encodeURIComponent(id) + '&membre=eq.' + x.user.id, { method: 'DELETE' });
    req.catch(function () {
      e[moi] = !oui;
      if (quoi === 'jaime') e.jaime = Math.max(0, e.jaime + (oui ? -1 : 1));
      peindre(id); dire(T.erreur);
    });
  };

  // Feuille des commentaires (une seule, partagée)
  var feuille = el('div', 'fil-feuille');
  feuille.hidden = true;
  feuille.setAttribute('role', 'dialog');
  feuille.setAttribute('aria-modal', 'true');
  feuille.setAttribute('aria-label', T.commentaires);
  var fFond = el('div', 'fil-feuille-fond');
  var fBoite = el('div', 'fil-feuille-boite');
  var fTete = el('div', 'fil-feuille-tete');
  fTete.appendChild(el('p', 'fil-feuille-t', T.commentaires));
  var fFermer = el('button', 'fil-feuille-x', '×');
  fFermer.type = 'button';
  fFermer.setAttribute('aria-label', T.fermer);
  fTete.appendChild(fFermer);
  var fListe = el('ul', 'fil-com-liste');
  var fForm = el('form', 'fil-com-form');
  var fChamp = el('input', '');
  fChamp.type = 'text'; fChamp.maxLength = 300; fChamp.placeholder = T.ecrire; fChamp.setAttribute('aria-label', T.ecrire);
  var fEnv = el('button', 'fil-com-env', T.publier);
  fEnv.type = 'submit';
  fForm.appendChild(fChamp); fForm.appendChild(fEnv);
  var fConnexion = el('a', 'btn small fil-com-cx', T.se_connecter);
  fConnexion.href = fil.getAttribute('data-compte') || '/mon-profil/';
  fBoite.appendChild(fTete); fBoite.appendChild(fListe); fBoite.appendChild(fForm); fBoite.appendChild(fConnexion);
  feuille.appendChild(fFond); feuille.appendChild(fBoite);
  document.body.appendChild(feuille);
  var reelOuvert = null;
  var ligneCom = function (c) {
    var li = el('li', 'fil-com' + (c.en_attente ? ' fil-com-attente' : ''));
    var haut = el('p', 'fil-com-qui', c.qui);
    if (c.en_attente) haut.appendChild(el('span', 'fil-com-tag', T.attente));
    li.appendChild(haut);
    li.appendChild(el('p', 'fil-com-txt', c.texte));
    if (session()) {
      var act = el('button', 'fil-com-act', c.mien ? T.supprimer : T.signaler);
      act.type = 'button';
      act.addEventListener('click', function () {
        act.disabled = true;
        var rpc = c.mien ? 'reels_supprimer' : 'reels_signaler';
        api('/rest/v1/rpc/' + rpc, { method: 'POST', body: { p_id: c.id } }).then(function () {
          if (c.mien) { li.remove(); if (!c.en_attente) { var e = etat(reelOuvert); e.com = Math.max(0, e.com - 1); peindre(reelOuvert); } }
          else act.textContent = T.signale;
        }).catch(function () { act.disabled = false; dire(T.erreur); });
      });
      li.appendChild(act);
      // Bloquer la personne (SQL 50) : ses commentaires disparaissent pour moi. Deux appuis pour confirmer.
      if (!c.mien) {
        var blo = el('button', 'fil-com-act fil-com-bloquer', T.bloquer);
        blo.type = 'button';
        blo.addEventListener('click', function () {
          if (blo.getAttribute('data-ok') !== '1') { blo.setAttribute('data-ok', '1'); blo.textContent = T.bloquer_sur; act.hidden = true; return; }
          blo.disabled = true;
          var id = reelOuvert;
          api('/rest/v1/rpc/bloquer_auteur', { method: 'POST', body: { p_type: 'reel', p_id: c.id } }).then(function () {
            dire(T.bloque);
            return api('/rest/v1/rpc/reels_commentaires_lire', { method: 'POST', body: { p_reel: id } }).then(function (l) {
              etat(id).com = (l || []).filter(function (x) { return !x.en_attente; }).length;
              peindre(id);
              if (reelOuvert !== id) return;
              fListe.textContent = '';
              (l || []).forEach(function (x) { fListe.appendChild(ligneCom(x)); });
              vide();
            });
          }).catch(function () { blo.disabled = false; dire(T.erreur); });
        });
        li.appendChild(blo);
      }
    }
    return li;
  };
  var vide = function () { if (!fListe.children.length) fListe.appendChild(el('li', 'fil-com-vide', T.aucun)); };
  var ouvrirCom = function (id) {
    reelOuvert = id;
    fListe.textContent = '';
    var co = !!session();
    fForm.hidden = !co; fConnexion.hidden = co;
    feuille.hidden = false;
    document.documentElement.classList.add('feuille-ouverte');
    api('/rest/v1/rpc/reels_commentaires_lire', { method: 'POST', body: { p_reel: id } }).then(function (l) {
      if (reelOuvert !== id) return;
      fListe.textContent = '';
      (l || []).forEach(function (c) { fListe.appendChild(ligneCom(c)); });
      vide();
    }).catch(function () { fListe.textContent = ''; vide(); });
    if (co) setTimeout(function () { fChamp.focus({ preventScroll: true }); }, 150);
  };
  var fermerCom = function () { feuille.hidden = true; reelOuvert = null; document.documentElement.classList.remove('feuille-ouverte'); fil.focus({ preventScroll: true }); };
  fFond.addEventListener('click', fermerCom);
  fFermer.addEventListener('click', fermerCom);
  feuille.addEventListener('keydown', function (e) { if (e.key === 'Escape') fermerCom(); });
  fForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var texte = fChamp.value.trim();
    if (!texte || !reelOuvert) return;
    fEnv.disabled = true;
    var id = reelOuvert;
    api('/rest/v1/reels_commentaires', { method: 'POST', body: { reel: id, texte: texte }, prefer: 'return=minimal' }).then(function () {
      fChamp.value = '';
      var vi = fListe.querySelector('.fil-com-vide'); if (vi) vi.remove();
      return api('/rest/v1/rpc/reels_commentaires_lire', { method: 'POST', body: { p_reel: id } });
    }).then(function (l) {
      if (reelOuvert !== id) return;
      fListe.textContent = '';
      (l || []).forEach(function (c) { fListe.appendChild(ligneCom(c)); });
      vide();
    }).catch(function (e) { dire(/mots refuses/.test((e && e.corps) || '') ? T.err_mots : T.erreur); }).then(function () { fEnv.disabled = false; });
  });

  var rond = function (cls, label) {
    var b = el('button', 'fil-rond ' + cls);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.appendChild(el('span', 'fil-ico', ''));
    return b;
  };
  var action = function (bouton, classeN) {
    var w = el('div', 'fil-action');
    w.appendChild(bouton);
    if (classeN) w.appendChild(el('span', 'fil-n ' + classeN, ''));
    return w;
  };

  var carte = function (r) {
    var art = el('article', 'fil-reel');
    var v = el('video', 'fil-video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'none';
    v.setAttribute('data-affiche', r.affiche); // posée à l'approche (voir approcher)
    v.setAttribute('data-src', r.video);
    v.setAttribute('aria-label', r.titre);
    art.appendChild(v);

    // Appui sur la vidéo : pause / lecture.
    v.addEventListener('click', function () { if (v.paused) jouer(v); else v.pause(); art.classList.toggle('en-pause', v.paused); });

    var bas = el('div', 'fil-infos');
    if (r.invite) bas.appendChild(el('p', 'fil-qui', r.invite + (r.entreprise ? ' · ' + r.entreprise : '')));
    bas.appendChild(el('p', 'fil-titre', r.titre));
    var actions = el('div', 'fil-actions');
    var voir = el('a', 'btn small fil-voir', r.interview ? T.voir_interview : T.voir);
    voir.href = r.url;
    actions.appendChild(voir);
    if (r.interview && r.entreprise) {
      var post = el('a', 'btn small fil-postuler', (T.postuler || '').replace('%e', r.entreprise));
      post.href = r.url + '#postuler';
      actions.appendChild(post);
    }
    bas.appendChild(actions);
    art.appendChild(bas);

    var id = idReel(r);
    etat(id).cartes.push(art);
    art.setAttribute('data-reel', id);
    var bSon = el('button', 'fil-rond fil-son');
    bSon.type = 'button';
    bSon.appendChild(el('span', 'fil-ico', ''));
    bSon.addEventListener('click', function () { son = !son; majSon(); if (son) jouer(v); });
    boutonsSon.push(bSon);
    var haut = el('div', 'fil-haut');
    haut.appendChild(bSon);
    art.appendChild(haut);

    var cote = el('div', 'fil-cote');
    var bJ = rond('fil-jaime', T.jaime);
    bJ.addEventListener('click', function () { basculer(id, 'jaime'); });
    cote.appendChild(action(bJ, 'fil-n-jaime'));
    var bC = rond('fil-com-btn', T.commentaires);
    bC.addEventListener('click', function () { ouvrirCom(id); });
    cote.appendChild(action(bC, 'fil-n-com'));
    var bPart = rond('fil-partage', T.partager);
    bPart.addEventListener('click', function () { partager(r, bPart); });
    cote.appendChild(action(bPart, ''));
    var bE = rond('fil-enreg', T.enregistrer);
    bE.addEventListener('click', function () { basculer(id, 'enreg'); });
    cote.appendChild(action(bE, ''));
    // Double appui sur la vidéo : j'aime, avec un cœur qui apparaît
    v.addEventListener('dblclick', function () {
      if (session()) {
        var c = el('span', 'fil-coeur-vol', '');
        art.appendChild(c);
        setTimeout(function () { c.remove(); }, 900);
      }
      basculer(id, 'jaime', true);
    });
    art.appendChild(cote);
    return art;
  };

  var jouer = function (v) {
    if (!v.src) v.src = v.getAttribute('data-src');
    v.muted = !son;
    var p = v.play();
    if (p && p.catch) p.catch(function () {
      // Lecture avec le son refusée par le navigateur : on relance sans le son.
      if (!v.muted) { son = false; majSon(); v.play().catch(function () { /* l'affiche reste */ }); }
    });
  };

  var cartes = [];
  // Affiches : seulement celle du réel à l'écran et des deux suivants (Timo, 25 déc. : avant, la page en chargeait 2,4 Mo d'un coup).
  var approcher = function (i) {
    cartes.slice(Math.max(0, i - 1), i + 3).forEach(function (c) {
      var v = c.querySelector('video'), a = v.getAttribute('data-affiche');
      if (a) { v.poster = a; v.removeAttribute('data-affiche'); }
    });
  };
  var ajouterTour = function () {
    var ids = [];
    tour().forEach(function (r) { var c = carte(r); fil.appendChild(c); cartes.push(c); obs && obs.observe(c); ids.push(idReel(r)); });
    majSon();
    ids.forEach(peindre);
    if (!fil.getAttribute('data-compteurs')) { fil.setAttribute('data-compteurs', '1'); charger(ids.filter(function (x, i) { return ids.indexOf(x) === i; })); }
  };

  var obs = null;
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Site dans le navigateur d'un téléphone : rien ne démarre tout seul, un appui lance la vidéo.
  var tel = document.documentElement.classList.contains('tel-site');
  if ('IntersectionObserver' in window) {
    obs = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        var c = e.target;
        var v = c.querySelector('video');
        var i = cartes.indexOf(c);
        if (e.isIntersecting) approcher(i);
        if (e.isIntersecting && e.intersectionRatio > 0.6) {
          c.classList.remove('en-pause');
          if (!calme && !tel) jouer(v); else { if (!v.src) v.src = v.getAttribute('data-src'); if (tel && v.paused) c.classList.add('en-pause'); }
          // Préparer le suivant ; recharger un tour quand on approche de la fin.
          var suiv = cartes[i + 1];
          if (suiv) { var vs = suiv.querySelector('video'); if (!vs.src) { vs.src = vs.getAttribute('data-src'); vs.preload = 'auto'; } }
          if (i >= cartes.length - 2) ajouterTour();
          if (i > 0) document.getElementById('fil-glisse') && document.getElementById('fil-glisse').classList.add('cache');
        } else {
          v.pause();
          // Loin de l'écran : on libère la vidéo.
          var cur = cartes.filter(function (x) { return x.classList.contains('vu'); });
          if (cur.length && Math.abs(i - cartes.indexOf(cur[0])) > 3 && v.src) { v.removeAttribute('src'); v.load(); }
        }
        c.classList.toggle('vu', e.isIntersecting && e.intersectionRatio > 0.6);
      });
    }, { root: fil, threshold: [0, 0.6, 1] });
  }
  ajouterTour();
  approcher(0);
  if (!obs) cartes.forEach(function (c, i) { approcher(i); c.querySelector('video').src = c.querySelector('video').getAttribute('data-src'); });

  // Clavier : flèches haut / bas.
  fil.addEventListener('keydown', function (e) {
    if (!feuille.hidden) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'PageDown' && e.key !== 'PageUp') return;
    e.preventDefault();
    var bas = e.key === 'ArrowDown' || e.key === 'PageDown';
    fil.scrollBy({ top: (bas ? 1 : -1) * fil.clientHeight, behavior: calme ? 'auto' : 'smooth' });
  });
  fil.focus({ preventScroll: true });
})();
