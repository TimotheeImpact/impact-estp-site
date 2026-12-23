---
layout: page
title: Informativa sulla privacy
etiquette: Dati personali
intro: "Cosa facciamo delle informazioni che ci affidi, e come farle rimuovere."
description: "Informativa sulla privacy di Impact ESTP: dati raccolti dal bacino di talenti per stage, dalle candidature, dal modulo di contatto e dalla newsletter, periodo di conservazione e diritti."
lang: it
---

## Chi è responsabile dei tuoi dati

L'associazione {{ site.association }} (SIREN {{ site.siren }}, sede: {{ site.siege }}), rappresentata da {{ site.directeur_publication }}, {{ site.role_directeur_it }}, è responsabile dei dati raccolti su questo sito e nell'app. Per qualsiasi domanda o richiesta in merito, puoi scriverci {% if site.email != "" %}a [{{ site.email }}](mailto:{{ site.email }}){% else %}sulla [pagina LinkedIn di Impact ESTP]({{ site.linkedin }}){% endif %}.

## Cosa raccogliamo, e perché

Quando ti iscrivi al bacino di talenti per stage, raccogliamo la tua scuola, l'anno, la specializzazione, il tipo di ricerca, la disponibilità e la tua e-mail, per proporti offerte di stage, di apprendistato o di lavoro in linea con la tua ricerca. Quando ti candidi per entrare nel team, riceviamo il tuo nome, la tua e-mail, la scuola, l'anno, i tuoi interessi e il tuo messaggio, oltre al CV e alla lettera motivazionale se li alleghi, per rispondere alla tua candidatura e organizzare il team. Il modulo di contatto ci trasmette il tuo nome, la tua e-mail, l'oggetto, la scuola o l'azienda se la indichi, il tuo messaggio e gli allegati che aggiungi (massimo due), solo per risponderti.

L'iscrizione alla newsletter richiede la tua e-mail, oltre al nome e al profilo (studente, azienda, scuola) se li indichi: servono solo a inviarti la newsletter di Impact ESTP una volta al mese. Con il tuo consenso scritto, possiamo anche pubblicare sulla pagina Aziende un profilo pubblico dello studente che presenta la tua ricerca di stage alle aziende: contiene il tuo nome e l'iniziale del cognome, la scuola, il percorso, il tipo di stage cercato, la durata, il luogo, una presentazione e i tuoi punti di forza, ma mai la tua e-mail, il telefono o la foto.{% unless site.comptes_ouverts %} Tutti questi trattamenti si basano sul tuo consenso, che dai spuntando la casella del modulo e che puoi ritirare in qualsiasi momento.{% endunless %}
{% if site.comptes_ouverts %}

Se crei un account studente (pagina Il mio profilo), conserviamo la tua e-mail, il nome, il cognome se lo indichi, la scuola, l'anno, la specializzazione, cosa cerchi, la disponibilità e il luogo desiderato, oltre al tuo LinkedIn, alla presentazione e al CV in PDF se li aggiungi. Si aggiungono il link privato del tuo orario se lo colleghi a Il mio calendario, le aziende che segui, le domande che fai loro (pubblicate senza il tuo nome, dopo una revisione) e il link da cui sei arrivato (campagna di iscrizione). Queste informazioni servono a gestire il tuo account, a proporti offerte e, solo se spunti l'apposita casella, a presentare il tuo profilo alle aziende che assumono. Tutti questi trattamenti si basano sul tuo consenso, che dai spuntando la casella del modulo e che puoi ritirare in qualsiasi momento. Le tue risposte alle domande della pagina iniziale vengono conteggiate e possono essere presentate alle aziende sotto forma di statistiche, senza il tuo nome.
{% endif %}

## Chi vi ha accesso

Solo i membri del consiglio direttivo dell'associazione hanno accesso ai tuoi dati, e non li vendiamo né li affittiamo mai. Per il bacino di talenti, un'azienda riceve il tuo profilo solo se hai dato il tuo consenso per quella specifica offerta.{% if site.vivier_sheets != "" %} Le iscrizioni al bacino di talenti vengono anche salvate automaticamente in un foglio Google Sheets privato, che solo il direttivo dell'associazione può aprire: Google (Google Ireland Limited, e Google LLC negli Stati Uniti nell'ambito del Data Privacy Framework UE-USA) ospita questo foglio per nostro conto, senza usare i tuoi dati per fini propri.{% endif %}

I moduli passano attraverso il servizio FormSubmit (formsubmit.co), che ci trasmette le risposte via e-mail, e il sito è ospitato da GitHub, Inc. Alcuni di questi fornitori possono trattare dati negli Stati Uniti, nell'ambito del Data Privacy Framework UE-USA o di clausole contrattuali tipo della Commissione europea.{% if site.formulaire_newsletter contains "sibforms.com" %} La newsletter è inviata con Brevo (Sendinblue SAS, Francia), che conserva l'elenco degli iscritti nell'Unione europea. Dopo l'iscrizione, Brevo ti invia un'e-mail per confermare il tuo indirizzo: senza quel clic non ricevi nulla, e ogni numero contiene un link per disiscriverti.{% endif %}
{% if site.comptes_ouverts %}

