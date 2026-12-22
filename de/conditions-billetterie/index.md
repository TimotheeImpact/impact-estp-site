---
layout: page
title: "Ticketbedingungen"
etiquette: "Vereine"
intro: "Was gilt, wenn ein Verein seine Tickets in der Impact-App per Karte verkauft."
description: "Bedingungen für Kartenzahlungen von Vereinstickets in der Impact-ESTP-App: Verkäufer, Gebühren von Stripe und Impact, Erstattungen."
lang: de
---

{% if site.paiements_stripe %}
## Der Service

Mit Impact können die Vereine der ESTP ihre Tickets in der App per Karte verkaufen. Studierende bezahlen in der App und erhalten sofort ihr QR-Ticket, das der Verein am Eingang scannt.

## Wer verkauft

Der Verein, der die Veranstaltung organisiert, ist der Verkäufer. Er legt Preis, Anzahl der Plätze und Bedingungen der Veranstaltung fest. Impact stellt das Werkzeug bereit, verkauft und organisiert aber nichts.

## Wohin das Geld geht

Die Zahlung läuft über **Stripe**. Das Geld geht direkt auf das Stripe-Konto des Vereins und dann auf sein Bankkonto. Impact berührt das Ticketgeld nie.

Um sein Konto zu eröffnen, gibt der Verein seine Angaben direkt an Stripe: SIREN- oder RNA-Nummer, Bankverbindung, Identität seines Vertreters. Ein Verein ohne SIREN- oder RNA-Nummer kann HelloAsso nutzen.

## Gebühren

- Stripe nimmt etwa 1,5 % + 0,25 € pro Ticket, das mit einer europäischen Karte bezahlt wird. Diesen Tarif legt Stripe fest.
- Impact nimmt {{ site.billetterie_frais_pourcent | default: 0.8 | replace: ".", "," }} % des Ticketpreises, um diesen Service anzubieten, und macht damit keinen Gewinn.
- Die Gebühren werden bei jeder Zahlung einbehalten: Der Verein muss nichts vorstrecken.
- Ein kostenloses Ticket kostet nichts.
- HelloAsso bleibt möglich und ist für den Verein kostenlos.

Der Rechner unter „Meinen Verein verwalten“ zeigt die genauen Kosten einer Veranstaltung.

## Erstattungen

Der Verein entscheidet, ob er erstattet, und tut dies in seinem Stripe-Dashboard. Ein erstattetes Ticket verschwindet aus der App. Wird die Veranstaltung abgesagt, erstattet der Verein den Studierenden, die bezahlt haben.

Die Gebühren von Stripe und Impact werden bei einer Erstattung nicht zurückgegeben. Einzige Ausnahme: Eine doppelte Zahlung wird automatisch erstattet, Gebühren inklusive.

Wer eine Erstattung möchte, wendet sich an den organisierenden Verein.

## Änderungen

Impact kann seine Gebühren ändern. Die Vereine werden mindestens 30 Tage vorher informiert, und der neue Satz gilt nur für danach verkaufte Tickets.

## Kontakt

{% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[Kontaktseite]({{ "/de/contact/" | relative_url }}){% endif %}

Letzte Aktualisierung: 22. Dezember 2026.
{% endif %}
