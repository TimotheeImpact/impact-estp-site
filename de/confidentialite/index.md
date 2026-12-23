---
layout: page
title: Datenschutzerklärung
etiquette: Personenbezogene Daten
intro: "Was wir mit den Daten machen, die du uns anvertraust, und wie du sie löschen lassen kannst."
description: "Datenschutzerklärung von Impact ESTP: Daten aus dem Praktikums-Talentpool, den Bewerbungen, dem Kontaktformular und dem Newsletter, Speicherdauer und deine Rechte."
---

## Wer für deine Daten verantwortlich ist

Verantwortlich für die auf dieser Website und in der App erhobenen Daten ist der Verein {{ site.association }} (SIREN {{ site.siren }}, Sitz: {{ site.siege }}), vertreten durch {{ site.directeur_publication }}, {{ site.role_directeur_de }}. Für Fragen und Anliegen dazu kannst du uns {% if site.email != "" %}an [{{ site.email }}](mailto:{{ site.email }}) schreiben{% else %}über die [LinkedIn-Seite von Impact ESTP]({{ site.linkedin }}) schreiben{% endif %}.

## Was wir erheben und wozu

Wenn du dich für den Praktikums-Talentpool anmeldest, erheben wir deine Hochschule, dein Studienjahr, deine Fachrichtung, die Art deiner Suche, deine Verfügbarkeit und deine E-Mail-Adresse, um dir Angebote für Praktika, duales Studium oder Stellen vorzuschlagen, die zu deiner Suche passen. Wenn du dich fürs Team bewirbst, erhalten wir deinen Namen, deine E-Mail-Adresse, deine Hochschule, dein Studienjahr, deine Interessen und deine Nachricht sowie Lebenslauf und Anschreiben, falls du sie anhängst, um auf deine Bewerbung zu antworten und das Team zu organisieren. Das Kontaktformular übermittelt uns deinen Namen, deine E-Mail-Adresse, den Betreff, deine Hochschule oder dein Unternehmen, falls du sie angibst, deine Nachricht und die Anhänge, die du hinzufügst (höchstens zwei), nur damit wir dir antworten können.

Für den Newsletter brauchen wir deine E-Mail-Adresse sowie deinen Vornamen und dein Profil (Studium, Unternehmen, Hochschule), falls du sie angibst: Sie dienen nur dazu, dir einmal im Monat den Newsletter von Impact ESTP zu schicken. Mit deiner schriftlichen Zustimmung können wir außerdem auf der Seite Unternehmen ein öffentliches Profil veröffentlichen, das Unternehmen deine Praktikumssuche vorstellt: Es enthält deinen Vornamen und die Initiale deines Nachnamens, deine Hochschule, deinen Studiengang, die gesuchte Art des Praktikums, seine Dauer, den Ort, eine Vorstellung und deine Stärken, aber nie deine E-Mail-Adresse, Telefonnummer oder ein Foto.{% unless site.comptes_ouverts %} Diese gesamte Verarbeitung beruht auf deiner Einwilligung, die du erteilst, indem du das Kästchen im Formular ankreuzt, und die du jederzeit widerrufen kannst.{% endunless %}
{% if site.comptes_ouverts %}

Wenn du ein Konto für Studierende anlegst (Seite Mein Profil), speichern wir deine E-Mail-Adresse, deinen Vornamen, deinen Nachnamen falls angegeben, deine Hochschule, dein Studienjahr, deine Fachrichtung, deine Suche, deine Verfügbarkeit und den gewünschten Ort sowie dein LinkedIn, deine Vorstellung und deinen Lebenslauf als PDF, falls du sie hinzufügst. Hinzu kommen der private Link zu deinem Stundenplan, falls du ihn mit Mein Kalender verbindest, die Unternehmen, denen du folgst, die Fragen, die du ihnen stellst (ohne deinen Namen und nach Prüfung veröffentlicht), und der Link, über den du gekommen bist (Anmeldekampagne). Diese Angaben dienen dazu, dein Konto zu verwalten, dir Angebote zu machen und, nur wenn du das entsprechende Kästchen ankreuzt, dein Profil Unternehmen vorzustellen, die einstellen. Diese gesamte Verarbeitung beruht auf deiner Einwilligung, die du erteilst, indem du das Kästchen im Formular ankreuzt, und die du jederzeit widerrufen kannst. Deine Antworten auf die Fragen der Startseite werden gezählt und können Unternehmen als Statistik gezeigt werden, ohne deinen Namen.
{% endif %}

## Wer Zugriff darauf hat

Nur die Mitglieder des Vereinsvorstands haben Zugriff auf deine Daten, und wir verkaufen oder vermieten sie niemals. Beim Talentpool bekommt ein Unternehmen dein Profil nur, wenn du für genau dieses Angebot zugestimmt hast.{% if site.vivier_sheets != "" %} Anmeldungen für den Talentpool werden außerdem automatisch in einer privaten Google-Sheets-Tabelle gespeichert, die nur der Vorstand des Vereins öffnen kann: Google (Google Ireland Limited sowie Google LLC in den USA auf Grundlage des EU-US Data Privacy Framework) hostet diese Tabelle in unserem Auftrag und nutzt deine Daten nicht für eigene Zwecke.{% endif %}

Die Formulare laufen über den Dienst FormSubmit (formsubmit.co), der uns die Antworten per E-Mail weiterleitet, und die Website wird von GitHub, Inc. gehostet. Einige dieser Auftragsverarbeiter können Daten in den USA verarbeiten, auf Grundlage des EU-US Data Privacy Framework oder der Standardvertragsklauseln der Europäischen Kommission.{% if site.formulaire_newsletter contains "sibforms.com" %} Der Newsletter wird mit Brevo (Sendinblue SAS, Frankreich) verschickt, das die Abonnentenliste in der Europäischen Union speichert. Nach deiner Anmeldung schickt dir Brevo eine E-Mail zur Bestätigung deiner Adresse: Ohne diesen Klick erhältst du nichts, und jede Ausgabe enthält einen Abmeldelink.{% endif %}
{% if site.comptes_ouverts %}

