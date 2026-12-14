-- 25. Billetterie des assos (Timo, 14 déc. 2026)
-- Gratuit : l'asso indique un nombre de places, l'élève prend sa place dans l'appli et reçoit un billet (QR code),
-- l'asso le scanne à l'entrée. Payant : l'asso colle le lien de sa billetterie HelloAsso dans « lien » (l'argent va
-- directement à l'asso, Impact ne touche à rien) ; « prix » sert seulement à l'affichage.
-- À coller dans Supabase > SQL Editor. Peut être relancé sans risque.

-- 1. Places et prix sur les évènements d'assos
alter table public.assos_evenements add column if not exists places integer check (places is null or places between 1 and 5000);
alter table public.assos_evenements add column if not exists prix numeric(7, 2) check (prix is null or (prix >= 0 and prix <= 1000));
comment on column public.assos_evenements.places is 'Billets gratuits avec QR code dans l''appli. Vide = pas de billetterie Impact.';
comment on column public.assos_evenements.prix is 'Prix affiché (billetterie payante via le lien HelloAsso). Vide = gratuit.';
grant insert (asso_id, titre, debut, fin, lieu, lien, description, places, prix) on public.assos_evenements to authenticated;
grant update (titre, debut, fin, lieu, lien, description, statut, places, prix) on public.assos_evenements to authenticated;

-- 2. Les billets
create table if not exists public.assos_billets (
  id uuid primary key default gen_random_uuid(),
  evenement_id uuid not null references public.assos_evenements (id) on delete cascade,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  cree_le timestamptz not null default now(),
  scanne_le timestamptz,
  unique (evenement_id, etudiant_id)
);
comment on table public.assos_billets is 'Billets gratuits des évènements d''assos. Créés seulement par billet_prendre(), scannés par billet_scanner().';
create index if not exists assos_billets_etudiant_idx on public.assos_billets (etudiant_id);
alter table public.assos_billets enable row level security;
revoke all on public.assos_billets from anon, authenticated;
grant select, delete on public.assos_billets to authenticated;
drop policy if exists "eleve voit ses billets" on public.assos_billets;
create policy "eleve voit ses billets" on public.assos_billets for select to authenticated
  using (etudiant_id = (select auth.uid()));
-- Rendre sa place : avant le début de l'évènement, et seulement si le billet n'a pas été scanné.
drop policy if exists "eleve rend sa place" on public.assos_billets;
create policy "eleve rend sa place" on public.assos_billets for delete to authenticated
  using (etudiant_id = (select auth.uid()) and scanne_le is null);

-- 3. Places prises (public : affiche « plus que 8 places »)
create or replace function public.billets_places(p_ids uuid[])
returns table (evenement_id uuid, places integer, pris integer, mien boolean)
language sql security definer stable set search_path = '' as $$
  select e.id, e.places,
         (select count(*)::int from public.assos_billets b where b.evenement_id = e.id),
         exists (select 1 from public.assos_billets b where b.evenement_id = e.id and b.etudiant_id = (select auth.uid()))
  from public.assos_evenements e
  where e.id = any (p_ids[1:200]) and e.places is not null and e.statut = 'publie';
$$;
revoke all on function public.billets_places(uuid[]) from public;
grant execute on function public.billets_places(uuid[]) to anon, authenticated;

-- 4. Prendre sa place (verrou sur l'évènement : jamais plus de billets que de places)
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

-- 5. Scanner à l'entrée (équipe de l'asso) : ok, deja (déjà scanné), autre (billet d'un autre évènement), inconnu
create or replace function public.billet_scanner(p_evt uuid, p_code text)
returns table (etat text, prenom text, nom text, scanne_le timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_asso text;
  v_code text := regexp_replace(lower(left(coalesce(p_code, ''), 80)), '[^0-9a-f]', '', 'g');
  b public.assos_billets%rowtype;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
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

-- 6. Liste des inscrits (équipe de l'asso) : prénom, initiale du nom, entré ou non
create or replace function public.asso_billets(p_evt uuid)
returns table (prenom text, nom text, cree_le timestamptz, scanne_le timestamptz)
language plpgsql security definer stable set search_path = '' as $$
declare v_asso text;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return query
    select coalesce(et.prenom, ''), left(coalesce(et.nom, ''), 1), b.cree_le, b.scanne_le
    from public.assos_billets b left join public.etudiants et on et.id = b.etudiant_id
    where b.evenement_id = p_evt
    order by b.scanne_le nulls first, et.prenom;
end $$;
revoke all on function public.asso_billets(uuid) from public, anon;
grant execute on function public.asso_billets(uuid) to authenticated;
