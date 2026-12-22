---
layout: page
title: "Ticketing terms"
etiquette: "Clubs"
intro: "What applies when a club sells its tickets by card in the Impact app."
description: "Terms for card payments of club tickets in the Impact ESTP app: seller, Stripe and Impact fees, refunds."
lang: en
---

{% if site.paiements_stripe %}
## The service

Impact lets ESTP student clubs sell their tickets by card in the app. Students pay in the app and get their QR ticket straight away, which the club scans at the door.

## Who sells

The club organising the event is the seller. It sets the price, the number of places and the event's terms. Impact provides the tool, but does not sell or organise anything.

## Where the money goes

Payments go through **Stripe**. The money goes straight to the club's Stripe account, then to its bank account. Impact never touches ticket money.

To open its account, the club gives its details directly to Stripe: SIREN or RNA number, bank details, identity of its representative. A club without a SIREN or RNA number can use HelloAsso.

## Fees

- Stripe takes about 1.5% + €0.25 per ticket paid with a European card. Stripe sets this rate.
- Impact takes {{ site.billetterie_frais_pourcent | default: 0.8 }}% of the ticket price to provide this service and makes no profit on it.
- Fees are deducted with each payment: the club pays nothing upfront.
- A free ticket costs nothing.
- HelloAsso is still available, and free for the club.

The calculator in Manage my club shows the exact cost of an event.

## Refunds

The club decides whether to refund, and does it from its Stripe dashboard. A refunded ticket disappears from the app. If the event is cancelled, the club refunds the students who paid.

Stripe's and Impact's fees are not returned when a ticket is refunded. The only exception: a duplicate payment is refunded automatically, fees included.

Students who want a refund contact the club organising the event.

## Changes

Impact may change its fees. Clubs are told at least 30 days in advance, and the new rate only applies to tickets sold afterwards.

## Contact

{% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[Contact page]({{ "/contact/" | relative_url }}){% endif %}

Last updated: 22 December 2026.
{% endif %}
