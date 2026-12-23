-- =====================================================================
-- Impact ESTP : SQL 52 (Timo, 23 déc. 2026). Partie « Administration » du site.
--   Rôles : admin (Timo), saisie (remplit et envoie les données), direction (valide ou renvoie, puis simule).
--   Premier outil : le tableau de bord des classements (ancien « Simulateur de classements ESTP »).
--   Les chiffres et le modèle ne sont PAS dans le dépôt : ils sont dans classements_modele,
--   lisibles seulement par les comptes qui ont un rôle. Le site public n'en voit rien.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- Ensuite : coller le fichier privé des données (donné à Timo, jamais dans le dépôt), qui fait aussi de Timo l'administrateur.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Rôles d'administration
-- ---------------------------------------------------------------------
create table if not exists public.admin_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'saisie', 'direction')),
  ajoute_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now()
);
comment on table public.admin_roles is 'Administration : qui a accès, avec quel rôle (admin, saisie, direction).';
alter table public.admin_roles enable row level security;
revoke all on public.admin_roles from anon, authenticated;

-- Rôle du compte connecté (null = aucun accès).
create or replace function public.admin_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.admin_roles where user_id = (select auth.uid());
$$;
revoke all on function public.admin_role() from public, anon;
grant execute on function public.admin_role() to authenticated;

create or replace function public.admin_exiger(p_roles text[]) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v text := public.admin_role();
begin
  if v is null or not (v = any (p_roles)) then raise exception 'acces reserve' using errcode = '42501'; end if;
  return (select auth.uid());
end $$;
revoke all on function public.admin_exiger(text[]) from public, anon, authenticated;

