/* Assistant de l'appli (chatbot) : dans la bulle « Une question ? » de chaque page et sur /assistant/, réservé aux élèves vérifiés.
   Envoie la conversation à la fonction Supabase « assistant » (supabase/functions/assistant), qui répond avec Claude
   à partir des fiches « Ma scolarité », des infos du site et de l'emploi du temps de l'élève connecté.
   La conversation reste dans cet onglet du navigateur (sessionStorage), d'une page à l'autre ; rien n'est gardé côté serveur.
   Après chaque réponse, 3 nouvelles questions suggérées ; micro (reconnaissance vocale du navigateur) quand il est disponible.
   Même principe de session que agenda.js. Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.getElementById('assistant');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('assistant-textes').textContent) || {}; } catch (e) { T = {}; }
  try { T.anecdotes = JSON.parse(document.getElementById('assistant-anecdotes').textContent); } catch (e) { T.anecdotes = []; }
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
  var sugg = $('as-suggestions'), restant = $('as-restant'), nouvelle = $('as-nouvelle'), micro = $('as-micro');
  var bulleQ = racine.closest('#bulle-q');
  var SUGG = 'impact-assistant-suggestions';
  var suggDepart = Array.prototype.map.call(sugg.querySelectorAll('button'), function (b) { return b.textContent; });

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
    var liste = null, vide = false;
    String(texte || '').replace(/\r/g, '').split('\n').forEach(function (ligne) {
      var l = ligne.replace(/^#{1,6}\s+/, '').trim();
      if (!l) { liste = null; vide = true; return; }
      var espace = vide && f.firstChild ? ' apres-vide' : '';
      vide = false;
      var puce = /^([-*•]|\d+[.)])\s+(.*)$/.exec(l);
      if (puce) {
        if (!liste) { liste = el(/^\d/.test(puce[1]) ? 'ol' : 'ul', espace.trim()); f.appendChild(liste); }
        var li = el('li'); enLigne(li, puce[2]); liste.appendChild(li);
        return;
      }
      liste = null;
      // « Liens : » (liens regroupés à la fin de la réponse) : petit titre discret.
      var p = el('p', (/^\*{0,2}(liens|links|link|collegamenti|link utili|enlaces|ligações|bağlantılar|lidhje|लिंक|linki)\s*:?\*{0,2}\s*:?$/i.test(l) ? 'assistant-liens' : '') + espace);
      enLigne(p, l); f.appendChild(p);
    });
    replierLiens(f);
    return f;
  };
  /* Les liens de fin de réponse restent derrière une flèche (Timo, 22 déc. : affichés d'office, ils encombrent le chat).
     Bloc « Liens : » et tout ce qui suit ; sans titre, une dernière liste faite seulement de liens. */
  var replierLiens = function (f) {
    var titre = f.querySelector('.assistant-liens'), debut = titre;
    if (!debut) {
      var der = f.lastChild;
      var queDesLiens = der && /^(UL|OL)$/.test(der.nodeName) && der.children.length && Array.prototype.every.call(der.children, function (li) {
        var a = li.querySelector('a'); return a && li.textContent.replace(a.textContent, '').replace(/[\s:–—-]/g, '').length < 40;
      });
      if (!queDesLiens) return;
      debut = der;
    }
    var boite = el('details', 'assistant-liens-d'), resume = el('summary', 'assistant-liens-s');
    boite.appendChild(resume);
    var x = titre ? titre.nextSibling : debut, n = 0;
    if (titre) titre.parentNode.removeChild(titre);
    while (x) { var suiv = x.nextSibling; if (x.querySelectorAll) n += x.querySelectorAll('a').length; boite.appendChild(x); x = suiv; }
    if (!n) return;
    resume.textContent = (txt('liens') || 'Liens (%n)').replace('%n', String(n));
    f.appendChild(boite);
  };
  var enCours = false;
  var conversation = [];
  try { conversation = JSON.parse(window.sessionStorage.getItem(MEMOIRE) || '[]') || []; } catch (e) { conversation = []; }
  var garder = function () { try { window.sessionStorage.setItem(MEMOIRE, JSON.stringify(conversation.slice(-24))); } catch (e) { /* rien */ } };

  // Une réponse s'affiche depuis son DÉBUT (on descend ensuite soi-même) ; une question ou l'attente, en bas du fil.
  var montrer = function (li, auDebut) {
    if (bulleQ) fil.scrollTop = auDebut ? Math.max(0, li.offsetTop - 6) : fil.scrollHeight;
    else li.scrollIntoView({ block: auDebut ? 'start' : 'end', behavior: 'smooth' });
  };
  var bulle = function (role, texte, classe) {
    var li = el('li', 'assistant-msg ' + (role === 'user' ? 'de-moi' : 'de-bot') + (classe ? ' ' + classe : ''));
    li.appendChild(el('span', 'assistant-qui', role === 'user' ? txt('moi') : txt('bot')));
    var corps = el('div', 'assistant-texte');
    if (role === 'user') String(texte).split('\n').forEach(function (l, i) { if (i) corps.appendChild(el('br')); corps.appendChild(document.createTextNode(l)); });
    else corps.appendChild(rendu(texte));
    li.appendChild(corps);
    fil.appendChild(li);
    montrer(li, role !== 'user' && !classe);
    return li;
  };
  var envoyer = function () { form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); };
  var montrerSugg = function (liste) {
    while (sugg.firstChild) sugg.removeChild(sugg.firstChild);
    (liste || []).slice(0, 3).forEach(function (q) {
      var b = el('button', 'assistant-sugg', q);
      b.type = 'button';
      b.addEventListener('click', function () { if (enCours) return; champ.value = q; envoyer(); });
      sugg.appendChild(b);
    });
    sugg.hidden = !sugg.firstChild;
  };
  var suggGardees = function () { try { return JSON.parse(window.sessionStorage.getItem(SUGG) || 'null'); } catch (e) { return null; } };
  var etat = function () { nouvelle.hidden = conversation.length === 0; };
  conversation.forEach(function (m) { bulle(m.role, m.content); });
  etat();

  var ajuster = function () { champ.style.height = 'auto'; var h = champ.scrollHeight; champ.style.height = Math.max(38, Math.min(h, 140)) + 'px'; champ.style.overflowY = h > 140 ? 'auto' : 'hidden'; };
  champ.addEventListener('input', ajuster);
  champ.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer(); }
  });
  nouvelle.addEventListener('click', function () {
    conversation = []; garder();
    try { window.sessionStorage.removeItem(SUGG); } catch (e) { /* rien */ }
    while (fil.firstChild) fil.removeChild(fil.firstChild);
    restant.hidden = true;
    montrerSugg(suggDepart);
    etat(); champ.focus();
  });

  var ERREURS = { plafond: 'e_plafond', config: 'e_config', occupe: 'e_occupe' };
  var parVoix = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = champ.value.trim();
    if (!q || enCours) return;
    if (!accordDonne()) { majAccord(); return; }
    enCours = true; bouton.disabled = true;
    conversation.push({ role: 'user', content: q });
    bulle('user', q);
    champ.value = ''; ajuster(); etat();
    sugg.hidden = true;
    var voix = parVoix; parVoix = false;
    var anec = Array.isArray(T.anecdotes) && T.anecdotes.length ? T.anecdotes[Math.floor(Math.random() * T.anecdotes.length)] : txt('reflechit');
    var attente = bulle('assistant', anec, 'attente');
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
      var nouvelles = Array.isArray(d.suggestions) ? d.suggestions.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 3) : [];
      try { window.sessionStorage.setItem(SUGG, JSON.stringify(nouvelles)); } catch (e) { /* rien */ }
      montrerSugg(nouvelles);
      if (voix) lireAHauteVoix(reponse);
      if (typeof d.restant === 'number' && d.restant <= 10) { restant.textContent = txt('restant').replace('%n%', d.restant); restant.hidden = false; }
    }).catch(function (err) {
      attente.remove();
      conversation.pop();
      if (err && err.message === 'session') { fermer(false); return; }
      bulle('assistant', txt('e_ia'), 'erreur');
      champ.value = q; ajuster();
    }).then(function () {
      enCours = false; bouton.disabled = false; etat();
      if (sugg.hidden && sugg.firstChild && !conversation.length) sugg.hidden = false;
    });
  });

  /* ---------- Accord avant le premier envoi à l'IA (règle Apple 5.1.2) ----------
     Rien ne part chez Anthropic tant que l'élève n'a pas accepté. Gardé sur cet appareil, pour ce compte ;
     « Retirer mon accord » l'efface, avec la conversation. */
  var ACCORD = 'impact-assistant-accord';
  var accordDonne = function () {
    var s = lire();
    try { return !!s && window.localStorage.getItem(ACCORD) === String(s.user.id); } catch (e) { return accordSession; }
  };
  var accordSession = false; // stockage bloqué par le navigateur : l'accord vaut pour cette page
  var majAccord = function () {
    var ok = accordDonne();
    $('as-accord').hidden = ok;
    $('as-chat').classList.toggle('sans-accord', !ok);
    return ok;
  };
  $('as-accord-oui').addEventListener('click', function () {
    var s = lire();
    if (!s) { fermer(false); return; }
    accordSession = true;
    try { window.localStorage.setItem(ACCORD, String(s.user.id)); } catch (e) { /* rien */ }
    $('as-accord-msg').hidden = true;
    majAccord();
    champ.focus();
  });
  $('as-accord-non').addEventListener('click', function () {
    $('as-accord-msg').hidden = false;
  });
  $('as-retirer').addEventListener('click', function () {
    if (enCours) return;
    accordSession = false;
    try { window.localStorage.removeItem(ACCORD); } catch (e) { /* rien */ }
    nouvelle.click();
    majAccord();
  });

  // Commande vocale : reconnaissance vocale du navigateur (Chrome, Android, Safari). Bouton caché si elle n'existe pas.
  var LOCALES = { fr: 'fr-FR', en: 'en-GB', it: 'it-IT', de: 'de-DE', es: 'es-ES', pt: 'pt-PT', tr: 'tr-TR', sq: 'sq-AL', hi: 'hi-IN', pl: 'pl-PL' };
  var Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  var lireAHauteVoix = function (texte) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    var propre = String(texte).replace(/https?:\/\/\S+/g, '').replace(/[*#`]/g, '').replace(/^\s*[-•]\s+/gm, '').trim();
    if (!propre) return;
    var u = new window.SpeechSynthesisUtterance(propre);
    u.lang = LOCALES[langue] || 'fr-FR';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };
  // Sur iPhone, l'appli ajoutée à l'écran d'accueil n'a pas droit à la reconnaissance vocale de Safari (erreur
  // « service-not-allowed ») : le bouton ouvre alors le clavier, dont le micro fait la dictée.
  var dicterClavier = function () {
    micro.classList.remove('ecoute');
    champ.placeholder = txt('dicter') || champ.placeholder;
    champ.focus();
  };
  var iosAppli = window.navigator.standalone === true;
  if (micro && (Reco || iosAppli)) micro.hidden = false;
  if (micro && iosAppli) micro.addEventListener('click', dicterClavier);
  if (Reco && micro && !iosAppli) {
    var reco = null;
    var arreter = function () { if (reco) { try { reco.stop(); } catch (e) { /* rien */ } } };
    micro.addEventListener('click', function () {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      if (reco) { arreter(); return; }
      if (enCours) return;
      reco = new Reco();
      reco.lang = LOCALES[langue] || 'fr-FR';
      reco.interimResults = true;
      reco.continuous = false;
      var dit = '';
      var avant = champ.placeholder;
      champ.value = ''; ajuster();
      champ.placeholder = txt('ecoute') || avant;
      micro.classList.add('ecoute');
      reco.onresult = function (ev) {
        dit = '';
        for (var i = 0; i < ev.results.length; i++) dit += ev.results[i][0].transcript;
        champ.value = dit; ajuster();
      };
      var bloque = false;
      reco.onerror = function (ev) {
        dit = '';
        if (ev && /not-allowed|service-not-allowed|audio-capture|language-not-supported/.test(ev.error || '')) bloque = true;
      };
      reco.onend = function () {
        reco = null;
        micro.classList.remove('ecoute');
        champ.placeholder = avant;
        if (bloque) { dicterClavier(); return; }
        if (dit.trim()) { parVoix = true; envoyer(); }
      };
      try { reco.start(); } catch (e) { reco.onend(); }
    });
  }

  if (conversation.length) { var g = suggGardees(); montrerSugg(Array.isArray(g) ? g : []); }
  else montrerSugg(suggDepart);

  var demarrer = function () {
    if (!lire()) { fermer(false); return; }
    $('as-ferme').hidden = true;
    $('as-chat').hidden = false;
    if (!majAccord()) return;
    var dernier = fil.querySelector('.assistant-msg.de-bot:last-child');
    if (dernier) montrer(dernier, true); else if (bulleQ) fil.scrollTop = fil.scrollHeight;
  };
  var tactile = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  // Un dessin de chantier différent en fond à chaque ouverture (5 dessins, jamais deux fois le même de suite).
  var fondAvant = 0;
  var changerFond = function () {
    var chat = $('as-chat'); if (!chat) return;
    var n; do { n = 1 + Math.floor(Math.random() * 5); } while (n === fondAvant);
    if (fondAvant) chat.classList.remove('fond-' + fondAvant);
    chat.classList.add('fond-' + n); fondAvant = n;
  };

  if (!bulleQ) { changerFond(); demarrer(); return; }

  // Dans la bulle « Une question ? » : l'Assistant pour un élève connecté, sinon le message à l'équipe. On passe de l'un à l'autre sans changer de page.
  var equipe = document.getElementById('bulle-q-equipe');
  var vue = null;
  var voir = function (v) {
    vue = v;
    racine.hidden = v !== 'as';
    if (equipe) equipe.hidden = v === 'as';
    bulleQ.classList.toggle('avec-as', v === 'as');
    pleinEcran(v === 'as');
    if (v === 'as') { changerFond(); demarrer(); if (!$('as-chat').hidden && accordDonne() && !tactile) champ.focus(); }
    else if (equipe) { var ta = equipe.querySelector('textarea'); if (ta) ta.focus(); }
  };
  var vv = window.visualViewport;
  var caler = function () {
    if (!vv || !document.documentElement.classList.contains('as-plein')) return;
    bulleQ.style.setProperty('--as-h', vv.height + 'px');
    bulleQ.style.setProperty('--as-top', vv.offsetTop + 'px');
  };
  if (vv) { vv.addEventListener('resize', caler); vv.addEventListener('scroll', caler); }
  var pleinEcran = function (oui) {
    document.documentElement.classList.toggle('as-plein', !!oui && bulleQ.open);
    caler();
  };
  bulleQ.addEventListener('toggle', function () {
    if (!bulleQ.open) { pleinEcran(false); if (window.speechSynthesis) window.speechSynthesis.cancel(); return; }
    voir(vue || (lire() ? 'as' : 'equipe'));
  });
  var versAs = document.getElementById('bulle-q-vers-as');
  if (versAs) versAs.addEventListener('click', function () { voir('as'); });
  $('as-vers-equipe').addEventListener('click', function () { voir('equipe'); });
  $('as-fermer-bulle').addEventListener('click', function () { bulleQ.open = false; });
})();
