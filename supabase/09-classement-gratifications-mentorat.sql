-- =====================================================================
-- Impact ESTP : classement des employeurs préférés, baromètre des gratifications, mentorat (pilote)
-- Lancé le 2026-12-04. Peut être relancé sans risque.
-- =====================================================================

-- 1. Classement : chaque élève choisit ses 3 entreprises préférées de l'année (3, 2, 1 points).
create table if not exists public.classement_votes (
  annee integer not null check (annee between 2026 and 2100),
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rang integer not null check (rang between 1 and 3),
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 80),
  entreprise_nom text not null default '' check (char_length(entreprise_nom) <= 120),
  cree_le timestamptz not null default now(),
  primary key (annee, etudiant_id, rang),
  unique (annee, etudiant_id, entreprise_id)
);
alter table public.classement_votes enable row level security;
revoke all on public.classement_votes from anon, authenticated;

-- Vote (remplace le vote précédent de l'année) : p_choix = tableau [{id, nom}, ...] de 1 à 3 entreprises, dans l'ordre.
create or replace function public.classement_voter(p_annee integer, p_choix jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare i integer;
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves'; end if;
  if p_annee <> extract(year from now())::integer then raise exception 'annee fermee'; end if;
  if jsonb_typeof(p_choix) <> 'array' or jsonb_array_length(p_choix) not between 1 and 3 then raise exception 'choix invalide'; end if;
  delete from public.classement_votes where annee = p_annee and etudiant_id = (select auth.uid());
  for i in 0 .. jsonb_array_length(p_choix) - 1 loop
    insert into public.classement_votes (annee, etudiant_id, rang, entreprise_id, entreprise_nom)
    values (p_annee, (select auth.uid()), i + 1, left(p_choix -> i ->> 'id', 80), left(coalesce(p_choix -> i ->> 'nom', ''), 120));
  end loop;
end $$;
revoke all on function public.classement_voter(integer, jsonb) from public, anon;
grant execute on function public.classement_voter(integer, jsonb) to authenticated;

create or replace function public.mon_classement(p_annee integer) returns jsonb
language sql security definer stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', entreprise_id, 'nom', entreprise_nom) order by rang), '[]'::jsonb)
  from public.classement_votes where annee = p_annee and etudiant_id = (select auth.uid());
$$;
revoke all on function public.mon_classement(integer) from public, anon;
grant execute on function public.mon_classement(integer) to authenticated;

-- Résultats publics : le nombre de votants toujours, le classement seulement à partir de 20 votants.
create or replace function public.classement_resultats(p_annee integer) returns jsonb
language sql security definer stable set search_path = '' as $$
  with v as (select count(distinct etudiant_id) n from public.classement_votes where annee = p_annee),
  r as (
    select entreprise_id id, max(entreprise_nom) nom, sum(4 - rang)::integer points, count(*)::integer votes
    from public.classement_votes where annee = p_annee group by entreprise_id order by points desc, votes desc limit 20)
  select jsonb_build_object('votants', (select n from v),
    'classement', case when (select n from v) >= 20 then (select coalesce(jsonb_agg(r), '[]'::jsonb) from r) else '[]'::jsonb end);
$$;
revoke all on function public.classement_resultats(integer) from public;
grant execute on function public.classement_resultats(integer) to anon, authenticated;

-- 2. Baromètre des gratifications : déclarations anonymes, moyennes publiées par groupe d'au moins 3 déclarations.
create table if not exists public.gratifications (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entreprise_id text not null default '' check (char_length(entreprise_id) <= 80),
  entreprise_nom text not null check (char_length(entreprise_nom) between 1 and 120),
  type_stage text not null check (type_stage in ('ouvrier', 'assistant', 'ingenieur', 'cesure', 'alternance')),
  metier text not null default '' check (char_length(metier) <= 120),
  ville text not null default '' check (char_length(ville) <= 80),
  annee_stage integer not null check (annee_stage between 2015 and 2100),
  mois integer not null check (mois between 1 and 24),
  montant integer not null check (montant between 0 and 6000),
  avantages text not null default '' check (char_length(avantages) <= 200),
  cree_le timestamptz not null default now()
);
comment on table public.gratifications is 'Baromètre des gratifications : montant mensuel brut en euros. Jamais affiché ligne par ligne, seulement en moyennes par groupe de 3 ou plus.';
alter table public.gratifications enable row level security;
drop policy if exists "eleve lit ses declarations" on public.gratifications;
create policy "eleve lit ses declarations" on public.gratifications for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve declare" on public.gratifications;
create policy "eleve declare" on public.gratifications for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and (select public.est_eleve())
    and (select count(*) from public.gratifications g where g.etudiant_id = (select auth.uid())) < 10);
drop policy if exists "eleve retire" on public.gratifications;
create policy "eleve retire" on public.gratifications for delete to authenticated using ((select auth.uid()) = etudiant_id);
revoke all on public.gratifications from anon, authenticated;
grant select, delete on public.gratifications to authenticated;
grant insert (etudiant_id, entreprise_id, entreprise_nom, type_stage, metier, ville, annee_stage, mois, montant, avantages) on public.gratifications to authenticated;

create or replace function public.barometre() returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from public.gratifications),
    'par_type', (select coalesce(jsonb_agg(t order by t.type), '[]'::jsonb) from (
        select type_stage as type, count(*)::integer n, round(avg(montant))::integer moyenne,
               (percentile_cont(0.5) within group (order by montant))::integer mediane
        from public.gratifications group by type_stage having count(*) >= 3) t),
    'par_entreprise', (select coalesce(jsonb_agg(e order by e.moyenne desc), '[]'::jsonb) from (
        select coalesce(nullif(entreprise_id, ''), lower(entreprise_nom)) as cle, max(entreprise_nom) as nom, max(entreprise_id) as id,
               count(*)::integer n, round(avg(montant))::integer moyenne
        from public.gratifications group by 1 having count(*) >= 3) e));
