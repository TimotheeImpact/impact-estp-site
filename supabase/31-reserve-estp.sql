-- =====================================================================
-- Impact ESTP : SQL 31 (demande de Timo, 14 déc. 2026).
-- L'agenda, les assos, les billets, les évènements Alumni et les retours de stage sont réservés
-- aux comptes qui ont une adresse ESTP vérifiée :
--   - soit le compte est ouvert avec une adresse @estp.fr (adresse vérifiée à la connexion),
--   - soit l'élève a confirmé son adresse @estp.fr dans Mon profil (lien reçu par mail).
-- Le grand public (sans compte, ou compte Gmail, etc.) garde les offres, les interviews, les réels et les likes.
-- Verrou côté serveur (RLS et fonctions), pas seulement dans les pages.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================

-- 1. « Élève ESTP vérifié » : adresse d'école confirmée OU compte ouvert avec une adresse d'école vérifiée.
create or replace function public.est_eleve()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.est_inscrit()
     and (exists (select 1 from public.ecole_verifications v where v.etudiant_id = (select auth.uid()) and v.confirme_le is not null)
          or exists (select 1 from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null
                     and public.domaine_ecole_ok(lower(u.email))));
$$;
revoke all on function public.est_eleve() from public, anon;
grant execute on function public.est_eleve() to authenticated;

-- Mon profil : la pastille « Adresse d'école » est verte aussi quand le compte est ouvert avec l'adresse d'école.
create or replace function public.mon_ecole()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('email', email_ecole, 'confirme', confirme_le is not null, 'envoye', envoye_le is not null)
       from public.ecole_verifications where etudiant_id = (select auth.uid()) and confirme_le is not null),
    (select jsonb_build_object('email', lower(u.email), 'confirme', true, 'envoye', true)
       from auth.users u where u.id = (select auth.uid()) and u.email_confirmed_at is not null and public.domaine_ecole_ok(lower(u.email))),
    (select jsonb_build_object('email', email_ecole, 'confirme', false, 'envoye', envoye_le is not null)
       from public.ecole_verifications where etudiant_id = (select auth.uid())),
    '{}'::jsonb);
$$;

-- Pour la fonction « notifs » (clé de service) : garder seulement les élèves vérifiés d'une liste.
create or replace function public.eleves_parmi(p_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users u
  where u.id = any (p_ids)
    and not exists (select 1 from public.comptes_bloques b where lower(u.email) = b.motif or (left(b.motif, 1) = '@' and lower(u.email) like '%' || b.motif))
    and not exists (select 1 from public.entreprises_comptes c where c.id = u.id and c.statut = 'valide')
    and (exists (select 1 from public.ecole_verifications v where v.etudiant_id = u.id and v.confirme_le is not null)
         or (u.email_confirmed_at is not null and public.domaine_ecole_ok(lower(u.email))));
$$;
revoke all on function public.eleves_parmi(uuid[]) from public, anon, authenticated;

-- 2. Assos : lecture réservée aux élèves vérifiés (l'équipe d'une asso voit toujours la sienne).
drop policy if exists "assos visibles" on public.assos;
create policy "assos visibles" on public.assos for select to authenticated
  using (active and ((select public.est_eleve()) or (select public.est_membre_asso(assos.id))));

drop policy if exists "annonces visibles" on public.assos_annonces;
create policy "annonces visibles" on public.assos_annonces for select to authenticated
  using ((select public.est_eleve()) and exists (select 1 from public.assos a where a.id = assos_annonces.asso_id and a.active));

drop policy if exists "sondages visibles" on public.assos_sondages;
create policy "sondages visibles" on public.assos_sondages for select to authenticated
  using ((select public.est_eleve()) and exists (select 1 from public.assos a where a.id = assos_sondages.asso_id and a.active));

drop policy if exists "evenements assos visibles" on public.assos_evenements;
create policy "evenements assos visibles" on public.assos_evenements for select to authenticated
  using ((select public.est_eleve())
    and statut = any (array['publie', 'annule']) and fin > now() - interval '1 day'
    and exists (select 1 from public.assos a where a.id = assos_evenements.asso_id and a.active)
    and (visibilite = 'public' or (select public.est_adherent_asso(assos_evenements.asso_id))));

-- Suivre, se déclarer membre, voter, demander l'accès, relier et lire son emploi du temps MyESTP : élèves vérifiés seulement.
drop policy if exists "eleve gere ses assos" on public.assos_abonnes;
create policy "eleve gere ses assos" on public.assos_abonnes for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()));

