-- 56. Évènements inter-assos (Timo, 23 déc. 2026) : une asso organise, elle en invite d'autres, chacune accepte.
-- À coller dans Supabase > SQL Editor > Run. Peut être relancé sans risque. Le site actuel continue de marcher après ce script.
-- L'asso qui organise garde la main : elle seule modifie l'évènement, valide les inscriptions et reçoit l'argent des billets.
-- Une asso partenaire voit l'évènement sur sa page et peut scanner les billets à l'entrée.

create table if not exists public.assos_evenements_partenaires (
  evenement_id uuid not null references public.assos_evenements (id) on delete cascade,
  asso_id text not null references public.assos (id) on delete cascade,
  role text not null default '' check (char_length(role) <= 40),
  statut text not null default 'invite' check (statut in ('invite', 'accepte', 'refuse')),
  invite_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  repondu_le timestamptz,
  primary key (evenement_id, asso_id)
);
comment on table public.assos_evenements_partenaires is
  'Assos invitées sur l''évènement d''une autre asso. Écrit seulement par evenement_partenaires et partenaire_repondre.';
create index if not exists assos_evenements_partenaires_asso on public.assos_evenements_partenaires (asso_id, statut);
alter table public.assos_evenements_partenaires enable row level security;
revoke all on public.assos_evenements_partenaires from anon, authenticated;
grant select (evenement_id, asso_id, role, statut) on public.assos_evenements_partenaires to authenticated;

-- Ces fonctions lisent les tables sans repasser par leurs règles : les règles des deux tables peuvent s'appuyer dessus sans tourner en rond.
create or replace function public.est_equipe_partenaire(p_evt uuid, p_accepte boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assos_evenements_partenaires p
    join public.assos_membres m on m.asso_id = p.asso_id and m.membre_id = (select auth.uid())
    where p.evenement_id = p_evt and (p.statut = 'accepte' or (p.statut = 'invite' and not p_accepte)));
$$;
create or replace function public.est_adherent_partenaire(p_evt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assos_evenements_partenaires p
    where p.evenement_id = p_evt and p.statut = 'accepte' and public.est_adherent_asso(p.asso_id));
$$;
create or replace function public.est_equipe_organisatrice(p_evt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assos_evenements e where e.id = p_evt and public.est_membre_asso(e.asso_id));
$$;
revoke all on function public.est_equipe_partenaire(uuid, boolean), public.est_adherent_partenaire(uuid), public.est_equipe_organisatrice(uuid) from public, anon;
grant execute on function public.est_equipe_partenaire(uuid, boolean), public.est_adherent_partenaire(uuid), public.est_equipe_organisatrice(uuid) to authenticated;

-- Tous les élèves voient les assos qui ont accepté, sur les évènements qu'ils ont le droit de voir. Les invitations restent entre les deux bureaux.
drop policy if exists "partenaires visibles" on public.assos_evenements_partenaires;
create policy "partenaires visibles" on public.assos_evenements_partenaires for select to authenticated
  using (
    (statut = 'accepte' and exists (select 1 from public.assos_evenements e where e.id = evenement_id))
    or (select public.est_membre_asso(asso_id))
    or (select public.est_equipe_organisatrice(evenement_id)));

-- Évènement réservé aux membres : ceux des assos partenaires le voient aussi. L'équipe invitée le voit pour pouvoir répondre.
drop policy if exists "partenaire voit l'evenement" on public.assos_evenements;
create policy "partenaire voit l'evenement" on public.assos_evenements for select to authenticated
  using (
    (select public.est_equipe_partenaire(id, false))
    or (visibilite = 'membres' and statut in ('publie', 'annule') and fin > now() - interval '1 day'
        and (select public.est_eleve()) and (select public.est_adherent_partenaire(id))));

-- L'organisateur donne la liste complète des assos avec leur rôle : [{"id":"gourmet","role":"Banquet"}]. Celles qui n'y sont plus sont retirées.
create or replace function public.evenement_partenaires(p_evt uuid, p_assos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_asso text; v_statut text; v_fin timestamptz; x record;
begin
  select e.asso_id, e.statut, e.fin into v_asso, v_statut, v_fin from public.assos_evenements e where e.id = p_evt for update;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  if v_statut <> 'publie' or v_fin < now() then raise exception 'evenement clos' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_assos, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_assos, '[]'::jsonb)) > 8 then
    raise exception 'liste invalide' using errcode = '22023';
  end if;
  delete from public.assos_evenements_partenaires p
    where p.evenement_id = p_evt and p.asso_id not in (select coalesce(y ->> 'id', '') from jsonb_array_elements(coalesce(p_assos, '[]'::jsonb)) y);
  for x in
    select distinct on (a.id) a.id, left(btrim(regexp_replace(coalesce(y ->> 'role', ''), '\s+', ' ', 'g')), 40) as role
    from jsonb_array_elements(coalesce(p_assos, '[]'::jsonb)) y
    join public.assos a on a.id = y ->> 'id'
    where a.active and a.id <> v_asso and (a.id like 'demo-apple-%') = (v_asso like 'demo-apple-%')
  loop
    -- La même personne est dans les deux bureaux : pas besoin de se répondre à soi-même.
    insert into public.assos_evenements_partenaires as p (evenement_id, asso_id, role, statut, invite_par, repondu_le)
      values (p_evt, x.id, x.role, case when public.est_membre_asso(x.id) then 'accepte' else 'invite' end, (select auth.uid()),
              case when public.est_membre_asso(x.id) then now() end)
      on conflict (evenement_id, asso_id) do update set role = excluded.role where p.role is distinct from excluded.role;
  end loop;