Gli account studente e i CV sono ospitati da Supabase (Supabase Inc.), su server situati nell'Unione europea. Il tuo CV è conservato in uno spazio privato: solo tu e il direttivo dell'associazione potete aprirlo.{% if site.connexion_google %} Se scegli « Continua con Google », Google (Google Ireland Ltd) ci trasmette solo il tuo nome, la tua e-mail e la tua foto del profilo Google, per creare o aprire il tuo account, e non abbiamo mai accesso alla tua password Google.{% endif %}
{% endif %}
{% if site.assistant_ouvert or site.paiements_stripe %}

{% if site.assistant_ouvert %}Se usi l'Assistente dell'app, la tua domanda, la conversazione in corso e il tuo orario dei prossimi 14 giorni vengono inviati ad Anthropic (Anthropic PBC, Stati Uniti, nel quadro delle clausole contrattuali tipo della Commissione europea) per scrivere la risposta. Anthropic non li usa per addestrare i suoi modelli. Impact non conserva né le tue domande né le risposte: solo il numero di domande al giorno, cancellato dopo 30 giorni.{% endif %}{% if site.paiements_stripe %} Se paghi un biglietto con la carta nell'app, il pagamento è gestito da Stripe (Stripe Payments Europe Ltd, Irlanda) per conto dell'associazione che organizza l'evento. Stripe riceve la tua e-mail e i dati della tua carta; Impact non vede mai la tua carta. Conserviamo solo il tuo biglietto, il suo importo e il riferimento del pagamento, per mostrartelo e permettere all'associazione di scansionarlo. Le associazioni che vendono biglietti forniscono i loro dati (SIREN o RNA, IBAN, identità del rappresentante) direttamente a Stripe.{% endif %}
{% endif %}

## Per quanto tempo li conserviamo

La tua iscrizione al bacino di talenti è conservata per due anni dopo il nostro ultimo contatto, poi viene cancellata. Una candidatura al team che non va a buon fine è conservata fino alla fine dell'anno accademico in corso, e un messaggio di contatto per un anno dopo il nostro ultimo contatto. Resti iscritto alla newsletter fino alla tua disiscrizione, che puoi chiedere in qualsiasi momento, e un profilo pubblico dello studente resta online fino alla fine della tua ricerca di stage, o meno a lungo se ne chiedi la rimozione.{% if site.comptes_ouverts %} Il tuo account studente è conservato finché lo tieni: puoi eliminarlo tu stesso in qualsiasi momento dalla pagina Il mio profilo, insieme al profilo e al CV, e un account senza accessi per due anni viene eliminato.{% endif %}

## I tuoi diritti

Puoi in qualsiasi momento chiedere di accedere ai tuoi dati, correggerli, cancellarli, ottenerne una copia oppure opporti al loro utilizzo. Basta scriverci{% if site.email != "" %} a [{{ site.email }}](mailto:{{ site.email }}){% endif %}, e rispondiamo entro un mese al massimo. Se ritieni che i tuoi diritti non siano rispettati, puoi presentare un reclamo alla CNIL (l'autorità francese per la protezione dei dati) su [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookie e servizi esterni

Questo sito non installa alcun cookie.{% if site.comptes_ouverts %} Se accedi al tuo account, il browser conserva la tua sessione nella sua memoria locale, e non in un cookie, per lasciarti connesso; viene cancellata quando esci.{% endif %}{% if site.paiements_stripe %} Unica eccezione: quando apri il pagamento con carta di un biglietto, Stripe installa cookie necessari alla sicurezza del pagamento e alla lotta contro le frodi, che non servono né per la pubblicità né per seguirti.{% endif %}

{% if site.cloudflare_analytics != "" %}Per sapere quante persone leggono il sito e quali pagine le interessano, utilizziamo Cloudflare Web Analytics, uno strumento di misurazione dell'audience senza cookie. Non raccoglie alcun dato che permetta di identificarti e non ti segue da un sito all'altro: vediamo solo dati aggregati (numero di visite, pagine viste, paese, sito di provenienza). Cloudflare, Inc. può trattare questi dati negli Stati Uniti, nell'ambito del Data Privacy Framework UE-USA.{% else %}Il sito non utilizza alcuno strumento di misurazione dell'audience.{% endif %} Le miniature dei video vengono caricate dai server di YouTube, che ricevono così il tuo indirizzo IP. Il player video di YouTube, invece, si carica solo quando clicchi su play, in modalità «privacy avanzata» (youtube-nocookie.com).

Ultimo aggiornamento: 22 dicembre 2026.

*Traduzione fornita per comodità. Fa fede la versione francese.*
