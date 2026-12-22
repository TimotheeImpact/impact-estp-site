---
layout: page
title: Mentions légales
etiquette: Informations légales
description: "Mentions légales du site Impact ESTP : éditeur, directeur de la publication, hébergeur et propriété intellectuelle."
---

Conformément à l'article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique (LCEN), voici les informations sur l'éditeur et l'hébergeur de ce site.

## Éditeur du site

Le site est édité par l'association **{{ site.association }}**, association régie par la loi du 1er juillet 1901.

- Siège social : {{ site.siege }}
- Numéro SIREN : {{ site.siren }}
{%- if site.rna != "" %}
- Numéro RNA : {{ site.rna }} (déclarée à la sous-préfecture de L'Haÿ-les-Roses le 21 mai 2026)
{%- endif %}
{%- if site.telephone != "" %}
- Téléphone : {{ site.telephone }}
{%- endif %}
{%- if site.email != "" %}
- E-mail : [{{ site.email }}](mailto:{{ site.email }})
{%- endif %}
{%- if site.linkedin != "" %}
- Contact : [page LinkedIn d'Impact ESTP]({{ site.linkedin }})
{%- endif %}

## Directeur de la publication

{{ site.directeur_publication }}, {{ site.role_directeur }}.

## Hébergement

Le site est hébergé par **GitHub, Inc.** (service GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis. Site web : [github.com](https://github.com).

Les vidéos sont hébergées par **YouTube** (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irlande).

## Propriété intellectuelle

Les textes, vidéos, photographies, le logo et la marque Impact ESTP sont la propriété de l'association {{ site.association }}, sauf mention contraire. Toute reproduction, totale ou partielle, sans autorisation écrite préalable est interdite.

Les noms et logos des entreprises cités sur ce site appartiennent à leurs propriétaires respectifs. Leur mention ne signifie pas un partenariat, sauf lorsque celui-ci est indiqué.

Le nom « ESTP » est utilisé avec l'accord de l'ESTP. Impact ESTP est une association étudiante indépendante : les propos tenus dans nos contenus n'engagent ni l'école ni les entreprises des invités.

## Contenus sponsorisés

Lorsqu'un contenu est réalisé dans le cadre d'un partenariat rémunéré, il porte la mention « Collaboration commerciale », conformément à la loi n° 2023-451 du 9 juin 2023 sur l'influence commerciale.

## Données personnelles et cookies

Ce site ne dépose aucun cookie{% if site.paiements_stripe %} (sauf ceux de Stripe au moment d'un paiement par carte){% endif %}{% if site.cloudflare_analytics != "" %} ; il mesure son audience avec un outil sans cookie qui ne permet pas de t'identifier{% else %} et n'utilise aucun outil de mesure d'audience{% endif %}. Les informations envoyées par les formulaires sont traitées comme expliqué dans notre [politique de confidentialité]({{ '/confidentialite/' | relative_url }}).

## Crédits

Polices de caractères Archivo, Newsreader et IBM Plex Mono, sous licence SIL Open Font License.
