/* Comptes élèves Impact ESTP (lot 1) : connexion par lien magique, profil, CV privé.
   Base Supabase (Europe). La clé utilisée est la clé publique : la sécurité est assurée côté base
   (chaque élève ne peut lire et modifier que sa propre ligne et son propre CV, voir supabase/01-comptes-eleves.sql).
   Aucune page n'est écrite en HTML depuis ce script (Trusted Types) : uniquement textContent, value, hidden. */
(function () {
  'use strict';
  var racine = document.getElementById('compte');
  if (!racine || !window.supabase || !window.supabase.createClient) return;

  var T = {};
  try { T = JSON.parse(document.getElementById('compte-textes').textContent) || {}; } catch (e) { T = {}; }
  var txt = function (k) { return T[k] || k; };

  var params = new URLSearchParams(window.location.search);
  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  // Arrivée par le lien d'un camarade (?parrain=CODE) : on garde le code jusqu'à la création du profil.
  if (/^[a-f0-9]{8}$/.test(params.get('parrain') || '')) {
    try { window.localStorage.setItem('impact-parrain', params.get('parrain')); } catch (e) { /* rien */ }
  }
  // Lien de campagne (?src=insta, whatsapp, affiche…) : on note d'où vient l'élève, enregistré à la création du compte.
  if (/^[a-z0-9-]{2,20}$/.test(params.get('src') || '')) {
    try { window.localStorage.setItem('impact-src', params.get('src')); } catch (e) { /* rien */ }
  }
  var ouvert = racine.getAttribute('data-ouvert') === 'true' || params.has('essai') ||
    hash.has('access_token') || hash.has('error') || hash.has('token_hash');
  // Déjà connecté sur cet appareil (par exemple après un test avec ?essai) : on montre directement le compte.
  if (!ouvert) {
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var cle = window.localStorage.key(i) || '';
        if (/^sb-.+-auth-token$/.test(cle)) { ouvert = true; break; }
      }
    } catch (e) { /* stockage bloqué : rien à faire */ }
  }
  if (!ouvert) return;

  var $ = function (id) { return document.getElementById(id); };
  var blocs = { ferme: $('c-ferme'), connexion: $('c-connexion'), espace: $('c-espace'), fin: $('c-fin') };
  var montrer = function (nom) {
    Object.keys(blocs).forEach(function (k) { if (blocs[k]) blocs[k].hidden = k !== nom; });
  };
  var message = function (el, texte, type) {
    if (!el) return;
    el.textContent = texte || '';
    el.hidden = !texte;
    el.classList.toggle('erreur', type === 'erreur');
    el.classList.toggle('ok', type === 'ok');
  };

  var langue = racine.getAttribute('data-langue') || 'fr';
  var retour = racine.getAttribute('data-retour');
  if (params.has('essai')) retour += (retour.indexOf('?') === -1 ? '?' : '&') + 'essai';

  var sb = window.supabase.createClient(racine.getAttribute('data-url'), racine.getAttribute('data-cle'), {
    auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  var BUCKET = 'cv';
  var MAX_CV = 5 * 1024 * 1024;
  var utilisateur = null;
  var profil = null;

  /* ---------- 1. Connexion ---------- */
  var formConnexion = $('c-form-connexion');
  var msgConnexion = $('c-msg-connexion');
  var champMail = $('c-mail');

  // Connexion par code : les messageries d'école (Outlook / Microsoft 365) ouvrent le lien avant l'élève
  // pour le vérifier, ce qui le « consomme ». Le même mail contient un code à saisir ici.
  var blocCode = $('c-code-bloc');
  var champCode = $('c-code');
  var memoMail = function (m) { try { if (m) window.localStorage.setItem('impact-mail-connexion', m); return window.localStorage.getItem('impact-mail-connexion') || ''; } catch (e) { return m || ''; } };
  var montrerCode = function () { if (blocCode) blocCode.hidden = false; };
  var verifierCode = function () {
    var mail = (champMail.value || '').trim() || memoMail();
    var code = (champCode.value || '').replace(/\D/g, '');
    if (!mail || !champMail.checkValidity()) { message(msgConnexion, txt('mail_invalide'), 'erreur'); champMail.focus(); return; }
    if (code.length < 6) { message(msgConnexion, txt('code_court'), 'erreur'); champCode.focus(); return; }
    var b = $('c-code-ok');
    b.disabled = true;
    message(msgConnexion, txt('envoi_en_cours'));
    sb.auth.verifyOtp({ email: mail, token: code, type: 'email' })
      .then(function (r) {
        b.disabled = false;
        if (r.error) { message(msgConnexion, txt('code_faux'), 'erreur'); return; }
        message(msgConnexion, '');
      })
      .catch(function () { b.disabled = false; message(msgConnexion, txt('erreur_reseau'), 'erreur'); });
  };
  if (champCode) {
    $('c-code-ok').addEventListener('click', verifierCode);
    champCode.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); verifierCode(); } });
  }

  // Appli iPhone et iPad : le lien du mail s'ouvrirait dans Safari, donc on ne parle que du code (23 déc. 2026).
  var parCode = document.documentElement.classList.contains('appli-ios');
  if (parCode && formConnexion) {
    formConnexion.querySelector('.compte-aide').textContent = txt('connexion_code');
    formConnexion.querySelector('button[type="submit"]').textContent = txt('recevoir_code');
    var etiquette = formConnexion.querySelector('label[for="c-code"]');
    if (etiquette) etiquette.textContent = txt('code_recu');
  }

  // Erreur renvoyée par le lien magique (lien expiré, déjà utilisé…)
  if (hash.has('error')) {
    var code = hash.get('error_code') || '';
    message(msgConnexion, code === 'otp_expired' ? txt('lien_expire') : txt('lien_invalide'), 'erreur');
    if (champMail && !champMail.value) champMail.value = memoMail();
    montrerCode();
    if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Lien du mail (modèle Supabase : {{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=email).
  // La connexion n'a lieu qu'au clic sur « Me connecter » : Outlook / Microsoft Defender ouvre les liens
  // pour les analyser, et sans ce bouton il « consommait » la connexion avant l'élève (15 déc. 2026).
  var jetonMail = hash.get('token_hash') || '';
  if (window.history.replaceState && jetonMail) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  if (/^[A-Za-z0-9_-]{20,200}$/.test(jetonMail) && $('c-lien-bloc')) {
    var blocLien = $('c-lien-bloc');
    blocLien.hidden = false;
    window.setTimeout(function () { blocLien.scrollIntoView({ block: 'center' }); }, 300);
    $('c-lien-ok').addEventListener('click', function () {
      var b = $('c-lien-ok');
      b.disabled = true;
      sb.auth.verifyOtp({ token_hash: jetonMail, type: 'email' })
        .then(function (r) {
          b.disabled = false;
          blocLien.hidden = true;
          if (r.error) {
            message(msgConnexion, txt('lien_expire'), 'erreur');
            if (champMail && !champMail.value) champMail.value = memoMail();
            montrerCode();
            return;
          }
          message(msgConnexion, '');
        })
        .catch(function () { b.disabled = false; message(msgConnexion, txt('erreur_reseau'), 'erreur'); });
    });
  }

  // Après un envoi, le bouton attend avant de renvoyer : chaque nouveau mail annule le code du précédent,
  // et Outlook ESTP met parfois plusieurs minutes à afficher le mail (Timo, 23 déc. 2026).
  var minuteur = null;
  var attendreRenvoi = function (bouton, secondes) {
    if (!bouton.getAttribute('data-texte')) bouton.setAttribute('data-texte', bouton.textContent);
    var reste = Math.max(1, Math.min(120, secondes || 60));
    var maj = function () { bouton.textContent = txt('renvoyer_dans').replace('%s', String(reste)); };
    window.clearInterval(minuteur);
    bouton.disabled = true;
    maj();
    minuteur = window.setInterval(function () {
      reste -= 1;
      if (reste > 0) { maj(); return; }
      window.clearInterval(minuteur);
      bouton.disabled = false;
      bouton.textContent = bouton.getAttribute('data-texte');
    }, 1000);
  };

  // Compte de démonstration pour l'App Store (23 déc. 2026) : seule cette adresse a un mot de passe, vérifié par la
  // fonction Supabase « demo ». Pour toutes les autres, rien ne change (code ou lien reçu par mail).
  var ADRESSE_DEMO = 'demo.apple@impactestp.fr';
  var blocMdp = $('c-mdp-bloc');
  var champMdp = $('c-mdp');
  var estDemo = function () { return !!blocMdp && (champMail.value || '').trim().toLowerCase() === ADRESSE_DEMO; };
  var boutonEnvoi = formConnexion && formConnexion.querySelector('button[type="submit"]');
  var texteEnvoi = boutonEnvoi ? boutonEnvoi.textContent : '';
  var majDemo = function () {
    var demo = estDemo();
    if (!blocMdp || blocMdp.hidden === !demo) return;
    blocMdp.hidden = !demo;
    boutonEnvoi.textContent = demo ? $('c-lien-ok').textContent : texteEnvoi;
    boutonEnvoi.classList.toggle('pi-mail', !demo);
    boutonEnvoi.classList.toggle('pi-cle', demo);
    if ($('c-ts')) $('c-ts').hidden = demo;
    if (!demo) champMdp.value = '';
    message(msgConnexion, '');
  };
  var connexionDemo = function () {
    if (!champMdp.value) { champMdp.focus(); return; }
    boutonEnvoi.disabled = true;
    message(msgConnexion, txt('envoi_en_cours'));
    fetch(racine.getAttribute('data-url') + '/functions/v1/demo', {
      method: 'POST',
      headers: { apikey: racine.getAttribute('data-cle'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADRESSE_DEMO, mdp: champMdp.value })
    }).then(function (r) {
      if (r.status === 401) return 'mdp_faux';
      if (!r.ok) return 'erreur_reseau';
      return r.json().then(function (d) {
        return sb.auth.verifyOtp({ token_hash: d.jeton, type: 'email' }).then(function (v) { return v.error ? 'erreur_reseau' : ''; });
      });
    }).catch(function () { return 'erreur_reseau'; }).then(function (souci) {
      boutonEnvoi.disabled = false;
      message(msgConnexion, souci ? txt(souci) : '', souci ? 'erreur' : '');
      if (!souci) champMdp.value = '';
    });
  };
  if (blocMdp) {
    champMail.addEventListener('input', majDemo);
    champMail.addEventListener('change', majDemo);
  }

  if (formConnexion) {
    formConnexion.addEventListener('focusin', function () { if (window.ImpactTs) window.ImpactTs.preparer('c-ts'); });
    formConnexion.addEventListener('submit', function (e) {
      e.preventDefault();
      if (estDemo()) { majDemo(); connexionDemo(); return; }
      var mail = (champMail.value || '').trim();
      if (!mail || !champMail.checkValidity()) { message(msgConnexion, txt('mail_invalide'), 'erreur'); champMail.focus(); return; }
      var bouton = formConnexion.querySelector('button[type="submit"]');
      bouton.disabled = true;
      message(msgConnexion, txt('envoi_en_cours'));
      // Anti-robots Turnstile (assets/js/turnstile.js) : jeton vérifié par Supabase.
      var ts = window.ImpactTs ? window.ImpactTs.jeton('c-ts') : Promise.resolve('');
      ts.then(function (jt) {
        var opts = { emailRedirectTo: retour, shouldCreateUser: true, data: (function () { var d = { langue: langue }; try { var src = window.localStorage.getItem('impact-src'); if (src) d.source = src; } catch (e) { /* rien */ } return d; })() };
        if (jt) opts.captchaToken = jt;
        return sb.auth.signInWithOtp({ email: mail, options: opts });
      })
        .then(function (r) {
          bouton.disabled = false;
          if (window.ImpactTs) window.ImpactTs.reset('c-ts');
          if (r.error) {
            var trop = r.error.status === 429 || /rate limit|security purposes/i.test(r.error.message || '');
            if (trop) {
              var sec = /(\d+)\s*seconds?/i.exec(r.error.message || '');
              attendreRenvoi(bouton, sec ? parseInt(sec[1], 10) : 60);
              montrerCode();
              message(msgConnexion, txt('trop_de_demandes'), 'erreur');
              return;
            }
            message(msgConnexion, txt('erreur_envoi') + (r.error.message ? ' (' + r.error.message + ')' : ''), 'erreur');
            return;
          }
          memoMail(mail);
          attendreRenvoi(bouton, 60);
          montrerCode();
          message(msgConnexion, txt(parCode ? 'code_envoye' : 'lien_envoye').replace('%mail%', mail), 'ok');
        })
        .catch(function () { bouton.disabled = false; if (window.ImpactTs) window.ImpactTs.reset('c-ts'); message(msgConnexion, txt('erreur_reseau'), 'erreur'); });
    });
  }

  // Connexion avec Google (visible quand connexion_google: true dans _config.yml, ou en test avec ?essai)
  var btnGoogle = $('c-google');
  if (btnGoogle) {
    if (params.has('essai')) $('c-google-bloc').hidden = false;
    // Appli iPhone et iPad : Google refuse la connexion dans une appli, et Apple demanderait alors aussi « Se connecter avec Apple ».
    if (parCode) $('c-google-bloc').hidden = true;
    btnGoogle.addEventListener('click', function () {
      btnGoogle.disabled = true;
      sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: retour } }).then(function (r) {
        if (r && r.error) { btnGoogle.disabled = false; message(msgConnexion, txt('google_erreur'), 'erreur'); }
      }).catch(function () { btnGoogle.disabled = false; message(msgConnexion, txt('google_erreur'), 'erreur'); });
    });
  }

  /* ---------- 2. Profil ---------- */
  var form = $('c-form-profil');
  var msgProfil = $('c-msg-profil');
  var champs = ['prenom', 'nom', 'annee', 'specialite', 'duree', 'zone', 'linkedin', 'presentation', 'q_pourquoi', 'q_specialite', 'q_apprendre'];
  var QUESTIONS = ['q_pourquoi', 'q_specialite', 'q_apprendre'];
  var selEcole = $('c-ecole');
  var ecoleAutre = $('c-ecole-autre');
  var champCv = $('c-cv');

  var choisirValeur = function (select, valeur) {
    if (!select) return;
    var ok = Array.prototype.some.call(select.options, function (o) { return o.value === valeur; });
    select.value = ok ? valeur : (select.options[0] ? select.options[0].value : '');
    select.dispatchEvent(new Event('change'));
  };

  var afficherCv = function () {
    var nom = profil && profil.cv_nom;
    $('c-cv-actuel').hidden = !nom;
    $('c-cv-nom').textContent = nom || '';
    $('c-cv-bouton').textContent = nom ? txt('cv_remplacer') : txt('cv_choisir');
    var choisi = champCv.files && champCv.files[0];
    $('c-cv-choisi').textContent = choisi ? choisi.name : txt('cv_aucun');
  };

  /* ---------- Bonjour et jauge du profil ---------- */
  var TETE = ['c-tete-label', 'c-tete-titre', 'c-tete-intro'].map(function (id) { return $(id) ? $(id).textContent : ''; });
  var teteOrigine = function () {
    ['c-tete-label', 'c-tete-titre', 'c-tete-intro'].forEach(function (id, i) { if ($(id)) $(id).textContent = TETE[i]; });
    if ($('mp-perso')) { $('mp-perso').hidden = true; $('mp-perso').parentNode.removeAttribute('data-decor'); }
  };
  var tete = function () {
    var prenom = profil && profil.prenom;
    $('c-tete-label').textContent = txt('tete_label');
    $('c-tete-titre').textContent = prenom ? txt('tete_bonjour').replace('%prenom%', prenom) : txt('tete_titre');
    if ($('c-tete-intro')) $('c-tete-intro').textContent = '';
  };

  // Les 11 informations attendues (LinkedIn est facultatif).
  var ATTENDUS = [
    ['c-prenom', function (d) { return d.prenom; }],
    ['c-nom', function (d) { return d.nom; }],
    ['c-ecole', function (d) { return d.ecole; }],
    ['c-annee', function (d) { return d.annee; }],
    ['c-spe', function (d) { return d.specialite; }],
    ['recherche', function (d) { return d.recherche && d.recherche.length; }],
    ['c-dispo-mois', function (d) { return d.disponibilite; }],
    ['c-duree', function (d) { return d.duree; }],
    ['c-zone', function (d) { return d.zone; }],
    ['c-presentation', function (d) { return d.presentation; }],
    ['c-cv', function (d) { return d.cv_nom; }]
  ];
  var tableau = function () {
    var d = profil || {};
    var manque = ATTENDUS.filter(function (a) { return !a[1](d); });
    var pct = Math.round(100 * (ATTENDUS.length - manque.length) / ATTENDUS.length);
    $('c-jauge').value = pct;
    $('c-pct').textContent = pct + ' %';
    // Rappel dans l'onglet Accueil, tant que le profil n'est pas complet.
    $('mp-pct').textContent = pct + '\u00a0%';
    $('mp-jauge').value = pct;
    $('mp-completer').hidden = manque.length === 0;
    tete();
    if (etatPlis) etatPlis();
  };

  /* ---------- Modifications pas encore enregistrées ---------- */
  var remplissage = false;
  var modifie = false;
  var marquerModifie = function (oui) {
    modifie = oui;
    $('c-modifie').hidden = !oui;
  };
  window.addEventListener('beforeunload', function (e) {
    if (!modifie) return;
    e.preventDefault();
    e.returnValue = '';
  });

  /* ---------- Les 4 parties du profil en menus déroulants ---------- */
  var plis = Array.prototype.slice.call(form.querySelectorAll('details.compte-pli'));
  // Montre l'onglet de Mon profil qui contient cet élément (assets/js/profil-onglets.js).
  var versOnglet = function (el) { if (window.ImpactProfil) window.ImpactProfil.vers(el); };
  var ouvrirPli = function (el) {
    versOnglet(el);
    var d = el && el.closest ? el.closest('details.compte-pli') : null;
    if (d && !d.open) d.open = true;
  };
  var manquantsDans = function (d) {
    var n = 0;
    // Champ caché dans la partie elle-même (un onglet fermé autour ne compte pas, sinon un profil vide passait « Complet »).
    var cache = function (el) { var h = el.closest('[hidden]'); return !!h && d.contains(h); };
    d.querySelectorAll('input[required]:not([type="file"]), select[required], textarea[required]').forEach(function (el) {
      if (!cache(el) && !String(el.value || '').trim()) n++;
    });
    if (ecoleAutre && d.contains(ecoleAutre) && !cache(ecoleAutre) && !ecoleAutre.value.trim()) n++;
    if (d.querySelector('input[name="recherche"]') && !d.querySelector('input[name="recherche"]:checked')) n++;
    return n;
  };
  var etatPlis = function () {
    plis.forEach(function (d) {
      var etat = d.querySelector('[data-etat]');
      if (!etat) return;
      var vis = d.querySelector('#c-visible');
      var ok, t;
      etat.classList.remove('neutre');
      if (d.hasAttribute('data-facultatif')) {
        var rempli = QUESTIONS.filter(function (k) { return form.elements[k] && form.elements[k].value.trim(); }).length;
        ok = rempli > 0;
        t = ok ? txt('pli_reponses').replace('%n', rempli) : txt('pli_facultatif');
        if (!ok) etat.classList.add('neutre');
      } else if (vis) { ok = vis.checked; t = ok ? txt('pli_visible') : txt('pli_invisible'); }
      else if (d.id === 'c-g-presenter') {
        // Partie sans champ obligatoire (LinkedIn, un mot sur toi, CV) : jamais « Complet » tant qu'elle est vide.
        var cvOk = (form.elements.cv && form.elements.cv.files && form.elements.cv.files.length) || ($('c-cv-actuel') && !$('c-cv-actuel').hidden);
        var faits = [form.elements.linkedin && form.elements.linkedin.value.trim(), form.elements.presentation && form.elements.presentation.value.trim(), cvOk].filter(Boolean).length;
        ok = faits === 3;
        t = ok ? txt('pli_complet') : faits ? txt('pli_reponses').replace('%n', faits) : txt('pli_facultatif');
        if (!faits) etat.classList.add('neutre');
      } else {
        var n = manquantsDans(d);
        ok = n === 0;
        t = ok ? txt('pli_complet') : (n === 1 ? txt('pli_reste_un') : txt('pli_reste').replace('%n', n));
      }
      etat.textContent = t;
      etat.classList.toggle('ok', ok);
    });
  };
  form.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-suite]') : null;
    if (!b) return;
    var cur = b.closest('details.compte-pli');
    var next = $(b.getAttribute('data-suite'));
    if (cur) cur.open = false;
    if (next) {
      next.open = true;
      next.querySelector('summary').scrollIntoView({ block: 'start', behavior: 'smooth' });
      var premier = next.querySelector('input:not([type="hidden"]), select, textarea');
      if (premier) premier.focus({ preventScroll: true });
    }
  });
  // Lien d'un mail vers une partie du profil (#c-g-visibilite…) : l'ouvrir, une fois l'espace affiché.
  var ouvrirDepuisLien = function () {
    var d = /^#c-g-[a-z]+$/.test(window.location.hash) ? $(window.location.hash.slice(1)) : null;
    if (!d) return;
    ouvrirPli(d.querySelector('summary'));
    d.scrollIntoView({ block: 'start' });
  };

  var remplir = function () {
    remplissage = true;
    var d = profil || {};
    champs.forEach(function (k) {
      var el = form.elements[k];
      if (!el) return;
      if (el.tagName === 'SELECT') choisirValeur(el, d[k] || ''); else el.value = d[k] || '';
    });
    var dispo = /^(\d{4})-(\d{2})$/.exec(d.disponibilite || '');
    choisirValeur(form.elements.dispo_mois, dispo ? dispo[2] : '');
    choisirValeur(form.elements.dispo_annee, dispo ? dispo[1] : '');
    choisirValeur(selEcole, d.ecole || '');
    if (ecoleAutre) ecoleAutre.value = d.ecole_autre || '';
    var cherche = d.recherche || [];
    form.querySelectorAll('input[name="recherche"]').forEach(function (c) { c.checked = cherche.indexOf(c.value) !== -1; });
    $('c-visible').checked = !!d.visible_entreprises;
    if ($('c-alerte')) $('c-alerte').checked = d.alerte_offres !== false;
    afficherCv();
    remplissage = false;
    marquerModifie(false);
    tableau();
  };

  var chargerProfil = function () {
    return sb.from('etudiants').select('*').eq('id', utilisateur.id).maybeSingle().then(function (r) {
      if (r.error) { message(msgProfil, txt('erreur_chargement'), 'erreur'); profil = null; }
      else profil = r.data;
      remplir();
    });
  };

  // Profil en 30 secondes enregistré dans la carte (demarrage.js) : le formulaire se remplit avec.
  document.addEventListener('impact:profil', function () { if (utilisateur) chargerProfil(); });

  /* ---------- Mes candidatures (lot 2, « Postuler en un clic ») ---------- */
  var chargerCandidatures = function () {
    var liste = $('c-cand-liste');
    var vide = $('c-cand-vide');
    var msg = $('c-msg-cand');
    if (!liste) return;
    sb.from('candidatures').select('id, cible_nom, page, statut, cree_le').order('cree_le', { ascending: false }).then(function (r) {
      if (r.error) { message(msg, txt('cand_erreur'), 'erreur'); return; }
      var rows = r.data || [];
      while (liste.firstChild) liste.removeChild(liste.firstChild);
      liste.hidden = rows.length === 0;
      vide.hidden = rows.length > 0;
      if ($('c-cand-n')) $('c-cand-n').textContent = rows.length;
      var statuts = T.cand_statuts || {};
      var etapes = T.cand_etapes || ['1', '2', '3', '4'];
      var rang = { envoyee: 0, transmise: 1, entretien: 2, retenue: 3, non_retenue: 3 };
      var fmt;
      try { fmt = new Intl.DateTimeFormat(langue, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { fmt = null; }
      rows.forEach(function (c) {
        var li = document.createElement('li');
        li.className = 'cand';
        var titre = document.createElement(c.page ? 'a' : 'span');
        titre.className = 'cand-nom';
        titre.textContent = c.cible_nom;
        if (c.page) titre.href = c.page;
        var date = document.createElement('span');
        date.className = 'cand-date';
        var d = new Date(c.cree_le);
        date.textContent = txt('cand_le') + ' ' + (fmt ? fmt.format(d) : d.toLocaleDateString());
        var haut = document.createElement('div');
        haut.className = 'cand-haut';
        haut.appendChild(titre);
        haut.appendChild(date);
        li.appendChild(haut);
        // Suivi en 4 étapes : envoyée, transmise, entretien, réponse (retenue ou non).
        var ol = document.createElement('ol');
        ol.className = 'cand-etapes cand-' + c.statut;
        ol.setAttribute('aria-label', txt('cand_suivi') + ' : ' + (statuts[c.statut] || c.statut));
        var ici = rang[c.statut] !== undefined ? rang[c.statut] : 0;
        etapes.forEach(function (nomEtape, i) {
          var e = document.createElement('li');
          e.textContent = i === 3 && ici === 3 ? (statuts[c.statut] || nomEtape) : nomEtape;
          if (i < ici) e.className = 'fait';
          if (i === ici) { e.className = 'actuel'; e.setAttribute('aria-current', 'step'); }
          ol.appendChild(e);
        });
        li.appendChild(ol);
        if (c.statut === 'envoyee') {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn small ghost cand-retirer';
          b.textContent = txt('cand_retirer');
          b.addEventListener('click', function () {
            b.disabled = true;
            sb.from('candidatures').delete().eq('id', c.id).then(function (x) {
              if (x.error) { b.disabled = false; message(msg, txt('cand_erreur'), 'erreur'); return; }
              message(msg, txt('cand_retirer_ok'), 'ok');
              chargerCandidatures();
            });
          });
          haut.appendChild(b);
        }
        liste.appendChild(li);
      });
      if (window.location.hash === '#c-candidatures') { versOnglet($('c-candidatures')); $('c-candidatures').scrollIntoView(); }
    });
  };

  /* ---------- Mes favoris ---------- */
  var chargerFavoris = function () {
    var liste = $('c-fav-liste');
    if (!liste) return;
    sb.from('favoris').select('id, cible_type, cible_nom, page, cree_le').order('cree_le', { ascending: false }).then(function (r) {
      var rows = (!r.error && r.data) || [];
      while (liste.firstChild) liste.removeChild(liste.firstChild);
      liste.hidden = rows.length === 0;
      $('c-fav-vide').hidden = rows.length > 0;
      if ($('c-fav-n')) $('c-fav-n').textContent = rows.length;
      rows.forEach(function (f) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = f.page || '#';
        a.textContent = f.cible_nom || f.page;
        var x = document.createElement('button');
        x.type = 'button';
        x.className = 'btn small ghost';
        x.textContent = txt('fav_retirer');
        x.addEventListener('click', function () {
          x.disabled = true;
          sb.from('favoris').delete().eq('id', f.id).then(function () { chargerFavoris(); });
        });
        li.appendChild(a);
        li.appendChild(x);
        liste.appendChild(li);
      });
    });
  };

  /* ---------- Questions aux prochains invités ---------- */
  var chargerQuestions = function () {
    var liste = $('c-q-liste');
    if (!liste) return;
    sb.from('questions_invites').select('id, question, statut, cree_le').order('cree_le', { ascending: false }).limit(10).then(function (r) {
      var rows = (!r.error && r.data) || [];
      while (liste.firstChild) liste.removeChild(liste.firstChild);
      liste.hidden = rows.length === 0;
      rows.forEach(function (q) {
        var li = document.createElement('li');
        var t = document.createElement('p');
        t.textContent = q.question;
        var etat = document.createElement('span');
        etat.className = 'cote-etat ' + q.statut;
        etat.textContent = txt('q_' + q.statut);
        li.appendChild(t);
        li.appendChild(etat);
        if (q.statut === 'nouvelle') {
          var x = document.createElement('button');
          x.type = 'button';
          x.className = 'lien-btn';
          x.textContent = txt('q_retirer');
          x.addEventListener('click', function () { sb.from('questions_invites').delete().eq('id', q.id).then(chargerQuestions); });
          li.appendChild(x);
        }
        liste.appendChild(li);
      });
    });
  };
  var formQ = $('c-form-question');
  if (formQ) {
    formQ.addEventListener('submit', function (e) {
      e.preventDefault();
      var champ = $('c-question');
      var msg = $('c-msg-question');
      var texte = champ.value.trim();
      if (texte.length < 5) { message(msg, txt('q_court'), 'erreur'); champ.focus(); return; }
      var b = formQ.querySelector('button');
      b.disabled = true;
      sb.from('questions_invites').insert({ etudiant_id: utilisateur.id, question: texte.slice(0, 400) }).then(function (r) {
        b.disabled = false;
        if (r.error) { message(msg, txt('q_erreur'), 'erreur'); return; }
        champ.value = '';
        message(msg, txt('q_ok'), 'ok');
        chargerQuestions();
      });
    });
  }

  /* ---------- Badges ---------- */
  var chargerBadges = function () {
    sb.rpc('mes_badges').then(function (r) {
      if (r.error || !r.data) return;
      var d = r.data;
      var eus = (d.signature && d.signature.badges) || [];
      var liste = [['premier', d.premier], ['parrain', eus.indexOf('parrain') !== -1], ['utile', eus.indexOf('utile') !== -1]];
      if (profil && profil.verifie) liste.unshift(['verifie', true]);
      if (eus.indexOf('ambassadeur') !== -1) liste.push(['ambassadeur', true]);
      if (eus.indexOf('equipe') !== -1) liste.push(['equipe', true]);
      var ul2 = $('c-badges-liste');
      while (ul2.firstChild) ul2.removeChild(ul2.firstChild);
      liste.forEach(function (b) {
        var li = document.createElement('li');
        li.className = 'cote-badge' + (b[1] ? ' eu' : '');
        var EMO = { verifie: '✅', premier: '💬', parrain: '🤝', utile: '🏅', ambassadeur: '🎓', equipe: '⭐' };
        li.textContent = (EMO[b[0]] ? EMO[b[0]] + ' ' : '') + txt('b_' + b[0]);
        if (!b[1]) li.title = txt('b_a_gagner');
        ul2.appendChild(li);
      });
      $('c-badges').hidden = false;
    });
  };

  /* ---------- Personnes bloquées (SQL 50) ---------- */
  var chargerBlocages = function () {
    sb.rpc('mes_blocages').then(function (r) {
      var n = r.error ? 0 : Number(r.data) || 0;
      $('c-bloques-n').textContent = String(n);
      $('c-bloques').hidden = !n;
    });
  };
  $('c-debloquer').addEventListener('click', function () {
    var b = $('c-debloquer');
    b.disabled = true;
    sb.rpc('tout_debloquer').then(function () { b.disabled = false; chargerBlocages(); });
  });

  /* ---------- Parrainage ---------- */
  var parrainage = function () {
    var bloc = $('c-parrain');
    if (!bloc || !profil || !profil.code_parrain) return;
    var lien = racine.getAttribute('data-retour').split('?')[0] + '?parrain=' + profil.code_parrain;
    $('c-parrain-lien').value = lien;
    bloc.hidden = false;
    sb.rpc('mes_filleuls').then(function (r) { if (!r.error) $('c-filleuls').textContent = r.data || 0; });
  };
  var copier = $('c-parrain-copier');
  if (copier) {
    copier.addEventListener('click', function () {
      var champ = $('c-parrain-lien');
      var fait = function () { copier.textContent = txt('parrain_copie'); };
      if (navigator.share && window.matchMedia('(max-width: 700px)').matches) {
        navigator.share({ url: champ.value }).catch(function () { /* annulé */ });
        return;
      }
      if (navigator.clipboard) navigator.clipboard.writeText(champ.value).then(fait, function () { champ.select(); });
      else { champ.select(); }
    });
  }

  /* ---------- Bienvenue au retour : les nouveautés depuis la dernière visite ---------- */
  var voteEnAttente = function () {
    var v = null;
    try { v = JSON.parse(window.localStorage.getItem('impact-vote') || 'null'); } catch (e) { v = null; }
    if (!v || typeof v.choix !== 'number' || Date.now() - (v.t || 0) > 864e5) return Promise.resolve(false);
    return sb.rpc('sondage_repondre', { p_sondage: v.sondage, p_choix: v.choix }).then(function (r) {
      try { window.localStorage.removeItem('impact-vote'); } catch (e) { /* rien */ }
      return !r.error;
    });
  };
  var bienvenue = function () {
    var zone = $('c-bienvenue');
    var src = $('c-nouveautes');
    if (!zone || !src) return;
    var N = {};
    try { N = JSON.parse(src.textContent) || {}; } catch (e) { return; }
    var derniere = 0;
    try { derniere = Number(window.localStorage.getItem('impact-visite')) || 0; } catch (e) { /* rien */ }
    var maintenant = Date.now();
    try { window.localStorage.setItem('impact-visite', String(maintenant)); } catch (e) { /* rien */ }
    var depuis = derniere ? new Date(derniere).toISOString().slice(0, 10) : '';
    Promise.all([
      voteEnAttente(),
      sb.rpc('communaute_chiffres').then(function (r) { return r.error ? {} : (r.data || {}); }, function () { return {}; })
    ]).then(function (res) {
      var vote = res[0], C = res[1];
      if (derniere && maintenant - derniere < 6 * 3600e3 && !vote) return;
      var items = [];
      var ajout = function (o) { items.push(o); };
      var itws = (N.interviews || []);
      var neuves = itws.filter(function (i) { return depuis && i.date && i.date > depuis; });
      (neuves.length ? neuves : itws.slice(0, 1)).slice(0, 2).forEach(function (i) {
        ajout({ k: neuves.length ? txt('bv_k_nouveau') + ' · ' + txt(i.article ? 'bv_k_article' : 'bv_k_interview') : txt('bv_k_interview'), t: i.titre, s: i.invite + (i.entreprise ? ' · ' + i.entreprise : ''), url: i.url, yt: i.yt });
      });
      if (vote) ajout({ k: txt('bv_k_vote'), t: txt('bv_vote'), url: '' });
      var auj = new Date().toISOString().slice(0, 10);
      // Évènements de la zone de l'élève seulement (choisie dans Mon agenda, _data/zones.yml), plus les nationaux et en ligne.
      var ZN = { partout: [], zones: [] };
      try { ZN = JSON.parse(document.getElementById('agenda-zones').textContent) || ZN; } catch (e) { /* rien */ }
      var zn = 'idf';
      try { zn = window.localStorage.getItem('impact-zone') || window.localStorage.getItem('impact-zone-auto') || 'idf'; } catch (e) { /* rien */ }
      var normZ = function (x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };
      var defZN = ZN.zones.filter(function (x) { return x.id === zn; })[0];
      var dansZone = function (ville) {
        if (zn === 'france' || !ZN.zones.length) return true;
        var v = normZ(ville);
        if (!v || ZN.partout.some(function (m) { return v.indexOf(m) !== -1; })) return true;
        return !!defZN && defZN.villes.some(function (m) { return v.indexOf(m) !== -1; });
      };
      var evt = (N.evenements || []).filter(function (e) { return e.fin >= auj && dansZone(e.ville); })[0];
      if (evt) {
        var d = new Date(evt.debut + 'T12:00:00');
        ajout({ k: txt('bv_k_evt'), t: evt.titre, s: d.toLocaleDateString(document.documentElement.lang || 'fr', { day: 'numeric', month: 'long' }) + (evt.ville ? ' · ' + evt.ville : ''), url: evt.url });
      }
      var n = function (x) { return Number(x) || 0; };
      if (n(C.eleves) >= 20) ajout({ k: txt('bv_k_commu'), t: txt('bv_commu').replace('%n', n(C.eleves)).replace('%s', n(C.semaine)), url: '' });
      if (n(C.sujets_semaine) > 0) ajout({ k: txt('bv_k_forum'), t: txt('bv_forum').replace('%n', n(C.sujets_semaine)), url: N.forum });
      var jeu = {};
      try { jeu = JSON.parse(window.localStorage.getItem('impact-jeu') || '{}') || {}; } catch (e) { jeu = {}; }
      var a = new Date();
      var num = Math.floor((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(2026, 11, 4)) / 864e5) + 1;
      if (!(jeu.jours && jeu.jours[num] && jeu.jours[num].fini)) ajout({ k: txt('bv_k_jeu'), t: txt('bv_jeu'), url: N.jeu });
      if (!items.length) return;
      var prenom = profil && profil.prenom;
      $('t-bienvenue').textContent = derniere ? (prenom ? txt('bv_retour').replace('%prenom%', prenom) : txt('bv_retour_sans')) : txt('bv_premiere').replace('%prenom%', prenom || '').replace(/,\s*$/, '');
      $('c-bv-depuis').textContent = derniere ? txt('bv_depuis') : txt('bv_nouveautes');
      var ul = $('c-bv-liste');
      while (ul.firstChild) ul.removeChild(ul.firstChild);
      items.slice(0, 5).forEach(function (it) {
        var li = document.createElement('li');
        var box = document.createElement(it.url ? 'a' : 'div');
        box.className = 'bienvenue-item';
        if (it.url) box.href = it.url;
        if (it.yt) {
          var im = document.createElement('img');
          im.src = 'https://i.ytimg.com/vi/' + it.yt + '/mqdefault.jpg';
          im.alt = '';
          im.width = 320; im.height = 180;
          im.loading = 'lazy';
          im.className = 'bienvenue-vignette';
          im.addEventListener('error', function () { im.remove(); });
          box.appendChild(im);
        }
        var c = document.createElement('span');
        c.className = 'bienvenue-txt';
        var k = document.createElement('span'); k.className = 'bienvenue-k'; k.textContent = it.k;
        var t = document.createElement('b'); t.textContent = it.t;
        c.appendChild(k); c.appendChild(t);
        if (it.s) { var sm = document.createElement('span'); sm.className = 'cote-petit'; sm.textContent = it.s; c.appendChild(sm); }
        box.appendChild(c);
        li.appendChild(box);
        ul.appendChild(li);
      });
      zone.hidden = false;
    });
  };
  if ($('c-bv-fermer')) $('c-bv-fermer').addEventListener('click', function () { $('c-bienvenue').hidden = true; });

  var entrer = function (session) {
    if (utilisateur && utilisateur.id === session.user.id && !blocs.espace.hidden) return;
    utilisateur = session.user;
    $('c-qui').textContent = utilisateur.email || '';
    montrer('espace');
    // Décor et effet choisis par l'élève (assets/js/profil-style.js), gardés avec son compte.
    document.dispatchEvent(new CustomEvent('impact:compte', { detail: { style: (utilisateur.user_metadata || {}).style } }));
    // Ce qui débloque les autres décors : points du classement, et évènements passés où l'élève avait un billet.
    Promise.all([
      sb.rpc('classement_top', { p_cursus: '' }).then(function (r) { return r.data || []; }, function () { return []; }),
      sb.from('assos_billets').select('evenement_id, assos_evenements(debut, statut)').then(function (r) { return r.data || []; }, function () { return []; })
    ]).then(function (r) {
      var moi = r[0].filter(function (x) { return x.moi; })[0];
      var evts = r[1].filter(function (b) { var v = b.assos_evenements; return v && v.statut === 'publie' && new Date(v.debut) < new Date(); });
      document.dispatchEvent(new CustomEvent('impact:acquis', { detail: { points: moi ? moi.points : 0, evts: evts.length } }));
    });
    chargerProfil().then(function () { parrainage(); bienvenue(); chargerBadges(); chargerBlocages(); ouvrirDepuisLien(); });
    chargerCandidatures();
    chargerFavoris();
    chargerQuestions();
  };

  var cheminCv = function () { return utilisateur.id + '/cv.pdf'; };

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!utilisateur) return;
    var prenom = form.elements.prenom.value.trim();
    // Les champs marqués required sont obligatoires (LinkedIn, « Un mot sur toi », CV et les 3 questions sont facultatifs) : on signale le premier qui manque, avec son nom.
    var nomDuChamp = function (el) {
      var lab = el.id && form.querySelector('label[for="' + el.id + '"]');
      var leg = el.closest('fieldset.chips, fieldset.compte-dispo');
      var t = leg && leg.querySelector('legend') ? leg.querySelector('legend').textContent : '';
      return ((lab ? lab.textContent : '') + (leg && lab ? ' (' + t + ')' : (lab ? '' : t))).trim();
    };
    var manque = null;
    Array.prototype.some.call(form.querySelectorAll('input[required]:not([type="file"]), select[required], textarea[required]'), function (el) {
      var champAutre = el.closest('[hidden]');
      if (!champAutre && !String(el.value || '').trim()) { manque = el; return true; }
      return false;
    });
    if (manque) { message(msgProfil, txt('champ_manquant').replace('%champ%', nomDuChamp(manque)), 'erreur'); ouvrirPli(manque); manque.focus(); return; }
    if (ecoleAutre && !ecoleAutre.closest('[hidden]') && !ecoleAutre.value.trim()) { message(msgProfil, txt('champ_manquant').replace('%champ%', nomDuChamp(ecoleAutre)), 'erreur'); ouvrirPli(ecoleAutre); ecoleAutre.focus(); return; }
    if (!form.querySelector('input[name="recherche"]:checked')) {
      var ch = form.querySelector('input[name="recherche"]');
      message(msgProfil, txt('champ_manquant').replace('%champ%', nomDuChamp(ch)), 'erreur'); ouvrirPli(ch); ch.focus(); return;
    }
    var lk = form.elements.linkedin.value.trim();
    if (lk && !/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(lk)) { message(msgProfil, txt('linkedin_invalide'), 'erreur'); ouvrirPli(form.elements.linkedin); form.elements.linkedin.focus(); return; }
    var fichier = champCv.files && champCv.files[0];
    if (fichier) {
      var pdf = fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name);
      if (!pdf) { message(msgProfil, txt('cv_pas_pdf'), 'erreur'); return; }
      if (fichier.size > MAX_CV) { message(msgProfil, txt('cv_trop_gros'), 'erreur'); return; }
    }

    var visible = $('c-visible').checked;
    var ligne = {
      id: utilisateur.id,
      prenom: prenom,
      nom: form.elements.nom.value.trim(),
      ecole: selEcole.value,
      ecole_autre: ecoleAutre ? ecoleAutre.value.trim() : '',
      annee: form.elements.annee.value,
      specialite: form.elements.specialite.value,
      recherche: Array.prototype.map.call(form.querySelectorAll('input[name="recherche"]:checked'), function (c) { return c.value; }),
      disponibilite: form.elements.dispo_annee.value + '-' + form.elements.dispo_mois.value,
      duree: form.elements.duree.value,
      zone: form.elements.zone.value.trim(),
      linkedin: lk,
      presentation: form.elements.presentation.value.trim(),
      q_pourquoi: form.elements.q_pourquoi.value.trim().slice(0, 600),
      q_specialite: form.elements.q_specialite.value.trim().slice(0, 600),
      q_apprendre: form.elements.q_apprendre.value.trim().slice(0, 600),
      cv_nom: (profil && profil.cv_nom) || '',
      visible_entreprises: visible,
      consentement_le: visible ? ((profil && profil.visible_entreprises && profil.consentement_le) || new Date().toISOString()) : null,
      langue: langue
    };
    if ($('c-alerte')) ligne.alerte_offres = $('c-alerte').checked;
    if (!profil) {
      try { var code = window.localStorage.getItem('impact-parrain'); if (code) ligne.parraine_par = code; } catch (e) { /* rien */ }
    }

    var bouton = $('c-enregistrer');
    bouton.disabled = true;
    message(msgProfil, txt('enregistrement'));

    var etape = Promise.resolve();
    if (fichier) {
      etape = sb.storage.from(BUCKET).upload(cheminCv(), fichier, { upsert: true, contentType: 'application/pdf', cacheControl: '0' })
        .then(function (r) {
          if (r.error) throw new Error('cv');
          ligne.cv_nom = fichier.name.slice(0, 160);
        });
    }
    etape
      .then(function () {
        return sb.from('etudiants').upsert(ligne).select().maybeSingle().then(function (r) {
          // Base pas encore à jour (script 05 pas lancé) : on enregistre sans les nouvelles colonnes.
          if (r.error && r.error.code === 'PGRST204') {
            delete ligne.alerte_offres;
            delete ligne.parraine_par;
            QUESTIONS.forEach(function (k) { delete ligne[k]; });
            return sb.from('etudiants').upsert(ligne).select().maybeSingle();
          }
          return r;
        });
      })
      .then(function (r) {
        bouton.disabled = false;
        if (r.error) { message(msgProfil, txt('erreur_enregistrement'), 'erreur'); return; }
        profil = r.data || ligne;
        champCv.value = '';
        afficherCv();
        marquerModifie(false);
        tableau();
        parrainage();
        try { if (ligne.parraine_par) window.localStorage.removeItem('impact-parrain'); } catch (e) { /* rien */ }
        message(msgProfil, txt('enregistre'), 'ok');
      })
      .catch(function (err) {
        bouton.disabled = false;
        message(msgProfil, err && err.message === 'cv' ? txt('erreur_cv') : txt('erreur_reseau'), 'erreur');
      });
  });

  var surModif = function (e) {
    if (remplissage) return;
    if (e.target === champCv) afficherCv();
    marquerModifie(true);
  };
  form.addEventListener('input', surModif);
  form.addEventListener('input', etatPlis);
  form.addEventListener('change', etatPlis);
  form.addEventListener('change', surModif);

  $('c-cv-voir').addEventListener('click', function () {
    // Ouvre l'onglet tout de suite (sinon le navigateur le bloque), puis y charge un lien valable 1 minute.
    var onglet = window.open('', '_blank');
    sb.storage.from(BUCKET).createSignedUrl(cheminCv(), 60).then(function (r) {
      if (r.error || !r.data) { if (onglet) onglet.close(); message(msgProfil, txt('erreur_cv_ouvrir'), 'erreur'); return; }
      if (onglet) { onglet.opener = null; onglet.location.href = r.data.signedUrl; }
      else window.location.href = r.data.signedUrl;
    });
  });

  $('c-cv-retirer').addEventListener('click', function () {
    sb.storage.from(BUCKET).remove([cheminCv()]).then(function (r) {
      if (r.error) { message(msgProfil, txt('erreur_cv'), 'erreur'); return; }
      return sb.from('etudiants').update({ cv_nom: '' }).eq('id', utilisateur.id).then(function (r2) {
        if (r2.error) { message(msgProfil, txt('erreur_enregistrement'), 'erreur'); return; }
        if (profil) profil.cv_nom = '';
        afficherCv();
        tableau();
        message(msgProfil, txt('cv_retire'), 'ok');
      });
    });
  });

  /* ---------- 3. Déconnexion et suppression ---------- */
  $('c-deconnexion').addEventListener('click', function () {
    // Hors connexion : les copies des données du compte gardées sur le téléphone sont effacées (sw.js).
    try { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'impact-oublier' }); } catch (err) { /* rien */ }
    sb.auth.signOut().then(function () {
      utilisateur = null; profil = null;
      marquerModifie(false);
      teteOrigine();
      message(msgConnexion, txt('deconnecte'), 'ok');
      montrer('connexion');
    });
  });

  var boutonSuppr = $('c-supprimer');
  var msgSuppr = $('c-msg-supprimer');
  document.addEventListener('impact:style', function (e) {
    if (utilisateur) sb.auth.updateUser({ data: { style: e.detail } }).catch(function () { /* hors connexion : le choix reste jusqu'à la fermeture de la page */ });
  });
  var arme = false;
  boutonSuppr.addEventListener('click', function () {
    if (!arme) {
      arme = true;
      boutonSuppr.textContent = txt('supprimer_confirmer');
      boutonSuppr.classList.add('danger');
      message(msgSuppr, txt('supprimer_attention'), 'erreur');
      window.setTimeout(function () {
        if (!arme) return;
        arme = false;
        boutonSuppr.textContent = txt('supprimer_btn');
        boutonSuppr.classList.remove('danger');
        message(msgSuppr, '');
      }, 10000);
      return;
    }
    arme = false;
    boutonSuppr.disabled = true;
    message(msgSuppr, txt('suppression_en_cours'));
    // Les fichiers ne partent pas avec la ligne de la base : on retire d'abord le CV, puis les fiches et annales déposées.
    sb.storage.from(BUCKET).remove([cheminCv()])
      .then(function () { return sb.storage.from('entraide').list(utilisateur.id, { limit: 1000 }); })
      .then(function (r) {
        var f = ((r && r.data) || []).map(function (x) { return utilisateur.id + '/' + x.name; });
        return f.length ? sb.storage.from('entraide').remove(f) : null;
      })
      .then(function () { return sb.storage.from('membres').list(utilisateur.id, { limit: 100 }); })
      .then(function (r) {
        var f = ((r && r.data) || []).map(function (x) { return utilisateur.id + '/' + x.name; });
        return f.length ? sb.storage.from('membres').remove(f) : null;
      })
      .then(function () { return sb.rpc('supprimer_mon_compte'); })
      .then(function (r) {
        if (r.error) throw r.error;
        return sb.auth.signOut({ scope: 'local' });
      })
      .then(function () {
        utilisateur = null; profil = null;
        marquerModifie(false);
        teteOrigine();
        $('c-fin-texte').textContent = txt('compte_supprime');
        montrer('fin');
      })
      .catch(function () {
        boutonSuppr.disabled = false;
        boutonSuppr.textContent = txt('supprimer_btn');
        boutonSuppr.classList.remove('danger');
        message(msgSuppr, txt('erreur_suppression'), 'erreur');
      });
  });

  /* ---------- 4. Démarrage ---------- */
  var demarre = false;
  sb.auth.onAuthStateChange(function (evenement, session) {
    if (evenement === 'SIGNED_OUT') return;
    if (session && session.user && (!utilisateur || utilisateur.id !== session.user.id)) {
      demarre = true;
      if (/=/.test(window.location.hash) && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      // Supabase conseille de ne pas l'appeler directement dans ce rappel : on attend la fin de l'évènement.
      window.setTimeout(function () { entrer(session); }, 0);
    }
  });
  sb.auth.getSession().then(function (r) {
    if (demarre) return;
    var s = r.data && r.data.session;
    if (s && s.user) entrer(s); else montrer('connexion');
  }).catch(function () { montrer('connexion'); message(msgConnexion, txt('erreur_reseau'), 'erreur'); });
})();
