-- Évènements des assos dans « Mon agenda » (demande de Timo du 9 décembre 2026).
-- LeaderPlanning refuse de partager ses évènements (CGU) : les assos publient donc elles-mêmes chez nous.
--   1. Un membre d'asso (compte élève) demande un accès « asso » depuis Mon profil ;
--   2. Timo valide la demande (Table Editor > assos_demandes > statut = valide) : l'asso et l'accès sont créés tout seuls ;
--   3. Le membre publie les évènements publics de son asso ; ils apparaissent dans « Mon agenda » des élèves qui la suivent.
-- Aucune donnée personnelle n'est montrée aux autres élèves : seulement le nom de l'asso et ses évènements publics.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Le script peut être relancé sans risque.

-- 1. Les assos (liste publique)
create table if not exists public.assos (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  nom text not null check (char_length(nom) between 2 and 80),
  ecole text not null default 'ESTP' check (char_length(ecole) <= 80),
  active boolean not null default true,
  cree_le timestamptz not null default now()
);
comment on table public.assos is 'Assos dont les évènements peuvent être suivis dans Mon agenda. Pour cacher une asso : active = false.';
alter table public.assos enable row level security;
revoke all on public.assos from anon, authenticated;
grant select on public.assos to anon, authenticated;
drop policy if exists "assos visibles" on public.assos;
create policy "assos visibles" on public.assos for select to anon, authenticated using (active);

-- 2. Demandes d'accès « asso » (validées à la main par Impact)
create table if not exists public.assos_demandes (
  id bigint generated always as identity primary key,
  membre_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asso_id text references public.assos (id) on delete cascade,
  nom_asso text not null default '' check (char_length(nom_asso) <= 80),
  role text not null default '' check (char_length(role) <= 60),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'valide', 'refuse')),
  cree_le timestamptz not null default now(),
  check (asso_id is not null or char_length(nom_asso) >= 2)
);
comment on table public.assos_demandes is
  'Demandes d''accès asso. Pour valider : statut = valide (l''asso et l''accès sont créés automatiquement). Sinon : refuse.';
create unique index if not exists assos_demandes_une_en_attente on public.assos_demandes (membre_id) where statut = 'en_attente';
alter table public.assos_demandes enable row level security;
revoke all on public.assos_demandes from anon, authenticated;
grant select on public.assos_demandes to authenticated;
grant insert (asso_id, nom_asso, role) on public.assos_demandes to authenticated;
drop policy if exists "membre voit ses demandes" on public.assos_demandes;
create policy "membre voit ses demandes" on public.assos_demandes for select to authenticated
  using ((select auth.uid()) = membre_id);
drop policy if exists "membre demande un acces" on public.assos_demandes;
create policy "membre demande un acces" on public.assos_demandes for insert to authenticated
  with check ((select auth.uid()) = membre_id and statut = 'en_attente' and (select public.est_inscrit()));

-- 3. Qui peut publier pour quelle asso
create table if not exists public.assos_membres (
  asso_id text not null references public.assos (id) on delete cascade,
  membre_id uuid not null references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (asso_id, membre_id)
);
comment on table public.assos_membres is 'Comptes qui publient pour une asso. Pour retirer un accès : supprimer la ligne.';
alter table public.assos_membres enable row level security;
revoke all on public.assos_membres from anon, authenticated;
grant select on public.assos_membres to authenticated;
drop policy if exists "membre voit ses assos" on public.assos_membres;
create policy "membre voit ses assos" on public.assos_membres for select to authenticated
  using ((select auth.uid()) = membre_id);

-- Fonction security definer : jamais de lecture de assos_membres dans une policy d'une autre table (récursion, cf. SQL 13).
create or replace function public.est_membre_asso(p_asso text) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.membre_id = (select auth.uid()));
$$;
revoke all on function public.est_membre_asso(text) from public, anon;
grant execute on function public.est_membre_asso(text) to authenticated;

