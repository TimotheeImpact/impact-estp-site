/* Impact ESTP : points du classement (onglet Parcours et jeux), voir supabase/38-classement.sql.
   window.ImpactPoints.ajouter(source, points) et window.ImpactPoints.top(cursus).
   Sans compte élève vérifié, rien n'est envoyé et le classement reste vide. */
(function () {
  'use strict';
  var cfg = {};
  try { cfg = JSON.parse((document.getElementById('postuler-config') || {}).textContent || '{}') || {}; } catch (e) { cfg = {}; }
  var CLE = '';
  try { CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { CLE = ''; }
  var session = function () {
    if (!CLE) return null;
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
  var rpc = function (nom, corps) {
    if (!cfg.url || !cfg.cle) return Promise.resolve(null);
    return jeton().then(function (s) {
      if (!s) return null;
      return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
        method: 'POST',
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify(corps || {})
      }).then(function (r) { return r.ok ? r.json() : null; });
    }).catch(function () { return null; });
  };
  var cursus = function () {
    try { var c = JSON.parse(window.localStorage.getItem('impact-cursus') || 'null'); return c && /^[a-z0-9-]{1,20}$/.test(c.cursus) ? c.cursus : ''; } catch (e) { return ''; }
  };
  window.ImpactPoints = {
    // Une partie finie, avec ou sans compte (supabase/58-agenda-perso-et-visiteurs.sql) : seul le nombre est gardé.
    partie: function (jeu, gagne) {
      if (!cfg.url || !cfg.cle) return Promise.resolve();
      return jeton().then(function (s) {
        return fetch(cfg.url + '/rest/v1/rpc/jeu_compter', {
          method: 'POST', keepalive: true,
          headers: { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle), 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_jeu: jeu, p_gagne: !!gagne })
        });
      }).then(function () { /* compté */ }, function () { /* hors connexion */ });
    },
    connecte: function () { return !!session(); },
    ajouter: function (source, points) {
      if (!(points > 0)) return Promise.resolve(0);
      return rpc('points_ajouter', { p_source: source, p_points: Math.round(points), p_cursus: cursus() });
    },
    top: function (c) { return rpc('classement_top', { p_cursus: c || '' }); },
    // Élève ESTP vérifié (SQL 31) : true / false ; null si le serveur ne répond pas (hors connexion).
    eleve: function () {
      if (!session()) return Promise.resolve(false);
      return rpc('est_eleve', {}).then(function (ok) {
        if (ok === null) return null;
        try { if (ok === true) window.localStorage.setItem('impact-eleve', '1'); else window.localStorage.removeItem('impact-eleve'); } catch (e) { /* rien */ }
        return ok === true;
      });
    }
  };
})();
