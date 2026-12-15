-- Retours de stage (Timo, 14 déc. 2026, sur le modèle « Glassdoor » des élèves de CentraleSupélec).
-- Un élève à l'adresse d'école confirmée raconte un stage ou un premier emploi : poste, entreprise, lieu, dates, missions,
-- encadrement, gratification, horaires, télétravail, avantages, conseil, option anonyme.
-- Impact relit chaque retour avant parution (Table Editor > retours_stage > statut = publie, ou refuse).
-- Lecture réservée aux élèves connectés ; la gratification (montant et tri) seulement aux élèves à l'adresse d'école confirmée.
-- À la publication, la gratification s'ajoute au baromètre (table gratifications, SQL 09).
-- Prérequis : SQL 09, 11 et 26. À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Relançable sans risque.

create table if not exists public.retours_stage (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entreprise_id text not null default '' check (entreprise_id = '' or entreprise_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  entreprise_nom text not null check (char_length(btrim(entreprise_nom)) between 1 and 120),
  poste text not null check (char_length(btrim(poste)) between 2 and 120),
  type_stage text not null check (type_stage in ('ouvrier', 'assistant', 'ingenieur', 'cesure', 'alternance', 'emploi')),
  ville text not null default '' check (char_length(ville) <= 80),
  annee integer not null check (annee between 2015 and 2100),
  mois_debut integer check (mois_debut between 1 and 12),
  duree_mois integer not null check (duree_mois between 1 and 36),
  missions text not null check (char_length(btrim(missions)) between 30 and 2000),
  encadrement integer not null check (encadrement between 1 and 5),
  ambiance integer not null check (ambiance between 1 and 5),
  note integer not null check (note between 1 and 5),
  gratification integer check (gratification between 0 and 10000),
  heures_semaine integer check (heures_semaine between 10 and 80),
  teletravail text not null default 'non' check (teletravail in ('non', 'parfois', 'souvent')),
  avantages text not null default '' check (char_length(avantages) <= 300),
  conseil text not null default '' check (char_length(conseil) <= 800),
  recommande boolean not null default true,
  anonyme boolean not null default true,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'publie', 'refuse')),
  cree_le timestamptz not null default now()
);
comment on table public.retours_stage is
  'Retours de stage des élèves. Relus par Impact : statut = publie (parution + baromètre) ou refuse. Jamais lisibles hors de l''appli connectée.';
create index if not exists retours_stage_publies on public.retours_stage (statut, cree_le desc);
create index if not exists retours_stage_entreprise on public.retours_stage (entreprise_id) where statut = 'publie';

alter table public.retours_stage enable row level security;
revoke all on public.retours_stage from anon, authenticated;
grant select, delete on public.retours_stage to authenticated;
grant insert (entreprise_id, entreprise_nom, poste, type_stage, ville, annee, mois_debut, duree_mois, missions, encadrement, ambiance, note,
  gratification, heures_semaine, teletravail, avantages, conseil, recommande, anonyme) on public.retours_stage to authenticated;

-- Compté par une fonction (une policy qui lit sa propre table tourne en boucle).
create or replace function public.mes_retours_n() returns integer
language sql security definer stable set search_path = '' as $$
  select count(*)::integer from public.retours_stage r where r.etudiant_id = (select auth.uid()) and r.cree_le > now() - interval '30 days';
$$;
revoke all on function public.mes_retours_n() from public, anon;
grant execute on function public.mes_retours_n() to authenticated;

drop policy if exists "eleve lit ses retours" on public.retours_stage;
create policy "eleve lit ses retours" on public.retours_stage for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve ecrit un retour" on public.retours_stage;
create policy "eleve ecrit un retour" on public.retours_stage for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'en_attente' and (select public.est_eleve()) and (select public.mes_retours_n()) < 8);
drop policy if exists "eleve retire son retour" on public.retours_stage;
create policy "eleve retire son retour" on public.retours_stage for delete to authenticated using ((select auth.uid()) = etudiant_id);

-- Alerte à Impact (mode « moderation » de la fonction mails, au plus une par heure).
create or replace function public.retours_stage_alerte() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.appeler_mails('moderation', null);
  return new;
end $$;
revoke all on function public.retours_stage_alerte() from public, anon, authenticated;
drop trigger if exists retours_stage_alerte on public.retours_stage;
create trigger retours_stage_alerte after insert on public.retours_stage for each row execute function public.retours_stage_alerte();

