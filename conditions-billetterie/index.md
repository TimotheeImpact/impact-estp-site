---
layout: page
title: "Conditions de la billetterie"
etiquette: "Assos"
intro: "Ce qui s'applique quand une asso vend ses billets par carte dans l'appli Impact."
description: "Conditions du paiement par carte des billets d'assos dans l'appli Impact ESTP : vendeur, frais Stripe et Impact, remboursements."
---

{% if site.paiements_stripe %}
## Le service

Impact permet aux assos de l'ESTP de vendre leurs billets par carte dans l'appli. L'élève paie dans l'appli et reçoit tout de suite son billet QR, que l'asso scanne à l'entrée.

## Qui vend

L'asso qui organise l'évènement est le vendeur. Elle fixe le prix, le nombre de places et les conditions de l'évènement. Impact fournit l'outil, mais ne vend rien et n'organise rien.

## Où va l'argent

Le paiement passe par **Stripe**. L'argent va directement sur le compte Stripe de l'asso, puis sur son compte bancaire. Impact ne touche jamais l'argent des billets.

Pour ouvrir son compte, l'asso donne elle-même ses informations à Stripe : SIREN ou RNA, RIB, identité de son représentant. Une asso sans SIREN ni RNA peut utiliser HelloAsso.

## Les frais

- Stripe prend environ 1,5 % + 0,25 € par billet payé avec une carte européenne. Ce tarif est fixé par Stripe.
- Impact prend {{ site.billetterie_frais_pourcent | default: 0.8 | replace: ".", "," }} % du prix du billet pour proposer ce service et ne fait aucune marge dessus.
- Les frais sont retenus à chaque paiement : l'asso n'a rien à avancer.
- Un billet gratuit ne coûte rien.
- HelloAsso reste possible, et gratuit pour l'asso.

Le simulateur de Gérer mon asso calcule le coût exact d'un évènement.

## Remboursements

L'asso décide de rembourser ou non, et le fait depuis son tableau de bord Stripe. Le billet remboursé disparaît de l'appli. Si l'évènement est annulé, l'asso rembourse les élèves qui ont payé.

Les frais de Stripe et d'Impact ne sont pas rendus lors d'un remboursement. Seule exception : un paiement en double est remboursé automatiquement, frais compris.

Un élève qui veut être remboursé s'adresse à l'asso qui organise.

## Changements

Impact peut changer ses frais. Les assos sont prévenues au moins 30 jours avant, et le nouveau taux ne s'applique qu'aux billets vendus ensuite.

## Contact

{% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[page Contact]({{ "/contact/" | relative_url }}){% endif %}

Dernière mise à jour : 22 décembre 2026.
{% endif %}
