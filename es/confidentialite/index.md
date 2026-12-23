---
layout: page
title: "Política de privacidad"
etiquette: "Datos personales"
intro: "Lo que hacemos con los datos que nos confías y cómo pedir que se borren."
description: "Política de privacidad de Impact ESTP: datos recogidos a través de la bolsa de prácticas, las candidaturas al equipo, el formulario de contacto y la newsletter, plazos de conservación y tus derechos."
lang: es
---

## Who is responsible for your data

The association {{ site.association }} (SIREN {{ site.siren }}, registered office: {{ site.siege }}), represented by {{ site.directeur_publication }}, {{ site.role_directeur_en }}, is responsible for the data collected on this website and in the app. For any question or request about it, you can write to us {% if site.email != "" %}at [{{ site.email }}](mailto:{{ site.email }}){% else %}on [Impact ESTP's LinkedIn page]({{ site.linkedin }}){% endif %}.

## What we collect, and why

When you join the internship talent pool, we collect your school, year, specialisation, the type of opportunity you are looking for, your availability and your email, to offer you internships, work-study placements or jobs that match your search. When you apply to join the team, we receive your name, email, school, year, interests and message, along with your CV and cover letter if you attach them, in order to reply to your application and organise the team. The contact form sends us your name, email, subject, your school or company if you provide it, your message and any attachments you add (two at most), only so that we can reply to you.

Signing up for the newsletter requires your email, plus your first name and profile (student, company, school) if you provide them: they are only used to send you the Impact ESTP newsletter once a month. With your written consent, we may also publish a public student profile on the Companies page that presents your internship search to companies: it contains your first name and the initial of your surname, your school, programme, the type of internship sought, its duration, location, an introduction and your strengths, but never your email, phone number or photo.{% unless site.comptes_ouverts %} All of this processing is based on your consent, which you give by ticking the box on the form and can withdraw at any time.{% endunless %}
{% if site.comptes_ouverts %}

If you create a student account (My profile page), we keep your email, first name, last name if you provide it, school, year, specialisation, what you are looking for, availability and preferred location, as well as your LinkedIn, a few words about you and your CV as a PDF if you add them. This also includes the private link to your timetable if you connect it to My calendar, the companies you follow, the questions you ask them (published without your name, after review) and the link you signed up through (sign-up campaign). This information is used to manage your account, offer you opportunities and, only if you tick the box provided, present your profile to companies that are hiring. All of this processing is based on your consent, which you give by ticking the box on the form and can withdraw at any time. Your answers to the questions on the home page are counted and may be shown to companies as statistics, without your name.
{% endif %}

## Who has access to it

Only the members of the association's board have access to your data, and we never sell or rent it out. For the talent pool, a company receives your profile only if you have given your agreement for that specific offer.{% if site.vivier_sheets != "" %} Talent pool sign-ups are also saved automatically in a private Google Sheets spreadsheet that only the association's board can open: Google (Google Ireland Limited, and Google LLC in the United States under the EU-US Data Privacy Framework) hosts this spreadsheet on our behalf and does not use your data for its own purposes.{% endif %}

The forms go through the FormSubmit service (formsubmit.co), which forwards the responses to us by email, and the website is hosted by GitHub, Inc. Some of these providers may process data in the United States, under the EU-US Data Privacy Framework or the European Commission's standard contractual clauses.{% if site.formulaire_newsletter contains "sibforms.com" %} The newsletter is sent with Brevo (Sendinblue SAS, France), which stores the subscriber list in the European Union. After you sign up, Brevo sends you an email to confirm your address: without that click you receive nothing, and every issue contains an unsubscribe link.{% endif %}
{% if site.comptes_ouverts %}

Student accounts and CVs are hosted by Supabase (Supabase Inc.), on servers located in the European Union. Your CV is stored in a private space: only you and the association's board can open it.{% if site.connexion_google %} If you choose “Continue with Google”, Google (Google Ireland Ltd) only shares your name, email and Google profile picture with us, to create or open your account, and we never have access to your Google password.{% endif %}
{% endif %}
{% if site.assistant_ouvert or site.paiements_stripe %}

{% if site.assistant_ouvert %}Si usas el Asistente de la app, tu pregunta, la conversación en curso y tu horario de los próximos 14 días se envían a Anthropic (Anthropic PBC, Estados Unidos, en el marco de las cláusulas contractuales tipo de la Comisión Europea) para escribir la respuesta. Anthropic no los usa para entrenar sus modelos. Impact no guarda ni tus preguntas ni las respuestas: solo el número de preguntas por día, que se borra a los 30 días.{% endif %}{% if site.paiements_stripe %} Si pagas una entrada con tarjeta en la app, el pago lo procesa Stripe (Stripe Payments Europe Ltd, Irlanda) por cuenta de la asociación que organiza el evento. Stripe recibe tu e-mail y los datos de tu tarjeta; Impact nunca ve tu tarjeta. Solo guardamos tu entrada, su importe y la referencia del pago, para mostrártela y que la asociación pueda escanearla. Las asociaciones que venden entradas dan sus datos (SIREN o RNA, cuenta bancaria, identidad de su representante) directamente a Stripe.{% endif %}
{% endif %}

## How long we keep it

Your talent pool sign-up is kept for two years after our last exchange, then deleted. An application to join the team that is not successful is kept until the end of the current academic year, and a contact message for one year after our last exchange. You stay subscribed to the newsletter until you unsubscribe, which you can do at any time, and a public student profile stays online until the end of your internship search, or less if you ask us to remove it.{% if site.comptes_ouverts %} Your student account is kept for as long as you keep it: you can delete it yourself at any time from the My profile page, together with your profile and CV, and an account with no sign-in for two years is deleted.{% endif %}

## Your rights

At any time, you can ask to access your data, correct it, delete it, obtain a copy of it or object to its use. Just write to us{% if site.email != "" %} at [{{ site.email }}](mailto:{{ site.email }}){% endif %}, and we will reply within one month at the latest. If you believe your rights are not being respected, you can lodge a complaint with the CNIL (the French data protection authority) at [cnil.fr](https://www.cnil.fr/fr/plaintes).

## Cookies and third-party services

This website does not set any cookies.{% if site.comptes_ouverts %} If you sign in to your account, your browser keeps your session in its local storage, not in a cookie, so that you stay signed in; it is erased when you sign out.{% endif %}{% if site.paiements_stripe %} The only exception: when you open the card payment for a ticket, Stripe sets cookies needed for payment security and fraud prevention, which are not used for advertising or to track you.{% endif %}

{% if site.cloudflare_analytics != "" %}To find out how many people read the website and which pages interest them, we use Cloudflare Web Analytics, a cookie-free audience measurement tool. It does not collect any data that could identify you and does not track you from one website to another: we only see overall figures (number of visits, page views, country, referring website). Cloudflare, Inc. may process this data in the United States, under the EU-US Data Privacy Framework.{% else %}The website does not use any audience measurement tool.{% endif %} Video thumbnails are displayed from YouTube's servers, which passes your IP address on to them. The YouTube video player itself only loads when you click play, in “privacy-enhanced mode” (youtube-nocookie.com).

Last updated: 22 December 2026.

*This is a translation provided for convenience. The French version prevails.*
