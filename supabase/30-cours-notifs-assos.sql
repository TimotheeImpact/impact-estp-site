-- =====================================================================
-- Impact ESTP : SQL 30 (retours de Timo, 14 déc. 2026).
-- 1. Notifications de cours : la veille, le premier cours du matin (cours, heure, salle) ;
--    un changement d'emploi du temps est signalé 2 jours avant. Interrupteur « Cours » dans la roue.
-- 2. Demandes d'asso : le nom de l'asso est toujours rempli (il manquait pour Finance ESTP).
-- 3. Fiche d'une asso : le bouton « Je préside cette asso » disparaît dès qu'un président est validé.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================

-- 1a. Interrupteur « Cours » (pas de ligne = activé, comme les autres sujets).
alter table public.notifs_reglages add column if not exists cours boolean not null default true;
grant insert (etudiant_id, assos, entreprises, offres, rappels, cours) on public.notifs_reglages to authenticated;
grant update (etudiant_id, assos, entreprises, offres, rappels, cours, modifie_le) on public.notifs_reglages to authenticated;

-- 1b. Emploi du temps de référence de chaque élève, jour par jour (ce qu'il connaît déjà).
-- Lu et écrit seulement par la fonction « notifs » (clé de service) : aucun accès depuis le site.
create table if not exists public.cours_reference (
  etudiant_id uuid not null references auth.users (id) on delete cascade,
  jour date not null,
  cours jsonb not null default '[]'::jsonb,
  maj timestamptz not null default now(),
  primary key (etudiant_id, jour)
);
comment on table public.cours_reference is 'Cours connus de chaque élève, par jour (fonction notifs) : sert à repérer les changements d''emploi du temps.';
alter table public.cours_reference enable row level security;
revoke all on public.cours_reference from anon, authenticated;

-- 2. Nom de l'asso recopié dans chaque demande (bouton « Je préside cette asso » et liens privés).
create or replace function public.assos_demande_nom()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.asso_id is not null and coalesce(trim(new.nom_asso), '') = '' then
    select a.nom into new.nom_asso from public.assos a where a.id = new.asso_id;
  end if;
  return new;
end;
$$;
drop trigger if exists assos_demande_nom on public.assos_demandes;
create trigger assos_demande_nom before insert on public.assos_demandes
  for each row execute function public.assos_demande_nom();
-- Demandes déjà faites sans nom (Finance ESTP…).
update public.assos_demandes d set nom_asso = a.nom
  from public.assos a
  where a.id = d.asso_id and coalesce(trim(d.nom_asso), '') = '';

-- 3. L'asso a-t-elle déjà un responsable validé ? (oui / non, rien d'autre n'est montré)
create or replace function public.asso_a_responsable(p_asso text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.admin);
$$;
revoke all on function public.asso_a_responsable(text) from public;
grant execute on function public.asso_a_responsable(text) to anon, authenticated;
