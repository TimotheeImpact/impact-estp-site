/* Favoris : un cœur sur les offres et les interviews, pour l'élève connecté.
   Même principe que postuler.js : session lue dans le navigateur, appels directs à l'API de Supabase.
   Sécurité côté base (supabase/05-…sql) : un élève ne voit et ne modifie que ses propres favoris. */
(function () {
  'use strict';
  var marques = document.querySelectorAll('[data-favori]');
  var cfgEl = document.getElementById('postuler-config');
  if (!marques.length || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var T = cfg.textes || {};
  var txt = function (k) { return T[k] || k; };
  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var lire = function () {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  if (!lire()) return;
  try { if (window.localStorage.getItem('impact-role') === 'entreprise') return; } catch (e) { /* rien */ }

  var jeton = function () {
    var s = lire();
    if (!s) return Promise.reject(new Error('session'));
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: cfg.cle, 'Content-Type': 'application/json' },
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
      var h = Object.assign({ apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token }, o.headers || {});
      return fetch(cfg.url + '/rest/v1/' + chemin, { method: o.method || 'GET', headers: h, body: o.body });
    });
  };

  var NS = 'http://www.w3.org/2000/svg';
  var coeur = function () {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.7 3.7 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.3 0 5.4 3.2 4.2 6.6-1.7 4.8-9.2 9.4-9.2 9.4z');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.9');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  };
  var etat = function (b, oui) {
    b.setAttribute('aria-pressed', oui ? 'true' : 'false');
    b.setAttribute('aria-label', oui ? txt('fav_enleve') : txt('fav_ajouter'));
    b.title = b.getAttribute('aria-label');
  };

  var boutons = [];
  marques.forEach(function (m) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'fav-coeur';
    b.appendChild(coeur());
    etat(b, false);
    var type = m.getAttribute('data-fav-type');
    var id = m.getAttribute('data-fav-id');
    b.addEventListener('click', function () {
      var oui = b.getAttribute('aria-pressed') !== 'true';
      etat(b, oui);
      var filtre = 'favoris?cible_type=eq.' + encodeURIComponent(type) + '&cible_id=eq.' + encodeURIComponent(id);
      var req = oui
        ? api('favoris', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ etudiant_id: lire().user.id, cible_type: type, cible_id: id, cible_nom: (m.getAttribute('data-fav-nom') || '').slice(0, 200), page: (m.getAttribute('data-fav-page') || window.location.pathname).slice(0, 300) })
        })
        : api(filtre, { method: 'DELETE' });
      req.then(function (r) { if (!r.ok && r.status !== 409) etat(b, !oui); }).catch(function () { etat(b, !oui); });
    });
    m.appendChild(b);
    boutons.push({ b: b, cle: type + ':' + id });
  });

  api('favoris?select=cible_type,cible_id').then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
    var faits = {};
    (rows || []).forEach(function (f) { faits[f.cible_type + ':' + f.cible_id] = true; });
    boutons.forEach(function (x) { if (faits[x.cle]) etat(x.b, true); });
  }).catch(function () { /* hors ligne */ });
})();
