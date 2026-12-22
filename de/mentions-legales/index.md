---
layout: page
title: Impressum
etiquette: Rechtliche Hinweise
description: "Impressum der Website von Impact ESTP: Herausgeber, Verantwortlicher für den Inhalt, Hosting und geistiges Eigentum."
---

Gemäß Artikel 6 des französischen Gesetzes *loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique* (LCEN, Gesetz vom 21. Juni 2004 über das Vertrauen in die digitale Wirtschaft) findest du hier die Angaben zum Herausgeber und zum Hoster dieser Website.

## Herausgeber der Website

Die Website wird vom Verein **{{ site.association }}** herausgegeben, einem Verein ohne Gewinnzweck nach dem französischen Vereinsgesetz vom 1. Juli 1901 (*loi du 1er juillet 1901*).

- Sitz: {{ site.siege }}
- SIREN-Nummer: {{ site.siren }}
{%- if site.rna != "" %}
- RNA-Nummer: {{ site.rna }} (angemeldet bei der Unterpräfektur L'Haÿ-les-Roses am 21. Mai 2026)
{%- endif %}
{%- if site.telephone != "" %}
- Telefon: {{ site.telephone }}
{%- endif %}
{%- if site.email != "" %}
- E-Mail: [{{ site.email }}](mailto:{{ site.email }})
{%- endif %}
{%- if site.linkedin != "" %}
- Kontakt: [LinkedIn-Seite von Impact ESTP]({{ site.linkedin }})
{%- endif %}

## Verantwortlich für den Inhalt

{{ site.directeur_publication }}, {{ site.role_directeur_de }}.

## Hosting

Die Website wird von **GitHub, Inc.** gehostet (Dienst GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, USA. Website: [github.com](https://github.com).

Die Videos werden von **YouTube** gehostet (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland).

## Geistiges Eigentum

Die Texte, Videos, Fotos, das Logo und die Marke Impact ESTP sind Eigentum des Vereins {{ site.association }}, sofern nicht anders angegeben. Jede vollständige oder teilweise Vervielfältigung ohne vorherige schriftliche Genehmigung ist untersagt.

Die Namen und Logos der auf dieser Website genannten Unternehmen gehören ihren jeweiligen Inhabern. Ihre Nennung bedeutet keine Partnerschaft, außer wenn eine solche angegeben ist.

Der Name „ESTP“ wird mit Zustimmung der ESTP verwendet. Impact ESTP ist ein unabhängiger studentischer Verein: Die in unseren Inhalten geäußerten Meinungen sind weder der Hochschule noch den Unternehmen unserer Gäste zuzurechnen.

## Gesponserte Inhalte

Wenn ein Inhalt im Rahmen einer bezahlten Partnerschaft entsteht, trägt er den Hinweis „Bezahlte Kooperation“ („Collaboration commerciale“), gemäß dem französischen Gesetz *loi n° 2023-451 du 9 juin 2023* (Gesetz vom 9. Juni 2023 über kommerziellen Einfluss).

## Personenbezogene Daten und Cookies

Diese Website setzt keine Cookies{% if site.paiements_stripe %} (außer denen von Stripe bei einer Kartenzahlung){% endif %}{% if site.cloudflare_analytics != "" %}; sie misst ihre Reichweite mit einem Dienst ohne Cookies, der dich nicht identifizieren kann{% else %} und nutzt keine Reichweitenmessung{% endif %}. Daten, die du über die Formulare sendest, verarbeiten wir wie in unserer [Datenschutzerklärung]({{ '/de/confidentialite/' | relative_url }}) beschrieben.

## Nachweise

Schriftarten Archivo, Newsreader und IBM Plex Mono, unter der SIL Open Font License.

*Diese Übersetzung dient nur der Information. Maßgeblich ist die französische Fassung.*
