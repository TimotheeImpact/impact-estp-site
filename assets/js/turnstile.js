/* Anti-robots Cloudflare Turnstile sur la connexion par mail (Mon profil, Espace entreprise).
   Supabase vérifie le jeton (Authentication > Attack Protection > Captcha, clé secrète collée par Timo).
   La clé publique est dans _config.yml (turnstile_cle) ; vide = pas de case, la connexion marche comme avant.
   Le widget est préparé dès que la personne touche le formulaire, et ne s'affiche que s'il faut cliquer
   (appearance: interaction-only). Un jeton ne sert qu'une fois : on le remet à zéro après chaque envoi. */
(function () {
  'use strict';
  var boites = {};

  var attendreApi = function () {
    return new Promise(function (ok) {
      var t0 = Date.now();
      (function tour() {
        if (window.turnstile && typeof window.turnstile.render === 'function') { ok(window.turnstile); return; }
        if (Date.now() - t0 > 15000) { ok(null); return; }
        setTimeout(tour, 100);
      })();
    });
  };

  var preparer = function (id) {
    if (boites[id]) return boites[id];
    var el = document.getElementById(id);
    var cle = el ? (el.getAttribute('data-cle') || '') : '';
    var b = { jeton: '', attente: [], widget: null, actif: !!cle, erreur: false };
    boites[id] = b;
    if (!cle) return b;
    var donner = function (j) {
      b.jeton = j || '';
      var a = b.attente; b.attente = [];
      a.forEach(function (f) { f(b.jeton); });
    };
    attendreApi().then(function (ts) {
      if (!ts) { b.erreur = true; donner(''); return; }
      try {
        b.widget = ts.render(el, {
          sitekey: cle,
          appearance: 'interaction-only',
          theme: document.documentElement.getAttribute('data-theme') === 'sombre' ? 'dark' : 'light',
          language: document.documentElement.lang || 'auto',
          callback: function (j) { b.erreur = false; donner(j); },
          'expired-callback': function () { b.jeton = ''; },
          // La case n'apparaît que si Cloudflare demande de cliquer.
          'before-interactive-callback': function () { el.classList.add('ts-visible'); },
          'after-interactive-callback': function () { el.classList.remove('ts-visible'); },
          'error-callback': function () { b.erreur = true; donner(''); return true; }
        });
      } catch (e) { b.erreur = true; donner(''); }
    });
    return b;
  };

  window.ImpactTs = {
    // À appeler quand la personne commence à remplir le formulaire.
    preparer: function (id) { preparer(id); },
    // Jeton pour l'envoi (chaîne vide si pas de case, ou si Turnstile ne répond pas : Supabase dira alors pourquoi).
    jeton: function (id) {
      var b = preparer(id);
      if (!b.actif) return Promise.resolve('');
      if (b.jeton) return Promise.resolve(b.jeton);
      if (b.erreur && b.widget !== null && window.turnstile) { b.erreur = false; try { window.turnstile.reset(b.widget); } catch (e) { /* rien */ } }
      return new Promise(function (ok) {
        b.attente.push(ok);
        setTimeout(function () {
          var i = b.attente.indexOf(ok);
          if (i !== -1) { b.attente.splice(i, 1); ok(''); }
        }, 30000);
      });
    },
    // Après un envoi : le jeton est consommé, on en prépare un nouveau.
    reset: function (id) {
      var b = boites[id];
      if (!b || !b.actif) return;
      b.jeton = '';
      if (b.widget !== null && window.turnstile) { try { window.turnstile.reset(b.widget); } catch (e) { /* rien */ } }
    }
  };
})();
