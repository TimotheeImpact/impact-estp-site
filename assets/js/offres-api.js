/* Page Stages : offres envoyées par les entreprises via l'API (supabase/17-api-offres.sql, fonction « offres »)
   et mesure des vues et des clics par entreprise (table offres_stats), pour prouver un coût par candidature.
   Les offres arrivent après le chargement : site.js remet ses filtres à jour sur l'évènement « impact:offres ».
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var cfgEl = document.getElementById('offres-api-config');
  var liste = document.getElementById('offres-liste');
  if (!cfgEl || !liste) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var T = cfg.textes || {};
  var types = T.types || {};
  var langue = (document.documentElement.lang || 'fr').slice(0, 2);
  var entetes = { apikey: cfg.cle, Authorization: 'Bearer ' + cfg.cle };

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte) n.textContent = texte;
    return n;
  };
  var svg = function (vb, chemins) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', vb); s.setAttribute('width', '15'); s.setAttribute('height', '15'); s.setAttribute('aria-hidden', 'true');
    chemins.forEach(function (c) {
      var p = document.createElementNS(ns, c.t);
      Object.keys(c.a).forEach(function (k) { p.setAttribute(k, c.a[k]); });
      s.appendChild(p);
    });
    return s;
  };
  // Lien suivi : l'entreprise voit dans ses statistiques que le candidat vient d'Impact.
  var lienSuivi = function (href) {
    try {
      var u = new URL(href);
      if (u.protocol !== 'https:' || /jobteaser/i.test(u.hostname)) return href;
      if (!u.searchParams.has('utm_source')) {
        u.searchParams.set('utm_source', 'impactestp');
        u.searchParams.set('utm_medium', 'referral');
        u.searchParams.set('utm_campaign', 'offres');
      }
      return u.toString();
    } catch (e) { return href; }
  };

  var carte = function (o) {
    var fiche = (cfg.entreprises || {})[o.entreprise_id];
    var nom = (fiche && fiche.nom) || o.entreprise || o.entreprise_id;
    var cle = o.type === 'alternance' ? 'alternance' : (o.type === 'stage' ? 'stage' : 'emploi');
    var a = el('article', 'job job-impact job-api');
    a.id = 'offre-api-' + o.id;
    a.setAttribute('data-type', cle);
    a.setAttribute('data-zone', o.zone || '');
    a.setAttribute('data-region', String(o.region || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    a.setAttribute('data-ent', o.entreprise_id);
    a.setAttribute('data-duree', o.duree || '');
    a.setAttribute('data-date', String(o.cree_le || '').slice(0, 10));
    a.setAttribute('data-offre', 'api:' + o.ref);

    var plaque = el('span', 'plate job-plate' + (fiche && fiche.logo ? '' : ' plate-text'));
    if (fiche && fiche.logo) {
      var img = document.createElement('img');
      img.src = cfg.logos + fiche.logo; img.alt = nom; img.loading = 'lazy';
      plaque.appendChild(img);
    } else plaque.textContent = nom;
    a.appendChild(plaque);

    var main = el('div', 'job-main');
    main.appendChild(el('h3', '', (langue !== 'fr' && o.titre_en) ? o.titre_en : o.titre));
    var co = el('p', 'job-co');
    if (fiche) { var l = el('a', '', nom); l.href = cfg.fiches + o.entreprise_id + '/'; co.appendChild(l); } else co.appendChild(el('span', '', nom));
    if (o.lieu) {
      var lieu = el('span', 'job-lieu');
      lieu.appendChild(svg('0 0 24 24', [
        { t: 'path', a: { d: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' } },
        { t: 'circle', a: { cx: '12', cy: '10', r: '2.3', fill: 'currentColor' } }]));
      lieu.appendChild(document.createTextNode(o.lieu));
      co.appendChild(lieu);
    }
    main.appendChild(co);
    if (o.description) {
      var d = o.description.length > 320 ? o.description.slice(0, 317).replace(/\s+\S*$/, '') + '…' : o.description;
      main.appendChild(el('p', 'job-desc', d));
    }
    var tags = el('p', 'job-tags');
    tags.appendChild(el('span', 'tag tag-impact', T.badge || ''));
    tags.appendChild(el('span', 'tag', o.type === 'vie' ? 'VIE' : (types[cle] || cle)));
    if (o.duree) tags.appendChild(el('span', 'tag tag-gris', o.duree));
    if (o.debut) tags.appendChild(el('span', 'tag tag-gris tag-debut', (T.debut || '') + ' ' + o.debut));
    main.appendChild(tags);
    a.appendChild(main);

    var go = el('div', 'job-go');
    if (o.lien) {
      var b = el('a', 'btn btn-ext', T.voir || '');
      b.href = lienSuivi(o.lien); b.rel = 'noopener';
      b.appendChild(svg('0 0 24 24', [{ t: 'path', a: { d: 'M8 16 16 8M9.5 8H16v6.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } }]));
      go.appendChild(b);
    } else {
      // Pas de lien chez l'entreprise : candidature par le formulaire de contact d'Impact, qui la transmet.
      var c = el('a', 'btn primary', T.postuler || '');
      c.href = cfg.contact + '?objet=Stage&offre=' + encodeURIComponent(((langue !== 'fr' && o.titre_en) ? o.titre_en : o.titre) + ' · ' + nom);
      go.appendChild(c);
    }
    a.appendChild(go);
    return a;
  };

  // ---------- Mesure : vues (offre visible à l'écran) et clics, une fois par offre et par visite ----------
  var dejaCompte = {};
  try { dejaCompte = JSON.parse(window.sessionStorage.getItem('impact-offres-vues') || '{}') || {}; } catch (e) { /* rien */ }
  var compter = function (job, evt) {
    var ent = job.getAttribute('data-ent');
    var offre = job.getAttribute('data-offre') || job.id;
    if (!ent || !offre) return;
    var k = evt + ':' + offre;
    if (dejaCompte[k]) return;
    dejaCompte[k] = 1;
    try { window.sessionStorage.setItem('impact-offres-vues', JSON.stringify(dejaCompte)); } catch (e) { /* rien */ }
    try {
      fetch(cfg.url + '/rest/v1/rpc/compter_offre', {
        method: 'POST', keepalive: true,
        headers: { apikey: cfg.cle, Authorization: 'Bearer ' + cfg.cle, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_entreprise_id: ent, p_offre: offre, p_evenement: evt })
      }).catch(function () { /* rien */ });
    } catch (e) { /* rien */ }
  };
  var observateur = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entrees) {
    entrees.forEach(function (en) {
      if (en.isIntersecting && en.intersectionRatio >= 0.5) { compter(en.target, 'vue'); observateur.unobserve(en.target); }
    });
  }, { threshold: [0.5] }) : null;
  var suivre = function (job) {
    if (job.getAttribute('data-suivi')) return;
    job.setAttribute('data-suivi', '1');
    if (observateur) observateur.observe(job);
    job.querySelectorAll('.job-go a').forEach(function (b) {
      if (b.classList.contains('btn-ext') && !job.classList.contains('job-api') && job.classList.contains('job-impact')) b.href = lienSuivi(b.href);
    });
  };
  liste.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.job-go a, .job-go button');
    if (!b) return;
    var job = b.closest('.job');
    if (job) compter(job, 'clic');
  });
  liste.querySelectorAll('.job').forEach(suivre);

  // ---------- Les offres de l'API ----------
  var champs = 'id,entreprise_id,entreprise,ref,titre,titre_en,type,lieu,zone,region,duree,debut,description,lien,cree_le';
  fetch(cfg.url + '/rest/v1/offres_api?select=' + champs + '&order=maj_le.desc&limit=300', { headers: entetes })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (offres) {
      if (!Array.isArray(offres) || offres.length === 0) return;
      var premier = liste.firstChild;
      offres.forEach(function (o) {
        if (!o || !o.id || !o.titre) return;
        var c = carte(o);
        liste.insertBefore(c, premier);
        suivre(c);
      });
      document.dispatchEvent(new CustomEvent('impact:offres'));
    })
    .catch(function () { /* l'API ne répond pas : la page garde ses offres habituelles */ });
})();
