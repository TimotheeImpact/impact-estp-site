#!/usr/bin/env python3
"""Fabrique api/assistant/savoir.txt : tout ce que l'Assistant (chatbot de l'appli) sait du site impactestp.fr.

Publié avec le site (/api/assistant/savoir.txt) et lu là par la fonction Supabase « assistant » : le dépôt peut être privé.
Il ne contient donc que des informations déjà visibles sur le site. À côté, plaquettes.json = les plaquettes de l'ESTP en extraits.
Relancé tout seul à chaque mise à jour du site (.github/workflows/assistant-savoir.yml). À la main : python3 outils/assistant_savoir.py
Sources : interviews, entreprises, évènements, offres de stage, métiers, réels, équipe, podcast, réseaux,
et la fiche des formations ESTP (_assistant/formations-estp.md, écrite à la main à partir des plaquettes de l'école).
Les évènements des assos, de l'Alumni et des entreprises ne sont pas ici : la fonction les lit en direct dans Supabase.
"""
import datetime
import glob
import json
import os
import re

import yaml

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://impactestp.fr'


def lire_yaml(chemin):
    with open(os.path.join(RACINE, chemin), encoding='utf-8') as f:
        return yaml.safe_load(f) or {}


def lire_json(chemin):
    try:
        with open(os.path.join(RACINE, chemin), encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def lire_md(chemin):
    with open(chemin, encoding='utf-8') as f:
        texte = f.read()
    m = re.match(r'^---\n(.*?)\n---\n?(.*)$', texte, re.S)
    if not m:
        return {}, texte
    return yaml.safe_load(m.group(1)) or {}, m.group(2)


def propre(texte, limite=None):
    t = re.sub(r'\{%.*?%\}|\{\{.*?\}\}', '', str(texte or ''), flags=re.S)
    t = re.sub(r'<[^>]+>', '', t)
    t = re.sub(r'\n{3,}', '\n\n', t).strip()
    if limite and len(t) > limite:
        t = t[:limite].rsplit(' ', 1)[0] + '…'
    return t


def champ(d, *cles):
    return ' | '.join(f'{c} : {propre(d[c])}' for c in cles if d.get(c) not in (None, '', []))


def main():
    sortie = []
    ecrire = sortie.append
    cfg = lire_yaml('_config.yml')
    aujourdhui = datetime.date.today().isoformat()

    ecrire('# Ce que contient le site impactestp.fr (média Impact ESTP)\n')
    ecrire(f'Impact ESTP : média étudiant de la construction et de l\'énergie, lancé en mai 2026 par des élèves de l\'ESTP. '
           f'Interviews vidéo de professionnels (YouTube, podcast), réels, offres de stage, agenda des évènements du secteur, annuaire des entreprises, '
           f'espace élèves (agenda, assos, alumni, retours de stage). Site : {SITE}. Appli : {SITE}/appli/.')
    ecrire(f'Réseaux : YouTube {cfg.get("youtube", "")} · LinkedIn {cfg.get("linkedin", "")} · Instagram {cfg.get("instagram", "")}.')
    pod = lire_yaml('_data/podcast.yml')
    if pod.get('plateformes'):
        ecrire('Podcast : ' + ' · '.join(f'{p["nom"]} {p["lien"]}' for p in pod['plateformes']) + f' (page {SITE}/podcast/).')
    ecrire(f'Pages utiles : interviews {SITE}/interviews/ · entreprises {SITE}/entreprises/ · offres de stage {SITE}/stages/ · '
           f'évènements {SITE}/evenements/ · assos {SITE}/assos/ · réels {SITE}/reels/ · à propos {SITE}/a-propos/ · '
           f'pour les entreprises {SITE}/partenaires/ · contact {SITE}/contact/ · mon profil {SITE}/mon-profil/.')
    equipe = lire_yaml('_data/equipe.yml')
    if isinstance(equipe, list) and equipe:
        ecrire('Équipe Impact : ' + ', '.join(f'{p.get("prenom")} ({p.get("role")})' for p in equipe if p.get('prenom')) + '.')

    # Interviews
    entreprises = {}
    for chemin in sorted(glob.glob(os.path.join(RACINE, '_entreprises', '*.md'))):
        d, corps = lire_md(chemin)
        entreprises[os.path.basename(chemin)[:-3]] = (d, corps)
    reels = lire_yaml('_data/reels.yml')
    reels_par_interview = {}
    for r in reels if isinstance(reels, list) else []:
        reels_par_interview.setdefault(r.get('interview'), []).append(propre(r.get('titre')))
    metiers = lire_yaml('_data/metiers.yml')

    ecrire('\n## Interviews publiées (vidéo YouTube, souvent aussi en podcast)\n')
    for chemin in sorted(glob.glob(os.path.join(RACINE, '_interviews', '*.md'))):
        d, corps = lire_md(chemin)
        # Interviews pas encore en ligne (à venir, en montage) : jamais citées, le site ne donne pas leurs noms.
        if d.get('published') is False or d.get('a_venir') or d.get('post_prod'):
            continue
        slug = os.path.basename(chemin)[:-3]
        ecrire(f'### {propre(d.get("title"))}')
        ecrire(champ(d, 'invite', 'poste', 'entreprise', 'theme', 'date', 'duree', 'youtube', 'audio', 'linkedin'))
        ecrire(f'Page : {SITE}/interviews/{slug}/' + (f' · fiche entreprise : {SITE}/entreprises/{d["entreprise_id"]}/' if d.get('entreprise_id') else ''))
        if d.get('description'):
            ecrire(propre(d['description']))
        m = metiers.get(slug, {}).get('fr') if isinstance(metiers, dict) else None
        if m:
            ecrire(champ(m, 'metier', 'parcours', 'conseils'))
        if reels_par_interview.get(slug):
            ecrire('Réels tirés de l\'interview : ' + ' ; '.join(reels_par_interview[slug]))
        ecrire(propre(corps, 1500) + '\n')

    ecrire('\n## Entreprises présentées sur le site\n')
    for slug, (d, corps) in entreprises.items():
        if d.get('published') is False:
            continue
        ecrire(f'- {propre(d.get("nom"))} ({SITE}/entreprises/{slug}/) : ' + champ(d, 'secteur', 'pays', 'siege', 'site_web', 'presentation', 'fun_fact')
               + (' · ' + propre(corps, 600).replace('\n', ' ') if propre(corps) else ''))

    ecrire(f'\n## Offres de stage et d\'emploi publiées par Impact (page {SITE}/stages/)\n')
    for o in lire_yaml('_data/offres_stage.yml') or []:
        if not isinstance(o, dict):
            continue
        ecrire(f'- {propre(o.get("titre"))} : ' + champ(o, 'entreprise', 'type', 'lieu', 'region', 'duree', 'debut', 'publiee', 'description')
               + (f' | postuler : {SITE}{o["lien"]}' if str(o.get('lien', '')).startswith('/') else (f' | lien : {o["lien"]}' if o.get('lien') else '')))

    ecrire(f'\n## Évènements du secteur à venir (salons, forums, conférences ; page {SITE}/evenements/)\n')
    evts = [e for e in (lire_yaml('_data/evenements.yml') or []) if isinstance(e, dict) and str(e.get('fin') or e.get('debut')) >= aujourdhui]
    for e in sorted(evts, key=lambda e: str(e.get('debut'))):
        ecrire(f'- {e.get("debut")}' + (f' au {e.get("fin")}' if e.get('fin') and e.get('fin') != e.get('debut') else '') + f' : {propre(e.get("titre"))} | '
               + champ(e, 'type', 'ville', 'lieu', 'organisateur', 'public', 'entree', 'prix', 'etudiants', 'description', 'lien')
               + (' | organisé par Impact' if e.get('impact') else ''))

    # Onglet Parcours de l'appli : matières par cursus (_data/cursus.json) et parcours d'apprentissage (_data/parcours/*.json).
    # Le pilote caché (cache: true) n'est jamais cité.
    ecrire(f'\n## Onglet Parcours de l\'appli ({SITE}/parcours/) : révisions façon jeu, par matière, et parcours proposés par des entreprises\n')
    ecrire('Progression gardée sur le téléphone de l\'élève : tu ne la connais pas.')
    cursus = lire_json('_data/cursus.json')
    for cle, c in (cursus.items() if isinstance(cursus, dict) else []):
        if not isinstance(c, dict):
            continue
        ecrire(f'### Matières {propre(c.get("nom"))} {propre(c.get("classe") or cle)}' + (f' (semestre en cours : {c["semestre_actuel"]})' if c.get('semestre_actuel') else ''))
        for sem in c.get('semestres') or []:
            mats = [propre(m.get('titre')) for m in sem.get('matieres') or [] if isinstance(m, dict) and m.get('titre')]
            if mats:
                ecrire(f'- {sem.get("id")} : ' + ' ; '.join(mats))
    for chemin in sorted(glob.glob(os.path.join(RACINE, '_data', 'parcours', '*.json'))):
        d = lire_json(os.path.relpath(chemin, RACINE))
        if not isinstance(d, dict) or d.get('cache'):
            continue
        guide = d.get('guide') or {}
        ecrire(f'### Parcours « {propre(d.get("titre"))} »' + (f' : {propre(d.get("sous_titre"))}' if d.get('sous_titre') else ''))
        genre = {'cours': 'Révision de cours', 'partiel': 'Préparation au partiel'}.get(d.get('type'), 'Parcours entreprise')
        if d.get('type') == 'partiel':
            genre += (f' ({d["semestre"]})' if d.get('semestre') else '') + (' d\'après les annales ' + ', '.join(map(str, d['annales'])) if d.get('annales') else '')
        ecrire(genre + (f', proposé par {propre(guide.get("nom"))}' if guide.get('nom') else '')
               + (f' · badge final : {propre((d.get("badge_final") or {}).get("nom"))}' if d.get('badge_final') else ''))
        for m in d.get('modules') or []:
            lecons = [propre(e.get('texte')) for e in m.get('etapes') or [] if e.get('type') == 'lecon' and e.get('texte')]
            notions = [propre(e.get('explication')) for e in m.get('etapes') or [] if e.get('explication')]
            niveau = {1: ' (niveau 1, l\'essentiel)', 2: ' (niveau 2, niveau partiel)'}.get(m.get('niveau'), '')
            ecrire(f'- Module « {propre(m.get("titre"))} »{niveau} : ' + ' '.join(lecons + notions))

    formations = os.path.join(RACINE, '_assistant', 'formations-estp.md')
    if os.path.exists(formations):
        with open(formations, encoding='utf-8') as f:
            ecrire('\n' + f.read().strip())

    with open(os.path.join(RACINE, 'api', 'assistant', 'savoir.txt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(sortie).strip() + '\n')


if __name__ == '__main__':
    main()
