/* Espace entreprise Impact ESTP (lot 3) : connexion par lien magique, demande d'accès, puis pour les clients
   le vivier (profils visibles), les candidatures transmises par Impact et les profils signalés.
   La sécurité est côté base (supabase/04-comptes-entreprises.sql) : sans validation ET sans accès ouvert par Impact,
   la base ne renvoie aucun profil, aucun CV, aucune candidature, quoi que fasse ce script.
   Aucun HTML écrit depuis ce script (Trusted Types) : uniquement createElement et textContent. */
(function () {
  'use strict';
  var racine = document.getElementById('espace-entreprise');
  if (!racine || !window.supabase || !window.supabase.createClient) return;

  var lireJson = function (id) {
    try { return JSON.parse(document.getElementById(id).textContent) || {}; } catch (e) { return {}; }
  };
  var T = lireJson('entreprise-textes');
  var L = lireJson('entreprise-listes');
  var txt = function (k) { return T[k] || k; };

  var params = new URLSearchParams(window.location.search);
  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  var ouvert = racine.getAttribute('data-ouvert') === 'true' || params.has('essai') || hash.has('access_token') || hash.has('error') || hash.has('token_hash');
  if (!ouvert) {
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        if (/^sb-.+-auth-token$/.test(window.localStorage.key(i) || '')) { ouvert = true; break; }
      }
    } catch (e) { /* stockage bloqué */ }
  }
  if (!ouvert) return;

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte !== undefined && texte !== null && texte !== '') n.textContent = texte;
    return n;
  };
  var vider = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };
  var message = function (m, texte, type) {
    if (!m) return;
    m.textContent = texte || '';
    m.hidden = !texte;
    m.classList.toggle('erreur', type === 'erreur');
    m.classList.toggle('ok', type === 'ok');
  };

  var langue = racine.getAttribute('data-langue') || 'fr';
  var alerte = racine.getAttribute('data-alerte') || '';
  var retour = racine.getAttribute('data-retour');
  if (params.has('essai')) retour += (retour.indexOf('?') === -1 ? '?' : '&') + 'essai';
  var fmtDate;
  try { fmtDate = new Intl.DateTimeFormat(langue, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { fmtDate = null; }
  var dateLisible = function (d) { var x = new Date(d); return fmtDate ? fmtDate.format(x) : x.toLocaleDateString(); };

  var sb = window.supabase.createClient(racine.getAttribute('data-url'), racine.getAttribute('data-cle'), {
    auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  var blocs = { ferme: $('e-ferme'), connexion: $('e-connexion'), demande: $('e-form-demande'), etat: $('e-etat'), espace: $('e-espace') };
  var montrer = function (nom) {
    Object.keys(blocs).forEach(function (k) { if (blocs[k]) blocs[k].hidden = k !== nom; });
    $('e-barre').hidden = nom === 'connexion' || nom === 'ferme';
  };
  var titreOrigine = $('e-tete-titre').textContent;

  var utilisateur = null;
  var compte = null;

  // Prévient d'une action à Impact par mail (au mieux, jamais bloquant).
  var prevenir = function (sujet, champs) {
    if (!alerte) return;
    var corps = { _subject: sujet, _template: 'table', _replyto: (utilisateur && utilisateur.email) || '' };
    Object.keys(champs).forEach(function (k) { corps[k] = champs[k]; });
    fetch(alerte, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(corps) })
      .catch(function () { /* pas grave */ });
  };

  /* ---------- 1. Connexion ---------- */
  var formConnexion = $('e-form-connexion');
  var msgConnexion = $('e-msg-connexion');
  if (hash.has('error')) {
    message(msgConnexion, hash.get('error_code') === 'otp_expired' ? txt('lien_expire') : txt('lien_invalide'), 'erreur');
    if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  // Lien du mail : connexion au clic seulement (les messageries d'entreprise ouvrent les liens pour les analyser).
  var jetonMail = hash.get('token_hash') || '';
  if (window.history.replaceState && jetonMail) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  if (/^[A-Za-z0-9_-]{20,200}$/.test(jetonMail) && $('e-lien-bloc')) {
    $('e-lien-bloc').hidden = false;
    window.setTimeout(function () { $('e-lien-bloc').scrollIntoView({ block: 'center' }); }, 300);
    $('e-lien-ok').addEventListener('click', function () {
      var b = $('e-lien-ok');
      b.disabled = true;
      sb.auth.verifyOtp({ token_hash: jetonMail, type: 'email' })
        .then(function (r) {
          b.disabled = false;
          $('e-lien-bloc').hidden = true;
          message(msgConnexion, r.error ? txt('lien_expire') : '', r.error ? 'erreur' : '');
        })
        .catch(function () { b.disabled = false; message(msgConnexion, txt('lien_invalide'), 'erreur'); });
    });
  }
  formConnexion.addEventListener('focusin', function () { if (window.ImpactTs) window.ImpactTs.preparer('e-ts'); });
  formConnexion.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var champ = $('e-mail');
    var mail = (champ.value || '').trim();
    if (!mail || !champ.checkValidity()) { message(msgConnexion, txt('mail_invalide'), 'erreur'); champ.focus(); return; }
    var bouton = formConnexion.querySelector('button[type="submit"]');
    bouton.disabled = true;
    message(msgConnexion, txt('envoi_en_cours'));
    var ts = window.ImpactTs ? window.ImpactTs.jeton('e-ts') : Promise.resolve('');
    ts.then(function (jt) {
      var opts = { emailRedirectTo: retour, shouldCreateUser: true, data: { langue: langue, role: 'entreprise' } };
      if (jt) opts.captchaToken = jt;
      return sb.auth.signInWithOtp({ email: mail, options: opts });
    })
      .then(function (r) {
        bouton.disabled = false;
        if (window.ImpactTs) window.ImpactTs.reset('e-ts');
        if (r.error) {
          var trop = r.error.status === 429 || /rate limit|security purposes/i.test(r.error.message || '');
          message(msgConnexion, (trop ? txt('trop_de_demandes') : txt('erreur_envoi')) + (r.error.message ? ' (' + r.error.message + ')' : ''), 'erreur');
          return;
        }
        message(msgConnexion, txt('lien_envoye').replace('%mail%', mail), 'ok');
      })
      .catch(function () { bouton.disabled = false; if (window.ImpactTs) window.ImpactTs.reset('e-ts'); message(msgConnexion, txt('erreur_reseau'), 'erreur'); });
  });

  /* ---------- 2. Demande d'accès ---------- */
  var formDemande = $('e-form-demande');
  var msgDemande = $('e-msg-demande');
  formDemande.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!utilisateur) return;
    var manque = Array.prototype.filter.call(formDemande.querySelectorAll('[required]'), function (c) { return !c.value.trim(); })[0];
    if (manque) {
      var lab = formDemande.querySelector('label[for="' + manque.id + '"]');
      message(msgDemande, txt('champ_manquant').replace('%champ%', lab ? lab.textContent : ''), 'erreur');
      manque.focus();
      return;
    }
    var tel = formDemande.elements.telephone.value.trim();
    if (!/^\+?[0-9 .()-]{8,30}$/.test(tel) || tel.replace(/\D/g, '').length < 8) { message(msgDemande, txt('tel_invalide'), 'erreur'); formDemande.elements.telephone.focus(); return; }
    var site = formDemande.elements.site.value.trim();
    if (site && !/^https?:\/\/\S+\.\S+/i.test(site)) { message(msgDemande, txt('site_invalide'), 'erreur'); formDemande.elements.site.focus(); return; }
    var ligne = {
      id: utilisateur.id,
      nom_entreprise: formDemande.elements.nom_entreprise.value.trim(),
      contact_nom: formDemande.elements.contact_nom.value.trim(),
      fonction: formDemande.elements.fonction.value.trim(),
      telephone: tel,
      site: site,
      message: formDemande.elements.message.value.trim()
    };
    var bouton = $('e-demander');
    bouton.disabled = true;
    message(msgDemande, txt('envoi_en_cours'));
    sb.from('entreprises_comptes').insert(ligne).then(function (r) {
      bouton.disabled = false;
      if (r.error) { message(msgDemande, txt('erreur_enregistrement'), 'erreur'); return; }
      prevenir('Demande d\'accès entreprise : ' + ligne.nom_entreprise, {
        'Entreprise': ligne.nom_entreprise, 'Contact': ligne.contact_nom, 'Fonction': ligne.fonction,
        'Téléphone': ligne.telephone, 'E-mail': utilisateur.email || '', 'Site': ligne.site, 'Besoin': ligne.message,
        'À faire': 'Supabase > Table Editor > entreprises_comptes : statut, acces_vivier, acces_jusqu_au, entreprise_id'
      });
      charger();
    });
  });

  /* ---------- 3. États : en attente, refusé, sans offre en cours ---------- */
  var etat = function (prefixe, date) {
    $('e-etat-label').textContent = txt(prefixe + '_label');
    $('e-etat-titre').textContent = txt(prefixe + '_titre');
    $('e-etat-texte').textContent = txt(prefixe + '_texte').replace('%date%', date || '');
    montrer('etat');
  };

  var aujourdhui = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  var charger = function () {
    sb.from('entreprises_comptes').select('*').eq('id', utilisateur.id).maybeSingle().then(function (r) {
      if (r.error) { etat('erreur'); return; }
      compte = r.data;
      // Compte élève (créé depuis Mon profil) : pas de demande entreprise dessus, sinon l'élève perd son agenda et ses assos.
      var eleve = ((utilisateur.user_metadata || {}).role !== 'entreprise') && (!compte || compte.statut !== 'valide');
      try {
        if (eleve) window.localStorage.removeItem('impact-role');
        else window.localStorage.setItem('impact-role', 'entreprise');
        if (compte && compte.statut === 'valide') window.localStorage.setItem('impact-entreprise-ok', utilisateur.id);
      } catch (e) { /* rien */ }
      if (eleve) { $('e-tete-titre').textContent = titreOrigine; etat('eleve'); return; }
      if (!compte) { $('e-tete-titre').textContent = titreOrigine; montrer('demande'); return; }
      $('e-tete-titre').textContent = txt('bonjour').replace('%entreprise%', compte.nom_entreprise || '');
      if (compte.statut === 'refuse') { etat('refuse'); return; }
      if (compte.statut !== 'valide') { etat('attente'); return; }
      var fini = compte.acces_jusqu_au && compte.acces_jusqu_au < aujourdhui();
      var vivierOk = compte.acces_vivier && !fini;
      var fiche = compte.entreprise_id || '';
      if (!vivierOk && !fiche) { etat(fini ? 'fin' : 'sans_acces', fini ? dateLisible(compte.acces_jusqu_au) : ''); return; }
      // Un compte validé relié à sa fiche peut toujours personnaliser sa page (supabase/14-pages-entreprises.sql) ;
      // le vivier, les candidatures et les profils signalés restent réservés aux offres partenaires.
      ['e-tab-vivier', 'e-tab-cand', 'e-tab-interets'].forEach(function (id) { $(id).hidden = !vivierOk; });
      $('e-tab-page').hidden = !fiche;
      if (vivierOk) $('e-acces').textContent = compte.acces_jusqu_au ? txt('acces_jusqu').replace('%date%', dateLisible(compte.acces_jusqu_au)) : txt('acces_ok');
      else $('e-acces').textContent = fini ? txt('page_vivier_fini').replace('%date%', dateLisible(compte.acces_jusqu_au)) : txt('page_sans_vivier');
      montrer('espace');
      choisir($(vivierOk ? 'e-tab-vivier' : 'e-tab-page'));
      if (vivierOk) chargerTout();
      if (fiche) chargerPage(fiche);
    });
  };

  /* ---------- Clé API (onglet Ma page) : créée une fois, affichée une seule fois ---------- */
  if ($('e-api-creer')) {
    $('e-api-creer').addEventListener('click', function () {
      var b = this;
      var msg = $('e-api-msg');
      b.disabled = true;
      msg.hidden = true;
      sb.rpc('ma_cle_api').then(function (r) {
        b.disabled = false;
        if (r.error || !r.data) {
          msg.textContent = r.error && /trop/.test(r.error.message || '') ? txt('api_trop') : txt('api_erreur');
          msg.hidden = false;
          return;
        }
        $('e-api-valeur').value = r.data;
        $('e-api-cle').hidden = false;
        b.hidden = true;
        $('e-api-valeur').select();
      });
    });
    $('e-api-copier').addEventListener('click', function () {
      var v = $('e-api-valeur').value;
      var ok = function () { $('e-api-msg').textContent = txt('api_copiee'); $('e-api-msg').hidden = false; };
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(ok, function () { $('e-api-valeur').select(); });
      else { $('e-api-valeur').select(); }
    });
  }

  /* ---------- 4. L'espace client ---------- */
  var libelle = function (liste, v) {
    var o = (L[liste] || []).filter(function (x) { return x.v === v; })[0];
    return o ? o.l : v;
  };
  var dispoLisible = function (d) {
    var m = /^(\d{4})-(\d{2})$/.exec(d || '');
    if (!m) return '';
    var mois = (L.mois || [])[parseInt(m[2], 10) - 1] || m[2];
    return mois.charAt(0).toUpperCase() + mois.slice(1) + ' ' + m[1];
  };
  var sansAccents = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };

  var COLONNES = 'id, prenom, nom, ecole, ecole_autre, annee, specialite, recherche, disponibilite, duree, zone, linkedin, presentation, cv_nom, verifie, modifie_le';
  // Réponses facultatives du profil et idée jointe à la candidature (supabase/12-questions-profil.sql).
  // Si la base n'a pas encore ces colonnes (erreur 42703), on relit sans elles.
  var QUESTIONS = ['q_pourquoi', 'q_specialite', 'q_apprendre'];
  var avecRepli = function (fabrique, plus, base) {
    return fabrique(plus).then(function (r) { return r.error && r.error.code === '42703' ? fabrique(base) : r; });
  };
  var lireEleves = function (fabrique) { return avecRepli(fabrique, COLONNES + ', ' + QUESTIONS.join(', '), COLONNES); };
  var vivier = [];
  var interets = {};
  var msg = $('e-msg');

  var ouvrirCv = function (eleve) {
    var onglet = window.open('', '_blank');
    sb.storage.from('cv').createSignedUrl(eleve.id + '/cv.pdf', 60).then(function (r) {
      if (r.error || !r.data) { if (onglet) onglet.close(); message(msg, txt('erreur_cv'), 'erreur'); return; }
      if (onglet) { onglet.opener = null; onglet.location.href = r.data.signedUrl; } else window.location.href = r.data.signedUrl;
    });
  };

  var carte = function (eleve, extra) {
    var li = el('li', 'eleve');
    var haut = el('div', 'eleve-haut');
    var nomEl = el('h3', 'eleve-nom', (eleve.prenom + ' ' + eleve.nom).trim());
    if (eleve.verifie) nomEl.appendChild(el('span', 'eleve-verifie', txt('verifie')));
    haut.appendChild(nomEl);
    var ecole = eleve.ecole + (eleve.ecole_autre ? ' (' + eleve.ecole_autre + ')' : '');
    haut.appendChild(el('p', 'eleve-meta', [ecole, libelle('annees', eleve.annee), libelle('specialites', eleve.specialite)].filter(Boolean).join(' · ')));
    li.appendChild(haut);

    var tags = el('p', 'eleve-tags');
    (eleve.recherche || []).forEach(function (r) { tags.appendChild(el('span', 'tag', libelle('recherches', r))); });
    var dispo = dispoLisible(eleve.disponibilite);
    if (dispo) tags.appendChild(el('span', 'tag tag-dispo', txt('des').replace('%date%', dispo) + (eleve.duree ? ' · ' + eleve.duree : '')));
    if (eleve.zone) tags.appendChild(el('span', 'tag tag-zone', eleve.zone));
    li.appendChild(tags);

    if (eleve.presentation) {
      var pres = el('p', 'eleve-pres', eleve.presentation);
      li.appendChild(pres);
      if (eleve.presentation.length > 260) {
        var plus = el('button', 'eleve-plus', txt('lire_plus'));
        plus.type = 'button';
        plus.addEventListener('click', function () {
          var ouvertP = pres.classList.toggle('ouvert');
          plus.textContent = ouvertP ? txt('lire_moins') : txt('lire_plus');
        });
        li.appendChild(plus);
      }
    }
    var reponses = QUESTIONS.filter(function (k) { return eleve[k]; });
    if (reponses.length) {
      var dl = el('dl', 'eleve-reponses');
      reponses.forEach(function (k) {
        dl.appendChild(el('dt', '', txt(k)));
        dl.appendChild(el('dd', '', eleve[k]));
      });
      li.appendChild(dl);
    }
    if (extra) li.appendChild(extra);

    var actions = el('div', 'eleve-actions');
    if (eleve.cv_nom) {
      var cv = el('button', 'btn small pi pi-oeil', txt('voir_cv'));
      cv.type = 'button';
      cv.addEventListener('click', function () { ouvrirCv(eleve); });
      actions.appendChild(cv);
    }
    if (eleve.linkedin) {
      var lk = el('a', 'btn small ghost', 'LinkedIn');
      lk.href = eleve.linkedin;
      lk.target = '_blank';
      lk.rel = 'noopener noreferrer';
      actions.appendChild(lk);
    }
    li.appendChild(actions);
    li.__actions = actions;
    return li;
  };

  var boutonInteret = function (eleve, actions) {
    var b = el('button', 'btn small primary pi pi-valider', txt('interesse'));
    b.type = 'button';
    var fait = function () {
      b.textContent = txt('interesse_fait');
      b.disabled = true;
      b.classList.add('un-clic-fait');
    };
    if (interets[eleve.id]) fait();
    b.addEventListener('click', function () {
      b.disabled = true;
      sb.from('interets').insert({ etudiant_id: eleve.id }).then(function (r) {
        if (r.error && r.error.code !== '23505') { b.disabled = false; message(msg, txt('erreur_action'), 'erreur'); return; }
        interets[eleve.id] = { cree_le: new Date().toISOString() };
        fait();
        $('e-n-interets').textContent = Object.keys(interets).length;
        message(msg, txt('interesse_ok').replace('%prenom%', eleve.prenom), 'ok');
        prevenir('Profil signalé : ' + (eleve.prenom + ' ' + eleve.nom).trim() + ' (' + (compte.nom_entreprise || '') + ')', {
          'Entreprise': compte.nom_entreprise || '', 'Contact': compte.contact_nom || '', 'E-mail': utilisateur.email || '',
          'Élève': (eleve.prenom + ' ' + eleve.nom).trim(), 'École': eleve.ecole, 'À faire': 'Mettre en relation (Supabase > interets)'
        });
        afficherInterets();
      });
    });
    actions.insertBefore(b, actions.firstChild);
  };

  // Vivier avec filtres
  var filtres = { texte: $('e-f-texte'), spe: $('e-f-spe'), annee: $('e-f-annee'), type: $('e-f-type') };
  var afficherVivier = function () {
    var liste = $('e-v-liste');
    vider(liste);
    var q = sansAccents(filtres.texte.value).trim();
    var rows = vivier.filter(function (x) {
      if (filtres.spe.value && x.specialite !== filtres.spe.value) return false;
      if (filtres.annee.value && x.annee !== filtres.annee.value) return false;
      if (filtres.type.value && (x.recherche || []).indexOf(filtres.type.value) === -1) return false;
      if (q) {
        var tout = sansAccents([x.prenom, x.nom, x.ecole, x.ecole_autre, x.zone, x.presentation, x.specialite].join(' '));
        if (q.split(/\s+/).some(function (mot) { return tout.indexOf(mot) === -1; })) return false;
      }
      return true;
    });
    rows.forEach(function (x) {
      var li = carte(x);
      boutonInteret(x, li.__actions);
      liste.appendChild(li);
    });
    $('e-v-vide').hidden = rows.length > 0;
    $('e-v-compte').textContent = txt(rows.length > 1 ? 'n_profils' : 'n_profil').replace('%n%', rows.length);
  };
  Object.keys(filtres).forEach(function (k) {
    filtres[k].addEventListener(k === 'texte' ? 'input' : 'change', afficherVivier);
  });
  $('e-filtres').addEventListener('submit', function (ev) { ev.preventDefault(); });

  var afficherInterets = function () {
    var liste = $('e-i-liste');
    vider(liste);
    var ids = Object.keys(interets);
    var connus = {};
    vivier.forEach(function (x) { connus[x.id] = x; });
    ids.forEach(function (id) {
      var x = connus[id];
      if (!x) return;
      liste.appendChild(carte(x, el('p', 'eleve-quand', txt('signale_le').replace('%date%', dateLisible(interets[id].cree_le)))));
    });
    $('e-i-vide').hidden = liste.children.length > 0;
  };

  // Candidatures transmises par Impact
  var STATUTS = ['transmise', 'entretien', 'retenue', 'non_retenue'];
  var afficherCandidatures = function (cands, eleves) {
    var liste = $('e-c-liste');
    vider(liste);
    var parId = {};
    eleves.forEach(function (x) { parId[x.id] = x; });
    cands.forEach(function (c) {
      var x = parId[c.etudiant_id];
      if (!x) return;
      var bloc = el('div', 'eleve-cand');
      bloc.appendChild(el('p', 'eleve-quand', txt('cand_pour').replace('%cible%', c.cible_nom).replace('%date%', dateLisible(c.cree_le))));
      if (c.message) {
        bloc.appendChild(el('p', 'eleve-message-t', txt('cand_message')));
        bloc.appendChild(el('blockquote', 'eleve-message', c.message));
      }
      if (c.idee) {
        bloc.appendChild(el('p', 'eleve-message-t', txt('cand_idee')));
        bloc.appendChild(el('blockquote', 'eleve-message', c.idee));
      }
      var ligne = el('div', 'eleve-statut');
      var idSel = 'e-st-' + c.id;
      var lab = el('label', '', txt('statut'));
      lab.htmlFor = idSel;
      var sel = el('select');
      sel.id = idSel;
      var noms = T.statuts || {};
      STATUTS.forEach(function (s) {
        var o = el('option', '', noms[s] || s);
        o.value = s;
        if (s === c.statut) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        sel.disabled = true;
        sb.from('candidatures').update({ statut: sel.value }).eq('id', c.id).then(function (r) {
          sel.disabled = false;
          if (r.error) { message(msg, txt('erreur_action'), 'erreur'); sel.value = c.statut; return; }
          c.statut = sel.value;
          message(msg, txt('statut_ok').replace('%prenom%', x.prenom), 'ok');
        });
      });
      ligne.appendChild(lab);
      ligne.appendChild(sel);
      bloc.appendChild(ligne);
      var li = carte(x, bloc);
      var mail = el('a', 'btn small primary pi pi-mail', txt('ecrire'));
      mail.hidden = true;
      li.__actions.insertBefore(mail, li.__actions.firstChild);
      sb.rpc('email_candidat', { candidature: c.id }).then(function (r) {
        if (r.error || !r.data) return;
        mail.href = 'mailto:' + r.data;
        mail.title = r.data;
        mail.hidden = false;
      });
      liste.appendChild(li);
    });
    $('e-c-vide').hidden = liste.children.length > 0;
    $('e-n-cand').textContent = liste.children.length;
  };


  /* ---------- 4 bis. Ma page : encarts personnalisables et questions des élèves ---------- */
  var TYPES = ['actu', 'journee', 'metiers', 'projets', 'profils', 'recrutement', 'chiffres', 'rencontrer', 'liens'];
  var encartsExistants = {};
  var compterPage = function () {
    $('e-n-page').textContent = Object.keys(encartsExistants).filter(function (k) {
      var x = encartsExistants[k]; return x && (x.texte || x.lien);
    }).length;
  };
  var champ = function (parent, id, label, noeud, aide) {
    var f = el('div', 'field' + (noeud.tagName === 'TEXTAREA' ? ' full' : ''));
    var l = el('label', '', label);
    l.htmlFor = id;
    noeud.id = id;
    f.appendChild(l);
    f.appendChild(noeud);
    if (aide) f.appendChild(el('p', 'compte-petit', aide));
    parent.appendChild(f);
    return noeud;
  };
  var formulaireEncart = function (fiche, type) {
    var info = (T.page_types || {})[type] || {};
    var ex = encartsExistants[type] || {};
    var d = el('details', 'e-encart');
    var resume = el('summary', '');
    resume.appendChild(el('span', 'e-encart-nom', info.titre || type));
    var pastille = el('span', 'tag e-encart-etat');
    var majPastille = function () {
      var x = encartsExistants[type];
      var rempli = x && (x.texte || x.lien);
      pastille.textContent = rempli ? txt('page_rempli') : txt('page_vide');
      pastille.classList.toggle('e-rempli', !!rempli);
    };
    majPastille();
    resume.appendChild(pastille);
    d.appendChild(resume);
    var form = el('form', 'e-encart-form');
    form.noValidate = true;
    if (info.aide) form.appendChild(el('p', 'compte-aide full', info.aide));
    var titre = el('input'); titre.type = 'text'; titre.maxLength = 80; titre.placeholder = info.titre || ''; titre.value = ex.titre || '';
    champ(form, 'e-enc-titre-' + type, txt('page_champ_titre'), titre, txt('page_champ_titre_aide'));
    var texte = el('textarea'); texte.maxLength = 1500; texte.rows = 6; texte.placeholder = info.exemple || ''; texte.value = ex.texte || '';
    champ(form, 'e-enc-texte-' + type, txt('page_champ_texte'), texte, type === 'chiffres' ? txt('page_aide_chiffres') : txt('page_aide_texte'));
    var lien = el('input'); lien.type = 'url'; lien.maxLength = 300; lien.placeholder = 'https://'; lien.value = ex.lien || '';
    champ(form, 'e-enc-lien-' + type, txt('page_champ_lien'), lien);
    var lienTxt = el('input'); lienTxt.type = 'text'; lienTxt.maxLength = 60; lienTxt.placeholder = txt('page_champ_lien_texte_ex'); lienTxt.value = ex.lien_texte || '';
    champ(form, 'e-enc-lientxt-' + type, txt('page_champ_lien_texte'), lienTxt);
    var actions = el('div', 'full actions');
    var ok = el('button', 'btn primary pi pi-valider', txt('page_enregistrer')); ok.type = 'submit';
    var vide = el('button', 'btn ghost pi pi-corbeille', txt('page_vider')); vide.type = 'button';
    actions.appendChild(ok);
    actions.appendChild(vide);
    form.appendChild(actions);
    var m = el('p', 'full compte-msg');
    m.setAttribute('role', 'status');
    m.hidden = true;
    form.appendChild(m);
    d.appendChild(form);

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var l = lien.value.trim();
      if (l && !/^https:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(l)) { message(m, txt('page_lien_invalide'), 'erreur'); lien.focus(); return; }
      var ligne = { titre: titre.value.trim(), texte: texte.value.trim(), lien: l, lien_texte: lienTxt.value.trim() };
      ok.disabled = true;
      message(m, txt('envoi_en_cours'));
      var req = encartsExistants[type]
        ? sb.from('entreprises_encarts').update(ligne).eq('entreprise_id', fiche).eq('type', type)
        : sb.from('entreprises_encarts').insert(Object.assign({ entreprise_id: fiche, type: type }, ligne));
      req.then(function (r) {
        ok.disabled = false;
        if (r.error) { message(m, txt('erreur_action'), 'erreur'); return; }
        encartsExistants[type] = ligne;
        majPastille();
        compterPage();
        message(m, txt('page_enregistre'), 'ok');
        prevenir('Page entreprise modifiée : ' + (compte.nom_entreprise || fiche), {
          'Entreprise': compte.nom_entreprise || '', 'Fiche': fiche, 'Encart': info.titre || type,
          'Titre': ligne.titre, 'Texte': ligne.texte, 'Lien': ligne.lien,
          'Si besoin': 'Supabase > Table Editor > entreprises_encarts : masque = true pour cacher cet encart'
        });
      });
    });
    vide.addEventListener('click', function () {
      if (!encartsExistants[type]) { titre.value = ''; texte.value = ''; lien.value = ''; lienTxt.value = ''; return; }
      vide.disabled = true;
      sb.from('entreprises_encarts').delete().eq('entreprise_id', fiche).eq('type', type).then(function (r) {
        vide.disabled = false;
        if (r.error) { message(m, txt('erreur_action'), 'erreur'); return; }
        delete encartsExistants[type];
        titre.value = ''; texte.value = ''; lien.value = ''; lienTxt.value = '';
        majPastille();
        compterPage();
        message(m, txt('page_vide_ok'), 'ok');
      });
    });
    return d;
  };

  var afficherQuestions = function (qs) {
    var liste = $('e-q-liste');
    vider(liste);
    (qs || []).forEach(function (q) {
      var li = el('li', 'e-q');
      li.appendChild(el('p', 'e-q-question', q.question));
      li.appendChild(el('p', 'compte-petit', txt('page_q_le').replace('%date%', dateLisible(q.cree_le))));
      var id = 'e-q-rep-' + q.id;
      var lab = el('label', '', txt('page_q_reponse'));
      lab.htmlFor = id;
      var ta = el('textarea');
      ta.id = id; ta.maxLength = 2000; ta.rows = 4; ta.value = q.reponse || '';
      var b = el('button', 'btn small primary', q.reponse ? txt('page_q_modifier') : txt('page_q_publier'));
      b.type = 'button';
      var m = el('p', 'compte-msg');
      m.hidden = true;
      b.addEventListener('click', function () {
        b.disabled = true;
        sb.rpc('entreprise_repondre', { p_id: q.id, p_reponse: ta.value }).then(function (r) {
          b.disabled = false;
          if (r.error) { message(m, txt('erreur_action'), 'erreur'); return; }
          b.textContent = ta.value.trim() ? txt('page_q_modifier') : txt('page_q_publier');
          message(m, ta.value.trim() ? txt('page_q_ok') : txt('page_q_retiree'), 'ok');
        });
      });
      li.appendChild(lab);
      li.appendChild(ta);
      li.appendChild(b);
      li.appendChild(m);
      liste.appendChild(li);
    });
    $('e-q-vide').hidden = liste.children.length > 0;
  };

  /* ---------- Évènements de l'entreprise (supabase/24-suivre-notifs.sql) ---------- */
  var msgEv = $('e-ev-msg');
  var chargerEvts = function (fiche) {
    sb.from('entreprises_evenements').select('id, titre, debut, fin, lieu').eq('entreprise_id', fiche).eq('statut', 'publie')
      .gte('fin', new Date().toISOString()).order('debut', { ascending: true }).limit(40).then(function (r) {
        if (r.error) return; // SQL 24 pas encore collé : le bloc reste caché
        $('e-evts').hidden = false;
        var ul = $('e-ev-liste');
        vider(ul);
        var fmt = new Intl.DateTimeFormat(document.documentElement.lang || 'fr', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        (r.data || []).forEach(function (x) {
          var li = el('li', 'ae-evt');
          var corps = el('div', 'ae-evt-corps');
          corps.appendChild(el('p', 'ae-evt-t', x.titre));
          corps.appendChild(el('p', 'ae-evt-q', fmt.format(new Date(x.debut)) + (x.lieu ? ' · ' + x.lieu : '')));
          li.appendChild(corps);
          var b = el('button', 'ae-petit-btn', txt('evt_retirer'));
          b.type = 'button';
          b.addEventListener('click', function () {
            if (b.getAttribute('data-ok') !== '1') { b.setAttribute('data-ok', '1'); b.textContent = txt('evt_confirmer'); return; }
            sb.from('entreprises_evenements').update({ statut: 'retire' }).eq('id', x.id).then(function () { chargerEvts(fiche); });
          });
          li.appendChild(b);
          ul.appendChild(li);
        });
      });
  };
  var ficheEvts = '';
  if ($('e-f-evt')) $('e-f-evt').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var titre = $('e-ev-titre').value.trim(), date = $('e-ev-date').value, h1 = $('e-ev-h1').value, h2 = $('e-ev-h2').value;
    if (titre.length < 3) { $('e-ev-titre').focus(); return; }
    if (!date || !h1 || !h2) { (!date ? $('e-ev-date') : !h1 ? $('e-ev-h1') : $('e-ev-h2')).focus(); return; }
    var d = new Date(date + 'T' + h1), f = new Date(date + 'T' + h2);
    if (f <= d) f = new Date(f.getTime() + 864e5);
    var lien = $('e-ev-lien').value.trim();
    if (lien && !/^https:\/\/[^\s<>"]+$/.test(lien)) { $('e-ev-lien').focus(); return; }
    var b = ev.target.querySelector('[type="submit"]');
    b.disabled = true;
    sb.from('entreprises_evenements').insert({ entreprise_id: ficheEvts, titre: titre, debut: d.toISOString(), fin: f.toISOString(), lieu: $('e-ev-lieu').value.trim(), lien: lien, description: $('e-ev-desc').value.trim() }).then(function (r) {
      b.disabled = false;
      if (r.error) { message(msgEv, txt('evt_erreur'), 'erreur'); return; }
      ev.target.reset();
      message(msgEv, txt('evt_ok'), 'ok');
      chargerEvts(ficheEvts);
    });
  });

  var chargerPage = function (fiche) {
    ficheEvts = fiche;
    chargerEvts(fiche);
    $('e-voir-page').href = (racine.getAttribute('data-fiches') || '/entreprises/') + encodeURIComponent(fiche) + '/';
    Promise.all([
      sb.from('entreprises_encarts').select('type, titre, texte, lien, lien_texte, masque').eq('entreprise_id', fiche),
      sb.rpc('ma_page_entreprise')
    ]).then(function (res) {
      var boite = $('e-encarts');
      vider(boite);
      if (res[0].error) { boite.appendChild(el('p', 'compte-aide', txt('page_pas_prete'))); return; }
      encartsExistants = {};
      (res[0].data || []).forEach(function (x) { encartsExistants[x.type] = x; });
      TYPES.forEach(function (ty) { boite.appendChild(formulaireEncart(fiche, ty)); });
      compterPage();
      var d = res[1].data || {};
      var stats = [txt(d.abonnes > 1 ? 'page_abonnes' : 'page_abonne').replace('%n%', d.abonnes || 0)];
      if (d.en_attente) stats.push(txt('page_en_relecture').replace('%n%', d.en_attente));
      $('e-page-stats').textContent = stats.join(' · ');
      afficherQuestions(d.questions);
    }).catch(function () { message(msg, txt('erreur_reseau'), 'erreur'); });
    // Tableau de bord privé (supabase/22-assos-comptes.sql, mes_stats_entreprise) : 30 jours, tendance sur les 30 jours d'avant.
    sb.rpc('mes_stats_entreprise').then(function (r) {
      var x = (r.data || [])[0];
      if (r.error || !x) return;
      var poser = function (id, n, avant, ajout) {
        $(id).textContent = Number(n || 0).toLocaleString(document.documentElement.lang || 'fr');
        var d = $(id + '-d'), texte = '';
        if (ajout != null) { if (Number(ajout) > 0) texte = '+' + ajout; }
        else if (Number(avant) > 0) { var pc = Math.round((Number(n) - Number(avant)) * 100 / Number(avant)); texte = (pc > 0 ? '+' : '') + pc + ' %'; }
        else if (Number(n) > 0) texte = '';
        d.textContent = texte;
        d.className = 'e-stat-d' + (texte.charAt(0) === '+' ? ' e-stat-haut' : texte.charAt(0) === '-' ? ' e-stat-bas' : '');
      };
      poser('e-st-vues', x.vues, x.vues_avant);
      poser('e-st-clics', x.clics, x.clics_avant);
      poser('e-st-cand', x.candidatures, x.candidatures_avant);
      poser('e-st-abonnes', x.abonnes, null, x.abonnes_30j);
      $('e-stats').hidden = false;
    }).catch(function () { /* SQL 22 pas encore collé */ });
  };

  var chargerTout = function () {
    Promise.all([
      lireEleves(function (cols) { return sb.from('etudiants').select(cols).eq('visible_entreprises', true).order('modifie_le', { ascending: false }); }),
      sb.from('interets').select('etudiant_id, cree_le'),
      avecRepli(function (cols) { return sb.from('candidatures').select(cols).order('cree_le', { ascending: false }); },
        'id, etudiant_id, cible_nom, message, idee, statut, cree_le', 'id, etudiant_id, cible_nom, message, statut, cree_le')
    ]).then(function (res) {
      if (res[0].error) { message(msg, txt('erreur_chargement'), 'erreur'); return; }
      vivier = res[0].data || [];
      $('e-n-vivier').textContent = vivier.length;
      interets = {};
      (res[1].data || []).forEach(function (x) { interets[x.etudiant_id] = x; });
      $('e-n-interets').textContent = Object.keys(interets).length;
      afficherVivier();
      afficherInterets();
      var cands = res[2].data || [];
      var ids = cands.map(function (c) { return c.etudiant_id; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
      if (!ids.length) { afficherCandidatures([], []); return; }
      lireEleves(function (cols) { return sb.from('etudiants').select(cols).in('id', ids); }).then(function (r) {
        afficherCandidatures(cands, r.data || []);
      });
    }).catch(function () { message(msg, txt('erreur_reseau'), 'erreur'); });
  };

  // Onglets (flèches gauche/droite au clavier)
  var onglets = Array.prototype.slice.call(racine.querySelectorAll('[role="tab"]'));
  var choisir = function (o) {
    onglets.forEach(function (x) {
      var actif = x === o;
      x.setAttribute('aria-selected', actif ? 'true' : 'false');
      x.tabIndex = actif ? 0 : -1;
      $(x.getAttribute('aria-controls')).hidden = !actif;
    });
    message(msg, '');
  };
  onglets.forEach(function (o) {
    o.addEventListener('click', function () { choisir(o); });
    o.addEventListener('keydown', function (ev) {
      var d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      var vus = onglets.filter(function (x) { return !x.hidden; });
      var i = vus.indexOf(o);
      var n = vus[(i + d + vus.length) % vus.length];
      choisir(n);
      n.focus();
    });
  });

  /* ---------- 5. Démarrage et déconnexion ---------- */
  var entrer = function (session) {
    if (utilisateur && utilisateur.id === session.user.id) return;
    utilisateur = session.user;
    $('e-qui').textContent = utilisateur.email || '';
    charger();
  };
  $('e-deconnexion').addEventListener('click', function () {
    // Hors connexion : les copies des données du compte gardées sur le téléphone sont effacées (sw.js).
    try { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'impact-oublier' }); } catch (err) { /* rien */ }
    sb.auth.signOut().then(function () {
      utilisateur = null; compte = null;
      try { window.localStorage.removeItem('impact-role'); } catch (e) { /* rien */ }
      $('e-tete-titre').textContent = titreOrigine;
      message(msgConnexion, txt('deconnecte'), 'ok');
      montrer('connexion');
    });
  });

  var demarre = false;
  sb.auth.onAuthStateChange(function (evenement, session) {
    if (evenement === 'SIGNED_OUT') return;
    if (session && session.user && (!utilisateur || utilisateur.id !== session.user.id)) {
      demarre = true;
      if (window.location.hash && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      window.setTimeout(function () { entrer(session); }, 0);
    }
  });
  sb.auth.getSession().then(function (r) {
    if (demarre) return;
    var s = r.data && r.data.session;
    if (s && s.user) entrer(s); else montrer('connexion');
  }).catch(function () { montrer('connexion'); message(msgConnexion, txt('erreur_reseau'), 'erreur'); });
})();
