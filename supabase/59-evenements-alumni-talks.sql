-- Évènements ESTP Alumni de janvier à novembre 2027 (liste donnée par Timo le 23 déc. 2026)
-- et demi-finale du concours d'éloquence de Talks ESTP (5 janvier, heure et salle à confirmer).
-- À coller une fois dans Supabase > SQL Editor, puis Run. Peut être relancé sans créer de doublon. Aucune notification envoyée.
begin;
insert into public.alumni_evenements (id, debut, fin, titre, lieu, groupe, lien) values
 ('alumni-15', '2027-01-05 12:00 Europe/Paris', '2027-01-05 14:00 Europe/Paris', 'Repas mensuel', 'Restaurant Cuisine Mode d''Emploi(s), Toulouse', 'Midi-Pyrénées', 'https://www.estp-alumni.org/'),
 ('alumni-16', '2027-01-06 11:30 Europe/Paris', '2027-01-06 12:30 Europe/Paris', 'Préparer son dossier aux 8e trophées ESTP au féminin (visio n°2)', 'En ligne', 'Au féminin', 'https://www.estp-alumni.org/'),
 ('alumni-17', '2027-01-07 19:00 Europe/Paris', '2027-01-07 21:00 Europe/Paris', 'Galette des reines', 'Maison ESTP, Paris 16e', 'ESTP Alumni', 'https://www.estp-alumni.org/'),
 ('alumni-18', '2027-01-08 12:15 Europe/Paris', '2027-01-08 14:00 Europe/Paris', 'Premier déjeuner 2027', 'Restaurant du Servotel Saint-Vincent, Nice', 'Provence-Alpes-Côte-d''Azur', 'https://www.estp-alumni.org/'),
 ('alumni-19', '2027-01-09 17:00 Europe/Paris', '2027-01-09 18:00 Europe/Paris', 'Préparer son dossier aux 8e trophées ESTP au féminin (visio n°3)', 'En ligne', 'Au féminin', 'https://www.estp-alumni.org/'),
 ('alumni-20', '2027-01-12 18:45 Europe/Paris', '2027-01-12 19:45 Europe/Paris', 'Préparer son dossier aux 8e trophées ESTP au féminin (visio n°4)', 'En ligne', 'Au féminin', 'https://www.estp-alumni.org/'),
 ('alumni-21', '2027-01-15 16:00 Europe/Paris', '2027-01-15 18:00 Europe/Paris', 'Visite-conférence de l''exposition Eva Gonzales', 'Petit Palais, Paris 8e', 'ESTP Alumni', 'https://www.estp-alumni.org/'),
 ('alumni-22', '2027-01-16 10:00 Europe/Paris', '2027-01-16 11:00 Europe/Paris', 'Préparer son dossier aux 8e trophées ESTP au féminin (visio n°5)', 'En ligne', 'Au féminin', 'https://www.estp-alumni.org/'),
 ('alumni-23', '2027-01-19 09:00 Europe/Paris', '2027-01-19 11:00 Europe/Paris', 'Découvrez le nouveau Campus ESTP 2028', 'Campus ESTP, Cachan', 'Fondations et Géotechnique', 'https://www.estp-alumni.org/'),
 ('alumni-24', '2027-01-21 19:30 Europe/Paris', '2027-01-21 22:30 Europe/Paris', 'Dîner Midi-Pyrénées', 'Restaurant Cuisine Mode d''Emploi(s), Toulouse', 'Midi-Pyrénées', 'https://www.estp-alumni.org/'),
 ('alumni-25', '2027-01-29 19:30 Europe/Paris', '2027-01-29 21:30 Europe/Paris', 'Danse : « Thrice » de Damien Jalet', 'Chaillot, Théâtre national de la Danse, Paris 16e', 'Au féminin', 'https://www.estp-alumni.org/'),
 ('alumni-26', '2027-09-24 14:00 Europe/Paris', '2027-09-26 14:00 Europe/Paris', 'Promo ESTP 1977 : les 50 ans', 'Marseille', 'Promo 1977', 'https://www.estp-alumni.org/'),
 ('alumni-27', '2027-11-09 12:00 Europe/Paris', '2027-11-21 12:00 Europe/Paris', 'Voyage au Guatemala et au Honduras', 'Guatemala et Honduras', 'Club Voyages', 'https://www.estp-alumni.org/')
on conflict (id) do update set debut = excluded.debut, fin = excluded.fin, titre = excluded.titre, lieu = excluded.lieu, groupe = excluded.groupe;
-- La conférence immobilier du 20 janvier finit à 21 h.
update public.alumni_evenements set fin = '2027-01-20 21:00 Europe/Paris' where id = 'alumni-14';

alter table public.assos_evenements disable trigger assos_evenement_notif;
-- De 00:00 à 23:59 : l'appli l'affiche sur la journée, sans heure. Talks ESTP pourra compléter dans Gérer mon asso.
insert into public.assos_evenements (id, asso_id, titre, debut, fin, lieu, description, cree_par) values
 ('00000000-0000-4000-8000-000000002708', 'talks-estp', 'Demi-finale du concours d''éloquence', '2027-01-05 00:00 Europe/Paris', '2027-01-05 23:59 Europe/Paris', '', 'Heure et salle à confirmer.', null)
on conflict (id) do nothing;
alter table public.assos_evenements enable trigger assos_evenement_notif;
commit;
select (select count(*) from public.alumni_evenements where debut >= '2027-01-01') || ' évènements Alumni en 2027, demi-finale de Talks : '
  || (select count(*) from public.assos_evenements where id = '00000000-0000-4000-8000-000000002708') as resultat;
