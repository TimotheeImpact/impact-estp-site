-- 40. Billetterie payante par Impact avec Stripe (Timo, 22 déc. 2026). Suite du SQL 25 (billets gratuits) et de la PR 65 (HelloAsso).
-- Principe : chaque asso ouvre SON compte Stripe (Stripe Connect). L'élève paie par carte dans l'appli, l'argent arrive
-- directement sur le compte de l'asso ; Impact ne touche que ses frais de service. Impact n'encaisse jamais l'argent des billets.
-- HelloAsso reste possible : l'asso choisit, évènement par évènement (« paiement » vide = HelloAsso ou gratuit, 'impact' = carte dans l'appli).
-- Les paiements eux-mêmes passent par la fonction Supabase « paiements » (clé secrète Stripe), jamais par le navigateur.
-- À coller dans Supabase > SQL Editor > Run. Peut être relancé sans risque. Aucune donnée existante n'est modifiée.

-- 1. Le compte Stripe de chaque asso (écrit seulement par la fonction « paiements »)
create table if not exists public.assos_stripe (
  asso_id text primary key references public.assos (id) on delete cascade,
  compte text not null unique check (compte ~ '^acct_[A-Za-z0-9]{6,64}$'),
  pret boolean not null default false,          -- Stripe a validé le compte : l'asso peut encaisser
  maj_le timestamptz not null default now()
);
comment on table public.assos_stripe is 'Compte Stripe Connect de l''asso. Rempli par la fonction paiements (SQL 40).';
alter table public.assos_stripe enable row level security;
revoke all on public.assos_stripe from anon, authenticated;
grant select on public.assos_stripe to authenticated;
drop policy if exists "equipe voit le compte stripe" on public.assos_stripe;
create policy "equipe voit le compte stripe" on public.assos_stripe for select to authenticated
  using (public.est_membre_asso(asso_id));

-- 2. Mode de paiement de l'évènement
alter table public.assos_evenements add column if not exists paiement text;
alter table public.assos_evenements drop constraint if exists assos_evenements_paiement_ck;
alter table public.assos_evenements add constraint assos_evenements_paiement_ck
  check (paiement is null or (paiement = 'impact' and prix >= 1 and places is not null));
comment on column public.assos_evenements.paiement is 'impact = paiement par carte dans l''appli (Stripe, compte de l''asso). Vide = gratuit ou lien HelloAsso.';
grant insert (paiement) on public.assos_evenements to authenticated;
grant update (paiement) on public.assos_evenements to authenticated;

-- 3. Billets payés : montant et paiement Stripe
alter table public.assos_billets add column if not exists montant integer check (montant is null or montant > 0);   -- en centimes
alter table public.assos_billets add column if not exists stripe_paiement text unique;                             -- payment_intent
comment on column public.assos_billets.montant is 'Billet payé (centimes). Vide = billet gratuit.';
-- Un billet payé ne se « rend » pas dans l'appli : l'asso rembourse depuis Stripe, le billet disparaît alors tout seul.
drop policy if exists "eleve rend sa place" on public.assos_billets;
create policy "eleve rend sa place" on public.assos_billets for delete to authenticated
  using (etudiant_id = (select auth.uid()) and scanne_le is null and montant is null);

-- 4. Places en cours de paiement (gardées 35 min, le temps de payer)
create table if not exists public.assos_billets_attente (
  id uuid primary key default gen_random_uuid(),
  evenement_id uuid not null references public.assos_evenements (id) on delete cascade,
  etudiant_id uuid not null references auth.users (id) on delete cascade,
  montant integer not null check (montant > 0),
  session text unique,                                  -- Checkout Session Stripe
  expire_le timestamptz not null default now() + interval '35 minutes',
  cree_le timestamptz not null default now(),
  unique (evenement_id, etudiant_id)
);
comment on table public.assos_billets_attente is 'Place gardée pendant le paiement Stripe. Supprimée au paiement ou à l''expiration (SQL 40).';
alter table public.assos_billets_attente enable row level security;   -- aucune policy : seulement les fonctions
revoke all on public.assos_billets_attente from anon, authenticated;

-- 5. Places prises : billets + paiements en cours. Renvoie aussi le mode de paiement et le prix.
drop function if exists public.billets_places(uuid[]);
create function public.billets_places(p_ids uuid[])
returns table (evenement_id uuid, places integer, pris integer, mien boolean, paiement text, prix numeric)
language sql security definer stable set search_path = '' as $$
  select e.id, e.places,
         (select count(*)::int from public.assos_billets b where b.evenement_id = e.id)
           + (select count(*)::int from public.assos_billets_attente w where w.evenement_id = e.id and w.expire_le > now()),
         exists (select 1 from public.assos_billets b where b.evenement_id = e.id and b.etudiant_id = (select auth.uid())),
         case when e.paiement = 'impact' and exists (select 1 from public.assos_stripe s where s.asso_id = e.asso_id and s.pret) then 'impact' end,
         e.prix
  from public.assos_evenements e
  where e.id = any (p_ids[1:200]) and e.places is not null and e.statut = 'publie';
