/* Bien démarrer en 3 touches : se connecter, relier MyESTP, suivre ses assos (demande de Timo, 13 déc. 2026).
   - Au premier lancement de l'appli : une carte avec Bâti par-dessus la page (remplace l'ancienne visite guidée).
   - Partout ailleurs : la même carte en haut de l'accueil et de Mon profil ([data-demarrage]), jusqu'à ce que les 3 soient faits.
   Les assos se choisissent dans la carte, sans changer de page (Timo, 23 déc. 2026) ; sur la page Agenda ([data-demarrage="assos"]),
   la carte n'apparaît qu'à ce moment-là, juste après l'emploi du temps relié.
   Chaque étape faite est cochée. Liens et textes : #guide-appli (_includes/barre-appli.html).
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('guide-appli');
  var supaEl = document.getElementById('postuler-config');
  if (!cfgEl) return;
  var cfg = {}, supa = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { supa = supaEl ? JSON.parse(supaEl.textContent) || {} : {}; } catch (e) { supa = {}; }
  var T = cfg.textes || {};
  var racine = document.documentElement;
  var appli = racine.classList.contains('en-appli');
  var lireLs = function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  var ecrireLs = function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* rien */ } };
  if (lireLs('impact-role') === 'entreprise') return;

  var CLE = '';
  try { CLE = 'sb-' + new URL(supa.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { CLE = ''; }
  var session = function () {
    try {
      var s = JSON.parse(lireLs(CLE) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  var jeton = function () {
    var s = session();
    if (!s) return Promise.resolve(null);
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(supa.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: supa.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      if (!n) return null;
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      ecrireLs(CLE, JSON.stringify(neuve));
      return neuve;
    }).catch(function () { return null; });
  };
  var aUneLigne = function (s, chemin) {
    return fetch(supa.url + '/rest/v1/' + chemin, { headers: { apikey: supa.cle, Authorization: 'Bearer ' + s.access_token } })
      .then(function (r) { return r.ok ? r.json() : []; }).then(function (l) { return (l || []).length > 0; })
      .catch(function () { return false; });
  };
  // Où en est l'élève : { compte, myestp, assos }
  var etat = function () {
    if (!session() || !supa.url) return Promise.resolve({ compte: false, myestp: false, assos: false });
    return jeton().then(function (s) {
      if (!s) return { compte: false, myestp: false, assos: false };
      return Promise.all([aUneLigne(s, 'agendas_eleves?select=etudiant_id&limit=1'), aUneLigne(s, 'assos_abonnes?select=asso_id&limit=1')])
        .then(function (r) { return { compte: true, myestp: r[0], assos: r[1] }; });
    });
  };

  // Adresses internes calculées ici (pas lues dans la page).
  var PREFIXE = ({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[(racine.getAttribute('lang') || 'fr').slice(0, 2)] || '';
  var LIENS = { compte: PREFIXE + '/mon-profil/', myestp: PREFIXE + '/evenements/#agenda-relier', assos: PREFIXE + '/assos/' };
  var BATI = '/assets/img/bati.svg';
  var mk = function (tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt) n.textContent = txt; return n; };
  var ETAPES = [
    { k: 'compte', t: T.d_e1 },
    { k: 'myestp', t: T.d_e2 },
    { k: 'assos', t: T.d_e3 }
  ];
  var toutFait = function (e) { return e.compte && e.myestp && e.assos; };

  // Trois assos à suivre, choisies dans la carte : campus, puis une touche par asso.
  var CAMPUS = [['cachan', 'Cachan'], ['dijon', 'Dijon'], ['orleans', 'Orléans'], ['troyes', 'Troyes']];
  var choixAssos = function (fini) {
    var p = mk('div', 'demarrage-assos');
    var tete = mk('div', 'demarrage-assos-tete');
    var dit = mk('div');
    dit.appendChild(mk('b', '', T.a_titre));
    dit.appendChild(mk('span', '', T.a_texte));
    tete.appendChild(dit);
    var compte = mk('span', 'demarrage-compte', '0/3');
    compte.setAttribute('aria-live', 'polite');
    tete.appendChild(compte);
    p.appendChild(tete);
    var onglets = mk('div', 'demarrage-campus');
    var liste = mk('div', 'demarrage-liste');
    var note = mk('p', 'demarrage-note');
    note.setAttribute('role', 'alert');
    var ok = mk('button', 'btn primary demarrage-fini', T.a_fini);
    ok.type = 'button';
    ok.disabled = true;
    ok.addEventListener('click', function () {
      document.dispatchEvent(new CustomEvent('impact:assos'));
      fini();
    });
    [onglets, liste, note, ok].forEach(function (n) { p.appendChild(n); });
    var assos = [], suivies = {};
    var compter = function () {
      var n = Object.keys(suivies).length;
      compte.textContent = n + '/3';
      compte.classList.toggle('ok', n >= 3);
      ok.disabled = !n;
    };
    var puce = function (a) {
      var b = mk('button', 'demarrage-asso', a.nom);
      b.type = 'button';
      b.setAttribute('aria-pressed', suivies[a.id] ? 'true' : 'false');
      b.addEventListener('click', function () {
        b.disabled = true;
        note.textContent = '';
        jeton().then(function (s) {
          if (!s) throw new Error('session');
          var entetes = { apikey: supa.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
          return suivies[a.id]
            ? fetch(supa.url + '/rest/v1/assos_abonnes?asso_id=eq.' + encodeURIComponent(a.id) + '&etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'DELETE', headers: entetes })
            : fetch(supa.url + '/rest/v1/assos_abonnes', { method: 'POST', headers: entetes, body: JSON.stringify({ etudiant_id: s.user.id, asso_id: a.id }) });
        }).then(function (r) {
          if (!r.ok) throw new Error('refus');
          if (suivies[a.id]) delete suivies[a.id]; else suivies[a.id] = true;
          b.setAttribute('aria-pressed', suivies[a.id] ? 'true' : 'false');
          compter();
        }).catch(function () { note.textContent = T.a_erreur; }).then(function () { b.disabled = false; });
      });
      return b;
    };
    var montrer = function (campus) {
      onglets.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.campus === campus ? 'true' : 'false'); });
      liste.replaceChildren.apply(liste, assos.filter(function (a) { return a.campus === campus || a.campus === 'tous'; }).map(puce));
      liste.scrollTop = 0;
    };
    jeton().then(function (s) {
      if (!s) throw new Error('session');
      return fetch(supa.url + '/rest/v1/assos?select=id,nom,campus&order=nom.asc', { headers: { apikey: supa.cle, Authorization: 'Bearer ' + s.access_token } });
    }).then(function (r) { if (!r.ok) throw new Error('refus'); return r.json(); }).then(function (l) {
      assos = l || [];
      var presents = CAMPUS.filter(function (c) { return assos.some(function (a) { return a.campus === c[0]; }); });
      if (presents.length > 1) presents.forEach(function (c) {
        var b = mk('button', '', c[1]);
        b.type = 'button';
        b.dataset.campus = c[0];
        b.addEventListener('click', function () { montrer(c[0]); });
        onglets.appendChild(b);
      });
      montrer(presents.length ? presents[0][0] : 'tous');
    }).catch(function () { note.textContent = T.a_erreur; });
    return p;
  };

  // La carte : titre, 3 étapes (la suivante en avant, les faites cochées), « Plus tard ».
  var carte = function (e, flottante, fermer, refaire) {
    var c = mk('div', 'demarrage-carte' + (flottante ? ' guide-carte' : ''));
    if (flottante) {
      var img = mk('img', 'guide-bati');
      img.src = BATI; img.alt = ''; img.width = 110; img.height = 128;
      c.appendChild(img);
    }
    var h = mk('h2', 'demarrage-t', flottante ? T.g1_t : T.d_titre);
    h.id = flottante ? 'demarrage-t-f' : 'demarrage-t';
    c.appendChild(h);
    var ol = mk('ol', 'demarrage-etapes');
    var suivante = null;
    ETAPES.forEach(function (x, i) {
      var fait = !!e[x.k];
      // Sans compte, les étapes 2 et 3 attendent la connexion.
      var bloque = !fait && x.k !== 'compte' && !e.compte;
      var li = mk('li');
      var ici = x.k === 'assos' && !fait && !bloque;
      var a = mk(fait || bloque ? 'span' : ici ? 'button' : 'a', 'demarrage-etape' + (fait ? ' fait' : '') + (bloque ? ' bloque' : ''));
      if (!fait && !bloque) {
        if (!suivante) { suivante = a; a.classList.add('suivante'); }
        if (ici) {
          a.type = 'button';
          var panneau = null;
          var ouvrir = function () {
            if (panneau) panneau.hidden = !panneau.hidden;
            else { panneau = choixAssos(refaire); li.appendChild(panneau); }
            a.setAttribute('aria-expanded', panneau.hidden ? 'false' : 'true');
            c.classList.toggle('choix', !panneau.hidden);
          };
          a.setAttribute('aria-expanded', 'false');
          a.addEventListener('click', ouvrir);
          // Dernière étape : les assos sont déjà là, sans rien toucher.
          if (suivante === a) window.setTimeout(ouvrir, 0);
        } else {
          a.href = LIENS[x.k];
          a.addEventListener('click', function () {
            if (fermer) fermer(true);
            if (x.k === 'myestp') document.dispatchEvent(new CustomEvent('impact:relier'));
          });
        }
      }
      a.appendChild(mk('span', 'demarrage-n', fait ? '✓' : String(i + 1)));
      a.appendChild(mk('span', 'demarrage-l', x.t));
      li.appendChild(a);
      ol.appendChild(li);
    });
    c.appendChild(ol);
    if (fermer) {
      var plusTard = mk('button', 'guide-lien demarrage-plus-tard', T.g_plus_tard);
      plusTard.type = 'button';
      plusTard.addEventListener('click', function () { fermer(false); });
      c.appendChild(plusTard);
    }
    return c;
  };

  // 1. Au premier lancement de l'appli (une fois par téléphone ; « Revoir le guide » dans Paramètres le remontre)
  var flottante = function (e) {
    if (!appli || lireLs('impact-guide') === 'vu' || racine.classList.contains('page-reels') || toutFait(e)) return;
    var fond = mk('div', 'guide');
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-labelledby', 'demarrage-t-f');
    var fermer = function (parLien) {
      ecrireLs('impact-guide', 'vu');
      // Le lien MyESTP touché depuis la page Agenda : on reste sur la page, la carte s'en va.
      if (parLien && !document.getElementById('agenda-relier')) return;
      fond.classList.add('guide-part');
      window.setTimeout(function () { fond.remove(); }, 250);
    };
    fond.appendChild(carte(e, true, fermer, function () {
      fermer(false);
      etat().then(enPlace);
    }));
    fond.addEventListener('click', function (ev) { if (ev.target === fond) fermer(false); });
    document.body.appendChild(fond);
    var f = fond.querySelector('.suivante');
    if (f) f.focus();
  };

  // 2. En haut de l'accueil et de Mon profil, une fois connecté, tant que tout n'est pas fait
  var enPlace = function (e) {
    var zones = document.querySelectorAll('[data-demarrage]');
    if (!zones.length || lireLs('impact-demarrage') === 'ferme') return;
    // Sans compte, l'accueil a déjà son invitation à créer un compte.
    if (!e.compte) return;
    zones.forEach(function (z) {
      // Page Agenda : la carte n'est là que pour les assos, une fois l'emploi du temps relié.
      if (toutFait(e) || (z.getAttribute('data-demarrage') === 'assos' && !(e.myestp && !e.assos))) { z.hidden = true; return; }
      z.replaceChildren(carte(e, false, function (parLien) {
        if (parLien) return;
        ecrireLs('impact-demarrage', 'ferme');
        z.hidden = true;
      }, function () { etat().then(enPlace); }));
      z.hidden = false;
    });
  };

  // Emploi du temps relié (agenda.js) : on passe aux assos.
  document.addEventListener('impact:myestp', function () {
    etat().then(function (e) {
      enPlace(e);
      var z = document.querySelector('[data-demarrage="assos"]');
      if (z && !z.hidden) z.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  });

  etat().then(function (e) {
    enPlace(e);
    window.setTimeout(function () { flottante(e); }, racine.classList.contains('ouverture') ? 2300 : 400);
    // Connexion faite sur cette page (lien magique, code) : la carte passe à l'étape suivante.
    if (!e.compte && document.querySelector('[data-demarrage]')) {
      var n = 0;
      var t = window.setInterval(function () {
        if (++n > 300) { window.clearInterval(t); return; }
        if (!session()) return;
        window.clearInterval(t);
        etat().then(enPlace);
      }, 1000);
    }
  });
})();