Konten und Lebensläufe von Studierenden werden von Supabase (Supabase Inc.) auf Servern in der Europäischen Union gespeichert. Dein Lebenslauf liegt in einem privaten Bereich: Nur du und der Vorstand des Vereins können ihn öffnen.{% if site.connexion_google %} Wenn du „Weiter mit Google“ wählst, übermittelt uns Google (Google Ireland Ltd) nur deinen Namen, deine E-Mail-Adresse und dein Google-Profilbild, um dein Konto zu erstellen oder zu öffnen, und auf dein Google-Passwort haben wir nie Zugriff.{% endif %}
{% endif %}
{% if site.assistant_ouvert or site.paiements_stripe %}

{% if site.assistant_ouvert %}Wenn du den Assistenten der App nutzt, werden deine Frage, das laufende Gespräch und dein Stundenplan der nächsten 14 Tage an Anthropic (Anthropic PBC, USA, auf Grundlage der Standardvertragsklauseln der Europäischen Kommission) gesendet, um die Antwort zu schreiben. Anthropic nutzt sie nicht zum Training seiner Modelle. Impact speichert weder deine Fragen noch die Antworten: nur die Zahl der Fragen pro Tag, die nach 30 Tagen gelöscht wird.{% endif %}{% if site.paiements_stripe %} Wenn du ein Ticket in der App mit Karte bezahlst, wird die Zahlung von Stripe (Stripe Payments Europe Ltd, Irland) im Auftrag des Vereins abgewickelt, der die Veranstaltung organisiert. Stripe erhält deine E-Mail-Adresse und deine Kartendaten; Impact sieht deine Karte nie. Wir speichern nur dein Ticket, den Betrag und die Zahlungsreferenz, um es dir anzuzeigen und dem Verein das Scannen zu ermöglichen. Vereine, die Tickets verkaufen, geben ihre Angaben (SIREN- oder RNA-Nummer, Bankverbindung, Identität ihres Vertreters) direkt an Stripe.{% endif %}
{% endif %}

## Wie lange wir sie speichern

Deine Anmeldung für den Talentpool wird zwei Jahre nach unserem letzten Austausch gelöscht. Eine Bewerbung fürs Team, die nicht erfolgreich ist, wird bis zum Ende des laufenden Studienjahres aufbewahrt, eine Kontaktnachricht ein Jahr nach unserem letzten Austausch. Du bleibst für den Newsletter angemeldet, bis du dich abmeldest, was jederzeit möglich ist, und ein öffentliches Profil von Studierenden bleibt bis zum Ende deiner Praktikumssuche online, oder kürzer, wenn du die Entfernung verlangst.{% if site.comptes_ouverts %} Dein Konto bleibt bestehen, solange du es behältst: Du kannst es jederzeit selbst auf der Seite Mein Profil löschen, zusammen mit Profil und Lebenslauf, und ein Konto ohne Anmeldung seit zwei Jahren wird gelöscht.{% endif %}

## Deine Rechte

Du hast jederzeit das Recht auf Auskunft über deine Daten, auf Berichtigung und Löschung, auf eine Kopie deiner Daten und auf Widerspruch gegen ihre Nutzung. Schreib uns dazu einfach{% if site.email != "" %} an [{{ site.email }}](mailto:{{ site.email }}){% endif %}, wir antworten spätestens innerhalb eines Monats. Wenn du der Meinung bist, dass deine Rechte nicht gewahrt werden, kannst du Beschwerde bei der CNIL (der französischen Datenschutzaufsichtsbehörde) einlegen: [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookies und externe Dienste

Diese Website setzt keine Cookies.{% if site.comptes_ouverts %} Wenn du dich in deinem Konto anmeldest, speichert dein Browser deine Sitzung im lokalen Speicher und nicht in einem Cookie, damit du angemeldet bleibst; sie wird gelöscht, wenn du dich abmeldest.{% endif %}{% if site.paiements_stripe %} Einzige Ausnahme: Wenn du die Kartenzahlung für ein Ticket öffnest, setzt Stripe Cookies, die für die Sicherheit der Zahlung und die Betrugsbekämpfung nötig sind und weder der Werbung noch deiner Verfolgung dienen.{% endif %}

{% if site.cloudflare_analytics != "" %}Um zu wissen, wie viele Menschen die Website lesen und welche Seiten sie interessieren, nutzen wir Cloudflare Web Analytics, einen Dienst zur Reichweitenmessung ohne Cookies. Er erhebt keine Daten, mit denen du identifiziert werden kannst, und verfolgt dich nicht von Website zu Website: Wir sehen nur Gesamtzahlen (Anzahl der Besuche, Seitenaufrufe, Land, verweisende Website). Cloudflare, Inc. kann diese Daten in den USA verarbeiten, auf Grundlage des EU-US Data Privacy Framework.{% else %}Die Website nutzt keine Reichweitenmessung.{% endif %} Die Vorschaubilder der Videos werden von den Servern von YouTube geladen, wodurch deine IP-Adresse an YouTube übermittelt wird. Der YouTube-Videoplayer selbst wird erst geladen, wenn du auf Abspielen klickst, und zwar im „erweiterten Datenschutzmodus“ (youtube-nocookie.com).

Letzte Aktualisierung: 22. Dezember 2026.

*Diese Übersetzung dient nur der Information. Maßgeblich ist die französische Fassung.*
