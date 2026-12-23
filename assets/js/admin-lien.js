/* Bande du haut (Timo, 23 déc. 2026) : les trois parties sont visibles de tous, un cadenas marque celles qui demandent un accès.
   Il disparaît pour un élève ESTP vérifié (L'appli étudiante) et pour un compte qui a un rôle (Administration, supabase/52-administration.sql).
   Le rôle est redemandé au plus une fois toutes les 12 heures, et oublié à la déconnexion. Le vrai verrou est côté serveur. */
(function () {
  'use strict';
  var lien = document.querySelector('.bande a[data-partie="admin"]');
  var cfgEl = document.getElementById('postuler-config');
  if (!lien || !cfgEl) return;
  var ouvrir = function (a, oui) { a.classList.toggle('ouvert', !!oui); if (oui) a.removeAttribute('title'); };
  var appli = document.querySelector('.bande a[data-partie="appli"]');
  try { if (appli && window.localStorage.getItem('impact-eleve') === '1') ouvrir(appli, true); } catch (e) { /* rien */ }
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token', MEMO = 'impact-admin-role';
  var s = null, m = null;
  try { s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); } catch (e) { s = null; }
  try { m = JSON.parse(window.localStorage.getItem(MEMO) || 'null'); } catch (e) { m = null; }
  if (!s || !s.access_token) { try { window.localStorage.removeItem(MEMO); } catch (e) { /* rien */ } return; }
  // Connecté avec son adresse de l'école : elle est confirmée par le code reçu, pas besoin d'attendre la réponse de la base.
  if (appli && /@([a-z0-9-]+\.)*estp\.fr$/i.test((s.user && s.user.email) || '')) ouvrir(appli, true);
  if (m && m.u === s.user.id && m.r) ouvrir(lien, true);
  if (m && m.u === s.user.id && Date.now() - m.t < 12 * 3600 * 1000) return;
  if (s.expires_at && s.expires_at * 1000 < Date.now()) return;
  fetch(cfg.url + '/rest/v1/rpc/admin_role', {
    method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: '{}'
  }).then(function (r) { return r.ok ? r.json() : null; }).then(function (r) {
    try { window.localStorage.setItem(MEMO, JSON.stringify({ u: s.user.id, r: r || null, t: Date.now() })); } catch (e) { /* rien */ }
    ouvrir(lien, r);
  }).catch(function () { /* rien */ });
})();
