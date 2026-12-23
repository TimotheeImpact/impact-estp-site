-- 58. Deux demandes de Timo (23 déc. 2026).
--   A. Ses propres évènements dans l'agenda : chaque élève ajoute, modifie et supprime les siens. Personne d'autre ne les voit.
--   B. La question de l'accueil et les jeux du jour comptent aussi les visiteurs sans compte, à part des élèves vérifiés.
-- À coller dans Supabase > SQL Editor > Run. Peut être relancé sans risque. Le site actuel continue de marcher après ce script.

-- ---------- A. Agenda ----------

create table if not exists public.agenda_evenements (
  id uuid primary key default gen_random_uuid(),
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titre text not null check (char_length(btrim(titre)) between 1 and 120),
  lieu text not null default '' check (char_length(lieu) <= 160),
  debut timestamptz not null,
  fin timestamptz not null,
  journee boolean not null default false,
  hebdo boolean not null default false,
  cree_le timestamptz not null default now(),
  constraint agenda_evenements_dates check (fin > debut and fin <= debut + interval '31 days')
);
comment on table public.agenda_evenements is 'Évènements personnels de l''agenda. Lus et écrits seulement par l''élève. hebdo = répété chaque semaine.';
create index if not exists agenda_evenements_eleve on public.agenda_evenements (etudiant_id, debut);
alter table public.agenda_evenements enable row level security;

revoke all on public.agenda_evenements from anon, authenticated;
grant select, delete on public.agenda_evenements to authenticated;
grant insert (titre, lieu, debut, fin, journee, hebdo) on public.agenda_evenements to authenticated;
grant update (titre, lieu, debut, fin, journee, hebdo) on public.agenda_evenements to authenticated;

drop policy if exists "eleve lit ses evenements" on public.agenda_evenements;
create policy "eleve lit ses evenements" on public.agenda_evenements for select to authenticated
  using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve ajoute ses evenements" on public.agenda_evenements;
create policy "eleve ajoute ses evenements" on public.agenda_evenements for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()));
drop policy if exists "eleve modifie ses evenements" on public.agenda_evenements;
create policy "eleve modifie ses evenements" on public.agenda_evenements for update to authenticated
  using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve supprime ses evenements" on public.agenda_evenements;
create policy "eleve supprime ses evenements" on public.agenda_evenements for delete to authenticated
  using ((select auth.uid()) = etudiant_id);

-- 500 évènements par élève au plus : assez pour une année, pas de quoi remplir la base.
create or replace function public.agenda_evenements_limite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.agenda_evenements e where e.etudiant_id = new.etudiant_id) >= 500 then
    raise exception 'trop d''évènements' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function public.agenda_evenements_limite() from public, anon, authenticated;
drop trigger if exists agenda_evenements_limite on public.agenda_evenements;
create trigger agenda_evenements_limite before insert on public.agenda_evenements
  for each row execute function public.agenda_evenements_limite();

-- ---------- B. Réponses et parties sans compte ----------
-- « visiteur » : numéro au hasard gardé sur l'appareil, pour ne pas compter deux fois la même personne. Rien d'autre sur elle.
create table if not exists public.sondage_votes_visiteurs (
  sondage_id bigint not null references public.sondages (id) on delete cascade,
  visiteur uuid not null,
  choix integer not null check (choix >= 0),
  cree_le timestamptz not null default now(),
  primary key (sondage_id, visiteur)
);
comment on table public.sondage_votes_visiteurs is 'Réponses à la question de l''accueil sans compte. Comptées à part dans sondages_statistiques().';

create table if not exists public.jeux_parties (
  jour date not null,
  jeu text not null check (jeu in ('sudoku', 'ordre', 'quiz', 'metier')),
  compte boolean not null,
  parties integer not null default 0,
  gagnees integer not null default 0,
  primary key (jour, jeu, compte)
);
comment on table public.jeux_parties is 'Nombre de parties finies par jour et par jeu, avec ou sans compte. Aucun nom.';

-- Contre les robots : un plafond par connexion internet et par jour. L'adresse IP n'est jamais gardée, seulement une empreinte
-- mélangée à une clé tirée au hasard chaque jour ; la clé et les empreintes de la veille sont effacées.
create table if not exists public.visiteurs_quota (
  jour date not null,
  empreinte text not null,
  sujet text not null,
  n integer not null default 0,
  primary key (jour, empreinte, sujet)
);
create table if not exists public.visiteurs_cle (jour date primary key, cle text not null default gen_random_uuid()::text || gen_random_uuid()::text);

alter table public.sondage_votes_visiteurs enable row level security;
alter table public.jeux_parties enable row level security;
alter table public.visiteurs_quota enable row level security;
alter table public.visiteurs_cle enable row level security;
revoke all on public.sondage_votes_visiteurs, public.jeux_parties, public.visiteurs_quota, public.visiteurs_cle from anon, authenticated;

