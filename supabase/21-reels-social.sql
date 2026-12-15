-- Réels façon Instagram (demande de Timo du 12 décembre 2026) : j'aime, enregistrer, commentaires.
-- Un réel est repéré par le nom de son fichier vidéo (ex. « quignon-01.mp4 »).
-- Commentaires : comme le forum sur une entreprise, ils sont relus par Impact avant de paraître
--   (Table Editor > reels_commentaires > statut = publie ; masque pour cacher). Un mail prévient Impact.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Le script peut être relancé sans risque.

-- 1. J'aime et réels enregistrés (chaque élève ne voit que les siens ; les totaux passent par reels_compteurs)
create table if not exists public.reels_jaime (
  reel text not null check (reel ~ '^[A-Za-z0-9._-]{1,120}$'),
  membre uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (reel, membre)
);
create table if not exists public.reels_enregistres (
  reel text not null check (reel ~ '^[A-Za-z0-9._-]{1,120}$'),
  membre uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (reel, membre)
);
alter table public.reels_jaime enable row level security;
alter table public.reels_enregistres enable row level security;
revoke all on public.reels_jaime, public.reels_enregistres from anon, authenticated;
grant select, insert, delete on public.reels_jaime, public.reels_enregistres to authenticated;
drop policy if exists "mes j'aime" on public.reels_jaime;
create policy "mes j'aime" on public.reels_jaime for all to authenticated
  using ((select auth.uid()) = membre) with check ((select auth.uid()) = membre);
drop policy if exists "mes réels enregistrés" on public.reels_enregistres;
create policy "mes réels enregistrés" on public.reels_enregistres for all to authenticated
  using ((select auth.uid()) = membre) with check ((select auth.uid()) = membre);

-- 2. Commentaires
create table if not exists public.reels_commentaires (
  id bigint generated always as identity primary key,
  reel text not null check (reel ~ '^[A-Za-z0-9._-]{1,120}$'),
  auteur uuid not null default auth.uid() references auth.users (id) on delete cascade,
  texte text not null check (char_length(btrim(texte)) between 1 and 300),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'publie', 'masque')),
  signalements int not null default 0,
  cree_le timestamptz not null default now()
);
comment on table public.reels_commentaires is 'Commentaires des réels. Pour publier : statut = publie. Pour cacher : masque.';
create index if not exists reels_commentaires_reel on public.reels_commentaires (reel, cree_le);
create table if not exists public.reels_signalements (
  commentaire_id bigint not null references public.reels_commentaires (id) on delete cascade,
  auteur uuid not null references auth.users (id) on delete cascade,
  primary key (commentaire_id, auteur)
);
alter table public.reels_commentaires enable row level security;
alter table public.reels_signalements enable row level security;
revoke all on public.reels_commentaires, public.reels_signalements from anon, authenticated;
grant insert (reel, texte) on public.reels_commentaires to authenticated;
drop policy if exists "eleve commente un reel" on public.reels_commentaires;
create policy "eleve commente un reel" on public.reels_commentaires
  for insert to authenticated with check ((select auth.uid()) = auteur and (select public.est_eleve()));

create or replace function public.reels_avant_commentaire() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.reels_commentaires c where c.auteur = new.auteur and c.cree_le > now() - interval '1 hour') >= 10 then
    raise exception 'trop de commentaires, réessaie plus tard';
  end if;
  new.texte := btrim(new.texte); new.statut := 'en_attente'; new.signalements := 0; new.cree_le := now();
  return new;
end $$;
drop trigger if exists reels_commentaires_avant on public.reels_commentaires;
create trigger reels_commentaires_avant before insert on public.reels_commentaires
  for each row execute function public.reels_avant_commentaire();

create or replace function public.reels_apres_commentaire() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.appeler_mails('moderation', null);
  return new;
end $$;
drop trigger if exists reels_commentaires_apres on public.reels_commentaires;
create trigger reels_commentaires_apres after insert on public.reels_commentaires
  for each row execute function public.reels_apres_commentaire();

-- 3. Lectures (sans jamais montrer qui a aimé ; un commentaire montre le prénom et l'initiale du nom)
create or replace function public.reels_compteurs(p_reels text[])
returns table (reel text, jaime bigint, commentaires bigint, moi_jaime boolean, moi_enregistre boolean)
language sql security definer stable set search_path = '' as $$
  select r.reel,
    (select count(*) from public.reels_jaime j where j.reel = r.reel),
    (select count(*) from public.reels_commentaires c where c.reel = r.reel and c.statut = 'publie'),
    exists (select 1 from public.reels_jaime j where j.reel = r.reel and j.membre = (select auth.uid())),
    exists (select 1 from public.reels_enregistres e where e.reel = r.reel and e.membre = (select auth.uid()))
  from unnest(p_reels[1:60]) as r(reel);
$$;
revoke all on function public.reels_compteurs(text[]) from public;
grant execute on function public.reels_compteurs(text[]) to anon, authenticated;

create or replace function public.reels_commentaires_lire(p_reel text)
returns table (id bigint, qui text, texte text, cree_le timestamptz, mien boolean, en_attente boolean)
language sql security definer stable set search_path = '' as $$
  select c.id,
    coalesce(nullif(btrim(e.prenom || ' ' || left(e.nom, 1) || case when e.nom <> '' then '.' else '' end), ''), 'Élève'),
    c.texte, c.cree_le, c.auteur = (select auth.uid()), c.statut = 'en_attente'
  from public.reels_commentaires c
  left join public.etudiants e on e.id = c.auteur
  where c.reel = p_reel and (c.statut = 'publie' or (c.statut = 'en_attente' and c.auteur = (select auth.uid())))
  order by c.cree_le desc
  limit 100;
$$;
revoke all on function public.reels_commentaires_lire(text) from public;
grant execute on function public.reels_commentaires_lire(text) to anon, authenticated;

create or replace function public.reels_signaler(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'connexion requise'; end if;
  insert into public.reels_signalements (commentaire_id, auteur) values (p_id, (select auth.uid())) on conflict do nothing;
  if found then
    update public.reels_commentaires set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 then 'masque' else statut end
    where id = p_id;
  end if;
end $$;
revoke all on function public.reels_signaler(bigint) from public, anon;
grant execute on function public.reels_signaler(bigint) to authenticated;

-- 4. Supprimer son propre commentaire
create or replace function public.reels_supprimer(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  delete from public.reels_commentaires where id = p_id and auteur = (select auth.uid());
$$;
revoke all on function public.reels_supprimer(bigint) from public, anon;
grant execute on function public.reels_supprimer(bigint) to authenticated;
