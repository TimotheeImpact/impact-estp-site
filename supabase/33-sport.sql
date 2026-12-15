-- 33 : Sport (Timo, 15 déc. 2026). Les BDS et assos sportives déclarent leurs sports,
-- les créneaux d'entraînement de la semaine et les matchs ; chaque élève suit ses sports
-- et les retrouve dans son agenda. Réservé aux élèves ESTP vérifiés (comme l'agenda, SQL 31).
-- À coller en entier dans Supabase > SQL Editor, puis Run.

-- 1. Les sports d'une asso (Foot, Rugby, Volley…)
create table if not exists public.sports (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 2 and 40),
  cree_le timestamptz not null default now(),
  unique (asso_id, nom)
);
create index if not exists sports_asso on public.sports (asso_id);

-- 2. Les créneaux d'entraînement, chaque semaine (jour 1 = lundi … 7 = dimanche)
create table if not exists public.sports_creneaux (
  id uuid primary key default gen_random_uuid(),
  sport_id uuid not null references public.sports (id) on delete cascade,
  jour smallint not null check (jour between 1 and 7),
  debut time not null,
  fin time not null,
  lieu text not null default '' check (char_length(lieu) <= 120),
  check (fin > debut)
);
create index if not exists sports_creneaux_sport on public.sports_creneaux (sport_id);

-- 3. Les matchs
create table if not exists public.sports_matchs (
  id uuid primary key default gen_random_uuid(),
  sport_id uuid not null references public.sports (id) on delete cascade,
  debut timestamptz not null,
  adversaire text not null default '' check (char_length(adversaire) <= 80),
  lieu text not null default '' check (char_length(lieu) <= 120),
  domicile boolean not null default true,
  cree_le timestamptz not null default now()
);
create index if not exists sports_matchs_sport on public.sports_matchs (sport_id, debut);

-- 4. Les sports suivis par chaque élève
create table if not exists public.sports_suivis (
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sport_id uuid not null references public.sports (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (etudiant_id, sport_id)
);

alter table public.sports enable row level security;
alter table public.sports_creneaux enable row level security;
alter table public.sports_matchs enable row level security;
alter table public.sports_suivis enable row level security;

-- L'équipe de l'asso gère ses sports (fonction security definer : pas de lecture de sports dans la policy d'une autre table).
create or replace function public.gere_sport(p_sport uuid) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.sports s where s.id = p_sport and public.est_membre_asso(s.asso_id));
$$;
revoke all on function public.gere_sport(uuid) from public, anon;
grant execute on function public.gere_sport(uuid) to authenticated;

drop policy if exists "sports visibles" on public.sports;
create policy "sports visibles" on public.sports for select to authenticated using ((select public.est_eleve()) or public.est_membre_asso(asso_id));
drop policy if exists "equipe gere ses sports" on public.sports;
create policy "equipe gere ses sports" on public.sports for all to authenticated
  using (public.est_membre_asso(asso_id)) with check (public.est_membre_asso(asso_id));

drop policy if exists "creneaux visibles" on public.sports_creneaux;
create policy "creneaux visibles" on public.sports_creneaux for select to authenticated using ((select public.est_eleve()) or public.gere_sport(sport_id));
drop policy if exists "equipe gere ses creneaux" on public.sports_creneaux;
create policy "equipe gere ses creneaux" on public.sports_creneaux for all to authenticated
  using (public.gere_sport(sport_id)) with check (public.gere_sport(sport_id));

drop policy if exists "matchs visibles" on public.sports_matchs;
create policy "matchs visibles" on public.sports_matchs for select to authenticated using ((select public.est_eleve()) or public.gere_sport(sport_id));
drop policy if exists "equipe gere ses matchs" on public.sports_matchs;
create policy "equipe gere ses matchs" on public.sports_matchs for all to authenticated
  using (public.gere_sport(sport_id)) with check (public.gere_sport(sport_id));

drop policy if exists "eleve gere ses sports" on public.sports_suivis;
create policy "eleve gere ses sports" on public.sports_suivis for all to authenticated
  using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()));

grant select, insert, update, delete on public.sports, public.sports_creneaux, public.sports_matchs, public.sports_suivis to authenticated;
revoke all on public.sports, public.sports_creneaux, public.sports_matchs, public.sports_suivis from anon;

-- Garde-fous : 30 sports par asso, 14 créneaux par sport, 200 matchs à venir par sport.
create or replace function public.sports_limite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Tests séparés : PL/pgSQL évalue les deux côtés d'un « and », et new n'a pas les mêmes colonnes partout.
  if tg_table_name = 'sports' then
    if (select count(*) from public.sports where asso_id = new.asso_id) >= 30 then
      raise exception 'trop de sports' using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'sports_creneaux' then
    if (select count(*) from public.sports_creneaux where sport_id = new.sport_id) >= 14 then
      raise exception 'trop de creneaux' using errcode = 'P0001';
    end if;
  elsif (select count(*) from public.sports_matchs where sport_id = new.sport_id and debut > now()) >= 200 then
    raise exception 'trop de matchs' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists sports_limite on public.sports;
create trigger sports_limite before insert on public.sports for each row execute function public.sports_limite();
drop trigger if exists sports_limite on public.sports_creneaux;
create trigger sports_limite before insert on public.sports_creneaux for each row execute function public.sports_limite();
drop trigger if exists sports_limite on public.sports_matchs;
create trigger sports_limite before insert on public.sports_matchs for each row execute function public.sports_limite();

notify pgrst, 'reload schema';
