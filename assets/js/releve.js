/* Lecture d'un relevé de banque (CSV ou OFX), dans le navigateur seulement : le fichier n'est jamais envoyé.
   Utilisé par la trésorerie des assos (assets/js/tresorerie.js, Timo, 23 déc. 2026).
   window.impactReleve.lire(texte) renvoie [{ date: 'AAAA-MM-JJ', libelle, montant (centimes, négatif = sortie), ref, categorie }]. */
(function (g) {
  'use strict';
  var sansAccent = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
  var deux = function (n) { return String(n).padStart(2, '0'); };
  var lireDate = function (v) {
    v = String(v || '').trim();
    var m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v), a, mo, j;
    if (m) { a = +m[1]; mo = +m[2]; j = +m[3]; } else {
      m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(v);
      if (!m) return '';
      j = +m[1]; mo = +m[2]; a = +m[3]; if (a < 100) a += 2000;
    }
    if (mo < 1 || mo > 12 || j < 1 || j > 31 || a < 2000 || a > 2100) return '';
    return a + '-' + deux(mo) + '-' + deux(j);
  };
  // « 1 234,56 », « -12.50 », « 1.234,56 », « +30,00 € », « 12,00- » ; null si ce n'est pas un montant.
  var lireMontant = function (v) {
    var s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f€]|EUR/gi, '').replace(/\u2212/g, '-');
    var signe = 1;
    if (/^\(.*\)$/.test(s)) { signe = -1; s = s.slice(1, -1); }
    if (/-$/.test(s)) { signe = -1; s = s.slice(0, -1); }
    if (/^[+-]/.test(s)) { if (s[0] === '-') signe = -signe; s = s.slice(1); }
    if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
    var dernier = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
    if (dernier >= 0 && s.length - dernier - 1 <= 2) s = s.slice(0, dernier).replace(/[.,]/g, '') + '.' + s.slice(dernier + 1);
    else s = s.replace(/[.,]/g, '');
    var n = Number(s);
    return isFinite(n) ? signe * Math.round(n * 100) : null;
  };
  // CSV avec guillemets ; renvoie un tableau de lignes.
  var decouper = function (t, sep) {
    var l = [], li = [], c = '', q = false;
    for (var i = 0; i < t.length; i += 1) {
      var x = t[i];
      if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i += 1; } else q = false; } else c += x; }
      else if (x === '"' && c.trim() === '') { q = true; c = ''; }
      else if (x === sep) { li.push(c); c = ''; }
      else if (x === '\n') { li.push(c); l.push(li); li = []; c = ''; }
      else if (x !== '\r') c += x;
    }
    if (c || li.length) { li.push(c); l.push(li); }
    return l;
  };
  var MOTS = [
    ['billetterie', /helloasso|stripe|billet|weezevent|shotgun|sumup/],
    ['subvention', /subvention|crous|cvec|fsdie|\bestp\b/],
    ['cotisations', /cotis.*(adh|asso|membre)|adhesion/],
    ['banque', /\bfrais\b|commission|tenue de compte|cotisation(?!.*assur)|agios|abonnement compte/],
    ['sponsor', /sponsor|partenariat|mecenat/],
    ['nourriture', /carrefour|lidl|auchan|leclerc|monoprix|franprix|intermarche|metro cash|picard|boulang|pizza|restau|uber ?eats|deliveroo|traiteur|casino|aldi|super u/],
    ['transport', /sncf|ratp|uber|blablacar|flixbus|kilout|total|esso|peage|autocar|keolis|navigo|taxi/],
    ['location', /location|locatif|\bsalle\b|loyer/],
    ['communication', /imprim|vistaprint|canva|instagram|facebk|meta plat|flyer|affiche|ovh|adobe/]
  ];
  var categorie = function (libelle, montant) {
    var s = sansAccent(libelle);
    for (var i = 0; i < MOTS.length; i += 1) if (MOTS[i][1].test(s)) return MOTS[i][0];
    return montant > 0 ? 'autre' : 'achats';
  };
  // Même opération = même jour, même montant, même libellé (et même rang si elle se répète le même jour).
  var finir = function (ops) {
    var vus = {};
    return ops.filter(function (o) { return o.date && o.montant; }).map(function (o) {
      var lib = String(o.libelle || '').replace(/\s+/g, ' ').trim().slice(0, 160) || '-';
      var cle = o.date + '|' + o.montant + '|' + sansAccent(lib).replace(/[^a-z0-9]+/g, '').slice(0, 60);
      vus[cle] = (vus[cle] || 0) + 1;
      return { date: o.date, libelle: lib, montant: o.montant, categorie: categorie(lib, o.montant), ref: cle + '|' + vus[cle] };
    });
  };
  var lireOfx = function (t) {
    var ops = [];
    t.split(/<STMTTRN>/i).slice(1).forEach(function (b) {
      b = b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
      var champ = function (n) { var m = new RegExp('<' + n + '>([^<\\r\\n]*)', 'i').exec(b); return m ? m[1].trim() : ''; };
      var d = /^(\d{4})(\d{2})(\d{2})/.exec(champ('DTPOSTED'));
      var nom = champ('NAME'), memo = champ('MEMO');
      var lib = nom && memo && sansAccent(memo).indexOf(sansAccent(nom)) < 0 ? nom + ' ' + memo : memo && nom ? memo : nom || memo;
      lib = lib.replace(/&(amp|lt|gt);/g, function (_, k) { return { amp: '&', lt: '<', gt: '>' }[k]; });
      ops.push({ date: d ? lireDate(d[1] + '-' + d[2] + '-' + d[3]) : '', libelle: lib, montant: lireMontant(champ('TRNAMT')) });
    });
    return finir(ops);
  };
  var lireCsv = function (t) {
    var sep = [';', '\t', ',', '|'].map(function (s) {
      var n = t.split(/\r?\n/).slice(0, 40).reduce(function (a, l) { return a + Math.min(20, l.split(s).length - 1); }, 0);
      return [s, n];
    }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var l = decouper(t, sep).filter(function (x) { return x.some(function (c) { return c.trim(); }); });
    var col = null, debut = 0;
    for (var i = 0; i < Math.min(l.length, 30) && !col; i += 1) {
      var h = l[i].map(sansAccent);
      var trouve = function (re, non) { for (var k = 0; k < h.length; k += 1) if (re.test(h[k]) && !(non && non.test(h[k])) && h[k].length < 40) return k; return -1; };
      var d = trouve(/^date.*(op|compta)|^dateop/);
      if (d < 0) d = trouve(/^date/);
      var m = trouve(/^(montant|amount|valeur en|somme)/, /devise|origine/), deb = trouve(/^debit/), cre = trouve(/^credit/);
      if (d >= 0 && (m >= 0 || (deb >= 0 && cre >= 0))) {
        var bon = /^(libelle|label|intitule|description|nature|operation|motif|communication)/;
        var kl = trouve(bon, /date|type|simplifie|court|reduit/);
        if (kl < 0) kl = trouve(bon, /date|type/);
        var libs = [kl].filter(function (k) { return k >= 0; });
        if (!libs.length) libs = [trouve(/libelle|label|detail|beneficiaire|tiers/)].filter(function (k) { return k >= 0; });
        col = { d: d, m: m, deb: deb, cre: cre, l: libs }; debut = i + 1;
      }
    }
    var ops = [];
    l.slice(debut).forEach(function (x) {
      var date, montant = null, lib = '';
      if (col) {
        date = lireDate(x[col.d]);
        if (col.m >= 0) montant = lireMontant(x[col.m]);
        if (montant === null && col.deb >= 0) {
          var a = lireMontant(x[col.deb]), b = lireMontant(x[col.cre]);
          montant = a ? -Math.abs(a) : b ? Math.abs(b) : null;
        }
        lib = col.l.map(function (k) { return x[k] || ''; }).join(' ');
      } else {
        // Pas de ligne de titres : première date, dernier montant à virgule, texte le plus long.
        var id = -1, im = -1;
        x.forEach(function (c, k) { if (id < 0 && lireDate(c)) id = k; else if (im < 0 && /[.,]\d{2}\s*(€|EUR)?$/.test(c.trim()) && lireMontant(c) !== null) im = k; });
        if (id >= 0 && im >= 0) { date = lireDate(x[id]); montant = lireMontant(x[im]); }
      }
      if (!lib.trim()) lib = x.filter(function (c) { return !lireDate(c) && lireMontant(c) === null; }).sort(function (a, b) { return b.length - a.length; })[0] || '';
      ops.push({ date: date, libelle: lib, montant: montant });
    });
    return finir(ops);
  };
  // UTF-8, sinon l'encodage Windows encore utilisé par beaucoup de banques.
  var decoder = function (tampon) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(tampon); } catch (e) { return new TextDecoder('windows-1252').decode(tampon); }
  };
  g.impactReleve = {
    decoder: decoder,
    lire: function (t) { t = String(t || '').replace(/^\ufeff/, ''); return /<STMTTRN>/i.test(t) ? lireOfx(t) : lireCsv(t); }
  };
})(typeof window === 'undefined' ? globalThis : window);
