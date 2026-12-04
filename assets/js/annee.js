/* Ton année Impact : lit les chiffres de l'élève connecté (ses propres lignes, protégées par la base)
   et dessine une image 1080 × 1920 au gabarit de la série (bleu nuit, barre verte en biais, mot en vert clair).
   Même principe de session que favoris.js : jeton lu dans le navigateur, appels directs à l'API de Supabase. */
(function () {
  'use strict';
  var racine = document.getElementById('annee');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; T = JSON.parse(document.getElementById('annee-textes').textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var $ = function (id) { return document.getElementById(id); };
  var txt = function (k, v) {
    var s = T[k] || '';
    Object.keys(v || {}).forEach(function (c) { s = s.split('{' + c + '}').join(String(v[c])); });
    return s;
  };
  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var lire = function () {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  var session = lire();
  try { if (window.localStorage.getItem('impact-role') === 'entreprise') session = null; } catch (e) { /* rien */ }
  if (!session) return;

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
  var api = function (chemin, corps) {
    return jeton().then(function (s) {
      var o = { method: corps ? 'POST' : 'GET', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token } };
      if (corps) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(corps); }
      return fetch(cfg.url + '/rest/v1/' + chemin, o);
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  };
  var nb = function (x) { return Array.isArray(x) ? x.length : 0; };

  $('a-ferme').hidden = true;
  $('a-app').hidden = false;

  var jeu = {};
  try { jeu = JSON.parse(window.localStorage.getItem('impact-jeu') || '{}') || {}; } catch (e) { /* rien */ }
  var uid = session.user.id;

  Promise.all([
    api('etudiants?select=prenom&id=eq.' + encodeURIComponent(uid)),
    api('candidatures?select=id'),
    api('favoris?select=cible_type'),
    api('questions_invites?select=id'),
    api('evenements_participants?select=evenement_id'),
    api('rpc/mes_badges', {}),
    api('rpc/mes_filleuls', {})
  ]).then(function (r) {
    var badges = r[5] || {};
    var d = {
      prenom: (r[0] && r[0][0] && r[0][0].prenom) || '',
      candidatures: nb(r[1]),
      favoris: nb(r[2]),
      questions: nb(r[3]),
      evenements: nb(r[4]),
      messages: Number(badges.messages) || 0,
      utiles: Number(badges.utiles) || 0,
      filleuls: typeof r[6] === 'number' ? r[6] : 0,
      trouves: Number(jeu.gagnes) || 0,
      record: Number(jeu.record) || 0
    };
    dessiner(d);
  });

  /* Le mot de l'année : la plus forte activité de l'élève */
  var motDe = function (d) {
    var scores = [
      ['audace', d.candidatures * 3],
      ['entraide', d.messages * 2 + d.utiles * 2],
      ['reseau', d.filleuls * 4],
      ['terrain', d.evenements * 3],
      ['curiosite', d.favoris + d.questions * 2 + d.trouves]
    ].sort(function (x, y) { return y[1] - x[1]; });
    return scores[0][1] > 0 ? scores[0][0] : 'ambition';
  };

  var canvas = $('a-canvas');
  var ctx = canvas.getContext('2d');
  var W = 1080, H = 1920;
  var NUIT = '#0b2530', VERT = '#5c9d3d', VERT_CLAIR = '#a8d98a', BLANC = '#ffffff', GRIS = 'rgba(255,255,255,0.62)';
  var DISPLAY = '"Archivo", "Arial Narrow", Arial, sans-serif';
  var MONO = '"IBM Plex Mono", ui-monospace, monospace';
  var SERIF = '"Newsreader", Georgia, serif';

  var arrondi = function (x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  var ajuster = function (texte, max, taille, poids, police) {
    var t = taille;
    do { ctx.font = poids + ' ' + t + 'px ' + police; t -= 4; } while (ctx.measureText(texte).width > max && t > 24);
  };
  var lignes = function (texte, max) {
    var mots = String(texte).split(' '), l = [], cur = '';
    mots.forEach(function (m) {
      var essai = cur ? cur + ' ' + m : m;
      if (ctx.measureText(essai).width > max && cur) { l.push(cur); cur = m; } else { cur = essai; }
    });
    if (cur) l.push(cur);
    return l;
  };

  var dessiner = function (d) {
    var polices = ['800 120px "Archivo"', '500 40px "IBM Plex Mono"', '400 44px "Newsreader"'];
    var pret = document.fonts && document.fonts.load ? Promise.all(polices.map(function (f) { return document.fonts.load(f); })).catch(function () {}) : Promise.resolve();
    pret.then(function () { peindre(d); });
  };

  var peindre = function (d) {
    var annee = new Date().getFullYear();
    ctx.clearRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0e3140');
    g.addColorStop(1, NUIT);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    /* Barre verte en biais, signature de la série */
    ctx.save();
    ctx.translate(W, 330);
    ctx.rotate(-0.12);
    ctx.fillStyle = VERT;
    ctx.fillRect(-W - 200, 0, W + 400, 22);
    ctx.restore();

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = GRIS;
    ctx.font = '500 34px ' + MONO;
    ctx.fillText('IMPACT ESTP', 90, 150);
    ctx.textAlign = 'right';
    ctx.fillText(String(annee), W - 90, 150);
    ctx.textAlign = 'left';

    ctx.fillStyle = BLANC;
    var titre = d.prenom ? txt('img_titre_prenom', { prenom: d.prenom }) : txt('img_titre');
    ajuster(titre, W - 180, 96, 800, DISPLAY);
    ctx.fillText(titre, 90, 300);

    /* Le mot de l'année */
    var cle = motDe(d);
    ctx.fillStyle = GRIS;
    ctx.font = '500 34px ' + MONO;
    ctx.fillText(txt('img_mot').toUpperCase(), 90, 500);
    ctx.fillStyle = VERT_CLAIR;
    ajuster(txt('mot_' + cle), W - 180, 170, 800, DISPLAY);
    ctx.fillText(txt('mot_' + cle), 84, 660);
    ctx.fillStyle = BLANC;
    ctx.font = '400 44px ' + SERIF;
    lignes(txt('phrase_' + cle), W - 180).slice(0, 3).forEach(function (l, i) { ctx.fillText(l, 90, 750 + i * 58); });

    /* Les chiffres : ceux de l'élève d'abord, puis ceux d'Impact pour compléter */
    var tuiles = [
      ['candidatures', d.candidatures], ['messages', d.messages], ['utiles', d.utiles], ['filleuls', d.filleuls],
      ['evenements', d.evenements], ['favoris', d.favoris], ['questions', d.questions], ['trouves', d.trouves], ['record', d.record]
    ].filter(function (x) { return x[1] > 0; }).slice(0, 6);
    var extra = [['interviews', racine.getAttribute('data-interviews')], ['entreprises', racine.getAttribute('data-entreprises')], ['evts_impact', racine.getAttribute('data-evenements')]];
    while (tuiles.length < 4 && extra.length) tuiles.push(extra.shift());
    if (tuiles.length % 2) { if (extra.length) tuiles.push(extra.shift()); else tuiles.pop(); }

    var x0 = 90, y0 = 980, gw = (W - 180 - 30) / 2, gh = 200, gap = 30;
    tuiles.forEach(function (t, i) {
      var x = x0 + (i % 2) * (gw + gap), y = y0 + Math.floor(i / 2) * (gh + gap);
      arrondi(x, y, gw, gh, 28);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = BLANC;
      ctx.font = '800 92px ' + DISPLAY;
      ctx.fillText(String(t[1]), x + 34, y + 108);
      ctx.fillStyle = GRIS;
      ctx.font = '500 28px ' + MONO;
      lignes(txt('t_' + t[0]), gw - 68).slice(0, 2).forEach(function (l, k) { ctx.fillText(l, x + 34, y + 150 + k * 34); });
    });

    /* Pied : le challenge */
    ctx.fillStyle = VERT_CLAIR;
    ctx.font = '800 46px ' + DISPLAY;
    ctx.fillText('#' + txt('hashtag'), 90, H - 170);
    ctx.fillStyle = GRIS;
    ctx.font = '500 32px ' + MONO;
    ctx.fillText(racine.getAttribute('data-site') + '  ·  @impact.estp', 90, H - 110);
  };

  var fichier = function () {
    return new Promise(function (ok) { canvas.toBlob(function (b) { ok(b); }, 'image/png'); });
  };
  var NOM = 'mon-annee-impact.png';
  $('a-telecharger').addEventListener('click', function () {
    fichier().then(function (b) {
      if (!b) return;
      var u = URL.createObjectURL(b);
      var lien = document.createElement('a');
      lien.href = u;
      lien.download = NOM;
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      window.setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      $('a-msg').textContent = txt('telecharge');
    });
  });
  $('a-partager').addEventListener('click', function () {
    fichier().then(function (b) {
      if (!b) return;
      var f = new File([b], NOM, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], text: txt('partage_texte') }).catch(function () { /* annulé */ });
      } else {
        $('a-telecharger').click();
      }
    });
  });
})();
