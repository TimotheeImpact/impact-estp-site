-- 57 : l'Administration devient un ensemble d'outils séparés (Timo, 23 déc. 2026).
-- À coller après 49, 52, 53 et 55, une seule fois (relançable sans risque).
--
--   1. Accès par outil et par campus : chacun ne voit que les outils que l'administrateur lui a donnés.
--   2. Demande d'accès : la personne demande, l'administrateur choisit et valide.
--   3. Salles : notification sur le téléphone de la personne qui gère les salles, en plus du mail (SQL 49).
--   4. Prêt de matériel et déclaration des évènements des assos (table assos_demarches).
--   5. Dossiers des assos : quels documents existent et de quand ils datent, jamais leur contenu.
--   6. Tableau des stages : des totaux tirés des retours publiés, rien de personnel.
--   7. Annonces officielles à un campus ou à une promo.
-- Notifications et mails : fonction Supabase « admin-avis » (supabase/functions/admin-avis).

-- ---------------------------------------------------------------------
-- 1. Accès par outil
-- ---------------------------------------------------------------------
create table if not exists public.admin_outils (
  user_id uuid not null references auth.users (id) on delete cascade,
  outil text not null check (outil in ('materiel', 'evenements', 'dossiers', 'stages', 'annonces')),
  campus text not null default '' check (campus in ('', 'cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  mail boolean not null default true,
  ajoute_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  primary key (user_id, outil, campus)
);
comment on table public.admin_outils is 'Administration : qui utilise quel outil, sur quel campus ('''' = tous). Les salles sont dans admin_salles, les classements dans admin_roles.';
alter table public.admin_outils enable row level security;
revoke all on public.admin_outils from anon, authenticated;

-- « salles » ou « outils » : la personne a un outil, mais aucun rôle dans les classements.
create or replace function public.admin_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role from public.admin_roles where user_id = (select auth.uid())),
    (select 'salles' from public.admin_salles where user_id = (select auth.uid()) limit 1),
    (select 'outils' from public.admin_outils where user_id = (select auth.uid()) limit 1));
$$;
revoke all on function public.admin_role() from public, anon;
grant execute on function public.admin_role() to authenticated;

-- Campus où le compte connecté utilise un outil (tableau vide = aucun accès).
create or replace function public.admin_outil_campus(p_outil text) returns text[]
language sql stable security definer set search_path = '' as $$
  select case
    when p_outil = 'salles' then public.admin_salles_campus()
    when exists (select 1 from public.admin_roles where user_id = (select auth.uid()) and role = 'admin')
      or exists (select 1 from public.admin_outils where user_id = (select auth.uid()) and outil = p_outil and campus = '')
      then array['cachan', 'troyes', 'dijon', 'orleans', 'aix']
    else coalesce((select array_agg(campus order by campus) from public.admin_outils where user_id = (select auth.uid()) and outil = p_outil), array[]::text[])
  end;
$$;
revoke all on function public.admin_outil_campus(text) from public, anon;
grant execute on function public.admin_outil_campus(text) to authenticated;

create or replace function public.admin_outil_exiger(p_outil text) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare c text[] := public.admin_outil_campus(p_outil);
begin
  if (select auth.uid()) is null or cardinality(c) = 0 then raise exception 'acces reserve' using errcode = '42501'; end if;
  return c;
end $$;
revoke all on function public.admin_outil_exiger(text) from public, anon, authenticated;

-- Notifications et mails des outils (même jeton secret que « mails » et « notifs »).
create or replace function public.appeler_admin(p_mode text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare jeton text;
begin
  select decrypted_secret into jeton from vault.decrypted_secrets where name = 'mails_jeton';
  if jeton is null then return; end if;
  perform net.http_post(
    url := 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/admin-avis',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-impact-jeton', jeton),
    body := jsonb_build_object('mode', p_mode, 'id', p_id),
    timeout_milliseconds := 20000);
end $$;
revoke all on function public.appeler_admin(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Demandes d'accès, et la liste de tous les accès (administrateur)
-- ---------------------------------------------------------------------
create table if not exists public.admin_demandes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  outil text not null check (outil in ('salles', 'materiel', 'evenements', 'dossiers', 'stages', 'annonces', 'classements')),
  campus text not null default '' check (campus in ('', 'cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  message text not null default '' check (char_length(message) <= 300),
  statut text not null default 'attente' check (statut in ('attente', 'acceptee', 'refusee')),
  cree_le timestamptz not null default now(),
  decide_le timestamptz
);
create unique index if not exists admin_demandes_une on public.admin_demandes (user_id, outil, campus) where statut = 'attente';
alter table public.admin_demandes enable row level security;
revoke all on public.admin_demandes from anon, authenticated;

create or replace function public.admin_acces_demander(p_outil text, p_campus text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare moi uuid := (select auth.uid()); v_id bigint;
begin
  if not public.est_inscrit() or public.est_demo_id(moi) then raise exception 'acces reserve' using errcode = '42501'; end if;
  if (select count(*) from public.admin_demandes where user_id = moi and cree_le > now() - interval '7 days') >= 8 then return 'limite'; end if;
  insert into public.admin_demandes (user_id, outil, campus, message)
    values (moi, p_outil, coalesce(p_campus, ''), left(btrim(coalesce(p_message, '')), 300))
    on conflict do nothing returning id into v_id;
  if v_id is null then return 'deja'; end if;
  perform public.appeler_admin('acces', v_id::text);
  return 'ok';
end $$;
revoke all on function public.admin_acces_demander(text, text, text) from public, anon;
grant execute on function public.admin_acces_demander(text, text, text) to authenticated;

-- Donner un outil. p_outil : salles, materiel, evenements, dossiers, stages, annonces, saisie, direction ou admin.
create or replace function public.admin_acces_regler(p_email text, p_outil text, p_campus text, p_mail boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare moi uuid := public.admin_exiger(array['admin']); v_id uuid; r text; c text;
begin
  if p_outil in ('saisie', 'direction', 'admin') then return public.admin_acces_donner(p_email, p_outil); end if;
  select u.id into v_id from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  if v_id is null then return 'compte_inconnu'; end if;
  if public.est_demo_id(v_id) then return 'demo'; end if;
  if p_outil = 'salles' then
    foreach c in array (case when coalesce(p_campus, '') = '' then array['cachan', 'troyes', 'dijon', 'orleans', 'aix'] else array[p_campus] end) loop
      r := public.admin_salles_gestion_donner(p_email, c, coalesce(p_mail, true));
      if r <> 'ok' then return r; end if;
    end loop;
    return 'ok';
  end if;
  -- « Tous les campus » remplace les lignes campus par campus.
  if coalesce(p_campus, '') = '' then delete from public.admin_outils where user_id = v_id and outil = p_outil; end if;
  insert into public.admin_outils (user_id, outil, campus, mail, ajoute_par)
    values (v_id, p_outil, coalesce(p_campus, ''), coalesce(p_mail, true), moi)
    on conflict (user_id, outil, campus) do update set mail = excluded.mail;
  return 'ok';
end $$;
revoke all on function public.admin_acces_regler(text, text, text, boolean) from public, anon;
grant execute on function public.admin_acces_regler(text, text, text, boolean) to authenticated;

create or replace function public.admin_acces_oter(p_user uuid, p_outil text, p_campus text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  if p_outil in ('saisie', 'direction', 'admin') then return public.admin_acces_retirer(p_user); end if;
  if p_outil = 'salles' then return public.admin_salles_gestion_retirer(p_user, p_campus); end if;
  delete from public.admin_outils where user_id = p_user and outil = p_outil and campus = coalesce(p_campus, '');
  return 'ok';
end $$;
revoke all on function public.admin_acces_oter(uuid, text, text) from public, anon;
grant execute on function public.admin_acces_oter(uuid, text, text) to authenticated;

-- L'administrateur choisit : il peut accepter un autre outil ou un autre campus que ce qui est demandé.
create or replace function public.admin_acces_decider(p_id bigint, p_oui boolean, p_outil text, p_campus text, p_mail boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.admin_demandes%rowtype; v_email text; r text;
begin
  perform public.admin_exiger(array['admin']);
  select * into d from public.admin_demandes where id = p_id and statut = 'attente' for update;
  if not found then return 'deja'; end if;
  if p_oui then
    select u.email::text into v_email from auth.users u where u.id = d.user_id;
    r := public.admin_acces_regler(v_email, p_outil, p_campus, p_mail);
    if r <> 'ok' then return r; end if;
  end if;
  update public.admin_demandes set statut = case when p_oui then 'acceptee' else 'refusee' end, decide_le = now() where id = p_id;
  if p_oui then perform public.appeler_admin('acces_reponse', p_id::text); end if;
  return 'ok';
end $$;
revoke all on function public.admin_acces_decider(bigint, boolean, text, text, boolean) from public, anon;
grant execute on function public.admin_acces_decider(bigint, boolean, text, text, boolean) to authenticated;

create or replace function public.admin_acces_tout() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  return jsonb_build_object(
    'acces', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'email', u.email, 'nom', btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')),
        'outil', x.outil, 'campus', x.campus, 'mail', x.mail) order by u.email, x.outil, x.campus)
      from (select user_id, role as outil, '' as campus, false as mail from public.admin_roles
            union all
            select g.user_id, 'salles', g.campus, exists (select 1 from public.salles_contacts c join auth.users v on lower(v.email) = lower(c.email) where v.id = g.user_id and c.campus = g.campus) from public.admin_salles g
            union all
            select user_id, outil, campus, mail from public.admin_outils) x
      join auth.users u on u.id = x.user_id left join public.etudiants e on e.id = x.user_id), '[]'::jsonb),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'email', u.email, 'nom', btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')),
        'outil', d.outil, 'campus', d.campus, 'message', d.message, 'cree_le', d.cree_le) order by d.cree_le)
      from public.admin_demandes d join auth.users u on u.id = d.user_id left join public.etudiants e on e.id = d.user_id
      where d.statut = 'attente'), '[]'::jsonb));
end $$;
revoke all on function public.admin_acces_tout() from public, anon;
grant execute on function public.admin_acces_tout() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Salles : la personne qui gère le campus est prévenue sur son téléphone
-- ---------------------------------------------------------------------
create or replace function public.assos_salles_avis() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.admin_salles g where g.campus = new.campus) then perform public.appeler_admin('salle', new.id::text); end if;
  return new;
end $$;
revoke all on function public.assos_salles_avis() from public, anon, authenticated;
drop trigger if exists assos_salles_avis on public.assos_salles;
create trigger assos_salles_avis after insert on public.assos_salles for each row execute function public.assos_salles_avis();

-- ---------------------------------------------------------------------
-- 4. Prêt de matériel et déclaration des évènements
-- ---------------------------------------------------------------------
create table if not exists public.materiels (
  id bigint generated always as identity primary key,
  campus text not null check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  nom text not null check (char_length(btrim(nom)) between 2 and 80),
  quantite integer not null default 1 check (quantite between 0 and 9999),
  cree_le timestamptz not null default now()
);
create unique index if not exists materiels_nom on public.materiels (campus, lower(nom));
comment on table public.materiels is 'Matériel que l''école prête aux assos, par campus.';
alter table public.materiels enable row level security;
revoke all on public.materiels from anon, authenticated;

create table if not exists public.assos_demarches (
  id bigint generated always as identity primary key,
  type text not null check (type in ('materiel', 'evenement')),
  asso_id text not null references public.assos (id) on delete cascade,
  evenement_id uuid references public.assos_evenements (id) on delete set null,
  campus text not null check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  objet text not null check (char_length(objet) between 2 and 120),
  debut timestamptz not null,
  fin timestamptz not null,
  personnes integer check (personnes between 1 and 20000),
  -- materiel : [{"id": 1, "n": 2}] ; evenement : lieu, alcool, exterieurs, securite, responsable, telephone
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) < 6000),
  statut text not null default 'attente' check (statut in ('attente', 'accordee', 'refusee', 'annulee', 'rendue')),
  reponse text not null default '' check (char_length(reponse) <= 600),
  repondu_par text not null default '',
  repondu_le timestamptz,
  demandeur uuid references auth.users (id) on delete set null,
  demandeur_nom text not null default '',
  cree_le timestamptz not null default now(),
  check (fin > debut)
);
create index if not exists assos_demarches_asso on public.assos_demarches (asso_id, debut desc);
create index if not exists assos_demarches_campus on public.assos_demarches (type, campus, debut);
comment on table public.assos_demarches is 'Demandes des assos à l''école : prêt de matériel et déclaration d''évènement.';
alter table public.assos_demarches enable row level security;
revoke all on public.assos_demarches from anon, authenticated;
grant select on public.assos_demarches to authenticated;
drop policy if exists "equipe lit ses demarches" on public.assos_demarches;
create policy "equipe lit ses demarches" on public.assos_demarches for select to authenticated using ((select public.est_membre_asso(asso_id)));

-- Campus où une personne de l'école s'occupe de chaque outil : l'asso ne voit que ce qui a quelqu'un au bout.
create or replace function public.demarches_ouvertes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is null then '{}'::jsonb else jsonb_build_object(
    'materiel', (select coalesce(jsonb_agg(c), '[]'::jsonb) from unnest(array['cachan', 'troyes', 'dijon', 'orleans', 'aix']) c
      where exists (select 1 from public.admin_outils o where o.outil = 'materiel' and o.campus in ('', c)) and exists (select 1 from public.materiels m where m.campus = c and m.quantite > 0)),
    'evenement', (select coalesce(jsonb_agg(c), '[]'::jsonb) from unnest(array['cachan', 'troyes', 'dijon', 'orleans', 'aix']) c
      where exists (select 1 from public.admin_outils o where o.outil = 'evenements' and o.campus in ('', c)))) end;
$$;
revoke all on function public.demarches_ouvertes() from public, anon;
grant execute on function public.demarches_ouvertes() to authenticated;

-- Ce qui reste libre entre deux dates (interne : la demande p_sauf n'est pas comptée).
create or replace function public.materiel_libre(p_materiel bigint, p_debut timestamptz, p_fin timestamptz, p_sauf bigint) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, m.quantite - coalesce((
    select sum((l ->> 'n')::integer)::integer from public.assos_demarches d, jsonb_array_elements(d.details -> 'lignes') l
    where d.type = 'materiel' and d.statut = 'accordee' and d.id <> coalesce(p_sauf, 0) and d.debut < p_fin and d.fin > p_debut
      and (l ->> 'id')::bigint = m.id), 0))
  from public.materiels m where m.id = p_materiel;
$$;
revoke all on function public.materiel_libre(bigint, timestamptz, timestamptz, bigint) from public, anon, authenticated;

create or replace function public.materiel_dispo(p_campus text, p_debut timestamptz, p_fin timestamptz)
returns table (id bigint, nom text, quantite integer, libre integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.assos_membres m where m.membre_id = (select auth.uid())) and cardinality(public.admin_outil_campus('materiel')) = 0 then
    raise exception 'acces reserve' using errcode = '42501';
  end if;
  return query select m.id, m.nom, m.quantite, case when p_debut is null or p_fin is null then m.quantite else public.materiel_libre(m.id, p_debut, p_fin, 0) end
    from public.materiels m where m.campus = p_campus and m.quantite > 0 order by m.nom;
end $$;
revoke all on function public.materiel_dispo(text, timestamptz, timestamptz) from public, anon;
grant execute on function public.materiel_dispo(text, timestamptz, timestamptz) to authenticated;

-- L'asso envoie sa demande. Les détails sont recopiés champ par champ : rien d'inattendu n'entre.
create or replace function public.demarche_envoyer(p_type text, p_asso text, p_evenement uuid, p_campus text, p_objet text,
  p_debut timestamptz, p_fin timestamptz, p_personnes integer, p_details jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare moi uuid := (select auth.uid()); v_det jsonb; v_nom text; v_id bigint; v_evt uuid := null;
begin
  if not public.est_membre_asso(p_asso) then raise exception 'refuse' using errcode = '42501'; end if;
  if p_type not in ('materiel', 'evenement') then raise exception 'type' using errcode = '22023'; end if;
  if not coalesce(public.demarches_ouvertes() -> p_type, '[]'::jsonb) ? p_campus then return 'ferme'; end if;
  if p_debut is null or p_fin is null or p_debut < now() or p_fin <= p_debut or p_debut > now() + interval '400 days' then return 'date'; end if;
  if (select count(*) from public.assos_demarches d where d.asso_id = p_asso and d.cree_le > now() - interval '1 day') >= 10 then return 'limite'; end if;
  if p_type = 'materiel' then
    select jsonb_build_object('lignes', jsonb_agg(jsonb_build_object('id', m.id, 'nom', m.nom, 'n', least(x.n, m.quantite)) order by m.nom)) into v_det
      from (select (l ->> 'id')::bigint as id, max((l ->> 'n')::integer) as n from jsonb_array_elements(coalesce(p_details -> 'lignes', '[]'::jsonb)) l group by 1) x
      join public.materiels m on m.id = x.id and m.campus = p_campus where x.n > 0;
    if v_det is null or jsonb_typeof(v_det -> 'lignes') <> 'array' then return 'vide'; end if;
  else
    v_det := jsonb_build_object(
      'lieu', left(btrim(coalesce(p_details ->> 'lieu', '')), 120),
      'alcool', coalesce((p_details ->> 'alcool')::boolean, false),
      'exterieurs', coalesce((p_details ->> 'exterieurs')::boolean, false),
      'securite', left(btrim(coalesce(p_details ->> 'securite', '')), 600),
      'responsable', left(btrim(coalesce(p_details ->> 'responsable', '')), 80),
      'telephone', left(regexp_replace(coalesce(p_details ->> 'telephone', ''), '[^0-9+ .]', '', 'g'), 20));
    if v_det ->> 'lieu' = '' or v_det ->> 'responsable' = '' or v_det ->> 'telephone' = '' or p_personnes is null then return 'vide'; end if;
  end if;
  select e.id into v_evt from public.assos_evenements e where e.id = p_evenement and e.asso_id = p_asso;
  select btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')) into v_nom from public.etudiants e where e.id = moi;
  insert into public.assos_demarches (type, asso_id, evenement_id, campus, objet, debut, fin, personnes, details, demandeur, demandeur_nom)
    values (p_type, p_asso, v_evt, p_campus, left(btrim(p_objet), 120), p_debut, p_fin, p_personnes, v_det, moi, coalesce(v_nom, '')) returning id into v_id;
  if not public.est_demo_id(moi) then perform public.appeler_admin('demarche', v_id::text); end if;
  return 'ok';
end $$;
revoke all on function public.demarche_envoyer(text, text, uuid, text, text, timestamptz, timestamptz, integer, jsonb) from public, anon;
grant execute on function public.demarche_envoyer(text, text, uuid, text, text, timestamptz, timestamptz, integer, jsonb) to authenticated;

create or replace function public.demarche_annuler(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.assos_demarches d set statut = 'annulee' where d.id = p_id and d.statut in ('attente', 'accordee', 'refusee') and public.est_membre_asso(d.asso_id);
  return found;
end $$;
revoke all on function public.demarche_annuler(bigint) from public, anon;
grant execute on function public.demarche_annuler(bigint) to authenticated;

-- Côté école. p_outil : materiel ou evenements. Pour le matériel, chaque ligne dit ce qui reste libre sur ces dates.
create or replace function public.admin_demarches_liste(p_outil text, p_passees boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c text[]; v_type text := case p_outil when 'materiel' then 'materiel' when 'evenements' then 'evenement' end;
begin
  if v_type is null then raise exception 'outil' using errcode = '22023'; end if;
  c := public.admin_outil_exiger(p_outil);
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'asso', coalesce(a.nom, d.asso_id), 'campus', d.campus, 'objet', d.objet, 'debut', d.debut, 'fin', d.fin,
      'personnes', d.personnes, 'statut', d.statut, 'reponse', d.reponse, 'repondu_par', d.repondu_par, 'repondu_le', d.repondu_le, 'demandeur', d.demandeur_nom,
      'evenement', coalesce(e.titre, ''), 'cree_le', d.cree_le,
      'details', case when v_type = 'materiel' then jsonb_build_object('lignes', (select jsonb_agg(l || jsonb_build_object('libre', public.materiel_libre((l ->> 'id')::bigint, d.debut, d.fin, d.id))) from jsonb_array_elements(d.details -> 'lignes') l))
        else d.details end) order by d.debut)
    from (select * from public.assos_demarches x where x.type = v_type and x.campus = any (c)
            and (p_passees or x.fin >= now() - interval '1 day' or (x.type = 'materiel' and x.statut = 'accordee')) order by x.debut desc limit 500) d
    left join public.assos a on a.id = d.asso_id left join public.assos_evenements e on e.id = d.evenement_id), '[]'::jsonb);
end $$;
revoke all on function public.admin_demarches_liste(text, boolean) from public, anon;
grant execute on function public.admin_demarches_liste(text, boolean) to authenticated;

-- Renvoie 'ok', 'mot' (refus sans explication), 'stock' (plus assez de matériel), 'annulee' ou 'passee'.
create or replace function public.admin_demarche_repondre(p_id bigint, p_statut text, p_reponse text) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.assos_demarches%rowtype; v_nom text;
begin
  select * into d from public.assos_demarches where id = p_id for update;
  if not found or not (d.campus = any (public.admin_outil_campus(case d.type when 'materiel' then 'materiel' else 'evenements' end))) then
    raise exception 'acces reserve' using errcode = '42501';
  end if;
  if p_statut not in ('accordee', 'refusee', 'rendue') or (p_statut = 'rendue' and (d.type <> 'materiel' or d.statut <> 'accordee')) then raise exception 'statut' using errcode = '22023'; end if;
  if d.statut = 'annulee' then return 'annulee'; end if;
  if p_statut <> 'rendue' and d.fin < now() then return 'passee'; end if;
  if p_statut = 'refusee' and btrim(coalesce(p_reponse, '')) = '' then return 'mot'; end if;
  if p_statut = 'accordee' and d.type = 'materiel' then
    -- Deux accords au même moment ne peuvent pas prêter deux fois le même objet.
    perform 1 from public.materiels m where m.campus = d.campus order by m.id for update;
    if exists (select 1 from jsonb_array_elements(d.details -> 'lignes') l
      where (l ->> 'n')::integer > coalesce(public.materiel_libre((l ->> 'id')::bigint, d.debut, d.fin, d.id), 0)) then return 'stock'; end if;
  end if;
  select nullif(btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')), '') into v_nom from public.etudiants e where e.id = (select auth.uid());
  if v_nom is null then select split_part(u.email::text, '@', 1) into v_nom from auth.users u where u.id = (select auth.uid()); end if;
  update public.assos_demarches set statut = p_statut,
      reponse = case when p_statut = 'rendue' then reponse else left(btrim(coalesce(p_reponse, '')), 600) end,
      repondu_par = left(coalesce(v_nom, ''), 80), repondu_le = now() where id = p_id;
  if p_statut <> 'rendue' and d.statut is distinct from p_statut then perform public.appeler_admin('demarche_reponse', p_id::text); end if;
  return 'ok';
end $$;
revoke all on function public.admin_demarche_repondre(bigint, text, text) from public, anon;
grant execute on function public.admin_demarche_repondre(bigint, text, text) to authenticated;

-- Le stock de l'école : une quantité à 0 retire l'objet de la liste des assos.
create or replace function public.admin_materiel_liste()
returns table (id bigint, campus text, nom text, quantite integer, sorti integer)
language plpgsql stable security definer set search_path = '' as $$
declare c text[] := public.admin_outil_exiger('materiel');
begin
  return query select m.id, m.campus, m.nom, m.quantite, m.quantite - public.materiel_libre(m.id, now(), now() + interval '1 minute', 0)
    from public.materiels m where m.campus = any (c) and m.quantite > 0 order by m.campus, m.nom;
end $$;
revoke all on function public.admin_materiel_liste() from public, anon;
grant execute on function public.admin_materiel_liste() to authenticated;

create or replace function public.admin_materiel_regler(p_campus text, p_nom text, p_quantite integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_campus is null or not (p_campus = any (public.admin_outil_exiger('materiel'))) then raise exception 'acces reserve' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_nom, ''))) not between 2 and 80 or p_quantite is null or p_quantite not between 0 and 9999 then return 'valeur'; end if;
  insert into public.materiels (campus, nom, quantite) values (p_campus, btrim(p_nom), p_quantite)
    on conflict (campus, lower(nom)) do update set quantite = excluded.quantite, nom = excluded.nom;
  return 'ok';
end $$;
revoke all on function public.admin_materiel_regler(text, text, integer) from public, anon;
grant execute on function public.admin_materiel_regler(text, text, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Dossiers des assos : l'existence et la date des documents, jamais les fichiers
-- ---------------------------------------------------------------------
create table if not exists public.admin_relances (
  id bigint generated always as identity primary key,
  asso_id text not null references public.assos (id) on delete cascade,
  par uuid references auth.users (id) on delete set null,
  manque text not null default '',
  cree_le timestamptz not null default now()
);
alter table public.admin_relances enable row level security;
revoke all on public.admin_relances from anon, authenticated;

create or replace function public.admin_dossiers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c text[] := public.admin_outil_exiger('dossiers');
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nom', a.nom, 'campus', a.campus,
      'statuts', (select max(coalesce(d.date_doc, d.cree_le::date)) from public.assos_documents d where d.asso_id = a.id and d.categorie = 'statuts'),
      'ag', (select max(coalesce(d.date_doc, d.cree_le::date)) from public.assos_documents d where d.asso_id = a.id and d.categorie = 'ag'),
      'assurance', (select max(coalesce(d.date_doc, d.cree_le::date)) from public.assos_documents d where d.asso_id = a.id and d.categorie = 'assurance'),
      'bureau', (select count(*) from public.assos_membres m where m.asso_id = a.id and m.admin),
      'bureau_le', (select max(m.cree_le)::date from public.assos_membres m where m.asso_id = a.id and m.admin),
      'relance', (select max(r.cree_le) from public.admin_relances r where r.asso_id = a.id)) order by lower(a.nom))
    from public.assos a where a.active and a.id not like 'demo-apple-%' and (a.campus = any (c) or a.campus = 'tous')), '[]'::jsonb);
end $$;
revoke all on function public.admin_dossiers() from public, anon;
grant execute on function public.admin_dossiers() to authenticated;

-- Demander à l'asso ce qui manque : ses responsables sont prévenus, au plus une fois par semaine.
create or replace function public.admin_dossier_relancer(p_asso text, p_manque text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare c text[] := public.admin_outil_exiger('dossiers'); v_id bigint; v_m text[];
begin
  if not exists (select 1 from public.assos a where a.id = p_asso and a.active and a.id not like 'demo-apple-%' and (a.campus = any (c) or a.campus = 'tous')) then raise exception 'acces reserve' using errcode = '42501'; end if;
  select array_agg(x order by x) into v_m from unnest(p_manque) x where x in ('statuts', 'ag', 'assurance');
  if v_m is null then return 'rien'; end if;
  if not exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.admin) then return 'personne'; end if;
  if exists (select 1 from public.admin_relances r where r.asso_id = p_asso and r.cree_le > now() - interval '7 days') then return 'deja'; end if;
  insert into public.admin_relances (asso_id, par, manque) values (p_asso, (select auth.uid()), array_to_string(v_m, ',')) returning id into v_id;
  perform public.appeler_admin('relance', v_id::text);
  return 'ok';
end $$;
revoke all on function public.admin_dossier_relancer(text, text[]) from public, anon;
grant execute on function public.admin_dossier_relancer(text, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Tableau des stages : totaux des retours publiés. Durée, note et gratification à partir de 3 retours,
--    pour qu'on ne puisse reconnaître personne (les retours sont anonymes par défaut).
-- ---------------------------------------------------------------------
create or replace function public.admin_stages(p_annee integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_outil_exiger('stages');
  return (
    with r as (select * from public.retours_stage s where s.statut = 'publie' and not public.est_demo_id(s.etudiant_id) and s.type_stage <> 'emploi' and (p_annee is null or s.annee = p_annee)),
    g as (select 'entreprise' as par, min(btrim(entreprise_nom)) as nom, count(*) as n, avg(duree_mois) as duree, avg(note) as note, avg(recommande::integer) as reco,
            count(gratification) as ng, percentile_cont(0.5) within group (order by gratification) as grat from r group by lower(btrim(entreprise_nom))
          union all select 'type', type_stage, count(*), avg(duree_mois), avg(note), avg(recommande::integer), count(gratification), percentile_cont(0.5) within group (order by gratification) from r group by type_stage
          union all select 'annee', annee::text, count(*), avg(duree_mois), avg(note), avg(recommande::integer), count(gratification), percentile_cont(0.5) within group (order by gratification) from r group by annee
          union all select 'total', '', count(*), avg(duree_mois), avg(note), avg(recommande::integer), count(gratification), percentile_cont(0.5) within group (order by gratification) from r)
    select jsonb_build_object(
      'annees', (select coalesce(jsonb_agg(distinct s.annee), '[]'::jsonb) from public.retours_stage s where s.statut = 'publie' and not public.est_demo_id(s.etudiant_id)),
      'lignes', coalesce(jsonb_agg(jsonb_build_object('par', g.par, 'nom', g.nom, 'n', g.n,
        'duree', case when g.n >= 3 then round(g.duree::numeric, 1) end, 'note', case when g.n >= 3 then round(g.note::numeric, 1) end,
        'reco', case when g.n >= 3 then round(100 * g.reco::numeric) end, 'grat', case when g.ng >= 3 then round(g.grat::numeric) end) order by g.n desc, g.nom), '[]'::jsonb))
    from g);
end $$;
revoke all on function public.admin_stages(integer) from public, anon;
grant execute on function public.admin_stages(integer) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Annonces officielles
-- ---------------------------------------------------------------------
alter table public.etudiants add column if not exists campus text not null default '';
alter table public.etudiants drop constraint if exists etudiants_campus_ok;
alter table public.etudiants add constraint etudiants_campus_ok check (campus in ('', 'cachan', 'troyes', 'dijon', 'orleans', 'aix'));
alter table public.notifs_reglages add column if not exists ecole boolean not null default true;

create or replace function public.mon_campus_regler(p_campus text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_campus, '') not in ('', 'cachan', 'troyes', 'dijon', 'orleans', 'aix') then return false; end if;
  update public.etudiants set campus = coalesce(p_campus, '') where id = (select auth.uid());
  return found;
end $$;
revoke all on function public.mon_campus_regler(text) from public, anon;
grant execute on function public.mon_campus_regler(text) to authenticated;

create table if not exists public.annonces (
  id bigint generated always as identity primary key,
  titre text not null check (char_length(btrim(titre)) between 3 and 90),
  corps text not null check (char_length(btrim(corps)) between 3 and 1500),
  lien text not null default '' check (lien = '' or (lien ~ '^https://[^\s<>"]+$' and char_length(lien) <= 400)),
  campus text not null default '' check (campus in ('', 'cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  annees text[] not null default '{}',
  auteur uuid references auth.users (id) on delete set null,
  auteur_nom text not null default '',
  eleves integer not null default 0,
  retiree boolean not null default false,
  cree_le timestamptz not null default now()
);
comment on table public.annonces is 'Annonces officielles de l''école, envoyées en notification à un campus ('''' = tous) et à des années d''études (vide = toutes).';
alter table public.annonces enable row level security;
revoke all on public.annonces from anon, authenticated;

-- Élèves à l'adresse d'école confirmée qui correspondent (interne, et lu par la fonction admin-avis).
create or replace function public.annonce_cible(p_campus text, p_annees text[])
returns table (id uuid)
language sql stable security definer set search_path = '' as $$
  select e.id from public.etudiants e join auth.users u on u.id = e.id
  where (coalesce(p_campus, '') = '' or e.campus = p_campus)
    and (coalesce(cardinality(p_annees), 0) = 0 or e.annee = any (p_annees))
    and not public.est_demo_id(e.id)
    and (exists (select 1 from public.ecole_verifications v where v.etudiant_id = e.id and v.confirme_le is not null)
         or (u.email_confirmed_at is not null and public.domaine_ecole_ok(lower(u.email::text))))
    and not exists (select 1 from public.comptes_bloques b where lower(u.email) = b.motif or (left(b.motif, 1) = '@' and lower(u.email) like '%' || b.motif));
$$;
revoke all on function public.annonce_cible(text, text[]) from public, anon, authenticated;
grant execute on function public.annonce_cible(text, text[]) to service_role;

create or replace function public.admin_annonce_portee(p_campus text, p_annees text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c text[] := public.admin_outil_exiger('annonces');
begin
  if coalesce(p_campus, '') = '' and cardinality(c) < 5 or coalesce(p_campus, '') <> '' and not (p_campus = any (c)) then raise exception 'acces reserve' using errcode = '42501'; end if;
  return jsonb_build_object(
    'eleves', (select count(*) from public.annonce_cible(p_campus, p_annees)),
    'telephones', (select count(distinct n.etudiant_id) from public.notifs_abonnements n join public.annonce_cible(p_campus, p_annees) x on x.id = n.etudiant_id),
    'sans_campus', case when coalesce(p_campus, '') = '' then 0 else (select count(*) from public.annonce_cible('', p_annees) x join public.etudiants e on e.id = x.id where e.campus = '') end);
end $$;
revoke all on function public.admin_annonce_portee(text, text[]) from public, anon;
grant execute on function public.admin_annonce_portee(text, text[]) to authenticated;

create or replace function public.admin_annonce_envoyer(p_titre text, p_corps text, p_lien text, p_campus text, p_annees text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_nom text; v_id bigint; moi uuid := (select auth.uid());
begin
  v_n := (public.admin_annonce_portee(p_campus, p_annees) ->> 'eleves')::integer; -- vérifie aussi le droit et le campus
  if char_length(btrim(coalesce(p_titre, ''))) not between 3 and 90 or char_length(btrim(coalesce(p_corps, ''))) not between 3 and 1500 then return 'texte'; end if;
  if coalesce(btrim(p_lien), '') <> '' and btrim(p_lien) !~ '^https://[^\s<>"]+$' then return 'lien'; end if;
  if (select count(*) from public.annonces a where a.auteur = moi and a.cree_le > now() - interval '1 day') >= 5 then return 'limite'; end if;
  select nullif(btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')), '') into v_nom from public.etudiants e where e.id = moi;
  insert into public.annonces (titre, corps, lien, campus, annees, auteur, auteur_nom, eleves)
    values (btrim(p_titre), btrim(p_corps), coalesce(btrim(p_lien), ''), coalesce(p_campus, ''), coalesce(p_annees, '{}'), moi, coalesce(v_nom, ''), v_n) returning id into v_id;
  perform public.appeler_admin('annonce', v_id::text);
  return 'ok';
end $$;
revoke all on function public.admin_annonce_envoyer(text, text, text, text, text[]) from public, anon;
grant execute on function public.admin_annonce_envoyer(text, text, text, text, text[]) to authenticated;

create or replace function public.admin_annonces_liste()
returns table (id bigint, titre text, corps text, lien text, campus text, annees text[], auteur text, eleves integer, retiree boolean, cree_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare c text[] := public.admin_outil_exiger('annonces');
begin
  return query select a.id, a.titre, a.corps, a.lien, a.campus, a.annees, a.auteur_nom, a.eleves, a.retiree, a.cree_le
    from public.annonces a where a.campus = '' or a.campus = any (c) order by a.cree_le desc limit 100;
end $$;
revoke all on function public.admin_annonces_liste() from public, anon;
grant execute on function public.admin_annonces_liste() to authenticated;

create or replace function public.admin_annonce_retirer(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c text[] := public.admin_outil_exiger('annonces');
begin
  update public.annonces a set retiree = true where a.id = p_id and (a.campus = any (c) or (a.campus = '' and cardinality(c) = 5));
  return found;
end $$;
revoke all on function public.admin_annonce_retirer(bigint) from public, anon;
grant execute on function public.admin_annonce_retirer(bigint) to authenticated;

-- Côté élève (page /annonces/) : les annonces qui le concernent, 90 jours. Campus inconnu = il voit celles de tous les campus.
create or replace function public.annonces_mes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_campus text; v_annee text;
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves' using errcode = '42501'; end if;
  select e.campus, e.annee into v_campus, v_annee from public.etudiants e where e.id = (select auth.uid());
  return jsonb_build_object('campus', coalesce(v_campus, ''),
    'notifs', coalesce((select n.ecole from public.notifs_reglages n where n.etudiant_id = (select auth.uid())), true),
    'annonces', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'titre', a.titre, 'corps', a.corps, 'lien', a.lien, 'campus', a.campus, 'annees', a.annees, 'auteur', a.auteur_nom, 'cree_le', a.cree_le) order by a.cree_le desc)
      from public.annonces a where not a.retiree and a.cree_le > now() - interval '90 days'
        and (a.campus = '' or coalesce(v_campus, '') in ('', a.campus)) and (cardinality(a.annees) = 0 or v_annee = any (a.annees))), '[]'::jsonb));
end $$;
revoke all on function public.annonces_mes() from public, anon;
grant execute on function public.annonces_mes() to authenticated;

create or replace function public.annonces_notifs_regler(p_oui boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifs_reglages (etudiant_id, ecole) select (select auth.uid()), coalesce(p_oui, true) where (select auth.uid()) is not null
    on conflict (etudiant_id) do update set ecole = excluded.ecole;
$$;
revoke all on function public.annonces_notifs_regler(boolean) from public, anon;
grant execute on function public.annonces_notifs_regler(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Page d'arrivée : mes outils, et ce qui m'attend dans chacun
-- ---------------------------------------------------------------------
create or replace function public.admin_mes_outils() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_role text := (select role from public.admin_roles where user_id = (select auth.uid())); o jsonb := '{}'::jsonb; k text; c text[];
begin
  foreach k in array array['salles', 'materiel', 'evenements', 'dossiers', 'stages', 'annonces'] loop
    c := public.admin_outil_campus(k);
    if cardinality(c) > 0 then
      o := o || jsonb_build_object(k, jsonb_build_object('campus', to_jsonb(c), 'attente', case k
        when 'salles' then (select count(*) from public.assos_salles s where s.statut = 'attente' and s.date_salle >= current_date and s.campus = any (c))
        when 'materiel' then (select count(*) from public.assos_demarches d where d.type = 'materiel' and d.statut = 'attente' and d.fin > now() and d.campus = any (c))
        when 'evenements' then (select count(*) from public.assos_demarches d where d.type = 'evenement' and d.statut = 'attente' and d.fin > now() and d.campus = any (c))
        else 0 end));
    end if;
  end loop;
  if v_role is not null then o := o || jsonb_build_object('classements', jsonb_build_object('role', v_role, 'attente', 0)); end if;
  if v_role = 'admin' then
    o := o || jsonb_build_object('questions', jsonb_build_object('attente', 0),
      'acces', jsonb_build_object('attente', (select count(*) from public.admin_demandes d where d.statut = 'attente')));
  end if;
  return jsonb_build_object('role', v_role, 'outils', o,
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('outil', d.outil, 'campus', d.campus)) from public.admin_demandes d where d.user_id = (select auth.uid()) and d.statut = 'attente'), '[]'::jsonb));
end $$;
revoke all on function public.admin_mes_outils() from public, anon;
grant execute on function public.admin_mes_outils() to authenticated;
