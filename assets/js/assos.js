/* Mes assos (Mon profil) : suivre des assos, demander un accès, publier les évènements de son asso.
   Base : supabase/18-assos.sql. Les évènements des assos suivies s'affichent dans Mon agenda (agenda.js écoute « impact:assos »).
   Même principe que agenda.js : session lue dans le navigateur, appels directs à l'API de Supabase.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var bloc = document.getElementById('assos');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('assos-textes').textContent) || {}; } catch (e) { T = {}; }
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
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = Object.assign({ apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, o.headers || {});
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body });
    });
  };
  var json = function (r) { return r.ok ? r.json() : []; };

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var msg = $('as-msg');
  var message = function (texte, type) {
    msg.textContent = texte || '';
    msg.hidden = !texte;
    msg.classList.toggle('erreur', type === 'erreur');
    msg.classList.toggle('ok', type === 'ok');
  };
  var langue = document.documentElement.lang || 'fr';
  var fDate = null;
  try { fDate = new Intl.DateTimeFormat(langue, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { /* rien */ }
  var prevenirAgenda = function () {
    try { document.dispatchEvent(new CustomEvent('impact:assos')); } catch (e) { /* rien */ }
  };

  var assos = [], suivies = {}, membre = [], courante = '';
  var pageAssos = !!bloc.closest('.assos-page');
  var viaLien = window.location.hash === '#assos'; // Lien du mail « Ton accès asso est prêt ».

  /* ---------- Assos suivies ---------- */
  var compter = function () { $('as-n').textContent = String(Object.keys(suivies).length); };
  var dessinerListe = function () {
    var ul = $('as-liste');
    vider(ul);
    if (!pageAssos) {
      // Mon profil : seulement les assos suivies ; on en ajoute ou on en retire depuis la page Associations.
      var miennes = assos.filter(function (a) { return suivies[a.id]; });
      miennes.forEach(function (a) {
        var ligne = el('li');
        var lien = $('as-fiche').cloneNode(false);
        lien.removeAttribute('id');
        lien.hidden = false;
        lien.textContent = a.nom;
        lien.search = '?id=' + encodeURIComponent(a.id);
        ligne.appendChild(lien);
        ul.appendChild(ligne);
      });
      $('as-vide').hidden = miennes.length > 0;
      return;
    }
    assos.forEach(function (a) {
      var li = el('li');
      var b = el('button', 'assos-chip', a.nom);
      b.type = 'button';
      var oui = !!suivies[a.id];
      b.setAttribute('aria-pressed', oui ? 'true' : 'false');
      b.title = oui ? txt('ne_plus_suivre') : txt('suivre');
      b.addEventListener('click', function () {
        var s = lire();
        if (!s) return;
        b.disabled = true;
        var req = suivies[a.id]
          ? api('/rest/v1/assos_abonnes?asso_id=eq.' + encodeURIComponent(a.id) + '&etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'DELETE' })
          : api('/rest/v1/assos_abonnes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ etudiant_id: s.user.id, asso_id: a.id }) });
        req.then(function (r) {
          b.disabled = false;
          if (!r.ok) { message(txt('erreur'), 'erreur'); return; }
          if (suivies[a.id]) delete suivies[a.id]; else suivies[a.id] = true;
          message('');
          dessinerListe();
          compter();
          prevenirAgenda();
        }).catch(function () { b.disabled = false; message(txt('erreur'), 'erreur'); });
      });
      li.appendChild(b);
      ul.appendChild(li);
    });
    $('as-vide').hidden = assos.length > 0;
  };

  /* ---------- Membre d'une asso : publier ---------- */
  var nomAsso = function (id) {
    var a = assos.filter(function (x) { return x.id === id; })[0];
    return a ? a.nom : id;
  };
  var chargerEvts = function () {
    var ul = $('as-evts');
    vider(ul);
    var depuis = new Date().toISOString();
    api('/rest/v1/assos_evenements?select=id,titre,debut,fin,lieu&statut=eq.publie&asso_id=eq.' + encodeURIComponent(courante) + '&fin=gt.' + encodeURIComponent(depuis) + '&order=debut.asc').then(json).then(function (rows) {
      vider(ul);
      (rows || []).forEach(function (e) {
        var li = el('li', 'assos-evt');
        var corps = el('span', 'assos-evt-corps');
        corps.appendChild(el('b', '', e.titre));
        corps.appendChild(el('span', 'assos-petit', [fDate ? fDate.format(new Date(e.debut)) : e.debut, e.lieu].filter(Boolean).join(' · ')));
        li.appendChild(corps);
        var x = el('button', 'lien-btn reglages-danger', txt('retirer'));
        x.type = 'button';
        x.addEventListener('click', function () {
          x.disabled = true;
          api('/rest/v1/assos_evenements?id=eq.' + encodeURIComponent(e.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ statut: 'retire' }) }).then(function (r) {
            if (!r.ok) { x.disabled = false; message(txt('erreur'), 'erreur'); return; }
            message(txt('retire_ok'), 'ok');
            chargerEvts();
            prevenirAgenda();
          });
        });
        li.appendChild(x);
        ul.appendChild(li);
      });
      $('as-evts-vide').hidden = (rows || []).length > 0;
    });
    api('/rest/v1/rpc/abonnes_asso', { method: 'POST', body: JSON.stringify({ p_asso: courante }) }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      $('as-abonnes').textContent = typeof n === 'number' ? txt(n === 1 ? 'abonnes_1' : 'abonnes_n').replace('%n', n) : '';
    }).catch(function () { /* rien */ });
  };
  var dessinerGerer = function () {
    var g = $('as-gerer');
    g.hidden = !membre.length;
    if (!membre.length) return;
    if (membre.indexOf(courante) === -1) courante = membre[0];
    var t = $('as-gerer-t');
    vider(t);
    if (membre.length > 1) {
      var sel = el('select', 'assos-choix');
      sel.setAttribute('aria-label', txt('choisir_asso'));
      membre.forEach(function (id) { var o = el('option', '', nomAsso(id)); o.value = id; sel.appendChild(o); });
      sel.value = courante;
      sel.addEventListener('change', function () { courante = sel.value; var nv2 = $('as-nouvel'); if (nv2) nv2.search = '?id=' + encodeURIComponent(courante) + '&nouvel=1'; chargerEvts(); });
      t.appendChild(el('span', '', txt('publier_pour') + ' '));
      t.appendChild(sel);
    } else {
      t.textContent = txt('publier_pour') + ' ' + nomAsso(courante);
    }
    var nv = $('as-nouvel');
    if (nv) nv.search = '?id=' + encodeURIComponent(courante) + '&nouvel=1';
    chargerEvts();
  };

  var deuxChiffres = function (n) { return String(n).padStart(2, '0'); };
  // Date du jour par défaut au format AAAA-MM-JJ local.
  var aujourdhui = function () { var d = new Date(); return d.getFullYear() + '-' + deuxChiffres(d.getMonth() + 1) + '-' + deuxChiffres(d.getDate()); };
  $('as-date').min = aujourdhui();
  $('as-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var titre = $('as-titre').value.trim();
    var jour = $('as-date').value, h1 = $('as-h1').value, h2 = $('as-h2').value;
    var lien = $('as-lien').value.trim();
    if (titre.length < 3) { message(txt('manque_titre'), 'erreur'); $('as-titre').focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || !/^\d{2}:\d{2}/.test(h1) || !/^\d{2}:\d{2}/.test(h2)) { message(txt('manque_date'), 'erreur'); $('as-date').focus(); return; }
    if (lien && !/^https:\/\/[^\s<>"]+$/i.test(lien)) { message(txt('lien_invalide'), 'erreur'); $('as-lien').focus(); return; }
    var debut = new Date(jour + 'T' + h1);
    var fin = new Date(jour + 'T' + h2);
    if (fin <= debut) fin.setDate(fin.getDate() + 1); // Soirée qui finit après minuit.
    if (isNaN(debut) || debut < new Date(Date.now() - 86400000)) { message(txt('manque_date'), 'erreur'); return; }
    var b = $('as-form').querySelector('button');
    b.disabled = true;
    message(txt('envoi'));
    api('/rest/v1/assos_evenements', {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ asso_id: courante, titre: titre, debut: debut.toISOString(), fin: fin.toISOString(), lieu: $('as-lieu').value.trim(), lien: lien, description: $('as-desc').value.trim() })
    }).then(function (r) {
      b.disabled = false;
      if (!r.ok) {
        return r.text().then(function (t) { message(/limite/.test(t) ? txt('limite') : txt('erreur'), 'erreur'); });
      }
      $('as-form').reset();
      message(txt('publie_ok'), 'ok');
      chargerEvts();
      prevenirAgenda();
    }).catch(function () { b.disabled = false; message(txt('erreur'), 'erreur'); });
  });

  /* ---------- Demande d'accès ---------- */
  var majNomLibre = function () { $('as-d-nom-l').hidden = !!$('as-d-asso').value; };
  $('as-d-asso').addEventListener('change', majNomLibre);
  $('as-demande-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var id = $('as-d-asso').value;
    var nom = $('as-d-nom').value.trim();
    if (!id && nom.length < 2) { message(txt('manque_nom'), 'erreur'); $('as-d-nom').focus(); return; }
    var corps = { role: $('as-d-role').value.trim() };
    if (id) corps.asso_id = id; else corps.nom_asso = nom;
    var b = $('as-demande-form').querySelector('button');
    b.disabled = true;
    api('/rest/v1/assos_demandes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(corps) }).then(function (r) {
      b.disabled = false;
      if (!r.ok && r.status !== 409) { message(txt('erreur'), 'erreur'); return; }
      $('as-demande').hidden = true;
      $('as-attente').hidden = false;
      message(txt('demande_ok'), 'ok');
    }).catch(function () { b.disabled = false; message(txt('erreur'), 'erreur'); });
  });

  // Page Associations : la bulle « Créer un compte asso » ouvre la demande.
  var ouvrirDemande = function () {
    var d = $('as-demande');
    if (d.hidden) { ($('as-attente').hidden ? $('as-gerer') : $('as-attente')).scrollIntoView({ block: 'center' }); return; }
    d.open = true;
    d.scrollIntoView({ block: 'center' });
  };
  document.querySelectorAll('.assos-creer').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); ouvrirDemande(); });
  });
  /* ---------- Chargement ---------- */
  var charger = function () {
    Promise.all([
      api('/rest/v1/assos?select=id,nom&order=nom.asc').then(function (r) { return r.ok ? r.json() : null; }),
      api('/rest/v1/assos_abonnes?select=asso_id').then(json),
      api('/rest/v1/assos_membres?select=asso_id').then(json),
      api('/rest/v1/assos_demandes?select=id&statut=eq.en_attente').then(json)
    ]).then(function (res) {
      if (!Array.isArray(res[0])) return;
      assos = res[0];
      suivies = {};
      (res[1] || []).forEach(function (x) { suivies[x.asso_id] = true; });
      membre = (res[2] || []).map(function (x) { return x.asso_id; });
      var attente = (res[3] || []).length > 0;
      bloc.hidden = false;
      dessinerListe();
      compter();
      dessinerGerer();
      var sel = $('as-d-asso');
      while (sel.options.length > 1) sel.remove(1);
      assos.forEach(function (a) { if (membre.indexOf(a.id) === -1) { var o = el('option', '', a.nom); o.value = a.id; sel.appendChild(o); } });
      majNomLibre();
      $('as-attente').hidden = !attente;
      $('as-demande').hidden = attente || membre.length > 0;
      if (viaLien) { viaLien = false; if (window.ImpactProfil) window.ImpactProfil.vers(bloc); bloc.scrollIntoView(); }
      if (pageAssos) {
        bloc.open = true;
        if (window.location.hash === '#as-demande') ouvrirDemande();
      }
    }).catch(function () { /* tables pas encore créées : le bloc reste caché */ });
  };

  // Élève connecté seulement (pas les comptes entreprise). La session peut arriver un peu après (lien magique).
  var essais = 0;
  var demarrer = function () {
    var role = '';
    try { role = window.localStorage.getItem('impact-role') || ''; } catch (e) { /* rien */ }
    if (lire() && role !== 'entreprise') { charger(); return; }
    if (role === 'entreprise') return;
    if (++essais < 20) window.setTimeout(demarrer, 500);
  };
  demarrer();
})();
