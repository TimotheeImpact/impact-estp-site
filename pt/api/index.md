---
layout: page
title: "Liga as tuas ofertas de emprego ao Impact ESTP"
etiquette: "API para empresas"
intro: "As tuas ofertas de estágio, alternância e emprego publicadas automaticamente em impactestp.fr, sem introdução manual."
description: "API de ofertas do Impact ESTP: um feed lido de hora a hora ou envios com uma chave de API, campos aceites, estatísticas de visualizações e cliques."
lang: pt
---
Two ways to do it. Either way, your offers appear on the [Internships](/en/stages/) page, in the app and in the Monday alert sent to students, marked "Direct from the company".

## 1. The simplest: your job feed

Send the address of your job feed to [contact@impactestp.fr](mailto:contact@impactestp.fr). We read it **every hour**: a new offer shows up within the hour, and an offer removed from your feed disappears too.

Accepted formats:

- **XML**: Indeed-style job feed, RSS feed or an export from your recruiting software (Workday, SuccessFactors, Taleo, Teamtailor, Welcome Kit…);
- **JSON**: a list of offers with the fields described below;
- a **careers page** containing offers in the schema.org `JobPosting` format (the format Google reads for jobs).

## 2. Through the API, with your key

We give you a key (it starts with `imp_`). Keep it secret: it lets anyone publish on your behalf.

Single address: `https://unongkmijrgveiwumrmt.supabase.co/functions/v1/offres`, with the header `Authorization: Bearer imp_YOUR_KEY`.

| Method | What it does |
|---|---|
| `POST` | adds or updates one offer, or a list `{"offres": [...]}` (up to 200 per request) |
| `PUT` | syncs: the list you send becomes your full list, other offers are withdrawn |
| `DELETE ?ref=…` | withdraws an offer |
| `GET` | lists your offers |
| `GET ?stats` | views, clicks and applications over the last 90 days |

Example:

{% include api-exemple.md %}

### Fields

| Field | Required | Details |
|---|---|---|
| `ref` | yes | your reference for the offer; sending the same reference again updates the offer |
| `titre` | yes | job title (200 characters max) |
| `titre_en` | no | English title, shown on the English, Italian and German site |
| `type` | no | `stage` (internship), `alternance` (work-study), `emploi` (job) or `vie` (otherwise guessed from the text, internship by default) |
| `lieu` | no | city; the area (Paris region, other French regions, abroad) is worked out automatically |
| `duree`, `debut` | no | free text, for example "6 months" and "February 2027" |
| `description` | no | duties and profile (4,000 characters max, HTML is cleaned) |
| `lien` | no | your application page (https); without a link, students apply through Impact |
| `expire_le` | no | end of publication date (YYYY-MM-DD) |

English field names (`title`, `url`, `city`, `employmentType`, `validThrough`) and the schema.org `JobPosting` format are also accepted.

### Responses

Every response is JSON. A successful request returns the number of offers published, withdrawn and online, plus the rejected offers with the reason. Errors: `401` missing or invalid key, `400` unreadable or incomplete request, `404` unknown reference, `413` request over 1 MB. Up to 300 offers online per company.

## Measuring what your offers bring

For each offer we count **views** (offer shown on a signed-in student's screen), **clicks** on "View offer" or "Apply" and **applications** received through Impact. Links to your site carry `utm_source=impactestp`, so you can find these candidates in your own analytics. Get these figures with `GET ?stats`, or in the report we send you.

Questions, or to request a key: [contact@impactestp.fr](mailto:contact@impactestp.fr).
