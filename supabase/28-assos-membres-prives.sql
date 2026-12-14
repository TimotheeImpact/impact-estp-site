-- Assos : membres validés par l'asso, évènements réservés aux membres, mail de l'asso, adresses bloquées (Timo, 14 déc. 2026).
-- Prérequis : SQL 18, 22 et 26. À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Relançable sans risque.

-- 1. Adresses bloquées : un compte créé avec l'une d'elles ne voit rien de ce qui est réservé aux connectés.
--    motif = une adresse complète (victor@exemple.fr) ou un domaine précédé de @ (@exemple.fr).
--    Pour ajouter quelqu'un :  insert into public.comptes_bloques (motif) values ('adresse@exemple.fr');
create table if not exists public.comptes_bloques (
  motif text primary key check (motif = lower(motif) and motif ~ '^[^\s@]*@[^\s@]+\.[^\s@]+$'),
  note text not null default '',
  cree_le timestamptz not null default now()
);
alter table public.comptes_bloques enable row level security;
revoke all on public.comptes_bloques from anon, authenticated;
insert into public.comptes_bloques (motif, note) values ('@leaderplanning.fr', 'LeaderPlanning (14 déc. 2026)') on conflict do nothing;

create or replace function public.est_inscrit() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and not exists (
       select 1 from public.entreprises_comptes c
       where c.id = (select auth.uid())
         and (c.statut = 'valide'
              or coalesce((select u.raw_user_meta_data ->> 'role' from auth.users u where u.id = c.id), '') = 'entreprise'))
     and not exists (
       select 1 from auth.users u join public.comptes_bloques b
         on lower(u.email) = b.motif or (left(b.motif, 1) = '@' and lower(u.email) like '%' || b.motif)
       where u.id = (select auth.uid()));
$$;

-- 2. Membres d'une asso : l'élève se déclare membre, l'équipe de l'asso valide (ou refuse).
create table if not exists public.assos_adherents (
  asso_id text not null references public.assos (id) on delete cascade,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'valide')),
  cree_le timestamptz not null default now(),
  primary key (asso_id, etudiant_id)
);
comment on table public.assos_adherents is 'Membres déclarés d''une asso, validés par son équipe (RPC asso_adherent). Ils voient les évènements réservés aux membres.';
alter table public.assos_adherents enable row level security;
revoke all on public.assos_adherents from anon, authenticated;
grant select, delete on public.assos_adherents to authenticated;
grant insert (asso_id) on public.assos_adherents to authenticated;
drop policy if exists "eleve voit ses adhesions" on public.assos_adherents;
create policy "eleve voit ses adhesions" on public.assos_adherents for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve se declare membre" on public.assos_adherents;
create policy "eleve se declare membre" on public.assos_adherents for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'en_attente' and (select public.est_inscrit()));
drop policy if exists "eleve quitte" on public.assos_adherents;
create policy "eleve quitte" on public.assos_adherents for delete to authenticated using ((select auth.uid()) = etudiant_id);

-- Membre = adhérent validé ou membre de l'équipe.
create or replace function public.est_adherent_asso(p_asso text) returns boolean
language sql security definer stable set search_path = '' as $$
  select (select auth.uid()) is not null and public.est_inscrit() and (
    exists (select 1 from public.assos_adherents x where x.asso_id = p_asso and x.etudiant_id = (select auth.uid()) and x.statut = 'valide')
    or exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.membre_id = (select auth.uid())));
$$;
revoke all on function public.est_adherent_asso(text) from public;
grant execute on function public.est_adherent_asso(text) to anon, authenticated;

