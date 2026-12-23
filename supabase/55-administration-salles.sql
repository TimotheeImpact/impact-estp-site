-- 55 : les demandes de salle des assos arrivent dans l'Administration (Timo, 23 déc. 2026).
-- À coller après 49 (demandes de salle) et 52 (administration). Rien de 49 n'est modifié.
--
-- Une personne « gère les salles » d'un ou plusieurs campus. Elle voit les demandes de ses campus dans
-- /administration/salles/, accorde (avec le nom de la salle) ou refuse (avec un mot). L'asso est notifiée,
-- et la salle accordée devient le lieu de l'évènement (déclencheurs du SQL 49).
-- Option : elle reçoit aussi un mail à chaque nouvelle demande (ligne dans salles_contacts, SQL 49).

create table if not exists public.admin_salles (
  user_id uuid not null references auth.users (id) on delete cascade,
  campus text not null check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  ajoute_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  primary key (user_id, campus)
);
comment on table public.admin_salles is 'Administration : qui gère les demandes de salle de quel campus.';
alter table public.admin_salles enable row level security;
revoke all on public.admin_salles from anon, authenticated;

-- Le rôle d'administration renvoie « salles » pour une personne qui gère seulement des salles.
-- admin_exiger(array[...]) ne contient jamais « salles » : elle reste refusée partout ailleurs.
create or replace function public.admin_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role from public.admin_roles where user_id = (select auth.uid())),
    (select 'salles' from public.admin_salles where user_id = (select auth.uid()) limit 1));
$$;
revoke all on function public.admin_role() from public, anon;
grant execute on function public.admin_role() to authenticated;

-- Campus gérés par le compte connecté (l'admin les a tous).
create or replace function public.admin_salles_campus() returns text[]
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.admin_roles where user_id = (select auth.uid()) and role = 'admin')
      then array['cachan', 'troyes', 'dijon', 'orleans', 'aix']
    else coalesce((select array_agg(campus order by campus) from public.admin_salles where user_id = (select auth.uid())), array[]::text[])
  end;
$$;
revoke all on function public.admin_salles_campus() from public, anon;
grant execute on function public.admin_salles_campus() to authenticated;

-- Une nouvelle demande sur un campus qui a un gestionnaire passe par Impact (l'asso n'a plus de mail à envoyer).
-- Ce déclencheur passe après « assos_salles_avant » (ordre alphabétique).
create or replace function public.assos_salles_avant_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.admin_salles g where g.campus = new.campus) then new.envoi := 'impact'; end if;
  return new;
end $$;
revoke all on function public.assos_salles_avant_admin() from public, anon, authenticated;
drop trigger if exists assos_salles_avant_zadmin on public.assos_salles;
create trigger assos_salles_avant_zadmin before insert on public.assos_salles for each row execute function public.assos_salles_avant_admin();

