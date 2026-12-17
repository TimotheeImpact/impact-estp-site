/* Fiche entreprise personnalisable (supabase/14-pages-entreprises.sql).
   Affiche les encarts remplis par l'entreprise, les questions des élèves (relues par Impact) et leurs réponses,
   et le bouton « Suivre » pour un élève connecté. Un seul appel public : la fonction page_entreprise.
   Si la base n'a pas encore le script 14, rien ne s'affiche (les sections restent cachées).
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.querySelector('[data-page-entreprise]');
  var cfgEl = document.getElementById('postuler-config');
  if (!racine || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var T = {};
  try { T = JSON.parse(racine.querySelector('.co-perso-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };

  var slug = racine.getAttribute('data-page-entreprise');
  var nom = racine.getAttribute('data-nom') || '';
  var langue = racine.getAttribute('data-langue') || 'fr';
  var encarts = racine.querySelector('.co-encarts');
  var grille = racine.querySelector('.co-encarts-grille');
  var pro = racine.querySelector('.co-perso-pro');
  var commu = document.querySelector('[data-communaute-entreprise]');

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var fmt;
  try { fmt = new Intl.DateTimeFormat(langue, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { fmt = null; }
  var date = function (d) { var x = new Date(d); return fmt ? fmt.format(x) : x.toLocaleDateString(); };
  var message = function (m, texte, type) {
    m.textContent = texte || '';
    m.hidden = !texte;
    m.classList.toggle('erreur', type === 'erreur');
    m.classList.toggle('ok', type === 'ok');
  };

  // Session de l'élève (même méthode que favoris.js). Les comptes entreprise ne suivent pas et ne posent pas de question.
  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE = 'sb-' + ref + '-auth-token';
  var lire = function () {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };
  var role = '';
  try { role = window.localStorage.getItem('impact-role') || ''; } catch (e) { /* rien */ }
  var eleve = !!lire() && role !== 'entreprise';

  var jeton = function () {
    var s = lire();
    if (!s) return Promise.resolve(null);
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: cfg.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) { if (!r.ok) return null; return r.json(); }).then(function (n) {
      if (!n) return null;
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE, JSON.stringify(neuve)); } catch (e) { /* rien */ }
      return neuve;
    }).catch(function () { return null; });
  };
  var api = function (chemin, o) {
    o = o || {};
    return (eleve ? jeton() : Promise.resolve(null)).then(function (s) {
      var h = Object.assign({ apikey: cfg.cle, 'Content-Type': 'application/json' }, o.headers || {});
      if (s) h.Authorization = 'Bearer ' + s.access_token;
      return fetch(cfg.url + '/rest/v1/' + chemin, { method: o.method || 'GET', headers: h, body: o.body });
    });
  };

  /* ---------- Encarts ---------- */
  var ORDRE = ['actu', 'journee', 'metiers', 'projets', 'profils', 'recrutement', 'chiffres', 'rencontrer', 'liens'];
  var titres = T.types || {};
  var paragraphes = function (parent, texte) {
    String(texte || '').split(/\n{2,}/).forEach(function (bloc) {
      bloc = bloc.trim();
      if (!bloc) return;
      var lignes = bloc.split('\n');
      // Une liste si chaque ligne commence par « - » ou « • »
      if (lignes.length > 1 && lignes.every(function (l) { return /^\s*[-•]\s+/.test(l); })) {
        var ul = el('ul');
        lignes.forEach(function (l) { ul.appendChild(el('li', '', l.replace(/^\s*[-•]\s+/, ''))); });
        parent.appendChild(ul);
        return;
      }
      var p = el('p');
      lignes.forEach(function (l, i) { if (i) p.appendChild(el('br')); p.appendChild(document.createTextNode(l)); });
      parent.appendChild(p);
    });
  };
  var chiffres = function (parent, texte) {
    var dl = el('dl', 'co-chiffres');
    String(texte || '').split('\n').forEach(function (l) {
      var m = /^\s*([^—:–-]+?)\s*[—:–-]\s*(.+)$/.exec(l);
      if (!m) { if (l.trim()) { dl.appendChild(el('dt', '', l.trim())); dl.appendChild(el('dd', '', '')); } return; }
      dl.appendChild(el('dt', '', m[1]));
      dl.appendChild(el('dd', '', m[2]));
    });
    parent.appendChild(dl);
  };
  var afficherEncarts = function (liste) {
    vider(grille);
    liste.sort(function (a, b) { return ORDRE.indexOf(a.type) - ORDRE.indexOf(b.type); });
    liste.forEach(function (e) {
      var art = el('article', 'co-encart co-encart-' + e.type);
      art.appendChild(el('h3', '', e.titre || titres[e.type] || ''));
      if (e.type === 'chiffres') chiffres(art, e.texte); else paragraphes(art, e.texte);
      if (e.lien) {
        var a = el('a', 'btn small', e.lien_texte || txt('en_savoir_plus'));
        a.href = e.lien;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        art.appendChild(a);
      }
      if (e.type === 'actu' && e.modifie_le) art.appendChild(el('p', 'co-encart-date', txt('mis_a_jour').replace('%date%', date(e.modifie_le))));
      grille.appendChild(art);
    });
    encarts.hidden = liste.length === 0;
    // Lien discret pour l'entreprise : « Vous êtes X ? Complétez cette page »
    if (pro) pro.hidden = false;
  };

  /* ---------- Suivre (en haut de la fiche) ---------- */
  var zoneSuivre = document.querySelector('.co-suivre');
  var btn = zoneSuivre && zoneSuivre.querySelector('.co-suivre-btn');
  var lienSuivre = zoneSuivre && zoneSuivre.querySelector('.co-suivre-lien');
  var suivi = false;
  var etatSuivre = function () {
    // Pictogramme seul : + pour suivre, coche une fois suivi (Timo, 14 déc. 2026). Le mot reste pour les lecteurs d'écran.
    btn.setAttribute('aria-label', suivi ? txt('suivi').replace(' ✓', '') : txt('suivre'));
    btn.title = btn.getAttribute('aria-label');
    btn.setAttribute('aria-pressed', suivi ? 'true' : 'false');
    btn.classList.toggle('primary', !suivi);
    var mot = btn.querySelector('.co-suivre-mot');
    if (mot) mot.textContent = btn.getAttribute('aria-label');
  };
  if (zoneSuivre) {
    if (role === 'entreprise') zoneSuivre.hidden = true;
    else if (eleve) {
      lienSuivre.hidden = true;
      btn.hidden = false;
      etatSuivre();
      btn.addEventListener('click', function () {
        btn.disabled = true;
        var s = lire();
        var req = suivi
          ? api('entreprises_abonnes?entreprise_id=eq.' + encodeURIComponent(slug), { method: 'DELETE' })
          : api('entreprises_abonnes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ etudiant_id: s && s.user.id, entreprise_id: slug }) });
        req.then(function (r) {
          btn.disabled = false;
          if (!r.ok && r.status !== 409) return;
          suivi = !suivi;
          etatSuivre();
        }).catch(function () { btn.disabled = false; });
      });
    }
  }
  var afficherSuivre = function (d) {
    if (!zoneSuivre) return;
    var n = d.abonnes || 0;
    var nEl = zoneSuivre.querySelector('.co-suivre-n');
    nEl.textContent = n >= 3 ? txt(n > 1 ? 'n_abonnes' : 'n_abonne').replace('%n%', n) : '';
    nEl.hidden = n < 3;
    if (eleve) { suivi = !!d.je_suis; etatSuivre(); }
  };

  /* ---------- Communauté : questions ---------- */
  var afficherCommu = function (d) {
    if (!commu) return;
    commu.hidden = false;
    afficherSuivre(d);

    var ol = commu.querySelector('.co-q-liste');
    vider(ol);
    (d.questions || []).forEach(function (q) {
      var li = el('li', 'co-q');
      li.appendChild(el('p', 'co-q-question', q.question));
      li.appendChild(el('p', 'co-q-meta', txt('posee_le').replace('%date%', date(q.cree_le))));
      if (q.reponse) {
        var rep = el('div', 'co-q-reponse');
        rep.appendChild(el('p', 'co-q-qui', txt('reponse_de').replace('%nom%', nom)));
        paragraphes(rep, q.reponse);
        li.appendChild(rep);
      } else {
        li.appendChild(el('p', 'co-q-attente', txt('pas_encore_repondu')));
      }
      ol.appendChild(li);
    });
    commu.querySelector('.co-q-vide').hidden = ol.children.length > 0;

    var form = commu.querySelector('.co-q-form');
    commu.querySelector('.co-q-connexion').hidden = eleve || role === 'entreprise';
    if (!eleve) return;
    form.hidden = false;
    var champ = form.querySelector('textarea');
    var msg = form.querySelector('.compte-msg');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var q = champ.value.trim();
      if (q.length < 10) { message(msg, txt('question_courte'), 'erreur'); champ.focus(); return; }
      var b = form.querySelector('button');
      b.disabled = true;
      api('entreprises_questions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ entreprise_id: slug, question: q }) })
        .then(function (r) {
          b.disabled = false;
          if (!r.ok) { message(msg, r.status === 400 || r.status === 403 ? txt('question_limite') : txt('erreur'), 'erreur'); return; }
          champ.value = '';
          message(msg, txt('question_ok'), 'ok');
          if (cfg.alerte) {
            fetch(cfg.alerte, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ _subject: 'Question à valider pour ' + nom, _template: 'table', 'Entreprise': nom, 'Question': q,
                'À faire': 'Supabase > Table Editor > entreprises_questions : statut en_attente → publiee (ou masquee)' }) }).catch(function () { /* pas grave */ });
          }
        })
        .catch(function () { b.disabled = false; message(msg, txt('erreur'), 'erreur'); });
    });
  };

  api('rpc/page_entreprise', { method: 'POST', body: JSON.stringify({ p_slug: slug }) })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d) return;
      afficherEncarts(d.encarts || []);
      afficherCommu(d);
    })
    .catch(function () { /* hors ligne ou script 14 pas encore lancé */ });
})();
