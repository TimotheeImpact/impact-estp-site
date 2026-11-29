-- =====================================================================
-- Impact ESTP : lot 1, comptes élèves
-- À coller une seule fois dans Supabase : SQL Editor > New query > Run.
-- Le script peut être relancé sans risque (il ne supprime aucune donnée).
-- =====================================================================

-- 1. Le profil de chaque élève (une ligne par compte)
create table if not exists public.etudiants (
  id uuid primary key references auth.users (id) on delete cascade,
  prenom text not null default '' check (char_length(prenom) <= 60),
  nom text not null default '' check (char_length(nom) <= 60),
  ecole text not null default '' check (char_length(ecole) <= 120),
  ecole_autre text not null default '' check (char_length(ecole_autre) <= 120),
  annee text not null default '' check (char_length(annee) <= 40),
  specialite text not null default '' check (char_length(specialite) <= 60),
  recherche text[] not null default '{}' check (cardinality(recherche) <= 6),
  disponibilite text not null default '' check (char_length(disponibilite) <= 60),
  duree text not null default '' check (char_length(duree) <= 60),
  zone text not null default '' check (char_length(zone) <= 120),
  linkedin text not null default '' check (linkedin = '' or linkedin ~* '^https://([a-z]+\.)?linkedin\.com/'),
  presentation text not null default '' check (char_length(presentation) <= 1200),
  cv_nom text not null default '' check (char_length(cv_nom) <= 160),
  visible_entreprises boolean not null default false,
  consentement_le timestamptz,
  langue text not null default 'fr' check (langue in ('fr', 'en', 'it', 'de')),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

comment on table public.etudiants is 'Profil des élèves inscrits sur impactestp.fr. Chaque élève ne voit et ne modifie que sa ligne.';

-- Ajouts après la première version (sans effet si la colonne existe déjà)
alter table public.etudiants add column if not exists duree text not null default '' check (char_length(duree) <= 60);

-- Date de modification tenue à jour automatiquement
create or replace function public.maj_modifie_le() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.modifie_le := now();
  return new;
end $$;

drop trigger if exists etudiants_modifie_le on public.etudiants;
create trigger etudiants_modifie_le before update on public.etudiants
  for each row execute function public.maj_modifie_le();

-- 2. Sécurité : personne ne lit la table sauf l'élève lui-même
alter table public.etudiants enable row level security;

drop policy if exists "eleve lit son profil" on public.etudiants;
create policy "eleve lit son profil" on public.etudiants
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "eleve cree son profil" on public.etudiants;
create policy "eleve cree son profil" on public.etudiants
  for insert to authenticated with check ((select auth.uid()) = id);

drop policy if exists "eleve modifie son profil" on public.etudiants;
create policy "eleve modifie son profil" on public.etudiants
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "eleve supprime son profil" on public.etudiants;
create policy "eleve supprime son profil" on public.etudiants
  for delete to authenticated using ((select auth.uid()) = id);

revoke all on public.etudiants from anon;
grant select, insert, update, delete on public.etudiants to authenticated;

-- 3. Les CV : dossier privé « cv », PDF seulement, 5 Mo maximum.
-- Chaque élève range son CV dans un sous-dossier à son identifiant et ne voit que le sien.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cv', 'cv', false, 5242880, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/pdf'];

drop policy if exists "eleve lit son cv" on storage.objects;
create policy "eleve lit son cv" on storage.objects
  for select to authenticated
  using (bucket_id = 'cv' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "eleve depose son cv" on storage.objects;
create policy "eleve depose son cv" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cv' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "eleve remplace son cv" on storage.objects;
create policy "eleve remplace son cv" on storage.objects
  for update to authenticated
  using (bucket_id = 'cv' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "eleve supprime son cv" on storage.objects;
create policy "eleve supprime son cv" on storage.objects
  for delete to authenticated
  using (bucket_id = 'cv' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 4. Bouton « Supprimer mon compte » : efface le compte de l'élève connecté (et son profil avec).
-- Le site efface d'abord le CV, puis appelle cette fonction.
create or replace function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;
