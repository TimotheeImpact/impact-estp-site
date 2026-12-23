/* Réponse de l'école à une demande de salle (Timo, 23 déc. 2026) : page /salle/?c=<code>, sans compte.
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement et textContent seulement. */
(function () {
  'use strict';
  var racine = document.getElementById('sa');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  var code = new URLSearchParams(window.location.search).get('c') || '';
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var CAMPUS = { cachan: 'Cachan', troyes: 'Troyes', dijon: 'Dijon', orleans: 'Orléans', aix: 'Aix-en-Provence' };
  var rpc = function (nom, args) {
    return fetch(cfg.url + '/rest/v1/rpc/' + nom, { method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + cfg.cle, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  };
  var vide = function (t) { vider(racine); racine.appendChild(el('p', 'tr-vide', t)); };
  if (!/^[0-9a-f]{40}$/.test(code)) { vide('Ce lien n\'est pas complet. Ouvrez-le depuis le mail reçu.'); return; }
  var dateTxt = function (d) { return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  var champ = function (libelle, input, cls) {
    var l = el('label', 'tr-champ' + (cls ? ' ' + cls : ''));
    l.appendChild(el('span', 'tr-champ-l', libelle)); l.appendChild(input);
    return l;
  };

  var afficher = function (d, merci) {
    vider(racine);
    if (merci) { var ok = el('p', 'compte-msg compte-msg-ok', 'Merci, l\'association est prévenue.'); ok.setAttribute('role', 'status'); racine.appendChild(ok); }
    var c = el('div', 'tr-form sa-carte');
    c.appendChild(el('h2', 'sa-titre', d.objet));
    var dl = el('dl', 'sa-infos');
    [['Association', d.asso], ['Campus', CAMPUS[d.campus] || d.campus], ['Date', dateTxt(d.date)], ['Horaires', d.debut + ' à ' + d.fin], ['Personnes', String(d.personnes)], ['Besoins', d.besoins], ['Demandé par', d.demandeur]].forEach(function (x) {
      if (!x[1]) return;
      dl.appendChild(el('dt', '', x[0])); dl.appendChild(el('dd', '', x[1]));
    });
    c.appendChild(dl);
    if ((d.ce_jour || []).length) {
      c.appendChild(el('p', 'tr-champ-l', 'Salles déjà accordées ce jour-là sur ce campus'));
      var ul = el('ul', 'sa-jour');
      d.ce_jour.forEach(function (x) { ul.appendChild(el('li', '', (x.salle || 'Salle à préciser') + ' · ' + x.debut + ' à ' + x.fin + ' · ' + x.asso)); });
      c.appendChild(ul);
    }
    racine.appendChild(c);
    if (d.statut === 'annulee') { racine.appendChild(el('p', 'tr-vide', 'L\'association a annulé cette demande.')); return; }
    if (d.statut !== 'attente') racine.appendChild(el('p', 'sa-etat sa-etat-' + d.statut, d.statut === 'accordee' ? 'Réponse envoyée : accordée, salle ' + d.salle : 'Réponse envoyée : refusée'));

    var f = el('form', 'tr-form');
    f.noValidate = true;
    var choix = d.statut === 'refusee' ? 'refusee' : 'accordee';
    var grp = el('div', 'ae-puces sa-choix'); grp.setAttribute('role', 'group'); grp.setAttribute('aria-label', 'Votre réponse');
    var iS = el('input'); iS.type = 'text'; iS.maxLength = 80; iS.value = d.salle || '';
    var cS = champ('Salle attribuée', iS);
    [['accordee', 'J\'accorde une salle'], ['refusee', 'Ce n\'est pas possible']].forEach(function (x) {
      var b = el('button', '', x[1]); b.type = 'button'; b.setAttribute('aria-pressed', x[0] === choix ? 'true' : 'false');
      b.addEventListener('click', function () {
        choix = x[0];
        grp.querySelectorAll('button').forEach(function (y) { y.setAttribute('aria-pressed', y === b ? 'true' : 'false'); });
        cS.hidden = choix !== 'accordee';
      });
      grp.appendChild(b);
    });
    cS.hidden = choix !== 'accordee';
    var iR = el('textarea'); iR.rows = 3; iR.maxLength = 600; iR.value = d.reponse || '';
    var iN = el('input'); iN.type = 'text'; iN.maxLength = 80; iN.autocomplete = 'name';
    var g = el('div', 'tr-grille');
    g.appendChild(cS); g.appendChild(champ('Votre nom', iN)); g.appendChild(champ('Message à l\'association (facultatif)', iR, 'tr-large'));
    var msg = el('p', 'tr-msg'); msg.setAttribute('role', 'status');
    var bas = el('p', 'tr-actions');
    var ok2 = el('button', 'btn primary', d.statut === 'attente' ? 'Envoyer la réponse' : 'Modifier la réponse'); ok2.type = 'submit';
    bas.appendChild(ok2);
    f.appendChild(grp); f.appendChild(g); f.appendChild(bas); f.appendChild(msg);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (choix === 'accordee' && !iS.value.trim()) { msg.textContent = 'Indiquez la salle attribuée.'; msg.className = 'tr-msg tr-msg-erreur'; iS.focus(); return; }
      ok2.disabled = true;
      rpc('salle_repondre', { p_code: code, p_statut: choix, p_salle: iS.value.trim(), p_reponse: iR.value.trim(), p_nom: iN.value.trim() }).then(function (r) {
        if (r !== true) throw new Error('refus');
        return charger(true);
      }).catch(function () { ok2.disabled = false; msg.textContent = 'La réponse n\'est pas partie. Réessayez dans un instant.'; msg.className = 'tr-msg tr-msg-erreur'; });
    });
    racine.appendChild(f);
  };
  var charger = function (merci) {
    return rpc('salle_par_code', { p_code: code }).then(function (d) {
      if (!d) { vide('Cette demande n\'existe plus.'); return; }
      afficher(d, merci);
      if (merci) window.scrollTo({ top: 0 });
    });
  };
  charger(false).catch(function () { vide('La page n\'a pas pu se charger. Réessayez dans un instant.'); });
})();