-- Pour l'équipe : la liste des membres et des demandes.
create or replace function public.asso_adherents(p_asso text)
returns table (etudiant_id uuid, nom text, statut text, cree_le timestamptz)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.est_membre_asso(p_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return query
    select x.etudiant_id, coalesce(nullif(btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')), ''), 'Élève'), x.statut, x.cree_le
    from public.assos_adherents x left join public.etudiants e on e.id = x.etudiant_id
    where x.asso_id = p_asso order by x.statut, x.cree_le desc limit 500;
end $$;
revoke all on function public.asso_adherents(text) from public, anon;
grant execute on function public.asso_adherents(text) to authenticated;

-- L'équipe valide (p_ok = true) ou retire (p_ok = false) un membre.
create or replace function public.asso_adherent(p_asso text, p_etudiant uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_membre_asso(p_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  if p_ok then update public.assos_adherents set statut = 'valide' where asso_id = p_asso and etudiant_id = p_etudiant;
  else delete from public.assos_adherents where asso_id = p_asso and etudiant_id = p_etudiant; end if;
end $$;
revoke all on function public.asso_adherent(text, uuid, boolean) from public, anon;
grant execute on function public.asso_adherent(text, uuid, boolean) to authenticated;

-- 3. Évènements : ouverts à tous (public) ou réservés aux membres (membres).
alter table public.assos_evenements add column if not exists visibilite text not null default 'public' check (visibilite in ('public', 'membres'));
grant insert (visibilite) on public.assos_evenements to authenticated;
grant update (visibilite) on public.assos_evenements to authenticated;
drop policy if exists "evenements assos visibles" on public.assos_evenements;
create policy "evenements assos visibles" on public.assos_evenements for select to anon, authenticated
  using (statut = 'publie' and fin > now() - interval '1 day'
         and exists (select 1 from public.assos a where a.id = asso_id and a.active)
         and (visibilite = 'public' or (select public.est_adherent_asso(asso_id))));

-- Nombre d'évènements à venir sur la page Associations : seulement ceux ouverts à tous.
create or replace function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean, a_venir bigint)
language sql security definer stable set search_path = '' as $$
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public')
  from public.assos a where a.active order by a.nom;
$$;

-- 4. Mail de l'asso : demandé pour créer une asso (sans mail d'asso, on écrit à Impact).
alter table public.assos_demandes add column if not exists email_asso text not null default ''
  check (email_asso = '' or (email_asso ~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$' and char_length(email_asso) <= 160));
grant insert (email_asso) on public.assos_demandes to authenticated;
alter table public.assos add column if not exists email text not null default ''
  check (email = '' or (email ~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$' and char_length(email) <= 160));
comment on column public.assos.email is 'Mail de l''asso (jamais affiché publiquement).';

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
      insert into public.assos (id, nom, campus, categorie, email)
        values (v_id, left(new.nom_asso, 80), coalesce(nullif(new.campus, ''), 'cachan'), coalesce(nullif(new.categorie, ''), 'autre'), lower(new.email_asso))
        on conflict (id) do nothing;
      new.asso_id := v_id;
    elsif new.email_asso <> '' then
      update public.assos set email = lower(new.email_asso) where id = v_id and email = '';
    end if;
    insert into public.assos_membres (asso_id, membre_id, titre, admin)
      values (v_id, new.membre_id, left(new.role, 40),
              new.admin or not exists (select 1 from public.assos_membres m where m.asso_id = v_id and m.admin))
      on conflict (asso_id, membre_id) do update set admin = public.assos_membres.admin or excluded.admin,
        titre = case when excluded.titre <> '' then excluded.titre else public.assos_membres.titre end;
    perform public.appeler_mails('asso_valide', new.id);
  end if;
  return new;
end $$;
revoke all on function public.assos_demande_validee() from public, anon, authenticated;

-- 5. Billets : un évènement réservé aux membres ne donne de billet qu'aux membres.
create or replace function public.billet_prendre(p_evt uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_places integer;
  v_code text;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.places into v_places from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now()
      and (e.visibilite = 'public' or public.est_adherent_asso(e.asso_id))
    for update of e;
  if v_places is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  select b.code into v_code from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid());
  if v_code is not null then return v_code; end if;
  if (select count(*) from public.assos_billets b where b.evenement_id = p_evt) >= v_places then
    raise exception 'complet' using errcode = 'P0001';
  end if;
  insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, (select auth.uid())) returning code into v_code;
  return v_code;
end $$;
revoke all on function public.billet_prendre(uuid) from public, anon;
grant execute on function public.billet_prendre(uuid) to authenticated;
