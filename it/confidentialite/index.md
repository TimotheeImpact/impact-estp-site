---
layout: page
title: Informativa sulla privacy
etiquette: Dati personali
intro: "Cosa facciamo delle informazioni che ci affidi, e come farle rimuovere."
description: "Informativa sulla privacy di Impact ESTP: dati raccolti dal bacino di talenti per stage, dalle candidature, dal modulo di contatto e dalla newsletter, periodo di conservazione e diritti."
lang: it
---

## Chi è responsabile dei tuoi dati

L'associazione **{{ site.association }}** (SIREN {{ site.siren }}, sede: {{ site.siege }}), rappresentata da {{ site.directeur_publication }}, {{ site.role_directeur_it }}.

Per qualsiasi domanda o richiesta: {% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[pagina LinkedIn di Impact ESTP]({{ site.linkedin }}){% endif %}.

## Cosa raccogliamo, e perché

| Modulo | Informazioni | A cosa servono |
|---|---|---|
| Bacino di talenti per stage | Scuola, anno, specializzazione, tipo di ricerca, disponibilità, e-mail | Proporti offerte di stage, di apprendistato o di lavoro in linea con la tua ricerca |
| Candidatura al team | Nome, e-mail, scuola, anno, interessi, messaggio, CV e lettera motivazionale se li alleghi | Rispondere alla tua candidatura e organizzare il team |
| Contatto | Nome, e-mail, oggetto, scuola o azienda se la indichi, messaggio, allegati se ne aggiungi (massimo 2) | Rispondere al tuo messaggio |
| Newsletter | E-mail, nome e profilo (studente, azienda, scuola) se li indichi | Inviarti la newsletter di Impact ESTP una volta al mese |
| Profilo pubblico dello studente (pagina Aziende) | Nome e iniziale del cognome, scuola, percorso, tipo di stage cercato, durata, luogo, presentazione e punti di forza. Mai e-mail, telefono o foto | Presentare la tua ricerca di stage alle aziende, con il tuo consenso scritto |{% if site.comptes_ouverts %}
| Account studente (pagina Il mio profilo) | E-mail, nome, cognome se lo indichi, scuola, anno, specializzazione, cosa cerchi, disponibilità, luogo desiderato, LinkedIn e presentazione se li indichi, CV in PDF se lo carichi | Gestire il tuo account, proporti offerte e, solo se spunti l'apposita casella, presentare il tuo profilo alle aziende che assumono |{% endif %}

Questi trattamenti si basano sul tuo **consenso**, che dai spuntando la casella del modulo. Puoi ritirarlo in qualsiasi momento.

## Chi vi ha accesso

Solo i membri del consiglio direttivo dell'associazione. Per il bacino di talenti, un'azienda riceve il tuo profilo **solo se hai dato il tuo consenso per quella specifica offerta**. Non vendiamo né affittiamo mai i tuoi dati.

I moduli passano attraverso il servizio FormSubmit (formsubmit.co), che ci trasmette le risposte via e-mail. Il sito è ospitato da GitHub, Inc. Alcuni di questi fornitori possono trattare dati negli Stati Uniti, nell'ambito del Data Privacy Framework UE-USA o di clausole contrattuali tipo della Commissione europea.
{% if site.formulaire_newsletter contains "sibforms.com" %}

La newsletter è inviata con **Brevo** (Sendinblue SAS, Francia), che conserva l'elenco degli iscritti nell'Unione europea. Dopo l'iscrizione, Brevo ti invia un'e-mail per confermare il tuo indirizzo: senza quel clic non ricevi nulla. Ogni numero contiene un link per disiscriverti.
{% endif %}
{% if site.comptes_ouverts %}

Gli account studente e i CV sono ospitati da **Supabase** (Supabase Inc.), su server situati nell'Unione europea. Il tuo CV è conservato in uno spazio privato: solo tu e il direttivo dell'associazione potete aprirlo.
{% if site.connexion_google %}

Se scegli « Continua con Google », Google (Google Ireland Ltd) ci trasmette solo il tuo nome, la tua e-mail e la tua foto del profilo Google, per creare o aprire il tuo account. Non abbiamo mai accesso alla tua password Google.
{% endif %}
{% endif %}
{% if site.assistant_ouvert %}

Se usi l'**Assistente** dell'app, la tua domanda, la conversazione in corso e il tuo orario dei prossimi 14 giorni vengono inviati ad **Anthropic** (Anthropic PBC, Stati Uniti, nel quadro delle clausole contrattuali tipo della Commissione europea) per scrivere la risposta. Anthropic non li usa per addestrare i suoi modelli. Impact non conserva né le tue domande né le risposte: solo il numero di domande al giorno, cancellato dopo 30 giorni.
{% endif %}
{% if site.paiements_stripe %}

Se paghi un biglietto con la carta nell'app, il pagamento è gestito da **Stripe** (Stripe Payments Europe Ltd, Irlanda) per conto dell'associazione che organizza l'evento. Stripe riceve la tua e-mail e i dati della tua carta; Impact non vede mai la tua carta. Conserviamo solo il tuo biglietto, il suo importo e il riferimento del pagamento, per mostrartelo e permettere all'associazione di scansionarlo. Le associazioni che vendono biglietti forniscono i loro dati (SIREN o RNA, IBAN, identità del rappresentante) direttamente a Stripe.
{% endif %}
{% if site.vivier_sheets != "" %}

Le iscrizioni al bacino di talenti vengono anche salvate automaticamente in un foglio **Google Sheets** privato, che solo il direttivo dell'associazione può aprire. Google (Google Ireland Limited, e Google LLC negli Stati Uniti nell'ambito del Data Privacy Framework UE-USA) ospita questo foglio per nostro conto, senza usare i tuoi dati per fini propri.
{% endif %}

