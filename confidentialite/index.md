---
layout: page
title: Politique de confidentialité
etiquette: Données personnelles
intro: "Ce que nous faisons des informations que tu nous confies, et comment les retirer."
description: "Politique de confidentialité d'Impact ESTP : données collectées par le vivier de stages, les candidatures, le formulaire de contact et la newsletter, durée de conservation et droits."
---

## Qui est responsable de tes données

L'association {{ site.association }} (SIREN {{ site.siren }}, siège : {{ site.siege }}), représentée par {{ site.directeur_publication }}, {{ site.role_directeur }}, est responsable des données recueillies sur ce site et dans l'appli. Pour toute question ou demande à leur sujet, tu peux nous écrire {% if site.email != "" %}à [{{ site.email }}](mailto:{{ site.email }}){% else %}sur la [page LinkedIn d'Impact ESTP]({{ site.linkedin }}){% endif %}.

## Ce que nous collectons, et pourquoi

Quand tu t'inscris au vivier de stages, nous recueillons ton école, ton année, ta spécialité, le type de poste que tu cherches, ta disponibilité et ton e-mail, pour te proposer des offres de stage, d'alternance ou d'emploi qui correspondent à ta recherche. Quand tu candidates pour rejoindre l'équipe, nous recevons ton nom, ton e-mail, ton école, ton année, tes centres d'intérêt et ton message, ainsi que ton CV et ta lettre de motivation si tu les joins, afin de répondre à ta candidature et d'organiser l'équipe. Le formulaire de contact nous transmet ton nom, ton e-mail, l'objet, ton école ou ton entreprise si tu l'indiques, ton message et les pièces jointes que tu ajoutes (deux au maximum), uniquement pour te répondre.

L'inscription à la newsletter demande ton e-mail, ainsi que ton prénom et ton profil (étudiant, entreprise, école) si tu les indiques : ils servent seulement à t'envoyer la newsletter d'Impact ESTP une fois par mois. Avec ton accord écrit, nous pouvons aussi publier sur la page Entreprises un profil public d'étudiant qui présente ta recherche de stage aux entreprises : il contient ton prénom et l'initiale de ton nom, ton école, ta formation, le type de stage recherché, sa durée, le lieu, une présentation et tes points forts, mais jamais ton e-mail, ton téléphone ni ta photo.{% unless site.comptes_ouverts %} Tous ces traitements reposent sur ton consentement, que tu donnes en cochant la case du formulaire et que tu peux retirer à tout moment.{% endunless %}
{% if site.comptes_ouverts %}

Si tu crées un compte élève (page Mon profil), nous gardons ton e-mail, ton prénom, ton nom si tu l'indiques, ton école, ton année, ta spécialité, ta recherche, ta disponibilité et le lieu souhaité, ainsi que ton LinkedIn, ta présentation et ton CV en PDF si tu les ajoutes. S'y ajoutent le lien privé de ton emploi du temps si tu le relies à Mon agenda, les entreprises que tu suis, les questions que tu leur poses (publiées sans ton nom, après relecture) et le lien par lequel tu es arrivé (campagne d'inscription). Ces informations servent à gérer ton compte, à te proposer des offres et, seulement si tu coches la case prévue, à présenter ton profil aux entreprises qui recrutent. Tous ces traitements reposent sur ton consentement, que tu donnes en cochant la case du formulaire et que tu peux retirer à tout moment. Tes réponses aux questions de l'accueil sont comptées et peuvent être présentées aux entreprises sous forme de statistiques, sans ton nom.
{% endif %}

## Qui y a accès

Seuls les membres du bureau de l'association ont accès à tes données, et nous ne les vendons ni ne les louons jamais. Pour le vivier, une entreprise ne reçoit ton profil que si tu as donné ton accord pour cette offre précise.{% if site.vivier_sheets != "" %} Les inscriptions au vivier sont aussi enregistrées automatiquement dans un tableau Google Sheets privé, que seul le bureau de l'association peut ouvrir : Google (Google Ireland Limited, et Google LLC aux États-Unis dans le cadre du Data Privacy Framework UE-États-Unis) héberge ce tableau pour notre compte, sans utiliser tes données à ses propres fins.{% endif %}

Les formulaires passent par le service FormSubmit (formsubmit.co), qui nous transmet les réponses par e-mail, et le site est hébergé par GitHub, Inc. Certains de ces prestataires peuvent traiter des données aux États-Unis, dans le cadre du Data Privacy Framework UE-États-Unis ou de clauses contractuelles types de la Commission européenne.{% if site.formulaire_newsletter contains "sibforms.com" %} La newsletter est envoyée avec Brevo (Sendinblue SAS, France), qui héberge la liste des abonnés dans l'Union européenne. Après ton inscription, Brevo t'envoie un mail pour confirmer ton adresse : sans ce clic, tu ne reçois rien, et chaque numéro contient un lien de désinscription.{% endif %}
{% if site.comptes_ouverts %}

Les comptes élèves et les CV sont hébergés par Supabase (Supabase Inc.), sur des serveurs situés dans l'Union européenne. Ton CV est rangé dans un espace privé : seuls toi et le bureau de l'association pouvez l'ouvrir.{% if site.connexion_google %} Si tu choisis « Continuer avec Google », Google (Google Ireland Ltd) nous transmet seulement ton nom, ton e-mail et ta photo de profil Google, pour créer ou ouvrir ton compte, et nous n'avons jamais accès à ton mot de passe Google.{% endif %}
{% endif %}
{% if site.assistant_ouvert or site.paiements_stripe %}

{% if site.assistant_ouvert %}Si tu utilises l'Assistant de l'appli, ta question, la conversation en cours et ton emploi du temps des 14 prochains jours sont envoyés à Anthropic (Anthropic PBC, États-Unis, dans le cadre de clauses contractuelles types de la Commission européenne) pour écrire la réponse. Anthropic ne s'en sert pas pour entraîner ses modèles. Impact ne garde ni tes questions ni les réponses : seulement le nombre de questions posées par jour, effacé au bout de 30 jours.{% endif %}{% if site.paiements_stripe %} Si tu paies un billet par carte dans l'appli, le paiement est traité par Stripe (Stripe Payments Europe Ltd, Irlande) pour le compte de l'asso qui organise l'évènement. Stripe reçoit ton e-mail et les données de ta carte, qu'Impact ne voit jamais. Nous gardons seulement ton billet, son montant et la référence du paiement, pour te l'afficher et permettre à l'asso de le scanner. Les assos qui vendent des billets donnent leurs informations (SIREN ou RNA, RIB, identité de leur représentant) directement à Stripe.{% endif %}
{% endif %}

## Combien de temps nous les gardons

Ton inscription au vivier de stages est gardée deux ans après notre dernier échange, puis supprimée. Une candidature à l'équipe qui n'aboutit pas est conservée jusqu'à la fin de l'année universitaire en cours, et un message de contact un an après notre dernier échange. Tu restes inscrit à la newsletter jusqu'à ta désinscription, que tu peux demander à tout moment, et un profil public d'étudiant reste en ligne jusqu'à la fin de ta recherche de stage, ou moins longtemps si tu demandes son retrait.{% if site.comptes_ouverts %} Ton compte élève est gardé tant que tu le conserves : tu peux le supprimer toi-même à tout moment depuis la page Mon profil, avec ton profil et ton CV, et un compte resté sans connexion pendant deux ans est supprimé.{% endif %}

## Tes droits

Tu peux à tout moment demander à accéder à tes données, les corriger, les supprimer, en obtenir une copie ou t'opposer à leur utilisation. Il suffit de nous écrire{% if site.email != "" %} à [{{ site.email }}](mailto:{{ site.email }}){% endif %}, et nous répondons sous un mois au plus tard. Si tu estimes que tes droits ne sont pas respectés, tu peux adresser une réclamation à la CNIL sur [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookies et services extérieurs

Ce site ne dépose aucun cookie.{% if site.comptes_ouverts %} Si tu te connectes à ton compte, ton navigateur garde ta session dans son stockage local, et non dans un cookie, pour que tu restes connecté ; elle s'efface quand tu te déconnectes.{% endif %}{% if site.paiements_stripe %} Seule exception : quand tu ouvres le paiement par carte d'un billet, Stripe dépose des cookies nécessaires à la sécurité du paiement et à la lutte contre la fraude, qui ne servent ni à la publicité ni à te suivre.{% endif %}

{% if site.cloudflare_analytics != "" %}Pour savoir combien de personnes lisent le site et quelles pages les intéressent, nous utilisons Cloudflare Web Analytics, un outil de mesure d'audience sans cookie. Il ne collecte aucune donnée permettant de t'identifier et ne te suit pas d'un site à l'autre : nous voyons seulement des chiffres globaux (nombre de visites, pages vues, pays, site d'origine). Cloudflare, Inc. peut traiter ces données aux États-Unis, dans le cadre du Data Privacy Framework UE-États-Unis.{% else %}Le site n'utilise aucun outil de mesure d'audience.{% endif %} Les vignettes des vidéos sont affichées depuis les serveurs de YouTube, ce qui leur transmet ton adresse IP. Le lecteur vidéo YouTube, lui, ne se charge que lorsque tu cliques sur lecture, en mode « confidentialité renforcée » (youtube-nocookie.com).

Dernière mise à jour : 22 décembre 2026.