drop policy if exists "eleve se declare membre" on public.assos_adherents;
create policy "eleve se declare membre" on public.assos_adherents for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'en_attente' and (select public.est_eleve()));

drop policy if exists "eleve vote" on public.assos_sondages_votes;
create policy "eleve vote" on public.assos_sondages_votes for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_eleve())
    and exists (select 1 from public.assos_sondages s where s.id = assos_sondages_votes.sondage_id and not s.ferme and assos_sondages_votes.choix < cardinality(s.options)));

drop policy if exists "membre demande un acces" on public.assos_demandes;
create policy "membre demande un acces" on public.assos_demandes for insert to authenticated
  with check ((select auth.uid()) = membre_id and statut = 'en_attente' and not admin
    and (select public.est_eleve()) and (select public.mes_demandes_assos_n()) < 5);

drop policy if exists "eleve gere son agenda" on public.agendas_eleves;
create policy "eleve gere son agenda" on public.agendas_eleves for all to authenticated
  using ((select auth.uid()) = etudiant_id and (select public.est_eleve()))
  with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()));

-- Évènements des entreprises (agenda) : élèves vérifiés, et l'entreprise pour les siens.
drop policy if exists "evenements entreprises publics" on public.entreprises_evenements;
create policy "evenements entreprises publics" on public.entreprises_evenements for select to authenticated
  using ((statut = 'publie' and (select public.est_eleve())) or entreprise_id = (select public.ma_fiche_entreprise()));