$$;
revoke all on function public.billets_places(uuid[]) from public;
grant execute on function public.billets_places(uuid[]) to anon, authenticated;

-- 6. Billet gratuit : refusé pour un évènement payant (sinon on pourrait contourner le paiement)
create or replace function public.billet_prendre(p_evt uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_places integer;
  v_paiement text;
  v_code text;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.places, e.paiement into v_places, v_paiement from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now()
    for update of e;
  if v_places is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  if v_paiement is not null then raise exception 'payant' using errcode = 'P0001'; end if;
  select b.code into v_code from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid());
  if v_code is not null then return v_code; end if;
  if (select count(*) from public.assos_billets b where b.evenement_id = p_evt)
     + (select count(*) from public.assos_billets_attente w where w.evenement_id = p_evt and w.expire_le > now()) >= v_places then
    raise exception 'complet' using errcode = 'P0001';
  end if;
  insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, (select auth.uid())) returning code into v_code;
  return v_code;
end $$;
revoke all on function public.billet_prendre(uuid) from public, anon;
grant execute on function public.billet_prendre(uuid) to authenticated;

-- 7. Réserver une place payante (appelé par la fonction « paiements » avec la session de l'élève)
--    Renvoie la réservation (une seule par élève et par évènement : on reprend celle en cours).
create or replace function public.billet_reserver(p_evt uuid)
returns table (reservation uuid, session text, montant integer, titre text, asso_nom text, compte text)
language plpgsql security definer set search_path = '' as $$
declare
  v_e record;
  v_moi uuid := (select auth.uid());
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.id, e.places, e.prix, e.titre, e.visibilite, e.asso_id, a.nom, s.compte into v_e
    from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    join public.assos_stripe s on s.asso_id = e.asso_id and s.pret
    where e.id = p_evt and e.statut = 'publie' and e.fin > now() and e.paiement = 'impact'
    for update of e;
  if v_e.id is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  if v_e.visibilite = 'membres' and not public.est_adherent_asso(v_e.asso_id) then
    raise exception 'membres' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = v_moi) then
    raise exception 'deja' using errcode = 'P0001';
  end if;
  delete from public.assos_billets_attente w where w.evenement_id = p_evt and w.etudiant_id = v_moi and w.expire_le <= now();
  if not exists (select 1 from public.assos_billets_attente w where w.evenement_id = p_evt and w.etudiant_id = v_moi) then
    if (select count(*) from public.assos_billets b where b.evenement_id = p_evt)
       + (select count(*) from public.assos_billets_attente w where w.evenement_id = p_evt and w.expire_le > now()) >= v_e.places then
      raise exception 'complet' using errcode = 'P0001';
    end if;
    insert into public.assos_billets_attente (evenement_id, etudiant_id, montant)
      values (p_evt, v_moi, round(v_e.prix * 100)::int);
  end if;
  return query
    select w.id, w.session, w.montant, v_e.titre::text, v_e.nom::text, v_e.compte::text
    from public.assos_billets_attente w where w.evenement_id = p_evt and w.etudiant_id = v_moi;
end $$;
revoke all on function public.billet_reserver(uuid) from public, anon;
grant execute on function public.billet_reserver(uuid) to authenticated;

-- 8. Paiement confirmé par Stripe (webhook, fonction « paiements » seulement) : la réservation devient un billet.
--    Sans réservation (expirée entre-temps), le billet est quand même créé : l'élève a payé.
create or replace function public.billet_paye(p_reservation uuid, p_evt uuid, p_etudiant uuid, p_montant integer, p_paiement text)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  select b.code into v_code from public.assos_billets b where b.stripe_paiement = p_paiement;
  if v_code is not null then return v_code; end if;
  insert into public.assos_billets (evenement_id, etudiant_id, montant, stripe_paiement)
    values (p_evt, p_etudiant, p_montant, p_paiement)
    on conflict (evenement_id, etudiant_id) do nothing
    returning code into v_code;
  delete from public.assos_billets_attente w where w.id = p_reservation;
  return v_code;   -- vide si l'élève avait déjà un billet : la fonction rembourse alors ce paiement en double
end $$;
revoke all on function public.billet_paye(uuid, uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.billet_paye(uuid, uuid, uuid, integer, text) to service_role;

-- 9. Liste des inscrits : on montre aussi si le billet est payé
drop function if exists public.asso_billets(uuid);
create function public.asso_billets(p_evt uuid)
returns table (prenom text, nom text, cree_le timestamptz, scanne_le timestamptz, montant integer)
language plpgsql security definer stable set search_path = '' as $$
declare v_asso text;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return query
    select coalesce(et.prenom, ''), left(coalesce(et.nom, ''), 1), b.cree_le, b.scanne_le, b.montant
    from public.assos_billets b left join public.etudiants et on et.id = b.etudiant_id
    where b.evenement_id = p_evt
    order by b.scanne_le nulls first, et.prenom;
end $$;
revoke all on function public.asso_billets(uuid) from public, anon;
grant execute on function public.asso_billets(uuid) to authenticated;