-- Demandes des campus gérés : à venir (et la veille), ou toutes avec p_passees.
create or replace function public.admin_salles_liste(p_passees boolean default false)
returns table (id bigint, asso text, campus text, objet text, date_salle date, debut text, fin text, personnes integer,
  besoins text, statut text, salle text, reponse text, repondu_par text, repondu_le timestamptz, demandeur text,
  evenement text, cree_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare c text[] := public.admin_salles_campus();
begin
  if cardinality(c) = 0 then raise exception 'acces reserve' using errcode = '42501'; end if;
  return query select s.id, coalesce(a.nom, s.asso_id), s.campus, s.objet, s.date_salle, to_char(s.debut, 'HH24:MI'), to_char(s.fin, 'HH24:MI'),
      s.personnes, s.besoins, s.statut, s.salle, s.reponse, s.repondu_par, s.repondu_le, s.demandeur_nom, coalesce(e.titre, ''), s.cree_le
    from public.assos_salles s
    left join public.assos a on a.id = s.asso_id
    left join public.assos_evenements e on e.id = s.evenement_id
    where s.campus = any (c) and (p_passees or s.date_salle >= current_date - 1)
    order by s.date_salle, s.debut
    limit 1000;
end $$;
revoke all on function public.admin_salles_liste(boolean) from public, anon;
grant execute on function public.admin_salles_liste(boolean) to authenticated;

-- Réponse depuis l'Administration. Renvoie 'ok', 'salle' (nom manquant), 'annulee' ou 'passee'.
create or replace function public.admin_salle_repondre(p_id bigint, p_statut text, p_salle text, p_reponse text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s public.assos_salles%rowtype;
  v_nom text;
begin
  select * into s from public.assos_salles where id = p_id;
  if not found or not (s.campus = any (public.admin_salles_campus())) then raise exception 'acces reserve' using errcode = '42501'; end if;
  if p_statut not in ('accordee', 'refusee') then raise exception 'statut' using errcode = '22023'; end if;
  if p_statut = 'accordee' and btrim(coalesce(p_salle, '')) = '' then return 'salle'; end if;
  if s.statut = 'annulee' then return 'annulee'; end if;
  if s.date_salle < current_date then return 'passee'; end if;
  select nullif(btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')), '') into v_nom from public.etudiants e where e.id = (select auth.uid());
  if v_nom is null then select split_part(u.email::text, '@', 1) into v_nom from auth.users u where u.id = (select auth.uid()); end if;
  update public.assos_salles set
      statut = p_statut,
      salle = case when p_statut = 'accordee' then left(btrim(p_salle), 80) else '' end,
      reponse = left(btrim(coalesce(p_reponse, '')), 600),
      repondu_par = left(coalesce(v_nom, ''), 80),
      repondu_le = now(),
      envoi = 'impact'
    where id = p_id;
  return 'ok';
end $$;
revoke all on function public.admin_salle_repondre(bigint, text, text, text) from public, anon;
grant execute on function public.admin_salle_repondre(bigint, text, text, text) to authenticated;

-- Gestionnaires des salles (admin seulement). « mail » = cette personne est le contact mail du campus.
create or replace function public.admin_salles_gestion_liste()
returns table (user_id uuid, email text, campus text, mail boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  return query select g.user_id, u.email::text, g.campus,
      exists (select 1 from public.salles_contacts c where c.campus = g.campus and lower(c.email) = lower(u.email::text))
    from public.admin_salles g join auth.users u on u.id = g.user_id
    order by g.campus, u.email;
end $$;
revoke all on function public.admin_salles_gestion_liste() from public, anon;
grant execute on function public.admin_salles_gestion_liste() to authenticated;

-- Ajouter un gestionnaire. La personne doit avoir créé son compte (Mon profil). Renvoie 'ok' ou 'compte_inconnu'.
-- p_mail : elle devient le contact du campus (un seul par campus) et reçoit un mail à chaque demande.
create or replace function public.admin_salles_gestion_donner(p_email text, p_campus text, p_mail boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := public.admin_exiger(array['admin']);
  v_id uuid;
  v_email text;
  v_nom text;
begin
  if p_campus not in ('cachan', 'troyes', 'dijon', 'orleans', 'aix') then raise exception 'campus' using errcode = '22023'; end if;
  select u.id, u.email::text into v_id, v_email from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  if v_id is null then return 'compte_inconnu'; end if;
  insert into public.admin_salles (user_id, campus, ajoute_par) values (v_id, p_campus, moi) on conflict do nothing;
  if p_mail then
    select left(btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')), 80) into v_nom from public.etudiants e where e.id = v_id;
    insert into public.salles_contacts (campus, nom, email) values (p_campus, coalesce(v_nom, ''), v_email)
      on conflict (campus) do update set nom = excluded.nom, email = excluded.email;
  else
    delete from public.salles_contacts where campus = p_campus and lower(email) = lower(v_email);
  end if;
  return 'ok';
end $$;
revoke all on function public.admin_salles_gestion_donner(text, text, boolean) from public, anon;
grant execute on function public.admin_salles_gestion_donner(text, text, boolean) to authenticated;

create or replace function public.admin_salles_gestion_retirer(p_user uuid, p_campus text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  delete from public.salles_contacts c using auth.users u
    where u.id = p_user and c.campus = p_campus and lower(c.email) = lower(u.email::text);
  delete from public.admin_salles where user_id = p_user and campus = p_campus;
  return 'ok';
end $$;
revoke all on function public.admin_salles_gestion_retirer(uuid, text) from public, anon;
grant execute on function public.admin_salles_gestion_retirer(uuid, text) to authenticated;
