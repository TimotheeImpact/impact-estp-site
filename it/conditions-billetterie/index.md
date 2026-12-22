---
layout: page
title: "Condizioni della biglietteria"
etiquette: "Associazioni"
intro: "Cosa si applica quando un'associazione vende i biglietti con la carta nell'app Impact."
description: "Condizioni del pagamento con carta dei biglietti delle associazioni nell'app Impact ESTP: venditore, commissioni Stripe e Impact, rimborsi."
lang: it
---

{% if site.paiements_stripe %}
## Il servizio

Impact permette alle associazioni dell'ESTP di vendere i biglietti con la carta nell'app. Lo studente paga nell'app e riceve subito il suo biglietto QR, che l'associazione scansiona all'ingresso.

## Chi vende

L'associazione che organizza l'evento è il venditore. Fissa il prezzo, il numero di posti e le condizioni dell'evento. Impact fornisce lo strumento, ma non vende e non organizza nulla.

## Dove vanno i soldi

Il pagamento passa da **Stripe**. I soldi vanno direttamente sul conto Stripe dell'associazione, poi sul suo conto bancario. Impact non tocca mai i soldi dei biglietti.

Per aprire il conto, l'associazione fornisce i suoi dati direttamente a Stripe: SIREN o RNA, IBAN, identità del rappresentante. Un'associazione senza SIREN né RNA può usare HelloAsso.

## Le commissioni

- Stripe prende circa l'1,5 % + 0,25 € per biglietto pagato con una carta europea. Questa tariffa è fissata da Stripe.
- Impact prende il {{ site.billetterie_frais_pourcent | default: 0.8 | replace: ".", "," }} % del prezzo del biglietto per offrire questo servizio e non ci guadagna nulla.
- Le commissioni sono trattenute a ogni pagamento: l'associazione non anticipa nulla.
- Un biglietto gratuito non costa nulla.
- HelloAsso resta possibile, e gratuito per l'associazione.

Il simulatore di Gestisci la mia associazione calcola il costo esatto di un evento.

## Rimborsi

L'associazione decide se rimborsare, e lo fa dalla sua dashboard Stripe. Il biglietto rimborsato sparisce dall'app. Se l'evento è annullato, l'associazione rimborsa gli studenti che hanno pagato.

Le commissioni di Stripe e di Impact non vengono restituite in caso di rimborso. Unica eccezione: un pagamento doppio viene rimborsato automaticamente, commissioni comprese.

Lo studente che vuole un rimborso si rivolge all'associazione che organizza.

## Modifiche

Impact può modificare le sue commissioni. Le associazioni sono avvisate almeno 30 giorni prima, e la nuova tariffa vale solo per i biglietti venduti dopo.

## Contatto

{% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[pagina Contatti]({{ "/it/contact/" | relative_url }}){% endif %}

Ultimo aggiornamento: 22 dicembre 2026.
{% endif %}
