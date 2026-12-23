/* Administration d'Impact : tableau de bord des classements (Timo, 23 déc. 2026). Page /administration/.
   Reprend le « Simulateur de classements ESTP », mais partagé et protégé :
   - aucun chiffre dans ce fichier ni dans le dépôt : le modèle (données certifiées, barèmes reconstitués, leviers)
     est lu dans Supabase (classements_modele), seulement par les comptes qui ont un rôle ;
   - la saisie est commune à tous (classements_valeurs), avec justificatif, contrôle par la direction et journal ;
   - les rôles : admin (tout, dont les accès), saisie (remplit), direction (contrôle, simule).
   Base : supabase/52-administration.sql. Aucun HTML écrit depuis ce script (Trusted Types) : createElement seulement. */
(function () {
  'use strict';
  var racine = document.getElementById('adm');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;

  /* ---------- Outils DOM ---------- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function ajouter(n, kids) {
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k == null || k === false || k === '') continue;
      if (Array.isArray(k)) ajouter(n, k);
      else n.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
    }
    return n;
  }
  function regler(n, p) {
    if (!p) return n;
    for (var k in p) {
      var v = p[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.setAttribute('class', v);
      else if (k === 'style') { for (var s in v) n.style[s] = v[s]; }
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected' || k === 'readOnly') n[k] = !!v;
      else n.setAttribute(k, v === true ? '' : String(v));
    }
    return n;
  }
  function h(tag, p) { return ajouter(regler(document.createElement(tag), p), [].slice.call(arguments, 2)); }
  function sv(tag, p) { return ajouter(regler(document.createElementNS(SVGNS, tag), p), [].slice.call(arguments, 2)); }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function $(id) { return document.getElementById(id); }

  /* ---------- Session et API (même principe que tableau.js) ---------- */
  var CLE = '';
  try { CLE = 'sb-' + new URL(cfg.url).hostname.split('.')[0] + '-auth-token'; } catch (e) { return; }
  function session() {
    try { var s = JSON.parse(window.localStorage.getItem(CLE) || 'null'); return s && s.access_token && s.user ? s : null; } catch (e) { return null; }
  }
  function jeton() {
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
  }
  function rpc(nom, args) {
    return jeton().then(function (s) {
      if (!s) throw new Error('session');
      return fetch(cfg.url + '/rest/v1/rpc/' + nom, {
        method: 'POST',
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {})
      });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
        if (!r.ok) throw new Error((d && d.message) || ('HTTP ' + r.status));
        return d;
      });
    });
  }

  /* ---------- Formats ---------- */
  var f = function (x, d) { return Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d == null ? 2 : d }); };
  var pt = function (x) { return f(x, 1); };
  var rg = function (a, b) { return a === b ? pt(a) : pt(a) + ' à ' + pt(b); };
  var rr = function (r) { return r[0] === r[1] ? r[0] + 'ᵉ' : r[0] + 'ᵉ à ' + r[1] + 'ᵉ'; };
  var quand = function (d) { try { return new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(d); } };
  var r2 = function (x) { return Math.round((x + 1e-9) * 100) / 100; };

  /* ---------- Moteur de calcul (paramétré par le modèle lu dans Supabase) ---------- */
  function Moteur(D) {
    var H = D.H, OBS = D.OBS, RANKS = D.RANKS, POLY = D.POLY, SALB = D.SALB, LEV = D.LEV;
    var ANS = Object.keys(H).map(Number).sort(function (a, b) { return a - b; });
    var Y = ANS[ANS.length - 1];
    function b1(k, x) {
      if (!(x > 0)) return [0, 0];
      var lo = 0, hi = null;
      OBS[k].forEach(function (o) { if (x >= o[1]) lo = o[0]; if (hi === null && x <= o[2]) hi = o[0]; });
      if (hi === null) hi = Math.max(lo, k === 'Alt' ? 5 : 10);
      return [lo, Math.max(lo, hi)];
    }
    function b2(k, better) {
      var lo = 0, hi = 10;
      OBS[k].forEach(function (o) { var b = better(o); if (b <= 0) lo = Math.max(lo, o[2]); if (b >= 0) hi = Math.min(hi, o[2]); });
      return [lo, Math.max(lo, hi)];
    }
    var cmp2 = function (dx, dy) { return dx === 0 && dy === 0 ? 0 : dx <= 0 && dy <= 0 ? -1 : dx >= 0 && dy >= 0 ? 1 : NaN; };
    var doctB = function (d, hd) { return b2('Doct', function (o) { return cmp2(o[0] - d, o[1] - hd); }); };
    var socB = function (b, fr) { return b2('Soc', function (o) { return cmp2(o[0] - b, fr - o[1]); }); };
    function values(r, prev) {
      var c = prev.concat([r]);
      return {
        bac: r2(r.bac), ec: r2(100 * r.ec / (r.ec + r.ens)), doct: r.doct, hdr: r.hdr, chaires: r.chaires, intl: r2(r.intl), dd: r2(r.dd), rep: r.rep,
        soc: r2(100 * r.bours / (r.fise - (r.cpro || 0))), frais: r.frais,
        par: r2(100 * r.hommes / (r.fise + r.fisa + r.fc)), label: r.label, alt: r2(100 * (r.fisa + (r.cpro || 0)) / (r.fise + r.fisa)), forums: r.forums,
        sal: Math.round(c.reduce(function (s, x) { return s + x.sal; }, 0) / c.length),
        etr: r2(c.reduce(function (s, x) { return s + r2(100 * x.etr / x.etrRep); }, 0) / c.length)
      };
    }
    function points(v) {
      var one = function (x) { return [x, x]; }, s = SALB.filter(function (b) { return v.sal > b; }).length + 1, e = Math.abs(v.par - 50);
      return {
        bac: b1('Bac', v.bac), ec: b1('EC', v.ec), doct: doctB(v.doct, v.hdr), chaires: b1('Chaires', v.chaires), intl: b1('EtuInt', v.intl), dd: b1('DD', v.dd),
        rep: one(v.rep), soc: socB(v.soc, v.frais), par: one(e <= 19 ? 2 : e <= 29 ? 1 : 0), label: one(v.label), alt: b1('Alt', v.alt), forums: b1('Forums', v.forums),
        sal: one(s), etr: b1('PosteInt', v.etr)
      };
    }
    function rk(t) {
      for (var i = 1; i < RANKS.length; i++) if (t <= RANKS[i][0]) { var a = RANKS[i - 1][0], A = RANKS[i - 1][1], b = RANKS[i][0], B = RANKS[i][1]; return A + (B - A) * (t - a) / (b - a); }
      return 1;
    }
    var rankRange = function (lo, hi) { return [Math.round(rk(hi)), Math.round(rk(lo)) + POLY.filter(function (p) { return p > lo; }).length]; };
    function score(r, prev) {
      var v = values(r, prev), p = points(v), lo = 0, hi = 0;
      for (var k in p) { lo += p[k][0]; hi += p[k][1]; }
      return { v: v, p: p, lo: lo, hi: hi, rank: rankRange(lo, hi) };
    }
    var full = function (y) { return Object.assign({}, D.FICHE, H[y]); };
    var pub = score(full(Y - 1), [H[Y - 3], H[Y - 2]]);   // édition Y, publiée
    var prevu = score(full(Y), [H[Y - 2], H[Y - 1]]);     // édition Y+1, données déjà certifiées
    var futur = function (r) { return score(r, [H[Y - 1], H[Y]]); }; // édition Y+2 : la saisie de la campagne Y+1
    function levels(L, r, nmax) {
      nmax = nmax || 4;
      var base = futur(r).p[L.c][0], out = [], last = base, cur = Object.assign({}, r);
      for (var j = 0; j < nmax; j++) {
        var hit = null;
        if (L.k === 'rep' || L.k === 'label') { if (cur[L.k] < L.max) { hit = {}; hit[L.k] = cur[L.k] + 1; } }
        else if (Array.isArray(L.k)) {
          var best = 1e9;
          for (var hh = 0; hh <= 25; hh++) for (var d = 0; d <= 80; d++) { var c = d + 3 * hh; if (c < best && doctB(cur.doct + d, cur.hdr + hh)[0] > last) { best = c; hit = { doct: cur.doct + d, hdr: cur.hdr + hh }; } }
        } else {
          for (var i = 1; i <= 4000; i++) { var x = r2(cur[L.k] + i * L.s), t = Object.assign({}, cur); t[L.k] = x; if (futur(t).p[L.c][0] > last) { hit = {}; hit[L.k] = x; break; } }
        }
        if (!hit) break;
        cur = Object.assign({}, cur, hit);
        if (cur.etr > cur.etrRep || cur.bours > cur.fise || cur.cpro > cur.fise || cur.intl > 100 || cur.dd > 100 || cur.bac > 20) break;
        var p = futur(cur).p[L.c][0], set = {};
        [].concat(L.k).forEach(function (k) { set[k] = cur[k]; });
        out.push({ set: set, gain: r2(p - base) }); last = p;
      }
      return out;
    }
    function optimise(r, conf, budget, dmax, onlyProof) {
      var opts = LEV.filter(function (L) { return conf[L.id].on && (onlyProof ? L.preuve : conf[L.id].d <= dmax); })
        .map(function (L) { return { L: L, lv: levels(L, r, Math.min(conf[L.id].n, onlyProof || dmax <= 12 ? 1 : 4)) }; });
      var dp = [{ e: 0, g: 0, a: [] }];
      opts.forEach(function (o) {
        var nx = dp.slice();
        dp.forEach(function (s) {
          o.lv.forEach(function (lv, j) {
            var e = s.e + (j + 1) * conf[o.L.id].e;
            if (onlyProof || e <= budget) nx.push({ e: e, g: s.g + lv.gain, a: s.a.concat([{ id: o.L.id, set: lv.set, gain: lv.gain, e: (j + 1) * conf[o.L.id].e }]) });
          });
        });
        var best = {};
        nx.forEach(function (s) { if (!best[s.e] || s.g > best[s.e].g) best[s.e] = s; });
        dp = Object.keys(best).map(function (k) { return best[k]; });
      });
      dp.sort(function (a, b) { return b.g - a.g || a.e - b.e; });
      var s = dp[0], raw = Object.assign.apply(null, [Object.assign({}, r)].concat(s.a.map(function (x) { return x.set; })));
      return { e: s.e, g: s.g, a: s.a, raw: raw, sc: futur(raw) };
    }
    return { Y: Y, ANS: ANS, H: H, OBS: OBS, rk: rk, score: score, full: full, pub: pub, prevu: prevu, futur: futur, levels: levels, optimise: optimise, doctB: doctB };
  }

  /* ---------- État ---------- */
  var SALLES = false, ROLE = null, D = null, M = null, CAMP = 0, START = {}, V = {}, JOURNAL = [], SCEN = [];
  var MAX = {}, LK = { bac: 'bac', ec: 'ec', doct: 'doct', hdr: 'doct', chaires: 'chaires', intl: 'intl', dd: 'dd', rep: 'rep', bours: 'soc', label: 'label', cpro: 'alt', forums: 'forums', etr: 'etr' };
  var LOCAL = 'impact-admin-classements';
  var S = null;
  function frais() {
    var c = {};
    D.LEV.forEach(function (L) { c[L.id] = { on: L.id === 'soc' ? 0 : 1, e: L.e, d: L.d, n: L.id === 'etr' ? 1 : 2 }; });
    return { rk: 'etu', sim: {}, cfg: c, b2: 6, b3: 20, hk: 'etr', autre: [{ n: 'Famille 1', c: 1, m: 20, x: null }, { n: 'Famille 2', c: 1, m: 20, x: null }] };
  }
  function charger() {
    S = frais();
    try {
      var o = JSON.parse(window.localStorage.getItem(LOCAL) || 'null');
      if (o && typeof o === 'object') {
        if (o.rk) S.rk = o.rk;
        if (o.sim && typeof o.sim === 'object') for (var k in o.sim) if (Number.isFinite(+o.sim[k])) S.sim[k] = +o.sim[k];
        for (var id in S.cfg) if (o.cfg && o.cfg[id]) for (var q in S.cfg[id]) if (Number.isFinite(+o.cfg[id][q])) S.cfg[id][q] = +o.cfg[id][q];
        if (+o.b2 >= 0) S.b2 = +o.b2; if (+o.b3 >= 0) S.b3 = +o.b3;
        if (HK[o.hk]) S.hk = o.hk;
        if (Array.isArray(o.autre)) S.autre = o.autre.slice(0, 20);
      }
    } catch (e) { /* rien */ }
  }
  function garder() { try { window.localStorage.setItem(LOCAL, JSON.stringify(S)); } catch (e) { /* rien */ } }
  var peutSaisir = function () { return ROLE === 'admin' || ROLE === 'saisie'; };
  var peutControler = function () { return ROLE === 'admin' || ROLE === 'direction'; };
  function cur() {
    var c = Object.assign({}, START);
    for (var k in V) if (V[k].valeur != null && k in START) c[k] = Number(V[k].valeur);
    return c;
  }
  var simRaw = function () { return Object.assign(cur(), S.sim); };
  var base = function () { return M.futur(cur()); };

  /* Indicateurs de l'historique : formules seulement, les chiffres viennent du modèle. */
  var HK = {
    ec: ['Part d’enseignants-chercheurs (%)', 'EC', function (x) { return 100 * x.ec / (x.ec + x.ens); }],
    etr: ['Diplômés en poste à l’étranger (%, promotion de l’année)', 'PosteInt', function (x) { return 100 * x.etr / x.etrRep; }],
    alt: ['Alternants (%)', 'Alt', function (x) { return 100 * (x.fisa + (x.cpro || 0)) / (x.fise + x.fisa); }],
    sal: ['Salaire médian hors primes (€)', null, function (x) { return x.sal; }],
    doct: ['Doctorants encadrés', null, function (x) { return x.doct; }],
    hdr: ['Encadrants habilités (HDR)', null, function (x) { return x.hdr; }],
    par: ['Part d’hommes (%)', null, function (x) { return 100 * x.hommes / (x.fise + x.fisa + x.fc); }]
  };
  var VAL = {
    bac: function (v) { return f(v.bac) + ' / 20'; }, ec: function (v) { return f(v.ec) + ' %'; }, doct: function (v) { return v.doct + ' doctorants, ' + v.hdr + ' HDR'; },
    chaires: function (v) { return v.chaires + ' chaires'; }, intl: function (v) { return f(v.intl) + ' %'; }, dd: function (v) { return f(v.dd) + ' %'; },
    rep: function (v) { return v.rep ? v.rep + ' point(s)' : 'non présent'; }, soc: function (v) { return f(v.soc) + ' % de boursiers, ' + f(v.frais) + ' €'; },
    par: function (v) { return f(v.par, 0) + ' % d’hommes'; }, label: function (v) { return v.label ? v.label + ' point(s)' : 'pas de label'; },
    alt: function (v) { return f(v.alt) + ' %'; }, forums: function (v) { return v.forums + ' entreprises'; }, sal: function (v) { return f(v.sal) + ' €'; },
    etr: function (v) { return f(v.etr) + ' %, moyenne de 3 promotions'; }
  };

  /* ---------- Graphiques ---------- */
  function barre(lo, hi, max, ref) {
    return h('span', { class: 'adm-bar' },
      h('i', { class: 'u', style: { width: (100 * hi / max) + '%' } }),
      h('i', { style: { width: (100 * lo / max) + '%' } }),
      ref != null ? h('em', { style: { left: (100 * ref / max) + '%' } }) : null);
  }
  function crit(s, ref, refNom) {
    var fam = '', out = [];
    D.CRIT.forEach(function (c) {
      var k = c[0], t = c[1], m = c[2], g = c[3], a = s.p[k][0], b = s.p[k][1];
      if (g !== fam) { fam = g; out.push(h('h3', { class: 'adm-fam' }, g)); }
      out.push(h('div', { class: 'adm-cr', 'data-tip': t + ' : ' + rg(a, b) + ' sur ' + m + (ref ? '. ' + refNom + ' : ' + pt(ref.p[k][0]) : '') },
        h('span', null, t), barre(a, b, m, ref ? ref.p[k][0] : null), h('span', { class: 'v' }, rg(a, b) + ' / ' + m), h('span', { class: 's' }, VAL[k](s.v))));
    });
    return out;
  }
  function courbe(pts) {
    var W = 620, HH = 300, l = 44, b = 34, x0 = 50, x1 = 80, n = D.EDITION.ecoles || 174;
    var X = function (t) { return l + (W - l - 14) * (Math.min(x1, Math.max(x0, t)) - x0) / (x1 - x0); };
    var Yy = function (r) { return 12 + (HH - b - 12) * (r - 1) / 114; };
    var d = '';
    for (var t = x0; t <= x1; t += 0.5) d += (d ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Yy(M.rk(t)).toFixed(1);
    return sv('svg', { viewBox: '0 0 ' + W + ' ' + HH, role: 'img', 'aria-label': 'Rang estimé selon la note totale, sur ' + n + ' écoles' },
      [1, 25, 50, 75, 100].map(function (r) { return [sv('line', { x1: l, x2: W - 14, y1: Yy(r), y2: Yy(r), class: 'grille' }), sv('text', { x: l - 8, y: Yy(r) + 4, 'text-anchor': 'end' }, r + 'ᵉ')]; }),
      [50, 55, 60, 65, 70, 75, 80].map(function (t) { return sv('text', { x: X(t), y: HH - 10, 'text-anchor': 'middle' }, String(t)); }),
      sv('path', { d: d, class: 'trait' }),
      pts.map(function (p, i) {
        var cx = X(p[1]), cy = Yy(M.rk(p[1]));
        return sv('g', { 'data-tip': p[0] + ' : ' + pt(p[1]) + ' points, vers la ' + Math.round(M.rk(p[1])) + 'ᵉ place', class: 'pt' },
          sv('circle', { cx: cx, cy: cy, r: 14, class: 'zone' }), sv('circle', { cx: cx, cy: cy, r: 6, class: i ? 'plein' : 'noir' }),
          sv('text', { class: 't', x: cx + (i ? 10 : -10), y: cy + (i ? 22 : -12), 'text-anchor': i ? 'start' : 'end' }, p[0]));
      }));
  }
  function histo(k) {
    var ob = HK[k][1], fn = HK[k][2], ys = M.ANS, v = ys.map(function (y) { return fn(M.H[y]); });
    var W = 760, HH = 320, l = 62, r = 56, mn = Math.min.apply(null, v), mx = Math.max.apply(null, v), pad = (mx - mn) * 0.35 || 1, a = Math.max(0, mn - pad), b = mx + pad;
    var X = function (i) { return l + (W - l - r) * i / (ys.length - 1); }, Yy = function (x) { return 16 + (HH - 54) * (b - x) / (b - a); };
    var lignes = ob ? M.OBS[ob].filter(function (o) { return o[1] > a && o[1] < b; }).map(function (o) { return [o[1], pt(o[0]) + ' pt']; }) : [a + (b - a) * 0.2, a + (b - a) * 0.5, a + (b - a) * 0.8].map(function (x) { return [x, '']; });
    var last = 1e9, L = lignes.filter(function (o) { var y = Yy(o[0]); if (Math.abs(last - y) < 17) return false; last = y; return true; });
    var dd = k === 'sal' ? 0 : 1;
    return sv('svg', { viewBox: '0 0 ' + W + ' ' + HH, role: 'img', 'aria-label': HK[k][0] },
      L.map(function (o) { return [sv('line', { x1: l, x2: W - r, y1: Yy(o[0]), y2: Yy(o[0]), class: 'grille' }), sv('text', { x: l - 8, y: Yy(o[0]) + 4, 'text-anchor': 'end' }, f(o[0], dd)), sv('text', { x: W - r + 8, y: Yy(o[0]) + 4 }, o[1])]; }),
      sv('path', { d: v.map(function (x, i) { return (i ? 'L' : 'M') + X(i) + ' ' + Yy(x); }).join(''), class: 'trait' }),
      v.map(function (x, i) {
        return sv('g', { 'data-tip': 'Campagne ' + ys[i] + ' : ' + f(x, k === 'sal' ? 0 : 2), class: 'pt' },
          sv('circle', { cx: X(i), cy: Yy(x), r: 16, class: 'zone' }), sv('circle', { cx: X(i), cy: Yy(x), r: 5, class: 'plein' }),
          sv('text', { x: X(i), y: HH - 10, 'text-anchor': 'middle' }, String(ys[i])),
          i === 0 || i === v.length - 1 ? sv('text', { class: 't', x: X(i), y: Yy(x) - 14, 'text-anchor': i ? 'end' : 'start', dx: i ? -12 : 10 }, f(x, dd)) : null);
      }));
  }
  function anneau(part, total, titre, sous) {
    var p = total ? part / total : 0, R = 34, C = 2 * Math.PI * R;
    return h('div', { class: 'adm-anneau' },
      sv('svg', { viewBox: '0 0 84 84', 'aria-hidden': 'true' },
        sv('circle', { cx: 42, cy: 42, r: R, class: 'fond' }),
        p > 0 && sv('circle', { cx: 42, cy: 42, r: R, class: 'arc', 'stroke-dasharray': (C * p).toFixed(1) + ' ' + C.toFixed(1), transform: 'rotate(-90 42 42)' })),
      h('div', null, h('b', null, part + ' / ' + total), h('span', null, titre), sous ? h('small', null, sous) : null));
  }

  function etincelle(k) {
    var ys = M.ANS, v = ys.map(function (y) { return M.H[y][k]; });
    if (v.some(function (x) { return x == null; })) return h('small', null, 'Pas d’historique complet.');
    var w = v.concat([cur()[k]]), mn = Math.min.apply(null, w), mx = Math.max.apply(null, w), X = function (i) { return 8 + i * 26; }, Yy = function (x) { return 38 - 28 * (x - mn) / ((mx - mn) || 1); };
    return sv('svg', { viewBox: '0 0 ' + (16 + 26 * (w.length - 1)) + ' 46', class: 'adm-spark', role: 'img', 'aria-label': 'Campagnes ' + ys[0] + ' à ' + M.Y + ', puis la saisie' },
      sv('path', { d: w.map(function (x, i) { return (i ? 'L' : 'M') + X(i) + ' ' + Yy(x); }).join(''), class: 'gris' }),
      w.map(function (x, i) { var d = i === w.length - 1; return sv('g', { 'data-tip': (d ? 'Saisie ' + CAMP : 'Campagne ' + ys[i]) + ' : ' + f(x) }, sv('circle', { cx: X(i), cy: Yy(x), r: 10, class: 'zone' }), sv('circle', { cx: X(i), cy: Yy(x), r: d ? 5 : 3, class: d ? 'plein' : 'gris-p' })); }));
  }
  /* Piste du rang : l'école parmi des écoles notées à l'édition publiée ; son point glisse quand on simule. */
  var LX = function (t) { return 20 + 960 * (Math.min(80, Math.max(40, t)) - 40) / 40; };
  function piste() {
    var vus = {};
    return sv('svg', { class: 'adm-lane', viewBox: '0 0 1000 78', role: 'img', 'aria-label': 'Position parmi des écoles notées en ' + D.EDITION.annee },
      sv('line', { x1: 20, x2: 980, y1: 44, y2: 44, class: 'grille', 'stroke-width': 2 }),
      (D.KN || []).map(function (e) { var j = vus[e[1]] = (vus[e[1]] || 0) + 1, cy = 44 - (j - 1) * 13; return sv('g', { 'data-tip': e[0] + ' : ' + pt(e[1]) + ' points en ' + D.EDITION.annee }, sv('circle', { cx: LX(e[1]), cy: cy, r: 11, class: 'zone' }), sv('circle', { cx: LX(e[1]), cy: cy, r: 5, class: 'gris-p' })); }),
      [40, 50, 60, 70, 80].map(function (t) { return sv('text', { x: LX(t), y: 72, 'text-anchor': 'middle' }, String(t)); }),
      sv('g', { class: 'me', id: 'adm-me' }, sv('circle', { cx: 0, cy: 44, r: 10, class: 'plein-me' }), sv('text', { x: 0, y: 13, 'text-anchor': 'middle' }, D.ecole || 'École')));
  }
  function bougerPiste() { var m = $('adm-me'); if (m) m.style.transform = 'translateX(' + LX(M.futur(simRaw()).lo) + 'px)'; }

  /* ---------- Contrôles de cohérence ---------- */
  function checks(c) {
    var p = M.H[M.Y], pr = M.H[M.Y - 1], o = [], tot = c.fise + c.fisa + c.fc, sans = c.repTot - c.emploi - c.rech - c.etudes;
    var E = function (t) { o.push(['bad', t]); }, W = function (t) { o.push(['w', t]); };
    if (c.hdr > c.eccher) E('Plus d’encadrants habilités que d’enseignants-chercheurs.');
    if (c.hommes > tot) E('Plus d’hommes que d’élèves.');
    if (c.bours > c.fise) E('Plus de boursiers que d’élèves sous statut étudiant.');
    if (c.cpro > c.fise) E('Plus de contrats pro que d’élèves sous statut étudiant.');
    if (c.etr > c.etrRep) E('Plus de diplômés à l’étranger que de réponses.');
    if (c.etrRep > c.emploi) E('Plus de réponses sur le lieu d’emploi que de diplômés en emploi.');
    if (sans < 0) E('La somme des situations dépasse le nombre de répondants de ' + (-sans) + '.');
    if (c.sal < 25000 || c.sal > 70000) E('Salaire médian hors de toute vraisemblance : vérifier les zéros.');
    if (c.bac < 10 || c.bac > 20) E('Moyenne au bac hors de 10 à 20.');
    if (sans > 0.05 * c.repTot) {
      var ps = pr && pr.repTot ? ' En ' + (M.Y - 1) + ' : ' + (pr.repTot - pr.emploi - pr.rech - pr.etudes) + ' sur ' + pr.repTot + '.' : '';
      W(sans + ' répondants sur ' + c.repTot + ' n’ont ni emploi, ni recherche, ni études déclarés (' + f(100 * sans / c.repTot, 0) + ' %).' + ps);
    }
    D.FIELDS.forEach(function (g) { g[1].forEach(function (x) { var k = x[0], ref = p[k] != null ? p[k] : D.FICHE[k]; if (ref > 0 && Math.abs(c[k] - ref) / ref > 0.25) W('Variation de plus de 25 % à justifier. ' + x[1] + ' : ' + f(ref) + ' puis ' + f(c[k]) + '.'); }); });
    return o;
  }
  function blocChecks() {
    var c = checks(cur());
    return h('div', { class: 'adm-note' }, h('b', null, c.length ? c.length + ' point(s) à contrôler' : 'Aucune incohérence détectée'),
      c.map(function (x) { return h('div', { class: x[0] === 'bad' ? 'adm-bad' : '' }, (x[0] === 'bad' ? 'Erreur : ' : 'À justifier : ') + x[1]); }));
  }

  /* ---------- Écrans ---------- */
  var NAV = [['tableau', 'Tableau de bord'], ['saisie', 'Saisie'], ['controle', 'Contrôle'], ['simulation', 'Simulation'], ['solutions', '3 solutions'], ['historique', 'Historique'], ['fiabilite', 'Fiabilité'], ['acces', 'Accès']];
  var STATUTS = { a_envoyer: 'À envoyer', envoye: 'À contrôler', valide: 'Validée', renvoye: 'Renvoyée' };
  var statutDe = function (k) { return (V[k] && V[k].statut) || 'a_envoyer'; };
  function toutesDonnees() { return D.FIELDS.reduce(function (a, g) { return a.concat(g[1]); }, []); }
  function compte() {
    var all = toutesDonnees(), n = { saisi: 0, justifie: 0, a_envoyer: 0, envoye: 0, valide: 0, renvoye: 0, total: all.length };
    all.forEach(function (x) { var r = V[x[0]] || {}; if (r.valeur != null) n.saisi++; if (r.justificatif) n.justifie++; n[statutDe(x[0])]++; });
    return n;
  }

  var PG = {};
  PG.tableau = function () {
    var a = M.pub, b = M.prevu, c = base(), E = D.EDITION, n = compte(), milieu = Math.round((b.rank[0] + b.rank[1]) / 2);
    var change = D.CRIT.filter(function (x) { var k = x[0]; return a.p[k][0] !== b.p[k][0] || a.p[k][1] !== b.p[k][1]; });
    return [
      h('h2', null, 'À méthode constante, l’' + (D.ecole || 'école') + ' serait autour de la ' + milieu + 'ᵉ place en ' + (M.Y + 1)),
      h('p', null, 'La note ' + (M.Y + 1) + ' dépend de données déjà certifiées. La prochaine sur laquelle l’école peut agir est celle de ' + (M.Y + 2) + ', avec la campagne CTI de ' + CAMP + '.'),
      h('div', { class: 'adm-g3 adm-kpis' },
        h('div', { class: 'adm-k' }, h('span', null, 'Édition ' + E.annee + ', publiée'), h('b', { 'data-compte': E.note }, pt(E.note)), h('small', null, 'sur ' + E.max + (E.tranche ? ', tranche officielle ' + E.tranche : '') + '. Rang estimé ' + rr(a.rank))),
        h('div', { class: 'adm-k m' }, h('span', null, 'Édition ' + (M.Y + 1) + ', prévision'), h('b', null, rg(b.lo, b.hi)), h('small', null, 'rang estimé ' + rr(b.rank) + ', si barème et concurrents ne bougent pas')),
        h('div', { class: 'adm-k' }, h('span', null, 'Édition ' + (M.Y + 2) + ', saisie en cours'), h('b', null, rg(c.lo, c.hi)), h('small', null, 'rang estimé ' + rr(c.rank) + ' sans action nouvelle'))),
      h('div', { class: 'adm-anneaux' },
        anneau(n.saisi, n.total, 'données saisies', 'campagne ' + CAMP),
        anneau(n.justifie, n.total, 'avec justificatif'),
        anneau(n.valide, n.total, 'validées par la direction', n.renvoye ? n.renvoye + ' renvoyée(s)' : n.envoye ? n.envoye + ' à contrôler' : '')),
      h('div', { class: 'adm-g2' },
        h('div', null, h('h2', null, 'D’où viennent les points en ' + (M.Y + 1)),
          h('p', { class: 'adm-s' }, 'Plein : acquis. Hachures : possible, la valeur tombe entre deux paliers observés. Trait : note publiée en ' + E.annee + '.'),
          crit(b, a, 'Édition ' + E.annee)),
        h('div', null, h('h2', null, 'Trois points valent une dizaine de places'),
          h('p', { class: 'adm-s' }, 'Rang estimé selon la note, d’après les ' + (E.ecoles || '') + ' écoles de l’édition ' + E.annee + '.'),
          courbe([[String(E.annee), E.note], ['+3 points', E.note + 3]]),
          h('h3', { class: 'adm-fam' }, 'Ce qui change entre ' + E.annee + ' et ' + (M.Y + 1)),
          h('table', { class: 'adm-t' }, h('tbody', null, change.map(function (x) {
            var k = x[0];
            return h('tr', null, h('td', null, x[1], h('br'), h('small', null, VAL[k](a.v) + ', puis ' + VAL[k](b.v))), h('td', { class: 'n' }, rg(a.p[k][0], a.p[k][1]) + ' → ' + rg(b.p[k][0], b.p[k][1])));
          }))),
          h('p', { class: 'adm-note' }, 'Les données hors fichier CTI (bac, chaires, international, réputation, forums) sont gardées à leur dernière valeur connue : cette prévision reste provisoire.')))
    ];
  };

  function enregistrer(k, valeur, justif, msg) {
    msg.textContent = '…';
    return rpc('classements_saisir', { p_campagne: CAMP, p_cle: k, p_valeur: valeur, p_justificatif: justif }).then(function () {
      var r = V[k] || { statut: 'a_envoyer', note: '' };
      if (r.valeur == null || Number(r.valeur) !== valeur) { r.statut = 'a_envoyer'; r.controle_par = null; }
      r.valeur = valeur; r.justificatif = justif; r.saisi_le = new Date().toISOString(); r.saisi_par = session().user.email;
      V[k] = r; msg.textContent = 'Enregistré';
      var c = $('adm-chk'); if (c) { vider(c); c.appendChild(blocChecks()); }
      var b = $('st-' + k); if (b) { vider(b); ajouter(b, celluleStatut(k)); }
      majNav();
    }).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
  }
  PG.saisie = function () {
    var n = compte(), ro = !peutSaisir(), ref = M.H[M.Y];
    var io = h('div', { id: 'adm-io', class: 'adm-note', hidden: true });
    var outils = h('div', { class: 'adm-row' },
      h('button', { type: 'button', class: 'pi pi-telecharger', onclick: exporter }, 'Exporter'),
      peutSaisir() ? h('button', { type: 'button', onclick: function () { importer(io); } }, 'Importer l’ancien simulateur') : null,
      ROLE === 'admin' ? h('button', { type: 'button', onclick: function () { effacer(io); } }, 'Tout effacer') : null);
    var aEnvoyer = toutesDonnees().filter(function (x) { var st = statutDe(x[0]); return st === 'a_envoyer' || st === 'renvoye'; }).map(function (x) { return x[0]; });
    return [
      h('div', { class: 'adm-row adm-sp' }, h('div', null, h('h2', null, 'Données de la campagne ' + CAMP),
        h('p', null, 'Préremplies avec la campagne ' + M.Y + '. ' + n.saisi + ' sur ' + n.total + ' saisies, ' + n.justifie + ' justifiées. Tout est partagé et enregistré dès que vous quittez la case.'),
        ro ? h('p', { class: 'adm-s' }, 'Lecture seule : votre rôle contrôle les données dans l’onglet Contrôle.') : null), outils),
      io, h('div', { id: 'adm-chk' }, blocChecks()),
      peutSaisir() && aEnvoyer.length ? h('p', { class: 'adm-row adm-marge' }, h('button', { type: 'button', class: 'p', onclick: function () { envoyer(aEnvoyer); } }, 'Tout envoyer au contrôle (' + aEnvoyer.length + ')')) : null,
      D.FIELDS.map(function (g) {
        return [h('h3', { class: 'adm-fam' }, g[0]), h('table', { class: 'adm-t adm-stack' },
          h('thead', null, h('tr', null, ['Donnée', 'Item', 'Service', String(M.Y), String(CAMP), 'Justificatif', 'État', ''].map(function (t, i) { return h('th', { class: i === 3 || i === 4 ? 'n' : '' }, t); }))),
          h('tbody', null, g[1].map(function (x) {
            var k = x[0], r = V[k] || {}, msg = h('small', { class: 'adm-msg', role: 'status' });
            var val = h('input', { type: 'number', step: 'any', min: '0', value: cur()[k], 'aria-label': x[1], disabled: ro });
            var jus = h('input', { type: 'text', maxlength: '300', value: r.justificatif || '', placeholder: 'Fichier, date, nom', 'aria-label': 'Justificatif de ' + x[1], disabled: ro });
            var go = function () { if (val.value === '' || !(+val.value >= 0)) { msg.textContent = 'Nombre positif attendu'; return; } enregistrer(k, +val.value, jus.value.trim(), msg); };
            val.addEventListener('change', go); jus.addEventListener('change', go);
            return h('tr', null,
              h('td', { 'data-l': 'Donnée' }, x[1]), h('td', { 'data-l': 'Item' }, h('small', null, x[2])), h('td', { 'data-l': 'Service' }, h('small', null, x[3])),
              h('td', { class: 'n', 'data-l': String(M.Y) }, f(ref[k] != null ? ref[k] : D.FICHE[k])),
              h('td', { class: 'n', 'data-l': String(CAMP) }, val), h('td', { 'data-l': 'Justificatif' }, jus),
              h('td', { 'data-l': 'État', id: 'st-' + k }, celluleStatut(k)),
              h('td', { 'data-l': '' }, msg, r.saisi_par ? h('small', { class: 'adm-par' }, r.saisi_par.split('@')[0] + ', ' + quand(r.saisi_le)) : null));
          })))];
      }),
      h('p', { class: 'adm-note' }, 'Colonne ' + M.Y + ' : fichier certifié CTI, sauf les données hors fichier CTI, reprises de la ' + (D.EDITION.source || 'fiche publique') + '.')
    ];
  };
  function celluleStatut(k) {
    var st = statutDe(k), r = V[k] || {};
    return [h('span', { class: 'adm-statut ' + st }, STATUTS[st]),
      peutSaisir() && (st === 'a_envoyer' || st === 'renvoye') ? [' ', h('button', { type: 'button', class: 'adm-mini', onclick: function () { envoyer([k]); } }, 'Envoyer')] : null,
      st === 'renvoye' && r.note ? h('small', { class: 'adm-bad adm-par' }, r.note) : null];
  }
  function envoyer(cles) {
    return rpc('classements_envoyer', { p_campagne: CAMP, p_cles: cles }).then(recharger).then(dessiner)
      .catch(function (e) { var t = $('adm-tip'); if (t) { t.textContent = 'Échec : ' + e.message; t.style.display = 'block'; t.style.left = '16px'; t.style.top = '16px'; } });
  }
  function majNav() {
    if (!nav) return;
    [].forEach.call(nav.querySelectorAll('a'), function (a) {
      var k = a.getAttribute('href').slice(1), n = k === 'controle' ? compte().envoye : k === 'saisie' ? compte().renvoye : 0;
      var b = a.querySelector('.adm-bdg');
      if (b) b.remove();
      if (n) a.appendChild(h('i', { class: 'adm-bdg' }, String(n)));
    });
  }
  function exporter() {
    var o = { campagne: CAMP, date: new Date().toISOString().slice(0, 10), cur: cur(), valeurs: V };
    var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' })), download: 'classements-campagne-' + CAMP + '.json' });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function importer(io) {
    vider(io).hidden = false;
    var ta = h('textarea', { 'aria-label': 'Contenu exporté de l’ancien simulateur', rows: '6' }), m = h('p', { class: 'adm-bad', role: 'status' });
    ajouter(io, [h('label', null, 'Collez ici l’export de l’ancien simulateur (bouton Exporter, puis Copier).'), ta,
      h('p', { class: 'adm-row' }, h('button', { type: 'button', class: 'p', onclick: function () {
        var o; try { o = JSON.parse(ta.value); } catch (e) { o = null; }
        if (!o || !o.cur) { m.textContent = 'Ce contenu n’est pas un export du simulateur. Rien n’a été modifié.'; return; }
        var c = cur(), lot = Object.keys(START).filter(function (k) { return Number.isFinite(+o.cur[k]) && (+o.cur[k] !== c[k] || (o.pv && o.pv[k])); });
        m.textContent = lot.length + ' donnée(s) à importer…';
        lot.reduce(function (p, k) { return p.then(function () { return rpc('classements_saisir', { p_campagne: CAMP, p_cle: k, p_valeur: +o.cur[k], p_justificatif: String((o.pv && o.pv[k]) || (V[k] && V[k].justificatif) || '').slice(0, 300) }); }); }, Promise.resolve())
          .then(function () { return recharger(); }).then(function () { dessiner(); })
          .catch(function (e) { m.textContent = 'Échec : ' + e.message; });
      } }, 'Importer'), h('button', { type: 'button', onclick: function () { io.hidden = true; } }, 'Annuler')), m]);
  }
  function effacer(io) {
    vider(io).hidden = false;
    ajouter(io, [h('p', null, 'Effacer toute la saisie de la campagne ' + CAMP + ', ses justificatifs et ses contrôles ? Les valeurs de ' + M.Y + ' reviennent. Le journal garde la trace.'),
      h('p', { class: 'adm-row' }, h('button', { type: 'button', onclick: function () { rpc('classements_effacer', { p_campagne: CAMP }).then(recharger).then(dessiner); } }, 'Oui, effacer'),
        h('button', { type: 'button', onclick: function () { io.hidden = true; } }, 'Annuler'))]);
  }

  PG.controle = function () {
    var n = compte(), all = toutesDonnees(), ctrl = peutControler(), c = cur(), ref = M.H[M.Y];
    var q = all.filter(function (x) { return statutDe(x[0]) === 'envoye'; }), reste = all.filter(function (x) { return statutDe(x[0]) !== 'envoye'; });
    var decider = function (k, statut, note, msg) {
      msg.textContent = '…';
      return rpc('classements_controler', { p_campagne: CAMP, p_cle: k, p_statut: statut, p_note: note }).then(recharger).then(dessiner)
        .catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
    };
    var b0 = base();
    return [
      h('h2', null, q.length ? q.length + ' donnée(s) attendent ' + (ctrl ? 'votre décision' : 'la direction') : n.valide === n.total ? 'Toutes les données sont validées' : 'Rien à contrôler pour l’instant'),
      h('p', null, q.length ? (ctrl ? 'Validez ce qui est prouvé, renvoyez le reste avec un mot d’explication.' : 'La direction valide ou renvoie chaque donnée.') : n.valide === n.total ? 'Le jeu de données est prêt.' : 'La saisie n’a rien envoyé.'),
      h('div', { class: 'adm-anneaux' }, anneau(n.valide, n.total, 'validées'), anneau(n.envoye, n.total, 'à contrôler'), anneau(n.renvoye, n.total, 'renvoyées'), anneau(n.a_envoyer, n.total, 'pas encore envoyées')),
      blocChecks(),
      q.map(function (x) {
        var k = x[0], r = V[k] || {}, o = ref[k] != null ? ref[k] : D.FICHE[k], v = c[k], ch = o ? 100 * (v - o) / o : 0;
        var t = Object.assign({}, c); t[k] = o;
        var a = M.futur(t), d = r2(b0.lo - a.lo), dh = r2(b0.hi - a.hi);
        var note = h('input', { type: 'text', maxlength: '300', value: r.note || '', placeholder: 'Remarque si vous renvoyez', 'aria-label': 'Remarque sur ' + x[1], disabled: !ctrl });
        var msg = h('small', { class: 'adm-msg', role: 'status' });
        return h('article', { class: 'adm-ctl' },
          h('div', null, h('h3', null, x[1]),
            h('p', null, h('b', null, f(v)), h('small', null, ' en ' + CAMP + ', contre ' + f(o) + ' en ' + M.Y + (v !== o && o ? ' (' + (ch > 0 ? '+' : '') + f(ch, 0) + ' %)' : ''))),
            h('small', null, x[3] + ', ' + x[2] + '. ', r.justificatif ? 'Preuve : ' + r.justificatif + '. ' : h('span', { class: 'adm-bad' }, 'Aucune preuve indiquée. '),
              v === o ? 'Chiffre inchangé.' : d || dh ? 'Effet sur la note ' + (M.Y + 2) + ' : ' + (d > 0 ? '+' : '') + pt(d) + ' point garanti' + (dh !== d ? ', ' + (dh > 0 ? '+' : '') + pt(dh) + ' au mieux' : '') + '.' : 'Aucun effet sur la note ' + (M.Y + 2) + '.',
              r.saisi_par ? ' Saisi par ' + r.saisi_par.split('@')[0] + ', ' + quand(r.saisi_le) + '.' : '')),
          h('div', null, etincelle(k)),
          ctrl ? h('div', null, note, h('p', { class: 'adm-row' },
            h('button', { type: 'button', class: 'p', onclick: function () { decider(k, 'valide', '', msg); } }, 'Valider'),
            h('button', { type: 'button', onclick: function () {
              if (!note.value.trim()) { note.focus(); note.placeholder = 'Dites d’abord ce qu’il faut corriger'; return; }
              decider(k, 'renvoye', note.value.trim(), msg);
            } }, 'Renvoyer')), msg) : h('div'));
      }),
      h('h3', { class: 'adm-fam' }, 'Les autres données'),
      h('table', { class: 'adm-t adm-stack' },
        h('thead', null, h('tr', null, ['Donnée', 'Valeur ' + CAMP, 'État', ''].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, reste.map(function (x) {
          var k = x[0], r = V[k] || {}, st = statutDe(k), msg = h('small', { class: 'adm-msg', role: 'status' });
          return h('tr', { class: 'st-' + st }, h('td', { 'data-l': 'Donnée' }, x[1]), h('td', { 'data-l': 'Valeur' }, f(c[k])),
            h('td', { 'data-l': 'État' }, h('span', { class: 'adm-statut ' + st }, STATUTS[st]), r.note && st === 'renvoye' ? h('small', { class: 'adm-par' }, r.note) : null,
              r.controle_par ? h('small', { class: 'adm-par' }, r.controle_par.split('@')[0] + ', ' + quand(r.controle_le)) : null),
            h('td', null, ctrl && st === 'valide' ? h('button', { type: 'button', class: 'adm-mini', 'aria-label': 'Rouvrir ' + x[1], onclick: function () { decider(k, 'envoye', '', msg); } }, 'Rouvrir') : null, msg));
        }))),
      h('h2', { class: 'adm-h2' }, 'Journal'),
      JOURNAL.length ? h('table', { class: 'adm-t adm-stack' }, h('tbody', null, JOURNAL.slice(0, 80).map(function (j) {
        var nom = (toutesDonnees().filter(function (x) { return x[0] === j.cle; })[0] || [0, j.cle === '*' ? 'Toute la saisie' : j.cle])[1];
        var quoi = j.action === 'saisie' ? (j.avant == null ? '' : f(j.avant) + ' → ') + (j.apres == null ? '' : f(j.apres)) : j.action === 'envoi' ? 'Envoyée au contrôle' : j.action === 'controle' ? STATUTS[j.statut] || '' : 'Effacement';
        return h('tr', null, h('td', { 'data-l': 'Quand' }, h('small', null, quand(j.quand))), h('td', { 'data-l': 'Qui' }, h('small', null, (j.par || '').split('@')[0])), h('td', { 'data-l': 'Donnée' }, nom), h('td', { 'data-l': 'Action' }, quoi, j.note ? h('small', null, ' « ' + j.note + ' »') : null));
      }))) : h('p', { class: 'adm-s' }, 'Rien pour l’instant.')
    ];
  };

  function live() {
    var a = base(), b = M.futur(simRaw()), d = r2(b.lo - a.lo), n = Object.keys(S.sim).length;
    return h('div', { class: 'adm-row adm-sp' },
      h('div', { class: 'adm-row' }, h('span', { class: 'adm-big' }, rg(b.lo, b.hi)), h('span', null, 'sur ' + D.EDITION.max, h('br'), h('small', null, 'rang estimé ' + rr(b.rank))),
        h('b', { class: d > 0 ? 'adm-ok' : d < 0 ? 'adm-bad' : '' }, (d > 0 ? '+' : '') + pt(d) + ' point' + (Math.abs(d) >= 2 ? 's' : '')),
        h('small', null, n ? n + ' paramètre(s) simulé(s)' : 'aucun paramètre modifié')),
      h('button', { type: 'button', onclick: function () { S.sim = {}; garder(); dessiner(); } }, 'Revenir à la saisie'));
  }
  function indices() {
    var r = simRaw();
    for (var k in LK) {
      var L = D.LEV.filter(function (l) { return l.c === LK[k]; })[0], e = $('h-' + k);
      if (!L || !e) continue;
      var n = M.levels(L, r, 1)[0];
      e.textContent = n && n.set[k] !== undefined && n.set[k] !== r[k] ? 'Palier suivant garanti à ' + f(n.set[k]) + (Array.isArray(L.k) ? ' (avec ' + (k === 'doct' ? n.set.hdr + ' HDR' : n.set.doct + ' doctorants') + ')' : '') + ' : +' + pt(n.gain) : '';
    }
  }
  function majSim() {
    var l = $('adm-live'), c = $('adm-simc');
    if (l) { vider(l); l.appendChild(live()); }
    if (c) { vider(c); ajouter(c, crit(M.futur(simRaw()), base(), 'Avant')); }
    indices(); bougerPiste(); garder();
  }
  PG.simulation = function () {
    var r = simRaw(), nomSc = h('input', { type: 'text', maxlength: '80', placeholder: 'Nom du scénario', 'aria-label': 'Nom du scénario' }), msg = h('small', { class: 'adm-msg', role: 'status' });
    var reglage = function (x) {
      var k = x[0], max = x[3] === 'etrRep' ? cur().etrRep : x[3];
      var num = h('input', { type: 'number', min: '0', step: 'any', value: r[k], 'aria-label': x[1] + ', valeur' });
      var cur2 = h('input', { type: 'range', min: x[2], max: max, step: x[4], value: r[k], 'aria-label': x[1] });
      var go = function (src) {
        if (src.value === '') return;
        var v = Math.max(0, +src.value);
        if (v === cur()[k]) delete S.sim[k]; else S.sim[k] = v;
        (src === num ? cur2 : num).value = v;
        majSim();
      };
      num.addEventListener('input', function () { go(num); }); cur2.addEventListener('input', function () { go(cur2); });
      return h('div', { class: 'adm-sl' }, h('label', null, x[1]), num, cur2, h('span', { class: 'adm-s', id: 'h-' + k }));
    };
    var page = [
      h('div', { class: 'adm-stick' }, h('div', { id: 'adm-live' }, live()), D.KN && D.KN.length ? piste() : null),
      h('div', { class: 'adm-g2' },
        h('div', null, h('h2', null, 'Paramètres de l’édition ' + (M.Y + 2)), h('p', { class: 'adm-s' }, 'Une valeur déplacée ici est une hypothèse : elle ne change pas la saisie.'), D.SLIDERS.map(reglage)),
        h('div', null, h('h2', null, 'Effet sur la note'), h('p', { class: 'adm-s' }, 'Trait : la saisie, avant simulation.'), h('div', { id: 'adm-simc' }, crit(M.futur(r), base(), 'Avant')),
          h('h2', { class: 'adm-h2' }, 'Scénarios partagés'),
          h('p', { class: 'adm-row' }, nomSc, h('button', { type: 'button', class: 'p', onclick: function () {
            if (!nomSc.value.trim()) { msg.textContent = 'Donnez un nom'; return; }
            if (!Object.keys(S.sim).length) { msg.textContent = 'Déplacez d’abord un curseur'; return; }
            rpc('classements_scenario_enregistrer', { p_nom: nomSc.value.trim(), p_contenu: { sim: S.sim, campagne: CAMP } })
              .then(chargerScen).then(dessiner).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
          } }, 'Enregistrer'), msg),
          SCEN.length ? h('ul', { class: 'adm-scen' }, SCEN.map(function (s) {
            var g = M.futur(Object.assign(cur(), (s.contenu && s.contenu.sim) || {})), d = r2(g.lo - base().lo);
            return h('li', null, h('div', null, h('b', null, s.nom), h('small', null, (s.auteur || '').split('@')[0] + ', ' + quand(s.cree_le))),
              h('span', { class: d > 0 ? 'adm-ok' : '' }, (d > 0 ? '+' : '') + pt(d) + ' pt, ' + rr(g.rank)),
              h('span', { class: 'adm-row' }, h('button', { type: 'button', onclick: function () { S.sim = Object.assign({}, (s.contenu && s.contenu.sim) || {}); garder(); dessiner(); } }, 'Ouvrir'),
                s.a_moi || ROLE === 'admin' ? h('button', { type: 'button', 'aria-label': 'Supprimer ' + s.nom, onclick: function () { rpc('classements_scenario_supprimer', { p_id: s.id }).then(chargerScen).then(dessiner); } }, 'Supprimer') : null));
          })) : h('p', { class: 'adm-s' }, 'Aucun scénario enregistré.')))
    ];
    setTimeout(function () { indices(); bougerPiste(); }, 0);
    return page;
  };

  function sols() { var r = cur(); return [M.optimise(r, S.cfg, 0, 0, true), M.optimise(r, S.cfg, S.b2, 12), M.optimise(r, S.cfg, S.b3, 36)]; }
  function solOut() {
    var c = base(), A = sols(), noms = { doct: 'Doctorants', hdr: 'HDR', rep: 'Points', label: 'Points', cpro: 'Contrats pro' };
    return [
      h('h2', null, 'Trois façons de gagner des places en ' + (M.Y + 2)),
      h('p', null, 'Point de départ : ' + rg(c.lo, c.hi) + ' points, rang estimé ' + rr(c.rank) + '. Un gain se compte sur la note garantie : un palier déjà atteint par une école notée.'),
      h('div', { class: 'adm-g3' }, A.map(function (o, i) {
        return h('article', { class: 'adm-sol' }, h('h3', null, ['Fiabiliser ce qui existe', 'Gagner en 12 mois', 'Construire en 3 ans'][i]),
          h('small', null, ['Recompter et prouver, un palier par critère. Le gain n’existe que si la vraie donnée est meilleure.', 'Un palier par levier, réalisable d’ici un an.', 'Jusqu’à deux paliers par levier.'][i]),
          h('div', null, h('span', { class: 'adm-big' }, '+' + pt(o.g) + ' point' + (o.g >= 2 ? 's' : '')), h('br'), rg(o.sc.lo, o.sc.hi) + ' sur ' + D.EDITION.max + ', rang estimé ' + rr(o.sc.rank)),
          h('ul', null, o.a.length ? o.a.map(function (x) {
            var L = D.LEV.filter(function (l) { return l.id === x.id; })[0];
            return h('li', null, h('b', null, '+' + pt(x.gain) + ' '), L.t, h('br'), h('small', null, Object.keys(x.set).map(function (k) { return (noms[k] || 'Valeur') + ' : ' + f(cur()[k]) + ' → ' + f(x.set[k]); }).join(', ') + '. ' + L.how + ' Pilote : ' + L.who + '.'));
          }) : h('li', null, 'Aucun levier retenu avec ces réglages.')),
          h('button', { type: 'button', class: i === 1 ? 'p' : '', onclick: function () { S.sim = {}; o.a.forEach(function (a) { Object.assign(S.sim, a.set); }); garder(); location.hash = 'simulation'; } }, 'Ouvrir dans le simulateur'));
      })),
      h('h2', { class: 'adm-h2' }, 'Comparer les notes garanties'),
      [['Sans action', c]].concat(A.map(function (o, i) { return [['Fiabiliser', '12 mois', '3 ans'][i], o.sc]; })).map(function (x) {
        return h('div', { class: 'adm-cr', 'data-tip': x[0] + ' : ' + rg(x[1].lo, x[1].hi) + ' points' }, h('span', null, x[0]), barre(x[1].lo, x[1].hi, D.EDITION.max), h('span', { class: 'v' }, pt(x[1].lo)));
      })
    ];
  }
  PG.solutions = function () {
    var out = h('div', { id: 'adm-sout' }, solOut());
    var maj = function () { vider(out); ajouter(out, solOut()); garder(); };
    var champ = function (id, lab) {
      var i = h('input', { type: 'number', min: '0', max: '100', value: S[id], 'aria-label': lab });
      i.addEventListener('change', function () { S[id] = Math.min(100, Math.max(0, +i.value || 0)); maj(); });
      return h('label', { class: 'adm-row' }, lab + ' ', i);
    };
    return [out,
      h('h2', { class: 'adm-h2' }, 'Réglages de l’algorithme'),
      h('p', null, 'Il cherche la combinaison qui rapporte le plus de points sans dépasser l’effort disponible. Efforts (1 facile, 5 difficile) et délais : des hypothèses à corriger par l’école.'),
      h('div', { class: 'adm-row' }, champ('b2', 'Effort sur 12 mois'), champ('b3', 'Effort sur 3 ans')),
      h('table', { class: 'adm-t adm-stack' }, h('thead', null, h('tr', null, ['Levier', 'Inclure', 'Effort par palier', 'Délai (mois)', 'Paliers max.'].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, D.LEV.map(function (L) {
          var c = S.cfg[L.id], on = h('input', { type: 'checkbox', checked: !!c.on, 'aria-label': 'Inclure ' + L.t });
          on.addEventListener('change', function () { c.on = on.checked ? 1 : 0; maj(); });
          return h('tr', null, h('td', { 'data-l': 'Levier' }, L.t), h('td', { 'data-l': 'Inclure' }, on), ['e', 'd', 'n'].map(function (k, i) {
            var x = h('input', { type: 'number', min: '1', max: String([5, 60, 4][i]), value: c[k], 'aria-label': ['Effort', 'Délai', 'Paliers'][i] + ', ' + L.t });
            x.addEventListener('change', function () { c[k] = Math.max(1, +x.value || 1); maj(); });
            return h('td', { 'data-l': ['Effort', 'Délai', 'Paliers'][i] }, x);
          }));
        }))),
      D.TEXTES && D.TEXTES.solutions ? h('p', { class: 'adm-note' }, D.TEXTES.solutions) : null];
  };

  PG.historique = function () {
    var sel = h('select', { 'aria-label': 'Indicateur' }, Object.keys(HK).map(function (k) { return h('option', { value: k, selected: k === S.hk }, HK[k][0]); }));
    sel.addEventListener('change', function () { S.hk = sel.value; garder(); dessiner(); });
    var ys = M.ANS;
    return [
      h('h2', null, ys.length + ' campagnes certifiées, ' + ys[0] + ' à ' + M.Y),
      h('p', null, 'Les notes publiées ne se comparent pas d’une année à l’autre : la méthode change. On compare donc les données, placées sur les paliers de ' + D.EDITION.annee + '.'),
      h('label', { class: 'adm-row adm-marge' }, 'Indicateur ', sel),
      h('div', { class: 'adm-scroll' }, h('div', { class: 'adm-min' }, histo(S.hk))),
      h('p', { class: 'adm-s' }, HK[S.hk][1] ? 'À droite, les points obtenus à partir de ce niveau.' : 'Pas de palier simple pour cet indicateur.'),
      h('div', { class: 'adm-scroll' }, h('table', { class: 'adm-t' },
        h('thead', null, h('tr', null, h('th', null, 'Indicateur'), ys.map(function (y) { return h('th', { class: 'n' }, String(y)); }))),
        h('tbody', null, Object.keys(HK).map(function (k) { return h('tr', null, h('td', null, HK[k][0]), ys.map(function (y) { return h('td', { class: 'n' }, f(HK[k][2](M.H[y]), k === 'sal' ? 0 : 1)); })); }),
          h('tr', null, h('td', null, 'Boursiers'), ys.map(function (y) { return h('td', { class: 'n' }, M.H[y].bours ? f(M.H[y].bours) : '–'); }))))),
      D.TEXTES && D.TEXTES.historique ? h('p', { class: 'adm-note' }, D.TEXTES.historique) : null];
  };

  PG.fiabilite = function () {
    var hh = M.H[M.Y - 1], a = M.pub, F = D.FIAB || {};
    var RE = {
      ec: function () { return f(a.v.ec) + ' %'; }, alt: function () { return f(a.v.alt) + ' %'; }, soc: function () { return f(a.v.soc) + ' %'; }, par: function () { return f(a.v.par, 0) + ' %'; },
      doct: function () { return String(hh.doct); }, hdr: function () { return String(hh.hdr); }, etr: function () { return f(a.v.etr) + ' %'; },
      theses: function () { return f(100 * hh.theses / hh.repTot) + ' %'; }, m2: function () { return f(100 * hh.m2 / hh.m2Rep) + ' %'; }, ratio: function () { return f((hh.fise + hh.fisa) / (hh.ens + hh.ec)); }
    };
    var T = (F.T || []).filter(function (x) { return RE[x[0]]; });
    return [
      h('h2', null, T.length + ' chiffres publiés retrouvés à partir des fichiers certifiés'),
      h('p', null, 'L’édition ' + D.EDITION.annee + ' utilise la campagne CTI ' + (M.Y - 1) + '. L’édition ' + (M.Y + 1) + ' devrait donc utiliser la campagne ' + M.Y + '.'),
      h('table', { class: 'adm-t' }, h('thead', null, h('tr', null, h('th', null, 'Indicateur'), h('th', { class: 'n' }, 'Publié'), h('th', { class: 'n' }, 'Recalculé'), h('th'))),
        h('tbody', null, T.map(function (x) { var y = RE[x[0]](), ok = x[2] === y; return h('tr', null, h('td', null, x[1]), h('td', { class: 'n' }, x[2]), h('td', { class: 'n' }, y), h('td', { class: ok ? 'adm-ok' : 'adm-bad' }, ok ? 'identique' : 'écart')); }))),
      D.TEXTES && D.TEXTES.fiabilite ? h('p', { class: 'adm-note' }, D.TEXTES.fiabilite) : null,
      F.AN && F.AN.length ? [h('h2', { class: 'adm-h2' }, 'À vérifier avec l’école avant toute conclusion'),
        h('p', null, 'Incohérences lues dans les fichiers certifiés. Ce sont des questions, pas des fautes établies.'),
        h('table', { class: 'adm-t adm-stack' }, h('thead', null, h('tr', null, ['Campagne', 'Pages imprimées', 'Constat', 'Effet possible'].map(function (t) { return h('th', null, t); }))),
          h('tbody', null, F.AN.map(function (r) { return h('tr', null, r.map(function (x, i) { return h('td', { 'data-l': ['Campagne', 'Pages', 'Constat', 'Effet'][i] }, x); })); })))] : null,
      F.limites ? [h('h2', { class: 'adm-h2' }, 'Ce que l’outil ne sait pas'), h('ul', null, F.limites.map(function (x) { return h('li', null, x); }))] : null,
      F.sources ? h('p', null, 'Sources : ', F.sources.map(function (s, i) { return [i ? ', ' : '', h('a', { href: s[1], rel: 'noopener', target: '_blank' }, s[0])]; }), '.') : null];
  };

  /* Autres classements, notés par familles (L’Usine Nouvelle, Le Figaro, autre). Notes partagées : cle fam-<classement>-<n>. */
  function famPage(k) {
    var F = k === 'autre' ? { t: 'Autre classement', n: 'Décrivez n’importe quel classement noté par familles : nom, coefficient, note maximale. Le calcul reste dans ce navigateur.', mode: 'avg', rows: [], src: [], ind: [] } : D.FAM[k];
    var sum = F.mode === 'sum';
    var lignes = function () {
      return k === 'autre' ? S.autre : F.rows.map(function (r, i) { var v = V['fam-' + k + '-' + i]; return { n: r[0], c: sum ? 1 : r[1], m: r[2], x: v && v.valeur != null ? Number(v.valeur) : null }; });
    };
    var sortie = h('div'), prio = h('div');
    var calc = function () {
      var R = lignes(), w = R.reduce(function (s, r) { return s + r.c; }, 0) || 1, plein = R.length && R.every(function (r) { return r.x != null; }), mx = sum ? 100 : 20;
      var sur20 = function (r) { return sum ? r.x : 20 * r.x / r.m * r.c / w; }, tot = plein ? R.reduce(function (s, r) { return s + sur20(r); }, 0) : null;
      vider(sortie); vider(prio);
      ajouter(sortie, [h('h3', null, 'Note globale'), plein ? h('p', { class: 'adm-big' }, f(tot, 1) + ' ', h('small', null, 'sur ' + mx)) : h('p', null, 'Entrez les notes par famille publiées par le classement pour obtenir la note globale et les trois priorités.'),
        h('h3', { class: 'adm-fam' }, 'Ce que rapporte un point de plus'),
        R.map(function (r) { var g = sum ? 1 : 20 / r.m * r.c / w; return h('div', { class: 'adm-cr', 'data-tip': r.n + ' : +' + f(g) + ' sur la note globale' }, h('span', null, r.n), h('span', { class: 'adm-bar' }, h('i', { style: { width: Math.min(100, 100 * g) + '%' } })), h('span', { class: 'v' }, '+' + f(g))); })]);
      if (plein) {
        var pr = R.map(function (r) { return { n: r.n, g: sum ? r.m - r.x : 20 * (1 - r.x / r.m) * r.c / w }; }).sort(function (a, b) { return b.g - a.g; }).slice(0, 3);
        ajouter(prio, [h('h2', { class: 'adm-h2' }, 'Trois priorités'), h('div', { class: 'adm-g3' }, pr.map(function (r) { return h('div', { class: 'adm-sol' }, h('h3', null, r.n), h('span', { class: 'adm-big' }, f(r.g, 1)), h('small', null, 'points de note globale encore à prendre dans cette famille')); }))]);
      }
    };
    var R = lignes(), hc = M.H[M.Y];
    var own = {
      'Emploi en moins de deux mois': function () { var x = M.H[M.Y]; return x.m2 ? f(100 * x.m2 / x.m2Rep, 1) + ' %' : '–'; }, 'Salaire de sortie': function () { return f(hc.sal) + ' € hors primes'; },
      'Diplômés poursuivant en thèse': function () { return f(100 * hc.theses / hc.repTot, 1) + ' %'; }, 'Cours assurés par des enseignants-chercheurs': function () { return 'à demander'; },
      'Apprentis': function () { return f(100 * hc.fisa / (hc.fise + hc.fisa), 1) + ' %'; }, 'Femmes diplômées': function () { return 'à extraire'; }, 'Doubles diplômes': function () { return 'fichier CDEFI'; },
      'Encadrants habilités (HDR)': function () { return String(hc.hdr); }, 'Élèves par enseignant': function () { return f((hc.fise + hc.fisa) / (hc.ens + hc.ec), 1); }
    };
    var corps = h('tbody', null, R.map(function (r, i) {
      var x = h('input', { type: 'number', step: 'any', min: '0', max: String(r.m), value: r.x == null ? '' : r.x, placeholder: 'sur ' + r.m, 'aria-label': 'Note obtenue, ' + r.n, disabled: k !== 'autre' && !peutSaisir() });
      var msg = h('small', { class: 'adm-msg', role: 'status' });
      x.addEventListener('change', function () {
        var v = x.value === '' ? null : Math.min(r.m, Math.max(0, +x.value));
        if (k === 'autre') { S.autre[i].x = v; garder(); calc(); return; }
        msg.textContent = '…';
        rpc('classements_saisir', { p_campagne: CAMP, p_cle: 'fam-' + k + '-' + i, p_valeur: v, p_justificatif: '' }).then(function () {
          V['fam-' + k + '-' + i] = Object.assign(V['fam-' + k + '-' + i] || {}, { valeur: v }); msg.textContent = 'Enregistré'; calc();
        }).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
      });
      var cells = [h('td', { 'data-l': 'Famille' }, r.n), h('td', { 'data-l': sum ? 'Maximum' : 'Coefficient' }, String(sum ? r.m : r.c))];
      if (k === 'autre') {
        var champ = function (q, lab, type) {
          var c = h('input', { type: type, value: r[q], 'aria-label': lab });
          c.addEventListener('change', function () { S.autre[i][q] = type === 'text' ? c.value : Math.max(0, +c.value || 0) || (q === 'm' ? 20 : 0); garder(); calc(); });
          return c;
        };
        cells = [h('td', { 'data-l': 'Famille' }, champ('n', 'Nom de la famille', 'text')), h('td', { 'data-l': 'Coefficient' }, champ('c', 'Coefficient', 'number')), h('td', { 'data-l': 'Note max.' }, champ('m', 'Note maximale', 'number'))];
      }
      return h('tr', null, cells, h('td', { 'data-l': 'Note' }, x, msg),
        k === 'autre' ? h('td', null, h('button', { type: 'button', onclick: function () { S.autre.splice(i, 1); garder(); dessiner(); } }, 'Retirer')) : null);
    }));
    calc();
    return h('section', null, h('h2', null, F.t + ' : ' + (k === 'autre' ? 'à décrire' : 'calcul par famille seulement')), h('p', null, F.n),
      F.rang ? h('p', null, h('b', null, 'Position connue : '), F.rang + '.') : null,
      h('div', { class: 'adm-g2' },
        h('div', null, h('h3', null, 'Notes de l’école par famille'),
          h('table', { class: 'adm-t adm-stack' }, h('thead', null, h('tr', null, h('th', null, 'Famille'), h('th', null, sum ? 'Maximum' : 'Coefficient'), k === 'autre' ? h('th', null, 'Note max.') : null, h('th', null, 'Note obtenue'), k === 'autre' ? h('th') : null)), corps),
          k === 'autre' ? h('p', null, h('button', { type: 'button', onclick: function () { S.autre.push({ n: 'Nouvelle famille', c: 1, m: 20, x: null }); garder(); dessiner(); } }, 'Ajouter une famille')) : null),
        sortie),
      prio,
      F.ind && F.ind.length ? [h('h2', { class: 'adm-h2' }, 'Indicateurs cités et donnée disponible'),
        h('table', { class: 'adm-t' }, h('thead', null, h('tr', null, h('th', null, 'Indicateur'), h('th', { class: 'n' }, 'Campagne ' + M.Y))),
          h('tbody', null, F.ind.map(function (t) { return h('tr', null, h('td', null, t), h('td', { class: 'n' }, own[t] ? own[t]() : '–')); }))),
        h('p', { class: 'adm-note' }, 'Définitions exactes non vérifiées pour ce classement. Pour calculer indicateur par indicateur, il faut le questionnaire et le détail des notes que la rédaction envoie à l’école.')] : null,
      F.src && F.src.length ? h('p', null, 'Sources : ', F.src.map(function (s, i) { return [i ? ', ' : '', h('a', { href: s[1], rel: 'noopener', target: '_blank' }, s[0])]; }), '.') : null);
  }

  /* Accès (admin) : qui voit quoi, et le modèle. */
  var ACCES = [];
  PG.acces = function () {
    if (ROLE !== 'admin') return [h('p', null, 'Réservé à l’administrateur.')];
    var email = h('input', { type: 'email', placeholder: 'adresse@exemple.fr', 'aria-label': 'Adresse du compte', autocomplete: 'off' });
    var role = h('select', { 'aria-label': 'Rôle' }, h('option', { value: 'direction' }, 'Direction : contrôle et simule'), h('option', { value: 'saisie' }, 'Saisie : remplit les données'), h('option', { value: 'admin' }, 'Administrateur : tout'));
    var msg = h('p', { class: 'adm-msg', role: 'status' });
    var REP = { compte_inconnu: 'Aucun compte à cette adresse : la personne doit d’abord se connecter une fois sur Mon profil.', dernier_admin: 'Il faut garder au moins un administrateur.' };
    var ta = h('textarea', { rows: '4', 'aria-label': 'Modèle au format JSON', placeholder: '{ "H": … }' }), mm = h('p', { class: 'adm-msg', role: 'status' });
    return [
      h('h2', null, 'Qui a accès'),
      h('p', null, 'Trois rôles. La personne crée d’abord son compte sur Mon profil, puis vous lui donnez un rôle ici.'),
      h('table', { class: 'adm-t adm-stack' }, h('tbody', null, ACCES.map(function (a) {
        return h('tr', null, h('td', { 'data-l': 'Compte' }, a.email), h('td', { 'data-l': 'Rôle' }, h('span', { class: 'adm-role ' + a.role }, { admin: 'Administrateur', saisie: 'Saisie', direction: 'Direction' }[a.role])),
          h('td', { 'data-l': 'Depuis' }, h('small', null, quand(a.cree_le))),
          h('td', null, h('button', { type: 'button', onclick: function () {
            rpc('admin_acces_retirer', { p_user: a.user_id }).then(function (r) { if (r !== 'ok') { msg.textContent = REP[r] || r; return; } return chargerAcces().then(dessiner); });
          } }, 'Retirer')));
      }))),
      h('div', { class: 'adm-row adm-marge' }, email, role, h('button', { type: 'button', class: 'p', onclick: function () {
        msg.textContent = '…';
        rpc('admin_acces_donner', { p_email: email.value, p_role: role.value }).then(function (r) {
          if (r !== 'ok') { msg.textContent = REP[r] || r; return; }
          return chargerAcces().then(dessiner);
        }).catch(function (e) { msg.textContent = 'Échec : ' + e.message; });
      } }, 'Donner l’accès')), msg,
      h('h2', { class: 'adm-h2' }, 'Modèle des classements'),
      h('p', null, 'Données certifiées, barèmes reconstitués et leviers. Ils ne sont que dans Supabase, jamais dans le code du site.' + (D.maj_le ? ' Mis à jour le ' + quand(D.maj_le) + '.' : '')),
      h('p', { class: 'adm-row' }, h('button', { type: 'button', onclick: function () {
        var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(D.brut)], { type: 'application/json' })), download: 'modele-classements.json' });
        document.body.appendChild(a); a.click(); a.remove();
      } }, 'Télécharger le modèle')),
      h('details', null, h('summary', null, 'Remplacer le modèle'), ta, h('p', { class: 'adm-row' }, h('button', { type: 'button', onclick: function () {
        var o; try { o = JSON.parse(ta.value); } catch (e) { o = null; }
        if (!o || !o.H) { mm.textContent = 'JSON non reconnu : rien n’a été modifié.'; return; }
        rpc('classements_modele_ecrire', { p_donnees: o }).then(function () { mm.textContent = 'Modèle remplacé.'; return demarrer(); }).catch(function (e) { mm.textContent = 'Échec : ' + e.message; });
      } }, 'Remplacer')), mm)];
  };

  /* ---------- Dessin ---------- */
  var app, nav, choix;
  function page() {
    var x = location.hash.slice(1);
    var ok = NAV.some(function (n) { return n[0] === x; }) && Object.prototype.hasOwnProperty.call(PG, x);
    return ok && (x !== 'acces' || ROLE === 'admin') ? x : 'tableau';
  }
  function dessiner() {
    var p = page(), etu = S.rk === 'etu', y = window.scrollY;
    choix.value = S.rk;
    nav.hidden = !etu;
    vider(nav);
    NAV.forEach(function (n) { if (n[0] === 'acces' && ROLE !== 'admin') return; nav.appendChild(h('a', { href: '#' + n[0], 'aria-current': n[0] === p ? 'page' : null }, n[1])); });
    majNav();
    vider(app);
    var ecran;
    switch (p) {
      case 'saisie': ecran = PG.saisie; break;
      case 'controle': ecran = PG.controle; break;
      case 'simulation': ecran = PG.simulation; break;
      case 'solutions': ecran = PG.solutions; break;
      case 'historique': ecran = PG.historique; break;
      case 'fiabilite': ecran = PG.fiabilite; break;
      case 'acces': ecran = PG.acces; break;
      default: ecran = PG.tableau;
    }
    ajouter(app, etu ? [h('section', null, ecran())] : [famPage(S.rk === 'autre' || (D.FAM && Object.prototype.hasOwnProperty.call(D.FAM, S.rk)) ? S.rk : 'autre')]);
    garder();
    window.scrollTo(0, y);
  }
  function recharger() {
    return Promise.all([
      rpc('classements_valeurs_lire', { p_campagne: CAMP }).then(function (l) { V = {}; (l || []).forEach(function (r) { V[r.cle] = r; }); }),
      rpc('classements_journal_lire', { p_campagne: CAMP }).then(function (l) { JOURNAL = l || []; })
    ]);
  }
  function chargerScen() { return rpc('classements_scenarios_lire', {}).then(function (l) { SCEN = l || []; }); }
  function chargerAcces() { return ROLE === 'admin' ? rpc('admin_acces_liste', {}).then(function (l) { ACCES = l || []; }) : Promise.resolve(); }

  function message(titre, texte, lien) {
    vider(racine);
    ajouter(racine, [h('div', { class: 'adm-vide' }, h('h1', null, titre), h('p', null, texte), lien ? h('p', null, h('a', { class: 'btn', href: lien[1] }, lien[0])) : null)]);
  }
  function demarrer() {
    return rpc('classements_modele_lire', {}).then(function (m) {
      if (!m || !m.donnees || !m.donnees.H) { message('Modèle absent', ROLE === 'admin' ? 'Collez le fichier privé des données dans Supabase (SQL Editor), puis rechargez la page.' : 'L’administrateur doit encore charger les données.'); return; }
      D = m.donnees; D.brut = m.donnees; D.maj_le = m.maj_le;
      D.CRIT.forEach(function (c) { MAX[c[0]] = c[2]; });
      M = Moteur(D); CAMP = M.Y + 1;
      START = Object.assign({}, M.full(M.Y));
      charger();
      return Promise.all([recharger(), chargerScen(), chargerAcces()]).then(construire);
    });
  }
  function construire() {
    vider(racine);
    choix = h('select', { 'aria-label': 'Classement' }, h('option', { value: 'etu' }, 'L’Étudiant'),
      Object.keys(D.FAM || {}).map(function (k) { return h('option', { value: k }, D.FAM[k].t); }), h('option', { value: 'autre' }, 'Autre classement'));
    choix.addEventListener('change', function () { S.rk = choix.value; dessiner(); });
    nav = h('nav', { class: 'adm-nav', 'aria-label': 'Écrans' });
    app = h('div', { class: 'adm-app' });
    var nom = { admin: 'Administrateur', saisie: 'Saisie', direction: 'Direction' }[ROLE];
    ajouter(racine, [
      h('header', { class: 'adm-tete' },
        h('div', { class: 'adm-row adm-sp' }, h('div', null, h('p', { class: 'adm-sur' }, 'Administration · ', h('span', { class: 'adm-role ' + ROLE }, nom)), h('h1', null, 'Classements ' + (D.ecole || ''))),
          h('div', { class: 'adm-row' }, ROLE === 'admin' ? h('a', { class: 'btn', href: '/administration/questions/' }, 'Réponses des élèves') : null,
            SALLES ? h('a', { class: 'btn', href: '/administration/salles/' }, 'Demandes de salle') : null,
            h('label', { class: 'adm-row adm-s' }, 'Classement ', choix))), nav),
      app, h('div', { id: 'adm-tip', role: 'status' })]);
    dessiner();
    var haut = function () { var t = document.querySelector('header.top'); if (t) racine.style.setProperty('--adm-haut', Math.max(0, t.getBoundingClientRect().bottom > 0 ? t.offsetHeight - (document.documentElement.classList.contains('en-appli') ? 0 : 38) : 0) + 'px'); };
    haut(); window.addEventListener('resize', haut);
  }

  window.addEventListener('hashchange', function () { if (M) { dessiner(); window.scrollTo(0, 0); } });
  document.addEventListener('pointermove', function (e) {
    var t = $('adm-tip'); if (!t) return;
    var g = e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!g || !racine.contains(g)) { t.style.display = 'none'; return; }
    t.textContent = g.getAttribute('data-tip'); t.style.display = 'block';
    t.style.left = Math.min(window.innerWidth - 270, e.clientX + 14) + 'px'; t.style.top = (e.clientY + 16) + 'px';
  });

  if (!session()) { message('Administration', 'Connectez-vous avec le compte qui a reçu un accès.', ['Se connecter', '/mon-profil/']); return; }
  message('Administration', 'Chargement…');
  rpc('admin_role', {}).then(function (r) {
    ROLE = r || null;
    try { window.localStorage.setItem('impact-admin-role', JSON.stringify({ u: session().user.id, r: ROLE, t: Date.now() })); } catch (e) { /* rien */ }
    if (!ROLE) { message('Accès réservé', 'Ce compte n’a pas d’accès à l’administration. Demandez-le à Impact ESTP.'); return; }
    // Gestionnaire des salles seulement (SQL 55) : son seul outil est la page des salles.
    if (ROLE === 'salles') { window.location.replace('/administration/salles/'); return; }
    return rpc('admin_salles_campus', {}).then(function (c) { SALLES = !!(c && c.length); }, function () { SALLES = false; }).then(demarrer);
  }).catch(function (e) { message('Administration', 'Impossible de charger : ' + e.message); });
})();
