/* Un peu d'humour dans l'appli (Timo, 16 déc. 2026 : « ce qui a fait le succès de Siri, c'est d'avoir mis des blagues dedans »).
   - Toucher Bâti (cartes des jeux, carte « Bien démarrer ») : il raconte une blague du chantier.
   - Recherche : quelques questions ont une réponse cachée de Bâti (« bonjour », « Siri », « 42 »…), au-dessus des résultats.
   Textes : _data/humour.json (10 langues). Aucun HTML écrit : createElement et textContent seulement. */
(function () {
  'use strict';
  var donnees = document.getElementById('humour-data');
  if (!donnees) return;
  var H = {};
  try { H = JSON.parse(donnees.textContent) || {}; } catch (e) { return; }
  var blagues = H.blagues || [];
  var reponses = H.reponses || [];
  if (!blagues.length) return;

  var derniere = -1;
  var blague = function () {
    var i = Math.floor(Math.random() * blagues.length);
    if (blagues.length > 1 && i === derniere) i = (i + 1) % blagues.length;
    derniere = i;
    return blagues[i];
  };
  var mk = function (tag, cls, t) { var n = document.createElement(tag); if (cls) n.className = cls; if (t) n.textContent = t; return n; };

  /* ---------- Toucher Bâti ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.bati-scene'), function (s) { s.classList.add('bati-touche'); });
  document.addEventListener('click', function (e) {
    var cible = e.target;
    if (!cible || !cible.closest) return;
    var scene = cible.closest('.bati-scene');
    if (scene) {
      // Bâti est dans une carte-lien : on raconte la blague au lieu d'ouvrir la carte.
      e.preventDefault();
      e.stopPropagation();
      var bulle = scene.querySelector('.bati-bulle');
      if (!bulle) { bulle = mk('span', 'bati-bulle'); scene.appendChild(bulle); }
      if (!bulle.hasAttribute('data-texte')) bulle.setAttribute('data-texte', bulle.textContent);
      bulle.textContent = blague();
      bulle.classList.add('bati-blague');
      window.clearTimeout(scene._minuteur);
      scene._minuteur = window.setTimeout(function () {
        bulle.textContent = bulle.getAttribute('data-texte');
        bulle.classList.remove('bati-blague');
      }, 6000);
      return;
    }
    var guide = cible.closest('.guide-bati');
    if (guide) {
      var p = guide.nextElementSibling;
      if (!p || !p.classList.contains('guide-bati-bulle')) {
        p = mk('p', 'guide-bati-bulle');
        p.setAttribute('aria-live', 'polite');
        guide.insertAdjacentElement('afterend', p);
      }
      p.textContent = blague();
    }
  }, true);

  /* ---------- Réponses cachées dans la recherche ---------- */
  var rech = document.getElementById('recherche');
  var champ = rech && rech.querySelector('input[type="search"]');
  var corps = rech && rech.querySelector('.rech-corps');
  if (!champ || !corps) return;
  var norme = function (s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  };
  var table = [];
  reponses.forEach(function (r) { (r.q || []).forEach(function (q) { table.push({ q: norme(q), r: r.r }); }); });
  var boite = mk('div', 'rech-bati');
  boite.hidden = true;
  boite.setAttribute('role', 'status');
  var img = mk('img');
  img.src = '/assets/img/bati.svg';
  img.alt = '';
  img.width = 38; img.height = 44;
  var texte = mk('span');
  boite.appendChild(img);
  boite.appendChild(texte);
  corps.insertBefore(boite, corps.firstChild);
  var dernierQ = '';
  var maj = function () {
    var q = norme(champ.value).replace(/\s*[?!.]+$/, '');
    if (q === dernierQ) return;
    dernierQ = q;
    var trouve = null;
    for (var i = 0; i < table.length && q; i++) { if (table[i].q === q) { trouve = table[i]; break; } }
    if (!trouve) { boite.hidden = true; return; }
    texte.textContent = trouve.r === '*' ? blague() : trouve.r;
    boite.hidden = false;
  };
  champ.addEventListener('input', maj);
  rech.addEventListener('close', function () { boite.hidden = true; dernierQ = ''; });
})();