$$;
revoke all on function public.barometre() from public;
grant execute on function public.barometre() to anon, authenticated;

-- 3. Mentorat (pilote) : demandes des élèves, traitées à la main par Impact.
create table if not exists public.mentorat_demandes (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mentor_id text not null default '' check (char_length(mentor_id) <= 80),
  domaine text not null default '' check (char_length(domaine) <= 120),
  message text not null check (char_length(message) between 10 and 800),
  statut text not null default 'nouvelle' check (statut in ('nouvelle', 'transmise', 'faite', 'refusee')),
  cree_le timestamptz not null default now()
);
comment on table public.mentorat_demandes is 'Mentorat (pilote) : Impact lit les demandes, contacte le mentor, puis change le statut (transmise, faite, refusee).';
alter table public.mentorat_demandes enable row level security;
drop policy if exists "eleve lit ses demandes" on public.mentorat_demandes;
create policy "eleve lit ses demandes" on public.mentorat_demandes for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve demande" on public.mentorat_demandes;
create policy "eleve demande" on public.mentorat_demandes for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'nouvelle' and (select public.est_eleve())
    and (select count(*) from public.mentorat_demandes d where d.etudiant_id = (select auth.uid()) and d.statut = 'nouvelle') < 3);
revoke all on public.mentorat_demandes from anon, authenticated;
grant select on public.mentorat_demandes to authenticated;
grant insert (etudiant_id, mentor_id, domaine, message) on public.mentorat_demandes to authenticated;

-- Alerte à contact@ à chaque nouvelle demande (même fonction « mails » que le forum, mode moderation).
create or replace function public.mentorat_alerte() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.appeler_mails('mentorat', new.id);
  return new;
end $$;
revoke all on function public.mentorat_alerte() from public, anon, authenticated;
drop trigger if exists mentorat_demandes_alerte on public.mentorat_demandes;
create trigger mentorat_demandes_alerte after insert on public.mentorat_demandes
  for each row execute function public.mentorat_alerte();
