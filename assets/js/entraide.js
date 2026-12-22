/* Entraide (Timo, 22 déc. 2026) : page /entraide/.
   Logements et colocs entre élèves, fiches et annales par matière. Réservé aux élèves ESTP vérifiés (SQL 48).
   Tout paraît tout de suite ; masqué après 3 signalements. Fichiers dans le seau privé « entraide » (un dossier par élève).
   Aucun HTML écrit depuis ce script (Trusted Types) : createElement et textContent seulement. */
(function () {
  'use strict';
  var racine = document.getElementById('ed');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var CLE = 'sb-unongkmijrgveiwumrmt-auth-token';
  // Adresse du stockage prise dans une liste fixe (jamais construite à partir du texte de la page, CodeQL).
  var SUPA = { 'https://unongkmijrgveiwumrmt.supabase.co': 'https://unongkmijrgveiwumrmt.supabase.co' };

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var normal = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var T = {};
  try { T = JSON.parse($('ed-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };
  var langue = racine.getAttribute('data-langue') || 'fr';
  var PREFIXE = ({ fr: '', en: '/en', it: '/it', de: '/de', es: '/es', pt: '/pt', tr: '/tr', sq: '/sq', hi: '/hi', pl: '/pl' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)] || '';

  var session = function () {
    try {
      if (window.localStorage.getItem('impact-role') === 'entreprise') return null;
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  var jeton = function () {
    var s = session();
    if (!s) return Promise.resolve(null);
    if (!s.expires_at || s.expires_at * 1000 > Date.now() + 60000 || !s.refresh_token) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: cfg.cle, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
      if (!n || !n.access_token) return s;
      var neuf = Object.assign({}, s, n, { expires_at: Math.floor(Date.now() / 1000) + (n.expires_in || 3600) });
      try { window.localStorage.setItem(CLE, JSON.stringify(neuf)); } catch (e) { /* rien */ }
      return neuf;
    }).catch(function () { return s; });
  };
  // o.fichier : envoi brut (Blob) avec son type ; sinon JSON.
  var api = function (chemin, o) {
    o = o || {};
    return jeton().then(function (s) {
      var h = { apikey: cfg.cle, Authorization: 'Bearer ' + (s ? s.access_token : cfg.cle) };
      var corps;
      if (o.fichier) { h['Content-Type'] = o.type; h['x-upsert'] = 'false'; corps = o.fichier; }
      else if (o.body !== undefined) { h['Content-Type'] = 'application/json'; corps = JSON.stringify(o.body); }
      if (o.prefer) h.Prefer = o.prefer;
      return fetch(cfg.url + chemin, { method: o.method || 'GET', headers: h, body: corps });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) { var err = new Error((d && (d.message || d.error)) || String(r.status)); err.statut = r.status; err.code = d && d.code; throw err; }
        return d;
      });
    });
  };
  var rpc = function (nom, args) { return api('/rest/v1/rpc/' + nom, { method: 'POST', body: args || {} }); };

  var boiteMsg = $('ed-msg');
  var minuteur = null;
  var message = function (texte, type) {
    boiteMsg.textContent = texte || '';
    boiteMsg.className = 'compte-msg ae-toast' + (type ? ' compte-msg-' + type : '');
    boiteMsg.hidden = !texte;
    clearTimeout(minuteur);
    if (texte) minuteur = setTimeout(function () { boiteMsg.hidden = true; }, 3500);
  };
  var allerConnexion = function () {
    try { window.localStorage.setItem('impact-apres-connexion', JSON.stringify({ u: window.location.pathname + window.location.search, t: Date.now() })); } catch (e) { /* rien */ }
    window.location.href = PREFIXE + '/mon-profil/';
  };

  var s0 = session();
  if (!s0) {
    $('ed-connexion').hidden = false;
    $('ed-ajouter').addEventListener('click', allerConnexion);
    return;
  }
  var moi = String(s0.user.id || '');
  if (!/^[0-9a-f-]{36}$/.test(moi)) moi = '';

  /* ---------- Formats ---------- */
  var nf, fMois, fJour, rel;
  try { nf = new Intl.NumberFormat(langue); } catch (e) { nf = { format: String }; }
  try { fMois = new Intl.DateTimeFormat(langue, { month: 'long', year: 'numeric' }); } catch (e) { fMois = null; }
  try { fJour = new Intl.DateTimeFormat(langue, { day: 'numeric', month: 'short' }); } catch (e) { fJour = null; }
  try { rel = new Intl.RelativeTimeFormat(langue, { numeric: 'auto' }); } catch (e) { rel = null; }
  var depuis = function (iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var j = Math.round((d - Date.now()) / 86400000);
    if (rel && j > -7) return rel.format(j, 'day');
    return fJour ? fJour.format(d) : d.toISOString().slice(0, 10);
  };
  var moisDe = function (ymd) {
    var m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(ymd || ''));
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    return fMois ? fMois.format(d) : m[2] + '/' + m[1];
  };
  var taille = function (o) { o = Number(o) || 0; return o >= 1048576 ? nf.format(Math.round(o / 104857.6) / 10) + ' Mo' : nf.format(Math.max(1, Math.round(o / 1024))) + ' Ko'; };

  /* ---------- Contact : téléphone → WhatsApp, adresse → mail, sinon texte ---------- */
  var lienContact = function (c) {
    c = String(c || '').trim();
    var chiffres = c.replace(/[\s.\-()]/g, '');
    if (/^(\+|00)?\d{9,15}$/.test(chiffres)) {
      var n = chiffres.replace(/^00/, '').replace(/^\+/, '');
      if (/^0\d{9}$/.test(n)) n = '33' + n.slice(1);
      if (/^\d{9,15}$/.test(n)) return 'https://wa.me/' + n;
    }
    if (/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,24}$/.test(c)) return 'mailto:' + encodeURIComponent(c).replace(/%40/g, '@');
    return '';
  };

  /* ---------- Boutons communs ---------- */
  var boutonConfirme = function (cls, texte, action) {
    var b = el('button', 'ae-petit-btn ' + cls, texte);
    b.type = 'button';
    b.addEventListener('click', function () {
      if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = txt('confirmer'); return; }
      b.disabled = true;
      action().catch(function () { b.disabled = false; message(txt('erreur'), 'erreur'); });
    });
    return b;
  };
  var pied = function (x, cible, retirer) {
    var p = el('p', 'ed-pied');
    p.appendChild(el('span', 'ed-auteur', [x.auteur, depuis(x.cree_le)].filter(Boolean).join(' · ')));
    if (x.masque) p.appendChild(el('span', 'tag ed-masque', txt('masque')));
    if (x.mien) p.appendChild(boutonConfirme('pi pi-corbeille', txt('retirer'), retirer));
    else p.appendChild(boutonConfirme('pi pi-drapeau ed-signaler', txt('signaler'), function () {
      return rpc('entraide_signaler', { p_cible: cible, p_id: Number(x.id) }).then(function () {
        message(txt('signale'));
        if (cible === 'logement') chargerLog(); else chargerFic();
      });
    }));
    return p;
  };

  /* ---------- Logements ---------- */
  var logs = [];
  var fl = { type: '', campus: '' };
  var carteLog = function (x) {
    var li = el('li', 'ed-carte ed-t-' + (/^(propose|cherche|coloc)$/.test(x.type) ? x.type : 'propose'));
    var haut = el('p', 'ed-haut');
    haut.appendChild(el('span', 'ed-badge', txt('t_' + x.type)));
    haut.appendChild(el('span', 'ed-lieu', [txt('c_' + x.campus), x.ville].filter(Boolean).join(' · ')));
    li.appendChild(haut);
    li.appendChild(el('h3', 'ed-titre', x.titre));
    var puces = el('p', 'rt-puces');
    if (x.loyer != null) puces.appendChild(el('span', 'rt-puce ed-puce-loyer', nf.format(x.loyer) + ' ' + txt('par_mois')));
    if (x.debut) puces.appendChild(el('span', 'rt-puce', txt('des').replace('%m', moisDe(x.debut))));
    if (x.meuble) puces.appendChild(el('span', 'rt-puce', txt('meuble')));
    if (puces.firstChild) li.appendChild(puces);
    if (x.texte) li.appendChild(el('p', 'ed-texte', x.texte));
    var c = el('p', 'ed-contact');
    var lien = lienContact(x.contact);
    if (lien) {
      var a = el('a', 'btn small primary pi pi-envoyer', txt('contacter'));
      a.href = lien;
      if (lien.indexOf('https:') === 0) { a.target = '_blank'; a.rel = 'noopener'; }
      c.appendChild(a);
    }
    c.appendChild(el('span', 'ed-contact-t', x.contact));
    li.appendChild(c);
    li.appendChild(pied(x, 'logement', function () {
      return api('/rest/v1/entraide_logements?id=eq.' + Number(x.id), { method: 'DELETE' }).then(chargerLog);
    }));
    return li;
  };
  var dessinerLog = function () {
    fl.campus = $('ed-campus').value;
    var l = logs.filter(function (x) { return (!fl.type || x.type === fl.type) && (!fl.campus || x.campus === fl.campus); });
    var ul = $('ed-log-liste');
    vider(ul);
    l.forEach(function (x) { ul.appendChild(carteLog(x)); });
    $('ed-log-n').textContent = l.length === 1 ? txt('n_log1') : txt('n_log').replace('%n', nf.format(l.length));
    $('ed-log-n').hidden = !logs.length;
    $('ed-log-vide').textContent = logs.length ? txt('vide_filtre') : txt('vide_log');
    $('ed-log-vide').hidden = l.length > 0;
  };
  var chargerLog = function () {
    return rpc('entraide_logements_liste', {}).then(function (l) { logs = l || []; dessinerLog(); }).catch(erreurListe);
  };

  /* ---------- Fiches et annales ---------- */
  var fics = [];
  var ff = { type: '' };
  var ouvrir = function (x, bouton) {
    var propre = String(x.chemin || '').split('/').filter(function (s) { return /^[\w.-]+$/.test(s); }).map(encodeURIComponent).join('/');
    var base = SUPA[cfg.url];
    if (!propre || !base) return;
    var fen = window.open('', '_blank');
    bouton.disabled = true;
    api('/storage/v1/object/sign/entraide/' + propre, { method: 'POST', body: { expiresIn: 600 } }).then(function (d) {
      var u = d && (d.signedURL || d.signedUrl);
      if (!u || !/^\/object\/sign\/entraide\/[\w./%-]+\?token=[\w.-]+$/.test(u)) throw new Error('lien');
      if (fen) { fen.opener = null; fen.location.href = base + '/storage/v1' + u; } else window.location.href = base + '/storage/v1' + u;
      if (!x.mien) rpc('entraide_ouverte', { p_id: Number(x.id) }).catch(function () { /* rien */ });
    }).catch(function () { if (fen) fen.close(); message(txt('erreur'), 'erreur'); }).then(function () { bouton.disabled = false; });
  };
  var carteFic = function (x) {
    var li = el('li', 'ed-carte ed-f-' + (/^(fiche|annale|corrige|exercices)$/.test(x.type) ? x.type : 'fiche'));
    var haut = el('p', 'ed-haut');
    haut.appendChild(el('span', 'ed-badge', txt('t_' + x.type)));
    haut.appendChild(el('span', 'ed-lieu', [x.matiere, txt('a_' + x.annee)].filter(Boolean).join(' · ')));
    li.appendChild(haut);
    li.appendChild(el('h3', 'ed-titre', x.titre));
    var c = el('p', 'ed-contact');
    var b = el('button', 'btn small primary pi pi-oeil', txt('ouvrir'));
    b.type = 'button';
    b.addEventListener('click', function () { ouvrir(x, b); });
    c.appendChild(b);
    var info = [/\.pdf$/.test(x.chemin) ? 'PDF' : 'Photo', x.taille ? taille(x.taille) : ''];
    var n = Number(x.telechargements) || 0;
    if (n) info.push(n === 1 ? txt('ouvertures1') : txt('ouvertures').replace('%n', nf.format(n)));
    c.appendChild(el('span', 'ed-contact-t', info.filter(Boolean).join(' · ')));
    li.appendChild(c);
    li.appendChild(pied(x, 'fiche', function () {
      var propre = String(x.chemin || '').split('/').filter(function (s) { return /^[\w.-]+$/.test(s); }).map(encodeURIComponent).join('/');
      return api('/storage/v1/object/entraide/' + propre, { method: 'DELETE' }).catch(function () { /* fichier déjà parti */ })
        .then(function () { return api('/rest/v1/entraide_fiches?id=eq.' + Number(x.id), { method: 'DELETE' }); }).then(chargerFic);
    }));
    return li;
  };
  var dessinerFic = function () {
    var q = normal($('ed-cherche').value.trim());
    var an = $('ed-annee').value;
    var l = fics.filter(function (x) {
      if (ff.type && x.type !== ff.type) return false;
      if (an && x.annee !== an) return false;
      if (q && normal(x.matiere + ' ' + x.titre).indexOf(q) === -1) return false;
      return true;
    });
    var ul = $('ed-fic-liste');
    vider(ul);
    l.forEach(function (x) { ul.appendChild(carteFic(x)); });
    $('ed-fic-n').textContent = l.length === 1 ? txt('n_fic1') : txt('n_fic').replace('%n', nf.format(l.length));
    $('ed-fic-n').hidden = !fics.length;
    $('ed-fic-vide').textContent = fics.length ? txt('vide_filtre') : txt('vide_fic');
    $('ed-fic-vide').hidden = l.length > 0;
  };
  var matieres = [];
  try { matieres = JSON.parse($('ed-matieres').textContent) || []; } catch (e) { matieres = []; }
  var remplirMatieres = function () {
    var vus = {}, l = [];
    fics.map(function (x) { return x.matiere; }).concat(matieres).forEach(function (m) {
      var k = normal(m);
      if (m && !vus[k]) { vus[k] = 1; l.push(m); }
    });
    var dl = $('ed-matieres-l');
    vider(dl);
    l.sort(function (a, b) { return a.localeCompare(b, langue); }).forEach(function (m) { var o = el('option'); o.value = m; dl.appendChild(o); });
  };
  var chargerFic = function () {
    return rpc('entraide_fiches_liste', {}).then(function (l) { fics = l || []; dessinerFic(); remplirMatieres(); }).catch(erreurListe);
  };

  /* ---------- Accès ---------- */
  var bloque = false;
  var erreurListe = function (e) {
    if (bloque) return;
    if (e && e.statut === 401) { bloque = true; $('ed-zone').hidden = true; $('ed-connexion').hidden = false; return; }
    if (e && (e.statut === 403 || e.code === '42501')) { bloque = true; verrouiller(); return; }
    message(txt('erreur'), 'erreur');
  };
  var verrouiller = function () {
    $('ed-zone').hidden = true;
    var v = $('ed-verrou');
    if (v) v.hidden = false;
    $('ed-ajouter').hidden = true;
  };

  /* ---------- Onglets (?onglet=fiches) ---------- */
  var onglet = new URLSearchParams(window.location.search).get('onglet') === 'fiches' ? 'fic' : 'log';
  var montrer = function (o, ecrire) {
    onglet = o;
    ['log', 'fic'].forEach(function (k) {
      var b = $('ed-o-' + k);
      b.setAttribute('aria-selected', k === o ? 'true' : 'false');
      b.tabIndex = k === o ? 0 : -1;
      $('ed-p-' + k).hidden = k !== o;
    });
    var titre = o === 'fic' ? txt('dl_fic') : txt('dl_log');
    $('ed-ajouter').setAttribute('aria-label', titre);
    $('ed-ajouter').title = titre;
    if (ecrire) {
      try { window.history.replaceState(null, '', window.location.pathname + (o === 'fic' ? '?onglet=fiches' : '')); } catch (e) { /* rien */ }
    }
  };
  ['log', 'fic'].forEach(function (k) {
    $('ed-o-' + k).addEventListener('click', function () { montrer(k, true); });
    $('ed-o-' + k).addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { var a = k === 'log' ? 'fic' : 'log'; montrer(a, true); $('ed-o-' + a).focus(); }
    });
  });
  var puces = function (id, rappel) {
    $(id).querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        $(id).querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        rappel(b.getAttribute('data-v') || '');
      });
    });
  };
  puces('ed-types', function (v) { fl.type = v; dessinerLog(); });
  puces('ed-ftypes', function (v) { ff.type = v; dessinerFic(); });
  $('ed-campus').addEventListener('change', dessinerLog);
  $('ed-annee').addEventListener('change', dessinerFic);
  $('ed-cherche').addEventListener('input', dessinerFic);

  /* ---------- Dialogues ---------- */
  var ouvrirDlg = function (d) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
  var fermerDlg = function (d) { if (d.close) d.close(); else d.removeAttribute('open'); };
  document.querySelectorAll('.ed-dlg [data-fermer]').forEach(function (b) {
    b.addEventListener('click', function () { fermerDlg(b.closest('dialog')); });
  });
  var msgDlg = function (id, texte, type) { var m = $(id); m.textContent = texte || ''; m.hidden = !texte; m.className = 'full compte-msg' + (type ? ' compte-msg-' + type : ''); };

  // Mois de disponibilité : les 12 prochains mois (jamais d'heure ni de format américain).
  (function () {
    var sel = $('ed-l-debut');
    var d = new Date();
    for (var i = 0; i < 12; i++) {
      var m = new Date(d.getFullYear(), d.getMonth() + i, 1);
      var o = el('option', '', fMois ? fMois.format(m) : (m.getMonth() + 1) + '/' + m.getFullYear());
      o.value = m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0') + '-01';
      sel.appendChild(o);
    }
  })();
  var typeLog = 'propose';
  $('ed-l-type').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      typeLog = b.getAttribute('data-v');
      $('ed-l-type').querySelectorAll('button').forEach(function (x) { var on = x === b; x.setAttribute('aria-checked', on ? 'true' : 'false'); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    });
  });

  $('ed-ajouter').addEventListener('click', function () {
    if (onglet === 'fic') {
      $('ed-form-fic').reset(); $('ed-f-nom').textContent = txt('f_aucun'); msgDlg('ed-f-msg', '');
      ouvrirDlg($('ed-dlg-fic'));
    } else {
      msgDlg('ed-l-msg', '');
      var c = $('ed-campus').value;
      if (c) $('ed-l-campus').value = c;
      ouvrirDlg($('ed-dlg-log'));
    }
  });

  $('ed-form-log').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var titre = $('ed-l-titre').value.trim(), contact = $('ed-l-contact').value.trim();
    if (titre.length < 3 || contact.length < 3) { msgDlg('ed-l-msg', txt('err_champs'), 'erreur'); return; }
    var loyer = $('ed-l-loyer').value === '' ? null : Math.max(0, Math.min(5000, Math.round(Number($('ed-l-loyer').value) || 0)));
    var b = $('ed-l-ok');
    b.disabled = true;
    msgDlg('ed-l-msg', txt('envoi'));
    api('/rest/v1/entraide_logements', { method: 'POST', prefer: 'return=minimal', body: {
      type: typeLog, campus: $('ed-l-campus').value, ville: $('ed-l-ville').value.trim(), titre: titre,
      texte: $('ed-l-texte').value.trim(), loyer: loyer, debut: $('ed-l-debut').value || null,
      meuble: $('ed-l-meuble').checked, contact: contact
    } }).then(function () {
      fermerDlg($('ed-dlg-log'));
      $('ed-form-log').reset();
      message(txt('ok_log'));
      return chargerLog();
    }).catch(function (e) {
      msgDlg('ed-l-msg', e && (e.statut === 403 || e.code === '42501') ? txt('err_limite_log') : txt('erreur'), 'erreur');
    }).then(function () { b.disabled = false; });
  });

  $('ed-f-fichier').addEventListener('change', function () {
    var f = this.files && this.files[0];
    $('ed-f-nom').textContent = f ? f.name : txt('f_aucun');
  });
  // PDF gardé tel quel ; photo recompressée en JPEG (2000 px au plus).
  var preparer = function (f) {
    if (!f) return Promise.resolve(null);
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return Promise.resolve(f.size <= 10485760 ? { blob: f, ext: 'pdf', type: 'application/pdf' } : null);
    if (!/^image\//.test(f.type) || !window.createImageBitmap) return Promise.resolve(null);
    return createImageBitmap(f).then(function (img) {
      var r = Math.min(1, 2000 / Math.max(img.width, img.height));
      var c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      var ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.85); });
    }).then(function (b) { return b && b.size <= 10485760 ? { blob: b, ext: 'jpg', type: 'image/jpeg' } : null; }).catch(function () { return null; });
  };
  var hasard = function () {
    var a = new Uint8Array(6), s = '', alpha = 'abcdefghijklmnopqrstuvwxyz0123456789';
    (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); });
    for (var i = 0; i < 6; i++) s += alpha[a[i] % 36];
    return s;
  };
  $('ed-form-fic').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = $('ed-f-fichier').files && $('ed-f-fichier').files[0];
    var matiere = $('ed-f-matiere').value.trim(), titre = $('ed-f-titre').value.trim();
    if (!f) { msgDlg('ed-f-msg', txt('err_fichier'), 'erreur'); return; }
    if (matiere.length < 2 || titre.length < 3 || !$('ed-f-droit').checked) { msgDlg('ed-f-msg', txt('err_champs'), 'erreur'); return; }
    if (!moi) { allerConnexion(); return; }
    var b = $('ed-f-ok');
    b.disabled = true;
    msgDlg('ed-f-msg', txt('envoi'));
    preparer(f).then(function (p) {
      if (!p) { var e = new Error('fichier'); e.fichier = true; throw e; }
      var chemin = moi + '/' + Date.now() + '-' + hasard() + '.' + p.ext;
      return api('/storage/v1/object/entraide/' + chemin, { method: 'POST', fichier: p.blob, type: p.type }).then(function () {
        return api('/rest/v1/entraide_fiches', { method: 'POST', prefer: 'return=minimal', body: {
          matiere: matiere, type: $('ed-f-type').value, annee: $('ed-f-annee').value, titre: titre, chemin: chemin, taille: p.blob.size
        } }).catch(function (e) {
          // Fiche refusée (limite du jour) : on retire le fichier déjà envoyé.
          return api('/storage/v1/object/entraide/' + chemin, { method: 'DELETE' }).catch(function () { /* rien */ }).then(function () { throw e; });
        });
      });
    }).then(function () {
      fermerDlg($('ed-dlg-fic'));
      message(txt('ok_fic'));
      return chargerFic();
    }).catch(function (e) {
      msgDlg('ed-f-msg', e && e.fichier ? txt('err_fichier') : e && (e.statut === 403 || e.code === '42501') ? txt('err_limite_fic') : txt('erreur'), 'erreur');
    }).then(function () { b.disabled = false; });
  });

  /* ---------- Démarrage ---------- */
  montrer(onglet, false);
  $('ed-zone').hidden = false;
  rpc('est_eleve', {}).then(function (ok) {
    if (ok !== true) { bloque = true; verrouiller(); return; }
    chargerLog();
    chargerFic();
  }).catch(function (e) { erreurListe(e); });
})();
