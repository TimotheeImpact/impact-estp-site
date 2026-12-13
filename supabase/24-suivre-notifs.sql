-- Suivre les entreprises et les assos, réglages des notifications, téléphone des entreprises (13 décembre 2026).
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run, APRÈS les scripts 14, 16, 19 et 22.
--   1. Téléphone obligatoire pour demander un espace entreprise (Impact rappelle chaque entreprise).
--   2. Les entreprises publient leurs évènements (onglet « Ma page » de l'espace entreprise) :
--      ils arrivent dans l'agenda des élèves qui les suivent, avec une notification.
--   3. Une actualité d'une entreprise suivie envoie aussi une notification (en plus du mail).
--   4. Chaque élève choisit les notifications qu'il reçoit (assos, entreprises, offres, rappels).

-- 1. Téléphone
alter table public.entreprises_comptes add column if not exists telephone text not null default ''
  check (char_length(telephone) <= 30);
grant insert (telephone) on public.entreprises_comptes to authenticated;
grant update (telephone) on public.entreprises_comptes to authenticated;
drop policy if exists "entreprise demande un acces" on public.entreprises_comptes;
create policy "entreprise demande un acces" on public.entreprises_comptes
  for insert to authenticated
  with check (id = (select auth.uid()) and statut = 'en_attente' and acces_vivier = false and acces_jusqu_au is null
    and entreprise_id = '' and telephone ~ '^\+?[0-9 .()-]{8,30}$');

-- 2. Évènements des entreprises
create table if not exists public.entreprises_evenements (
  id uuid primary key default gen_random_uuid(),
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  titre text not null check (char_length(titre) between 3 and 120),
  debut timestamptz not null,
  fin timestamptz not null,
  lieu text not null default '' check (char_length(lieu) <= 120),
  lien text not null default '' check (lien = '' or (lien ~ '^https://[^\s<>"]+$' and char_length(lien) <= 400)),
  description text not null default '' check (char_length(description) <= 600),
  statut text not null default 'publie' check (statut in ('publie', 'retire')),
  cree_par uuid default auth.uid() references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  check (fin >= debut and fin <= debut + interval '7 days')
);
comment on table public.entreprises_evenements is
  'Évènements publiés par les entreprises clientes. Pour en retirer un : statut = retire.';
create index if not exists entreprises_evenements_idx on public.entreprises_evenements (entreprise_id, debut);
alter table public.entreprises_evenements enable row level security;
revoke all on public.entreprises_evenements from anon, authenticated;
grant select on public.entreprises_evenements to anon, authenticated;
grant insert (entreprise_id, titre, debut, fin, lieu, lien, description) on public.entreprises_evenements to authenticated;
grant update (statut) on public.entreprises_evenements to authenticated;
drop policy if exists "evenements entreprises publics" on public.entreprises_evenements;
create policy "evenements entreprises publics" on public.entreprises_evenements
  for select to anon, authenticated using (statut = 'publie' or entreprise_id = (select public.ma_fiche_entreprise()));
drop policy if exists "entreprise publie ses evenements" on public.entreprises_evenements;
create policy "entreprise publie ses evenements" on public.entreprises_evenements
  for insert to authenticated
  with check (entreprise_id <> '' and entreprise_id = (select public.ma_fiche_entreprise()) and statut = 'publie');
drop policy if exists "entreprise retire ses evenements" on public.entreprises_evenements;
create policy "entreprise retire ses evenements" on public.entreprises_evenements
  for update to authenticated
  using (entreprise_id = (select public.ma_fiche_entreprise()))
  with check (entreprise_id = (select public.ma_fiche_entreprise()));

-- Au plus 20 évènements créés par entreprise et par jour (évite les erreurs de script).
create or replace function public.entreprises_evenements_limite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.entreprises_evenements e
      where e.entreprise_id = new.entreprise_id and e.cree_le > now() - interval '1 day') >= 20 then
    raise exception 'limite';
  end if;
  return new;
end $$;
revoke all on function public.entreprises_evenements_limite() from public, anon, authenticated;
drop trigger if exists entreprises_evenements_limite on public.entreprises_evenements;
create trigger entreprises_evenements_limite before insert on public.entreprises_evenements
  for each row execute function public.entreprises_evenements_limite();

-- Notification aux élèves qui suivent l'entreprise
create or replace function public.entreprises_evenement_notif() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'publie' then perform public.appeler_notifs('ent_evt', new.id::text); end if;
  return new;
end $$;
revoke all on function public.entreprises_evenement_notif() from public, anon, authenticated;
drop trigger if exists entreprises_evenement_notif on public.entreprises_evenements;
create trigger entreprises_evenement_notif after insert on public.entreprises_evenements
  for each row execute function public.entreprises_evenement_notif();

-- 3. Actualité ou recrutement d'une entreprise suivie : notification (le mail part déjà, script 16)
create or replace function public.entreprises_nouveaute_notif() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.appeler_notifs('ent_actu', new.id::text);
  return new;
end $$;
revoke all on function public.entreprises_nouveaute_notif() from public, anon, authenticated;
drop trigger if exists entreprises_nouveaute_notif on public.entreprises_nouveautes;
create trigger entreprises_nouveaute_notif after insert on public.entreprises_nouveautes
  for each row execute function public.entreprises_nouveaute_notif();

-- 4. Réglages des notifications (pas de ligne = tout est activé)
create table if not exists public.notifs_reglages (
  etudiant_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  assos boolean not null default true,
  entreprises boolean not null default true,
  offres boolean not null default true,
  rappels boolean not null default true,
  modifie_le timestamptz not null default now()
);
comment on table public.notifs_reglages is 'Notifications que chaque élève veut recevoir (Mon profil > Notifications).';
alter table public.notifs_reglages enable row level security;
revoke all on public.notifs_reglages from anon, authenticated;
grant select on public.notifs_reglages to authenticated;
grant insert (etudiant_id, assos, entreprises, offres, rappels) on public.notifs_reglages to authenticated;
grant update (etudiant_id, assos, entreprises, offres, rappels, modifie_le) on public.notifs_reglages to authenticated;
drop policy if exists "eleve regle ses notifs" on public.notifs_reglages;
create policy "eleve regle ses notifs" on public.notifs_reglages
  for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));
