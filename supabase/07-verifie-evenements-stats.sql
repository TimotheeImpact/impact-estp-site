-- =====================================================================
-- Impact ESTP : lot 6, profil vérifié, « J'y vais » aux évènements, statistiques
-- Peut être relancé sans risque. À lancer APRÈS les scripts 05 et 06.
-- =====================================================================

-- 1. Badge « Profil vérifié » : coché à la main par Impact (Table Editor > etudiants > verifie).
alter table public.etudiants add column if not exists verifie boolean not null default false;
-- L'élève ne peut pas se vérifier lui-même : la valeur reste celle d'Impact.
create or replace function public.verifie_fige() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.verifie := false;
    else new.verifie := old.verifie; new.ambassadeur := old.ambassadeur; new.equipe_impact := old.equipe_impact;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists etudiants_verifie on public.etudiants;
create trigger etudiants_verifie before insert or update on public.etudiants
  for each row execute function public.verifie_fige();

-- 2. « J'y vais » sur les évènements de l'agenda (rappel par mail la veille)
create table if not exists public.evenements_participants (
  evenement_id text not null check (char_length(evenement_id) between 1 and 120),
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (evenement_id, etudiant_id)
);
alter table public.evenements_participants enable row level security;
drop policy if exists "eleve gere ses evenements" on public.evenements_participants;
create policy "eleve gere ses evenements" on public.evenements_participants
  for all to authenticated using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()));
revoke all on public.evenements_participants from anon, authenticated;
grant select, delete on public.evenements_participants to authenticated;
grant insert (evenement_id, etudiant_id) on public.evenements_participants to authenticated;

-- Nombre d'élèves inscrits par évènement (visible de tous : pas de noms).
create or replace function public.evenements_compteurs() returns table (evenement_id text, n bigint)
language sql security definer stable set search_path = '' as $$
  select evenement_id, count(*) from public.evenements_participants group by evenement_id;
$$;
revoke all on function public.evenements_compteurs() from public;
grant execute on function public.evenements_compteurs() to anon, authenticated;

-- 3. Statistiques pour Impact (SQL Editor : select * from statistiques;)
create or replace view public.statistiques with (security_invoker = true) as
  select 'Élèves inscrits' as indicateur, count(*)::text as valeur from public.etudiants
  union all select 'Inscrits ces 7 derniers jours', count(*)::text from public.etudiants where cree_le > now() - interval '7 days'
  union all select 'Profils complets (CV + présentation)', count(*)::text from public.etudiants where cv_nom <> '' and presentation <> ''
  union all select 'Profils visibles par les entreprises', count(*)::text from public.etudiants where visible_entreprises
  union all select 'Profils vérifiés', count(*)::text from public.etudiants where verifie
  union all select 'Candidatures en un clic', count(*)::text from public.candidatures
  union all select 'Sujets du forum', count(*)::text from public.forum_sujets
  union all select 'Réponses du forum', count(*)::text from public.forum_reponses
  union all select 'Inscrits grâce au parrainage', count(*)::text from public.etudiants where parraine_par <> ''
  union all select 'Votes à la question de la semaine', count(*)::text from public.sondage_votes;
revoke all on public.statistiques from anon, authenticated;

create or replace view public.statistiques_ecoles with (security_invoker = true) as
  select coalesce(nullif(ecole_autre, ''), nullif(ecole, ''), '(non renseignée)') as ecole, count(*) as eleves,
         count(*) filter (where visible_entreprises) as visibles
  from public.etudiants group by 1 order by 2 desc;
revoke all on public.statistiques_ecoles from anon, authenticated;

create or replace view public.statistiques_specialites with (security_invoker = true) as
  select coalesce(nullif(specialite, ''), '(non renseignée)') as specialite, annee, count(*) as eleves
  from public.etudiants group by 1, 2 order by 3 desc;
revoke all on public.statistiques_specialites from anon, authenticated;

create or replace view public.statistiques_semaines with (security_invoker = true) as
  select date_trunc('week', cree_le)::date as semaine, count(*) as nouveaux_inscrits
  from public.etudiants group by 1 order by 1 desc;
revoke all on public.statistiques_semaines from anon, authenticated;
