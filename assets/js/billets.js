/* Billetterie des assos (Timo, 14 déc. 2026). Base : supabase/25-billetterie.sql.
   Gratuit : l'élève prend sa place, reçoit un billet QR (dessiné avec lib/qrcode-1.4.4.js), l'asso le scanne à l'entrée.
   Payant : formulaire HelloAsso de l'asso ouvert dans l'appli (widget), sinon lien vers sa billetterie (l'argent va directement à l'asso).
   Payant par Impact (SQL 40, 22 déc.) : paiement par carte Stripe intégré à l'appli, sur le compte Stripe de l'asso (fonction « paiements »).
   Utilisé par assos-espace.js (page de l'asso, gestion) et agenda.js (fiche d'un évènement) : window.ImpactBillets.
   Aucun HTML écrit (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('postuler-config');
  if (!cfgEl) return;
  var cfg = {}, T = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  try { T = JSON.parse(document.getElementById('billets-textes').textContent) || {}; } catch (e) { T = {}; }
  if (!cfg.url || !cfg.cle) return;
  var txt = function (k) { return T[k] || k; };
  var langue = (document.documentElement.lang || 'fr').slice(0, 2);
  var PREFIXE = ({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[langue] || '';
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var NS = 'http://www.w3.org/2000/svg';
  var ICO = {
    billet: 'M3 8.5V6h18v2.5a2.5 2.5 0 0 0 0 5V16H3v-2.5a2.5 2.5 0 0 0 0-5zM14.5 6v10',
    qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 20h6M18 17v1',
    scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16',
    liste: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    agenda: 'M4 6.5h16v13.5H4zM4 10.5h16M8 4v4M16 4v4M12 13v5M9.5 15.5h5',
    horloge: 'M12 7.5V12l3 2M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z',
    oui: 'M5 12.5l4.5 4.5L19 7.5',
    non: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
    verrou: 'M6.5 11h11v9h-11zM9 11V8a3 3 0 0 1 6 0v3',
    pouce: 'M7.5 11v9h-3.5v-9zM7.5 11l3.8-6.8c1.5 0 2.6 1.1 2.3 2.6l-.7 3.2h5.4a1.9 1.9 0 0 1 1.9 2.2l-1.1 6.2a1.9 1.9 0 0 1-1.9 1.6H7.5',
    pouce_bas: 'M7.5 13V4h-3.5v9zM7.5 13l3.8 6.8c1.5 0 2.6-1.1 2.3-2.6l-.7-3.2h5.4a1.9 1.9 0 0 0 1.9-2.2l-1.1-6.2A1.9 1.9 0 0 0 17.2 4H7.5',
    avis: 'M12 3.8l2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.6-5 2.6 1-5.6-4.1-4 5.6-.8z',
    question: 'M4 5h16v11H9.5L5 19.5V16H4zM10 8.8a2 2 0 1 1 2.9 1.8c-.6.3-.9.7-.9 1.3M12 13.6v.01'
  };
  var ico = function (nom) {
    var s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ico-billet');
    var p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICO[nom]); s.appendChild(p);
    return s;
  };
  var boutonIco = function (nom, aria, cls) {
    var b = el('button', 'btn btn-ico ' + (cls || ''));
    b.type = 'button';
    b.setAttribute('aria-label', aria); b.title = aria;
    b.appendChild(ico(nom));
    return b;
  };

  /* ---------- Session et API ---------- */
  var CLE = '';
  try { CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { return; }
  var session = function () {
    try { var s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); return s && s.access_token && s.user ? s : null; } catch (e) { return null; }
  };
  var jeton = function () {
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
  };
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle) };
      if (o.body !== undefined) h['Content-Type'] = 'application/json';
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: o.body === undefined ? undefined : JSON.stringify(o.body) });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; throw err; }
        return d;
      });
    });
  };
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };
  // Colonne « montant » (billets payés) : SQL 40 ; tant qu'il n'est pas collé, on relit sans elle.
  var billetsApi = function (chemin) {
    return api(chemin).catch(function (er) { if (er.statut !== 400) throw er; return api(chemin.replace(',montant', '')); });
  };

  /* ---------- Places restantes, regroupées en un seul appel ---------- */
  var cache = {}, attente = {}, minuteur = null;
  var info = function (id) {
    if (cache[id]) return cache[id];
    cache[id] = new Promise(function (ok) { attente[id] = ok; });
    clearTimeout(minuteur);
    minuteur = setTimeout(function () {
      var lot = attente; attente = {};
      var ids = Object.keys(lot);
      rpc('billets_places', { p_ids: ids }).then(function (l) {
        var par = {};
        (l || []).forEach(function (x) { par[x.evenement_id] = x; });
        ids.forEach(function (k) { lot[k](par[k] || null); });
      }).catch(function () { ids.forEach(function (k) { delete cache[k]; lot[k](null); }); });
    }, 0);
    return cache[id];
  };

  var lienSur = function (u) {
    if (typeof u !== 'string' || !/^https:\/\/[^\s<>"]+$/.test(u)) return '';
    try { var x = new URL(u); return x.protocol === 'https:' ? 'https://' + x.host + x.pathname + x.search + x.hash : ''; } catch (e) { return ''; }
  };
  var prixTxt = function (p) {
    var n = Number(p);
    if (!n) return '';
    try { return new Intl.NumberFormat(document.documentElement.lang || 'fr', { style: 'currency', currency: 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n); } catch (e) { return n + ' €'; }
  };
  var jourCourt = function (d) {
    try { return new Intl.DateTimeFormat(document.documentElement.lang || 'fr', { day: 'numeric', month: 'short' }).format(new Date(d)); } catch (e) { return String(d).slice(0, 10); }
  };
  // Date limite d'inscription (SQL 44) : null, ou passée.
  var clos = function (x) { return !!(x && x.inscriptions_fin && new Date(x.inscriptions_fin).getTime() < Date.now()); };
  var pastille = function (nom, texte, titre, cls) {
    var s = el('span', 'billet-complet ' + (cls || ''));
    if (titre) s.setAttribute('title', titre);
    s.appendChild(ico(nom));
    s.appendChild(el('span', '', texte));
    return s;
  };
  var quand = function (d) {
    d = new Date(d);
    try { return new Intl.DateTimeFormat(document.documentElement.lang || 'fr', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d); } catch (e) { return d.toLocaleString(); }
  };

  /* ---------- Billet : QR code ---------- */
  var dlg = null;
  var dialogue = function (cls) {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.addEventListener('click', function (ev) { if (ev.target === dlg) dlg.close(); });
      dlg.addEventListener('close', function () { if (dlg.arret) { dlg.arret(); dlg.arret = null; } });
      document.body.appendChild(dlg);
    }
    if (dlg.open) dlg.close();
    vider(dlg);
    dlg.className = 'billet-dlg ' + (cls || '');
    var boite = el('div', 'billet-boite');
    var x = el('button', 'billet-x', '×');
    x.type = 'button'; x.setAttribute('aria-label', txt('fermer'));
    x.addEventListener('click', function () { dlg.close(); });
    boite.appendChild(x);
    dlg.appendChild(boite);
    return boite;
  };
  var ouvrir = function () { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); };

  var dessinerQr = function (texte) {
    var c = document.createElement('canvas');
    c.className = 'billet-qr';
    if (typeof window.qrcode !== 'function') return c;
    var q = window.qrcode(0, 'M');
    q.addData(texte); q.make();
    var n = q.getModuleCount(), marge = 4, taille = 8;
    c.width = c.height = (n + marge * 2) * taille;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#0b1a1f';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) ctx.fillRect((k + marge) * taille, (r + marge) * taille, taille, taille);
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', txt('mon_billet'));
    return c;
  };

  var voir = function (code, e, apres, paye) {
    var boite = dialogue();
    if (paye === 'neuf') boite.appendChild(el('p', 'billet-paye', txt('paye')));
    if (e && e.asso_nom) boite.appendChild(el('p', 'billet-asso', e.asso_nom));
    boite.appendChild(el('h3', 'billet-t', (e && e.titre) || txt('mon_billet')));
    if (e && e.debut) boite.appendChild(el('p', 'billet-q', quand(e.debut) + (e.lieu ? ' · ' + e.lieu : '')));
    boite.appendChild(dessinerQr('impact-billet:' + code));
    boite.appendChild(el('p', 'billet-code', code.slice(0, 8).toUpperCase()));
    if (paye) { ouvrir(); return; }   // billet payé : remboursement par l'asso (Stripe), pas dans l'appli
    var rendre = el('button', 'lien-btn billet-rendre', txt('rendre'));
    rendre.type = 'button';
    rendre.addEventListener('click', function () {
      if (rendre.getAttribute('data-ok') !== '1') { rendre.setAttribute('data-ok', '1'); rendre.textContent = txt('rendre') + ' ?'; return; }
      rendre.disabled = true;
      api('/rest/v1/assos_billets?code=eq.' + encodeURIComponent(code), { method: 'DELETE' }).then(function () {
        if (e && e.id) delete cache[e.id];
        dlg.close();
        if (apres) apres();
      }).catch(function () { rendre.disabled = false; rendre.textContent = txt('erreur'); });
    });
    boite.appendChild(rendre);
    ouvrir();
  };

  /* ---------- HelloAsso dans l'appli (Timo, 21 déc. 2026) ----------
     Le formulaire officiel de l'asso (widget HelloAsso) s'ouvre dans une fenêtre de l'appli : l'élève paie sans quitter Impact.
     L'argent va directement à l'asso, Impact ne voit ni ne touche aucun paiement. */
  var HA = /^https:\/\/www\.helloasso\.com\/associations\/([a-z0-9-]{1,120})\/(evenements|billetteries|adhesions|formulaires|collectes|boutiques|paiements)\/([a-z0-9-]{1,160})(?:\/widget[a-z-]{0,20})?\/?$/;
  var widgetHA = function (u) {
    var m = HA.exec(lienSur(u).split(/[?#]/)[0]);
    var types = { evenements: 'evenements', billetteries: 'billetteries', adhesions: 'adhesions', formulaires: 'formulaires', collectes: 'collectes', boutiques: 'boutiques', paiements: 'paiements' };
    return m && types[m[2]] ? 'https://www.helloasso.com/associations/' + encodeURIComponent(m[1]) + '/' + types[m[2]] + '/' + encodeURIComponent(m[3]) + '/widget' : '';
  };
  var payerHA = function (e, src) {
    var boite = dialogue('billet-dlg-ha');
    if (e.asso_nom) boite.appendChild(el('p', 'billet-asso', e.asso_nom));
    boite.appendChild(el('h3', 'billet-t', e.titre || txt('payer')));
    var f = document.createElement('iframe');
    f.className = 'billet-ha';
    f.title = 'HelloAsso';
    f.setAttribute('allow', 'payment');
    f.src = src;
    // Le widget envoie sa hauteur : la fenêtre s'adapte au formulaire.
    var haut = function (ev) {
      if (ev.origin !== 'https://www.helloasso.com' || ev.source !== f.contentWindow) return;
      var h = ev.data && typeof ev.data === 'object' ? Number(ev.data.height) : NaN;
      if (h > 200 && h < 8000) f.style.height = Math.ceil(h) + 'px';
    };
    window.addEventListener('message', haut);
    dlg.arret = function () { window.removeEventListener('message', haut); };
    boite.appendChild(f);
    boite.appendChild(el('p', 'billet-q billet-ha-note', txt('ha_note')));
    ouvrir();
  };

  /* ---------- Paiement par carte dans l'appli (Stripe Connect, SQL 40, Timo 22 déc. 2026) ----------
     La fonction Supabase « paiements » garde la place 35 min et prépare le paiement sur le compte Stripe de l'asso.
     Le formulaire de carte de Stripe s'affiche dans une fenêtre de l'appli ; Stripe.js n'est chargé qu'au moment de payer. */
  var STRIPE = !!document.getElementById('billets-stripe');
  var URL_STRIPE = 'https://js.stripe.com/endive/stripe.js';
  var STRIPE_OK = /^https:\/\/([a-z0-9-]+\.)*js\.stripe\.com\//;
  var chargementStripe = null;
  var chargerStripe = function () {
    if (window.Stripe) return Promise.resolve(window.Stripe);
    if (chargementStripe) return chargementStripe;
    chargementStripe = new Promise(function (ok, ko) {
      var tt = window.trustedTypes, src = URL_STRIPE;
      if (tt && tt.createPolicy) {
        // Stripe.js ajoute lui-même ses scripts : seule une adresse js.stripe.com est acceptée (CSP trusted-types).
        try { if (!tt.defaultPolicy) tt.createPolicy('default', { createScriptURL: function (u) { return STRIPE_OK.test(u) ? u : null; } }); } catch (er) { /* déjà créée */ }
        try { src = tt.createPolicy('impact-stripe', { createScriptURL: function (u) { return u === URL_STRIPE ? u : null; } }).createScriptURL(URL_STRIPE); } catch (er) { ko(er); return; }
      }
      var sc = document.createElement('script');
      sc.async = true;
      sc.onload = function () { if (window.Stripe) ok(window.Stripe); else ko(new Error('stripe')); };
      sc.onerror = function () { chargementStripe = null; ko(new Error('stripe')); };
      sc.src = src;
      document.head.appendChild(sc);
    });
    return chargementStripe;
  };
  var paiements = function (corps) {
    return jeton().then(function (s) {
      if (!s) throw new Error('connexion');
      return fetch(cfg.url + '/functions/v1/paiements', {
        method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(corps)
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error((d && d.erreur) || String(r.status)); return d; });
    });
  };
  var payerCarte = function (e, apres) {
    var boite = dialogue('billet-dlg-carte');
    if (e.asso_nom) boite.appendChild(el('p', 'billet-asso', e.asso_nom));
    boite.appendChild(el('h3', 'billet-t', e.titre || txt('payer')));
    var zone = el('div', 'billet-carte');
    var etat = el('p', 'billet-q', '…');
    etat.setAttribute('role', 'status');
    zone.appendChild(etat);
    boite.appendChild(zone);
    boite.appendChild(el('p', 'billet-q billet-ha-note', txt('carte_note')));
    var instance = null, fini = false;
    dlg.arret = function () { if (instance) { try { instance.destroy(); } catch (er) { /* rien */ } instance = null; } if (!fini) apres(); };
    ouvrir();
    var erreur = function (er) {
      etat.textContent = /complet/.test(er && er.message) ? txt('complet') : txt('erreur');
      if (!etat.parentNode) { vider(zone); zone.appendChild(etat); }
    };
    // Juste après le paiement : la fonction crée le billet (le webhook Stripe le fait aussi, au cas où).
    var confirmer = function (essai) {
      return paiements({ action: 'confirmer', evt: e.id }).then(function (d) {
        if (d && d.code) return d.code;
        if (essai >= 6) throw new Error('attente');
        return new Promise(function (ok) { setTimeout(ok, 1500); }).then(function () { return confirmer(essai + 1); });
      });
    };
    Promise.all([paiements({ action: 'payer', evt: e.id }), chargerStripe()]).then(function (r) {
      var d = r[0], S = r[1];
      if (!d || !d.secret || !d.cle) throw new Error('stripe');
      var stripe = S(d.cle, { stripeAccount: d.compte });
      return stripe.createEmbeddedCheckoutPage({
        fetchClientSecret: function () { return Promise.resolve(d.secret); },
        onComplete: function () {
          fini = true;
          delete cache[e.id];
          confirmer(0).then(function (code) {
            apres();
            voir(code, e, apres, 'neuf');
          }).catch(function () { apres(); vider(zone); etat.textContent = txt('paye_mini') + ' ✓'; zone.appendChild(etat); });
        }
      }).then(function (inst) {
        instance = inst;
        vider(zone);
        inst.mount(zone);
      });
    }).catch(erreur);
  };

  /* ---------- Liste d'attente (SQL 43, Timo 22 déc.) : évènement gratuit complet ----------
     L'élève s'inscrit ; si une place se libère, la base lui donne le billet et le prévient. */
  var listeAttente = function (e, x, boite, peindre) {
    var complet = function () { boite.appendChild(el('span', 'billet-complet', txt('complet'))); };
    if (x.paiement || !session()) { complet(); return; }
    rpc('attente_places', { p_ids: [e.id] }).then(function (l) {
      var a = (l || [])[0];
      if (!a) { complet(); return; }
      if (a.rang > 0) {
        var pas = el('span', 'billet-complet billet-attente');
        pas.setAttribute('title', txt('attente_rang').replace('%r', a.rang) + ' · ' + txt('attente_aide'));
        pas.appendChild(ico('liste'));
        pas.appendChild(el('span', '', '#' + a.rang));
        boite.appendChild(pas);
        var q = el('button', 'billet-attente-quitter', txt('attente_quitter'));
        q.type = 'button';
        q.addEventListener('click', function () {
          q.disabled = true;
          api('/rest/v1/assos_liste_attente?evenement_id=eq.' + encodeURIComponent(e.id), { method: 'DELETE' }).then(function () { delete cache[e.id]; peindre(); }).catch(function () { q.disabled = false; });
        });
        boite.appendChild(q);
        return;
      }
      // Complet : le bouton « Liste d'attente » le dit déjà (Timo : le moins de texte possible).
      var b = el('button', 'btn small billet-attente-rejoindre');
      b.type = 'button';
      b.setAttribute('title', txt('complet') + ' · ' + (a.total ? txt('attente_n').replace('%n', a.total) + ' · ' : '') + txt('attente_aide'));
      b.appendChild(ico('liste'));
      b.appendChild(el('span', '', txt('attente')));
      b.addEventListener('click', function () {
        b.disabled = true;
        avecReponses(e, function () { return rpc('attente_rejoindre', { p_evt: e.id }); }).then(function () { delete cache[e.id]; peindre(); }).catch(function () { b.disabled = false; });
      });
      boite.appendChild(b);
    }).catch(complet);
  };

  // Sous le bouton : places restantes et date limite, en une ligne.
  /* ---------- Questions à l'inscription (SQL 45) ----------
     Avant un billet, une demande, la liste d'attente ou un paiement par carte : si l'asso pose des questions
     et que l'élève n'a pas encore répondu, on les lui pose. Résout quand c'est bon, rejette si l'élève annule. */
  var questionsDe = {};
  var questions = function (id) {
    if (!questionsDe[id]) {
      questionsDe[id] = api('/rest/v1/assos_evenements?select=questions&id=eq.' + encodeURIComponent(id))
        .then(function (l) { return ((l && l[0] && l[0].questions) || []).filter(Boolean); })
        .catch(function () { delete questionsDe[id]; return []; });
    }
    return questionsDe[id];
  };
  var repondre = function (e, forcer) {
    return questions(e.id).then(function (qs) {
      if (!qs.length) return null;
      return (forcer ? Promise.resolve([]) : api('/rest/v1/assos_reponses?select=reponses&evenement_id=eq.' + encodeURIComponent(e.id)).catch(function () { return []; }))
        .then(function (l) {
          var avant = (l && l[0] && l[0].reponses) || null;
          if (avant && avant.length === qs.length && !forcer) return null;
          return new Promise(function (ok, ko) {
            var boite = dialogue('billet-dlg-questions');
            boite.appendChild(el('h3', 'billet-t', txt('q_titre')));
            boite.appendChild(el('p', 'billet-q', e.titre || ''));
            var f = el('form', 'bq-form');
            f.noValidate = true;
            var champs = qs.map(function (q, i) {
              var lab = el('label', 'bq-champ');
              lab.appendChild(el('span', 'bq-q', q));
              var c = el('textarea', 'bq-r');
              c.rows = 2; c.maxLength = 500; c.required = true;
              if (avant && avant[i]) c.value = avant[i];
              lab.appendChild(c);
              f.appendChild(lab);
              return c;
            });
            var msg = el('p', 'dm-msg');
            msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
            f.appendChild(msg);
            var bas = el('p', 'bq-bas');
            var non = el('button', 'btn small pi pi-annuler', txt('q_annuler')); non.type = 'button';
            var oui = el('button', 'btn primary small pi pi-suivant', txt('q_envoyer')); oui.type = 'submit';
            bas.appendChild(non); bas.appendChild(oui);
            f.appendChild(bas);
            boite.appendChild(f);
            var fini = false;
            dlg.arret = function () { if (!fini) ko(new Error('annule')); };
            non.addEventListener('click', function () { dlg.close(); });
            f.addEventListener('submit', function (ev) {
              ev.preventDefault();
              var vide = champs.filter(function (c) { return !c.value.trim(); })[0];
              if (vide) { vide.focus(); return; }
              oui.disabled = true; msg.textContent = '';
              rpc('reponses_envoyer', { p_evt: e.id, p_reponses: champs.map(function (c) { return c.value.trim().slice(0, 500); }) }).then(function () {
                fini = true; dlg.close(); ok(true);
              }).catch(function () { oui.disabled = false; msg.textContent = txt('erreur'); });
            });
            ouvrir();
            if (champs[0] && window.matchMedia('(pointer: fine)').matches) champs[0].focus();
          });
        });
    });
  };
  // Lance une inscription ; si la base répond « questions » (réponses manquantes), on les pose puis on réessaie une fois.
  var avecReponses = function (e, action) {
    return repondre(e, false).then(action).catch(function (er) {
      if (!er || !/questions/.test(er.message || '')) throw er;
      return repondre(e, true).then(action);
    });
  };

  // Places illimitées = 5 000 places (Timo, 22 déc.) : on n'affiche que le nombre d'inscrits.
  var ILLIMITE = 5000;
  var prisPlaces = function (x) { return x.places >= ILLIMITE ? String(x.pris) : x.pris + ' / ' + x.places; };
  var restes = function (boite, reste, limite) {
    var t = [];
    if (reste <= 50) t.push(reste === 1 ? txt('reste1') : txt('reste').replace('%n', reste));
    if (limite) t.push(limite);
    if (t.length) boite.appendChild(el('span', 'billet-reste', t.join(' · ')));
  };

  /* ---------- Inscription validée par le bureau (SQL 44) ---------- */
  var demande = function (e, x, boite, peindre, reste, limite) {
    if (x.demande === 'attente') {
      boite.appendChild(pastille('horloge', txt('demande_envoyee'), txt('validation_aide'), 'billet-demande'));
      var q = el('button', 'btn small billet-demande-annuler pi pi-annuler', txt('demande_annuler'));
      q.type = 'button';
      q.addEventListener('click', function () {
        q.disabled = true;
        api('/rest/v1/assos_candidatures?evenement_id=eq.' + encodeURIComponent(e.id), { method: 'DELETE' }).then(function () { delete cache[e.id]; peindre(); }).catch(function () { q.disabled = false; });
      });
      boite.appendChild(q);
      return;
    }
    if (x.demande === 'refuse') { boite.appendChild(pastille('non', txt('demande_refusee'), '', 'billet-refuse')); return; }
    if (clos(x)) { boite.appendChild(pastille('verrou', txt('clos'), '', 'billet-clos')); return; }
    if (!reste) { boite.appendChild(el('span', 'billet-complet', txt('complet'))); return; }
    var b = el('button', 'btn primary small billet-demander');
    b.type = 'button';
    b.setAttribute('title', txt('validation_aide'));
    b.appendChild(ico('billet'));
    b.appendChild(el('span', '', txt('demander')));
    b.addEventListener('click', function () {
      if (!session()) {
        try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (er) { /* rien */ }
        window.location.href = PREFIXE + '/mon-profil/';
        return;
      }
      b.disabled = true;
      avecReponses(e, function () { return rpc('candidature_envoyer', { p_evt: e.id }); }).then(function () { delete cache[e.id]; peindre(); }).catch(function (er) { b.disabled = false; if (er && er.message === 'annule') return; delete cache[e.id]; peindre(); });
    });
    boite.appendChild(b);
    if (limite) boite.appendChild(el('span', 'billet-reste', limite));
  };

  /* ---------- Côté élève : boutons d'un évènement ---------- */
  // e : { id, titre, debut, lieu, places, prix, lien, asso_nom }. Renvoie true si la billetterie a pris la main
  // (sinon l'appelant garde son bouton « S'inscrire »).
  var boutons = function (e, zone) {
    var payant = Number(e.prix) > 0 && lienSur(e.lien);
    var ha = payant && widgetHA(e.lien);
    if (ha) {
      var bh = el('button', 'btn primary small btn-billet');
      bh.type = 'button';
      bh.setAttribute('aria-label', txt('payer') + ' ' + prixTxt(e.prix));
      bh.appendChild(ico('billet'));
      bh.appendChild(el('span', '', prixTxt(e.prix)));
      bh.addEventListener('click', function () { payerHA(e, ha); });
      zone.appendChild(bh);
      return true;
    }
    if (payant) {
      var a = el('a', 'btn primary small btn-billet');
      a.href = payant; a.target = '_blank'; a.rel = 'noopener';
      a.setAttribute('aria-label', txt('payer') + ' ' + prixTxt(e.prix));
      a.appendChild(ico('billet'));
      a.appendChild(el('span', '', prixTxt(e.prix)));
      zone.appendChild(a);
      return true;
    }
    if (e.places == null || !e.id) return false;
    var boite = el('span', 'billet-zone');
    zone.appendChild(boite);
    var peindre = function () {
      vider(boite);
      info(e.id).then(function (x) {
        vider(boite);
        if (!x) return;
        if (x.mien) {
          var b = boutonIco('qr', txt('mon_billet'), 'primary billet-mien');
          b.addEventListener('click', function () {
            billetsApi('/rest/v1/assos_billets?select=code,montant&evenement_id=eq.' + encodeURIComponent(e.id)).then(function (l) {
              if (l && l[0]) voir(l[0].code, e, function () { peindre(); }, !!l[0].montant);
            }).catch(function () { /* rien */ });
          });
          boite.appendChild(b);
          return;
        }
        var reste = Math.max(0, x.places - x.pris);
        var limite = x.inscriptions_fin && !clos(x) ? txt('jusquau').replace('%d', jourCourt(x.inscriptions_fin)) : '';
        // Le bureau valide chaque inscription (SQL 44) : l'élève envoie une demande.
        if (x.admission === 'validation') { demande(e, x, boite, peindre, reste, limite); return; }
        if (clos(x)) { boite.appendChild(pastille('verrou', txt('clos'), '', 'billet-clos')); return; }
        if (!reste) { listeAttente(e, x, boite, peindre); return; }
        if (x.paiement === 'impact') {
          // Payant par Impact : bouton avec le prix, paiement par carte dans l'appli.
          var pc = el('button', 'btn primary small btn-billet billet-payer');
          pc.type = 'button';
          pc.setAttribute('aria-label', txt('payer') + ' ' + prixTxt(x.prix));
          pc.appendChild(ico('billet'));
          pc.appendChild(el('span', '', prixTxt(x.prix)));
          pc.disabled = !STRIPE;
          pc.addEventListener('click', function () {
            if (!session()) {
              try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (er) { /* rien */ }
              window.location.href = PREFIXE + '/mon-profil/';
              return;
            }
            repondre(e, false).then(function () { payerCarte(e, function () { delete cache[e.id]; peindre(); }); }).catch(function () { /* questions annulées */ });
          });
          boite.appendChild(pc);
          restes(boite, reste, limite);
          return;
        }
        var p = boutonIco('billet', txt('prendre'), 'primary billet-prendre');
        p.addEventListener('click', function () {
          if (!session()) {
            try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (er) { /* rien */ }
            window.location.href = PREFIXE + '/mon-profil/';
            return;
          }
          p.disabled = true;
          avecReponses(e, function () { return rpc('billet_prendre', { p_evt: e.id }); }).then(function (code) {
            delete cache[e.id];
            peindre();
            if (typeof code === 'string' && code) voir(code, e, function () { peindre(); });
          }).catch(function (er) {
            p.disabled = false;
            delete cache[e.id];
            if (/complet|clos|validation/.test(er.message)) peindre();
          });
        });
        boite.appendChild(p);
        restes(boite, reste, limite);
      });
    };
    peindre();
    return true;
  };

  /* ---------- Côté élève : mes billets à venir (en tête de l'agenda) ---------- */
  var mesBillets = function (zone, ouvrir) {
    if (!zone || !session()) return;
    Promise.all([
      billetsApi('/rest/v1/assos_billets?select=code,montant,evenement_id,scanne_le,assos_evenements(id,titre,debut,fin,lieu,asso_id)&order=cree_le.desc&limit=30'),
      // Demandes en attente de validation (SQL 44) : l'élève peut les annuler d'ici, en cas d'erreur.
      billetsApi('/rest/v1/assos_candidatures?select=evenement_id,statut,assos_evenements(id,titre,debut,fin)&statut=eq.attente&limit=30').catch(function () { return []; })
    ]).then(function (r) {
      var l = r[0];
      var maintenant = Date.now();
      var futurs = (l || []).filter(function (b) { var e = b.assos_evenements; return e && new Date(e.fin).getTime() > maintenant; });
      futurs.sort(function (x, y) { return new Date(x.assos_evenements.debut) - new Date(y.assos_evenements.debut); });
      var dem = (r[1] || []).filter(function (c) { var e = c.assos_evenements; return e && new Date(e.fin).getTime() > maintenant; });
      vider(zone);
      if (!futurs.length && !dem.length) { zone.hidden = true; return; }
      if (!futurs.length) { mesDemandes(zone, dem); zone.hidden = false; return; }
      zone.appendChild(el('h3', 'billets-miens-t', txt('mes_billets')));
      var ul = el('ul', 'billets-liste');
      futurs.forEach(function (b) {
        var e = b.assos_evenements;
        var li = el('li', 'billet-ligne');
        var btn = el('button', 'billet-ligne-btn');
        btn.type = 'button';
        btn.appendChild(ico('qr'));
        var tx = el('span', 'billet-ligne-tx');
        tx.appendChild(el('span', 'billet-ligne-t', e.titre));
        tx.appendChild(el('span', 'billet-ligne-q', quand(e.debut)));
        btn.appendChild(tx);
        btn.addEventListener('click', function () { voir(b.code, e, function () { mesBillets(zone); }, !!b.montant); });
        // Rappel de la veille : /mon-profil/?billet=<évènement> ouvre directement le QR code.
        if (ouvrir && e.id === ouvrir) setTimeout(function () { btn.click(); }, 0);
        li.appendChild(btn);
        ul.appendChild(li);
      });
      zone.appendChild(ul);
      if (dem.length) mesDemandes(zone, dem);
      zone.hidden = false;
    }).catch(function () { zone.hidden = true; });
  };
  var mesDemandes = function (zone, dem) {
    zone.appendChild(el('h3', 'billets-miens-t', txt('mes_demandes')));
    var ul = el('ul', 'billets-liste');
    dem.forEach(function (c) {
      var e = c.assos_evenements;
      var li = el('li', 'billet-ligne billet-ligne-demande');
      var tx = el('span', 'billet-ligne-btn');
      tx.appendChild(ico('horloge'));
      var t = el('span', 'billet-ligne-tx');
      t.appendChild(el('span', 'billet-ligne-t', e.titre));
      t.appendChild(el('span', 'billet-ligne-q', quand(e.debut) + ' · ' + txt('demande_envoyee')));
      tx.appendChild(t);
      var a = boutonIco('non', txt('demande_annuler'), 'billet-demande-x');
      tx.appendChild(a);
      li.appendChild(tx);
      a.addEventListener('click', function () {
        a.disabled = true;
        api('/rest/v1/assos_candidatures?evenement_id=eq.' + encodeURIComponent(e.id), { method: 'DELETE' }).then(function () {
          delete cache[e.id];
          li.parentNode.removeChild(li);
          if (!ul.firstChild) { var h = ul.previousSibling; if (h) h.parentNode.removeChild(h); ul.parentNode.removeChild(ul); if (!zone.firstChild) zone.hidden = true; }
        }).catch(function () { a.disabled = false; });
      });
      ul.appendChild(li);
    });
    zone.appendChild(ul);
  };

  /* ---------- Avis après l'évènement (SQL 45) ----------
     « Tu as aimé ? » oui / non, puis « Quoi améliorer ? » (facultatif). Seulement avec un billet, jusqu'à 30 jours après. */
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var donnerAvis = function (e, apres) {
    var boite = dialogue('billet-dlg-avis');
    boite.appendChild(el('p', 'billet-sous', e.titre || ''));
    boite.appendChild(el('h3', 'billet-t', e.sondage || txt('avis_q')));
    var choix = el('p', 'av-choix');
    var f = el('form', 'av-form');
    f.noValidate = true; f.hidden = true;
    var aime = null;
    var boutonsAvis = [[true, 'pouce', txt('avis_oui'), 'av-oui'], [false, 'pouce_bas', txt('avis_non'), 'av-non']].map(function (c) {
      var b = el('button', 'btn av-b ' + c[3]);
      b.type = 'button';
      b.setAttribute('aria-pressed', 'false');
      b.appendChild(ico(c[1]));
      b.appendChild(el('span', '', c[2]));
      b.addEventListener('click', function () {
        aime = c[0];
        boutonsAvis.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        f.hidden = false;
        if (window.matchMedia('(pointer: fine)').matches) zone.focus();
      });
      choix.appendChild(b);
      return b;
    });
    boite.appendChild(choix);
    var lab = el('label', 'bq-champ');
    lab.appendChild(el('span', 'bq-q', txt('avis_ameliorer')));
    var zone = el('textarea', 'bq-r');
    zone.rows = 3; zone.maxLength = 1000;
    lab.appendChild(zone);
    f.appendChild(lab);
    var msg = el('p', 'dm-msg');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    f.appendChild(msg);
    var bas = el('p', 'bq-bas');
    var env = el('button', 'btn primary small pi pi-envoyer', txt('avis_envoyer')); env.type = 'submit';
    bas.appendChild(env);
    f.appendChild(bas);
    boite.appendChild(f);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (aime === null) return;
      env.disabled = true; msg.textContent = '';
      (e.demo ? Promise.resolve() : rpc('avis_donner', { p_evt: e.id, p_aime: aime, p_texte: zone.value.trim().slice(0, 1000) })).then(function () {
        vider(boite);
        var x = el('button', 'billet-x', '×');
        x.type = 'button'; x.setAttribute('aria-label', txt('fermer'));
        x.addEventListener('click', function () { dlg.close(); });
        boite.appendChild(x);
        var m = el('p', 'av-merci');
        m.appendChild(ico(aime ? 'pouce' : 'avis'));
        m.appendChild(el('span', '', txt('avis_merci')));
        boite.appendChild(m);
        if (apres) apres();
      }).catch(function () { env.disabled = false; msg.textContent = txt('erreur'); });
    });
    ouvrir();
  };
  // Sous les billets à venir : les évènements passés (30 jours) où l'élève avait un billet et n'a pas encore donné son avis.
  var avisAFaire = function (zone, ouvrirId) {
    if (!zone || !session()) return;
    var depuis = new Date(Date.now() - 30 * 864e5).toISOString();
    Promise.all([
      api('/rest/v1/assos_billets?select=evenement_id,assos_evenements!inner(id,titre,debut,fin,sondage,statut)&assos_evenements.fin=gt.' + encodeURIComponent(depuis) + '&order=cree_le.desc&limit=30'),
      api('/rest/v1/assos_avis?select=evenement_id&limit=200')
    ]).then(function (r) {
      var faits = {};
      (r[1] || []).forEach(function (a) { faits[a.evenement_id] = true; });
      var maintenant = Date.now();
      var l = (r[0] || []).map(function (b) { return b.assos_evenements; }).filter(function (e) {
        return e && e.statut === 'publie' && new Date(e.debut).getTime() < maintenant && new Date(e.fin).getTime() < maintenant + 36e5;
      });
      var reste = l.filter(function (e) { return !faits[e.id]; });
      vider(zone);
      zone.hidden = !reste.length;
      if (reste.length) {
        zone.appendChild(el('h3', 'billets-miens-t', txt('avis_t')));
        var ul = el('ul', 'billets-liste');
        reste.forEach(function (e) {
          var li = el('li', 'billet-ligne');
          var btn = el('button', 'billet-ligne-btn');
          btn.type = 'button';
          btn.appendChild(ico('avis'));
          var tx = el('span', 'billet-ligne-tx');
          tx.appendChild(el('span', 'billet-ligne-t', e.titre));
          tx.appendChild(el('span', 'billet-ligne-q', e.sondage || txt('avis_q')));
          btn.appendChild(tx);
          btn.addEventListener('click', function () { donnerAvis(e, function () { avisAFaire(zone); }); });
          li.appendChild(btn);
          ul.appendChild(li);
        });
        zone.appendChild(ul);
      }
      // Lien de la notification : /mon-profil/?avis=<évènement>.
      if (ouvrirId) {
        var e = l.filter(function (x) { return x.id === ouvrirId; })[0];
        if (e && !faits[e.id]) donnerAvis(e, function () { avisAFaire(zone); });
      }
    }).catch(function () { zone.hidden = true; });
  };

  // Côté asso : les avis d'un évènement passé, sans les noms.
  var voirAvis = function (e) {
    var boite = dialogue('billet-dlg-large billet-dlg-avis-asso');
    boite.appendChild(el('h3', 'billet-t', e.titre));
    var compte = el('p', 'billet-q', '…');
    boite.appendChild(compte);
    var barre = el('p', 'av-barre');
    barre.hidden = true;
    var plein = el('span', 'av-barre-oui');
    barre.appendChild(plein);
    boite.appendChild(barre);
    var ul = el('ul', 'av-idees');
    boite.appendChild(ul);
    boite.appendChild(el('p', 'dm-aide', txt('avis_anonyme')));
    ouvrir();
    (e.demo ? Promise.resolve(e.demo.avis) : rpc('asso_avis', { p_evt: e.id })).then(function (a) {
      a = a || {};
      var oui = a.oui || 0, non = a.non || 0, n = oui + non;
      if (!n) { compte.textContent = txt('avis_aucun'); return; }
      compte.textContent = txt('avis_compte').replace('%o', oui).replace('%n', non).replace('%r', n).replace('%b', a.billets || n);
      barre.hidden = false;
      plein.style.width = Math.round(oui / n * 100) + '%';
      var idees = a.idees || [];
      if (idees.length) {
        boite.insertBefore(el('p', 'av-idees-t', txt('avis_idees')), ul);
        idees.forEach(function (x) {
          var li = el('li', 'av-idee' + (x.aime ? '' : ' av-idee-non'));
          li.appendChild(ico(x.aime ? 'pouce' : 'pouce_bas'));
          li.appendChild(el('span', '', x.texte));
          ul.appendChild(li);
        });
      }
    }).catch(function () { compte.textContent = txt('erreur'); });
  };

  // Réponses aux questions d'inscription, rangées par élève : { etudiant_id: { reponses, etat, prenom, nom } }.
  var reponsesDe = function (e) {
    if (e.demo) return Promise.resolve({ qs: e.demo.questions || [], par: e.demo.reponses || {} , l: [] });
    return Promise.all([questions(e.id), rpc('asso_reponses', { p_evt: e.id }).catch(function () { return []; })]).then(function (r) {
      var par = {};
      (r[1] || []).forEach(function (x) { par[x.etudiant_id] = x; });
      return { qs: r[0] || [], par: par, l: r[1] || [] };
    });
  };
  var blocReponses = function (qs, reps) {
    var dl = el('dl', 'bq-reps');
    qs.forEach(function (q, i) {
      dl.appendChild(el('dt', '', q));
      dl.appendChild(el('dd', '', (reps && reps[i]) || '—'));
    });
    return dl;
  };
  var csv = function (lignes) {
    return '\ufeff' + lignes.map(function (l) {
      return l.map(function (c) {
        var v = String(c == null ? '' : c);
        if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
        return '"' + v.replace(/"/g, '""') + '"';
      }).join(';');
    }).join('\r\n');
  };

  /* ---------- Côté asso : compteur, liste des inscrits, scan à l'entrée ---------- */
  // Le bureau voit les inscrits, en retire un (deux touches) ou en ajoute un par son adresse (SQL 46).
  // apres() est appelée à la fermeture si quelque chose a changé (compteurs).
  var liste = function (e, apres) {
    var boite = dialogue('billet-dlg-large billet-dlg-inscrits');
    boite.appendChild(el('h3', 'billet-t', e.titre));
    var compte = el('p', 'billet-q', '…');
    boite.appendChild(compte);
    var D = e.demo;
    var f = el('form', 'in-ajout');
    f.noValidate = true;
    var mail = el('input', 'in-mail');
    mail.type = 'email'; mail.maxLength = 200; mail.autocomplete = 'off';
    mail.placeholder = txt('in_mail'); mail.setAttribute('aria-label', txt('in_mail'));
    var ajout = el('button', 'btn small primary pi pi-ajout-personne', txt('in_ajouter'));
    ajout.type = 'submit';
    f.appendChild(mail); f.appendChild(ajout);
    boite.appendChild(f);
    var msg = el('p', 'in-msg');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    boite.appendChild(msg);
    var ul = el('ul', 'in-liste');
    boite.appendChild(ul);
    var bas = el('div', 'in-bas');
    boite.appendChild(bas);
    var change = false;
    dlg.arret = function () { if (change && apres) apres(); };
    var dire = function (t, ok) { msg.textContent = t; msg.classList.toggle('in-msg-ok', !!ok); };
    var nomDe = function (x) { return ((x.prenom || '') + ' ' + (x.nom || '')).trim() || '?'; };
    var retirer = function (x, b) {
      if (b.getAttribute('data-ok') !== '1') {
        b.setAttribute('data-ok', '1');
        b.classList.add('in-confirmer');
        b.textContent = txt('in_retirer') + ' ?';
        setTimeout(function () {
          if (!b.isConnected || b.disabled) return;
          b.removeAttribute('data-ok'); b.classList.remove('in-confirmer'); vider(b); b.appendChild(ico('non'));
        }, 4000);
        return;
      }
      b.disabled = true;
      (D ? Promise.resolve(D.inscrits.splice(D.inscrits.indexOf(x), 1))
        : rpc('billet_retirer', { p_evt: e.id, p_etudiant: x.etudiant_id })).then(function () {
        change = true; delete cache[e.id];
        dire(txt('in_retire').replace('%n', x.prenom || nomDe(x)), true);
        charger();
      }).catch(function (er) { b.disabled = false; dire(/paye/.test(er && er.message) ? txt('in_paye') : txt('erreur')); });
    };
    var reponsesFaites = false;
    var charger = function () {
      (D ? Promise.resolve(D.inscrits.slice())
        : rpc('asso_inscrits', { p_evt: e.id }).catch(function () { return rpc('asso_billets', { p_evt: e.id }); })).then(function (l) {
        l = l || [];
        vider(ul);
        var entres = l.filter(function (x) { return x.scanne_le; }).length;
        compte.textContent = (e.places != null && e.places < ILLIMITE ? txt('in_compte').replace('%n', l.length).replace('%p', e.places) : txt('in_compte_illim').replace('%n', l.length))
          + (entres ? ' · ' + txt('entres').replace('%e', entres).replace('%n', l.length) : '');
        if (!l.length) ul.appendChild(el('li', 'billet-q', txt('aucun')));
        l.forEach(function (x) {
          var li = el('li', 'in-ligne' + (x.scanne_le ? ' in-entre' : ''));
          var tx = el('span', 'dm-tx');
          tx.appendChild(el('span', 'dm-nom', nomDe(x)));
          var meta = el('span', 'dm-meta');
          var m = [x.annee, x.specialite].filter(Boolean).join(' · ');
          if (m) meta.appendChild(el('span', '', m));
          if (x.montant) meta.appendChild(el('span', 'in-tag in-tag-paye', prixTxt(x.montant / 100)));
          if (x.scanne_le) meta.appendChild(el('span', 'in-tag in-tag-entre', txt('in_entre')));
          if (meta.firstChild) tx.appendChild(meta);
          li.appendChild(tx);
          if (x.etudiant_id && !x.montant) {
            var r = boutonIco('non', txt('in_retirer'), 'in-retirer');
            r.addEventListener('click', function () { retirer(x, r); });
            li.appendChild(r);
          } else if (x.montant) li.setAttribute('title', txt('in_paye'));
          ul.appendChild(li);
        });
        if (reponsesFaites || D) return null;
        reponsesFaites = true;
        // Questions à l'inscription (SQL 45) : les réponses de chacun, et un export pour le bureau.
        return reponsesDe(e).then(function (R) {
          if (!R.qs.length || !R.l.length) return;
          var d = el('details', 'bq-details');
          d.appendChild(el('summary', '', txt('reponses') + ' · ' + R.l.length));
          var ur = el('ul', 'bq-liste');
          R.l.forEach(function (x) {
            var li = el('li', 'bq-ligne');
            var t = el('p', 'bq-nom', ((x.prenom || '') + ' ' + (x.nom || '')).trim() || '?');
            t.appendChild(el('span', 'ae-gc-tag', txt('etat_' + x.etat)));
            li.appendChild(t);
            li.appendChild(blocReponses(R.qs, x.reponses));
            ur.appendChild(li);
          });
          d.appendChild(ur);
          var a = el('a', 'btn small pi pi-telecharger', txt('exporter'));
          var lignes = [['Prénom', 'Nom', '—'].concat(R.qs)].concat(R.l.map(function (x) { return [x.prenom, x.nom, txt('etat_' + x.etat)].concat(R.qs.map(function (q, i) { return (x.reponses || [])[i] || ''; })); }));
          try { a.href = URL.createObjectURL(new Blob([csv(lignes)], { type: 'text/csv;charset=utf-8' })); } catch (er) { /* rien */ }
          a.download = (String(e.titre || 'inscrits').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'inscrits') + '-reponses.csv';
          d.appendChild(el('p', 'bq-bas')).appendChild(a);
          bas.appendChild(d);
        });
      }).catch(function () { compte.textContent = txt('erreur'); });
    };
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = mail.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { dire(txt('in_mail_ko')); mail.focus(); return; }
      ajout.disabled = true; dire('');
      (D ? Promise.resolve('ajoute').then(function (r) { D.inscrits.push({ etudiant_id: 'n' + Date.now(), prenom: v.split('@')[0].split('.')[0], nom: '' }); return r; })
        : rpc('billet_ajouter', { p_evt: e.id, p_email: v })).then(function (r) {
        ajout.disabled = false;
        if (r === 'ajoute') { change = true; delete cache[e.id]; mail.value = ''; dire(txt('in_ajoute'), true); charger(); }
        else dire(r === 'deja' ? txt('in_deja') : txt('in_inconnu'));
      }).catch(function (er) { ajout.disabled = false; dire(/complet/.test(er && er.message) ? txt('dm_complet') : txt('erreur')); });
    });
    ouvrir();
    charger();
  };

  var scanner = function (e) {
    var boite = dialogue('billet-dlg-scan');
    boite.appendChild(el('h3', 'billet-t', e.titre));
    var video = el('video', 'billet-video');
    video.setAttribute('playsinline', ''); video.muted = true;
    boite.appendChild(video);
    var res = el('p', 'billet-res');
    res.setAttribute('role', 'status'); res.setAttribute('aria-live', 'assertive');
    res.hidden = true;
    boite.appendChild(res);
    var form = el('form', 'billet-manuel');
    var champ = el('input');
    champ.type = 'text'; champ.autocomplete = 'off'; champ.setAttribute('aria-label', txt('code')); champ.placeholder = txt('code');
    var ok = el('button', 'btn small pi pi-valider', txt('valider')); ok.type = 'submit';
    form.appendChild(champ); form.appendChild(ok);
    boite.appendChild(form);
    var occupe = false, dernier = '', flux = null, boucle = null;
    var afficher = function (etat, nom) {
      res.hidden = false;
      res.className = 'billet-res billet-res-' + etat;
      res.textContent = (etat === 'ok' ? '✓ ' : etat === 'deja' ? '⚠ ' : '✗ ') + txt(etat) + (nom ? ' · ' + nom : '');
      if (navigator.vibrate) navigator.vibrate(etat === 'ok' ? 80 : [60, 60, 60]);
    };
    var verifier = function (brut) {
      var code = String(brut || '').trim().replace(/^impact-billet:/, '');
      if (!code || occupe) return;
      occupe = true;
      // Code tapé à la main : les 8 premiers caractères affichés sous le QR suffisent (supabase/25).
      rpc('billet_scanner', { p_evt: e.id, p_code: code }).then(function (l) {
        var x = (l || [])[0] || { etat: 'inconnu' };
        afficher(x.etat, (x.prenom || '') + (x.nom ? ' ' + x.nom + '.' : ''));
      }).catch(function () { afficher('inconnu', ''); }).then(function () {
        setTimeout(function () { occupe = false; dernier = ''; }, 1800);
      });
    };
    form.addEventListener('submit', function (ev) { ev.preventDefault(); verifier(champ.value); champ.value = ''; });
    dlg.arret = function () {
      clearInterval(boucle);
      if (flux) flux.getTracks().forEach(function (t) { t.stop(); });
    };
    ouvrir();
    var detecteur = null;
    try { if ('BarcodeDetector' in window) detecteur = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (er) { detecteur = null; }
    if (!detecteur || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      video.hidden = true; res.hidden = false; res.className = 'billet-res'; res.textContent = txt('camera_ko');
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (s) {
      flux = s;
      video.srcObject = s;
      return video.play();
    }).then(function () {
      boucle = setInterval(function () {
        if (occupe || video.readyState < 2) return;
        detecteur.detect(video).then(function (codes) {
          var v = codes && codes[0] && codes[0].rawValue;
          if (v && v !== dernier && /^impact-billet:/.test(v)) { dernier = v; verifier(v); }
        }).catch(function () { /* rien */ });
      }, 250);
    }).catch(function () {
      video.hidden = true; res.hidden = false; res.className = 'billet-res'; res.textContent = txt('camera_ko');
    });
  };

  /* ---------- Côté asso : valider les demandes d'inscription (SQL 44) ---------- */
  // e : { id, titre, places }. apres() est appelée à la fermeture (pour rafraîchir les compteurs).
  var candidatures = function (e, apres) {
    var boite = dialogue('billet-dlg-large billet-dlg-demandes');
    boite.appendChild(el('h3', 'billet-t', e.titre));
    var compte = el('p', 'billet-q', '…');
    boite.appendChild(compte);
    var actions = el('p', 'dm-actions');
    boite.appendChild(actions);
    var msg = el('p', 'dm-msg');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    boite.appendChild(msg);
    var ul = el('ul', 'dm-liste');
    boite.appendChild(ul);
    var refuses = el('details', 'dm-refuses');
    refuses.hidden = true;
    boite.appendChild(refuses);
    boite.appendChild(el('p', 'dm-aide', txt('dm_aide')));
    var change = false;
    dlg.arret = function () { if (change && apres) apres(); };
    var acceptes = 0;
    // Démo du tableau de bord (?demo=tableau) : e.demo = { liste, pris }, rien n'est envoyé.
    var D = e.demo;
    var decider = function (x, ok) {
      msg.textContent = '';
      if (D) {
        if (ok && e.places != null && D.pris >= e.places) { msg.textContent = txt('dm_complet'); return Promise.reject(new Error('complet')); }
        if (ok) { D.pris++; D.liste = D.liste.filter(function (y) { return y !== x; }); } else x.statut = 'refuse';
        change = true;
        return Promise.resolve();
      }
      return rpc('candidature_decider', { p_evt: e.id, p_etudiant: x.etudiant_id, p_ok: ok }).then(function () {
        change = true; delete cache[e.id];
      }).catch(function (er) {
        msg.textContent = /complet/.test(er.message) ? txt('dm_complet') : txt('erreur');
        throw er;
      });
    };
    var REP = { qs: [], par: {} };
    var ligne = function (x, refuse) {
      var li = el('li', 'dm-ligne' + (refuse ? ' dm-ligne-refuse' : ''));
      var tx = el('span', 'dm-tx');
      tx.appendChild(el('span', 'dm-nom', ((x.prenom || '') + ' ' + (x.nom || '')).trim() || '?'));
      var meta = el('span', 'dm-meta');
      var m = [x.annee, x.specialite].filter(Boolean).join(' · ');
      if (m) meta.appendChild(el('span', '', m));
      if (x.venus) meta.appendChild(el('span', 'dm-venus', txt('dm_venus').replace('%n', x.venus)));
      if (x.absents) meta.appendChild(el('span', 'dm-absents', txt('dm_absents').replace('%n', x.absents)));
      if (!x.venus && !x.absents) meta.appendChild(el('span', 'dm-nouveau', txt('dm_nouveau')));
      tx.appendChild(meta);
      var rx = REP.par[x.etudiant_id];
      if (REP.qs.length && rx) tx.appendChild(blocReponses(REP.qs, rx.reponses || rx));
      li.appendChild(tx);
      var oui = boutonIco('oui', refuse ? txt('dm_reprendre') : txt('dm_accepter'), 'primary dm-oui');
      oui.addEventListener('click', function () { oui.disabled = true; decider(x, true).then(charger).catch(function () { oui.disabled = false; }); });
      if (!refuse) {
        var non = boutonIco('non', txt('dm_refuser'), 'dm-non');
        non.addEventListener('click', function () { non.disabled = true; decider(x, false).then(charger).catch(function () { non.disabled = false; }); });
        li.appendChild(non);
      }
      li.appendChild(oui);
      return li;
    };
    var charger = function () {
      (D ? Promise.resolve([D.liste.slice(), [{ pris: D.pris, places: e.places }]])
        : Promise.all([rpc('asso_candidatures', { p_evt: e.id }), rpc('billets_places', { p_ids: [e.id] }), reponsesDe(e).then(function (x) { REP = x; })])).then(function (r) {
        if (D) REP = { qs: D.questions || [], par: D.reponses || {} };
        var l = r[0] || [], p = (r[1] || [])[0] || {};
        acceptes = p.pris || 0;
        var places = p.places != null ? p.places : e.places;
        var att = l.filter(function (x) { return x.statut === 'attente'; });
        var ref = l.filter(function (x) { return x.statut === 'refuse'; });
        compte.textContent = txt('dm_compte').replace('%a', acceptes).replace('%p', places != null && places < ILLIMITE ? places : '∞').replace('%n', att.length);
        vider(actions); vider(ul); vider(refuses);
        var libres = places != null ? Math.max(0, places - acceptes) : att.length;
        var n = Math.min(libres, att.length);
        if (n > 1) {
          var tous = el('button', 'btn small pi pi-valider', txt('dm_premiers').replace('%n', n));
          tous.type = 'button';
          tous.addEventListener('click', function () {
            tous.disabled = true;
            att.slice(0, n).reduce(function (pr, x) { return pr.then(function () { return decider(x, true); }); }, Promise.resolve())
              .then(charger).catch(charger);
          });
          actions.appendChild(tous);
        }
        actions.hidden = !actions.firstChild;
        if (!att.length) ul.appendChild(el('li', 'billet-q', txt('dm_aucune')));
        att.forEach(function (x) { ul.appendChild(ligne(x, false)); });
        refuses.hidden = !ref.length;
        if (ref.length) {
          refuses.appendChild(el('summary', '', txt('dm_refuses').replace('%n', ref.length)));
          var ur = el('ul', 'dm-liste');
          ref.forEach(function (x) { ur.appendChild(ligne(x, true)); });
          refuses.appendChild(ur);
        }
      }).catch(function () { compte.textContent = txt('erreur'); });
    };
    ouvrir();
    charger();
  };

  var gestion = function (e, zone) {
    if (Number(e.prix) > 0 && lienSur(e.lien)) {
      var pa = el('span', 'billet-zone billet-gestion');
      pa.appendChild(ico('billet'));
      pa.appendChild(el('span', 'billet-reste', prixTxt(e.prix) + ' · HelloAsso'));
      zone.appendChild(pa);
    }
    if (e.places == null || !e.id) return;
    var boite = el('span', 'billet-zone billet-gestion');
    var n = el('span', 'billet-reste', '');
    info(e.id).then(function (x) { if (x) n.textContent = prisPlaces(x); });
    var s = boutonIco('scan', txt('scanner'), 'primary');
    s.addEventListener('click', function () { scanner(e); });
    // Asso partenaire (SQL 56) : elle aide à l'entrée, la liste des inscrits reste à l'asso qui organise.
    if (e.scanSeul) { boite.appendChild(n); boite.appendChild(s); zone.appendChild(boite); return; }
    var l = boutonIco('liste', txt('inscrits'), '');
    l.addEventListener('click', function () { liste(e, function () { info(e.id).then(function (x) { if (x) n.textContent = prisPlaces(x); }); }); });
    boite.appendChild(n);
    // Le bureau valide les inscriptions : bouton « Demandes » avec leur nombre.
    if (e.admission === 'validation') {
      var d = el('button', 'btn small billet-demandes');
      d.type = 'button';
      d.appendChild(ico('horloge'));
      var dn = el('span', '', txt('demandes'));
      d.appendChild(dn);
      var compter = function () {
        rpc('asso_candidatures', { p_evt: e.id }).then(function (l2) {
          var k = (l2 || []).filter(function (x) { return x.statut === 'attente'; }).length;
          dn.textContent = k ? txt('demandes_n').replace('%n', k) : txt('demandes');
          d.classList.toggle('primary', k > 0);
        }).catch(function () { /* rien */ });
      };
      d.addEventListener('click', function () {
        candidatures(e, function () { info(e.id).then(function (x) { if (x) n.textContent = prisPlaces(x); }); compter(); });
      });
      compter();
      boite.appendChild(d);
    }
    // Évènement passé : les avis des inscrits (SQL 45).
    if (e.fin && new Date(e.fin).getTime() < Date.now()) {
      var av = boutonIco('avis', txt('avis'), 'billet-avis-b');
      av.addEventListener('click', function () { voirAvis(e); });
      boite.appendChild(av);
    }
    boite.appendChild(l); boite.appendChild(s);
    zone.appendChild(boite);
  };

  /* ---------- Ajouter UN évènement à son calendrier perso (Timo, 17 déc.) ----------
     Un évènement à la fois : Google Agenda, Outlook, ou un fichier .ics (Apple Calendrier et les autres).
     Jamais d'export groupé des évènements d'Impact. */
  var C = {};
  try { C = JSON.parse(document.getElementById('calendrier-textes').textContent) || {}; } catch (e) { C = {}; }
  var ct = function (k) { return C[k] || k; };
  var utc = function (d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
  var echapIcs = function (t) { return String(t || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'); };
  var plier = function (l) { var o = ''; while (l.length > 73) { o += l.slice(0, 73) + '\r\n '; l = l.slice(73); } return o + l; };
  var calendrier = function (e, zone) {
    var debut = new Date(e.debut), fin = new Date(e.fin || e.debut);
    if (isNaN(debut)) return null;
    if (!(fin > debut)) fin = new Date(debut.getTime() + 3600000);
    var titre = String(e.titre || '').slice(0, 200);
    var details = [e.asso_nom, e.description].filter(Boolean).join(' · ').slice(0, 1500);
    var lieu = String(e.lieu || '').slice(0, 200);
    var b = boutonIco('agenda', ct('ajouter'), 'billet-cal');
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      var boite = dialogue('billet-dlg-cal');
      boite.appendChild(el('p', 'billet-titre', ct('ajouter')));
      boite.appendChild(el('p', 'billet-sous', titre));
      var liste = el('div', 'billet-cal-choix');
      var g = el('a', 'btn', ct('google'));
      g.href = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(titre) +
        '&dates=' + utc(debut) + '/' + utc(fin) + '&details=' + encodeURIComponent(details) + '&location=' + encodeURIComponent(lieu);
      var o = el('a', 'btn', ct('outlook'));
      o.href = 'https://outlook.office.com/calendar/0/deeplink/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&subject=' + encodeURIComponent(titre) +
        '&startdt=' + encodeURIComponent(debut.toISOString()) + '&enddt=' + encodeURIComponent(fin.toISOString()) +
        '&body=' + encodeURIComponent(details) + '&location=' + encodeURIComponent(lieu);
      [g, o].forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; });
      var i = el('a', 'btn', ct('ics'));
      var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Impact ESTP//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
        'UID:' + (e.id ? String(e.id).replace(/[^A-Za-z0-9-]/g, '') : utc(debut) + Math.random().toString(36).slice(2)) + '@impactestp.fr',
        'DTSTAMP:' + utc(new Date()), 'DTSTART:' + utc(debut), 'DTEND:' + utc(fin),
        'SUMMARY:' + echapIcs(titre), lieu ? 'LOCATION:' + echapIcs(lieu) : '', details ? 'DESCRIPTION:' + echapIcs(details) : '',
        'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).map(plier).join('\r\n') + '\r\n';
      try { i.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' })); } catch (err) { /* rien */ }
      i.download = (titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'evenement') + '.ics';
      liste.appendChild(g); liste.appendChild(o); liste.appendChild(i);
      boite.appendChild(liste);
      ouvrir();
    });
    if (zone) zone.appendChild(b);
    return b;
  };

  window.ImpactBillets = { boutons: boutons, gestion: gestion, candidatures: candidatures, liste: liste, mesBillets: mesBillets, prix: prixTxt, calendrier: calendrier, voirAvis: voirAvis, donnerAvis: donnerAvis };

  // En tête de l'agenda : les billets à venir.
  var zone = document.getElementById('billets-miens');
  if (zone) {
    // Juste sous les billets : les avis à donner. ?avis=<évènement> (lien de la notification) ouvre la question.
    var zAvis = el('div', 'billets-miens billets-avis');
    zAvis.hidden = true;
    zone.parentNode.insertBefore(zAvis, zone.nextSibling);
    var avisDemande = '';
    try { avisDemande = new URLSearchParams(window.location.search).get('avis') || ''; } catch (er) { avisDemande = ''; }
    if (!UUID.test(avisDemande)) avisDemande = '';
    var billetDemande = '';
    try { billetDemande = new URLSearchParams(window.location.search).get('billet') || ''; } catch (er) { billetDemande = ''; }
    if (!UUID.test(billetDemande)) billetDemande = '';
    var essais = 0;
    var attendre = function () { if (session()) { mesBillets(zone, billetDemande); avisAFaire(zAvis, avisDemande); } else if (++essais < 20) setTimeout(attendre, 500); };
    attendre();
  }
})();