create or replace function public.visiteurs_purger() returns void
language sql security definer set search_path = '' as $$
  delete from public.visiteurs_quota where jour < current_date;
  delete from public.visiteurs_cle where jour < current_date;
$$;
create or replace function public.visiteur_permis(p_sujet text, p_max integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_h json; v_ip text; v_cle text; v_n integer;
begin
  v_h := nullif(current_setting('request.headers', true), '')::json;
  v_ip := coalesce(v_h ->> 'cf-connecting-ip', split_part(v_h ->> 'x-forwarded-for', ',', 1), '?');
  insert into public.visiteurs_cle (jour) values (current_date) on conflict (jour) do nothing;
  select cle into v_cle from public.visiteurs_cle where jour = current_date;
  insert into public.visiteurs_quota as q (jour, empreinte, sujet, n)
    values (current_date, encode(sha256(convert_to(v_cle || v_ip, 'UTF8')), 'hex'), p_sujet, 1)
    on conflict (jour, empreinte, sujet) do update set n = q.n + 1
    returning n into v_n;
  return v_n <= p_max;
end $$;
revoke all on function public.visiteurs_purger(), public.visiteur_permis(text, integer) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('visiteurs-purge', '10 0 * * *', 'select public.visiteurs_purger()');
  end if;
end $$;

-- Les fonctions du SQL 54, avec le visiteur en plus. Les anciennes versions sont remplacées ; le site actuel appelle les nouvelles sans rien changer.
drop function if exists public.sondage_suivant();
drop function if exists public.sondage_repondre(bigint, integer);
drop function if exists public.sondage_fiche(bigint);

create or replace function public.sondage_fiche(p_sondage bigint, p_visiteur uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with moi as (
    select coalesce(
      (select v.choix from public.sondage_votes v where v.sondage_id = p_sondage and v.auteur = (select auth.uid())),
      case when (select auth.uid()) is null then
        (select v.choix from public.sondage_votes_visiteurs v where v.sondage_id = p_sondage and v.visiteur = p_visiteur) end) as choix
  )
  select jsonb_build_object('id', s.id, 'question', s.question, 'choix', s.choix, 'mon_choix', moi.choix,
    'votes', case when moi.choix is null then '[]'::jsonb else
      (select jsonb_agg((select count(*) from public.sondage_votes v where v.sondage_id = s.id and v.choix = i)
                      + (select count(*) from public.sondage_votes_visiteurs v where v.sondage_id = s.id and v.choix = i) order by i)
       from generate_series(0, jsonb_array_length(s.choix) - 1) as i) end)
  from public.sondages s cross join moi where s.id = p_sondage;
$$;
revoke all on function public.sondage_fiche(bigint, uuid) from public, anon, authenticated;

-- La question à poser : la première à laquelle cette personne n'a pas répondu, avec ou sans compte.
create or replace function public.sondage_suivant(p_visiteur uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_moi uuid := (select auth.uid()); v_id bigint;
begin
  select s.id into v_id from public.sondages s
   where s.actif
     and not exists (select 1 from public.sondage_votes v where v.sondage_id = s.id and v.auteur = v_moi)
     and (v_moi is not null or not exists (select 1 from public.sondage_votes_visiteurs v where v.sondage_id = s.id and v.visiteur = p_visiteur))
   order by s.ordre, s.id limit 1;
  return public.sondage_fiche(v_id, p_visiteur);
end $$;
revoke all on function public.sondage_suivant(uuid) from public;
grant execute on function public.sondage_suivant(uuid) to anon, authenticated;

create or replace function public.sondage_repondre(p_sondage bigint, p_choix integer, p_visiteur uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_choix jsonb; v_moi uuid := (select auth.uid());
begin
  if v_moi is not null and not public.est_inscrit() then raise exception 'réservé aux élèves' using errcode = '42501'; end if;
  if v_moi is null and p_visiteur is null then raise exception 'visiteur manquant' using errcode = '42501'; end if;
  select choix into v_choix from public.sondages where id = p_sondage and actif;
  if v_choix is null or p_choix is null or p_choix < 0 or p_choix >= jsonb_array_length(v_choix) then raise exception 'choix invalide'; end if;
  if v_moi is not null then
    insert into public.sondage_votes (sondage_id, auteur, choix) values (p_sondage, v_moi, p_choix)
      on conflict (sondage_id, auteur) do update set choix = excluded.choix, cree_le = now();
  else
    -- 150 par question et par jour : assez pour tout un campus derrière le même wifi.
    if not public.visiteur_permis('question-' || p_sondage, 150) then raise exception 'trop de réponses' using errcode = '54000'; end if;
    insert into public.sondage_votes_visiteurs (sondage_id, visiteur, choix) values (p_sondage, p_visiteur, p_choix)
      on conflict (sondage_id, visiteur) do update set choix = excluded.choix, cree_le = now();
  end if;
  return public.sondage_fiche(p_sondage, p_visiteur);
end $$;
revoke all on function public.sondage_repondre(bigint, integer, uuid) from public;
grant execute on function public.sondage_repondre(bigint, integer, uuid) to anon, authenticated;

-- Quelqu'un répond sans compte, puis se connecte : ses réponses passent sur son compte, pour ne pas être comptées deux fois.
create or replace function public.sondage_rattacher(p_visiteur uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_visiteur is null or not public.est_inscrit() then return; end if;
  insert into public.sondage_votes (sondage_id, auteur, choix, cree_le)
    select v.sondage_id, (select auth.uid()), v.choix, v.cree_le from public.sondage_votes_visiteurs v where v.visiteur = p_visiteur
    on conflict (sondage_id, auteur) do nothing;
  delete from public.sondage_votes_visiteurs where visiteur = p_visiteur;
end $$;
revoke all on function public.sondage_rattacher(uuid) from public, anon;
grant execute on function public.sondage_rattacher(uuid) to authenticated;

-- Une partie finie, avec ou sans compte.
create or replace function public.jeu_compter(p_jeu text, p_gagne boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_moi uuid := (select auth.uid());
begin
  if p_jeu is null or p_jeu not in ('sudoku', 'ordre', 'quiz', 'metier') then return; end if;
  if v_moi is not null and public.est_demo_id(v_moi) then return; end if;
  if not public.visiteur_permis('jeux', 400) then return; end if;
  insert into public.jeux_parties as j (jour, jeu, compte, parties, gagnees)
    values (current_date, p_jeu, v_moi is not null, 1, case when p_gagne then 1 else 0 end)
    on conflict (jour, jeu, compte) do update set parties = j.parties + 1, gagnees = j.gagnees + excluded.gagnees;
end $$;
revoke all on function public.jeu_compter(text, boolean) from public;
grant execute on function public.jeu_compter(text, boolean) to anon, authenticated;

create or replace function public.jeux_statistiques() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  return (select jsonb_build_object('parties', coalesce(sum(parties), 0), 'sans_compte', coalesce(sum(parties) filter (where not compte), 0),
      'jeux', coalesce((select jsonb_agg(x order by (x ->> 'parties')::int desc) from (
        select jsonb_build_object('jeu', jeu, 'parties', sum(parties), 'gagnees', sum(gagnees)) as x
        from public.jeux_parties where jour > current_date - 30 group by jeu) y), '[]'::jsonb))
    from public.jeux_parties where jour > current_date - 30);
end $$;
revoke all on function public.jeux_statistiques() from public, anon;
grant execute on function public.jeux_statistiques() to authenticated;

-- Tableau pour les entreprises : les élèves par année, et « Sans compte » dans son propre groupe. Toujours aucun nom, et un groupe dès 5 réponses.
create or replace function public.sondages_statistiques() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  return (
    with v as (
      select v.sondage_id, v.choix, v.cree_le, coalesce(nullif(trim(e.annee), ''), 'Non précisée') as annee
      from public.sondage_votes v left join public.etudiants e on e.id = v.auteur
      where not public.est_demo_id(v.auteur)
      union all
      select w.sondage_id, w.choix, w.cree_le, 'Sans compte' from public.sondage_votes_visiteurs w
    ), g as (
      select sondage_id, annee, count(*) as total from v group by 1, 2 having count(*) >= 5
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'theme', s.theme, 'actif', s.actif, 'question', s.question ->> 'fr',
      'total', (select count(*) from v where v.sondage_id = s.id),
      'sans_compte', (select count(*) from public.sondage_votes_visiteurs w where w.sondage_id = s.id),
      'dernier', (select max(v.cree_le) from v where v.sondage_id = s.id),
      'choix', (select jsonb_agg(jsonb_build_object('t', s.choix -> i ->> 'fr', 'n', (select count(*) from v where v.sondage_id = s.id and v.choix = i)) order by i)
                from generate_series(0, jsonb_array_length(s.choix) - 1) as i),
      'annees', (select coalesce(jsonb_agg(jsonb_build_object('annee', g.annee, 'total', g.total,
                   'n', (select jsonb_agg((select count(*) from v where v.sondage_id = s.id and v.annee = g.annee and v.choix = i) order by i)
                         from generate_series(0, jsonb_array_length(s.choix) - 1) as i)) order by g.annee), '[]'::jsonb)
                 from g where g.sondage_id = s.id)
    ) order by s.ordre, s.id), '[]'::jsonb) from public.sondages s);
end $$;
revoke all on function public.sondages_statistiques() from public, anon;
grant execute on function public.sondages_statistiques() to authenticated;

select 'SQL 58 en place : agenda perso, question et jeux ouverts à tous' as resultat;
