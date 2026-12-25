(function () {
  var langue = (document.documentElement.getAttribute('lang') || 'fr').slice(0, 2);

  // Filtres par langue et par thème (page Interviews), combinés
  var cards = document.querySelectorAll('#cards .card');
  var count = document.getElementById('count');
  var choix = { statut: 'all', langue: 'all', theme: 'all' };
  var attr = { statut: 'data-statut', langue: 'data-langue', theme: 'data-theme-tag' };
  document.querySelectorAll('.filters[data-group]:not([data-target])').forEach(function (group) {
    var g = group.getAttribute('data-group');
    var buttons = group.querySelectorAll('button');
    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        choix[g] = b.getAttribute('data-filter');
        buttons.forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        var n = 0;
        cards.forEach(function (c) {
          var show = Object.keys(choix).every(function (k) {
            // une carte peut avoir plusieurs thèmes séparés par des espaces (ex. « grands-projets studio »)
            return choix[k] === 'all' || (' ' + (c.getAttribute(attr[k]) || '') + ' ').indexOf(' ' + choix[k] + ' ') !== -1;
          });
          c.hidden = !show;
          if (show) n++;
        });
        afficherCompte(n);
      });
    });
  });

  // Nombre d'interviews affichées, dans la langue de la page (textes lus sur la balise #count)
  function afficherCompte(n) {
    if (!count) return;
    count.textContent = '';
    if (n > 0) {
      count.textContent = n + ' ' + (n > 1 ? count.getAttribute('data-plusieurs') : count.getAttribute('data-un'));
      return;
    }
    count.appendChild(document.createTextNode((count.getAttribute('data-aucune') || '') + ' '));
    // Aucun résultat avec le filtre « Publiées » : un bouton remet tous les statuts
    var tous = document.querySelector('.filters[data-group="statut"] button[data-filter="all"]');
    if (tous && choix.statut !== 'all') {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'count-reset';
      b.textContent = count.getAttribute('data-tous-statuts') || 'Voir tous les statuts';
      b.addEventListener('click', function () { tous.click(); });
      count.appendChild(b);
    }
  }

  // Filtres choisis dans l'adresse, par exemple /interviews/?langue=it ou ?statut=post-prod
  var params = new URLSearchParams(window.location.search);
  var filtreDansAdresse = false;
  Object.keys(choix).forEach(function (g) {
    var v = params.get(g);
    if (!v) return;
    var b = document.querySelector('.filters[data-group="' + g + '"] button[data-filter="' + v.replace(/[^a-z0-9-]/gi, '') + '"]');
    if (b) { b.click(); filtreDansAdresse = true; }
  });
  // Sans filtre dans l'adresse, la page Interviews s'ouvre sur les interviews publiées
  if (!filtreDansAdresse) {
    var publiees = document.querySelector('.filters[data-group="statut"] button[data-filter="publiee"]');
    if (publiees) publiees.click();
  }

  // Filtre simple d'une liste (rubriques de la presse écrite)
  document.querySelectorAll('.filters[data-target]').forEach(function (group) {
    var g = group.getAttribute('data-group');
    var items = document.querySelectorAll(group.getAttribute('data-target') + ' > li');
    var buttons = group.querySelectorAll('button');
    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        var f = b.getAttribute('data-filter');
        buttons.forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        items.forEach(function (li) { li.hidden = f !== 'all' && li.getAttribute('data-' + g) !== f; });
      });
    });
  });

  // Page Stages : recherche et filtres des offres (type et lieu), combinés. Ex. /stages/?lieu=etranger ou ?type=alternance
  var listeOffres = document.getElementById('offres-liste');
  var barreOffres = document.getElementById('off-barre');
  if (listeOffres && barreOffres) {
    var offresJobs = Array.prototype.slice.call(listeOffres.querySelectorAll('.job'));
    var sansAccentsO = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
    var textesOffres = offresJobs.map(function (j) { return sansAccentsO(j.textContent.replace(/\s+/g, ' ')); });
    var compteOffres = document.getElementById('off-compte');
    var champOffres = document.getElementById('off-q');
    var etatOffres = { type: 'all', zone: 'all', region: 'all', duree: 'all' };
    // Durée d'une offre : « court » (moins de 6 mois), « six » (6 mois, souvent le TFE), « long » (plus, ou emploi sans durée).
    var classeDuree = function (j) {
      var txtD = j.getAttribute('data-duree') || '';
      var nums = txtD.match(/\d+/g);
      if (!nums) return j.getAttribute('data-type') === 'emploi' ? 'long' : '';
      nums = nums.map(Number);
      if (/\b(an|ans|year|years|jahr|jahre|anno|anni)\b/i.test(txtD)) nums = nums.map(function (n) { return n * 12; });
      var min = Math.min.apply(null, nums), max = Math.max.apply(null, nums);
      // Une offre « 4 à 6 mois » répond à « Moins de 6 mois » et à « 6 mois ».
      var c = [];
      if (min < 6) c.push('court');
      if (min <= 6 && max >= 6) c.push('six');
      if (max > 6) c.push('long');
      return c.join(' ');
    };
    // Offres repliées : logo, titre, type, durée, Postuler et favori ; le bouton « Détails » déplie le reste.
    var replier = function (j) {
      if (j.querySelector('.job-deplier')) return;
      j.setAttribute('data-duree-classe', classeDuree(j));
      var go = j.querySelector('.job-go');
      if (!go) return;
      j.classList.add('job-replie');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'job-deplier';
      b.setAttribute('aria-expanded', 'false');
      b.textContent = listeOffres.getAttribute('data-details') || '+';
      b.addEventListener('click', function () {
        var ouvert = j.classList.toggle('job-replie') === false;
        b.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
        b.textContent = listeOffres.getAttribute(ouvert ? 'data-moins' : 'data-details') || (ouvert ? '−' : '+');
      });
      go.appendChild(b);
    };
    offresJobs.forEach(replier);
    var compterDurees = function () {
      var groupe = barreOffres.querySelector('[data-off="duree"]');
      if (!groupe) return;
      groupe.querySelectorAll('button').forEach(function (b) {
        var v = b.getAttribute('data-filter');
        var s = b.querySelector('.off-n');
        if (s) s.textContent = String(offresJobs.filter(function (j) { return v === 'all' || (' ' + j.getAttribute('data-duree-classe') + ' ').indexOf(' ' + v + ' ') !== -1; }).length);
      });
    };
    compterDurees();
    var choixRegion = document.getElementById('off-region');
    var choisirOffres = function (g, v) {
      var groupe = barreOffres.querySelector('[data-off="' + g + '"]');
      if (!groupe) return;
      var b = groupe.querySelector('button[data-filter="' + v + '"]');
      if (!b) return;
      etatOffres[g] = v;
      groupe.querySelectorAll('button').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
    };
    var appliquerOffres = function () {
      var mots = sansAccentsO(champOffres ? champOffres.value : '').split(/\s+/).filter(Boolean);
      var n = 0;
      offresJobs.forEach(function (j, i) {
        var ok = (etatOffres.type === 'all' || j.getAttribute('data-type') === etatOffres.type) &&
          (etatOffres.zone === 'all' || j.getAttribute('data-zone') === etatOffres.zone) &&
          (etatOffres.region === 'all' || j.getAttribute('data-region') === etatOffres.region) &&
          (etatOffres.duree === 'all' || (' ' + j.getAttribute('data-duree-classe') + ' ').indexOf(' ' + etatOffres.duree + ' ') !== -1) &&
          mots.every(function (m) { return textesOffres[i].indexOf(m) !== -1; });
        j.hidden = !ok;
        if (ok) n++;
      });
      compteOffres.textContent = '';
      if (n > 0) {
        compteOffres.textContent = n + ' ' + compteOffres.getAttribute(n > 1 ? 'data-plusieurs' : 'data-un');
        return;
      }
      compteOffres.appendChild(document.createTextNode(compteOffres.getAttribute('data-aucune') + ' '));
      var r = document.createElement('button');
      r.type = 'button';
      r.className = 'count-reset';
      r.textContent = compteOffres.getAttribute('data-reinit');
      r.addEventListener('click', function () {
        choisirOffres('type', 'all');
        choisirOffres('zone', 'all');
        choisirOffres('duree', 'all');
        etatOffres.region = 'all'; if (choixRegion) choixRegion.value = 'all';
        if (champOffres) champOffres.value = '';
        appliquerOffres();
      });
      compteOffres.appendChild(r);
    };
    barreOffres.querySelectorAll('[data-off]').forEach(function (groupe) {
      var g = groupe.getAttribute('data-off');
      groupe.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () { choisirOffres(g, b.getAttribute('data-filter')); appliquerOffres(); });
      });
    });
    if (champOffres) champOffres.addEventListener('input', appliquerOffres);
    // Tri : ordre d'origine (offres Impact d'abord) ou les plus récentes en premier (date de publication).
    var choixTri = document.getElementById('off-tri');
    var ordreOrigine = offresJobs.slice();
    var trier = function () {
      var liste = choixTri && choixTri.value === 'recentes'
        ? offresJobs.slice().sort(function (a, b) { return (b.getAttribute('data-date') || '').localeCompare(a.getAttribute('data-date') || ''); })
        : ordreOrigine.concat(offresJobs.filter(function (j) { return ordreOrigine.indexOf(j) === -1; }));
      liste.forEach(function (j) { listeOffres.appendChild(j); });
    };
    if (choixTri) choixTri.addEventListener('change', trier);
    // Offres arrivées par l'API (offres-api.js) : on les ajoute aux filtres et aux compteurs des boutons.
    document.addEventListener('impact:offres', function () {
      offresJobs = Array.prototype.slice.call(listeOffres.querySelectorAll('.job'));
      offresJobs.forEach(replier);
      textesOffres = offresJobs.map(function (j) { return sansAccentsO(j.textContent.replace(/\s+/g, ' ')); });
      barreOffres.querySelectorAll('[data-off]').forEach(function (groupe) {
        var g = groupe.getAttribute('data-off');
        if (g === 'duree') return;
        groupe.querySelectorAll('button').forEach(function (b) {
          var v = b.getAttribute('data-filter');
          var n = offresJobs.filter(function (j) { return v === 'all' || j.getAttribute('data-' + g) === v; }).length;
          var s = b.querySelector('.off-n');
          if (s) s.textContent = String(n);
        });
      });
      compterDurees();
      if (choixTri && choixTri.value === 'recentes') trier();
      appliquerOffres();
    });
    // Menu « Région » : choisir une région remet le lieu sur « Partout » (et inversement)
    if (choixRegion) {
      choixRegion.addEventListener('change', function () {
        etatOffres.region = choixRegion.value;
        if (choixRegion.value !== 'all') choisirOffres('zone', 'all');
        appliquerOffres();
      });
      barreOffres.querySelectorAll('[data-off="zone"] button').forEach(function (b) {
        b.addEventListener('click', function () { if (b.getAttribute('data-filter') !== 'all' && etatOffres.region !== 'all') { etatOffres.region = 'all'; choixRegion.value = 'all'; appliquerOffres(); } });
      });
    }
    var paOffres = new URLSearchParams(window.location.search);
    if (paOffres.get('type') || paOffres.get('lieu') || paOffres.get('region')) {
      if (paOffres.get('region') && choixRegion) { choixRegion.value = paOffres.get('region').replace(/[^a-z-]/g, ''); etatOffres.region = choixRegion.value || 'all'; }
      if (paOffres.get('type')) choisirOffres('type', paOffres.get('type').replace(/[^a-z]/g, ''));
      if (paOffres.get('lieu')) choisirOffres('zone', paOffres.get('lieu').replace(/[^a-z]/g, ''));
      appliquerOffres();
    }
  }

  // Lecteur Spotify du podcast chargé seulement au clic (cookies)
  document.querySelectorAll('.pod-lecteur[data-spotify]').forEach(function (z) {
    var src = z.getAttribute('data-spotify') || '';
    var b = z.querySelector('button');
    if (!/^https:\/\/open\.spotify\.com\/embed\//.test(src) || !b) return;
    b.addEventListener('click', function () {
      var f = document.createElement('iframe');
      f.src = src + (src.indexOf('?') === -1 ? '?' : '&') + 'utm_source=generator';
      f.title = z.getAttribute('data-titre') || 'Spotify';
      f.height = '352';
      f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      f.loading = 'lazy';
      z.replaceChildren(f);
      z.classList.add('charge');
    });
  });

  // Extraits vidéo de l'accueil et des interviews : lecture automatique sans le son, sauf sur le site ouvert dans un téléphone (l'image reste).
  if (!document.documentElement.classList.contains('tel-site')) {
    document.querySelectorAll('video[data-auto]').forEach(function (v) {
      v.preload = 'auto';
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () { /* lecture refusée : l'image reste */ });
    });
  }

  // Cartes d'interview : l'extrait vidéo s'anime au survol de la souris (ou au clavier), sans le son.
  if (!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    document.querySelectorAll('.card .thumb-apercu').forEach(function (v) {
      var carte = v.closest('.card');
      var jouer = function () {
        if (!v.src) v.src = v.getAttribute('data-src');
        var pr = v.play();
        if (pr && pr.then) pr.then(function () { v.classList.add('joue'); }).catch(function () { /* l'image reste */ });
      };
      var stop = function () { v.pause(); v.classList.remove('joue'); };
      carte.addEventListener('mouseenter', jouer);
      carte.addEventListener('focus', jouer);
      carte.addEventListener('mouseleave', stop);
      carte.addEventListener('blur', stop);
    });
  }

  // Bouton son des extraits vidéo (accueil, fiche interview) : n'apparaît que si la vidéo a une piste audio.
  document.querySelectorAll('.son-video[data-cible]').forEach(function (b) {
    var v = document.getElementById(b.getAttribute('data-cible'));
    if (!v) return;
    var aDuSon = function () { return v.mozHasAudio || (v.audioTracks && v.audioTracks.length > 0) || v.webkitAudioDecodedByteCount > 0; };
    var verifier = function () { if (aDuSon()) b.hidden = false; };
    v.addEventListener('playing', function () { window.setTimeout(verifier, 800); });
    v.addEventListener('loadedmetadata', verifier);
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      v.muted = !v.muted;
      if (!v.muted) { v.currentTime = 0; v.play().catch(function () { v.muted = true; }); }
      b.setAttribute('aria-pressed', v.muted ? 'false' : 'true');
      b.setAttribute('aria-label', b.getAttribute(v.muted ? 'data-on' : 'data-off'));
      b.classList.toggle('actif', !v.muted);
    });
  });

  // Lecteur YouTube chargé seulement au clic, ou au clic sur un chapitre (démarre au bon moment)
  var lancer = function (p, debut) {
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(p.getAttribute('data-youtube') || '')) return;
    var btn = p.querySelector('button');
    var f = document.createElement('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + p.getAttribute('data-youtube') + '?autoplay=1&rel=0' + (debut ? '&start=' + debut : '');
    f.title = (btn && btn.getAttribute('aria-label')) || p.getAttribute('data-titre') || 'Vidéo';
    f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    f.allowFullscreen = true;
    p.replaceChildren();
    p.appendChild(f);
  };
  document.querySelectorAll('.player[data-youtube]').forEach(function (p) {
    var btn = p.querySelector('button');
    // ?t=225 dans l'adresse (lien vers un chapitre depuis Google) : la vidéo démarre à ce moment-là
    var depart = parseInt(params.get('t'), 10) || 0;
    if (btn) btn.addEventListener('click', function () { lancer(p, depart); });
  });
  document.querySelectorAll('.chapters a[data-debut]').forEach(function (a) {
    var p = document.querySelector('.player[data-youtube]');
    if (!p) return;
    a.addEventListener('click', function (e) {
      e.preventDefault();
      lancer(p, parseInt(a.getAttribute('data-debut'), 10) || 0);
      p.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  // Objet du message prérempli depuis l'adresse, par exemple /contact/?objet=Lancer%20Impact%20dans%20mon%20%C3%A9cole
  var objet = document.getElementById('c-objet');
  if (objet) {
    var voulu = params.get('objet');
    if (voulu) {
      var trouve = Array.prototype.some.call(objet.options, function (o) {
        if (o.value.toLowerCase() === voulu.toLowerCase()) { o.selected = true; return true; }
        return false;
      });
      if (!trouve) {
        var opt = new Option(voulu.slice(0, 120), voulu.slice(0, 120), true, true);
        objet.add(opt, objet.options[1] || null);
      }
    }
    // ?offre=… (bouton « Postuler » d'une offre de stage) : l'offre est ajoutée au message et à l'objet du mail
    var offre = document.getElementById('c-offre');
    var offreVoulue = (params.get('offre') || '').slice(0, 160);
    if (offre && offreVoulue) offre.value = offreVoulue;
    var sujet = document.querySelector('#form-contact input[name="_subject"]');
    var majSujet = function () { if (sujet && objet.value) sujet.value = 'Impact ESTP, contact : ' + objet.value + (offreVoulue ? ' (' + offreVoulue + ')' : '') + (langue !== 'fr' ? ' (' + langue.toUpperCase() + ')' : ''); };
    objet.addEventListener('change', majSujet);
    majSujet();
  }

  // Page « Merci » : texte adapté au formulaire envoyé (?formulaire=vivier, equipe, contact ou newsletter)
  var merci = document.getElementById('merci-texte');
  if (merci) {
    var envoye = params.get('formulaire');
    if (envoye && /^[a-z]+$/.test(envoye) && merci.getAttribute('data-' + envoye)) merci.textContent = merci.getAttribute('data-' + envoye);
  }

  // Bulle « Une question ? » : envoi sans quitter la page (FormSubmit AJAX), sinon envoi classique
  var bulle = document.getElementById('bulle-q');
  if (bulle) {
    var bForm = bulle.querySelector('form');
    var bEtat = bulle.querySelector('.bulle-q-etat');
    // Le choix entre l'Assistant et le message à l'équipe (et le focus) est fait par assistant.js quand l'Assistant est en ligne.
    if (!document.getElementById('assistant')) {
      bulle.addEventListener('toggle', function () {
        if (bulle.open) { var ta = bulle.querySelector('textarea'); if (ta) ta.focus(); }
      });
    }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && bulle.open) bulle.open = false; });
    bForm.addEventListener('submit', function (e) {
      if (!window.fetch || !window.FormData) return;
      e.preventDefault();
      var bouton = bForm.querySelector('button[type="submit"]');
      bouton.disabled = true;
      bEtat.textContent = bEtat.getAttribute('data-envoi');
      var donnees = {};
      new FormData(bForm).forEach(function (v, k) { if (k !== '_next') donnees[k] = v; });
      fetch(bForm.getAttribute('data-ajax'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(donnees) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (r) {
          if (r && (r.success === true || r.success === 'true')) { bEtat.textContent = bEtat.getAttribute('data-ok'); bForm.reset(); }
          else throw new Error('ko');
        })
        .catch(function () { bEtat.textContent = bEtat.getAttribute('data-ko'); })
        .then(function () { bouton.disabled = false; });
    });
  }

  // Liens vers d'autres sites (réseaux sociaux, YouTube, partenaires) ouverts dans un nouvel onglet
  document.querySelectorAll('a[href^="http"]').forEach(function (a) {
    if (a.hostname && a.hostname !== window.location.hostname) {
      a.target = '_blank';
      var rel = (a.getAttribute('rel') || '').split(' ').filter(Boolean);
      if (rel.indexOf('noopener') === -1) rel.push('noopener');
      a.setAttribute('rel', rel.join(' '));
    }
  });

  // Champ « Si autre, laquelle ? » affiché seulement quand il sert
  document.querySelectorAll('select[data-autre]').forEach(function (s) {
    var champ = document.getElementById(s.getAttribute('data-autre') + '-champ');
    if (!champ) return;
    var maj = function () {
      var v = s.value || '';
      champ.hidden = !(v === 'Autre école' || v === "École à l'étranger" || v === 'Autre INSA' || v === 'Université (licence, master)');
    };
    s.addEventListener('change', maj);
    maj();
  });

  // Formulaires qui s'ouvrent tout seuls à une date (newsletter : « newsletter_ouverture » dans _config.yml)
  document.querySelectorAll('form[data-ouverture][action]').forEach(function (form) {
    var d = new Date();
    var auj = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    if (auj < form.getAttribute('data-ouverture')) return;
    var champs = form.querySelector(':scope > fieldset[disabled]');
    if (champs) champs.disabled = false;
    var note = form.querySelector('.form-closed');
    if (note) note.remove();
  });

  // Vérification de la taille des pièces jointes avant l'envoi
  document.querySelectorAll('form.js-form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      var err = form.querySelector('[data-err]');
      var trop = Array.prototype.filter.call(form.querySelectorAll('input[type="file"]'), function (input) {
        var max = parseFloat(input.getAttribute('data-max-mo') || '5') * 1024 * 1024;
        return input.files && input.files[0] && input.files[0].size > max;
      });
      if (trop.length && err) {
        e.preventDefault();
        err.textContent = form.getAttribute('data-err-fichier') || 'Un fichier dépasse 5 Mo. Enregistre-le en PDF plus léger et réessaie.';
        err.hidden = false;
        trop[0].focus();
        return;
      }
      // Vivier : copie de l'inscription dans le Google Sheets privé de l'association (adresse « vivier_sheets » de _config.yml)
      var sheets = form.getAttribute('data-sheets');
      if (sheets && /^https:\/\/script\.google\.com\//.test(sheets) && navigator.sendBeacon) {
        var champs = new URLSearchParams();
        new FormData(form).forEach(function (v, k) {
          if (typeof v === 'string' && (k.charAt(0) !== '_' || k === '_honey')) champs.append(k, v);
        });
        try { navigator.sendBeacon(sheets, champs); } catch (x) {}
      }
    });
  });

  // Newsletter Brevo : inscription sans quitter le site (Brevo répond en JSON), puis page Merci « confirme ton inscription »
  var NL_MERCI = { fr: '/merci/?formulaire=inscription', en: '/en/merci/?formulaire=inscription', it: '/it/merci/?formulaire=inscription', de: '/de/merci/?formulaire=inscription', es: '/es/merci/?formulaire=inscription', pt: '/pt/merci/?formulaire=inscription', tr: '/tr/merci/?formulaire=inscription', sq: '/sq/merci/?formulaire=inscription', hi: '/hi/merci/?formulaire=inscription', pl: '/pl/merci/?formulaire=inscription' };
  var nlForm = document.querySelector('form[data-brevo]');
  if (nlForm && window.fetch) {
    nlForm.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      e.preventDefault();
      var err = nlForm.querySelector('[data-err]');
      var bouton = nlForm.querySelector('button[type="submit"]');
      if (err) err.hidden = true;
      if (bouton) bouton.disabled = true;
      var donnees = new FormData(nlForm);
      donnees.append('isAjax', '1');
      fetch(nlForm.action, { method: 'POST', body: donnees, mode: 'cors' })
        .then(function (r) { return r.json(); })
        .then(function (rep) {
          if (rep && rep.success) { window.location.assign(NL_MERCI[document.documentElement.lang] || NL_MERCI.fr); return; }
          var msg = '';
          if (rep && rep.errors) { for (var k in rep.errors) { if (rep.errors.hasOwnProperty(k)) { msg = String(rep.errors[k]); break; } } }
          if (err) { err.textContent = msg || 'Oups, réessaie dans un instant.'; err.hidden = false; }
          if (bouton) bouton.disabled = false;
        })
        .catch(function () { nlForm.submit(); });
    });
  }

  // Parties dépliables : un lien vers #offres (ou un titre à l'intérieur) ouvre la bonne partie
  var ouvrirDepuisAdresse = function () {
    var id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    var cible = document.getElementById(id);
    if (!cible) return;
    var ouvert = false;
    for (var d = cible.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
      if (!d.open) { d.open = true; ouvert = true; }
    }
    if (ouvert) cible.scrollIntoView({ block: cible.classList.contains('job') || cible.classList.contains('evt') ? 'center' : 'start' });
  };
  ouvrirDepuisAdresse();
  window.addEventListener('hashchange', ouvrirDepuisAdresse);

  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Chiffres qui défilent jusqu'à leur valeur, l'un après l'autre (Timo, 23 déc. 2026), quand leur bandeau arrive à l'écran.
  // Le texte autour du nombre est gardé (« +50 000 », « ×2,7 »), avec ses séparateurs.
  if (!calme) {
    var preparer = function (el) {
      var texte = el.textContent, m = texte.match(/\d[\d\s.,\u00a0\u202f]*/);
      if (!m) return null;
      var brut = m[0].trim(), dec = brut.match(/^\d+[.,](\d{1,2})$/);
      var fin = dec ? Number(brut.replace(',', '.')) : Number(brut.replace(/\D/g, ''));
      var sep = dec ? '' : (brut.match(/\D/) || [''])[0], virgule = dec ? brut.replace(/\d/g, '') : '';
      if (!(fin > 1)) return null;
      var ecrire = function (v) {
        var t = dec ? v.toFixed(dec[1].length).replace('.', virgule) : String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, sep);
        el.textContent = texte.replace(brut, t);
      };
      el.setAttribute('aria-label', texte);
      ecrire(0);
      return function (suite) {
        var debut = null, duree = 800;
        var pas = function (ts) {
          if (debut === null) debut = ts;
          var k = Math.min(1, (ts - debut) / duree);
          if (k < 1) { ecrire(fin * (1 - Math.pow(1 - k, 3))); window.requestAnimationFrame(pas); return; }
          el.textContent = texte;
          suite();
        };
        window.requestAnimationFrame(pas);
      };
    };
    document.querySelectorAll('.stats').forEach(function (bande) {
      if (!('IntersectionObserver' in window)) return;
      var suite = [].map.call(bande.querySelectorAll('.num'), preparer).filter(Boolean);
      var suivant = function () { var f = suite.shift(); if (f) f(suivant); };
      var obsChiffres = new IntersectionObserver(function (entrees) {
        if (entrees.some(function (e) { return e.isIntersecting; })) { obsChiffres.disconnect(); window.setTimeout(suivant, 200); }
      }, { threshold: 0.4 });
      obsChiffres.observe(bande);
    });
  }

  // Rangées de filtres qu'on fait glisser sur téléphone : le fondu à droite disparaît quand on est au bout
  document.querySelectorAll('.filters').forEach(function (rangee) {
    var maj = function () { rangee.classList.toggle('au-bout', rangee.scrollLeft + rangee.clientWidth >= rangee.scrollWidth - 4); };
    rangee.addEventListener('scroll', maj, { passive: true });
    window.addEventListener('resize', maj);
    maj();
  });

  // Sections de l'accueil qui apparaissent quand on fait défiler la page
  var aReveler = document.querySelectorAll('.reveal');
  if (!calme && aReveler.length && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-reveal');
    var obs = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('vu'); obs.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    aReveler.forEach(function (el) { obs.observe(el); });
  }

  // Menu des langues : se referme avec Échap ou en cliquant ailleurs
  var menuLangue = document.querySelector('.lang-menu');
  if (menuLangue) {
    document.addEventListener('click', function (e) { if (menuLangue.open && !menuLangue.contains(e.target)) menuLangue.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menuLangue.open) { menuLangue.open = false; menuLangue.querySelector('summary').focus(); } });
  }

  // Paramètres du site : thème clair / sombre (clair par défaut) et lecture auto des vidéos, retenus dans ce navigateur
  var racineR = document.documentElement;
  var boutonsTheme = document.querySelectorAll('[data-theme-choix]');
  var majTheme = function () {
    var sombre = racineR.getAttribute('data-theme') === 'sombre';
    boutonsTheme.forEach(function (b) { b.setAttribute('aria-pressed', (b.getAttribute('data-theme-choix') === 'sombre') === sombre ? 'true' : 'false'); });
  };
  boutonsTheme.forEach(function (b) {
    b.addEventListener('click', function () {
      var sombre = b.getAttribute('data-theme-choix') === 'sombre';
      if (sombre) racineR.setAttribute('data-theme', 'sombre'); else racineR.removeAttribute('data-theme');
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', sombre ? '#0b1a1f' : '#eff5f1');
      try { window.localStorage.setItem('theme', sombre ? 'sombre' : 'clair'); } catch (e) {}
      majTheme();
    });
  });
  majTheme();
  // /mon-profil/?reglages (anciens liens) : ouvre l'onglet Compte
  var ouvrirCompte = function () {
    var d = document.getElementById('c-compte');
    if (!d) return false;
    if (window.ImpactProfil) window.ImpactProfil.montrer('compte');
    var r = document.querySelector('details.reglages-site'); if (r) r.open = false;
    d.scrollIntoView({ block: 'center' });
    return true;
  };
  if (/[?&]reglages\b/.test(window.location.search)) window.setTimeout(ouvrirCompte, 600);
  // Paramètres : « Revoir le guide » (appli). L'interrupteur des notifications est géré par notifs.js.
  var btnGuide = document.getElementById('regl-guide');
  if (btnGuide) btnGuide.addEventListener('click', function () {
    try { window.localStorage.removeItem('impact-guide'); window.localStorage.removeItem('autoplay'); } catch (e) {}
    window.location.href = btnGuide.closest('header').querySelector('.brand, a[rel="home"], a').getAttribute('href') || '/';
  });

  // Paramètres : se déconnecter en un geste (Timo, 14 déc. 2026). Session effacée sur l'appareil, puis fin de session côté Supabase (au mieux).
  var btnSortie = document.getElementById('regl-sortie');
  if (btnSortie) btnSortie.addEventListener('click', function () {
    btnSortie.disabled = true;
    var cfg = {}, jeton = null, cle = 'sb-unongkmijrgveiwumrmt-auth-token';
    try { cfg = JSON.parse((document.getElementById('postuler-config') || {}).textContent || '{}'); } catch (e) {}
    try { jeton = (JSON.parse(window.localStorage.getItem(cle) || 'null') || {}).access_token; } catch (e) {}
    try {
      [cle, 'impact-role', 'impact-entreprise-ok', 'impact-asso-geree', 'impact-eleve', 'impact-agenda-cours', 'impact-agenda-evts', 'impact-agenda-perso', 'impact-agenda-miens'].forEach(function (k) { window.localStorage.removeItem(k); });
    } catch (e) {}
    // Accueil de la langue de la page, pris dans une liste fixe (jamais une adresse lue dans la page).
    var accueil = ({ fr: '/', en: '/en/', it: '/it/', de: '/de/', es: '/es/', pt: '/pt/', tr: '/tr/', sq: '/sq/', hi: '/hi/', pl: '/pl/' })[(document.documentElement.getAttribute('lang') || 'fr').slice(0, 2)] || '/';
    var fin = function () { window.location.href = accueil; };
    if (!jeton || !cfg.url) { fin(); return; }
    var minuteur = window.setTimeout(fin, 2500);
    fetch(cfg.url + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: cfg.cle, Authorization: 'Bearer ' + jeton } })
      .catch(function () {}).then(function () { window.clearTimeout(minuteur); fin(); });
  });

  // Menu du téléphone : bouton « Menu » qui ouvre et ferme la liste des pages
  var boutonMenu = document.querySelector('.menu-toggle');
  var navPrincipale = document.getElementById('nav-principale');
  if (boutonMenu && navPrincipale) {
    var basculerMenu = function (ouvrir) {
      navPrincipale.classList.toggle('ouvert', ouvrir);
      boutonMenu.setAttribute('aria-expanded', ouvrir ? 'true' : 'false');
      boutonMenu.setAttribute('aria-label', boutonMenu.getAttribute(ouvrir ? 'data-fermer' : 'data-ouvrir'));
    };
    boutonMenu.addEventListener('click', function () { basculerMenu(boutonMenu.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && boutonMenu.getAttribute('aria-expanded') === 'true') { basculerMenu(false); boutonMenu.focus(); }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > 900) basculerMenu(false); });
  }

  // Recherche dans tout le site, façon Spotlight : la loupe en haut (ou Ctrl K, ⌘ K, « / ») ouvre la fenêtre.
  // L'index (/recherche.json, une version par langue) est chargé à la première ouverture seulement.
  // Le curseur reste dans le champ : les flèches choisissent un résultat, Entrée l'ouvre.
  var rech = document.getElementById('recherche');
  var boutonRech = document.querySelector('.search-toggle');
  if (rech && boutonRech && typeof rech.showModal === 'function') {
    var champRech = rech.querySelector('input[type="search"]');
    var listeRech = rech.querySelector('.rech-res');
    var statutRech = rech.querySelector('.rech-statut');
    var videRech = rech.querySelector('.rech-vide');
    var corpsRech = rech.querySelector('.rech-corps');
    var svgNS = 'http://www.w3.org/2000/svg';
    var indexRech = null;
    var chargementRech = null;
    var choixRech = -1;
    var optionsRech = [];
    var poids = { page: 3, interview: 2, entreprise: 2, venir: 1, article: 1 };
    var ordreGroupes = ['interview', 'entreprise', 'offre', 'venir', 'evenement', 'article', 'profil', 'page'];
    var parGroupe = 5;
    // minuscules, sans accents (« Énergie » = « energie »)
    var sansAccents = function (s) {
      return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
    };
    var pourChercher = function (s) { return ' ' + sansAccents(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' '; };
    // Fautes de frappe et mots tapés à l'oreille (« kinon » trouve « Quignon ») : forme sonore + 1 ou 2 lettres d'écart
    var son = function (m) {
      return m.replace(/qu/g, 'k').replace(/c([aouklr])/g, 'k$1').replace(/ck/g, 'k').replace(/gn/g, 'n').replace(/ph/g, 'f')
        .replace(/h/g, '').replace(/y/g, 'i').replace(/w/g, 'v').replace(/(.)\1+/g, '$1').replace(/[estxd]$/, '');
    };
    var ecart = function (a, b, max) {
      if (Math.abs(a.length - b.length) > max) return max + 1;
      var prec = [], i, j;
      for (j = 0; j <= b.length; j++) prec[j] = j;
      for (i = 1; i <= a.length; i++) {
        var cour = [i], minL = i;
        for (j = 1; j <= b.length; j++) {
          cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
          if (cour[j] < minL) minL = cour[j];
        }
        if (minL > max) return max + 1;
        prec = cour;
      }
      return prec[b.length];
    };
    var proche = function (e, m) {
      if (m.length < 4) return false;
      var sm = son(m), max = sm.length >= 7 ? 2 : 1;
      if (sm.length < 4) return false;
      for (var i = 0; i < e.sons.length; i++) {
        var w = e.sons[i];
        if (w.length < 4) continue;
        if (w === sm || (w.length > sm.length && w.indexOf(sm) === 0) || ecart(w, sm, max) <= max) return true;
      }
      return false;
    };
    var el = function (tag, classe, texte) {
      var e = document.createElement(tag);
      if (classe) e.className = classe;
      if (texte) e.textContent = texte;
      return e;
    };
    var icone = function (code, taille) {
      var tuile = el('span', 'rech-ic rech-' + code);
      var svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('width', taille);
      svg.setAttribute('height', taille);
      svg.setAttribute('aria-hidden', 'true');
      var use = document.createElementNS(svgNS, 'use');
      use.setAttribute('href', '#ri-' + code);
      svg.appendChild(use);
      tuile.appendChild(svg);
      return tuile;
    };
    // Met en avant les mots trouvés (balises <mark>), sans jamais écrire de HTML
    var surligner = function (texte, mots) {
      var frag = document.createDocumentFragment();
      var n = '', pos = [];
      for (var i = 0; i < texte.length; i++) {
        var c = sansAccents(texte.charAt(i));
        for (var j = 0; j < c.length; j++) { n += c.charAt(j); pos.push(i); }
      }
      var marque = [];
      mots.forEach(function (m) {
        var k = n.indexOf(m);
        while (k !== -1) {
          for (var q = k; q < k + m.length; q++) marque[pos[q]] = true;
          k = n.indexOf(m, k + m.length);
        }
      });
      var debut = 0;
      for (var f = 1; f <= texte.length; f++) {
        if (f === texte.length || !!marque[f] !== !!marque[debut]) {
          var bout = texte.slice(debut, f);
          if (marque[debut]) frag.appendChild(el('mark', '', bout));
          else frag.appendChild(document.createTextNode(bout));
          debut = f;
        }
      }
      return frag;
    };
    var choisir = function (i, defiler) {
      if (!optionsRech.length) { choixRech = -1; champRech.removeAttribute('aria-activedescendant'); return; }
      choixRech = (i + optionsRech.length) % optionsRech.length;
      optionsRech.forEach(function (o, k) { o.setAttribute('aria-selected', k === choixRech ? 'true' : 'false'); });
      var o = optionsRech[choixRech];
      champRech.setAttribute('aria-activedescendant', o.id);
      if (defiler) o.scrollIntoView({ block: 'nearest' });
    };
    var ligne = function (r, mots, grande) {
      var a = el('a', 'rech-lien' + (grande ? ' rech-top' : ''));
      a.href = r.e.u;
      a.id = 'rech-o-' + optionsRech.length;
      a.setAttribute('role', 'option');
      a.setAttribute('tabindex', '-1');
      a.appendChild(icone(r.e.c, grande ? 26 : 18));
      var txt = el('span', 'rech-txt');
      var t = el('span', 'rech-t');
      t.appendChild(surligner(r.e.t, mots));
      txt.appendChild(t);
      var sous = r.e.s || '';
      if (r.e.c === 'offre' || grande) sous = r.e.k + (sous ? ' · ' + sous : '');
      if (sous) {
        var s = el('span', 'rech-s');
        s.appendChild(surligner(sous, mots));
        txt.appendChild(s);
      }
      a.appendChild(txt);
      a.appendChild(el('span', 'rech-entree', '↵'));
      var k = optionsRech.length;
      a.addEventListener('mousemove', function () { if (choixRech !== k) choisir(k, false); });
      optionsRech.push(a);
      return a;
    };
    var groupe = function (titre) {
      var g = el('div', 'rech-bloc');
      g.setAttribute('role', 'group');
      var h = el('p', 'rech-groupe', titre);
      h.id = 'rech-g-' + listeRech.children.length;
      h.setAttribute('role', 'presentation');
      g.setAttribute('aria-labelledby', h.id);
      g.appendChild(h);
      return g;
    };
    var chercher = function () {
      var brut = champRech.value.trim();
      var mots = pourChercher(brut).trim().split(' ').filter(Boolean);
      if (mots.length > 1) {
        var longs = mots.filter(function (m) { return m.length > 1; });
        if (longs.length) mots = longs;
      }
      listeRech.textContent = '';
      optionsRech = [];
      choixRech = -1;
      statutRech.textContent = '';
      statutRech.className = 'rech-statut';
      videRech.hidden = mots.length > 0;
      champRech.setAttribute('aria-expanded', 'false');
      champRech.removeAttribute('aria-activedescendant');
      if (!mots.length) return;
      if (!indexRech) { statutRech.textContent = rech.getAttribute('data-chargement'); return; }
      // Un mot rare (« bouygues ») compte plus qu'un mot courant (« stage »)
      var rarete = mots.map(function (m) {
        var n = 0;
        indexRech.forEach(function (e) { if (e.nt.indexOf(m) !== -1 || e.ns.indexOf(m) !== -1 || e.nx.indexOf(m) !== -1) n++; });
        return 1 + Math.log((indexRech.length + 1) / (n + 1));
      });
      var res = [];
      var meilleur = 0;
      indexRech.forEach(function (e, ordre) {
        var score = poids[e.c] || 0;
        var trouves = 0;
        for (var i = 0; i < mots.length; i++) {
          var m = mots[i];
          var pts = 0;
          if (e.nt.indexOf(' ' + m) !== -1) pts = 12;
          else if (e.nt.indexOf(m) !== -1) pts = 7;
          else if (e.ns.indexOf(m) !== -1) pts = 4;
          else if (e.nx.indexOf(m) !== -1) pts = 1;
          else if (proche(e, m)) pts = 3;
          if (pts) { trouves++; score += pts * rarete[i]; }
        }
        if (!trouves) return;
        if (trouves > meilleur) meilleur = trouves;
        res.push({ e: e, s: score, n: trouves, o: ordre });
      });
      res = res.filter(function (r) { return r.n === meilleur; });
      res.sort(function (a, b) { return b.s - a.s || a.o - b.o; });
      if (!res.length) {
        statutRech.className = 'rech-statut rech-rien';
        statutRech.textContent = rech.getAttribute('data-aucun') + ' ' + rech.getAttribute('data-g1') + brut + rech.getAttribute('data-g2');
        return;
      }
      if (meilleur < mots.length) {
        statutRech.className = 'rech-statut rech-note';
        statutRech.textContent = rech.getAttribute('data-proches');
      }
      // Meilleur résultat en grand, puis les autres rangés par type (5 par type au plus)
      var haut = groupe(rech.getAttribute('data-meilleur'));
      haut.appendChild(ligne(res[0], mots, true));
      listeRech.appendChild(haut);
      var paquets = {};
      res.slice(1).forEach(function (r) { (paquets[r.e.c] = paquets[r.e.c] || []).push(r); });
      var codes = Object.keys(paquets).sort(function (a, b) {
        return paquets[b][0].s - paquets[a][0].s || ordreGroupes.indexOf(a) - ordreGroupes.indexOf(b);
      });
      codes.forEach(function (c) {
        var g = groupe(rech.getAttribute('data-groupe-' + c) || c);
        paquets[c].slice(0, parGroupe).forEach(function (r) { g.appendChild(ligne(r, mots, false)); });
        listeRech.appendChild(g);
      });
      champRech.setAttribute('aria-expanded', 'true');
      choisir(0, false);
      corpsRech.scrollTop = 0;
      // Pour les lecteurs d'écran : le nombre de résultats
      if (!statutRech.textContent) {
        statutRech.className = 'rech-statut visually-hidden';
        statutRech.textContent = res.length + ' ' + rech.getAttribute(res.length > 1 ? 'data-plusieurs' : 'data-un');
      }
    };
    var chargerRech = function () {
      if (indexRech || chargementRech) return;
      chargementRech = fetch(rech.getAttribute('data-index'), { credentials: 'same-origin' })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) {
          indexRech = d.filter(Boolean).map(function (e) {
            e.nt = pourChercher(e.t);
            e.ns = pourChercher(e.s);
            e.nx = pourChercher(e.k + ' ' + e.x);
            e.sons = (e.nt + e.ns).trim().split(/ +/).filter(function (w) { return w.length > 2; }).map(son);
            return e;
          });
          chercher();
        })
        .catch(function () {
          chargementRech = null;
          statutRech.className = 'rech-statut rech-rien';
          statutRech.textContent = rech.getAttribute('data-erreur');
        });
    };
    var ouvrirRech = function () {
      if (!rech.open) rech.showModal();
      document.documentElement.classList.add('rech-ouverte');
      chargerRech();
      champRech.focus();
      champRech.select();
    };
    var fermerRech = function () { if (rech.open) rech.close(); };
    rech.addEventListener('close', function () { document.documentElement.classList.remove('rech-ouverte'); });
    boutonRech.addEventListener('click', ouvrirRech);
    rech.querySelector('.rech-esc').addEventListener('click', fermerRech);
    rech.querySelector('.rech-annuler').addEventListener('click', fermerRech);
    // Un clic à côté de la fenêtre la ferme ; un clic sur un résultat aussi (la page suivante s'ouvre)
    rech.addEventListener('click', function (e) {
      if (e.target === rech) fermerRech();
      else if (e.target.closest && e.target.closest('.rech-lien, .rech-tuile')) fermerRech();
    });
    champRech.addEventListener('input', chercher);
    rech.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      var o = optionsRech[choixRech];
      if (o) { fermerRech(); window.location.href = o.href; }
    });
    champRech.addEventListener('keydown', function (e) {
      // Échap ferme tout de suite (sinon le champ de recherche se vide d'abord)
      if (e.key === 'Escape') { e.preventDefault(); fermerRech(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!optionsRech.length) return;
        e.preventDefault();
        choisir(choixRech + (e.key === 'ArrowDown' ? 1 : -1), true);
      }
    });
    document.addEventListener('keydown', function (e) {
      var cible = e.target;
      var saisie = cible && (cible.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(cible.tagName));
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.altKey) { e.preventDefault(); ouvrirRech(); }
      else if (e.key === '/' && !saisie && !e.ctrlKey && !e.metaKey && !e.altKey && !rech.open) { e.preventDefault(); ouvrirRech(); }
    });
  }

  // Fiches entreprises : les flèches du clavier passent à la fiche précédente ou suivante
  var ficheNav = document.querySelector('.co-nav');
  if (ficheNav) {
    document.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var cible = e.target;
      if (cible && (cible.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(cible.tagName))) return;
      var lien = e.key === 'ArrowLeft' ? ficheNav.querySelector('[rel="prev"]') : e.key === 'ArrowRight' ? ficheNav.querySelector('[rel="next"]') : null;
      if (lien) window.location.href = lien.href;
    });
  }

  // Petits menus « Ajouter à mon agenda » : se referment quand on clique ailleurs
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.add-cal[open]').forEach(function (d) { if (!d.contains(e.target)) d.open = false; });
  });

  // Agenda : dates du jour au format 2026-10-03, dans le fuseau du visiteur
  var isoJour = function (d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  var maintenant = new Date();
  var jour = isoJour(maintenant);
  var dansJours = function (n) { var d = new Date(maintenant); d.setDate(d.getDate() + n); return isoJour(d); };
  var sansAccents = function (txt) { return (txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); };

  // Étiquette « Nouveau » des interviews : retirée 30 jours après la publication
  document.querySelectorAll('[data-nouveau-jusqua]').forEach(function (el) {
    if (el.getAttribute('data-nouveau-jusqua') < jour) el.remove();
  });

  // Marque les évènements en cours et passés (le site n'est reconstruit qu'à chaque modification)
  document.querySelectorAll('.evt[data-fin], .next-evt[data-fin]').forEach(function (li) {
    var passe = li.getAttribute('data-fin') < jour;
    var enCours = !passe && li.getAttribute('data-debut') <= jour;
    li.classList.toggle('evt-passe', passe);
    var tNow = li.querySelector('.evt-now');
    var tPast = li.querySelector('.evt-past');
    if (tNow) tNow.hidden = !enCours;
    if (tPast) tPast.hidden = !passe;
  });

  // Accueil : les 3 prochains évènements seulement, et le prochain sous la dernière interview
  document.querySelectorAll('.evts[data-limite], .next-evts[data-limite]').forEach(function (liste) {
    var max = parseInt(liste.getAttribute('data-limite'), 10) || 3;
    var n = 0;
    liste.querySelectorAll(':scope > li').forEach(function (li) {
      var garder = !li.classList.contains('evt-passe') && n < max;
      li.hidden = !garder;
      if (garder) n++;
    });
    if (n === 0) { var bloc = liste.closest('section') || liste; bloc.hidden = true; }
  });

  // Agenda : filtres par type, thème, ville, date, recherche
  var agenda = document.getElementById('evt-liste');
  if (agenda) {
    var evts = agenda.querySelectorAll('.evt');
    var compteEvt = document.getElementById('evt-count');
    var filtresEvt = document.getElementById('evt-filtres');
    var etat = { type: 'all', theme: 'all', ville: 'all', periode: 'all', q: '', etudiants: false, gratuit: false, passes: false };
    var periodeOk = function (li) {
      var d = li.getAttribute('data-debut'), f = li.getAttribute('data-fin'), p = etat.periode;
      if (p === 'all') return true;
      if (p === '30' || p === '90') return d <= dansJours(parseInt(p, 10)) && f >= jour;
      return d.slice(0, 7) <= p && f.slice(0, 7) >= p;
    };
    var reinitialiser;
    var appliquer = function (majAdresse) {
      var n = 0, q = sansAccents(etat.q.trim());
      evts.forEach(function (li) {
        var passe = li.classList.contains('evt-passe');
        var types = ' ' + li.getAttribute('data-type') + ' ';
        var themes = ' ' + li.getAttribute('data-themes') + ' ';
        var ok = (etat.type === 'all' || types.indexOf(' ' + etat.type + ' ') !== -1)
          && (etat.theme === 'all' || themes.indexOf(' ' + etat.theme + ' ') !== -1)
          && (etat.ville === 'all' || li.getAttribute('data-ville') === etat.ville)
          && periodeOk(li)
          && (!q || sansAccents(li.getAttribute('data-texte')).indexOf(q) !== -1)
          && (!etat.etudiants || (li.getAttribute('data-public') !== 'professionnels' && li.getAttribute('data-entree') !== 'reserve-ecole'))
          && (!etat.gratuit || li.getAttribute('data-entree') === 'gratuit' || li.getAttribute('data-entree') === 'sur-inscription')
          && (etat.passes || !passe);
        li.hidden = !ok;
        if (ok && !passe) n++;
      });
      agenda.querySelectorAll('.evt-mois').forEach(function (m) {
        m.hidden = !m.querySelector('.evt:not([hidden])');
      });
      if (compteEvt) {
        compteEvt.textContent = '';
        var visibles = agenda.querySelectorAll('.evt:not([hidden])').length;
        if (visibles > 0) {
          compteEvt.textContent = n + ' ' + (n > 1 ? compteEvt.getAttribute('data-plusieurs') : compteEvt.getAttribute('data-un'));
        } else {
          compteEvt.appendChild(document.createTextNode(compteEvt.getAttribute('data-aucun') + ' '));
          var r = document.createElement('button');
          r.type = 'button';
          r.className = 'count-reset';
          r.textContent = compteEvt.getAttribute('data-reset');
          r.addEventListener('click', function () { reinitialiser(); });
          compteEvt.appendChild(r);
        }
      }
      if (majAdresse && window.history && window.history.replaceState) {
        var u = new URLSearchParams();
        ['type', 'theme', 'ville', 'periode'].forEach(function (k) { if (etat[k] !== 'all') u.set(k, etat[k]); });
        if (etat.q) u.set('q', etat.q);
        var qs = u.toString();
        window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
      }
    };
    var boutonsType = filtresEvt.querySelectorAll('[data-evt="type"] button');
    var choisirType = function (v) {
      etat.type = v;
      boutonsType.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-filter') === v ? 'true' : 'false'); });
    };
    boutonsType.forEach(function (b) {
      b.addEventListener('click', function () { choisirType(b.getAttribute('data-filter')); appliquer(true); });
    });
    filtresEvt.querySelectorAll('select[data-evt]').forEach(function (s) {
      s.addEventListener('change', function () { etat[s.getAttribute('data-evt')] = s.value; appliquer(true); });
    });
    var champQ = filtresEvt.querySelector('input[data-evt="q"]');
    if (champQ) champQ.addEventListener('input', function () { etat.q = champQ.value; appliquer(true); });
    filtresEvt.querySelectorAll('input[type="checkbox"][data-evt]').forEach(function (c) {
      c.addEventListener('change', function () { etat[c.getAttribute('data-evt')] = c.checked; appliquer(false); });
    });
    reinitialiser = function () {
      choisirType('all');
      ['theme', 'ville', 'periode'].forEach(function (k) { etat[k] = 'all'; var s = filtresEvt.querySelector('select[data-evt="' + k + '"]'); if (s) s.value = 'all'; });
      etat.q = ''; if (champQ) champQ.value = '';
      ['etudiants', 'gratuit'].forEach(function (k) { etat[k] = false; var c = filtresEvt.querySelector('input[data-evt="' + k + '"]'); if (c) c.checked = false; });
      appliquer(true);
    };
    // Mois déjà passés retirés de la liste « Quand »
    filtresEvt.querySelectorAll('select[data-evt="periode"] option').forEach(function (o) {
      if (/^\d{4}-\d{2}$/.test(o.value) && o.value < jour.slice(0, 7)) o.remove();
    });
    // Filtres choisis dans l'adresse, par exemple /evenements/?type=forum-etudiant&ville=paris
    var pa = new URLSearchParams(window.location.search);
    if (pa.get('type') && filtresEvt.querySelector('[data-evt="type"] button[data-filter="' + pa.get('type').replace(/[^a-z0-9-]/gi, '') + '"]')) choisirType(pa.get('type'));
    ['theme', 'ville', 'periode'].forEach(function (k) {
      var v = pa.get(k), s = filtresEvt.querySelector('select[data-evt="' + k + '"]');
      if (v && s && Array.prototype.some.call(s.options, function (o) { return o.value === v; })) { s.value = v; etat[k] = v; }
    });
    if (pa.get('q') && champQ) { champQ.value = pa.get('q').slice(0, 60); etat.q = champQ.value; }
    // Un lien vers un évènement passé (#evt-…) l'affiche quand même
    var cibleEvt = window.location.hash && document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (cibleEvt && cibleEvt.classList.contains('evt-passe')) {
      etat.passes = true;
      var cp = filtresEvt.querySelector('input[data-evt="passes"]'); if (cp) cp.checked = true;
    }
    appliquer(false);
    // Nombre d'évènements à venir dans le titre de la partie
    var nAVenir = agenda.querySelectorAll('.evt:not(.evt-passe)').length;
    var pastille = document.querySelector('#rdv-secteur .fold-n');
    if (pastille) pastille.textContent = nAVenir;
    // Arrivée sur un évènement précis (accueil, agenda) : on y reste pendant que l'agenda se remplit au-dessus (Timo, 23 déc. 2026).
    if (cibleEvt && cibleEvt.classList.contains('evt')) {
      var pli = cibleEvt.closest('details');
      if (pli) pli.open = true;
      var allerEvt = function () { cibleEvt.scrollIntoView({ block: 'center', behavior: 'instant' }); };
      allerEvt();
      if (window.ResizeObserver) {
        var suiviEvt = new ResizeObserver(allerEvt);
        var gestes = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
        var lacher = function () {
          suiviEvt.disconnect();
          gestes.forEach(function (g) { window.removeEventListener(g, lacher); });
        };
        gestes.forEach(function (g) { window.addEventListener(g, lacher, { passive: true }); });
        suiviEvt.observe(document.body);
        setTimeout(lacher, 6000);
      }
    }
  }

  // Bouton « Apple, Outlook (.ics) » : fichier d'agenda créé dans le navigateur
  var echapperIcs = function (txt) { return (txt || '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); };
  document.querySelectorAll('.ics-link').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var li = a.closest('.evt');
      var d = li.getAttribute('data-debut'), f = li.getAttribute('data-fin');
      var fin = new Date(f + 'T12:00:00'); fin.setDate(fin.getDate() + 1);
      var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var lignes = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Impact ESTP//Agenda//FR', 'CALSCALE:GREGORIAN',
        'BEGIN:VEVENT',
        'UID:' + (a.getAttribute('data-uid') || d) + '@impactestp.fr',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d.replace(/-/g, ''),
        'DTEND;VALUE=DATE:' + isoJour(fin).replace(/-/g, ''),
        'SUMMARY:' + echapperIcs(a.getAttribute('data-titre')),
        'LOCATION:' + echapperIcs(a.getAttribute('data-lieu')),
        'DESCRIPTION:' + echapperIcs(a.getAttribute('data-desc') + (a.getAttribute('data-lien') ? ' ' + a.getAttribute('data-lien') : ''))
      ];
      if (a.getAttribute('data-lien')) lignes.push('URL:' + a.getAttribute('data-lien'));
      lignes.push('END:VEVENT', 'END:VCALENDAR');
      var blob = new Blob([lignes.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var lien = document.createElement('a');
      lien.href = url;
      lien.download = (a.getAttribute('data-uid') || 'evenement') + '.ics';
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      var det = a.closest('details'); if (det) det.open = false;
    });
  });
  // Annuaire des entreprises (page Stages) : filtre par relation avec Impact, interview et siège, tri A-Z / Z-A
  var coBox = document.getElementById('co-filtres');
  var coGrille = document.getElementById('co-grille');
  if (coBox && coGrille) {
    var coCount = document.getElementById('co-count');
    var coEtat = { stage: 'all', relation: 'all', statut: 'all', zone: 'all', tri: 'az', q: '' };
    var coItems = Array.prototype.slice.call(coGrille.children);
    var coMaj = function () {
      var tries = coItems.slice().sort(function (a, b) {
        var r = a.getAttribute('data-nom').localeCompare(b.getAttribute('data-nom'), document.documentElement.lang || 'fr');
        return coEtat.tri === 'za' ? -r : r;
      });
      var n = 0;
      tries.forEach(function (li) {
        var ok = (coEtat.stage === 'all' || li.getAttribute('data-stage') === coEtat.stage) &&
          (coEtat.relation === 'all' || (' ' + li.getAttribute('data-relation') + ' ').indexOf(' ' + coEtat.relation + ' ') !== -1) &&
          (coEtat.statut === 'all' || li.getAttribute('data-statut') === coEtat.statut) &&
          (coEtat.zone === 'all' || li.getAttribute('data-zone') === coEtat.zone) &&
          (!coEtat.q || sansAccents(li.getAttribute('data-nom')).indexOf(sansAccents(coEtat.q).trim()) !== -1);
        li.hidden = !ok;
        if (ok) n++;
        coGrille.appendChild(li);
      });
      if (coCount) {
        coCount.textContent = n ? n + ' ' + coCount.getAttribute(n > 1 ? 'data-plusieurs' : 'data-un') : coCount.getAttribute('data-aucun');
        if (!n) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'count-reset'; b.textContent = coCount.getAttribute('data-reset');
          b.addEventListener('click', function () {
            coEtat.stage = 'all'; coEtat.relation = 'all'; coEtat.statut = 'all'; coEtat.zone = 'all'; coEtat.q = '';
            coBox.querySelectorAll('.filters[data-co] button').forEach(function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-filter') === 'all' ? 'true' : 'false'); });
            var z = coBox.querySelector('[data-co="zone"]'); if (z) z.value = 'all';
            var q = coBox.querySelector('[data-co="q"]'); if (q) q.value = '';
            coMaj();
          });
          coCount.appendChild(document.createTextNode(' '));
          coCount.appendChild(b);
        }
      }
    };
    coBox.querySelectorAll('.filters[data-co]').forEach(function (groupe) {
      var g = groupe.getAttribute('data-co');
      groupe.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          coEtat[g] = btn.getAttribute('data-filter');
          groupe.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === btn ? 'true' : 'false'); });
          coMaj();
        });
      });
    });
    var coQ = coBox.querySelector('[data-co="q"]');
    if (coQ) coQ.addEventListener('input', function () { coEtat.q = coQ.value; coMaj(); });
    ['zone', 'tri'].forEach(function (k) {
      var sel = coBox.querySelector('[data-co="' + k + '"]');
      if (sel) sel.addEventListener('change', function () { coEtat[k] = sel.value; coMaj(); });
    });
  }
  // Profils des étudiants qui cherchent un stage (page Entreprises) : filtres niveau, recherche, lieu, domaine
  var stuBox = document.getElementById('stu-filtres');
  var stuGrille = document.getElementById('stu-grille');
  if (stuBox && stuGrille) {
    var stuCount = document.getElementById('stu-count');
    var stuSelects = stuBox.querySelectorAll('select[data-stu]');
    var stuMaj = function () {
      var n = 0;
      Array.prototype.forEach.call(stuGrille.children, function (li) {
        var ok = Array.prototype.every.call(stuSelects, function (sel) {
          var k = sel.getAttribute('data-stu');
          // une carte peut avoir plusieurs valeurs séparées par des espaces (ex. lieu « france ile-de-france »)
          return sel.value === 'all' || (' ' + (li.getAttribute('data-' + k) || '') + ' ').indexOf(' ' + sel.value + ' ') !== -1;
        });
        li.hidden = !ok;
        if (ok) n++;
      });
      if (!stuCount) return;
      stuCount.textContent = n ? n + ' ' + stuCount.getAttribute(n > 1 ? 'data-plusieurs' : 'data-un') : stuCount.getAttribute('data-aucun');
      if (!n) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'count-reset'; b.textContent = stuCount.getAttribute('data-reset');
        b.addEventListener('click', function () {
          stuSelects.forEach(function (sel) { sel.value = 'all'; });
          stuMaj();
        });
        stuCount.appendChild(document.createTextNode(' '));
        stuCount.appendChild(b);
      }
    };
    stuSelects.forEach(function (sel) { sel.addEventListener('change', stuMaj); });
  }

  // Connexion (Mon profil) : retour, une fois connecté, sur la page d'où l'on venait.
  // La page voulue est gardée 30 minutes (le temps de recevoir le mail ou le code).
  var CLE_APRES = 'impact-apres-connexion';
  var apres = null;
  try { apres = JSON.parse(window.localStorage.getItem(CLE_APRES) || 'null'); } catch (e) { apres = null; }
  if (apres && (typeof apres.u !== 'string' || !/^\/[^\/\\]/.test(apres.u) || !(Date.now() - (apres.t || 0) < 1800000))) {
    try { window.localStorage.removeItem(CLE_APRES); } catch (e) { /* rien */ }
    apres = null;
  }
  // Un lien « Se connecter » marqué data-retour ramène ensuite sur la page où l'on était (ex. fiche entreprise, Suivre).
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('[data-retour]') : null;
    if (!a) return;
    try { window.localStorage.setItem(CLE_APRES, JSON.stringify({ u: window.location.pathname + (a.getAttribute('data-retour') === 'agenda' ? '#agenda-relier' : ''), t: Date.now() })); } catch (e) { /* rien */ }
  });
  // Compte administration (Timo, 23 déc. 2026) : proposé seulement en venant de /administration/ (?espace=administration), jamais aux autres.
  var blocAdmin = document.getElementById('c-admin');
  if (blocAdmin) {
    var parAdmin = /[?&]espace=administration(?:&|$)/.test(window.location.search);
    if (parAdmin && !(apres && /^\/administration\//.test(apres.u))) {
      apres = { u: '/administration/', t: Date.now() };
      try { window.localStorage.setItem(CLE_APRES, JSON.stringify(apres)); } catch (e) { /* rien */ }
    }
    if (parAdmin) {
      blocAdmin.hidden = false;
      document.getElementById('c-tete-label').textContent = 'Administration';
      document.getElementById('c-tete-titre').textContent = 'Votre compte';
      ['#c-types', '.compte-aide', '#c-asso-note'].forEach(function (x) { var n = document.querySelector('#c-form-connexion ' + x); if (n) n.hidden = true; });
    }
  }
  var connecte = function () {
    try { var s = JSON.parse(window.localStorage.getItem('sb-unongkmijrgveiwumrmt-auth-token') || 'null'); return !!(s && s.access_token); } catch (e) { return false; }
  };
  var minuteurApres = null;
  var surveiller = function () {
    clearInterval(minuteurApres);
    if (!apres || !document.getElementById('c-form-connexion')) return;
    var aller = function () {
      clearInterval(minuteurApres);
      // Seulement une page interne connue (pas d'adresse lue telle quelle).
      // Pages permises : administration, gestion ou fiche d'une asso, liste des assos, agenda, fiche d'une entreprise.
      var m = /^\/((?:en|it|de|es|pt|tr|sq|hi|pl)\/)?(administration\/(?:[a-z]{1,20}\/)?|assos\/(?:gerer|fiche|rejoindre)\/|assos\/|evenements\/|entreprises\/[a-z0-9-]{1,80}\/)(\?(?:id|c)=[A-Za-z0-9-]{1,60})?(#agenda-relier)?$/.exec(apres.u);
      try { window.localStorage.removeItem(CLE_APRES); } catch (e) { /* rien */ }
      if (!m) return;
      window.location.replace('/' + ({ 'en/': 'en/', 'it/': 'it/', 'de/': 'de/', 'es/': 'es/', 'pt/': 'pt/', 'tr/': 'tr/', 'sq/': 'sq/', 'hi/': 'hi/', 'pl/': 'pl/' }[m[1]] || '') + m[2].replace(/[^a-z0-9\/-]/g, '') + (m[3] ? m[3].replace(/[^?=A-Za-z0-9-]/g, '') : '') + (m[4] ? '#agenda-relier' : ''));
    };
    if (connecte()) { aller(); return; }
    var n = 0;
    minuteurApres = setInterval(function () {
      if (connecte()) aller();
      else if (++n > 600) clearInterval(minuteurApres);
    }, 1000);
  };
  surveiller();
})();