-- 4. Les évènements publics des assos
create table if not exists public.assos_evenements (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos (id) on delete cascade,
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
comment on table public.assos_evenements is
  'Évènements publics publiés par les assos. Pour retirer un évènement : statut = retire.';
create index if not exists assos_evenements_asso_idx on public.assos_evenements (asso_id, debut);
alter table public.assos_evenements enable row level security;
revoke all on public.assos_evenements from anon, authenticated;
grant select on public.assos_evenements to anon, authenticated;
grant insert (asso_id, titre, debut, fin, lieu, lien, description) on public.assos_evenements to authenticated;
grant update (titre, debut, fin, lieu, lien, description, statut) on public.assos_evenements to authenticated;
drop policy if exists "evenements assos visibles" on public.assos_evenements;
create policy "evenements assos visibles" on public.assos_evenements for select to anon, authenticated
  using (statut = 'publie' and fin > now() - interval '1 day'
         and exists (select 1 from public.assos a where a.id = asso_id and a.active));
drop policy if exists "membre voit les evenements de son asso" on public.assos_evenements;
create policy "membre voit les evenements de son asso" on public.assos_evenements for select to authenticated
  using ((select public.est_membre_asso(asso_id)));
drop policy if exists "membre publie pour son asso" on public.assos_evenements;
create policy "membre publie pour son asso" on public.assos_evenements for insert to authenticated
  with check ((select public.est_membre_asso(asso_id)) and debut > now() - interval '1 day' and debut < now() + interval '1 year');
drop policy if exists "membre modifie pour son asso" on public.assos_evenements;
create policy "membre modifie pour son asso" on public.assos_evenements for update to authenticated
  using ((select public.est_membre_asso(asso_id)))
  with check ((select public.est_membre_asso(asso_id)));

-- Garde-fou : au plus 30 évènements à venir par asso.
create or replace function public.assos_evenements_limite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.assos_evenements e
      where e.asso_id = new.asso_id and e.statut = 'publie' and e.fin > now()) >= 30 then
    raise exception 'limite' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.assos_evenements_limite() from public, anon, authenticated;
drop trigger if exists assos_evenements_limite on public.assos_evenements;
create trigger assos_evenements_limite before insert on public.assos_evenements
  for each row execute function public.assos_evenements_limite();

-- 5. Les assos suivies par chaque élève
create table if not exists public.assos_abonnes (
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asso_id text not null references public.assos (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (etudiant_id, asso_id)
);
alter table public.assos_abonnes enable row level security;
revoke all on public.assos_abonnes from anon, authenticated;
grant select, delete on public.assos_abonnes to authenticated;
grant insert (etudiant_id, asso_id) on public.assos_abonnes to authenticated;
drop policy if exists "eleve gere ses assos" on public.assos_abonnes;
create policy "eleve gere ses assos" on public.assos_abonnes for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));

-- Nombre d'abonnés par asso (pour le membre qui publie : « 42 élèves suivent ton asso »).
create or replace function public.abonnes_asso(p_asso text) returns integer
language sql security definer stable set search_path = '' as $$
  select case when public.est_membre_asso(p_asso)
    then (select count(*)::integer from public.assos_abonnes a where a.asso_id = p_asso) else null end;
$$;
revoke all on function public.abonnes_asso(text) from public, anon;
grant execute on function public.abonnes_asso(text) to authenticated;

-- 6. Validation d'une demande par Impact : crée l'asso (si nouvelle) et l'accès du membre, puis prévient le membre.
create or replace function public.assos_demande_validee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
begin
  if new.statut = 'valide' and old.statut is distinct from 'valide' then
    v_id := new.asso_id;
    if v_id is null then
      v_id := trim(both '-' from regexp_replace(translate(lower(new.nom_asso), 'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa'), '[^a-z0-9]+', '-', 'g'));
      v_id := left(v_id, 60);
      if char_length(v_id) < 2 then v_id := 'asso-' || new.id; end if;
      insert into public.assos (id, nom) values (v_id, left(new.nom_asso, 80)) on conflict (id) do nothing;
      new.asso_id := v_id;
    end if;
    insert into public.assos_membres (asso_id, membre_id) values (v_id, new.membre_id) on conflict do nothing;
    perform public.appeler_mails('asso_valide', new.id);
  end if;
  return new;
end $$;
revoke all on function public.assos_demande_validee() from public, anon, authenticated;
drop trigger if exists assos_demande_validee on public.assos_demandes;
create trigger assos_demande_validee before update on public.assos_demandes
  for each row execute function public.assos_demande_validee();

-- Mail à contact@ pour chaque nouvelle demande.
create or replace function public.assos_demande_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.appeler_mails('asso_demande', new.id);
  return new;
end $$;
revoke all on function public.assos_demande_mail() from public, anon, authenticated;
drop trigger if exists assos_demande_mail on public.assos_demandes;
create trigger assos_demande_mail after insert on public.assos_demandes
  for each row execute function public.assos_demande_mail();
