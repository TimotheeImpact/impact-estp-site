/* Administration > Réponses des élèves (Timo, 23 déc. 2026) : les réponses aux questions de l'accueil, en tableau, à présenter aux entreprises.
   Données : sondages_statistiques() (supabase/54-questions-eleves.sql), réservée au rôle « admin ». Aucun nom, seulement des totaux.
   Aucun HTML écrit depuis ce script : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.getElementById('adm');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token';
  var MINI = 30; // en dessous, le résultat est trop fragile pour être montré à une entreprise

  var el = function (tag, classe, texte) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte != null) n.textContent = texte;
    return n;
  };
  var message = function (titre, texte, lien) {
    racine.replaceChildren();
    var d = el('div', 'adm-vide');
    d.appendChild(el('h1', '', titre));
    d.appendChild(el('p', '', texte));
    if (lien) { var a = el('a', 'btn primary', 'Se connecter'); a.href = '/mon-profil/'; d.appendChild(a); }
    racine.appendChild(d);
  };
  var session = function () {
    try { var s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); return s && s.access_token && s.user ? s : null; } catch (e) { return null; }
  };
  // Jeton encore valable, ou renouvelé (même principe que admin-classements.js).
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
    });
  };
  var pct = function (n, total) { return total ? Math.round(100 * n / total) : 0; };
  var jour = function (d) { return d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };

  // Une ligne par réponse, plus une par année d'études : prête pour Excel (séparateur « ; », accents gardés).
  var csv = function (liste) {
    var L = [['Thème', 'Question', 'Groupe', 'Réponse', 'Nombre', 'Pourcentage', 'Total du groupe']];
    liste.forEach(function (q) {
      q.choix.forEach(function (c, i) {
        L.push([q.theme || '', q.question, 'Tous', c.t, c.n, pct(c.n, q.total), q.total]);
        q.annees.forEach(function (a) { L.push([q.theme || '', q.question, a.annee, c.t, a.n[i], pct(a.n[i], a.total), a.total]); });
      });
    });
    return '\ufeff' + L.map(function (l) {
      return l.map(function (v) {
        var t = String(v);
        if (/^[=+\-@\t]/.test(t)) t = "'" + t; // jamais de formule dans Excel
        return '"' + t.replace(/"/g, '""') + '"';
      }).join(';');
    }).join('\r\n');
  };

  var carte = function (q) {
    var s = el('section', 'aq');
    s.appendChild(el('p', 'adm-sur', (q.theme || 'Question') + (q.actif ? '' : ' · arrêtée')));
    s.appendChild(el('h2', '', q.question));
    s.appendChild(el('p', 'adm-s', q.total + (q.total > 1 ? ' réponses' : ' réponse') + (q.sans_compte ? ', dont ' + q.sans_compte + ' sans compte' : '') + (q.dernier ? ' · dernière le ' + jour(q.dernier) : '')
      + (q.total < MINI ? ' · à partir de ' + MINI + ', le résultat devient présentable' : '')));
    var max = Math.max.apply(null, q.choix.map(function (c) { return c.n; }));
    q.choix.forEach(function (c) {
      var l = el('div', 'adm-cr');
      l.appendChild(el('span', '', c.t));
      var b = el('span', 'adm-bar'), i = el('i');
      i.style.width = pct(c.n, q.total) + '%';
      b.appendChild(i);
      l.appendChild(b);
      l.appendChild(el(c.n && c.n === max ? 'b' : 'span', 'v', pct(c.n, q.total) + ' % · ' + c.n));
      s.appendChild(l);
    });
    if (q.annees.length) {
      var boite = el('div', 'adm-scroll'), t = el('table', 'adm-t'), h = el('thead'), hr = el('tr'), corps = el('tbody');
      hr.appendChild(el('th', '', 'Par année'));
      q.choix.forEach(function (c) { hr.appendChild(el('th', 'n', c.t)); });
      hr.appendChild(el('th', 'n', 'Réponses'));
      h.appendChild(hr);
      q.annees.forEach(function (a) {
        var tr = el('tr');
        tr.appendChild(el('td', '', a.annee));
        a.n.forEach(function (n) { tr.appendChild(el('td', 'n', pct(n, a.total) + ' %')); });
        tr.appendChild(el('td', 'n', String(a.total)));
        corps.appendChild(tr);
      });
      t.appendChild(h); t.appendChild(corps); boite.appendChild(t); s.appendChild(boite);
    }
    return s;
  };

  // Jeux du jour : parties finies sur 30 jours, avec ou sans compte.
  var NOMS = { sudoku: 'Sudoku du chantier', ordre: 'Le bon ordre', quiz: 'Question mystère', metier: 'Métier mystère' };
  var carteJeux = function (j) {
    var s = el('section', 'aq');
    s.appendChild(el('p', 'adm-sur', 'Jeux du jour'));
    s.appendChild(el('h2', '', 'Parties jouées ces 30 derniers jours'));
    s.appendChild(el('p', 'adm-s', j.parties + (j.parties > 1 ? ' parties' : ' partie') + (j.sans_compte ? ', dont ' + j.sans_compte + ' sans compte' : '')));
    j.jeux.forEach(function (x) {
      var l = el('div', 'adm-cr');
      l.appendChild(el('span', '', NOMS[x.jeu] || x.jeu));
      var b = el('span', 'adm-bar'), i = el('i');
      i.style.width = pct(x.parties, j.parties) + '%';
      b.appendChild(i);
      l.appendChild(b);
      l.appendChild(el('span', 'v', String(x.parties)));
      s.appendChild(l);
    });
    return s;
  };

  var afficher = function (liste, jeux) {
    racine.replaceChildren();
    var total = liste.reduce(function (n, q) { return n + q.total; }, 0);
    var tete = el('header', 'adm-tete'), rang = el('div', 'adm-row adm-sp'), mots = el('div');
    var sur = el('p', 'adm-sur'), retour = el('a', '', 'Administration');
    retour.href = '/administration/'; sur.appendChild(retour); mots.appendChild(sur);
    mots.appendChild(el('h1', '', 'Réponses aux questions'));
    mots.appendChild(el('p', 'adm-s', liste.length + ' questions · ' + total + (total > 1 ? ' réponses' : ' réponse') + ' · détail par année à partir de 5 réponses'));
    rang.appendChild(mots);
    var a = el('a', 'btn primary pi pi-telecharger', 'Télécharger le tableau');
    a.download = 'reponses-eleves-impact-estp.csv';
    a.href = URL.createObjectURL(new Blob([csv(liste)], { type: 'text/csv;charset=utf-8' }));
    rang.appendChild(a);
    tete.appendChild(rang);
    racine.appendChild(tete);
    var grille = el('div', 'aq-grille');
    liste.forEach(function (q) { grille.appendChild(carte(q)); });
    if (jeux && jeux.parties) grille.appendChild(carteJeux(jeux));
    racine.appendChild(grille);
  };

  if (!session()) { message('Réponses aux questions', 'Connecte-toi avec le compte qui a reçu un accès.', true); return; }
  jeton().then(function (s) {
    if (!s) { message('Réponses aux questions', 'Ta session est terminée. Reconnecte-toi.', true); return null; }
    var lire = function (nom) {
      return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
        method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: '{}'
      });
    };
    var jeux = lire('jeux_statistiques').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return lire('sondages_statistiques').then(function (r) {
      if (r.status === 401 || r.status === 403) { message('Accès réservé', "Ce compte n'a pas d'accès administrateur."); return null; }
      if (!r.ok) throw new Error(String(r.status));
      return Promise.all([r.json(), jeux]).then(function (d) { afficher(d[0], d[1]); });
    });
  }).catch(function () { message('Réponses aux questions', 'Impossible de charger les réponses. Réessaie dans un instant.'); });
})();