## Per quanto tempo li conserviamo

- Bacino di talenti per stage: **2 anni dopo il nostro ultimo contatto**, poi cancellazione.
- Candidatura al team: fino alla fine dell'anno accademico in corso, se non va a buon fine.
- Messaggio di contatto: 1 anno dopo il nostro ultimo contatto.
- Newsletter: fino alla tua disiscrizione, che puoi chiedere in qualsiasi momento.
- Profilo pubblico dello studente: fino alla fine della tua ricerca di stage, o prima se ne chiedi la rimozione.{% if site.comptes_ouverts %}
- Account studente: finché lo tieni. Puoi eliminarlo tu stesso in qualsiasi momento dalla pagina Il mio profilo, insieme al profilo e al CV. Un account senza accessi per 2 anni viene eliminato.{% endif %}

## I tuoi diritti

Puoi in qualsiasi momento chiedere di accedere ai tuoi dati, correggerli, cancellarli, ottenerne una copia oppure opporti al loro utilizzo. Scrivici{% if site.email != "" %} a [{{ site.email }}](mailto:{{ site.email }}){% endif %}: rispondiamo entro un mese al massimo.

Se ritieni che i tuoi diritti non siano rispettati, puoi presentare un reclamo alla CNIL (l'autorità francese per la protezione dei dati) su [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookie e servizi esterni

Questo sito non installa **alcun cookie**.
{% if site.comptes_ouverts %}
Se accedi al tuo account, il browser conserva la tua sessione (nella sua memoria locale, non in un cookie) per lasciarti connesso. Viene cancellata quando esci.
{% endif %}
{% if site.paiements_stripe %}
Unica eccezione: quando apri il pagamento con carta di un biglietto, Stripe installa cookie necessari alla sicurezza del pagamento e alla lotta contro le frodi. Non servono né per la pubblicità né per seguirti.
{% endif %}
{% if site.cloudflare_analytics != "" %}
Per sapere quante persone leggono il sito e quali pagine le interessano, utilizziamo **Cloudflare Web Analytics**, uno strumento di misurazione dell'audience senza cookie. Non raccoglie alcun dato che permetta di identificarti e non ti segue da un sito all'altro: vediamo solo dati aggregati (numero di visite, pagine viste, paese, sito di provenienza). Cloudflare, Inc. può trattare questi dati negli Stati Uniti, nell'ambito del Data Privacy Framework UE-USA.
{% else %}
Non utilizza alcuno strumento di misurazione dell'audience.
{% endif %}

Le miniature dei video vengono caricate dai server di YouTube, che ricevono così il tuo indirizzo IP. Il player video di YouTube, invece, si carica solo quando clicchi su play, in modalità «privacy avanzata» (youtube-nocookie.com).

Ultimo aggiornamento: 22 dicembre 2026.

*Traduzione fornita per comodità. Fa fede la versione francese.*
