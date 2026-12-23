/* Lien « Administration » de la bande du haut (Timo, 23 déc. 2026) : visible seulement des comptes qui ont un rôle
   (supabase/52-administration.sql). Le rôle est redemandé au plus une fois toutes les 12 heures, et oublié à la déconnexion. */
(function () {
  'use strict';
  var lien = document.querySelector('.bande a[data-partie="admin"]');
  var cfgEl = document.getElementById('postuler-config');
  if (!lien || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token', MEMO = 'impact-admin-role';
  var s = null, m = null;
  try { s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); } catch (e) { s = null; }
  try { m = JSON.parse(window.localStorage.getItem(MEMO) || 'null'); } catch (e) { m = null; }
  if (!s || !s.access_token) { try { window.localStorage.removeItem(MEMO); } catch (e) { /* rien */ } return; }
  if (m && m.u === s.user.id && m.r) lien.hidden = false;
  if (m && m.u === s.user.id && Date.now() - m.t < 12 * 3600 * 1000) return;
  if (s.expires_at && s.expires_at * 1000 < Date.now()) return;
  fetch(cfg.url + '/rest/v1/rpc/admin_role', {
    method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: '{}'
  }).then(function (r) { return r.ok ? r.json() : null; }).then(function (r) {
    try { window.localStorage.setItem(MEMO, JSON.stringify({ u: s.user.id, r: r || null, t: Date.now() })); } catch (e) { /* rien */ }
    lien.hidden = !r;
  }).catch(function () { /* rien */ });
})();
