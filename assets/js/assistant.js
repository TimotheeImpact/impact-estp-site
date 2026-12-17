/* Assistant de l'appli (chatbot) : page /assistant/, réservée aux élèves vérifiés.
   Envoie la conversation à la fonction Supabase « assistant » (supabase/functions/assistant), qui répond avec Claude
   à partir des fiches « Ma scolarité », des infos du site et de l'emploi du temps de l'élève connecté.
   La conversation reste dans cet onglet du navigateur (sessionStorage) ; rien n'est gardé côté serveur.
   Même principe de session que agenda.js. Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.getElementById('assistant');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('assistant-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || ''; };
  if (!cfg.url || !cfg.cle) return;
  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var MEMOIRE = 'impact-assistant';
  var langue = racine.getAttribute('data-langue') || 'fr';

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

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var fil = $('as-fil'), form = $('as-form'), champ = $('as-question'), bouton = $('as-envoyer');
  var sugg = $('as-suggestions'), restant = $('as-restant'), nouvelle = $('as-nouvelle');

  var fermer = function (ecole) {
    $('as-chat').hidden = true;
    $('as-ferme').hidden = false;
    if (ecole) {
      $('as-ferme-texte').textContent = txt('ecole_texte');
      $('as-ferme-btn').textContent = $('as-ferme').getAttribute('data-ecole-btn') || $('as-ferme-btn').textContent;
    }
  };

  // Texte de l'Assistant : paragraphes, listes « - » ou « 1. », **gras** et liens https cliquables.
  var enLigne = function (parent, texte) {
    var morceaux = String(texte).split(/(\*\*[^*]+\*\*|https?:\/\/[^\s<>()]+[^\s<>().,;:!?»"'])/g);
    morceaux.forEach(function (m) {
      if (!m) return;
      if (/^\*\*[^*]+\*\*$/.test(m)) { parent.appendChild(el('strong', '', m.slice(2, -2))); return; }
      if (/^https?:\/\//.test(m)) {
        // Lien seulement pour une adresse http(s) valide, reconstruite par URL (jamais de javascript: ni data:).
        var u = null;
        try { u = new URL(m); } catch (e) { u = null; }
        if (u && (u.protocol === 'https:' || u.protocol === 'http:')) {
          var a = el('a', '', m.replace(/^https:\/\/(www\.)?/, ''));
          a.href = u.href;
          if (u.hostname !== window.location.hostname) { a.target = '_blank'; a.rel = 'noopener'; }
          parent.appendChild(a);
          return;
        }
      }
      parent.appendChild(document.createTextNode(m));
    });
  };
  var rendu = function (texte) {
    var f = document.createDocumentFragment();
    var liste = null;
    String(texte || '').replace(/\r/g, '').split('\n').forEach(function (ligne) {
      var l = ligne.replace(/^#{1,6}\s+/, '').trim();
      var puce = /^([-*•]|\d+[.)])\s+(.*)$/.exec(l);
      if (puce) {
        if (!liste) { liste = el(/^\d/.test(puce[1]) ? 'ol' : 'ul'); f.appendChild(liste); }
        var li = el('li'); enLigne(li, puce[2]); liste.appendChild(li);
        return;
      }
      liste = null;
      if (!l) return;
      var p = el('p'); enLigne(p, l); f.appendChild(p);
    });
    return f;
  };

  var conversation = [];
  try { conversation = JSON.parse(window.sessionStorage.getItem(MEMOIRE) || '[]') || []; } catch (e) { conversation = []; }
  var garder = function () { try { window.sessionStorage.setItem(MEMOIRE, JSON.stringify(conversation.slice(-24))); } catch (e) { /* rien */ } };

  var bulle = function (role, texte, classe) {
    var li = el('li', 'assistant-msg ' + (role === 'user' ? 'de-moi' : 'de-bot') + (classe ? ' ' + classe : ''));
    li.appendChild(el('span', 'assistant-qui', role === 'user' ? txt('moi') : txt('bot')));
    var corps = el('div', 'assistant-texte');
    if (role === 'user') String(texte).split('\n').forEach(function (l, i) { if (i) corps.appendChild(el('br')); corps.appendChild(document.createTextNode(l)); });
    else corps.appendChild(rendu(texte));
    li.appendChild(corps);
    fil.appendChild(li);
    li.scrollIntoView({ block: 'end', behavior: 'smooth' });
    return li;
  };
  var etat = function () {
    sugg.hidden = conversation.length > 0;
    nouvelle.hidden = conversation.length === 0;
  };
  conversation.forEach(function (m) { bulle(m.role, m.content); });
  etat();

  var ajuster = function () { champ.style.height = 'auto'; champ.style.height = Math.min(champ.scrollHeight, 180) + 'px'; };
  champ.addEventListener('input', ajuster);
  champ.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); }
  });
  sugg.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { champ.value = b.textContent; form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); });
  });
  nouvelle.addEventListener('click', function () {
    conversation = []; garder();
    while (fil.firstChild) fil.removeChild(fil.firstChild);
    restant.hidden = true;
    etat(); champ.focus();
  });

  var ERREURS = { plafond: 'e_plafond', config: 'e_config', occupe: 'e_occupe' };
  var enCours = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = champ.value.trim();
    if (!q || enCours) return;
    enCours = true; bouton.disabled = true;
    conversation.push({ role: 'user', content: q });
    bulle('user', q);
    champ.value = ''; ajuster(); etat();
    var attente = bulle('assistant', txt('reflechit'), 'attente');
    jeton().then(function (s) {
      return fetch(cfg.url + '/functions/v1/assistant', {
        method: 'POST',
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: conversation, langue: langue })
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.statut = r.status; return d; });
    }).then(function (d) {
      attente.remove();
      if (d.erreur === 'connexion' || d.erreur === 'eleve') { conversation.pop(); garder(); fermer(d.erreur === 'eleve'); return; }
      if (d.erreur || (!d.texte && !d.refus)) {
        conversation.pop();
        bulle('assistant', txt(ERREURS[d.erreur] || 'e_ia'), 'erreur');
        champ.value = q; ajuster();
        return;
      }
      var reponse = d.refus ? txt('e_refus') : d.texte;
      conversation.push({ role: 'assistant', content: reponse });
      garder();
      bulle('assistant', reponse);
      if (typeof d.restant === 'number' && d.restant <= 10) { restant.textContent = txt('restant').replace('%n%', d.restant); restant.hidden = false; }
    }).catch(function (err) {
      attente.remove();
      conversation.pop();
      if (err && err.message === 'session') { fermer(false); return; }
      bulle('assistant', txt('e_ia'), 'erreur');
      champ.value = q; ajuster();
    }).then(function () { enCours = false; bouton.disabled = false; etat(); });
  });

  if (!lire()) { fermer(false); return; }
  $('as-chat').hidden = false;
})();
