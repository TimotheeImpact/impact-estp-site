// Chargé tout en haut de chaque page (dans <head>), avant l'affichage.
// Aucun script n'est écrit directement dans les pages : la politique de sécurité (CSP) les interdit.

(function () {
  var racine = document.documentElement;
  racine.className += ' js';

  // Compte Impact ouvert sur cet appareil : les offres de stage s'affichent (sinon un encart propose de créer un compte).
  try {
    var _s = JSON.parse(window.localStorage.getItem('sb-unongkmijrgveiwumrmt-auth-token') || 'null');
    if (_s && _s.access_token) racine.className += ' a-compte';
    // Un compte élève qui a ouvert l'espace entreprise ne doit pas perdre son agenda ni ses assos (14 déc. 2026) :
    // le rôle « entreprise » n'est gardé que pour un compte créé depuis l'espace entreprise.
    var _r = window.localStorage.getItem('impact-role');
    if (_r === 'entreprise' && (!_s || !_s.user || ((_s.user.user_metadata || {}).role !== 'entreprise' && window.localStorage.getItem('impact-entreprise-ok') !== _s.user.id))) {
      window.localStorage.removeItem('impact-role');
    }
  } catch (e) {}

  // Thème : clair par défaut (Timo, 2026-12-22). Le choix « Sombre » des Paramètres est retenu dans ce navigateur.
  var choix = null;
  try { choix = window.localStorage.getItem('theme'); } catch (e) {}
  if (choix === 'sombre') {
    racine.setAttribute('data-theme', 'sombre');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', '#0b1a1f');
  }

  // Décor de Noël (fin de assets/css/site.css) : du 1er décembre au 3 janvier, puis il disparaît tout seul (Timo, 23 déc. 2026).
  var auj = new Date();
  if (auj.getMonth() === 11 || (auj.getMonth() === 0 && auj.getDate() <= 3)) racine.className += ' noel';

  // Appli installée sur le téléphone : écran d'ouverture avec le logo et le slogan, une fois par session.
  // Pas sur le site web, où les pages doivent s'afficher tout de suite (et Google le mesure).
  var appli = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  // Aperçu de l'appli dans un navigateur : ?appli=1 (gardé pour la session), ?appli=0 pour revenir au site.
  try {
    // Appli Android : si la vérification du domaine tarde, Android ouvre le site avec la barre d'adresse
    // (mode navigateur). On garde quand même la mise en page de l'appli : lancement par l'icône (?source=app)
    // ou page ouverte par l'appli (référent android-app://).
    if (/[?&]source=app\b/.test(window.location.search) || /^android-app:\/\//.test(document.referrer || '')) {
      window.sessionStorage.setItem('apercu-appli', '1');
    }
    var qa = /[?&]appli=([01])/.exec(window.location.search);
    if (qa) window.sessionStorage.setItem('apercu-appli', qa[1]);
    if (window.sessionStorage.getItem('apercu-appli') === '1') appli = true;
  } catch (e) {}
  // Appli iPhone et iPad (App Store) : la coque pose le cookie app-platform « iOS App Store » (Safari et Android ne l'ont pas).
  // Au tout premier lancement, la page peut arriver avant le cookie : l'identifiant du navigateur de la coque (« PWAShell ») suffit.
  // Classe appli-ios : ni Google Play, ni étapes d'installation, ni interrupteur de notifications (la coque n'en reçoit pas).
  var ios = false;
  try {
    var _c = /(?:^|;\s*)app-platform=([^;]*)/.exec(document.cookie || '');
    ios = (!!_c && /^"?iOS(?:%20|\+| )App(?:%20|\+| )Store/i.test(_c[1])) || /\bPWAShell\b/.test(navigator.userAgent) || window.sessionStorage.getItem('appli-ios') === '1';
    if (ios) window.sessionStorage.setItem('appli-ios', '1');
  } catch (e) {}
  if (ios) { appli = true; racine.className += ' appli-ios'; }
  if (appli) racine.className += ' en-appli';
  // Site ouvert dans le navigateur d'un téléphone (pas l'appli) : pas de lecture automatique des vidéos (Timo, 13 déc. 2026).
  if (!appli && window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(max-width: 900px)').matches) racine.className += ' tel-site';
  if (appli) {
    try {
      // Au lancement, un élève connecté arrive sur son agenda (onglet Agenda), pas sur l'accueil (Timo, 12 déc. 2026).
      if (!window.sessionStorage.getItem('lance')) {
        window.sessionStorage.setItem('lance', '1');
        var accueil = /^\/(en\/|it\/|de\/)?$/.exec(window.location.pathname);
        if (accueil && racine.className.indexOf('a-compte') !== -1 && !window.location.hash) {
          // Rien ne s'affiche pendant la redirection (sinon la barre du haut apparaît une fraction de seconde).
          racine.className += ' redirige';
          window.location.replace('/' + (accueil[1] || '') + 'evenements/');
          return;
        }
      }
      if (!window.sessionStorage.getItem('ouverture')) {
        racine.className += ' ouverture';
        window.sessionStorage.setItem('ouverture', '1');
      }
    } catch (e) {}
  }

  // Bouton « Installer l'appli » : sur Chrome, Edge et Android, il ouvre directement la fenêtre d'installation.
  // Ailleurs (iPhone, Firefox…), le navigateur ne le permet pas : le lien mène à la page /appli/ qui explique comment faire.
  // L'évènement arrive parfois avant la fin du chargement de la page, d'où sa place ici, tout en haut.
  // Sur Android, l'appli s'installe depuis Google Play : on n'ouvre pas la fenêtre d'installation du site.
  var invite = null;
  var android = /Android/i.test(navigator.userAgent);
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    if (android) return;
    invite = e;
    racine.classList.add('installable');
  });
  window.addEventListener('appinstalled', function () {
    invite = null;
    racine.classList.remove('installable');
    racine.classList.add('appli-installee');
  });
  document.addEventListener('click', function (e) {
    var lien = e.target.closest && e.target.closest('[data-installer]');
    if (!lien || !invite) return;
    e.preventDefault();
    invite.prompt();
    invite.userChoice.then(function () { invite = null; racine.classList.remove('installable'); });
  });

  // Miniatures YouTube introuvables : on retire l'image pour laisser le fond de la carte
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && img.hasAttribute('data-retirer-si-erreur')) img.remove();
  }, true);

  // Le site ne doit pas être affiché dans le cadre d'un autre site (protection contre le « clickjacking »)
  if (window.top !== window.self) {
    try { window.top.location.replace(window.location.href); } catch (e) {}
  }
})();
