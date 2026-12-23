-- =====================================================================
-- Impact ESTP : SQL 48 (Timo, 22 déc. 2026) : page Entraide (/entraide/).
--   1. Logements et colocs entre élèves : annonces « je propose », « je cherche », « coloc », par campus.
--   2. Fiches et annales par matière : un PDF ou une photo, rangé par matière, année et type.
-- Réservé aux élèves ESTP vérifiés (est_eleve, SQL 31). Tout paraît tout de suite ;
-- masqué automatiquement après 3 signalements, avec une alerte à Impact (mail « moderation »).
-- Les annonces de logement disparaissent seules après 60 jours.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================

-- 1. Logements et colocs
create table if not exists public.entraide_logements (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('propose', 'cherche', 'coloc')),
  campus text not null check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  ville text not null default '' check (char_length(ville) <= 80),
  titre text not null check (char_length(titre) between 3 and 100),
  texte text not null default '' check (char_length(texte) <= 1200),
  loyer integer check (loyer between 0 and 5000),
  debut date,
  meuble boolean not null default false,
  contact text not null check (char_length(contact) between 3 and 120),
  statut text not null default 'publie' check (statut in ('publie', 'masque')),
  signalements integer not null default 0,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '60 days'
);
create index if not exists entraide_logements_liste on public.entraide_logements (statut, expire_le desc);
comment on table public.entraide_logements is 'Entraide : annonces de logement et de coloc entre élèves (masquées après 3 signalements, expirent après 60 jours).';

-- 2. Fiches et annales
create table if not exists public.entraide_fiches (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  matiere text not null check (char_length(matiere) between 2 and 100),
  type text not null check (type in ('fiche', 'annale', 'corrige', 'exercices')),
  annee text not null check (annee in ('a1', 'a2', 'a3', 'bachelor', 'autre')),
  titre text not null check (char_length(titre) between 3 and 120),
  chemin text not null check (chemin ~ '^[0-9a-f-]{36}/[0-9]+-[a-z0-9]{6}\.(pdf|jpg)$'),
  taille integer not null default 0,
  telechargements integer not null default 0,
  statut text not null default 'publie' check (statut in ('publie', 'masque')),
  signalements integer not null default 0,
  cree_le timestamptz not null default now()
);
create index if not exists entraide_fiches_liste on public.entraide_fiches (statut, cree_le desc);
comment on table public.entraide_fiches is 'Entraide : fiches, annales et corrigés déposés par les élèves (fichiers dans le seau privé « entraide »).';

-- 3. Signalements (un par élève et par annonce ou fiche)
create table if not exists public.entraide_signalements (
  cible text not null check (cible in ('logement', 'fiche')),
  cible_id bigint not null,
  auteur uuid not null references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (cible, cible_id, auteur)
);

alter table public.entraide_logements enable row level security;
alter table public.entraide_fiches enable row level security;
alter table public.entraide_signalements enable row level security;
revoke all on public.entraide_logements, public.entraide_fiches, public.entraide_signalements from anon, authenticated;
grant select, insert, delete on public.entraide_logements, public.entraide_fiches to authenticated;

-- Limites (comptées par fonction : une policy qui lit sa propre table tourne en boucle).
create or replace function public.entraide_peut_publier(p_cible text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_eleve() and case p_cible
    when 'logement' then (select count(*) from public.entraide_logements l
      where l.etudiant_id = (select auth.uid()) and l.expire_le > now()) < 3
    else (select count(*) from public.entraide_fiches f
      where f.etudiant_id = (select auth.uid()) and f.cree_le > now() - interval '1 day') < 20
  end;
$$;
revoke all on function public.entraide_peut_publier(text) from public, anon;
grant execute on function public.entraide_peut_publier(text) to authenticated;

drop policy if exists "entraide eleve lit ses logements" on public.entraide_logements;
create policy "entraide eleve lit ses logements" on public.entraide_logements for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "entraide eleve publie un logement" on public.entraide_logements;
create policy "entraide eleve publie un logement" on public.entraide_logements for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and (select public.entraide_peut_publier('logement')));
drop policy if exists "entraide eleve retire son logement" on public.entraide_logements;
create policy "entraide eleve retire son logement" on public.entraide_logements for delete to authenticated using ((select auth.uid()) = etudiant_id);

drop policy if exists "entraide eleve lit ses fiches" on public.entraide_fiches;
create policy "entraide eleve lit ses fiches" on public.entraide_fiches for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "entraide eleve depose une fiche" on public.entraide_fiches;
create policy "entraide eleve depose une fiche" on public.entraide_fiches for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and split_part(chemin, '/', 1) = (select auth.uid())::text
    and (select public.entraide_peut_publier('fiche')));
drop policy if exists "entraide eleve retire sa fiche" on public.entraide_fiches;
create policy "entraide eleve retire sa fiche" on public.entraide_fiches for delete to authenticated using ((select auth.uid()) = etudiant_id);

