/* Dates et heures « à la française » dans tous les formulaires (Timo, 22 déc. 2026).
   Les champs date/heure du navigateur suivent la langue de Chrome ou du téléphone (02/25/2027, 7:00 PM).
   Ici : la date s'affiche en toutes lettres dans la langue du site (jeu. 25 février 2027) et l'heure se choisit
   en 24 h avec deux listes (19 h 30). Le vrai champ reste dans la page : sa valeur (2027-02-25, 19:30) ne change pas,
   le reste du code continue de lire et d'écrire .value comme avant. */
(function () {
  'use strict';
  var T = {};
  try { T = JSON.parse(document.getElementById('dates-textes').textContent) || {}; } catch (e) { T = {}; }
  var lang = (document.documentElement.lang || 'fr').slice(0, 2);
  var natif = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  var deux = function (n) { return (n < 10 ? '0' : '') + n; };

  // .value lu et écrit comme d'habitude ; chaque écriture met aussi l'affichage à jour.
  var suivre = function (i, maj) {
    try {
      Object.defineProperty(i, 'value', {
        configurable: true,
        get: function () { return natif.get.call(this); },
        set: function (v) { natif.set.call(this, v); maj(); }
      });
    } catch (e) { /* navigateur ancien : l'affichage se met à jour aux évènements */ }
    i.addEventListener('input', maj);
    i.addEventListener('change', maj);
    if (i.form && !i.form.dataset.dfrReset) {
      i.form.dataset.dfrReset = '1';
      i.form.addEventListener('reset', function () {
        var f = this;
        setTimeout(function () {
          Array.prototype.forEach.call(f.querySelectorAll('[data-dfr]'), function (x) { x.dispatchEvent(new Event('dfr-maj')); });
        }, 0);
      });
    }
    i.addEventListener('dfr-maj', maj);
  };

  var dateTexte = function (v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    if (!m) return '';
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    try { return d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return deux(d.getDate()) + '/' + deux(d.getMonth() + 1) + '/' + d.getFullYear(); }
  };

  // Date : un champ texte visible (même style que les autres) ; le vrai champ, transparent, est posé par-dessus.
  var dateFr = function (i) {
    var boite = document.createElement('span');
    boite.className = 'dfr-date';
    var vu = document.createElement('input');
    vu.type = 'text'; vu.readOnly = true; vu.tabIndex = -1;
    vu.className = (i.className ? i.className + ' ' : '') + 'dfr-vu';
    vu.setAttribute('aria-hidden', 'true');
    vu.placeholder = T.choisir || 'jj/mm/aaaa';
    i.parentNode.insertBefore(boite, i);
    boite.appendChild(vu); boite.appendChild(i);
    i.classList.add('dfr-natif');
    var maj = function () { natif.set.call(vu, dateTexte(natif.get.call(i))); };
    // Ordinateur : un clic sur le champ ouvre le calendrier (sinon Chrome attend un clic sur la petite icône).
    i.addEventListener('click', function () { try { if (i.showPicker) i.showPicker(); } catch (e) { /* déjà ouvert */ } });
    suivre(i, maj);
    maj();
  };

  // Heure : deux listes 24 h (heures, minutes) ; le vrai champ est caché.
  var heureFr = function (i) {
    var boite = document.createElement('span');
    boite.className = 'dfr-heure';
    var pas = Math.max(1, Math.round((parseInt(i.getAttribute('step'), 10) || 300) / 60));
    var h = document.createElement('select'), m = document.createElement('select');
    h.className = 'dfr-h'; m.className = 'dfr-m';
    h.setAttribute('aria-label', T.heures || 'Heure');
    m.setAttribute('aria-label', T.minutes || 'Minutes');
    var opt = function (s, v, t) { var o = document.createElement('option'); o.value = v; o.textContent = t; s.appendChild(o); };
    opt(h, '', '--'); opt(m, '', '--');
    for (var k = 0; k < 24; k++) opt(h, deux(k), deux(k));
    for (var n = 0; n < 60; n += pas) opt(m, deux(n), deux(n));
    var sep = document.createElement('span'); sep.className = 'dfr-sep'; sep.textContent = 'h'; sep.setAttribute('aria-hidden', 'true');
    boite.appendChild(h); boite.appendChild(sep); boite.appendChild(m);
    i.parentNode.insertBefore(boite, i);
    // Le champ obligatoire devient la liste des heures (un champ caché obligatoire bloquerait le formulaire).
    if (i.required) { i.required = false; h.required = true; }
    i.hidden = true;
    var maj = function () {
      var x = /^(\d{2}):(\d{2})/.exec(natif.get.call(i) || '');
      if (!x) { h.value = ''; m.value = ''; return; }
      if (!m.querySelector('option[value="' + x[2] + '"]')) opt(m, x[2], x[2]);
      h.value = x[1]; m.value = x[2];
    };
    var ecrire = function () {
      if (h.value && !m.value) m.value = '00';
      natif.set.call(i, h.value ? h.value + ':' + (m.value || '00') : '');
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new Event('change', { bubbles: true }));
    };
    h.addEventListener('change', ecrire);
    m.addEventListener('change', ecrire);
    // Le code qui fait i.focus() (champ manquant) arrive sur la liste des heures.
    i.focus = function () { h.focus(); };
    suivre(i, maj);
    maj();
  };

  var ameliorer = function (racine) {
    if (!racine || !racine.querySelectorAll) return;
    var liste = racine.matches && racine.matches('input[type="date"], input[type="time"]') ? [racine] : racine.querySelectorAll('input[type="date"], input[type="time"]');
    Array.prototype.forEach.call(liste, function (i) {
      if (i.dataset.dfr || !i.parentNode) return;
      i.dataset.dfr = '1';
      if (i.type === 'date') dateFr(i); else heureFr(i);
    });
  };
  ameliorer(document);
  // Formulaires construits plus tard (trésorerie, bureau, tâches…).
  new MutationObserver(function (ms) {
    ms.forEach(function (x) { Array.prototype.forEach.call(x.addedNodes, function (n) { if (n.nodeType === 1) ameliorer(n); }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