// Le chiffre du jour du pied de page (Timo, 15 déc. 2026) : un par jour, d'après la date de l'appareil.
(function () {
  var b = document.getElementById('chiffre-jour');
  if (!b || !b.children.length) return;
  var d = new Date();
  var j = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % b.children.length;
  for (var i = 0; i < b.children.length; i++) b.children[i].hidden = i !== j;
})();

(function () {
  'use strict';
  /* Page suivante demandée dès que le doigt touche le lien (ou que la souris s'y arrête), avant même le clic
     (Timo, 25 déc., vitesse). Pages du site seulement, une fois chacune, jamais en « économie de données ». */
  var demandees = {}, minuteurLien = 0;
  var devancer = function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    window.clearTimeout(minuteurLien);
    if (!a || a.origin !== window.location.origin || a.target === '_blank' || a.hasAttribute('download')) return;
    var p = a.pathname;
    if (!/^\/(?:[a-z0-9-]+\/)*$/.test(p) || p === window.location.pathname || demandees[p] || !navigator.onLine) return;
    if (navigator.connection && navigator.connection.saveData) return;
    var partir = function () { demandees[p] = 1; fetch(p, { credentials: 'same-origin', priority: 'low' }).catch(function () { /* rien */ }); };
    if (e.type === 'touchstart') partir(); else minuteurLien = window.setTimeout(partir, 80);
  };
  document.addEventListener('touchstart', devancer, { passive: true });
  document.addEventListener('mouseover', devancer, { passive: true });
})();
