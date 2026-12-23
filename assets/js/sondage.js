/* Question de l'accueil, en petit sur le côté (supabase/54-questions-eleves.sql).
   Tout le monde répond, avec ou sans compte (Timo, 23 déc.), voit les résultats, et trouve une autre question à sa visite suivante. Quand il
   a répondu à tout, la carte disparaît. Sans compte, un numéro au hasard gardé sur l'appareil évite de compter deux fois la même personne ;
   à la connexion, ses réponses passent sur son compte (supabase/58-agenda-perso-et-visiteurs.sql).
   Les réponses sont comptées dans /administration/questions/ (assets/js/admin-questions.js).
   Aucun HTML écrit depuis ce script : uniquement createElement et textContent. */
(function () {
  'use strict';
  /* Grand écran : la question entre dans la marge après un écran de défilement, puis le jeu la remplace après deux (data-apres). De retour en haut, ils s'effacent. */
  var rails = document.querySelectorAll('.cote-rail[data-apres]');
  if (rails.length) {
    var attente = false;
    var placer = function () {
      attente = false;
      var actif = null;
      rails.forEach(function (r) { if (window.scrollY >= Number(r.getAttribute('data-apres')) * window.innerHeight * 0.9) actif = r; });
      rails.forEach(function (r) { r.classList.toggle('vu', r === actif); });
    };
    var demander = function () { if (!attente) { attente = true; window.requestAnimationFrame(placer); } };
    window.addEventListener('scroll', demander, { passive: true });
    window.addEventListener('resize', demander);
    placer();
  }

  var zone = document.getElementById('sondage');
  var cfgEl = document.getElementById('postuler-config');
  if (!zone || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var T = {};
  try { T = JSON.parse(document.getElementById('sondage-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  var langue = zone.getAttribute('data-langue') || 'fr';
  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var session = null;
  try {
    var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
    if (s && s.access_token && s.expires_at && s.expires_at * 1000 > Date.now() + 30000 && window.localStorage.getItem('impact-role') !== 'entreprise') session = s;
    if (window.localStorage.getItem('impact-role') === 'entreprise') return; // les questions s'adressent aux étudiants
  } catch (e) { /* rien */ }
  var CLE_VISITEUR = 'impact-visiteur', visiteur = null;
  try { visiteur = window.localStorage.getItem(CLE_VISITEUR); } catch (e) { /* rien */ }
  // Créé seulement au moment de répondre.
  var numero = function () {
    if (!visiteur) {
      visiteur = window.crypto.randomUUID ? window.crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) {
        return (Number(c) ^ (window.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16);
      });
      try { window.localStorage.setItem(CLE_VISITEUR, visiteur); } catch (e) { /* navigation privée */ }
    }
    return visiteur;
  };

  var rpc = function (nom, corps) {
    return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
      method: 'POST',
      headers: { apikey: cfg.cle, Authorization: 'Bearer ' + (session ? session.access_token : cfg.cle), 'Content-Type': 'application/json' },
      body: JSON.stringify(corps || {})
    }).then(function (r) { return r.ok ? r.text().then(function (x) { return x ? JSON.parse(x) : null; }) : Promise.reject(new Error(String(r.status))); });
  };
  // Langues d'interface (es, pt, tr…) : la question s'affiche en anglais.
  var dans = function (o) { return (o && (o[langue] || (langue !== 'fr' && o.en) || o.fr)) || ''; };
  var boite = zone.querySelector('.sondage-choix');
  var total = zone.querySelector('.sondage-total');
  var vote = false;

  var dessiner = function (d) {
    zone.querySelector('.sondage-q').textContent = dans(d.question);
    var votes = d.votes || [];
    var n = votes.reduce(function (a, b) { return a + b; }, 0);
    var aVote = d.mon_choix !== null && d.mon_choix !== undefined;
    var montrer = aVote; // résultats visibles une fois qu'on a voté
    while (boite.firstChild) boite.removeChild(boite.firstChild);
    (d.choix || []).forEach(function (c, i) {
      var pct = n ? Math.round(100 * (votes[i] || 0) / n) : 0;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sondage-opt' + (d.mon_choix === i ? ' choisi' : '');
      b.setAttribute('aria-pressed', d.mon_choix === i ? 'true' : 'false');
      var barre = document.createElement('span');
      barre.className = 'sondage-barre';
      barre.style.setProperty('--pct', montrer ? pct + '%' : '0%');
      var l = document.createElement('span');
      l.className = 'sondage-l';
      l.textContent = dans(c);
      b.appendChild(barre);
      b.appendChild(l);
      if (montrer && n) {
        var v = document.createElement('span');
        v.className = 'sondage-pct';
        v.textContent = pct + ' %';
        b.appendChild(v);
      }
      b.addEventListener('click', function () {
        b.disabled = true;
        rpc('sondage_repondre', session ? { p_sondage: d.id, p_choix: i } : { p_sondage: d.id, p_choix: i, p_visiteur: numero() }).then(function (nd) { vote = true; dessiner(nd); }).catch(function () {
          b.disabled = false;
          total.textContent = txt('erreur');
        });
      });
      boite.appendChild(b);
    });
    zone.classList.toggle('resultats', montrer);
    total.textContent = vote ? txt('merci') : (montrer && n ? (n === 1 ? txt('une') : txt('reponses').replace('%n', n)) : '');
    zone.hidden = false;
  };

  var avant = session && visiteur ? rpc('sondage_rattacher', { p_visiteur: visiteur }).then(function () {
    try { window.localStorage.removeItem(CLE_VISITEUR); } catch (e) { /* rien */ }
  }).catch(function () { /* au prochain passage */ }) : Promise.resolve();
  avant.then(function () { return rpc('sondage_suivant', !session && visiteur ? { p_visiteur: visiteur } : {}); }).then(function (d) { if (d && d.question) dessiner(d); }).catch(function () { /* pas de question */ });
})();
