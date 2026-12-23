/* Forum des élèves (lot 5).
   Lecture par les fonctions forum_liste et forum_sujet (elles cachent l'auteur et refusent les non-élèves),
   écriture directe dans forum_sujets / forum_reponses (la base décide du statut : publié ou à valider).
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.getElementById('forum');
  if (!racine || !window.supabase || !window.supabase.createClient) return;
  var T = {};
  try { T = JSON.parse(document.getElementById('forum-textes').textContent) || {}; } catch (e) { T = {}; }
  var J = T.js || {};
  var txt = function (k) { return J[k] || T[k] || k; };
  var RUB = T.rubriques || {};
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null && texte !== '') n.textContent = texte;
    return n;
  };
  var message = function (n, texte, type) {
    if (!n) return;
    n.textContent = texte || '';
    n.hidden = !texte;
    n.classList.toggle('erreur', type === 'erreur');
    n.classList.toggle('ok', type === 'ok');
  };
  var sb = window.supabase.createClient(racine.getAttribute('data-url'), racine.getAttribute('data-cle'), {
    auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  var langue = racine.getAttribute('data-langue') || 'fr';

  var depuis = function (iso) {
    var m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    var avant = txt('il_y_a') ? txt('il_y_a') + ' ' : '';
    if (m < 2) return txt('maintenant');
    if (m < 60) return avant + m + ' ' + txt('min');
    if (m < 1440) return avant + Math.round(m / 60) + ' ' + txt('h');
    if (m < 60 * 24 * 30) return avant + Math.round(m / 1440) + ' ' + txt('j');
    return new Date(iso).toLocaleDateString(langue, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // « Élève · 4e année · Travaux publics » + badges
  var signature = function (a, estMoi, extra) {
    var s = el('p', 'forum-auteur');
    var bits = [txt('eleve')];
    if (a && a.annee) bits.push(a.annee);
    if (a && a.specialite) bits.push(a.specialite);
    s.appendChild(el('span', 'forum-qui', bits.join(' · ')));
    if (estMoi) s.appendChild(el('span', 'forum-badge moi', txt('toi')));
    if (extra) s.appendChild(el('span', 'forum-badge auteur', extra));
    ((a && a.badges) || []).forEach(function (b) { s.appendChild(el('span', 'forum-badge b-' + b, ({ equipe: '⭐ ', ambassadeur: '🎓 ', parrain: '🤝 ', utile: '🏅 ' }[b] || '') + txt('badge_' + b))); });
    return s;
  };
  var paragraphes = function (texte) {
    var f = document.createDocumentFragment();
    String(texte || '').split(/\n{2,}/).forEach(function (bloc) {
      var p = el('p');
      bloc.split('\n').forEach(function (ligne, i) {
        if (i) p.appendChild(document.createElement('br'));
        p.appendChild(document.createTextNode(ligne));
      });
      f.appendChild(p);
    });
    return f;
  };
  var erreurDe = function (err) { var m = (err && err.message) || ''; return /trop de messages/.test(m) ? txt('trop') : /mots refuses/.test(m) ? txt('err_mots') : txt('erreur'); };

  /* ---------- Accès : élève connecté seulement ---------- */
  var params = new URLSearchParams(window.location.search);
  var rubrique = params.get('r') || '';
  var curseur = null;

  sb.auth.getSession().then(function (r) {
    var s = r.data && r.data.session;
    if (!s) return;
    return sb.rpc('est_eleve').then(function (x) {
      if (x.error) return;
      if (!x.data) {
        // Connecté mais adresse d'école pas encore confirmée : on l'envoie la confirmer.
        var f = $('f-ferme');
        f.querySelector('h2').textContent = f.getAttribute('data-ecole-titre');
        f.querySelector('p').textContent = f.getAttribute('data-ecole-texte');
        var a = f.querySelector('a.btn'); a.textContent = f.getAttribute('data-ecole-btn'); a.href = a.getAttribute('href').split('#')[0] + '#ecole';
        return;
      }
      $('f-ferme').hidden = true;
      $('f-app').hidden = false;
      demarrer();
    });
  });

  var demarrer = function () {
    document.querySelectorAll('[data-rubrique]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-rubrique') === rubrique ? 'true' : 'false');
      b.addEventListener('click', function () {
        rubrique = b.getAttribute('data-rubrique');
        document.querySelectorAll('[data-rubrique]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        allerA(null);
      });
    });
    if (params.has('nouveau')) ouvrirNouveau(params.get('entreprise') || '');
    window.addEventListener('popstate', function () {
      params = new URLSearchParams(window.location.search);
      afficher();
    });
    afficher();
  };

  var allerA = function (sujet) {
    var q = new URLSearchParams();
    if (sujet) q.set('s', sujet);
    else if (rubrique) q.set('r', rubrique);
    window.history.pushState(null, '', window.location.pathname + (q.toString() ? '?' + q.toString() : ''));
    params = q;
    afficher();
    window.scrollTo({ top: racine.offsetTop - 90, behavior: 'smooth' });
  };

  var afficher = function () {
    var s = params.get('s');
    $('f-sujet').hidden = !s;
    ['f-liste', 'f-plus', 'f-vide'].forEach(function (id) { if (s) $(id).hidden = true; });
    document.querySelector('.forum-barre').hidden = !!s;
    if (s) { $('f-nouveau').hidden = true; chargerSujet(s); }
    else { $('f-liste').hidden = false; curseur = null; chargerListe(false); }
  };

  /* ---------- Liste des sujets ---------- */
  var chargerListe = function (suite) {
    var liste = $('f-liste');
    if (!suite) { while (liste.firstChild) liste.removeChild(liste.firstChild); }
    sb.rpc('forum_liste', { p_rubrique: rubrique, p_entreprise: params.get('entreprise') || '', p_limite: 20, p_avant: suite ? curseur : null }).then(function (r) {
      if (r.error) { message($('f-msg'), txt('erreur'), 'erreur'); return; }
      var rows = r.data || [];
      $('f-vide').hidden = suite || rows.length > 0;
      $('f-plus').hidden = rows.length < 20;
      if (rows.length) curseur = rows[rows.length - 1].derniere_activite;
      rows.forEach(function (x) { liste.appendChild(carte(x)); });
    });
  };
  $('f-plus').addEventListener('click', function () { chargerListe(true); });

  var carte = function (x) {
    var li = el('li', 'forum-carte' + (x.statut !== 'publie' ? ' attente' : ''));
    var a = el('a', 'forum-carte-lien');
    a.href = '?s=' + x.id;
    a.addEventListener('click', function (e) { e.preventDefault(); allerA(String(x.id)); });
    var tete = el('p', 'forum-carte-tete');
    tete.appendChild(el('span', 'forum-rub', RUB[x.rubrique] || x.rubrique));
    if (x.entreprise_nom) tete.appendChild(el('span', 'forum-ent', txt('avec_entreprise') + ' ' + x.entreprise_nom));
    if (x.a_reponse_pro) tete.appendChild(el('span', 'forum-badge b-pro', txt('reponse_pro')));
    if (x.statut === 'en_attente') tete.appendChild(el('span', 'forum-badge attente', txt('en_attente')));
    a.appendChild(tete);
    a.appendChild(el('h2', 'forum-carte-t', x.titre));
    a.appendChild(el('p', 'forum-extrait', x.extrait + (x.extrait && x.extrait.length >= 220 ? '…' : '')));
    li.appendChild(a);
    var pied = el('div', 'forum-carte-pied');
    pied.appendChild(signature(x.auteur, x.est_moi));
    pied.appendChild(el('span', 'forum-meta', x.nb_reponses + ' ' + txt('reponses') + ' · ' + depuis(x.derniere_activite)));
    li.appendChild(pied);
    return li;
  };

  /* ---------- Un sujet et ses réponses ---------- */
  var boutonSignaler = function (type, id) {
    var b = el('button', 'lien-btn forum-signaler', txt('signaler'));
    b.type = 'button';
    b.addEventListener('click', function () {
      b.disabled = true;
      sb.rpc('forum_signaler', { p_type: type, p_id: id }).then(function () { b.textContent = txt('signale'); });
    });
    return b;
  };

  // Bloquer l'auteur (SQL 50) : la base le retrouve seule, le forum reste anonyme. Deux appuis pour confirmer.
  var boutonBloquer = function (type, id, apres) {
    var b = el('button', 'lien-btn forum-bloquer', txt('bloquer'));
    b.type = 'button';
    b.addEventListener('click', function () {
      if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = txt('bloquer_sur'); return; }
      b.disabled = true;
      sb.rpc('bloquer_auteur', { p_type: type, p_id: id }).then(function (r) {
        if (r.error) { b.disabled = false; message($('f-msg'), txt('erreur'), 'erreur'); return; }
        message($('f-msg'), txt('bloque'), 'ok');
        apres();
      });
    });
    return b;
  };

  var chargerSujet = function (id) {
    var zone = $('f-sujet');
    while (zone.firstChild) zone.removeChild(zone.firstChild);
    var retour = el('a', 'forum-retour', txt('retour'));
    retour.href = window.location.pathname;
    retour.addEventListener('click', function (e) { e.preventDefault(); allerA(null); });
    zone.appendChild(retour);
    sb.rpc('forum_sujet', { p_id: Number(id) }).then(function (r) {
      if (r.error || !r.data) { zone.appendChild(el('p', 'forum-vide', txt('introuvable'))); return; }
      var s = r.data;
      document.title = s.titre + ' · ' + (T.label || 'Forum');
      var tete = el('div', 'sheet forum-sujet-tete');
      var meta = el('p', 'forum-carte-tete');
      meta.appendChild(el('span', 'forum-rub', RUB[s.rubrique] || s.rubrique));
      if (s.entreprise_nom) meta.appendChild(el('span', 'forum-ent', txt('avec_entreprise') + ' ' + s.entreprise_nom));
      if (s.statut === 'en_attente') meta.appendChild(el('span', 'forum-badge attente', txt('en_attente')));
      if (s.statut === 'masque') meta.appendChild(el('span', 'forum-badge attente', txt('masque')));
      tete.appendChild(meta);
      tete.appendChild(el('h2', 'forum-sujet-t', s.titre));
      var pied = el('div', 'forum-carte-pied');
      pied.appendChild(signature(s.auteur, s.est_moi));
      pied.appendChild(el('span', 'forum-meta', depuis(s.cree_le)));
      tete.appendChild(pied);
      var corps = el('div', 'forum-texte');
      corps.appendChild(paragraphes(s.texte));
      tete.appendChild(corps);
      if (!s.est_moi) {
        var actS = el('div', 'forum-actions');
        actS.appendChild(boutonSignaler('sujet', s.id));
        actS.appendChild(boutonBloquer('sujet', s.id, function () { allerA(null); }));
        tete.appendChild(actS);
      }
      zone.appendChild(tete);

      if (s.reponse_pro) {
        var pro = el('div', 'forum-pro');
        pro.appendChild(el('p', 'forum-pro-t', txt('reponse_pro') + (s.reponse_pro_auteur ? ' · ' + s.reponse_pro_auteur : '')));
        var pt = el('div', 'forum-texte');
        pt.appendChild(paragraphes(s.reponse_pro));
        pro.appendChild(pt);
        zone.appendChild(pro);
      }

      var ol = el('ol', 'forum-reponses');
      (s.reponses || []).forEach(function (x) {
        var li = el('li', 'forum-reponse' + (x.statut !== 'publie' ? ' attente' : ''));
        var p2 = el('div', 'forum-carte-pied');
        p2.appendChild(signature(x.auteur, x.est_moi, x.est_auteur_sujet ? txt('auteur_sujet') : ''));
        p2.appendChild(el('span', 'forum-meta', depuis(x.cree_le)));
        li.appendChild(p2);
        if (x.statut === 'en_attente') li.appendChild(el('span', 'forum-badge attente', txt('en_attente')));
        var tx = el('div', 'forum-texte');
        tx.appendChild(paragraphes(x.texte));
        li.appendChild(tx);
        var act = el('div', 'forum-actions');
        var u = el('button', 'forum-utile', txt('utile') + ' · ' + x.utiles);
        u.type = 'button';
        u.setAttribute('aria-pressed', x.a_vote ? 'true' : 'false');
        if (x.est_moi) u.disabled = true;
        u.addEventListener('click', function () {
          u.disabled = true;
          sb.rpc('forum_utile', { p_reponse: x.id }).then(function (rr) {
            u.disabled = false;
            if (rr.error) return;
            var oui = u.getAttribute('aria-pressed') !== 'true';
            u.setAttribute('aria-pressed', oui ? 'true' : 'false');
            u.textContent = txt('utile') + ' · ' + rr.data;
          });
        });
        act.appendChild(u);
        if (!x.est_moi) {
          act.appendChild(boutonSignaler('reponse', x.id));
          act.appendChild(boutonBloquer('reponse', x.id, function () { chargerSujet(s.id); }));
        }
        li.appendChild(act);
        ol.appendChild(li);
      });
      zone.appendChild(ol);

      if (s.statut === 'publie') {
        var f = el('form', 'sheet forum-repondre');
        f.noValidate = true;
        var lab = el('label', '', txt('repondre'));
        lab.htmlFor = 'f-rep';
        var ta = el('textarea');
        ta.id = 'f-rep';
        ta.maxLength = 3000;
        ta.rows = 4;
        ta.placeholder = txt('reponse_ex');
        var b = el('button', 'btn primary pi pi-envoyer', txt('envoyer'));
        b.type = 'submit';
        var msg = el('p', 'compte-msg');
        msg.setAttribute('role', 'status');
        msg.hidden = true;
        f.appendChild(lab);
        f.appendChild(ta);
        f.appendChild(b);
        f.appendChild(msg);
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var v = ta.value.trim();
          if (v.length < 2) { ta.focus(); return; }
          b.disabled = true;
          sb.from('forum_reponses').insert({ sujet_id: s.id, texte: v.slice(0, 3000) }).then(function (rr) {
            b.disabled = false;
            if (rr.error) { message(msg, erreurDe(rr.error), 'erreur'); return; }
            chargerSujet(s.id);
          });
        });
        zone.appendChild(f);
      }
    });
  };

  /* ---------- Nouveau sujet ---------- */
  var form = $('f-nouveau');
  var selRub = $('f-rubrique');
  var selEnt = $('f-entreprise');
  var majNote = function () { $('f-attente-note').hidden = !(selRub.value === 'entreprises' || selEnt.value); };
  selRub.addEventListener('change', majNote);
  selEnt.addEventListener('change', majNote);
  var ouvrirNouveau = function (entreprise) {
    form.hidden = false;
    if (rubrique) selRub.value = rubrique;
    if (entreprise) { selEnt.value = entreprise; if (selEnt.value === entreprise) selRub.value = 'entreprises'; }
    majNote();
    $('f-titre').focus();
  };
  $('f-nouveau-btn').addEventListener('click', function () { if (form.hidden) ouvrirNouveau(''); else form.hidden = true; });
  $('f-annuler').addEventListener('click', function () { form.hidden = true; });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('f-msg-nouveau');
    var titre = $('f-titre').value.trim();
    var texte = $('f-texte').value.trim();
    if (titre.length < 5) { message(msg, txt('titre_court'), 'erreur'); $('f-titre').focus(); return; }
    if (texte.length < 10) { message(msg, txt('texte_court'), 'erreur'); $('f-texte').focus(); return; }
    var b = form.querySelector('button[type="submit"]');
    b.disabled = true;
    var ent = selEnt.value;
    var nomEnt = ent ? selEnt.options[selEnt.selectedIndex].textContent : '';
    sb.from('forum_sujets').insert({ rubrique: selRub.value, entreprise_id: ent, entreprise_nom: nomEnt, titre: titre.slice(0, 140), texte: texte.slice(0, 4000) }).then(function (r) {
      b.disabled = false;
      if (r.error) { message(msg, erreurDe(r.error), 'erreur'); return; }
      var attente = selRub.value === 'entreprises' || !!ent;
      form.reset();
      form.hidden = true;
      message($('f-msg'), attente ? txt('publie_attente') : txt('publie'), 'ok');
      chargerListe(false);
    });
  });
})();