-- Publication : la gratification rejoint le baromètre (une seule fois ; retirée si le retour est supprimé).
alter table public.gratifications add column if not exists retour_id bigint references public.retours_stage (id) on delete cascade;
create unique index if not exists gratifications_un_par_retour on public.gratifications (retour_id) where retour_id is not null;
create or replace function public.retours_stage_publie() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'publie' and old.statut is distinct from 'publie' and new.gratification is not null
     and new.type_stage <> 'emploi' and new.gratification <= 6000 then
    insert into public.gratifications (etudiant_id, entreprise_id, entreprise_nom, type_stage, metier, ville, annee_stage, mois, montant, avantages, retour_id)
    values (new.etudiant_id, new.entreprise_id, left(new.entreprise_nom, 120), new.type_stage, left(new.poste, 120), left(new.ville, 80),
            new.annee, least(new.duree_mois, 24), new.gratification, left(new.avantages, 200), new.id)
    on conflict do nothing;
  end if;
  if new.statut <> 'publie' and old.statut = 'publie' then
    delete from public.gratifications g where g.retour_id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.retours_stage_publie() from public, anon, authenticated;
drop trigger if exists retours_stage_publie on public.retours_stage;
create trigger retours_stage_publie after update of statut on public.retours_stage for each row execute function public.retours_stage_publie();

-- Lecture : retours publiés (tous, ou ceux d'une entreprise). Élève connecté seulement ;
-- montant de la gratification seulement pour un élève à l'adresse d'école confirmée. Auteur : prénom + initiale, sauf anonyme.
drop function if exists public.retours_liste(text);
create or replace function public.retours_liste(p_entreprise text default null)
returns table (id bigint, entreprise_id text, entreprise_nom text, poste text, type_stage text, ville text, annee integer, mois_debut integer,
  duree_mois integer, missions text, encadrement integer, ambiance integer, note integer, gratification integer, heures_semaine integer,
  teletravail text, avantages text, conseil text, recommande boolean, auteur text, cree_le timestamptz, mien boolean)
language plpgsql security definer stable set search_path = '' as $$
declare v_eleve boolean;
begin
  if not public.est_inscrit() then raise exception 'connexion requise' using errcode = '42501'; end if;
  v_eleve := public.est_eleve();
  return query
    select r.id, r.entreprise_id, r.entreprise_nom, r.poste, r.type_stage, r.ville, r.annee, r.mois_debut, r.duree_mois, r.missions,
      r.encadrement, r.ambiance, r.note, case when v_eleve then r.gratification end, r.heures_semaine, r.teletravail, r.avantages,
      r.conseil, r.recommande,
      case when r.anonyme then '' else coalesce(nullif(btrim(e.prenom || ' ' || left(coalesce(e.nom, ''), 1) || '.'), '.'), '') end,
      r.cree_le, r.etudiant_id = (select auth.uid())
    from public.retours_stage r left join public.etudiants e on e.id = r.etudiant_id
    where r.statut = 'publie' and (p_entreprise is null or r.entreprise_id = p_entreprise)
    order by r.cree_le desc limit 500;
end $$;
revoke all on function public.retours_liste(text) from public, anon;
grant execute on function public.retours_liste(text) to authenticated;

-- Pour la fiche entreprise, visible de tous : nombre de retours publiés et note moyenne (à partir de 3 retours).
create or replace function public.retours_resume(p_entreprise text)
returns table (n integer, note numeric)
language sql security definer stable set search_path = '' as $$
  select count(*)::integer, case when count(*) >= 3 then round(avg(r.note), 1) end
  from public.retours_stage r where r.statut = 'publie' and r.entreprise_id = p_entreprise;
$$;
revoke all on function public.retours_resume(text) from public;
grant execute on function public.retours_resume(text) to anon, authenticated;

-- Pour Timo : les retours à relire.  select * from public.retours_a_relire;
create or replace view public.retours_a_relire with (security_invoker = true) as
  select id, cree_le, entreprise_nom, poste, type_stage, ville, note, gratification, anonyme, missions, conseil
  from public.retours_stage where statut = 'en_attente' order by cree_le;
revoke all on public.retours_a_relire from anon, authenticated;