-- 3. Fonctions des assos et des retours : plus rien pour les visiteurs ni les comptes non vérifiés.
create or replace function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean, a_venir bigint, membres bigint, prochain timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'),
    (select count(*) from public.assos_adherents h where h.asso_id = a.id and h.statut = 'valide')
      + (select count(*) from public.assos_membres m where m.asso_id = a.id),
    (select min(e.debut) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public')
  from public.assos a where a.active and public.est_eleve() order by a.nom;
$$;
revoke all on function public.assos_liste() from public, anon;
grant execute on function public.assos_liste() to authenticated;

create or replace function public.billets_places(p_ids uuid[])
returns table (evenement_id uuid, places integer, pris integer, mien boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.places,
         (select count(*)::int from public.assos_billets b where b.evenement_id = e.id),
         exists (select 1 from public.assos_billets b where b.evenement_id = e.id and b.etudiant_id = (select auth.uid()))
  from public.assos_evenements e
  where public.est_eleve() and e.id = any (p_ids[1:200]) and e.places is not null and e.statut = 'publie';
$$;
revoke all on function public.billets_places(uuid[]) from public, anon;
grant execute on function public.billets_places(uuid[]) to authenticated;

create or replace function public.asso_sondages_resultats(p_asso text)
returns table (sondage_id uuid, choix smallint, n bigint, mon_choix smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, v.choix, count(*),
    (select v2.choix from public.assos_sondages_votes v2 where v2.sondage_id = s.id and v2.etudiant_id = (select auth.uid()))
  from public.assos_sondages s join public.assos_sondages_votes v on v.sondage_id = s.id
  where s.asso_id = p_asso and (public.est_eleve() or public.est_membre_asso(p_asso))
  group by s.id, v.choix;
$$;
revoke all on function public.asso_sondages_resultats(text) from public, anon;
grant execute on function public.asso_sondages_resultats(text) to authenticated;

create or replace function public.asso_a_responsable(p_asso text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.est_eleve() and exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.admin);
$$;
revoke all on function public.asso_a_responsable(text) from public, anon;
grant execute on function public.asso_a_responsable(text) to authenticated;

revoke all on function public.est_adherent_asso(text) from anon;

-- Prendre un billet et rejoindre une asso (lien privé) : élèves vérifiés.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.billet_prendre(uuid)'::regprocedure);
  if position('public.est_inscrit()' in d) > 0 then
    execute replace(d, 'if not public.est_inscrit() then', 'if not public.est_eleve() then');
  end if;
  d := pg_get_functiondef('public.asso_rejoindre(text)'::regprocedure);
  if position('not public.est_inscrit()' in d) > 0 then
    execute replace(d, 'not public.est_inscrit()', 'not public.est_eleve()');
  end if;
  d := pg_get_functiondef('public.retours_liste(text)'::regprocedure);
  if position('if not public.est_inscrit() then' in d) > 0 then
    execute replace(d, 'if not public.est_inscrit() then', 'if not public.est_eleve() then');
  end if;
end $$;

-- Note des retours de stage sur les fiches entreprise : élèves vérifiés seulement.
create or replace function public.retours_resume(p_entreprise text)
returns table (n integer, note numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer, case when count(*) >= 3 then round(avg(r.note), 1) end
  from public.retours_stage r where public.est_eleve() and r.statut = 'publie' and r.entreprise_id = p_entreprise;
$$;
revoke all on function public.retours_resume(text) from public, anon;
grant execute on function public.retours_resume(text) to authenticated;

-- 4. Évènements ESTP Alumni : sortis du site public, gardés ici (élèves vérifiés seulement).
create table if not exists public.alumni_evenements (
  id text primary key,
  debut timestamptz not null,
  fin timestamptz not null,
  titre text not null,
  lieu text not null default '',
  groupe text not null default '',
  lien text not null default ''
);
comment on table public.alumni_evenements is 'Évènements ESTP Alumni affichés dans l''agenda (recopiés à la main en attendant le flux de l''association).';
alter table public.alumni_evenements enable row level security;
revoke all on public.alumni_evenements from anon, authenticated;
grant select on public.alumni_evenements to authenticated;
drop policy if exists "alumni pour les eleves" on public.alumni_evenements;
create policy "alumni pour les eleves" on public.alumni_evenements for select to authenticated using ((select public.est_eleve()));

insert into public.alumni_evenements (id, debut, fin, titre, lieu, groupe, lien) values
  ('alumni-1', '2026-12-15 19:30'::timestamp at time zone 'Europe/Paris', '2026-12-15 21:00'::timestamp at time zone 'Europe/Paris', 'Découvrez les talents oratoires des étudiants ESTP', 'Palais des Ducs de Bourgogne, Dijon', 'Bourgogne Franche-Comté', 'https://www.estp-alumni.org/event/estp-alumni-bourgogne-decouvrez-les-talents-oratoires-des-etudiants-estp/2026/12/13/1216'),
  ('alumni-2', '2026-12-16 11:00'::timestamp at time zone 'Europe/Paris', '2026-12-16 12:00'::timestamp at time zone 'Europe/Paris', 'Préparer son dossier aux 8e trophées ESTP au féminin (visio n°1)', 'En ligne', 'Au féminin', 'https://www.estp-alumni.org/event/visio-n-1-desktop-preparer-son-dossier-de-candidature-aux-8e-trophees-estp-au-feminin/2026/12/13/1228'),
  ('alumni-3', '2026-12-16 18:00'::timestamp at time zone 'Europe/Paris', '2026-12-16 20:30'::timestamp at time zone 'Europe/Paris', 'Campus ESTP Orléans : repas de Noël', 'Campus ESTP, Orléans', 'Centre', 'https://www.estp-alumni.org/event/campus-estp-orleans-repas-de-noel-retrouvons-nous-le-16-decembre/2026/12/13/1192'),
  ('alumni-4', '2026-12-16 18:30'::timestamp at time zone 'Europe/Paris', '2026-12-16 21:30'::timestamp at time zone 'Europe/Paris', 'Rencontre n°2 : de l''ESTP au service public', 'Campus de Cachan, amphi Vicat', 'Étudiants', 'https://www.estp-alumni.org/event/rencontre-estp-alumni-n-2-de-l-estp-au-service-public-campus-de-cachan/2026/12/13/1226'),
  ('alumni-5', '2026-12-17 19:00'::timestamp at time zone 'Europe/Paris', '2026-12-17 23:00'::timestamp at time zone 'Europe/Paris', 'Concours d''éloquence des étudiants d''Ora''Troyes', 'Théâtre du Quai, Troyes', 'Étudiants', 'https://www.estp-alumni.org/event/concours-d-eloquence-des-etudiants-d-ora-troyes/2026/12/13/1223'),
  ('alumni-6', '2026-12-19 19:30'::timestamp at time zone 'Europe/Paris', '2026-12-19 22:30'::timestamp at time zone 'Europe/Paris', 'Rencontre régionale élèves-ingénieurs', 'Montpellier', 'Languedoc-Roussillon', 'https://www.estp-alumni.org/event/estp-alumni-languedoc-roussillon-rencontre-regionale-eleves-ingenieurs-le-19-decembre-2026/2026/12/13/1227'),
  ('alumni-7', '2026-12-22 17:30'::timestamp at time zone 'Europe/Paris', '2026-12-22 21:00'::timestamp at time zone 'Europe/Paris', 'Rencontres régionales diplômés et étudiants', 'Maison du BTP, Marseille', 'Provence-Alpes-Côte-d''Azur', 'https://www.estp-alumni.org/event/estp-alumni-paca-rencontres-regionales-diplomes-et-etudiants/2026/12/13/1214'),
  ('alumni-8', '2026-12-23 10:00'::timestamp at time zone 'Europe/Paris', '2026-12-23 14:00'::timestamp at time zone 'Europe/Paris', 'Rencontres régionales diplômés et étudiants', 'Eiffage Construction Centre-Est, Lyon', 'Rhône-Alpes', 'https://www.estp-alumni.org/event/estp-alumni-rhone-alpes-rencontres-regionales-diplomes-et-etudiants/2026/12/13/1224'),
  ('alumni-9', '2027-01-11 19:00'::timestamp at time zone 'Europe/Paris', '2027-01-11 20:30'::timestamp at time zone 'Europe/Paris', 'Témoignage : le dépôt de bilan, ce n''est pas la mort !', 'Maison ESTP, Paris 16e', 'Créateurs Repreneurs Entrepreneurs', 'https://www.estp-alumni.org/event/estp-alumni-cre-temoignage-le-depot-de-bilan-ce-n-est-pas-la-mort/2026/12/13/1231'),
  ('alumni-10', '2027-01-12 19:00'::timestamp at time zone 'Europe/Paris', '2027-01-12 21:30'::timestamp at time zone 'Europe/Paris', 'Financer les PME à l''ère de la donnée : comment la fintech réinvente le crédit', 'Maison ESTP, Paris 16e', 'Finance', 'https://www.estp-alumni.org/'),
  ('alumni-11', '2027-01-17 14:00'::timestamp at time zone 'Europe/Paris', '2027-01-17 16:30'::timestamp at time zone 'Europe/Paris', 'Venez soutenir le LOU Rugby avec vos camarades ESTP', 'Stade de Gerland, Lyon', 'Rhône-Alpes', 'https://www.estp-alumni.org/'),
  ('alumni-12', '2027-01-18 19:00'::timestamp at time zone 'Europe/Paris', '2027-01-18 21:00'::timestamp at time zone 'Europe/Paris', 'Bien vivre une période de transition professionnelle', 'Maison ESTP, Paris 16e', 'Au féminin', 'https://www.estp-alumni.org/'),
  ('alumni-13', '2027-02-04 19:00'::timestamp at time zone 'Europe/Paris', '2027-02-04 21:00'::timestamp at time zone 'Europe/Paris', 'Soirée RH et Management', 'Maison ESTP, Paris 16e', 'ESTP Alumni', 'https://www.estp-alumni.org/')
on conflict (id) do update set debut = excluded.debut, fin = excluded.fin, titre = excluded.titre, lieu = excluded.lieu, groupe = excluded.groupe, lien = excluded.lien;