-- Liste des accès (admin seulement).
create or replace function public.admin_acces_liste()
returns table (user_id uuid, email text, role text, cree_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  return query select r.user_id, u.email::text, r.role, r.cree_le
    from public.admin_roles r join auth.users u on u.id = r.user_id
    order by r.role, u.email;
end $$;
revoke all on function public.admin_acces_liste() from public, anon;
grant execute on function public.admin_acces_liste() to authenticated;

-- Donner un rôle à une adresse. La personne doit d'abord avoir créé son compte (Mon profil).
create or replace function public.admin_acces_donner(p_email text, p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := public.admin_exiger(array['admin']);
  v_id uuid;
begin
  if p_role not in ('admin', 'saisie', 'direction') then raise exception 'role' using errcode = '22023'; end if;
  select id into v_id from auth.users where lower(email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  if v_id is null then return 'compte_inconnu'; end if;
  if v_id = moi and p_role <> 'admin' and (select count(*) from public.admin_roles where role = 'admin') <= 1 then
    return 'dernier_admin';
  end if;
  insert into public.admin_roles (user_id, role, ajoute_par) values (v_id, p_role, moi)
    on conflict (user_id) do update set role = excluded.role, ajoute_par = excluded.ajoute_par;
  return 'ok';
end $$;
revoke all on function public.admin_acces_donner(text, text) from public, anon;
grant execute on function public.admin_acces_donner(text, text) to authenticated;

create or replace function public.admin_acces_retirer(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  if (select role from public.admin_roles where user_id = p_user) = 'admin'
     and (select count(*) from public.admin_roles where role = 'admin') <= 1 then
    return 'dernier_admin';
  end if;
  delete from public.admin_roles where user_id = p_user;
  return 'ok';
end $$;
revoke all on function public.admin_acces_retirer(uuid) from public, anon;
grant execute on function public.admin_acces_retirer(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Classements : le modèle (données certifiées, barèmes reconstitués, leviers)
-- ---------------------------------------------------------------------
create table if not exists public.classements_modele (
  id smallint primary key default 1 check (id = 1),
  donnees jsonb not null,
  maj_le timestamptz not null default now(),
  maj_par uuid references auth.users (id) on delete set null
);
comment on table public.classements_modele is 'Administration : modèle du tableau de bord des classements. Privé : lu seulement par les rôles d''administration.';
alter table public.classements_modele enable row level security;
revoke all on public.classements_modele from anon, authenticated;

create or replace function public.classements_modele_lire() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin', 'saisie', 'direction']);
  return (select jsonb_build_object('donnees', donnees, 'maj_le', maj_le) from public.classements_modele where id = 1);
end $$;
revoke all on function public.classements_modele_lire() from public, anon;
grant execute on function public.classements_modele_lire() to authenticated;

create or replace function public.classements_modele_ecrire(p_donnees jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare moi uuid := public.admin_exiger(array['admin']);
begin
  if jsonb_typeof(p_donnees) <> 'object' or not (p_donnees ? 'H') or pg_column_size(p_donnees) > 400000 then
    raise exception 'modele' using errcode = '22023';
  end if;
  insert into public.classements_modele (id, donnees, maj_le, maj_par) values (1, p_donnees, now(), moi)
    on conflict (id) do update set donnees = excluded.donnees, maj_le = now(), maj_par = moi;
end $$;
revoke all on function public.classements_modele_ecrire(jsonb) from public, anon;
grant execute on function public.classements_modele_ecrire(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Classements : la saisie partagée, son contrôle et son journal
-- ---------------------------------------------------------------------
create table if not exists public.classements_valeurs (
  campagne smallint not null check (campagne between 2020 and 2100),
  cle text not null check (cle ~ '^[a-zA-Z0-9_-]{1,40}$'),
  valeur numeric,
  justificatif text not null default '' check (char_length(justificatif) <= 300),
  statut text not null default 'a_envoyer' check (statut in ('a_envoyer', 'envoye', 'valide', 'renvoye')),
  note text not null default '' check (char_length(note) <= 300),
  saisi_par uuid references auth.users (id) on delete set null,
  saisi_le timestamptz,
  controle_par uuid references auth.users (id) on delete set null,
  controle_le timestamptz,
  primary key (campagne, cle)
);
comment on table public.classements_valeurs is 'Administration : données saisies pour une campagne CTI. Circuit : a_envoyer > envoye (saisie) > valide ou renvoye (direction).';
alter table public.classements_valeurs enable row level security;
revoke all on public.classements_valeurs from anon, authenticated;

create table if not exists public.classements_journal (
  id bigint generated always as identity primary key,
  campagne smallint not null,
  cle text not null,
  action text not null check (action in ('saisie', 'envoi', 'controle', 'effacement')),
  avant numeric,
  apres numeric,
  statut text,
  note text,
  par uuid references auth.users (id) on delete set null,
  quand timestamptz not null default now()
);
create index if not exists classements_journal_campagne on public.classements_journal (campagne, quand desc);
alter table public.classements_journal enable row level security;
revoke all on public.classements_journal from anon, authenticated;

create or replace function public.classements_valeurs_lire(p_campagne smallint)
returns table (cle text, valeur numeric, justificatif text, statut text, note text,
               saisi_par text, saisi_le timestamptz, controle_par text, controle_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin', 'saisie', 'direction']);
  return query select v.cle, v.valeur, v.justificatif, v.statut, v.note,
      us.email::text, v.saisi_le, uc.email::text, v.controle_le
    from public.classements_valeurs v
    left join auth.users us on us.id = v.saisi_par
    left join auth.users uc on uc.id = v.controle_par
    where v.campagne = p_campagne;
end $$;
revoke all on function public.classements_valeurs_lire(smallint) from public, anon;
grant execute on function public.classements_valeurs_lire(smallint) to authenticated;

-- Saisie d'une donnée (rôles admin et saisie). Une valeur qui change repasse « à envoyer ».
create or replace function public.classements_saisir(p_campagne smallint, p_cle text, p_valeur numeric, p_justificatif text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := public.admin_exiger(array['admin', 'saisie']);
  a public.classements_valeurs%rowtype;
  j text := left(btrim(coalesce(p_justificatif, '')), 300);
begin
  if p_valeur is not null and (p_valeur < 0 or p_valeur > 10000000) then raise exception 'valeur' using errcode = '22023'; end if;
  select * into a from public.classements_valeurs where campagne = p_campagne and cle = p_cle;
  if found and a.valeur is not distinct from p_valeur and a.justificatif = j then return; end if;
  insert into public.classements_valeurs (campagne, cle, valeur, justificatif, saisi_par, saisi_le)
    values (p_campagne, p_cle, p_valeur, j, moi, now())
  on conflict (campagne, cle) do update set
    valeur = excluded.valeur, justificatif = excluded.justificatif, saisi_par = moi, saisi_le = now(),
    statut = case when public.classements_valeurs.valeur is distinct from excluded.valeur then 'a_envoyer' else public.classements_valeurs.statut end,
    controle_par = case when public.classements_valeurs.valeur is distinct from excluded.valeur then null else public.classements_valeurs.controle_par end,
    controle_le = case when public.classements_valeurs.valeur is distinct from excluded.valeur then null else public.classements_valeurs.controle_le end;
  insert into public.classements_journal (campagne, cle, action, avant, apres, note, par)
    values (p_campagne, p_cle, 'saisie', a.valeur, p_valeur, nullif(j, ''), moi);
end $$;
revoke all on function public.classements_saisir(smallint, text, numeric, text) from public, anon;
grant execute on function public.classements_saisir(smallint, text, numeric, text) to authenticated;

-- Envoi au contrôle (rôles admin et saisie) : les données « à envoyer » ou « renvoyées » passent « à contrôler ».
create or replace function public.classements_envoyer(p_campagne smallint, p_cles text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := public.admin_exiger(array['admin', 'saisie']);
  c text;
  n integer := 0;
begin
  foreach c in array coalesce(p_cles, '{}'::text[]) loop
    if c !~ '^[a-zA-Z0-9_-]{1,40}$' then continue; end if;
    insert into public.classements_valeurs (campagne, cle, statut, saisi_par, saisi_le)
      values (p_campagne, c, 'envoye', moi, now())
    on conflict (campagne, cle) do update set statut = 'envoye'
      where public.classements_valeurs.statut in ('a_envoyer', 'renvoye');
    if found then
      n := n + 1;
      insert into public.classements_journal (campagne, cle, action, statut, par) values (p_campagne, c, 'envoi', 'envoye', moi);
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.classements_envoyer(smallint, text[]) from public, anon;
grant execute on function public.classements_envoyer(smallint, text[]) to authenticated;

-- Contrôle d'une donnée (rôles admin et direction) : validée, renvoyée avec une remarque obligatoire, ou rouverte (« à contrôler »).
create or replace function public.classements_controler(p_campagne smallint, p_cle text, p_statut text, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := public.admin_exiger(array['admin', 'direction']);
  n text := left(btrim(coalesce(p_note, '')), 300);
begin
  if p_statut not in ('envoye', 'valide', 'renvoye') then raise exception 'statut' using errcode = '22023'; end if;
  if p_statut = 'renvoye' and n = '' then raise exception 'remarque obligatoire' using errcode = '22023'; end if;
  if p_cle !~ '^[a-zA-Z0-9_-]{1,40}$' then raise exception 'cle' using errcode = '22023'; end if;
  insert into public.classements_valeurs (campagne, cle, statut, note, controle_par, controle_le)
    values (p_campagne, p_cle, p_statut, n, moi, now())
  on conflict (campagne, cle) do update set statut = p_statut, note = n, controle_par = moi, controle_le = now();
  insert into public.classements_journal (campagne, cle, action, statut, note, par)
    values (p_campagne, p_cle, 'controle', p_statut, nullif(n, ''), moi);
end $$;
revoke all on function public.classements_controler(smallint, text, text, text) from public, anon;
grant execute on function public.classements_controler(smallint, text, text, text) to authenticated;

-- Tout effacer pour une campagne (admin seulement) : les valeurs du modèle reviennent.
create or replace function public.classements_effacer(p_campagne smallint) returns void
language plpgsql security definer set search_path = '' as $$
declare moi uuid := public.admin_exiger(array['admin']);
begin
  delete from public.classements_valeurs where campagne = p_campagne;
  insert into public.classements_journal (campagne, cle, action, par) values (p_campagne, '*', 'effacement', moi);
end $$;
revoke all on function public.classements_effacer(smallint) from public, anon;
grant execute on function public.classements_effacer(smallint) to authenticated;

create or replace function public.classements_journal_lire(p_campagne smallint)
returns table (quand timestamptz, cle text, action text, avant numeric, apres numeric, statut text, note text, par text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin', 'saisie', 'direction']);
  return query select j.quand, j.cle, j.action, j.avant, j.apres, j.statut, j.note, u.email::text
    from public.classements_journal j left join auth.users u on u.id = j.par
    where j.campagne = p_campagne order by j.quand desc limit 300;
end $$;
revoke all on function public.classements_journal_lire(smallint) from public, anon;
grant execute on function public.classements_journal_lire(smallint) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Classements : scénarios de simulation partagés entre les rôles
-- ---------------------------------------------------------------------
create table if not exists public.classements_scenarios (
  id bigint generated always as identity primary key,
  nom text not null check (char_length(nom) between 1 and 80),
  contenu jsonb not null check (jsonb_typeof(contenu) = 'object' and pg_column_size(contenu) < 20000),
  auteur uuid references auth.users (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now()
);
alter table public.classements_scenarios enable row level security;
revoke all on public.classements_scenarios from anon, authenticated;

create or replace function public.classements_scenarios_lire()
returns table (id bigint, nom text, contenu jsonb, auteur text, a_moi boolean, cree_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin', 'saisie', 'direction']);
  return query select s.id, s.nom, s.contenu, u.email::text, s.auteur = (select auth.uid()), s.cree_le
    from public.classements_scenarios s left join auth.users u on u.id = s.auteur
    order by s.cree_le desc limit 100;
end $$;
revoke all on function public.classements_scenarios_lire() from public, anon;
grant execute on function public.classements_scenarios_lire() to authenticated;

create or replace function public.classements_scenario_enregistrer(p_nom text, p_contenu jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare moi uuid := public.admin_exiger(array['admin', 'saisie', 'direction']); v bigint;
begin
  if (select count(*) from public.classements_scenarios where auteur = moi) >= 50 then raise exception 'limite' using errcode = '42501'; end if;
  insert into public.classements_scenarios (nom, contenu, auteur) values (left(btrim(p_nom), 80), p_contenu, moi) returning id into v;
  return v;
end $$;
revoke all on function public.classements_scenario_enregistrer(text, jsonb) from public, anon;
grant execute on function public.classements_scenario_enregistrer(text, jsonb) to authenticated;

create or replace function public.classements_scenario_supprimer(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare moi uuid := public.admin_exiger(array['admin', 'saisie', 'direction']);
begin
  delete from public.classements_scenarios where id = p_id and (auteur = moi or public.admin_role() = 'admin');
end $$;
revoke all on function public.classements_scenario_supprimer(bigint) from public, anon;
grant execute on function public.classements_scenario_supprimer(bigint) to authenticated;
