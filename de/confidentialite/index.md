---
layout: page
title: Datenschutzerklärung
etiquette: Personenbezogene Daten
intro: "Was wir mit den Daten machen, die du uns anvertraust, und wie du sie löschen lassen kannst."
description: "Datenschutzerklärung von Impact ESTP: Daten aus dem Praktikums-Talentpool, den Bewerbungen, dem Kontaktformular und dem Newsletter, Speicherdauer und deine Rechte."
---

## Wer für deine Daten verantwortlich ist

Verantwortlicher ist der Verein **{{ site.association }}** (SIREN {{ site.siren }}, Sitz: {{ site.siege }}), vertreten durch {{ site.directeur_publication }}, {{ site.role_directeur_de }}.

Für Fragen und Anliegen: {% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[LinkedIn-Seite von Impact ESTP]({{ site.linkedin }}){% endif %}.

## Was wir erheben und wozu

| Formular | Daten | Zweck |
|---|---|---|
| Praktikums-Talentpool | Hochschule, Studienjahr, Fachrichtung, Art der Suche, Verfügbarkeit, E-Mail | Dir Angebote für Praktika, Werkstudium oder duales Studium und Stellen vorschlagen, die zu deiner Suche passen |
| Bewerbung fürs Team | Name, E-Mail, Hochschule, Studienjahr, Interessen, Nachricht, Lebenslauf und Anschreiben, falls du sie anhängst | Auf deine Bewerbung antworten und das Team organisieren |
| Kontakt | Name, E-Mail, Betreff, Hochschule oder Unternehmen, falls du sie angibst, Nachricht, Anhänge, falls du welche hinzufügst (höchstens 2) | Auf deine Nachricht antworten |
| Newsletter | E-Mail, Vorname und Profil (Studium, Unternehmen, Hochschule), falls du sie angibst | Dir einmal im Monat den Newsletter von Impact ESTP schicken |
| Öffentliches Profil von Studierenden (Seite Unternehmen) | Vorname und Initiale des Nachnamens, Hochschule, Studiengang, gesuchte Art des Praktikums, Dauer, Ort, Vorstellung und Stärken. Nie E-Mail, Telefonnummer oder Foto | Deine Praktikumssuche Unternehmen vorstellen, mit deiner schriftlichen Zustimmung |{% if site.comptes_ouverts %}
| Konto für Studierende (Seite Mein Profil) | E-Mail, Vorname, Nachname falls angegeben, Hochschule, Studienjahr, Fachrichtung, Suche, Verfügbarkeit, gewünschter Ort, LinkedIn und Vorstellung falls angegeben, Lebenslauf als PDF falls hochgeladen | Dein Konto verwalten, dir Angebote machen und, nur wenn du das entsprechende Kästchen ankreuzt, dein Profil Unternehmen vorstellen, die einstellen |{% endif %}

Diese Verarbeitung beruht auf deiner **Einwilligung**, die du erteilst, indem du das Kästchen im Formular ankreuzt. Du kannst sie jederzeit widerrufen.

## Wer Zugriff darauf hat

Nur die Mitglieder des Vereinsvorstands. Beim Talentpool bekommt ein Unternehmen dein Profil **nur, wenn du für genau dieses Angebot zugestimmt hast**. Wir verkaufen oder vermieten deine Daten niemals.

Die Formulare laufen über den Dienst FormSubmit (formsubmit.co), der uns die Antworten per E-Mail weiterleitet. Die Website wird von GitHub, Inc. gehostet. Einige dieser Auftragsverarbeiter können Daten in den USA verarbeiten, auf Grundlage des EU-US Data Privacy Framework oder der Standardvertragsklauseln der Europäischen Kommission.
{% if site.formulaire_newsletter contains "sibforms.com" %}

Der Newsletter wird mit **Brevo** (Sendinblue SAS, Frankreich) verschickt, das die Abonnentenliste in der Europäischen Union speichert. Nach deiner Anmeldung schickt dir Brevo eine E-Mail zur Bestätigung deiner Adresse: Ohne diesen Klick erhältst du nichts. Jede Ausgabe enthält einen Abmeldelink.
{% endif %}
{% if site.comptes_ouverts %}

Konten und Lebensläufe von Studierenden werden von **Supabase** (Supabase Inc.) auf Servern in der Europäischen Union gespeichert. Dein Lebenslauf liegt in einem privaten Bereich: nur du und der Vorstand des Vereins können ihn öffnen.
{% if site.connexion_google %}

Wenn du „Weiter mit Google“ wählst, übermittelt uns Google (Google Ireland Ltd) nur deinen Namen, deine E-Mail-Adresse und dein Google-Profilbild, um dein Konto zu erstellen oder zu öffnen. Auf dein Google-Passwort haben wir nie Zugriff.
{% endif %}
{% endif %}
{% if site.assistant_ouvert %}

Wenn du den **Assistenten** der App nutzt, werden deine Frage, das laufende Gespräch und dein Stundenplan der nächsten 14 Tage an **Anthropic** (Anthropic PBC, USA, auf Grundlage der Standardvertragsklauseln der Europäischen Kommission) gesendet, um die Antwort zu schreiben. Anthropic nutzt sie nicht zum Training seiner Modelle. Impact speichert weder deine Fragen noch die Antworten: nur die Zahl der Fragen pro Tag, die nach 30 Tagen gelöscht wird.
{% endif %}
{% if site.paiements_stripe %}

Wenn du ein Ticket in der App mit Karte bezahlst, wird die Zahlung von **Stripe** (Stripe Payments Europe Ltd, Irland) im Auftrag des Vereins abgewickelt, der die Veranstaltung organisiert. Stripe erhält deine E-Mail-Adresse und deine Kartendaten; Impact sieht deine Karte nie. Wir speichern nur dein Ticket, den Betrag und die Zahlungsreferenz, um es dir anzuzeigen und dem Verein das Scannen zu ermöglichen. Vereine, die Tickets verkaufen, geben ihre Angaben (SIREN- oder RNA-Nummer, Bankverbindung, Identität ihres Vertreters) direkt an Stripe.
{% endif %}
{% if site.vivier_sheets != "" %}

Anmeldungen für den Talentpool werden außerdem automatisch in einer privaten **Google-Sheets**-Tabelle gespeichert, die nur der Vorstand des Vereins öffnen kann. Google (Google Ireland Limited sowie Google LLC in den USA auf Grundlage des EU-US Data Privacy Framework) hostet diese Tabelle in unserem Auftrag und nutzt deine Daten nicht für eigene Zwecke.
{% endif %}

## Wie lange wir sie speichern

- Praktikums-Talentpool: **2 Jahre nach unserem letzten Austausch**, danach werden die Daten gelöscht.
- Bewerbung fürs Team: bis zum Ende des laufenden Studienjahres, wenn die Bewerbung nicht erfolgreich ist.
- Kontaktnachricht: 1 Jahr nach unserem letzten Austausch.
- Newsletter: bis du dich abmeldest, was jederzeit möglich ist.
- Öffentliches Profil von Studierenden: bis zum Ende deiner Praktikumssuche, oder früher, wenn du die Entfernung verlangst.{% if site.comptes_ouverts %}
- Konto für Studierende: solange du es behältst. Du kannst es jederzeit selbst auf der Seite Mein Profil löschen, zusammen mit Profil und Lebenslauf. Ein Konto ohne Anmeldung seit 2 Jahren wird gelöscht.{% endif %}

## Deine Rechte

Du hast jederzeit das Recht auf Auskunft über deine Daten, auf Berichtigung und Löschung, auf eine Kopie deiner Daten und auf Widerspruch gegen ihre Nutzung. Schreib uns{% if site.email != "" %} an [{{ site.email }}](mailto:{{ site.email }}){% endif %}: Wir antworten spätestens innerhalb eines Monats.

Wenn du der Meinung bist, dass deine Rechte nicht gewahrt werden, kannst du Beschwerde bei der CNIL (der französischen Datenschutzaufsichtsbehörde) einlegen: [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookies und externe Dienste

Diese Website setzt **keine Cookies**.
{% if site.comptes_ouverts %}
Wenn du dich in deinem Konto anmeldest, speichert dein Browser deine Sitzung (im lokalen Speicher, nicht in einem Cookie), damit du angemeldet bleibst. Sie wird gelöscht, wenn du dich abmeldest.
{% endif %}
{% if site.paiements_stripe %}
Einzige Ausnahme: Wenn du die Kartenzahlung für ein Ticket öffnest, setzt Stripe Cookies, die für die Sicherheit der Zahlung und die Betrugsbekämpfung nötig sind. Sie dienen weder der Werbung noch dazu, dich zu verfolgen.
{% endif %}
{% if site.cloudflare_analytics != "" %}
Um zu wissen, wie viele Menschen die Website lesen und welche Seiten sie interessieren, nutzen wir **Cloudflare Web Analytics**, einen Dienst zur Reichweitenmessung ohne Cookies. Er erhebt keine Daten, mit denen du identifiziert werden kannst, und verfolgt dich nicht von Website zu Website: Wir sehen nur Gesamtzahlen (Anzahl der Besuche, Seitenaufrufe, Land, verweisende Website). Cloudflare, Inc. kann diese Daten in den USA verarbeiten, auf Grundlage des EU-US Data Privacy Framework.
{% else %}
Die Website nutzt keine Reichweitenmessung.
{% endif %}

Die Vorschaubilder der Videos werden von den Servern von YouTube geladen, wodurch deine IP-Adresse an YouTube übermittelt wird. Der YouTube-Videoplayer selbst wird erst geladen, wenn du auf Abspielen klickst, und zwar im „erweiterten Datenschutzmodus“ (youtube-nocookie.com).

Letzte Aktualisierung: 22. Dezember 2026.

*Diese Übersetzung dient nur der Information. Maßgeblich ist die französische Fassung.*