-- Valeurs gardées par le serveur à la publication (pas de statut, compteur ou date choisis par l'élève).
create or replace function public.entraide_avant_logement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.etudiant_id := (select auth.uid()); new.statut := 'publie'; new.signalements := 0;
  new.cree_le := now(); new.expire_le := now() + interval '60 days';
  new.titre := btrim(new.titre); new.texte := btrim(new.texte); new.ville := btrim(new.ville); new.contact := btrim(new.contact);
  return new;
end $$;
revoke all on function public.entraide_avant_logement() from public, anon, authenticated;
drop trigger if exists entraide_avant_logement on public.entraide_logements;
create trigger entraide_avant_logement before insert on public.entraide_logements for each row execute function public.entraide_avant_logement();

create or replace function public.entraide_avant_fiche() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.etudiant_id := (select auth.uid()); new.statut := 'publie'; new.signalements := 0;
  new.telechargements := 0; new.cree_le := now();
  new.titre := btrim(new.titre); new.matiere := btrim(new.matiere);
  return new;
end $$;
revoke all on function public.entraide_avant_fiche() from public, anon, authenticated;
drop trigger if exists entraide_avant_fiche on public.entraide_fiches;
create trigger entraide_avant_fiche before insert on public.entraide_fiches for each row execute function public.entraide_avant_fiche();

-- 4. Listes (élèves vérifiés seulement ; signature « Prénom N. »)
drop function if exists public.entraide_logements_liste();
create or replace function public.entraide_logements_liste()
returns table (id bigint, type text, campus text, ville text, titre text, texte text, loyer integer, debut date, meuble boolean,
  contact text, auteur text, cree_le timestamptz, mien boolean, masque boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  return query
    select l.id, l.type, l.campus, l.ville, l.titre, l.texte, l.loyer, l.debut, l.meuble, l.contact,
      coalesce(nullif(btrim(coalesce(e.prenom, '') || ' ' || left(coalesce(e.nom, ''), 1) || '.'), '.'), ''),
      l.cree_le, l.etudiant_id = (select auth.uid()), l.statut = 'masque'
    from public.entraide_logements l left join public.etudiants e on e.id = l.etudiant_id
    where (l.statut = 'publie' or l.etudiant_id = (select auth.uid())) and l.expire_le > now()
    order by l.cree_le desc limit 500;
end $$;
revoke all on function public.entraide_logements_liste() from public, anon;
grant execute on function public.entraide_logements_liste() to authenticated;

drop function if exists public.entraide_fiches_liste();
create or replace function public.entraide_fiches_liste()
returns table (id bigint, matiere text, type text, annee text, titre text, chemin text, taille integer, telechargements integer,
  auteur text, cree_le timestamptz, mien boolean, masque boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  return query
    select f.id, f.matiere, f.type, f.annee, f.titre, f.chemin, f.taille, f.telechargements,
      coalesce(nullif(btrim(coalesce(e.prenom, '') || ' ' || left(coalesce(e.nom, ''), 1) || '.'), '.'), ''),
      f.cree_le, f.etudiant_id = (select auth.uid()), f.statut = 'masque'
    from public.entraide_fiches f left join public.etudiants e on e.id = f.etudiant_id
    where f.statut = 'publie' or f.etudiant_id = (select auth.uid())
    order by f.cree_le desc limit 2000;
end $$;
revoke all on function public.entraide_fiches_liste() from public, anon;
grant execute on function public.entraide_fiches_liste() to authenticated;

-- 5. Signaler (masqué après 3 signalements, alerte à Impact) et compteur d'ouvertures
create or replace function public.entraide_signaler(p_cible text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.est_eleve() or p_cible not in ('logement', 'fiche') then return; end if;
  insert into public.entraide_signalements (cible, cible_id, auteur) values (p_cible, p_id, (select auth.uid())) on conflict do nothing;
  if not found then return; end if;
  if p_cible = 'logement' then
    update public.entraide_logements set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 then 'masque' else statut end
      where id = p_id and etudiant_id <> (select auth.uid()) returning signalements into n;
  else
    update public.entraide_fiches set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 then 'masque' else statut end
      where id = p_id and etudiant_id <> (select auth.uid()) returning signalements into n;
  end if;
  if n = 3 then perform public.appeler_mails('moderation', null); end if;
end $$;
revoke all on function public.entraide_signaler(text, bigint) from public, anon;
grant execute on function public.entraide_signaler(text, bigint) to authenticated;

create or replace function public.entraide_ouverte(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update public.entraide_fiches set telechargements = telechargements + 1
  where id = p_id and statut = 'publie' and public.est_eleve() and etudiant_id <> (select auth.uid());
$$;
revoke all on function public.entraide_ouverte(bigint) from public, anon;
grant execute on function public.entraide_ouverte(bigint) to authenticated;

-- Pour Impact : ce qui a été masqué après 3 signalements (remettre statut = 'publie' ou supprimer la ligne).
create or replace view public.entraide_a_revoir with (security_invoker = true) as
  select 'logement' as cible, id, titre, signalements, cree_le from public.entraide_logements where statut = 'masque'
  union all
  select 'fiche', id, titre, signalements, cree_le from public.entraide_fiches where statut = 'masque';
revoke all on public.entraide_a_revoir from anon, authenticated;

-- 6. Fichiers : seau privé, un dossier par élève ; lecture pour les élèves vérifiés.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entraide', 'entraide', false, 10485760, array['application/pdf', 'image/jpeg'])
on conflict (id) do nothing;
drop policy if exists "entraide lecture eleves" on storage.objects;
create policy "entraide lecture eleves" on storage.objects for select to authenticated
  using (bucket_id = 'entraide' and (select public.est_eleve()));
drop policy if exists "entraide depot eleve" on storage.objects;
create policy "entraide depot eleve" on storage.objects for insert to authenticated
  with check (bucket_id = 'entraide' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.est_eleve()));
drop policy if exists "entraide retrait eleve" on storage.objects;
create policy "entraide retrait eleve" on storage.objects for delete to authenticated
  using (bucket_id = 'entraide' and (storage.foldername(name))[1] = (select auth.uid())::text);
