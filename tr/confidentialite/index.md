---
layout: page
title: "Gizlilik politikası"
etiquette: "Kişisel veriler"
intro: "Bizimle paylaştığın bilgilerle ne yaptığımız ve nasıl sildirebileceğin."
description: "Impact ESTP gizlilik politikası: staj yetenek havuzu, ekip başvuruları, iletişim formu ve bülten aracılığıyla toplanan veriler, saklama süreleri ve hakların."
lang: tr
---
## Who is responsible for your data

The association **{{ site.association }}** (SIREN {{ site.siren }}, registered office: {{ site.siege }}), represented by {{ site.directeur_publication }}, {{ site.role_directeur_en }}.

For any question or request: {% if site.email != "" %}[{{ site.email }}](mailto:{{ site.email }}){% else %}[Impact ESTP's LinkedIn page]({{ site.linkedin }}){% endif %}.

## What we collect, and why

| Form | Information | What it is used for |
|---|---|---|
| Internship talent pool | School, year, specialisation, type of opportunity sought, availability, email | Offering you internships, work-study placements or jobs that match what you are looking for |
| Application to join the team | Name, email, school, year, interests, message, CV and cover letter if you attach them | Replying to your application and organising the team |
| Contact | Name, email, subject, school or company if you provide it, message, attachments if you add any (2 at most) | Replying to your message |
| Newsletter | Email, first name and profile (student, company, school) if you provide them | Sending you the Impact ESTP newsletter once a month |
| Public student profile (Companies page) | First name and initial of the surname, school, programme, type of internship sought, duration, location, introduction and strengths. Never an email, phone number or photo | Presenting your internship search to companies, with your written consent |{% if site.comptes_ouverts %}
| Student account (My profile page) | Email, first name, last name if you provide it, school, year, specialisation, what you are looking for, availability, preferred location, LinkedIn and a few words about you if you provide them, CV as a PDF if you upload it, the private link to your timetable if you connect it (My calendar), companies you follow and questions you ask them (published without your name, after review), the link you signed up through (sign-up campaign) | Managing your account, offering you opportunities and, only if you tick the box provided, presenting your profile to companies that are hiring |{% endif %}

This processing is based on your **consent**, which you give by ticking the box on the form. You can withdraw it at any time.

## Who has access to it

Only the members of the association's board. For the talent pool, a company receives your profile **only if you have given your agreement for that specific offer**. We never sell or rent out your data.

The forms go through the FormSubmit service (formsubmit.co), which forwards the responses to us by email. The website is hosted by GitHub, Inc. Some of these providers may process data in the United States, under the EU-US Data Privacy Framework or the European Commission's standard contractual clauses.
{% if site.formulaire_newsletter contains "sibforms.com" %}

The newsletter is sent with **Brevo** (Sendinblue SAS, France), which stores the subscriber list in the European Union. After you sign up, Brevo sends you an email to confirm your address: without that click, you receive nothing. Every issue contains an unsubscribe link.
{% endif %}
{% if site.comptes_ouverts %}

Student accounts and CVs are hosted by **Supabase** (Supabase Inc.), on servers located in the European Union. Your CV is stored in a private space: only you and the association's board can open it.
{% if site.connexion_google %}

If you choose “Continue with Google”, Google (Google Ireland Ltd) only shares your name, email and Google profile picture with us, to create or open your account. We never have access to your Google password.
{% endif %}
{% endif %}
{% if site.assistant_ouvert %}

Uygulamanın **Asistanını** kullanırsan, sorun, devam eden sohbet ve önümüzdeki 14 günlük ders programın, cevabı yazmak için **Anthropic**'e (Anthropic PBC, ABD, Avrupa Komisyonu'nun standart sözleşme maddeleri çerçevesinde) gönderilir. Anthropic bunları modellerini eğitmek için kullanmaz. Impact ne sorularını ne de cevapları saklar: yalnızca günlük soru sayısını tutar ve 30 gün sonra siler.
{% endif %}
{% if site.paiements_stripe %}

Uygulamada bir bileti kartla ödersen, ödeme etkinliği düzenleyen kulüp adına **Stripe** (Stripe Payments Europe Ltd, İrlanda) tarafından işlenir. Stripe e-posta adresini ve kart bilgilerini alır; Impact kartını asla görmez. Biletini göstermek ve kulübün taramasını sağlamak için yalnızca biletini, tutarını ve ödeme referansını saklarız. Bilet satan kulüpler bilgilerini (SIREN veya RNA numarası, banka bilgileri, temsilcilerinin kimliği) doğrudan Stripe'a verir.
{% endif %}
{% if site.vivier_sheets != "" %}

Talent pool sign-ups are also saved automatically in a private **Google Sheets** spreadsheet that only the association's board can open. Google (Google Ireland Limited, and Google LLC in the United States under the EU-US Data Privacy Framework) hosts this spreadsheet on our behalf and does not use your data for its own purposes.
{% endif %}

## How long we keep it

- Internship talent pool: **2 years after our last exchange**, then deleted.
- Application to join the team: until the end of the current academic year if it is not successful.
- Contact message: 1 year after our last exchange.
- Newsletter: until you unsubscribe, which you can do at any time.
- Public student profile: until the end of your internship search, or earlier if you ask us to remove it.{% if site.comptes_ouverts %}
- Student account: for as long as you keep it. You can delete it yourself at any time from the My profile page, together with your profile and CV. An account with no sign-in for 2 years is deleted.{% endif %}

## Your rights

At any time, you can ask to access your data, correct it, delete it, obtain a copy of it, or object to its use. Write to us{% if site.email != "" %} at [{{ site.email }}](mailto:{{ site.email }}){% endif %}: we reply within one month at the latest.

If you believe your rights are not being respected, you can lodge a complaint with the CNIL (the French data protection authority) at [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookies and third-party services

This website does not set **any cookies**.
{% if site.comptes_ouverts %}
If you sign in to your account, your browser keeps your session (in its local storage, not in a cookie) so that you stay signed in. It is erased when you sign out.
{% endif %}
{% if site.paiements_stripe %}
Tek istisna: bir bilet için kartla ödemeyi açtığında Stripe, ödeme güvenliği ve dolandırıcılıkla mücadele için gerekli çerezler bırakır. Bunlar reklam veya seni takip etmek için kullanılmaz.
{% endif %}
{% if site.cloudflare_analytics != "" %}
To find out how many people read the website and which pages interest them, we use **Cloudflare Web Analytics**, a cookie-free audience measurement tool. It does not collect any data that could identify you and does not track you from one website to another: we only see overall figures (number of visits, page views, country, referring website). Cloudflare, Inc. may process this data in the United States, under the EU-US Data Privacy Framework.
{% else %}
It does not use any audience measurement tool.
{% endif %}

Video thumbnails are displayed from YouTube's servers, which passes your IP address on to them. The YouTube video player itself only loads when you click play, in "privacy-enhanced mode" (youtube-nocookie.com).

Last updated: 22 December 2026.

*This is a translation provided for convenience. The French version prevails.*
