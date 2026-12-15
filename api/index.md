---
layout: page
title: Brancher vos offres sur Impact ESTP
etiquette: API entreprises
intro: "Vos offres de stage, d'alternance et d'emploi publiées automatiquement sur impactestp.fr, sans les saisir à la main."
description: "Documentation de l'API des offres d'Impact ESTP : flux d'offres relu chaque heure ou envoi par clé API, champs acceptés, statistiques de vues et de clics."
---

Deux façons de faire, au choix. Dans les deux cas, vos offres apparaissent sur la page [Stages](/stages/), dans l'application et dans l'alerte du lundi envoyée aux élèves, avec la mention « En direct de l'entreprise ».

## 1. Le plus simple : votre flux d'offres

Envoyez-nous à [contact@impactestp.fr](mailto:contact@impactestp.fr) l'adresse de votre flux d'offres. Nous le relisons **toutes les heures** : une offre ajoutée apparaît chez nous dans l'heure, une offre retirée de votre flux disparaît aussi.

Formats acceptés :

- **XML** : flux d'annonces au format Indeed, flux RSS ou export de votre logiciel de recrutement (Workday, SuccessFactors, Taleo, Teamtailor, Welcome Kit…) ;
- **JSON** : une liste d'offres avec les champs décrits plus bas ;
- **page carrières** qui contient des offres au format schema.org `JobPosting` (le format lu par Google pour l'emploi).

## 2. Par l'API, avec votre clé

Nous vous remettons une clé (elle commence par `imp_`). Gardez-la secrète : elle permet de publier en votre nom.

Adresse unique : `https://unongkmijrgveiwumrmt.supabase.co/functions/v1/offres`, avec l'en-tête `Authorization: Bearer imp_VOTRE_CLE`.

| Méthode | Ce qu'elle fait |
|---|---|
| `POST` | ajoute ou met à jour une offre, ou une liste `{"offres": [...]}` (200 au plus par envoi) |
| `PUT` | synchronise : la liste envoyée devient votre liste complète, les autres offres sont retirées |
| `DELETE ?ref=…` | retire une offre |
| `GET` | liste vos offres |
| `GET ?stats` | vues, clics et candidatures des 90 derniers jours |

Exemple :

{% include api-exemple.md %}

### Les champs

| Champ | Obligatoire | Détail |
|---|---|---|
| `ref` | oui | votre référence de l'offre ; un nouvel envoi avec la même référence met l'offre à jour |
| `titre` | oui | intitulé du poste (200 caractères au plus) |
| `titre_en` | non | intitulé en anglais, affiché sur le site en anglais, italien et allemand |
| `type` | non | `stage`, `alternance`, `emploi` ou `vie` (sinon déduit du texte, « Stage » par défaut) |
| `lieu` | non | ville ; la zone (Île-de-France, régions, étranger) est déduite toute seule |
| `duree`, `debut` | non | texte libre, par exemple « 6 mois » et « Février 2027 » |
| `description` | non | missions et profil (4 000 caractères au plus, le HTML est nettoyé) |
| `lien` | non | page de candidature chez vous (https) ; sans lien, les élèves postulent par Impact |
| `expire_le` | non | date de fin de publication (AAAA-MM-JJ) |

Les noms anglais (`title`, `url`, `city`, `employmentType`, `validThrough`) et le format schema.org `JobPosting` sont aussi acceptés.

### Les réponses

Chaque réponse est en JSON. Un envoi réussi renvoie le nombre d'offres publiées, retirées et en ligne, et la liste des offres refusées avec la raison. En cas d'erreur : `401` clé absente ou invalide, `400` envoi illisible ou incomplet, `404` référence inconnue, `413` envoi de plus de 1 Mo. Au plus 300 offres en ligne par entreprise.

## Mesurer ce que vos offres rapportent

Pour chaque offre, nous comptons les **vues** (offre affichée à l'écran d'un élève connecté), les **clics** sur « Voir l'offre » ou « Postuler » et les **candidatures** reçues par Impact. Les liens vers votre site portent `utm_source=impactestp`, pour retrouver ces candidats dans vos propres statistiques. Vous obtenez ces chiffres avec `GET ?stats`, ou dans le bilan que nous vous envoyons.

Une question, une clé à demander : [contact@impactestp.fr](mailto:contact@impactestp.fr).
