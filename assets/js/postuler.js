/* Postuler en un clic (lot 2).
   Sur les interviews et les offres Impact, un élève connecté envoie son profil et son CV sans remplir de formulaire.
   Pas de bibliothèque ici (la page n'a pas supabase-js) : on lit la session que compte.js a rangée dans le navigateur,
   on la rafraîchit si elle a expiré, puis on parle directement à l'API de Supabase.
   La sécurité est côté base (supabase/03-candidatures.sql) : un élève ne voit et ne crée que ses propres candidatures.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var zones = document.querySelectorAll('[data-postuler]');
  var cfgEl = document.getElementById('postuler-config');
  if (!zones.length || !cfgEl) return;
  var cfg = {};
  try { cfg = JSON.parse(cfgEl.textContent) || {}; } catch (e) { return; }
  if (!cfg.url || !cfg.cle) return;
  var T = cfg.textes || {};
  var txt = function (k) { return T[k] || k; };

  var ref = '';
  try { ref = new URL(cfg.url).hostname.split('.')[0]; } catch (e) { return; }
  var CLE_SESSION = 'sb-' + ref + '-auth-token';

  var lireSession = function () {
    try {
      var s = JSON.parse(window.localStorage.getItem(CLE_SESSION) || 'null');
      return s && s.access_token && s.refresh_token && s.user ? s : null;
    } catch (e) { return null; }
  };

  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte) n.textContent = texte;
    return n;
  };

  var session = lireSession();
  // Un compte entreprise connecté sur cet appareil ne postule pas : on laisse les boutons habituels.
  try { if (window.localStorage.getItem('impact-role') === 'entreprise') session = null; } catch (e) { /* rien */ }

  // Pas connecté : on garde le bouton habituel (formulaire de contact) et, si les comptes sont ouverts, on propose d'en créer un.
  if (!session) {
    if (cfg.ouverts) {
      zones.forEach(function (z) {
        // Postuler demande un compte (Timo, 2026-12-04) : le bouton mène à la création du compte.
        var btn = z.querySelector('a.btn.primary');
        if (btn) btn.href = cfg.profil;
        // Fiche entreprise : le bouton suffit, il mène à la connexion puis ramène ici (data-retour).
        if (z.hasAttribute('data-libelle')) return;
        var p = el('p', 'un-clic-invite', txt('creer_compte') + ' ');
        var a = el('a', '', txt('creer_compte_lien'));
        a.href = cfg.profil;
        p.appendChild(a);
        (z.querySelector('[data-postuler-actions]') || z).appendChild(p);
      });
    }
    return;
  }

  // Jeton valide pour encore au moins une minute, sinon on le rafraîchit (et on le range au même endroit que supabase-js).
  var jeton = function () {
    var s = lireSession();
    if (!s) return Promise.reject(new Error('session'));
    if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return Promise.resolve(s);
    return fetch(cfg.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: cfg.cle, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (r) {
      if (!r.ok) throw new Error('session');
      return r.json();
    }).then(function (n) {
      var neuve = Object.assign({}, s, n);
      if (!n.expires_at && n.expires_in) neuve.expires_at = Math.floor(Date.now() / 1000) + n.expires_in;
      try { window.localStorage.setItem(CLE_SESSION, JSON.stringify(neuve)); } catch (e) { /* stockage bloqué */ }
      return neuve;
    });
  };

  var api = function (chemin, options) {
    return jeton().then(function (s) {
      var o = options || {};
      var h = Object.assign({ apikey: cfg.cle, Authorization: 'Bearer ' + s.access_token }, o.headers || {});
      return fetch(cfg.url + '/rest/v1/' + chemin, { method: o.method || 'GET', headers: h, body: o.body }).then(function (r) {
        return { r: r, s: s };
      });
    });
  };

  var cleCible = function (z) { return z.getAttribute('data-cible-type') + ':' + z.getAttribute('data-cible-id'); };

  var marquerEnvoyee = function (z) {
    var b = z.__bouton;
    if (!b) return;
    b.textContent = txt('deja');
    b.classList.add('un-clic-fait');
    b.setAttribute('aria-disabled', 'true');
    b.__fait = true;
  };

  // Le bouton principal de chaque zone devient « Postuler en un clic ».
  zones.forEach(function (z) {
    var b = z.querySelector('a.btn.primary, button.btn.primary');
    if (!b) return;
    z.__bouton = b;
    b.textContent = txt(z.getAttribute('data-libelle') || 'un_clic');
    b.removeAttribute('data-retour');
    b.addEventListener('click', function (e) {
      e.preventDefault();
      if (b.__fait) { window.location.href = cfg.profil + '#c-candidatures'; return; }
      ouvrir(z);
    });
  });

  // Candidatures déjà envoyées : on les montre tout de suite.
  api('candidatures?select=cible_type,cible_id').then(function (x) {
    if (!x.r.ok) return null;
    return x.r.json();
  }).then(function (liste) {
    if (!liste) return;
    var faites = {};
    liste.forEach(function (c) { faites[c.cible_type + ':' + c.cible_id] = true; });
    zones.forEach(function (z) { if (faites[cleCible(z)]) marquerEnvoyee(z); });
  }).catch(function () { /* hors ligne ou session expirée : on laisse les boutons tels quels */ });

  var ouvrir = function (z) {
    var cadre = z.closest('.job, .postuler') || z;
    var deja = cadre.querySelector('.un-clic');
    if (deja) { deja.querySelector('textarea, button').focus(); return; }
    var nom = z.getAttribute('data-cible-nom') || '';
    var panneau = el('div', 'un-clic');
    var idMsg = 'un-clic-msg-' + Math.random().toString(36).slice(2, 8);
    panneau.appendChild(el('p', 'un-clic-t', txt('panneau_titre').replace('%cible%', nom)));
    panneau.appendChild(el('p', 'un-clic-s', txt('panneau_texte')));
    var lab = el('label', 'un-clic-lab', txt('message'));
    lab.htmlFor = idMsg;
    var zoneTexte = el('textarea');
    zoneTexte.id = idMsg;
    zoneTexte.maxLength = 600;
    zoneTexte.rows = 3;
    zoneTexte.placeholder = txt('message_exemple');
    panneau.appendChild(lab);
    panneau.appendChild(zoneTexte);
    var idIdee = idMsg + '-idee';
    var labIdee = el('label', 'un-clic-lab', txt('idee'));
    labIdee.htmlFor = idIdee;
    var zoneIdee = el('textarea');
    zoneIdee.id = idIdee;
    zoneIdee.maxLength = 600;
    zoneIdee.rows = 3;
    zoneIdee.placeholder = txt('idee_exemple');
    panneau.appendChild(labIdee);
    panneau.appendChild(zoneIdee);
    var actions = el('div', 'un-clic-actions');
    var envoyer = el('button', 'btn primary pi pi-envoyer', txt('envoyer'));
    envoyer.type = 'button';
    var annuler = el('button', 'btn ghost pi pi-annuler', txt('annuler'));
    annuler.type = 'button';
    actions.appendChild(envoyer);
    actions.appendChild(annuler);
    panneau.appendChild(actions);
    var info = el('p', 'un-clic-info');
    info.setAttribute('role', 'status');
    info.hidden = true;
    panneau.appendChild(info);
    cadre.appendChild(panneau);
    zoneTexte.focus();

    var dire = function (texte, type, lien, lienTexte) {
      info.textContent = texte;
      info.hidden = false;
      info.classList.toggle('erreur', type === 'erreur');
      info.classList.toggle('ok', type === 'ok');
      if (lien) {
        info.appendChild(document.createTextNode(' '));
        var a = el('a', '', lienTexte);
        a.href = lien;
        info.appendChild(a);
      }
    };

    annuler.addEventListener('click', function () { panneau.remove(); z.__bouton && z.__bouton.focus(); });

    envoyer.addEventListener('click', function () {
      envoyer.disabled = true;
      dire(txt('envoi'));
      var s0 = lireSession();
      var uid = s0 && s0.user && s0.user.id;
      var eleve = null;
      api('etudiants?select=prenom,nom,ecole,ecole_autre,annee,specialite,linkedin,cv_nom&id=eq.' + encodeURIComponent(uid)).then(function (x) {
        if (x.r.status === 401) throw new Error('session');
        if (!x.r.ok) throw new Error('erreur');
        return x.r.json();
      }).then(function (rows) {
        eleve = rows && rows[0];
        if (!eleve || !eleve.nom || !eleve.cv_nom) throw new Error('profil');
        var ligne = {
          etudiant_id: uid,
          cible_type: z.getAttribute('data-cible-type'),
          cible_id: z.getAttribute('data-cible-id'),
          entreprise_id: (z.getAttribute('data-entreprise-id') || '').slice(0, 120),
          cible_nom: nom.slice(0, 200),
          page: window.location.pathname.slice(0, 300),
          message: zoneTexte.value.trim().slice(0, 600)
        };
        var idee = zoneIdee.value.trim().slice(0, 600);
        if (idee) ligne.idee = idee;
        var poster = function () {
          return api('candidatures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
            body: JSON.stringify(ligne)
          });
        };
        // Tant que la base n'a pas la colonne entreprise_id (supabase/04-comptes-entreprises.sql), on renvoie sans elle.
        // Idem pour la colonne idee (supabase/12-questions-profil.sql).
        return poster().then(function (x) {
          if (x.r.status !== 400 || !('idee' in ligne)) return x;
          ligne.message = (ligne.message + (ligne.message ? '\n\n' : '') + txt('idee').replace(/\s*\(.*\)\s*$/, '') + ' : ' + ligne.idee).slice(0, 600);
          delete ligne.idee;
          return poster();
        }).then(function (x) {
          if (x.r.status !== 400 || !('entreprise_id' in ligne)) return x;
          delete ligne.entreprise_id;
          return poster();
        });
      }).then(function (x) {
        if (x.r.status === 409) return 'deja';
        if (x.r.status === 401) throw new Error('session');
        if (!x.r.ok) throw new Error('erreur');
        // Alerte par mail à Impact (au mieux : la candidature est déjà enregistrée dans la base).
        if (cfg.alerte) {
          var mail = (x.s.user && x.s.user.email) || '';
          fetch(cfg.alerte, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              _subject: 'Candidature en un clic : ' + nom,
              _template: 'table',
              _replyto: mail,
              'Candidature pour': nom,
              'Élève': (eleve.prenom + ' ' + eleve.nom).trim(),
              'E-mail': mail,
              'École': eleve.ecole + (eleve.ecole_autre ? ' (' + eleve.ecole_autre + ')' : ''),
              'Année': eleve.annee,
              'Spécialité': eleve.specialite,
              'LinkedIn': eleve.linkedin || '',
              'Message': zoneTexte.value.trim(),
              'Page': window.location.href,
              'CV': 'Supabase > Storage > cv > ' + uid + '/cv.pdf'
            })
          }).catch(function () { /* l'alerte n'est pas bloquante */ });
        }
        return 'ok';
      }).then(function (etat) {
        marquerEnvoyee(z);
        if (etat === 'deja') {
          actions.remove();
          zoneTexte.disabled = true;
          dire(txt('deja') + '.', 'ok', cfg.profil + '#c-candidatures', txt('voir_mes'));
          return;
        }
        // Confirmation claire : ce qui vient de se passer, puis la suite en 3 étapes.
        while (panneau.firstChild) panneau.removeChild(panneau.firstChild);
        panneau.classList.add('un-clic-termine');
        var tete = el('p', 'un-clic-t un-clic-ok', txt('fait_titre'));
        tete.setAttribute('role', 'status');
        tete.tabIndex = -1;
        panneau.appendChild(tete);
        panneau.appendChild(el('p', 'un-clic-s', txt('fait_texte').replace('%cible%', nom)));
        var etapes = el('ol', 'un-clic-etapes');
        ['fait_e1', 'fait_e2', 'fait_e3'].forEach(function (k) { etapes.appendChild(el('li', '', txt(k).replace('%cible%', nom))); });
        panneau.appendChild(etapes);
        var suite = el('div', 'un-clic-actions');
        var voir = el('a', 'btn primary small pi pi-offres', txt('voir_mes'));
        voir.href = cfg.profil + '#c-candidatures';
        var autres = el('a', 'btn ghost small pi pi-offres', txt('autres_offres'));
        autres.href = cfg.profil.replace(/mon-profil\/?$/, 'stages/');
        suite.appendChild(voir);
        suite.appendChild(autres);
        panneau.appendChild(suite);
        tete.focus();
      }).catch(function (err) {
        envoyer.disabled = false;
        var m = err && err.message;
        if (m === 'profil') dire(txt('profil_incomplet'), 'erreur', cfg.profil, txt('completer'));
        else if (m === 'session') dire(txt('session'), 'erreur', cfg.profil, txt('se_reconnecter'));
        else dire(txt('erreur'), 'erreur');
      });
    });
  };
})();