end $$;
revoke all on function public.evenement_partenaires(uuid, jsonb) from public, anon;
grant execute on function public.evenement_partenaires(uuid, jsonb) to authenticated;

-- L'asso invitée accepte ou refuse. Elle peut aussi se retirer plus tard (p_ok = false).
create or replace function public.partenaire_repondre(p_evt uuid, p_asso text, p_ok boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not public.est_membre_asso(p_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  update public.assos_evenements_partenaires p
    set statut = case when p_ok then 'accepte' else 'refuse' end, repondu_le = now()
    from public.assos_evenements e
    where p.evenement_id = p_evt and p.asso_id = p_asso and e.id = p.evenement_id and e.statut = 'publie' and e.fin > now()
      and (p.statut = 'invite' or (p.statut = 'accepte' and not p_ok))
    returning p.statut into v;
  if v is null then raise exception 'introuvable' using errcode = '22023'; end if;
  return v;
end $$;
revoke all on function public.partenaire_repondre(uuid, text, boolean) from public, anon;
grant execute on function public.partenaire_repondre(uuid, text, boolean) to authenticated;

-- Notifications : au bureau invité, puis (quand il accepte) au bureau qui organise et aux abonnés de l'asso partenaire.
create or replace function public.assos_partenaire_notif() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'invite' and tg_op = 'INSERT' then
    perform public.appeler_notifs('partenaire_invite', new.evenement_id::text || ':' || new.asso_id);
  elsif new.statut = 'accepte' and (tg_op = 'INSERT' or old.statut <> 'accepte') then
    perform public.appeler_notifs('partenaire_ok', new.evenement_id::text || ':' || new.asso_id);
  end if;
  return new;
end $$;
revoke all on function public.assos_partenaire_notif() from public, anon, authenticated;
drop trigger if exists assos_partenaire_notif on public.assos_evenements_partenaires;
create trigger assos_partenaire_notif after insert or update of statut on public.assos_evenements_partenaires
  for each row execute function public.assos_partenaire_notif();

-- Scan des billets à l'entrée : l'équipe de l'asso qui organise, et celle des assos partenaires qui ont accepté.
create or replace function public.billet_scanner(p_evt uuid, p_code text)
returns table (etat text, prenom text, nom text, scanne_le timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_asso text;
  v_code text := regexp_replace(lower(left(coalesce(p_code, ''), 80)), '[^0-9a-f]', '', 'g');
  b public.assos_billets%rowtype;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not (public.est_membre_asso(v_asso) or public.est_equipe_partenaire(p_evt, true)) then
    raise exception 'interdit' using errcode = '42501';
  end if;
  -- QR : code complet (32 caractères). À la main : les 8 premiers caractères affichés sous le QR suffisent.
  if char_length(v_code) >= 32 then
    select * into b from public.assos_billets x where x.code = v_code;
  elsif char_length(v_code) >= 8 then
    select * into b from public.assos_billets x where x.evenement_id = p_evt and x.code like v_code || '%' limit 1;
  end if;
  if b.id is null then return query select 'inconnu'::text, ''::text, ''::text, null::timestamptz; return; end if;
  if b.evenement_id <> p_evt then return query select 'autre'::text, ''::text, ''::text, null::timestamptz; return; end if;
  if b.scanne_le is not null then
    return query select 'deja'::text, coalesce(et.prenom, ''), left(coalesce(et.nom, ''), 1), b.scanne_le
      from (select 1) u left join public.etudiants et on et.id = b.etudiant_id;
    return;
  end if;
  update public.assos_billets x set scanne_le = now() where x.id = b.id;
  return query select 'ok'::text, coalesce(et.prenom, ''), left(coalesce(et.nom, ''), 1), now()
    from (select 1) u left join public.etudiants et on et.id = b.etudiant_id;
end $$;
revoke all on function public.billet_scanner(uuid, text) from public, anon;
grant execute on function public.billet_scanner(uuid, text) to authenticated;

-- Liste des assos : les évènements où l'asso est partenaire comptent aussi dans « à venir ».
create or replace function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean, a_venir bigint, membres bigint, prochain timestamptz, recrute boolean)
language sql stable security definer set search_path = '' as $$
  with ev as (
    select e.asso_id, e.id, e.debut from public.assos_evenements e
      where e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'
    union
    select p.asso_id, e.id, e.debut from public.assos_evenements_partenaires p
      join public.assos_evenements e on e.id = p.evenement_id
      where p.statut = 'accepte' and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'
  )
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from ev where ev.asso_id = a.id),
    (select count(*) from public.assos_adherents h where h.asso_id = a.id and h.statut = 'valide')
      + (select count(*) from public.assos_membres m where m.asso_id = a.id),
    (select min(ev.debut) from ev where ev.asso_id = a.id),
    a.recrute
  from public.assos a
  where a.active and public.est_eleve() and (a.id like 'demo-apple-%') = (select public.est_demo())
  order by a.nom;
$$;
revoke all on function public.assos_liste() from public, anon;
grant execute on function public.assos_liste() to authenticated;

select 'SQL 56 en place' as resultat;
