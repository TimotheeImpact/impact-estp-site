/* Mon agenda (Mon profil) : l'emploi du temps MyESTP de l'élève + les évènements Impact, sur deux semaines.
   L'élève colle le lien d'export de MyESTP (table agendas_eleves, supabase/15-agenda-eleves.sql) ;
   la fonction Supabase « agenda » lit le calendrier côté serveur et renvoie les cours (supabase/functions/agenda).
   Même principe que favoris.js : session lue dans le navigateur, appels directs à l'API de Supabase.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var bloc = document.getElementById('agenda');
  var cfgEl = document.getElementById('postuler-config');
  if (!bloc || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('agenda-textes').textContent) || {}; } catch (e) { T = {}; }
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

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var msg = $('agenda-msg');
  var message = function (texte, type) {
    msg.textContent = texte || '';
    msg.hidden = !texte;
    msg.classList.toggle('erreur', type === 'erreur');
    msg.classList.toggle('ok', type === 'ok');
  };
  var langue = document.documentElement.lang || 'fr';
  var fJour, fHeure;
  try {
    fJour = new Intl.DateTimeFormat(langue, { weekday: 'long', day: 'numeric', month: 'long' });
    fHeure = new Intl.DateTimeFormat(langue, { hour: '2-digit', minute: '2-digit' });
  } catch (e) { fJour = null; fHeure = null; }
  var heure = function (d) { return fHeure ? fHeure.format(d) : d.toTimeString().slice(0, 5); };
  var cleJour = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var HOTE = /^https:\/\/connecteur\.alcuin\.com\/[^\s<>"]+$/i;
  var JOURS = 14;

  var aLien = false;
  var relier = $('agenda-relier');
  var vue = $('agenda-vue');

  // Évènements Impact de l'agenda (flux public) et ceux où l'élève a dit « J'y vais ».
  var evtsImpact = function () {
    var page = bloc.getAttribute('data-evts-page') || '';
    return Promise.all([
      fetch(bloc.getAttribute('data-evenements')).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
      api('/rest/v1/evenements_participants?select=evenement_id').then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
    ]).then(function (res) {
      var vais = {};
      (res[1] || []).forEach(function (x) { vais[x.evenement_id] = true; });
      return (res[0] || []).map(function (e) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.debut || '');
        if (!m) return null;
        return {
          debut: new Date(+m[1], +m[2] - 1, +m[3]), journee: true, impact: true, vais: !!vais[e.id],
          titre: (e.titre && (e.titre[langue] || e.titre.fr)) || '', lieu: [e.lieu, e.ville].filter(Boolean).join(', '),
          lien: page + '#' + e.id
        };
      }).filter(Boolean);
    });
  };

  var afficher = function (cours, impact, erreurCours) {
    var auj = new Date(); auj.setHours(0, 0, 0, 0);
    var fin = new Date(auj.getTime() + JOURS * 86400000);
    var tout = (cours || []).map(function (c) {
      return { debut: new Date(c.debut), fin: new Date(c.fin), journee: c.journee, titre: c.titre, lieu: c.lieu };
    }).concat((impact || []).filter(function (e) { return e.debut >= auj && e.debut < fin; }));
    tout.sort(function (a, b) { return a.debut - b.debut || (a.impact ? 1 : -1); });
    var jours = {};
    var ordre = [];
    tout.forEach(function (x) {
      var k = cleJour(x.debut);
      if (!jours[k]) { jours[k] = []; ordre.push(k); }
      jours[k].push(x);
    });
    var liste = $('agenda-jours');
    vider(liste);
    var demain = cleJour(new Date(auj.getTime() + 86400000));
    ordre.forEach(function (k) {
      var li = el('li', 'agenda-jour');
      var d = jours[k][0].debut;
      var nomJour = k === cleJour(auj) ? txt('aujourdhui') : k === demain ? txt('demain') : (fJour ? fJour.format(d) : k);
      li.appendChild(el('h3', 'agenda-jour-t', nomJour.charAt(0).toUpperCase() + nomJour.slice(1)));
      var ul = el('ul', 'agenda-items');
      jours[k].forEach(function (x) {
        var it = el('li', 'agenda-item' + (x.impact ? ' agenda-impact' : ''));
        it.appendChild(el('span', 'agenda-heure', x.journee ? txt('journee') : heure(x.debut) + ' – ' + heure(x.fin)));
        var corps = el('span', 'agenda-corps');
        if (x.impact && x.lien) {
          var a = el('a', 'agenda-titre', x.titre);
          a.href = x.lien;
          corps.appendChild(a);
        } else corps.appendChild(el('span', 'agenda-titre', x.titre));
        if (x.lieu) corps.appendChild(el('span', 'agenda-lieu', x.lieu));
        it.appendChild(corps);
        if (x.impact) it.appendChild(el('span', 'tag' + (x.vais ? ' tag-vais' : ''), x.vais ? txt('jy_vais') : 'Impact'));
        ul.appendChild(it);
      });
      li.appendChild(ul);
      liste.appendChild(li);
    });
    $('agenda-vide').hidden = ordre.length > 0;
    // Pastille du résumé : le prochain cours d'aujourd'hui (ou de demain)
    var maintenant = new Date();
    var prochain = tout.filter(function (x) { return !x.impact && !x.journee && x.fin > maintenant; })[0];
    var pastille = $('agenda-prochain');
    if (prochain && cleJour(prochain.debut) === cleJour(auj)) pastille.textContent = txt('prochain').replace('%h', heure(prochain.debut)).replace('%t', prochain.titre);
    else if (prochain && cleJour(prochain.debut) === demain) pastille.textContent = txt('demain_a').replace('%h', heure(prochain.debut));
    else pastille.textContent = aLien ? txt('relie') : '';
    pastille.classList.toggle('ok', aLien);
    pastille.classList.toggle('neutre', !aLien);
    if (erreurCours) message(erreurCours, 'erreur');
  };

  var charger = function () {
    message('');
    api('/rest/v1/agendas_eleves?select=url').then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (rows) {
      aLien = !!(rows && rows.length);
      relier.hidden = aLien;
      vue.hidden = false;
      $('agenda-changer').hidden = !aLien;
      $('agenda-retirer').hidden = !aLien;
      $('agenda-sep').hidden = !aLien;
      if (aLien) $('agenda-url').value = rows[0].url;
      var cours = aLien
        ? api('/functions/v1/agenda').then(function (r) {
            if (r.status === 404) return { erreur: txt('erreur_bientot') };
            return r.json().then(function (d) { return r.ok ? d : { erreur: d && d.erreur === 'ecole' ? txt('erreur_ecole') : txt('erreur_lecture') }; });
          }).catch(function () { return { erreur: txt('erreur_lecture') }; })
        : Promise.resolve({ evenements: [] });
      return Promise.all([cours, evtsImpact()]).then(function (res) {
        afficher(res[0].evenements || [], res[1], res[0].erreur);
        if (!aLien) $('agenda-prochain').textContent = txt('a_relier');
      });
    }).catch(function () {
      // Script 15 pas encore lancé : on montre au moins les évènements Impact.
      relier.hidden = true;
      vue.hidden = false;
      $('agenda-changer').parentNode.hidden = true;
      evtsImpact().then(function (impact) { afficher([], impact); });
    });
  };

  $('agenda-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var champ = $('agenda-url');
    var url = champ.value.trim().replace(/^webcal:\/\//i, 'https://');
    if (!HOTE.test(url)) { message(txt('lien_invalide'), 'erreur'); champ.focus(); return; }
    var s = lire();
    var b = ev.target.querySelector('button');
    b.disabled = true;
    message(txt('enregistrement'));
    var req = aLien
      ? api('/rest/v1/agendas_eleves?etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ url: url }) })
      : api('/rest/v1/agendas_eleves', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ etudiant_id: s.user.id, url: url }) });
    req.then(function (r) {
      b.disabled = false;
      if (!r.ok) { message(txt('erreur_enregistrement'), 'erreur'); return; }
      message(txt('relie_ok'), 'ok');
      charger();
    }).catch(function () { b.disabled = false; message(txt('erreur_enregistrement'), 'erreur'); });
  });
  $('agenda-changer').addEventListener('click', function () { relier.hidden = false; $('agenda-url').focus(); });
  $('agenda-retirer').addEventListener('click', function () {
    var s = lire();
    api('/rest/v1/agendas_eleves?etudiant_id=eq.' + encodeURIComponent(s.user.id), { method: 'DELETE' }).then(function (r) {
      if (!r.ok) { message(txt('erreur_enregistrement'), 'erreur'); return; }
      $('agenda-url').value = '';
      message(txt('retire_ok'), 'ok');
      charger();
    });
  });

  // Attend que l'élève soit connecté (Mon profil se charge, puis l'espace apparaît).
  var essais = 0;
  var demarrer = function () {
    var espace = $('c-espace');
    if (lire() && espace && !espace.hidden) {
      try { if (window.localStorage.getItem('impact-role') === 'entreprise') { bloc.hidden = true; return; } } catch (e) { /* rien */ }
      charger();
      return;
    }
    if (++essais < 40) window.setTimeout(demarrer, 500);
  };
  demarrer();
})();
