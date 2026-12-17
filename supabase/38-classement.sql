-- Impact ESTP : classement des élèves (demande de Timo, 17 déc. 2026).
-- Points gagnés dans l'onglet Parcours et dans les jeux ; podium par pseudo, par cursus (CE1, CE2…).
-- Seuls les élèves ESTP vérifiés (public.est_eleve()) gagnent des points et voient le classement.
-- Pas de pseudo = pas dans le classement (on n'affiche jamais un nom).
-- À coller dans Supabase > SQL Editor, puis Run.

create table if not exists public.classement (
  etudiant_id uuid primary key references auth.users (id) on delete cascade,
  cursus text not null default '',
  points_parcours integer not null default 0,
  points_jeux integer not null default 0,
  jour date not null default current_date,
  jour_parcours integer not null default 0,
  jour_jeux integer not null default 0,
  maj timestamptz not null default now(),
  constraint classement_cursus_format check (cursus ~ '^[a-z0-9-]{0,20}$')
);
alter table public.classement enable row level security;
-- Aucune lecture ni écriture directe : tout passe par les deux fonctions ci-dessous.
revoke all on public.classement from anon, authenticated;

-- Ajoute des points. Plafonds anti-triche : 200 par appel, 600 par jour pour les parcours, 300 par jour pour les jeux.
create or replace function public.points_ajouter(p_source text, p_points integer, p_cursus text default '')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  moi uuid := (select auth.uid());
  pts integer := greatest(0, least(coalesce(p_points, 0), 200));
  c text := case when coalesce(p_cursus, '') ~ '^[a-z0-9-]{1,20}$' then p_cursus else '' end;
  ligne public.classement;
begin
  if moi is null or not public.est_eleve() then return 0; end if;
  if p_source not in ('parcours', 'jeux') then return 0; end if;
  insert into public.classement (etudiant_id, cursus) values (moi, c) on conflict (etudiant_id) do nothing;
  select * into ligne from public.classement where etudiant_id = moi for update;
  if ligne.jour <> current_date then
    ligne.jour_parcours := 0; ligne.jour_jeux := 0;
  end if;
  if p_source = 'parcours' then
    pts := least(pts, greatest(0, 600 - ligne.jour_parcours));
    update public.classement set points_parcours = points_parcours + pts, jour_parcours = ligne.jour_parcours + pts,
      jour_jeux = ligne.jour_jeux, jour = current_date, cursus = case when c <> '' then c else cursus end, maj = now()
    where etudiant_id = moi;
  else
    pts := least(pts, greatest(0, 300 - ligne.jour_jeux));
    update public.classement set points_jeux = points_jeux + pts, jour_jeux = ligne.jour_jeux + pts,
      jour_parcours = ligne.jour_parcours, jour = current_date, cursus = case when c <> '' then c else cursus end, maj = now()
    where etudiant_id = moi;
  end if;
  return pts;
end;
$$;

-- Le classement : les 10 premiers (avec pseudo) du cursus demandé (ou de tous), plus ma ligne si je suis plus bas.
create or replace function public.classement_top(p_cursus text default '')
returns table (rang bigint, pseudo text, points integer, moi boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select c.etudiant_id, e.pseudo, (c.points_parcours + c.points_jeux) as points
    from public.classement c
    join public.etudiants e on e.id = c.etudiant_id
    where e.pseudo is not null
      and (coalesce(p_cursus, '') = '' or c.cursus = p_cursus)
      and (c.points_parcours + c.points_jeux) > 0
  ), r as (
    select rank() over (order by points desc) as rang, pseudo, points, etudiant_id = (select auth.uid()) as moi from base
  )
  select rang, pseudo, points, moi from r
  where public.est_eleve() and (rang <= 10 or moi)
  order by rang, pseudo
  limit 11;
$$;

revoke all on function public.points_ajouter(text, integer, text) from public, anon;
revoke all on function public.classement_top(text) from public, anon;
grant execute on function public.points_ajouter(text, integer, text) to authenticated;
grant execute on function public.classement_top(text) to authenticated;

-- Vérification : doit afficher « classement prêt ».
select 'classement prêt' as resultat
where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'classement')
  and exists (select 1 from pg_proc where proname = 'points_ajouter')
  and exists (select 1 from pg_proc where proname = 'classement_top');
