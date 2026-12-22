-- SQL 43 : outils du bureau des assos (Timo, 22 déc 2026).
--   1. Tâches du bureau, par évènement, avec responsable et échéance (rappel la veille sur le téléphone)
--   2. Modèles d'évènement de l'asso (listes de tâches à réutiliser)
--   3. Sponsors, reliés à la trésorerie (encaissé = une ligne « sponsor » dans le livre de caisse)
--   4. Statistiques de venue (inscrits, venus, liste d'attente)
--   5. Liste d'attente automatique quand un évènement gratuit est complet
--   6. Passation en un clic
-- À coller dans Supabase > SQL Editor, en une fois. Se rejoue sans risque.

-- ---------- 1. Tâches ----------
create table if not exists public.assos_taches (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos(id) on delete cascade,
  evenement_id uuid references public.assos_evenements(id) on delete cascade,
  titre text not null check (char_length(titre) between 1 and 160),
  responsable uuid references auth.users(id) on delete set null,
  echeance date,
  fait boolean not null default false,
  ordre int not null default 0,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now()
);
create index if not exists assos_taches_asso on public.assos_taches (asso_id, evenement_id);
create index if not exists assos_taches_echeance on public.assos_taches (echeance) where not fait;
alter table public.assos_taches enable row level security;
revoke all on public.assos_taches from anon;
grant select, insert, update, delete on public.assos_taches to authenticated;
-- Le responsable est forcément un membre de l'asso (pas de notification à un inconnu).
create or replace function public.tache_responsable_ok(p_asso text, p_resp uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_resp is null or exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.membre_id = p_resp);
$$;
revoke all on function public.tache_responsable_ok(text, uuid) from public, anon;
grant execute on function public.tache_responsable_ok(text, uuid) to authenticated;
drop policy if exists "taches bureau lit" on public.assos_taches;
create policy "taches bureau lit" on public.assos_taches for select to authenticated using (public.est_membre_asso(asso_id));
drop policy if exists "taches bureau ajoute" on public.assos_taches;
create policy "taches bureau ajoute" on public.assos_taches for insert to authenticated
  with check (public.est_membre_asso(asso_id) and public.tache_responsable_ok(asso_id, responsable)
    and (evenement_id is null or exists (select 1 from public.assos_evenements e where e.id = evenement_id and e.asso_id = assos_taches.asso_id)));
drop policy if exists "taches bureau modifie" on public.assos_taches;
create policy "taches bureau modifie" on public.assos_taches for update to authenticated
  using (public.est_membre_asso(asso_id))
  with check (public.est_membre_asso(asso_id) and public.tache_responsable_ok(asso_id, responsable)
    and (evenement_id is null or exists (select 1 from public.assos_evenements e where e.id = evenement_id and e.asso_id = assos_taches.asso_id)));
drop policy if exists "taches bureau retire" on public.assos_taches;
create policy "taches bureau retire" on public.assos_taches for delete to authenticated using (public.est_membre_asso(asso_id));

-- ---------- 2. Modèles d'évènement ----------
-- taches = [{ "t": "Réserver la salle", "j": 30 }, …] (j = jours avant l'évènement)
create table if not exists public.assos_modeles (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 60),
  taches jsonb not null default '[]'::jsonb check (jsonb_typeof(taches) = 'array' and jsonb_array_length(taches) <= 60),
  cree_le timestamptz not null default now()
);
alter table public.assos_modeles enable row level security;
revoke all on public.assos_modeles from anon;
grant select, insert, update, delete on public.assos_modeles to authenticated;
drop policy if exists "modeles bureau" on public.assos_modeles;
create policy "modeles bureau" on public.assos_modeles for all to authenticated
  using (public.est_membre_asso(asso_id)) with check (public.est_membre_asso(asso_id));

-- ---------- 3. Sponsors ----------
create table if not exists public.assos_sponsors (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos(id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 100),
  contact text check (contact is null or char_length(contact) <= 160),
  montant int check (montant is null or (montant > 0 and montant <= 100000000)),
  statut text not null default 'piste' check (statut in ('piste', 'discussion', 'signe', 'paye', 'perdu')),
  contrepartie text check (contrepartie is null or char_length(contrepartie) <= 300),
  evenement_id uuid references public.assos_evenements(id) on delete set null,
  ligne_id uuid references public.tresor_lignes(id) on delete set null,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now()
);
create index if not exists assos_sponsors_asso on public.assos_sponsors (asso_id);
alter table public.assos_sponsors enable row level security;
revoke all on public.assos_sponsors from anon;
grant select, insert, update, delete on public.assos_sponsors to authenticated;
drop policy if exists "sponsors bureau lit" on public.assos_sponsors;
create policy "sponsors bureau lit" on public.assos_sponsors for select to authenticated using (public.est_membre_asso(asso_id));
-- Le bureau suit les sponsors ; « payé » passe seulement par sponsor_encaisser (trésorier), qui écrit dans les comptes.
drop policy if exists "sponsors bureau ajoute" on public.assos_sponsors;
create policy "sponsors bureau ajoute" on public.assos_sponsors for insert to authenticated
  with check (public.est_membre_asso(asso_id) and statut <> 'paye' and ligne_id is null);
drop policy if exists "sponsors bureau modifie" on public.assos_sponsors;
create policy "sponsors bureau modifie" on public.assos_sponsors for update to authenticated
  using (public.est_membre_asso(asso_id) and statut <> 'paye')
  with check (public.est_membre_asso(asso_id) and statut <> 'paye' and ligne_id is null);
drop policy if exists "sponsors tresorier retire" on public.assos_sponsors;
create policy "sponsors tresorier retire" on public.assos_sponsors for delete to authenticated using (public.est_tresorier_asso(asso_id));

create or replace function public.sponsor_encaisser(p_id uuid, p_libelle text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s record; v_ligne uuid;
begin
  select * into s from public.assos_sponsors where id = p_id for update;
  if s is null then raise exception 'introuvable'; end if;
  if not public.est_tresorier_asso(s.asso_id) then raise exception 'reserve au tresorier'; end if;
  if s.statut = 'paye' then return s.ligne_id; end if;
  if s.montant is null then raise exception 'montant'; end if;
  insert into public.tresor_lignes (asso_id, date_op, libelle, montant, categorie, evenement_id, cree_par)
    values (s.asso_id, (now() at time zone 'Europe/Paris')::date, left(coalesce(nullif(btrim(p_libelle), ''), s.nom), 160), s.montant, 'sponsor', s.evenement_id, auth.uid())
    returning id into v_ligne;
  update public.assos_sponsors set statut = 'paye', ligne_id = v_ligne where id = p_id;
  return v_ligne;
end $$;
revoke all on function public.sponsor_encaisser(uuid, text) from public, anon;
grant execute on function public.sponsor_encaisser(uuid, text) to authenticated;

-- Retour en arrière (erreur de saisie) : la ligne du livre de caisse est retirée avec.
create or replace function public.sponsor_annuler_encaissement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select * into s from public.assos_sponsors where id = p_id for update;
  if s is null or not public.est_tresorier_asso(s.asso_id) then raise exception 'reserve au tresorier'; end if;
  if s.ligne_id is not null then delete from public.tresor_lignes where id = s.ligne_id and asso_id = s.asso_id; end if;
  update public.assos_sponsors set statut = 'signe', ligne_id = null where id = p_id;
end $$;
revoke all on function public.sponsor_annuler_encaissement(uuid) from public, anon;
grant execute on function public.sponsor_annuler_encaissement(uuid) to authenticated;

-- ---------- 5. Liste d'attente (avant les stats, qui la comptent) ----------
create table if not exists public.assos_liste_attente (
  evenement_id uuid not null references public.assos_evenements(id) on delete cascade,
  etudiant_id uuid not null references auth.users(id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (evenement_id, etudiant_id)
);
alter table public.assos_liste_attente enable row level security;
revoke all on public.assos_liste_attente from anon, authenticated;
grant select, delete on public.assos_liste_attente to authenticated;
drop policy if exists "attente eleve voit" on public.assos_liste_attente;
create policy "attente eleve voit" on public.assos_liste_attente for select to authenticated using (etudiant_id = (select auth.uid()));
drop policy if exists "attente eleve quitte" on public.assos_liste_attente;
create policy "attente eleve quitte" on public.assos_liste_attente for delete to authenticated using (etudiant_id = (select auth.uid()));

create or replace function public.attente_rejoindre(p_evt uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_places int; v_paiement text; v_rang int;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.places, e.paiement into v_places, v_paiement from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now();
  if v_places is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  if v_paiement is not null then raise exception 'payant' using errcode = 'P0001'; end if;
  if exists (select 1 from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid())) then
    raise exception 'deja' using errcode = 'P0001';
  end if;
  insert into public.assos_liste_attente (evenement_id, etudiant_id) values (p_evt, (select auth.uid())) on conflict do nothing;
  select count(*)::int into v_rang from public.assos_liste_attente w
    where w.evenement_id = p_evt and w.cree_le <= (select x.cree_le from public.assos_liste_attente x where x.evenement_id = p_evt and x.etudiant_id = (select auth.uid()));
  -- Une place a pu se libérer entre-temps.
  perform public.attente_promouvoir(p_evt);
  return v_rang;
end $$;

-- Mon rang dans les listes d'attente (0 = pas dans la liste) et la longueur de chaque liste.
create or replace function public.attente_places(p_ids uuid[]) returns table(evenement_id uuid, rang int, total int)
language sql stable security definer set search_path = '' as $$
  select e.id,
    coalesce((select count(*)::int from public.assos_liste_attente w
      where w.evenement_id = e.id and w.cree_le <= (select x.cree_le from public.assos_liste_attente x where x.evenement_id = e.id and x.etudiant_id = (select auth.uid())))
      , 0),
    (select count(*)::int from public.assos_liste_attente w where w.evenement_id = e.id)
  from public.assos_evenements e
  where e.id = any (p_ids[1:200]) and e.statut = 'publie';
$$;

-- Donne les places libres aux premiers de la liste (évènement gratuit seulement) et les prévient.
create or replace function public.attente_promouvoir(p_evt uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v_places int; v_libres int; w record; v_billet uuid; n int := 0;
begin
  select e.places into v_places from public.assos_evenements e
    where e.id = p_evt and e.statut = 'publie' and e.fin > now() and e.paiement is null and e.places is not null
    for update of e;
  if v_places is null then return 0; end if;
  v_libres := v_places - (select count(*) from public.assos_billets b where b.evenement_id = p_evt)
    - (select count(*) from public.assos_billets_attente h where h.evenement_id = p_evt and h.expire_le > now());
  for w in select * from public.assos_liste_attente where evenement_id = p_evt order by cree_le limit greatest(v_libres, 0) loop
    delete from public.assos_liste_attente where evenement_id = p_evt and etudiant_id = w.etudiant_id;
    insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, w.etudiant_id)
      on conflict (evenement_id, etudiant_id) do nothing returning id into v_billet;
    if v_billet is not null then
      n := n + 1;
      perform public.appeler_notifs('attente', v_billet::text);
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.attente_promouvoir(uuid) from public, anon, authenticated;
revoke all on function public.attente_rejoindre(uuid) from public, anon;
grant execute on function public.attente_rejoindre(uuid) to authenticated;
revoke all on function public.attente_places(uuid[]) from public, anon;
grant execute on function public.attente_places(uuid[]) to authenticated;

-- Un billet rendu (ou remboursé) libère une place : le premier de la liste la prend.
create or replace function public.attente_apres_billet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.attente_promouvoir(old.evenement_id);
  return null;
end $$;
revoke all on function public.attente_apres_billet() from public, anon, authenticated;
drop trigger if exists attente_apres_billet on public.assos_billets;
create trigger attente_apres_billet after delete on public.assos_billets
  for each row execute function public.attente_apres_billet();

-- Plus de places ouvertes par l'asso : pareil.
create or replace function public.attente_apres_places() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.places is distinct from old.places and coalesce(new.places, 0) > coalesce(old.places, 0) then
    perform public.attente_promouvoir(new.id);
  end if;
  return null;
end $$;
revoke all on function public.attente_apres_places() from public, anon, authenticated;
drop trigger if exists attente_apres_places on public.assos_evenements;
create trigger attente_apres_places after update of places on public.assos_evenements
  for each row execute function public.attente_apres_places();

-- ---------- 4. Statistiques de venue ----------
create or replace function public.asso_stats_venue(p_asso text) returns table(
  evenement_id uuid, titre text, debut timestamptz, places int, inscrits int, venus int, attente int, passe boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_membre_asso(p_asso) then raise exception 'reserve au bureau'; end if;
  return query
  select e.id, e.titre, e.debut, e.places,
    (select count(*)::int from public.assos_billets b where b.evenement_id = e.id),
    (select count(*)::int from public.assos_billets b where b.evenement_id = e.id and b.scanne_le is not null),
    (select count(*)::int from public.assos_liste_attente w where w.evenement_id = e.id),
    e.fin < now()
  from public.assos_evenements e
  where e.asso_id = p_asso and e.statut = 'publie' and e.places is not null and e.debut > now() - interval '400 days'
  order by e.debut desc
  limit 60;
end $$;
revoke all on function public.asso_stats_venue(text) from public, anon;
grant execute on function public.asso_stats_venue(text) to authenticated;

-- ---------- 6. Passation en un clic ----------
-- L'admin désigne le prochain président par son adresse : il devient admin. L'ancien reste (sans les droits) ou part.
create or replace function public.asso_passation(p_asso text, p_email text, p_titre text, p_ancien text, p_rester boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_moi uuid := auth.uid();
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  select u.id into v_id from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null limit 1;
  if v_id is null then
    select v.etudiant_id into v_id from public.ecole_verifications v where lower(v.email_ecole) = lower(btrim(p_email)) and v.confirme_le is not null limit 1;
  end if;
  if v_id is null then return 'inconnu'; end if;
  if v_id = v_moi then return 'moi'; end if;
  insert into public.assos_membres (asso_id, membre_id, titre, admin)
    values (p_asso, v_id, nullif(left(btrim(p_titre), 40), ''), true)
    on conflict (asso_id, membre_id) do update set admin = true, titre = coalesce(excluded.titre, public.assos_membres.titre);
  delete from public.assos_roles_demandes where asso_id = p_asso and etudiant_id = v_id;
  if p_rester then
    update public.assos_membres set admin = false, titre = nullif(left(btrim(p_ancien), 40), '') where asso_id = p_asso and membre_id = v_moi;
  else
    delete from public.assos_membres where asso_id = p_asso and membre_id = v_moi;
  end if;
  return 'ok';
end $$;
revoke all on function public.asso_passation(text, text, text, text, boolean) from public, anon;
grant execute on function public.asso_passation(text, text, text, text, boolean) to authenticated;
