---
layout: page
title: Ihre Stellenangebote mit Impact ESTP verbinden
etiquette: API für Unternehmen
intro: "Ihre Praktikums-, Dual- und Stellenangebote automatisch auf impactestp.fr veröffentlicht, ohne sie von Hand einzugeben."
description: "Stellen-API von Impact ESTP: stündlich gelesener Feed oder Übermittlung per API-Schlüssel, akzeptierte Felder, Statistiken zu Aufrufen und Klicks."
lang: de
---

Zwei Wege zur Auswahl. In beiden Fällen erscheinen Ihre Angebote auf der Seite [Praktika](/de/stages/), in der App und in der Montags-Benachrichtigung an die Studierenden, mit dem Vermerk „Direkt vom Unternehmen“.

## 1. Am einfachsten: Ihr Stellen-Feed

Senden Sie die Adresse Ihres Stellen-Feeds an [contact@impactestp.fr](mailto:contact@impactestp.fr). Wir lesen ihn **jede Stunde**: Ein neues Angebot erscheint innerhalb einer Stunde, ein aus dem Feed entferntes Angebot verschwindet auch bei uns.

Akzeptierte Formate:

- **XML**: Stellen-Feed im Indeed-Format, RSS-Feed oder Export Ihrer Recruiting-Software (Workday, SuccessFactors, Taleo, Teamtailor, Welcome Kit…);
- **JSON**: eine Liste von Angeboten mit den unten beschriebenen Feldern;
- eine **Karriereseite** mit Angeboten im Format schema.org `JobPosting` (das Format, das Google für Stellen liest).

## 2. Über die API, mit Ihrem Schlüssel

Wir geben Ihnen einen Schlüssel (er beginnt mit `imp_`). Halten Sie ihn geheim: Er erlaubt das Veröffentlichen in Ihrem Namen.

Einzige Adresse: `https://unongkmijrgveiwumrmt.supabase.co/functions/v1/offres`, mit dem Header `Authorization: Bearer imp_IHR_SCHLUESSEL`.

| Methode | Funktion |
|---|---|
| `POST` | fügt ein Angebot hinzu oder aktualisiert es, oder eine Liste `{"offres": [...]}` (höchstens 200 pro Anfrage) |
| `PUT` | synchronisiert: Die gesendete Liste wird Ihre vollständige Liste, andere Angebote werden zurückgezogen |
| `DELETE ?ref=…` | zieht ein Angebot zurück |
| `GET` | listet Ihre Angebote |
| `GET ?stats` | Aufrufe, Klicks und Bewerbungen der letzten 90 Tage |

Beispiel:

{% include api-exemple.md %}

### Die Felder

| Feld | Pflicht | Details |
|---|---|---|
| `ref` | ja | Ihre Referenz des Angebots; eine erneute Übermittlung mit derselben Referenz aktualisiert das Angebot |
| `titre` | ja | Stellenbezeichnung (höchstens 200 Zeichen) |
| `titre_en` | nein | englischer Titel, angezeigt auf der englischen, italienischen und deutschen Seite |
| `type` | nein | `stage` (Praktikum), `alternance` (dual), `emploi` (Stelle) oder `vie` (sonst aus dem Text abgeleitet, standardmäßig Praktikum) |
| `lieu` | nein | Ort; die Zone (Großraum Paris, Regionen, Ausland) wird automatisch bestimmt |
| `duree`, `debut` | nein | freier Text, zum Beispiel „6 Monate“ und „Februar 2027“ |
| `description` | nein | Aufgaben und Profil (höchstens 4 000 Zeichen, HTML wird bereinigt) |
| `lien` | nein | Ihre Bewerbungsseite (https); ohne Link bewerben sich die Studierenden über Impact |
| `expire_le` | nein | Ende der Veröffentlichung (JJJJ-MM-TT) |

Englische Feldnamen (`title`, `url`, `city`, `employmentType`, `validThrough`) und das Format schema.org `JobPosting` werden ebenfalls akzeptiert.

### Die Antworten

Jede Antwort ist JSON. Eine erfolgreiche Anfrage liefert die Zahl der veröffentlichten, zurückgezogenen und online stehenden Angebote sowie die abgelehnten Angebote mit Grund. Fehler: `401` Schlüssel fehlt oder ungültig, `400` unlesbare oder unvollständige Anfrage, `404` unbekannte Referenz, `413` Anfrage über 1 MB. Höchstens 300 Angebote online pro Unternehmen.

## Messen, was Ihre Angebote bringen

Für jedes Angebot zählen wir **Aufrufe** (Angebot auf dem Bildschirm einer angemeldeten Person angezeigt), **Klicks** auf „Angebot ansehen“ oder „Bewerben“ und **Bewerbungen**, die über Impact eingehen. Links zu Ihrer Seite enthalten `utm_source=impactestp`, damit Sie diese Kandidaten in Ihren eigenen Statistiken wiederfinden. Diese Zahlen erhalten Sie mit `GET ?stats` oder im Bericht, den wir Ihnen schicken.

Fragen oder einen Schlüssel anfordern: [contact@impactestp.fr](mailto:contact@impactestp.fr).
