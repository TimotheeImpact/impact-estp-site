-- SQL 46 (Timo, 22 déc. 2026) : le bureau retire ou ajoute un inscrit facilement, et suit ses abonnés Instagram / LinkedIn.
-- À coller dans Supabase > SQL Editor, après le SQL 45. Peut être recollé sans risque.

-- 1. Liste des inscrits pour le bureau, avec l'identifiant (pour retirer quelqu'un) et le nom complet.
create or replace function public.asso_inscrits(p_evt uuid)
returns table (etudiant_id uuid, prenom text, nom text, annee text, specialite text, cree_le timestamptz, scanne_le timestamptz, montant integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_asso text;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return query
    select b.etudiant_id, coalesce(et.prenom, ''), coalesce(et.nom, ''), coalesce(et.annee, ''), coalesce(et.specialite, ''),
           b.cree_le, b.scanne_le, b.montant
    from public.assos_billets b left join public.etudiants et on et.id = b.etudiant_id
    where b.evenement_id = p_evt
    order by et.prenom, et.nom
    limit 3000;
end $$;
revoke all on function public.asso_inscrits(uuid) from public, anon;
grant execute on function public.asso_inscrits(uuid) to authenticated;

-- 2. Le bureau retire un inscrit. Billet payé par carte : rembourser dans Stripe (le billet part tout seul).
--    Évènement à validation : la demande repasse en « refusée » (le bureau peut la reprendre dans Demandes).
--    La liste d'attente avance toute seule (déclencheur attente_apres_billet, SQL 43). L'élève reçoit une notification.
create or replace function public.billet_retirer(p_evt uuid, p_etudiant uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_asso text; v_admission text; v_montant int;
begin
  select e.asso_id, e.admission into v_asso, v_admission from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  select b.montant into v_montant from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = p_etudiant;
  if not found then return 'absent'; end if;
  if coalesce(v_montant, 0) > 0 then raise exception 'paye' using errcode = 'P0001'; end if;
  delete from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = p_etudiant;
  if v_admission = 'validation' then
    insert into public.assos_candidatures (evenement_id, etudiant_id, statut, decide_le) values (p_evt, p_etudiant, 'refuse', now())
      on conflict (evenement_id, etudiant_id) do update set statut = 'refuse', decide_le = now();
  end if;
  perform public.appeler_notifs('refus', p_evt::text || ':' || p_etudiant::text);
  return 'retire';
end $$;
revoke all on function public.billet_retirer(uuid, uuid) from public, anon;
grant execute on function public.billet_retirer(uuid, uuid) to authenticated;

-- 3. Le bureau ajoute un élève par son adresse (celle du compte ou son @estp.fr vérifié) : billet + notification.
create or replace function public.billet_ajouter(p_evt uuid, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_asso text; v_places int; v_id uuid; v_billet uuid;
begin
  select e.asso_id, e.places into v_asso, v_places from public.assos_evenements e where e.id = p_evt and e.statut = 'publie' for update of e;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  select u.id into v_id from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null limit 1;
  if v_id is null then
    select v.etudiant_id into v_id from public.ecole_verifications v where lower(v.email_ecole) = lower(btrim(p_email)) and v.confirme_le is not null limit 1;
  end if;
  if v_id is null then return 'inconnu'; end if;
  if exists (select 1 from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = v_id) then return 'deja'; end if;
  if v_places is not null and (select count(*) from public.assos_billets b where b.evenement_id = p_evt) >= v_places then
    raise exception 'complet' using errcode = 'P0001';
  end if;
  insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, v_id)
    on conflict (evenement_id, etudiant_id) do nothing returning id into v_billet;
  delete from public.assos_candidatures c where c.evenement_id = p_evt and c.etudiant_id = v_id;
  delete from public.assos_liste_attente a where a.evenement_id = p_evt and a.etudiant_id = v_id;
  if v_billet is not null then perform public.appeler_notifs('accepte', v_billet::text); end if;
  return 'ajoute';
end $$;
revoke all on function public.billet_ajouter(uuid, text) from public, anon;
grant execute on function public.billet_ajouter(uuid, text) to authenticated;

-- 4. Abonnés Instagram / LinkedIn de l'asso : le bureau note le nombre (un relevé par jour au plus),
--    le tableau de bord montre l'évolution sur 30 jours. Aucun accès aux comptes eux-mêmes.
create table if not exists public.assos_reseaux (
  asso_id text not null references public.assos (id) on delete cascade,
  reseau text not null check (reseau in ('instagram', 'linkedin')),
  jour date not null default (now() at time zone 'Europe/Paris')::date,
  abonnes integer not null check (abonnes between 0 and 100000000),
  primary key (asso_id, reseau, jour)
);
alter table public.assos_reseaux enable row level security;
revoke all on public.assos_reseaux from anon, authenticated;
grant select on public.assos_reseaux to authenticated;
drop policy if exists "reseaux equipe voit" on public.assos_reseaux;
create policy "reseaux equipe voit" on public.assos_reseaux for select to authenticated using (public.est_membre_asso(asso_id));

create or replace function public.asso_reseau_noter(p_asso text, p_reseau text, p_abonnes integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_membre_asso(p_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  if p_reseau not in ('instagram', 'linkedin') or p_abonnes is null or p_abonnes < 0 then raise exception 'valeur' using errcode = 'P0001'; end if;
  insert into public.assos_reseaux (asso_id, reseau, abonnes) values (p_asso, p_reseau, p_abonnes)
    on conflict (asso_id, reseau, jour) do update set abonnes = excluded.abonnes;
end $$;
revoke all on function public.asso_reseau_noter(text, text, integer) from public, anon;
grant execute on function public.asso_reseau_noter(text, text, integer) to authenticated;

-- Pour le tableau de bord : dernier relevé, relevé d'il y a ~30 jours, et les 90 derniers jours.
create or replace function public.asso_reseaux(p_asso text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := '{}'::jsonb; x text; v_dernier record; v_avant int; v_serie jsonb;
begin
  if not public.est_membre_asso(p_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  select jsonb_build_object('comptes', jsonb_build_object('instagram', nullif(a.instagram, ''), 'linkedin', nullif(a.linkedin, ''))) into r
    from public.assos a where a.id = p_asso;
  r := coalesce(r, '{}'::jsonb);
  foreach x in array array['instagram', 'linkedin'] loop
    select s.abonnes, s.jour into v_dernier from public.assos_reseaux s where s.asso_id = p_asso and s.reseau = x order by s.jour desc limit 1;
    if not found then continue; end if;
    select s.abonnes into v_avant from public.assos_reseaux s
      where s.asso_id = p_asso and s.reseau = x and s.jour <= v_dernier.jour - 25 order by s.jour desc limit 1;
    if v_avant is null then
      select s.abonnes into v_avant from public.assos_reseaux s where s.asso_id = p_asso and s.reseau = x and s.jour < v_dernier.jour order by s.jour asc limit 1;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('j', s.jour, 'n', s.abonnes) order by s.jour), '[]'::jsonb) into v_serie
      from public.assos_reseaux s where s.asso_id = p_asso and s.reseau = x and s.jour > v_dernier.jour - 90;
    r := r || jsonb_build_object(x, jsonb_build_object('n', v_dernier.abonnes, 'jour', v_dernier.jour, 'avant', v_avant, 'serie', v_serie));
    v_avant := null;
  end loop;
  return r;
end $$;
revoke all on function public.asso_reseaux(text) from public, anon;
grant execute on function public.asso_reseaux(text) to authenticated;
