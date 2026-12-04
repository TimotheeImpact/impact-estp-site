-- =====================================================================
-- Impact ESTP : adresse d'école confirmée (décision de Timo, 2026-12-04).
-- Sans adresse d'école confirmée : pas de forum ni de baromètre (même en lecture), pas de vote au classement.
-- Le sondage de l'accueil, les évènements et le mentorat restent ouverts à tout compte élève.
-- Écoles acceptées : table ecoles_domaines (Table Editor), un domaine par ligne (les sous-domaines passent aussi).
-- Peut être relancé sans risque.
-- =====================================================================
create table if not exists public.ecoles_domaines (
  domaine text primary key check (domaine ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  ecole text not null default ''
);
alter table public.ecoles_domaines enable row level security;
revoke all on public.ecoles_domaines from anon, authenticated;
insert into public.ecoles_domaines (domaine, ecole) values ('estp.fr', 'ESTP') on conflict do nothing;

create table if not exists public.ecole_verifications (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null unique references auth.users (id) on delete cascade,
  email_ecole text not null check (char_length(email_ecole) <= 160),
  jeton text,
  envoye_le timestamptz,
  confirme_le timestamptz
);
comment on table public.ecole_verifications is 'Adresse d''école de chaque élève et sa confirmation par lien (mail envoyé par la fonction mails, mode ecole).';
alter table public.ecole_verifications enable row level security;
revoke all on public.ecole_verifications from anon, authenticated;

-- Tout compte connecté qui n'est pas un compte entreprise.
create or replace function public.est_inscrit() returns boolean
language sql security definer stable set search_path = '' as $$
  select (select auth.uid()) is not null
     and not exists (select 1 from public.entreprises_comptes c where c.id = (select auth.uid()));
$$;
revoke all on function public.est_inscrit() from public, anon;
grant execute on function public.est_inscrit() to authenticated;

-- Élève = inscrit ET adresse d'école confirmée (forum, baromètre, classement).
create or replace function public.est_eleve() returns boolean
language sql security definer stable set search_path = '' as $$
  select public.est_inscrit()
     and exists (select 1 from public.ecole_verifications v where v.etudiant_id = (select auth.uid()) and v.confirme_le is not null);
$$;
revoke all on function public.est_eleve() from public, anon;
grant execute on function public.est_eleve() to authenticated;

create or replace function public.domaine_ecole_ok(p_email text) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.ecoles_domaines d
    where lower(split_part(p_email, '@', 2)) = d.domaine or lower(split_part(p_email, '@', 2)) like '%.' || d.domaine);
$$;
revoke all on function public.domaine_ecole_ok(text) from public, anon, authenticated;

-- Demande de confirmation : réponses 'envoye', 'format', 'domaine', 'attends', 'deja'.
create or replace function public.ecole_demander(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(p_email)); v record; n bigint;
begin
  if not public.est_inscrit() then raise exception 'reserve aux eleves'; end if;
  if e !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' or char_length(e) > 160 then return 'format'; end if;
  if not public.domaine_ecole_ok(e) then return 'domaine'; end if;
  select * into v from public.ecole_verifications where etudiant_id = (select auth.uid());
  if v is not null and v.email_ecole = e and v.confirme_le is not null then return 'deja'; end if;
  if v is not null and v.envoye_le > now() - interval '2 minutes' then return 'attends'; end if;
  insert into public.ecole_verifications (etudiant_id, email_ecole, jeton, envoye_le, confirme_le)
  values ((select auth.uid()), e, encode(extensions.gen_random_bytes(24), 'hex'), now(), null)
  on conflict (etudiant_id) do update set email_ecole = excluded.email_ecole, jeton = excluded.jeton, envoye_le = now(),
    confirme_le = case when public.ecole_verifications.email_ecole = excluded.email_ecole then public.ecole_verifications.confirme_le else null end
  returning id into n;
  perform public.appeler_mails('ecole', n);
  return 'envoye';
end $$;
revoke all on function public.ecole_demander(text) from public, anon;
grant execute on function public.ecole_demander(text) to authenticated;

create or replace function public.ecole_confirmer(p_jeton text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean := false;
begin
  update public.ecole_verifications set confirme_le = now(), jeton = null
  where etudiant_id = (select auth.uid()) and jeton = p_jeton and envoye_le > now() - interval '3 days'
  returning true into ok;
  return coalesce(ok, false);
end $$;
revoke all on function public.ecole_confirmer(text) from public, anon;
grant execute on function public.ecole_confirmer(text) to authenticated;

create or replace function public.mon_ecole() returns jsonb
language sql security definer stable set search_path = '' as $$
  select coalesce((select jsonb_build_object('email', email_ecole, 'confirme', confirme_le is not null, 'envoye', envoye_le is not null)
    from public.ecole_verifications where etudiant_id = (select auth.uid())), '{}'::jsonb);
$$;
revoke all on function public.mon_ecole() from public, anon;
grant execute on function public.mon_ecole() to authenticated;

-- Restent ouverts à tout compte élève : sondage, évènements, mentorat.
create or replace function public.sondage_voter(p_choix integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if not public.est_inscrit() then raise exception 'réservé aux élèves'; end if;
  select * into s from public.sondages where actif order by cree_le desc limit 1;
  if s is null or p_choix < 0 or p_choix >= jsonb_array_length(s.choix) then raise exception 'choix invalide'; end if;
  insert into public.sondage_votes (sondage_id, auteur, choix) values (s.id, (select auth.uid()), p_choix)
    on conflict (sondage_id, auteur) do update set choix = excluded.choix, cree_le = now();
  return public.sondage_actuel();
end $$;
revoke all on function public.sondage_voter(integer) from public, anon;
grant execute on function public.sondage_voter(integer) to authenticated;

drop policy if exists "eleve gere ses evenements" on public.evenements_participants;
create policy "eleve gere ses evenements" on public.evenements_participants
  for all to authenticated using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));

drop policy if exists "eleve demande" on public.mentorat_demandes;
create policy "eleve demande" on public.mentorat_demandes for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'nouvelle' and (select public.est_inscrit())
    and (select count(*) from public.mentorat_demandes d where d.etudiant_id = (select auth.uid()) and d.statut = 'nouvelle') < 3);

-- Baromètre : lisible seulement par les élèves confirmés.
create or replace function public.barometre() returns jsonb
language sql security definer stable set search_path = '' as $$
  select case when not public.est_eleve() then null else jsonb_build_object(
    'total', (select count(*) from public.gratifications),
    'par_type', (select coalesce(jsonb_agg(t order by t.type), '[]'::jsonb) from (
        select type_stage as type, count(*)::integer n, round(avg(montant))::integer moyenne,
               (percentile_cont(0.5) within group (order by montant))::integer mediane
        from public.gratifications group by type_stage having count(*) >= 3) t),
    'par_entreprise', (select coalesce(jsonb_agg(e order by e.moyenne desc), '[]'::jsonb) from (
        select coalesce(nullif(entreprise_id, ''), lower(entreprise_nom)) as cle, max(entreprise_nom) as nom, max(entreprise_id) as id,
               count(*)::integer n, round(avg(montant))::integer moyenne
        from public.gratifications group by 1 having count(*) >= 3) e)) end;
$$;
revoke all on function public.barometre() from public, anon;
grant execute on function public.barometre() to authenticated;

select 'ok' as resultat;
