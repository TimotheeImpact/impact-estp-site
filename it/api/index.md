---
layout: page
title: Collegate le vostre offerte a Impact ESTP
etiquette: API aziende
intro: "Le vostre offerte di stage, apprendistato e lavoro pubblicate automaticamente su impactestp.fr, senza inserirle a mano."
description: "API delle offerte di Impact ESTP: flusso letto ogni ora o invio con chiave API, campi accettati, statistiche di visualizzazioni e clic."
lang: it
---

Due modi, a scelta. In entrambi i casi le vostre offerte compaiono nella pagina [Stage](/it/stages/), nell'app e nell'avviso del lunedì inviato agli studenti, con la dicitura « Direttamente dall'azienda ».

## 1. Il più semplice: il vostro flusso di offerte

Inviate a [contact@impactestp.fr](mailto:contact@impactestp.fr) l'indirizzo del vostro flusso di offerte. Lo leggiamo **ogni ora**: un'offerta aggiunta compare entro un'ora, un'offerta tolta dal flusso scompare anche dal sito.

Formati accettati:

- **XML**: flusso di annunci in formato Indeed, flusso RSS o esportazione del vostro software di selezione (Workday, SuccessFactors, Taleo, Teamtailor, Welcome Kit…);
- **JSON**: un elenco di offerte con i campi descritti sotto;
- una **pagina carriere** che contiene offerte in formato schema.org `JobPosting` (il formato letto da Google per il lavoro).

## 2. Con l'API e la vostra chiave

Vi forniamo una chiave (inizia con `imp_`). Tenetela segreta: permette di pubblicare a vostro nome.

Indirizzo unico: `https://unongkmijrgveiwumrmt.supabase.co/functions/v1/offres`, con l'intestazione `Authorization: Bearer imp_VOSTRA_CHIAVE`.

| Metodo | Cosa fa |
|---|---|
| `POST` | aggiunge o aggiorna un'offerta, o un elenco `{"offres": [...]}` (al massimo 200 per invio) |
| `PUT` | sincronizza: l'elenco inviato diventa il vostro elenco completo, le altre offerte vengono ritirate |
| `DELETE ?ref=…` | ritira un'offerta |
| `GET` | elenca le vostre offerte |
| `GET ?stats` | visualizzazioni, clic e candidature degli ultimi 90 giorni |

Esempio:

{% include api-exemple.md %}

### I campi

| Campo | Obbligatorio | Dettaglio |
|---|---|---|
| `ref` | sì | il vostro riferimento dell'offerta; un nuovo invio con lo stesso riferimento aggiorna l'offerta |
| `titre` | sì | titolo del posto (al massimo 200 caratteri) |
| `titre_en` | no | titolo in inglese, mostrato sul sito in inglese, italiano e tedesco |
| `type` | no | `stage`, `alternance` (apprendistato), `emploi` (lavoro) o `vie` (altrimenti dedotto dal testo, stage per impostazione predefinita) |
| `lieu` | no | città; la zona (Île-de-France, regioni, estero) è dedotta automaticamente |
| `duree`, `debut` | no | testo libero, ad esempio « 6 mesi » e « Febbraio 2027 » |
| `description` | no | mansioni e profilo (al massimo 4 000 caratteri, l'HTML viene ripulito) |
| `lien` | no | la vostra pagina di candidatura (https); senza link, gli studenti si candidano tramite Impact |
| `expire_le` | no | data di fine pubblicazione (AAAA-MM-GG) |

Sono accettati anche i nomi inglesi (`title`, `url`, `city`, `employmentType`, `validThrough`) e il formato schema.org `JobPosting`.

### Le risposte

Ogni risposta è in JSON. Un invio riuscito restituisce il numero di offerte pubblicate, ritirate e online, e le offerte rifiutate con il motivo. Errori: `401` chiave assente o non valida, `400` invio illeggibile o incompleto, `404` riferimento sconosciuto, `413` invio oltre 1 MB. Al massimo 300 offerte online per azienda.

## Misurare cosa rendono le vostre offerte

Per ogni offerta contiamo le **visualizzazioni** (offerta mostrata sullo schermo di uno studente connesso), i **clic** su « Vedi l'offerta » o « Candidati » e le **candidature** ricevute tramite Impact. I link verso il vostro sito contengono `utm_source=impactestp`, per ritrovare questi candidati nelle vostre statistiche. Ottenete questi dati con `GET ?stats`, o nel resoconto che vi inviamo.

Domande o richiesta di una chiave: [contact@impactestp.fr](mailto:contact@impactestp.fr).
