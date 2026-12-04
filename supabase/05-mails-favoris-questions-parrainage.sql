-- =====================================================================
-- Impact ESTP : lot 4, mails automatiques, favoris, questions aux invités, parrainage
-- Peut être relancé sans risque (il ne supprime aucune donnée).
-- =====================================================================

-- 1. Profil : alerte offres du lundi, code de parrainage, parrain
alter table public.etudiants add column if not exists alerte_offres boolean not null default true;
alter table public.etudiants add column if not exists code_parrain text not null default substr(md5(random()::text || clock_timestamp()::text), 1, 8);
alter table public.etudiants add column if not exists parraine_par text not null default '' check (char_length(parraine_par) <= 12);
create unique index if not exists etudiants_code_parrain on public.etudiants (code_parrain);

-- Le code de parrainage ne change jamais ; le parrain se choisit une seule fois et ne peut pas être soi-même.
create or replace function public.parrainage_fige() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.code_parrain := old.code_parrain;
    if old.parraine_par <> '' then new.parraine_par := old.parraine_par; end if;
  end if;
  if new.parraine_par = new.code_parrain then new.parraine_par := ''; end if;
  return new;
end $$;
drop trigger if exists etudiants_parrainage on public.etudiants;
create trigger etudiants_parrainage before insert or update on public.etudiants
  for each row execute function public.parrainage_fige();

-- Nombre de camarades inscrits grâce à l'élève connecté (sans voir qui ils sont).
create or replace function public.mes_filleuls() returns integer
language sql security definer stable set search_path = '' as $$
  select count(*)::integer from public.etudiants f
  join public.etudiants moi on moi.id = (select auth.uid())
  where f.parraine_par = moi.code_parrain;
$$;
revoke all on function public.mes_filleuls() from public, anon;
grant execute on function public.mes_filleuls() to authenticated;

-- Classement des parrains, pour Impact (Table Editor > SQL : select * from public.classement_parrains;)
create or replace view public.classement_parrains with (security_invoker = true) as
  select p.prenom, p.nom, p.ecole, count(f.id) as filleuls
  from public.etudiants p join public.etudiants f on f.parraine_par = p.code_parrain
  group by p.id, p.prenom, p.nom, p.ecole order by filleuls desc;
revoke all on public.classement_parrains from anon, authenticated;

-- 2. Favoris (offres et interviews)
create table if not exists public.favoris (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cible_type text not null check (cible_type in ('offre', 'interview')),
  cible_id text not null check (char_length(cible_id) between 1 and 160),
  cible_nom text not null default '' check (char_length(cible_nom) <= 200),
  page text not null default '' check (char_length(page) <= 300),
  cree_le timestamptz not null default now(),
  unique (etudiant_id, cible_type, cible_id)
);
alter table public.favoris enable row level security;
drop policy if exists "eleve gere ses favoris" on public.favoris;
create policy "eleve gere ses favoris" on public.favoris
  for all to authenticated using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id);
revoke all on public.favoris from anon, authenticated;
grant select, delete on public.favoris to authenticated;
grant insert (etudiant_id, cible_type, cible_id, cible_nom, page) on public.favoris to authenticated;

-- 3. Questions des élèves pour les prochains invités
create table if not exists public.questions_invites (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question text not null check (char_length(question) between 5 and 400),
  statut text not null default 'nouvelle' check (statut in ('nouvelle', 'retenue', 'posee')),
  cree_le timestamptz not null default now()
);
comment on table public.questions_invites is 'Questions proposées par les élèves pour les prochaines interviews. Statut à changer par Impact : nouvelle, retenue, posee.';
alter table public.questions_invites enable row level security;
drop policy if exists "eleve lit ses questions" on public.questions_invites;
create policy "eleve lit ses questions" on public.questions_invites
  for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve pose une question" on public.questions_invites;
create policy "eleve pose une question" on public.questions_invites
  for insert to authenticated with check ((select auth.uid()) = etudiant_id and statut = 'nouvelle'
    and (select count(*) from public.questions_invites q where q.etudiant_id = (select auth.uid()) and q.cree_le > now() - interval '1 day') < 5);
drop policy if exists "eleve retire sa question" on public.questions_invites;
create policy "eleve retire sa question" on public.questions_invites
  for delete to authenticated using ((select auth.uid()) = etudiant_id and statut = 'nouvelle');
revoke all on public.questions_invites from anon, authenticated;
grant select, delete on public.questions_invites to authenticated;
grant insert (etudiant_id, question) on public.questions_invites to authenticated;

-- 4. Mails automatiques (fonction « mails » de Supabase) : journal pour ne jamais envoyer deux fois le même mail.
alter table public.candidatures add column if not exists statut_notifie text not null default 'envoyee';
create table if not exists public.mails_envoyes (
  cle text primary key,
  etudiant_id uuid references auth.users (id) on delete cascade,
  envoye_le timestamptz not null default now()
);
alter table public.mails_envoyes enable row level security;
revoke all on public.mails_envoyes from anon, authenticated;
create table if not exists public.offres_connues (
  id text primary key,
  vue_le timestamptz not null default now()
);
alter table public.offres_connues enable row level security;
revoke all on public.offres_connues from anon, authenticated;

-- Appel de la fonction « mails » depuis la base (statut changé, lundi matin, relance quotidienne).
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Jeton secret partagé entre la base et la fonction « mails » (créé une fois, rangé dans le coffre de Supabase).
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'mails_jeton') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'mails_jeton');
  end if;
end $$;
-- Lu seulement par la fonction « mails » (clé service_role), jamais par le site.
create or replace function public.jeton_mails() returns text
language sql security definer stable set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'mails_jeton';
$$;
revoke all on function public.jeton_mails() from public, anon, authenticated;
grant execute on function public.jeton_mails() to service_role;

create or replace function public.appeler_mails(mode text, id bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare jeton text;
begin
  select decrypted_secret into jeton from vault.decrypted_secrets where name = 'mails_jeton';
  if jeton is null then return; end if;
  perform net.http_post(
    url := 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/mails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-impact-jeton', jeton),
    body := jsonb_build_object('mode', mode, 'id', id)
  );
end $$;
revoke all on function public.appeler_mails(text, bigint) from public, anon, authenticated;

create or replace function public.candidature_statut_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut is distinct from old.statut and new.statut <> 'envoyee' then
    perform public.appeler_mails('statut', new.id);
  end if;
  return new;
end $$;
revoke all on function public.candidature_statut_change() from public, anon, authenticated;
drop trigger if exists candidatures_statut_mail on public.candidatures;
create trigger candidatures_statut_mail after update of statut on public.candidatures
  for each row execute function public.candidature_statut_change();

-- Lundi 7 h (heure de Paris en hiver) : nouvelles offres ; chaque jour 10 h : relance des profils incomplets.
select cron.unschedule(jobname) from cron.job where jobname in ('mails-hebdo', 'mails-relance');
select cron.schedule('mails-hebdo', '0 6 * * 1', $$select public.appeler_mails('hebdo')$$);
select cron.schedule('mails-relance', '0 9 * * *', $$select public.appeler_mails('relance')$$);
