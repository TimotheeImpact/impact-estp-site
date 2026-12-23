/* Question de l'accueil, en petit sur le côté (supabase/54-questions-eleves.sql).
   Un élève connecté répond, voit les résultats, et trouve une autre question à sa visite suivante. Quand il a répondu à tout, la carte
   disparaît. Sans compte, la question change chaque jour ; le choix est gardé et compté après la connexion.
   Les réponses sont comptées dans /administration/questions/ (assets/js/admin-questions.js).
   Aucun HTML écrit depuis ce script : uniquement createElement et textContent. */
(function () {
  'use strict';
  /* Grand écran : la question entre dans la marge après un écran de défilement, le jeu après deux (data-apres). De retour en haut, ils s'effacent. */
  var rails = document.querySelectorAll('.cote-rail[data-apres]');
  if (rails.length) {
    var attente = false;
    var placer = function () {
      attente = false;
      rails.forEach(function (r) { r.classList.toggle('vu', window.scrollY >= Number(r.getAttribute('data-apres')) * window.innerHeight * 0.9); });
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
  } catch (e) { /* rien */ }

  var rpc = function (nom, corps) {
    return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
      method: 'POST',
      headers: { apikey: cfg.cle, Authorization: 'Bearer ' + (session ? session.access_token : cfg.cle), 'Content-Type': 'application/json' },
      body: JSON.stringify(corps || {})
    }).then(function (r) { return r.ok ? r.json() : Promise.reject(new Error(String(r.status))); });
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
        if (!session) {
          /* Pas connecté : on garde le choix et on l'emmène vers son compte élève, où le vote sera compté. */
          try { window.localStorage.setItem('impact-vote', JSON.stringify({ choix: i, sondage: d.id, t: Date.now() })); } catch (e) { /* rien */ }
          window.location.href = cfg.profil || '/mon-profil/';
          return;
        }
        b.disabled = true;
        rpc('sondage_repondre', { p_sondage: d.id, p_choix: i }).then(function (nd) { vote = true; dessiner(nd); }).catch(function () {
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

  rpc('sondage_suivant').then(function (d) { if (d && d.question) dessiner(d); }).catch(function () { /* pas de question */ });
})();
