/* Bloc « Aujourd'hui » de l'accueil (_includes/aujourdhui-eleve.html) : prochain cours MyESTP, cours du jour,
   prochain évènement Impact. Mêmes sources que Mon agenda (fonction Supabase « agenda », /evenements.json).
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var bloc = document.getElementById('ajd');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('ajd-textes').textContent) || {}; } catch (e) { T = {}; }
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
  var role = '';
  try { role = window.localStorage.getItem('impact-role') || ''; } catch (e) { /* rien */ }
  if (!lire() || role === 'entreprise') return;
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
  var api = function (chemin) {
    return jeton().then(function (s) {
      return fetch(cfg.url + chemin, { headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token } });
    });
  };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var langue = document.documentElement.lang || 'fr';
  var fmt = function (o) { try { return new Intl.DateTimeFormat(langue, o); } catch (e) { return null; } };
  var fHeure = fmt({ hour: '2-digit', minute: '2-digit' });
  var fJour = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
  var fProche = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
  var fCourt = fmt({ day: 'numeric', month: 'short' });
  var heure = function (d) { return fHeure ? fHeure.format(d) : d.toTimeString().slice(0, 5); };
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  var cle = function (d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  var teinte = function (titre) {
    var base = String(titre || '').toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/^\s*(cm|td|tp|ed|cours|tutorat|projet|examen|exam|ds|partiel|soutenance|rattrapage|contr[ôo]le|[ée]valuation)\b[^-]*-\s*/i, '').replace(/\s*-\s*(cm|td|tp|cours)\b.*$/i, '').trim();
    var h = 0;
    for (var i = 0; i < base.length; i++) h = (h * 31 + base.charCodeAt(i)) >>> 0;
    if (/\b(exam(en)?s?|[ée]val(uation)?s?|partiels?|ds|contr[ôo]les?|soutenances?|rattrapages?|qcm|midterm|final exam|assessment|jury)\b/i.test(String(titre || ''))) return 'agenda-eval';
    return 'agenda-c' + (h % 12);
  };
  var maintenant = new Date();
  document.getElementById('ajd-date').textContent = cap(fJour ? fJour.format(maintenant) : '');
  var cartes = document.getElementById('ajd-cartes');

  // « ancre » : l'endroit de la page Évènements à ouvrir. Le lien est copié du modèle de la page.
  var modele = document.getElementById('ajd-modele');
  var carte = function (cls, haut, titre, bas, ancre) {
    var c = ancre ? modele.cloneNode(false) : el('div');
    c.className = 'ajd-carte ' + (cls || '');
    if (ancre) { c.removeAttribute('id'); c.hidden = false; c.hash = ancre; }
    c.appendChild(el('span', 'ajd-haut', haut));
    c.appendChild(el('span', 'ajd-titre', titre));
    if (bas) c.appendChild(el('span', 'ajd-bas', bas));
    cartes.appendChild(c);
  };

  Promise.all([
    api('/rest/v1/agendas_eleves?select=url').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
    fetch(bloc.getAttribute('data-evenements')).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
  ]).then(function (res) {
    var relie = res[0] && res[0].length;
    var evts = res[1] || [];
    var cours = relie
      ? api('/functions/v1/agenda').then(function (r) {
          if (!r.ok) return { evenements: [] };
          return r.json().then(function (d) {
            // Même copie que l'agenda (assets/js/agenda.js) : il s'ouvrira instantanément.
            try { var s = lire(); window.localStorage.setItem('impact-agenda-cours', JSON.stringify({ u: s && s.user ? s.user.id : '', t: Date.now(), d: d })); } catch (e) { /* rien */ }
            return d;
          });
        }).catch(function () { return { evenements: [] }; })
      : Promise.resolve(null);
    return cours.then(function (d) {
      if (d) {
        var liste = (d.evenements || []).filter(function (x) { return !x.journee; }).map(function (x) {
          return { debut: new Date(x.debut), fin: new Date(x.fin), titre: x.titre, lieu: x.lieu };
        });
        var duJour = liste.filter(function (x) { return cle(x.debut) === cle(maintenant); });
        var proch = liste.filter(function (x) { return x.fin > maintenant; })[0];
        if (proch) {
          var q;
          if (proch.debut <= maintenant) q = txt('en_cours').replace('%h', heure(proch.fin));
          else if (cle(proch.debut) === cle(maintenant)) {
            var min = Math.round((proch.debut - maintenant) / 60000);
            q = min < 60 ? txt('dans_min').replace('%n', min) : txt('a').replace('%h', heure(proch.debut));
          } else q = cap(fProche ? fProche.format(proch.debut) : '') + ', ' + heure(proch.debut);
          carte('ajd-cours ' + teinte(proch.titre), q, proch.titre, proch.lieu);
        }
        var restants = duJour.filter(function (x) { return x.fin > maintenant; });
        if (duJour.length) {
          carte('ajd-stat', txt('cours_jour'), restants.length ? txt('n_restants').replace('%n', restants.length).replace('%t', duJour.length) : txt('fini'),
            restants.length ? txt('fin_a').replace('%h', heure(duJour[duJour.length - 1].fin)) : '');
        } else if (!proch) carte('ajd-stat', txt('cours_jour'), txt('aucun'), '');
      } else {
        carte('ajd-relier', 'MyESTP', txt('relier'), txt('relier_bas'), 'agenda-relier');
      }
      // Zone choisie dans Mon agenda (gardée sur l'appareil), sinon la ville des cours, sinon l'Île-de-France.
      var Z = { partout: [], zones: [] };
      try { Z = JSON.parse(document.getElementById('ajd-zones').textContent) || Z; } catch (e2) { /* rien */ }
      var norm = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
      var z = '';
      try { z = window.localStorage.getItem('impact-zone') || ''; } catch (e2) { /* rien */ }
      if (!z) { try { z = window.localStorage.getItem('impact-zone-auto') || ''; } catch (e2) { /* rien */ } }
      if (!z) {
        var lieux = norm(((d && d.evenements) || []).map(function (x) { return x.lieu; }).join(' '));
        var trouvee = Z.zones.filter(function (x) { return x.id !== 'idf' && x.id !== 'france' && x.villes.some(function (m) { return lieux.indexOf(m) !== -1; }); })[0];
        z = trouvee ? trouvee.id : 'idf';
      }
      var defZ = Z.zones.filter(function (x) { return x.id === z; })[0];
      var dansZone = function (ville) {
        if (z === 'france') return true;
        var v = norm(ville);
        if (!v || Z.partout.some(function (m) { return v.indexOf(m) !== -1; })) return true;
        return !!defZ && defZ.villes.some(function (m) { return v.indexOf(m) !== -1; });
      };
      var auj = new Date(maintenant); auj.setHours(0, 0, 0, 0);
      var e = evts.filter(function (x) { return new Date(x.debut + 'T00:00:00') >= auj && dansZone(x.ville); }).sort(function (a, b) { return a.debut < b.debut ? -1 : 1; })[0];
      if (e) {
        var dt = new Date(e.debut + 'T00:00:00');
        carte('ajd-evt', (fCourt ? fCourt.format(dt) : e.debut) + ' · ' + txt('evenement'), (e.titre && (e.titre[langue] || e.titre.fr)) || '', e.ville || '',
          'evt-' + e.id);
      }
      bloc.hidden = !cartes.children.length;
    });
  });

  /* ---------- Bandeau « Complète ton profil » : les 11 informations attendues (comme la jauge de Mon profil) ---------- */
  var bandeau = document.getElementById('profil-bandeau');
  if (bandeau) {
    var CHAMPS = ['prenom', 'nom', 'ecole', 'annee', 'specialite', 'recherche', 'disponibilite', 'duree', 'zone', 'presentation', 'cv_nom'];
    var montrerBandeau = function (n) {
      var pct = Math.round(100 * n / CHAMPS.length);
      if (pct >= 100) { bandeau.hidden = true; return; }
      document.getElementById('pb-pct').textContent = pct + ' %';
      document.getElementById('pb-anneau').style.setProperty('--pct', pct);
      var reste = CHAMPS.length - n;
      document.getElementById('pb-manque').textContent = txt(reste > 1 ? 'profil_reste_n' : 'profil_reste_1').replace('%n', reste);
      bandeau.hidden = false;
    };
    var s0 = lire();
    api('/rest/v1/etudiants?select=' + CHAMPS.join(',') + '&id=eq.' + encodeURIComponent(s0.user.id)).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (rows) {
      var d = (rows && rows[0]) || {};
      var n = CHAMPS.filter(function (c) { var v = d[c]; return Array.isArray(v) ? v.length : !!v; }).length;
      try { window.localStorage.setItem('impact-profil-n', String(n)); } catch (e) { /* rien */ }
      montrerBandeau(n);
    }).catch(function () {
      var n = null;
      try { n = window.localStorage.getItem('impact-profil-n'); } catch (e) { /* rien */ }
      if (n !== null) montrerBandeau(+n);
    });
  }
})();
