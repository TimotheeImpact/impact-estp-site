/* Administration d'Impact : ce que partagent tous les outils (Timo, 23 déc. 2026).
   Chargé avant le script de chaque page de /administration/. Expose window.ImpactAdmin.
   Le vrai verrou est dans Supabase : chaque fonction vérifie l'outil et le campus de la personne (SQL 55 et 57).
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement seulement. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('postuler-config');
  if (!cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;

  /* ---------- Outils DOM ---------- */
  function ajouter(n, kids) {
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k == null || k === false || k === '') continue;
      if (Array.isArray(k)) ajouter(n, k);
      else n.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
    }
    return n;
  }
  function regler(n, p) {
    if (!p) return n;
    for (var k in p) {
      var v = p[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.setAttribute('class', v);
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') n[k] = !!v;
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    return n;
  }
  function h(tag, p) { return ajouter(regler(document.createElement(tag), p), [].slice.call(arguments, 2)); }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

  /* ---------- Session et API ---------- */
  var CLE = '';
  try { CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { return; }
  function session() {
    try { var s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); return s && s.access_token && s.user ? s : null; } catch (e) { return null; }
  }
  function jeton() {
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
  }
  function rpc(nom, args) {
    return jeton().then(function (s) {
      if (!s) throw new Error('session');
      return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
        method: 'POST',
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {})
      });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) throw new Error((d && d.message) || ('HTTP ' + r.status));
        return d;
      });
    });
  }

  /* ---------- Noms ---------- */
  var CAMPUS = { cachan: 'Cachan', troyes: 'Troyes', dijon: 'Dijon', orleans: 'Orléans', aix: 'Aix-en-Provence' };
  // [adresse, nom, ce qu'on y fait, picto]
  var OUTILS = {
    salles: ['/administration/salles/', 'Demandes de salle', 'Accorder ou refuser les salles demandées par les assos.', 'accueil'],
    materiel: ['/administration/materiel/', 'Prêt de matériel', 'Sono, vidéoprojecteur, barnum : le stock et les demandes.', 'copier'],
    evenements: ['/administration/evenements/', 'Évènements des assos', 'Valider soirées et sorties avant qu’elles aient lieu.', 'agenda'],
    dossiers: ['/administration/dossiers/', 'Dossiers des assos', 'Statuts, assurance, assemblée générale : qui est à jour.', 'valider'],
    stages: ['/administration/stages/', 'Tableau des stages', 'Entreprises, durées et gratifications, sans aucun nom.', 'offres'],
    annonces: ['/administration/annonces/', 'Annonces officielles', 'Écrire à un campus ou à une promo, sur le téléphone.', 'publier'],
    classements: ['/administration/classements/', 'Classements', 'Saisir, contrôler et simuler les classements de l’école.', 'tableau'],
    questions: ['/administration/questions/', 'Réponses des élèves', 'Les réponses aux questions de l’accueil, en totaux.', 'oeil'],
    acces: ['/administration/acces/', 'Accès', 'Qui utilise quel outil, et les demandes à valider.', 'cle']
  };

  /* ---------- Écran ---------- */
  function message(racine, titre, texte, lien) {
    vider(racine);
    ajouter(racine, [h('div', { class: 'adm-vide' }, h('h1', null, titre), h('p', null, texte), lien ? h('p', null, h('a', { class: 'btn', href: lien[1] }, lien[0])) : null)]);
  }
  function entete(titre, sous, extra) {
    return h('header', { class: 'adm-tete' },
      h('p', { class: 'adm-sur' }, h('a', { href: '/administration/' }, 'Administration'), sous ? ' · ' + sous : ''),
      h('div', { class: 'adm-row adm-sp' }, h('h1', null, titre), extra || null));
  }
  function choixCampus(liste, valeur, tous, nom) {
    return h('select', { 'aria-label': nom || 'Campus' }, tous ? h('option', { value: '' }, tous) : null,
      liste.map(function (k) { return h('option', { value: k, selected: k === valeur }, CAMPUS[k] || k); }));
  }
  function nomCampus(liste) { return liste.length === 1 ? 'Campus de ' + CAMPUS[liste[0]] : liste.length === 5 ? 'Tous les campus' : liste.map(function (k) { return CAMPUS[k]; }).join(', '); }
  function format(opts) { return function (d) { return d ? new Intl.DateTimeFormat('fr-FR', opts).format(new Date(d)) : ''; }; }

  // « Me prévenir sur cet appareil » : le même interrupteur que dans Paramètres (assets/js/notifs.js), posé là où on en a besoin.
  function cloche() {
    var inter = document.getElementById('nt-switch'), bloc = document.getElementById('nt-bloc'), info = document.getElementById('nt-msg');
    if (!inter || !bloc) return null;
    var b = h('button', { type: 'button' }), m = h('p', { class: 'adm-s', role: 'status' });
    var boite = h('div', { class: 'ab-cloche' }, b, m);
    var peindre = function () {
      boite.hidden = bloc.hidden;
      b.textContent = inter.checked ? 'Notifications actives sur cet appareil' : 'Me prévenir sur cet appareil';
      b.disabled = inter.checked || inter.disabled;
      m.textContent = info && !info.hidden ? info.textContent : '';
    };
    b.addEventListener('click', function () { inter.checked = true; inter.dispatchEvent(new Event('change', { bubbles: true })); peindre(); });
    new MutationObserver(peindre).observe(bloc, { attributes: true, childList: true, subtree: true, characterData: true });
    // L'état coché ne déclenche pas d'observateur : on relit quelques fois après l'ouverture.
    [300, 1200, 3000].forEach(function (t) { setTimeout(peindre, t); });
    peindre();
    return boite;
  }

  // Ouvre une page d'outil : session, puis droit sur l'outil, puis la page.
  function ouvrir(racine, outil, suite) {
    var nom = OUTILS[outil][1];
    if (!session()) { message(racine, nom, 'Connectez-vous avec le compte qui a reçu un accès.', ['Se connecter', '/mon-profil/?espace=administration']); return; }
    rpc('admin_mes_outils').then(function (r) {
      var o = r && r.outils && Object.prototype.hasOwnProperty.call(r.outils, outil) ? r.outils[outil] : null;
      memoriser(r);
      if (!o) { message(racine, 'Accès réservé', 'Ce compte n’a pas accès à cet outil.', ['Voir mes outils', '/administration/']); return; }
      return suite(o, r);
    }).catch(function (e) { message(racine, nom, 'Impossible de charger : ' + e.message); });
  }
  function memoriser(r) {
    var role = r && (r.role || (Object.keys(r.outils || {}).length ? 'outils' : null));
    try { window.localStorage.setItem('impact-admin-role', JSON.stringify({ u: session().user.id, r: role || null, t: Date.now() })); } catch (e) { /* rien */ }
  }

  window.ImpactAdmin = { h: h, ajouter: ajouter, vider: vider, session: session, rpc: rpc, message: message, entete: entete, cloche: cloche, ouvrir: ouvrir,
    memoriser: memoriser, choixCampus: choixCampus, nomCampus: nomCampus, CAMPUS: CAMPUS, OUTILS: OUTILS,
    jour: format({ weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }),
    quand: format({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }),
    date: format({ day: 'numeric', month: 'short', year: 'numeric' }) };
})();
