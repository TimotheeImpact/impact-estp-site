---
layout: page
title: Politique de confidentialité
etiquette: Données personnelles
intro: "Ce que nous faisons des informations que tu nous confies, et comment les retirer."
description: "Politique de confidentialité d'Impact ESTP : données collectées par le vivier de stages, les candidatures, le formulaire de contact et la newsletter, durée de conservation et droits."
---

## Qui est responsable de tes données

L'association **{{ site.association }}** (SIREN {{ site.siren }}, siège : {{ site.siege }}), représentée par {{ site.directeur_publication }}, {{ site.role_directeur }}.

Pour toute question ou demande : {% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[page LinkedIn d'Impact ESTP]({{ site.linkedin }}){% endif %}.

## Ce que nous collectons, et pourquoi

| Formulaire | Informations | À quoi elles servent |
|---|---|---|
| Vivier de stages | École, année, spécialité, type de recherche, disponibilité, e-mail | Te proposer des offres de stage, d'alternance ou d'emploi qui correspondent à ta recherche |
| Candidature à l'équipe | Nom, e-mail, école, année, centres d'intérêt, message, CV et lettre de motivation si tu les joins | Répondre à ta candidature et organiser l'équipe |
| Contact | Nom, e-mail, objet, école ou entreprise si tu l'indiques, message, pièces jointes si tu en ajoutes (2 au maximum) | Répondre à ton message |
| Newsletter | E-mail, prénom et profil (étudiant, entreprise, école) si tu les indiques | T'envoyer la newsletter d'Impact ESTP une fois par mois |
| Profil public d'étudiant (page Entreprises) | Prénom et initiale du nom, école, formation, type de stage recherché, durée, lieu, présentation et points forts. Jamais d'e-mail, de téléphone ni de photo | Présenter ta recherche de stage aux entreprises, avec ton accord écrit |{% if site.comptes_ouverts %}
| Compte élève (page Mon profil) | E-mail, prénom, nom si tu l'indiques, école, année, spécialité, recherche, disponibilité, lieu souhaité, LinkedIn et présentation si tu les indiques, CV en PDF si tu le déposes, lien privé de ton emploi du temps si tu le relies (Mon agenda), entreprises que tu suis et questions que tu leur poses (publiées sans ton nom, après relecture), lien par lequel tu es arrivé (campagne d'inscription) | Gérer ton compte, te proposer des offres et, seulement si tu coches la case prévue, présenter ton profil aux entreprises qui recrutent |{% endif %}

Ces traitements reposent sur ton **consentement**, que tu donnes en cochant la case du formulaire. Tu peux le retirer à tout moment.

## Qui y a accès

Uniquement les membres du bureau de l'association. Pour le vivier, une entreprise ne reçoit ton profil **que si tu as donné ton accord pour cette offre précise**. Nous ne vendons ni ne louons jamais tes données.

Les formulaires passent par le service FormSubmit (formsubmit.co), qui nous transmet les réponses par e-mail. Le site est hébergé par GitHub, Inc. Certains de ces prestataires peuvent traiter des données aux États-Unis, dans le cadre du Data Privacy Framework UE-États-Unis ou de clauses contractuelles types de la Commission européenne.
{% if site.formulaire_newsletter contains "sibforms.com" %}

La newsletter est envoyée avec **Brevo** (Sendinblue SAS, France), qui héberge la liste des abonnés dans l'Union européenne. Après ton inscription, Brevo t'envoie un mail pour confirmer ton adresse : sans ce clic, tu ne reçois rien. Chaque numéro contient un lien de désinscription.
{% endif %}
{% if site.comptes_ouverts %}

Les comptes élèves et les CV sont hébergés par **Supabase** (Supabase Inc.), sur des serveurs situés dans l'Union européenne. Ton CV est rangé dans un espace privé : seuls toi et le bureau de l'association pouvez l'ouvrir.
{% if site.connexion_google %}

Si tu choisis « Continuer avec Google », Google (Google Ireland Ltd) nous transmet seulement ton nom, ton e-mail et ta photo de profil Google, pour créer ou ouvrir ton compte. Nous n'avons jamais accès à ton mot de passe Google.
{% endif %}
{% endif %}
{% if site.assistant_ouvert %}

Si tu utilises l'**Assistant** de l'appli, ta question, la conversation en cours et ton emploi du temps des 14 prochains jours sont envoyés à **Anthropic** (Anthropic PBC, États-Unis, dans le cadre de clauses contractuelles types de la Commission européenne) pour écrire la réponse. Anthropic ne s'en sert pas pour entraîner ses modèles. Impact ne garde ni tes questions ni les réponses : seulement le nombre de questions posées par jour, effacé au bout de 30 jours.
{% endif %}
{% if site.paiements_stripe %}

Si tu paies un billet par carte dans l'appli, le paiement est traité par **Stripe** (Stripe Payments Europe Ltd, Irlande) pour le compte de l'asso qui organise l'évènement. Stripe reçoit ton e-mail et les données de ta carte ; Impact ne voit jamais ta carte. Nous gardons seulement ton billet, son montant et la référence du paiement, pour te l'afficher et permettre à l'asso de le scanner. Les assos qui vendent des billets donnent leurs informations (SIREN ou RNA, RIB, identité de leur représentant) directement à Stripe.
{% endif %}
{% if site.vivier_sheets != "" %}

Les inscriptions au vivier sont aussi enregistrées automatiquement dans un tableau **Google Sheets** privé, que seul le bureau de l'association peut ouvrir. Google (Google Ireland Limited, et Google LLC aux États-Unis dans le cadre du Data Privacy Framework UE-États-Unis) héberge ce tableau pour notre compte, sans utiliser tes données à ses propres fins.
{% endif %}

## Combien de temps nous les gardons

- Vivier de stages : **2 ans après notre dernier échange**, puis suppression.
- Candidature à l'équipe : jusqu'à la fin de l'année universitaire en cours si elle n'aboutit pas.
- Message de contact : 1 an après notre dernier échange.
- Newsletter : jusqu'à ta désinscription, que tu peux demander à tout moment.
- Profil public d'étudiant : jusqu'à la fin de ta recherche de stage, ou plus tôt si tu demandes son retrait.{% if site.comptes_ouverts %}
- Compte élève : tant que tu le gardes. Tu peux le supprimer toi-même à tout moment depuis la page Mon profil, avec ton profil et ton CV. Un compte resté sans connexion pendant 2 ans est supprimé.{% endif %}

## Tes droits

Tu peux à tout moment demander à accéder à tes données, les corriger, les supprimer, en obtenir une copie, ou t'opposer à leur utilisation. Écris-nous{% if site.email != "" %} à [{{ site.email }}](mailto:{{ site.email }}){% endif %} : nous répondons sous un mois au plus tard.

Si tu estimes que tes droits ne sont pas respectés, tu peux adresser une réclamation à la CNIL sur [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookies et services extérieurs

Ce site ne dépose **aucun cookie**.
{% if site.comptes_ouverts %}
Si tu te connectes à ton compte, ton navigateur garde ta session (dans son stockage local, pas dans un cookie) pour que tu restes connecté. Elle s'efface quand tu te déconnectes.
{% endif %}
{% if site.paiements_stripe %}
Seule exception : quand tu ouvres le paiement par carte d'un billet, Stripe dépose des cookies nécessaires à la sécurité du paiement et à la lutte contre la fraude. Ils ne servent ni à la publicité ni à te suivre.
{% endif %}
{% if site.cloudflare_analytics != "" %}
Pour savoir combien de personnes lisent le site et quelles pages les intéressent, nous utilisons **Cloudflare Web Analytics**, un outil de mesure d'audience sans cookie. Il ne collecte aucune donnée permettant de t'identifier et ne te suit pas d'un site à l'autre : nous voyons seulement des chiffres globaux (nombre de visites, pages vues, pays, site d'origine). Cloudflare, Inc. peut traiter ces données aux États-Unis, dans le cadre du Data Privacy Framework UE-États-Unis.
{% else %}
Il n'utilise aucun outil de mesure d'audience.
{% endif %}

Les vignettes des vidéos sont affichées depuis les serveurs de YouTube, ce qui leur transmet ton adresse IP. Le lecteur vidéo YouTube, lui, ne se charge que lorsque tu cliques sur lecture, en mode « confidentialité renforcée » (youtube-nocookie.com).

Dernière mise à jour : 22 décembre 2026.
