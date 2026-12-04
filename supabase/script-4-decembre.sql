-- Impact ESTP : script unique du 4 décembre 2026 (scripts 05 + 06 + 07). À coller en une fois dans Supabase > SQL Editor > New query > Run.

-- =====================================================================
-- Impact ESTP : lot 4, mails automatiques, favoris, questions aux invités, parrainage
-- Peut être relancé sans risque (il ne supprime aucune donnée).
-- =====================================================================

-- 1. Profil : alerte offres du lundi, code de parrainage, parrain
alter table public.etudiants add column if not exists alerte_offres boolean not null default true;
alter table public.etudiants add column if not exists code_parrain text not null default substr(md5(random()::text || clock_timestamp()::text), 1, 8);
alter table public.etudiants add column if not exists parraine_par text not null default '' check (char_length(parraine_par) <= 12);
create unique index if not exists etudiants_code_parrain on public.etudiants (code_parrain);

-- Le code de parrainage ne change jamais ; le parrain se choisit une seule fois et ne peut pas être soi-même.
create or replace function public.parrainage_fige() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.code_parrain := old.code_parrain;
    if old.parraine_par <> '' then new.parraine_par := old.parraine_par; end if;
  end if;
  if new.parraine_par = new.code_parrain then new.parraine_par := ''; end if;
  return new;
end $$;
drop trigger if exists etudiants_parrainage on public.etudiants;
create trigger etudiants_parrainage before insert or update on public.etudiants
  for each row execute function public.parrainage_fige();

-- Nombre de camarades inscrits grâce à l'élève connecté (sans voir qui ils sont).
create or replace function public.mes_filleuls() returns integer
language sql security definer stable set search_path = '' as $$
  select count(*)::integer from public.etudiants f
  join public.etudiants moi on moi.id = (select auth.uid())
  where f.parraine_par = moi.code_parrain;
$$;
revoke all on function public.mes_filleuls() from public, anon;
grant execute on function public.mes_filleuls() to authenticated;

-- Classement des parrains, pour Impact (Table Editor > SQL : select * from public.classement_parrains;)
create or replace view public.classement_parrains with (security_invoker = true) as
  select p.prenom, p.nom, p.ecole, count(f.id) as filleuls
  from public.etudiants p join public.etudiants f on f.parraine_par = p.code_parrain
  group by p.id, p.prenom, p.nom, p.ecole order by filleuls desc;
revoke all on public.classement_parrains from anon, authenticated;

-- 2. Favoris (offres et interviews)
create table if not exists public.favoris (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cible_type text not null check (cible_type in ('offre', 'interview')),
  cible_id text not null check (char_length(cible_id) between 1 and 160),
  cible_nom text not null default '' check (char_length(cible_nom) <= 200),
  page text not null default '' check (char_length(page) <= 300),
  cree_le timestamptz not null default now(),
  unique (etudiant_id, cible_type, cible_id)
);
alter table public.favoris enable row level security;
drop policy if exists "eleve gere ses favoris" on public.favoris;
create policy "eleve gere ses favoris" on public.favoris
  for all to authenticated using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id);
revoke all on public.favoris from anon, authenticated;
grant select, delete on public.favoris to authenticated;
grant insert (etudiant_id, cible_type, cible_id, cible_nom, page) on public.favoris to authenticated;

-- 3. Questions des élèves pour les prochains invités
create table if not exists public.questions_invites (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question text not null check (char_length(question) between 5 and 400),
  statut text not null default 'nouvelle' check (statut in ('nouvelle', 'retenue', 'posee')),
  cree_le timestamptz not null default now()
);
comment on table public.questions_invites is 'Questions proposées par les élèves pour les prochaines interviews. Statut à changer par Impact : nouvelle, retenue, posee.';
alter table public.questions_invites enable row level security;
drop policy if exists "eleve lit ses questions" on public.questions_invites;
create policy "eleve lit ses questions" on public.questions_invites
  for select to authenticated using ((select auth.uid()) = etudiant_id);
drop policy if exists "eleve pose une question" on public.questions_invites;
create policy "eleve pose une question" on public.questions_invites
  for insert to authenticated with check ((select auth.uid()) = etudiant_id and statut = 'nouvelle'
    and (select count(*) from public.questions_invites q where q.etudiant_id = (select auth.uid()) and q.cree_le > now() - interval '1 day') < 5);
drop policy if exists "eleve retire sa question" on public.questions_invites;
create policy "eleve retire sa question" on public.questions_invites
  for delete to authenticated using ((select auth.uid()) = etudiant_id and statut = 'nouvelle');
revoke all on public.questions_invites from anon, authenticated;
grant select, delete on public.questions_invites to authenticated;
grant insert (etudiant_id, question) on public.questions_invites to authenticated;

-- 4. Mails automatiques (fonction « mails » de Supabase) : journal pour ne jamais envoyer deux fois le même mail.
alter table public.candidatures add column if not exists statut_notifie text not null default 'envoyee';
create table if not exists public.mails_envoyes (
  cle text primary key,
  etudiant_id uuid references auth.users (id) on delete cascade,
  envoye_le timestamptz not null default now()
);
alter table public.mails_envoyes enable row level security;
revoke all on public.mails_envoyes from anon, authenticated;
create table if not exists public.offres_connues (
  id text primary key,
  vue_le timestamptz not null default now()
);
alter table public.offres_connues enable row level security;
revoke all on public.offres_connues from anon, authenticated;

-- Appel de la fonction « mails » depuis la base (statut changé, lundi matin, relance quotidienne).
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Jeton secret partagé entre la base et la fonction « mails » (créé une fois, rangé dans le coffre de Supabase).
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'mails_jeton') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'mails_jeton');
  end if;
end $$;
-- Lu seulement par la fonction « mails » (clé service_role), jamais par le site.
create or replace function public.jeton_mails() returns text
language sql security definer stable set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'mails_jeton';
$$;
revoke all on function public.jeton_mails() from public, anon, authenticated;
grant execute on function public.jeton_mails() to service_role;

create or replace function public.appeler_mails(mode text, id bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare jeton text;
begin
  select decrypted_secret into jeton from vault.decrypted_secrets where name = 'mails_jeton';
  if jeton is null then return; end if;
  perform net.http_post(
    url := 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/mails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-impact-jeton', jeton),
    body := jsonb_build_object('mode', mode, 'id', id)
  );
end $$;
revoke all on function public.appeler_mails(text, bigint) from public, anon, authenticated;

create or replace function public.candidature_statut_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut is distinct from old.statut and new.statut <> 'envoyee' then
    perform public.appeler_mails('statut', new.id);
  end if;
  return new;
end $$;
revoke all on function public.candidature_statut_change() from public, anon, authenticated;
drop trigger if exists candidatures_statut_mail on public.candidatures;
create trigger candidatures_statut_mail after update of statut on public.candidatures
  for each row execute function public.candidature_statut_change();

-- Lundi 7 h (heure de Paris en hiver) : nouvelles offres ; chaque jour 10 h : relance des profils incomplets.
select cron.unschedule(jobname) from cron.job where jobname in ('mails-hebdo', 'mails-relance');
select cron.schedule('mails-hebdo', '0 6 * * 1', $$select public.appeler_mails('hebdo')$$);
select cron.schedule('mails-relance', '0 9 * * *', $$select public.appeler_mails('relance')$$);

-- =====================================================================
-- Impact ESTP : lot 5, forum des élèves et question de la semaine
-- Peut être relancé sans risque (il ne supprime aucune donnée). À lancer APRÈS le script 05.
--
-- Forum : réservé aux élèves connectés (les comptes entreprise et les visiteurs ne voient rien).
-- Anonyme à l'écran (« Élève · 4e année · Travaux publics ») ; Impact garde le lien avec le compte pour modérer.
-- Modération (décision de Timo, 4 déc. 2026) :
--   - un sujet ou une réponse qui parle d'une entreprise (rubrique « entreprises » ou sujet lié à une fiche)
--     attend la validation d'Impact (statut en_attente → publie, dans Table Editor) ;
--   - le reste paraît tout de suite ; masqué automatiquement après 3 signalements (statut masque).
-- =====================================================================

-- 0. Qui est élève ? (un profil élève, et pas un compte entreprise)
create or replace function public.est_eleve() returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.etudiants e where e.id = (select auth.uid()))
     and not exists (select 1 from public.entreprises_comptes c where c.id = (select auth.uid()));
$$;
revoke all on function public.est_eleve() from public, anon;
grant execute on function public.est_eleve() to authenticated;

-- Badges donnés à la main par Impact (Table Editor > etudiants)
alter table public.etudiants add column if not exists ambassadeur boolean not null default false;
alter table public.etudiants add column if not exists equipe_impact boolean not null default false;

-- 1. Sujets et réponses
create table if not exists public.forum_sujets (
  id bigint generated always as identity primary key,
  auteur uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rubrique text not null check (rubrique in ('bons-plans', 'entretiens', 'vie-ecole', 'questions-pros', 'entreprises')),
  entreprise_id text not null default '' check (char_length(entreprise_id) <= 120),
  entreprise_nom text not null default '' check (char_length(entreprise_nom) <= 120),
  titre text not null check (char_length(titre) between 5 and 140),
  texte text not null check (char_length(texte) between 10 and 4000),
  statut text not null default 'publie' check (statut in ('publie', 'en_attente', 'masque')),
  signalements integer not null default 0,
  nb_reponses integer not null default 0,
  reponse_pro text not null default '' check (char_length(reponse_pro) <= 4000),
  reponse_pro_auteur text not null default '' check (char_length(reponse_pro_auteur) <= 200),
  cree_le timestamptz not null default now(),
  derniere_activite timestamptz not null default now()
);
comment on table public.forum_sujets is 'Forum élèves. Impact : statut en_attente → publie pour valider, masque pour cacher. reponse_pro + reponse_pro_auteur = réponse d''un invité, mise en avant.';
create index if not exists forum_sujets_activite on public.forum_sujets (derniere_activite desc);

create table if not exists public.forum_reponses (
  id bigint generated always as identity primary key,
  sujet_id bigint not null references public.forum_sujets (id) on delete cascade,
  auteur uuid not null default auth.uid() references auth.users (id) on delete cascade,
  texte text not null check (char_length(texte) between 2 and 3000),
  statut text not null default 'publie' check (statut in ('publie', 'en_attente', 'masque')),
  signalements integer not null default 0,
  utiles integer not null default 0,
  cree_le timestamptz not null default now()
);
create index if not exists forum_reponses_sujet on public.forum_reponses (sujet_id, cree_le);

create table if not exists public.forum_signalements (
  type text not null check (type in ('sujet', 'reponse')),
  message_id bigint not null,
  auteur uuid not null references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (type, message_id, auteur)
);
create table if not exists public.forum_utiles (
  reponse_id bigint not null references public.forum_reponses (id) on delete cascade,
  auteur uuid not null references auth.users (id) on delete cascade,
  primary key (reponse_id, auteur)
);

alter table public.forum_sujets enable row level security;
alter table public.forum_reponses enable row level security;
alter table public.forum_signalements enable row level security;
alter table public.forum_utiles enable row level security;

-- Écriture directe autorisée seulement pour créer (les lectures passent par les fonctions ci-dessous, qui cachent l'auteur).
drop policy if exists "eleve ecrit un sujet" on public.forum_sujets;
create policy "eleve ecrit un sujet" on public.forum_sujets
  for insert to authenticated with check ((select auth.uid()) = auteur and (select public.est_eleve()));
drop policy if exists "eleve ecrit une reponse" on public.forum_reponses;
create policy "eleve ecrit une reponse" on public.forum_reponses
  for insert to authenticated with check ((select auth.uid()) = auteur and (select public.est_eleve()));
revoke all on public.forum_sujets, public.forum_reponses, public.forum_signalements, public.forum_utiles from anon, authenticated;
grant insert (rubrique, entreprise_id, entreprise_nom, titre, texte) on public.forum_sujets to authenticated;
grant insert (sujet_id, texte) on public.forum_reponses to authenticated;

-- Statut à la création, anti-flood, compteurs
create or replace function public.forum_avant_sujet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.forum_sujets s where s.auteur = new.auteur and s.cree_le > now() - interval '1 hour') >= 5 then
    raise exception 'trop de messages, réessaie plus tard';
  end if;
  new.statut := case when new.rubrique = 'entreprises' or new.entreprise_id <> '' then 'en_attente' else 'publie' end;
  new.signalements := 0; new.nb_reponses := 0; new.reponse_pro := ''; new.reponse_pro_auteur := '';
  new.cree_le := now(); new.derniere_activite := now();
  return new;
end $$;
drop trigger if exists forum_sujets_avant on public.forum_sujets;
create trigger forum_sujets_avant before insert on public.forum_sujets for each row execute function public.forum_avant_sujet();

create or replace function public.forum_avant_reponse() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  select * into s from public.forum_sujets where id = new.sujet_id;
  if s is null or s.statut <> 'publie' then raise exception 'sujet introuvable'; end if;
  if (select count(*) from public.forum_reponses r where r.auteur = new.auteur and r.cree_le > now() - interval '1 hour') >= 20 then
    raise exception 'trop de messages, réessaie plus tard';
  end if;
  new.statut := case when s.rubrique = 'entreprises' or s.entreprise_id <> '' then 'en_attente' else 'publie' end;
  new.signalements := 0; new.utiles := 0; new.cree_le := now();
  return new;
end $$;
drop trigger if exists forum_reponses_avant on public.forum_reponses;
create trigger forum_reponses_avant before insert on public.forum_reponses for each row execute function public.forum_avant_reponse();

-- Compteur de réponses et mail à l'auteur du sujet, quand une réponse est (ou devient) publiée.
create or replace function public.forum_apres_reponse() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'publie' and (tg_op = 'INSERT' or old.statut <> 'publie') then
    update public.forum_sujets set nb_reponses = nb_reponses + 1, derniere_activite = now() where id = new.sujet_id;
    perform public.appeler_mails('reponse', new.id);
  elsif tg_op = 'UPDATE' and old.statut = 'publie' and new.statut <> 'publie' then
    update public.forum_sujets set nb_reponses = greatest(nb_reponses - 1, 0) where id = new.sujet_id;
  end if;
  if new.statut = 'en_attente' and tg_op = 'INSERT' then perform public.appeler_mails('moderation', null); end if;
  return new;
end $$;
drop trigger if exists forum_reponses_apres on public.forum_reponses;
create trigger forum_reponses_apres after insert or update of statut on public.forum_reponses for each row execute function public.forum_apres_reponse();

create or replace function public.forum_apres_sujet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'en_attente' then perform public.appeler_mails('moderation', null); end if;
  return new;
end $$;
drop trigger if exists forum_sujets_apres on public.forum_sujets;
create trigger forum_sujets_apres after insert on public.forum_sujets for each row execute function public.forum_apres_sujet();

-- 2. Affichage anonyme de l'auteur, avec ses badges
create or replace function public.forum_signature(u uuid) returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'annee', coalesce(e.annee, ''), 'specialite', coalesce(e.specialite, ''),
    'badges', array_remove(array[
      case when e.equipe_impact then 'equipe' end,
      case when e.ambassadeur then 'ambassadeur' end,
      case when exists (select 1 from public.etudiants f where f.parraine_par = e.code_parrain) then 'parrain' end,
      case when (select coalesce(sum(r.utiles), 0) from public.forum_reponses r where r.auteur = u) >= 10 then 'utile' end
    ], null))
  from public.etudiants e where e.id = u;
$$;
revoke all on function public.forum_signature(uuid) from public, anon, authenticated;

-- 3. Lecture (seulement pour les élèves)
create or replace function public.forum_liste(p_rubrique text default '', p_entreprise text default '', p_limite integer default 30, p_avant timestamptz default null)
returns table (id bigint, rubrique text, entreprise_id text, entreprise_nom text, titre text, extrait text, auteur jsonb, est_moi boolean, statut text, nb_reponses integer, a_reponse_pro boolean, cree_le timestamptz, derniere_activite timestamptz)
language plpgsql security definer stable set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.est_eleve() then return; end if;
  return query
    select s.id, s.rubrique, s.entreprise_id, s.entreprise_nom, s.titre, left(s.texte, 220), public.forum_signature(s.auteur),
           s.auteur = (select auth.uid()), s.statut, s.nb_reponses, s.reponse_pro <> '', s.cree_le, s.derniere_activite
    from public.forum_sujets s
    where (s.statut = 'publie' or s.auteur = (select auth.uid()))
      and (p_rubrique = '' or s.rubrique = p_rubrique)
      and (p_entreprise = '' or s.entreprise_id = p_entreprise)
      and (p_avant is null or s.derniere_activite < p_avant)
    order by s.derniere_activite desc
    limit least(greatest(p_limite, 1), 50);
end $$;
revoke all on function public.forum_liste(text, text, integer, timestamptz) from public, anon;
grant execute on function public.forum_liste(text, text, integer, timestamptz) to authenticated;

create or replace function public.forum_sujet(p_id bigint) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare s record; moi uuid := (select auth.uid());
begin
  if not public.est_eleve() then return null; end if;
  select * into s from public.forum_sujets where id = p_id and (statut = 'publie' or auteur = moi);
  if s is null then return null; end if;
  return jsonb_build_object(
    'id', s.id, 'rubrique', s.rubrique, 'entreprise_id', s.entreprise_id, 'entreprise_nom', s.entreprise_nom,
    'titre', s.titre, 'texte', s.texte, 'statut', s.statut, 'cree_le', s.cree_le,
    'auteur', public.forum_signature(s.auteur), 'est_moi', s.auteur = moi,
    'reponse_pro', s.reponse_pro, 'reponse_pro_auteur', s.reponse_pro_auteur,
    'reponses', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'texte', r.texte, 'statut', r.statut, 'cree_le', r.cree_le, 'utiles', r.utiles,
        'auteur', public.forum_signature(r.auteur), 'est_moi', r.auteur = moi,
        'est_auteur_sujet', r.auteur = s.auteur,
        'a_vote', exists (select 1 from public.forum_utiles u where u.reponse_id = r.id and u.auteur = moi)
      ) order by r.cree_le)
      from public.forum_reponses r where r.sujet_id = s.id and (r.statut = 'publie' or r.auteur = moi)), '[]'::jsonb)
  );
end $$;
revoke all on function public.forum_sujet(bigint) from public, anon;
grant execute on function public.forum_sujet(bigint) to authenticated;

-- 4. Signaler (masqué après 3 signalements) et « utile »
create or replace function public.forum_signaler(p_type text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.est_eleve() or p_type not in ('sujet', 'reponse') then return; end if;
  insert into public.forum_signalements (type, message_id, auteur) values (p_type, p_id, (select auth.uid())) on conflict do nothing;
  if not found then return; end if;
  if p_type = 'sujet' then
    update public.forum_sujets set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 and statut = 'publie' then 'masque' else statut end
      where id = p_id returning signalements into n;
  else
    update public.forum_reponses set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 and statut = 'publie' then 'masque' else statut end
      where id = p_id returning signalements into n;
  end if;
  if n = 3 then perform public.appeler_mails('moderation', null); end if;
end $$;
revoke all on function public.forum_signaler(text, bigint) from public, anon;
grant execute on function public.forum_signaler(text, bigint) to authenticated;

create or replace function public.forum_utile(p_reponse bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare moi uuid := (select auth.uid()); n integer;
begin
  if not public.est_eleve() then return null; end if;
  if exists (select 1 from public.forum_reponses r where r.id = p_reponse and r.auteur = moi) then
    select utiles into n from public.forum_reponses where id = p_reponse; return n;
  end if;
  if exists (select 1 from public.forum_utiles where reponse_id = p_reponse and auteur = moi) then
    delete from public.forum_utiles where reponse_id = p_reponse and auteur = moi;
    update public.forum_reponses set utiles = greatest(utiles - 1, 0) where id = p_reponse returning utiles into n;
  else
    insert into public.forum_utiles (reponse_id, auteur) values (p_reponse, moi);
    update public.forum_reponses set utiles = utiles + 1 where id = p_reponse returning utiles into n;
  end if;
  return n;
end $$;
revoke all on function public.forum_utile(bigint) from public, anon;
grant execute on function public.forum_utile(bigint) to authenticated;

-- Badges de l'élève connecté (colonne de Mon profil)
create or replace function public.mes_badges() returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'premier', exists (select 1 from public.forum_sujets s where s.auteur = (select auth.uid()))
            or exists (select 1 from public.forum_reponses r where r.auteur = (select auth.uid())),
    'messages', (select count(*) from public.forum_sujets s where s.auteur = (select auth.uid()))
              + (select count(*) from public.forum_reponses r where r.auteur = (select auth.uid())),
    'utiles', (select coalesce(sum(r.utiles), 0) from public.forum_reponses r where r.auteur = (select auth.uid())),
    'signature', public.forum_signature((select auth.uid())));
$$;
revoke all on function public.mes_badges() from public, anon;
grant execute on function public.mes_badges() to authenticated;

-- À valider par Impact : select * from public.forum_a_valider;
create or replace view public.forum_a_valider with (security_invoker = true) as
  select 'sujet' as type, s.id, s.titre as quoi, s.texte, s.entreprise_nom, s.statut, s.signalements, s.cree_le from public.forum_sujets s where s.statut <> 'publie'
  union all
  select 'reponse', r.id, (select titre from public.forum_sujets where id = r.sujet_id), r.texte, '', r.statut, r.signalements, r.cree_le from public.forum_reponses r where r.statut <> 'publie'
  order by cree_le desc;
revoke all on public.forum_a_valider from anon, authenticated;

-- 5. Question de la semaine (accueil) : résultats visibles par tous, vote réservé aux élèves connectés.
create table if not exists public.sondages (
  id bigint generated always as identity primary key,
  question jsonb not null,             -- {"fr": "...", "en": "...", "it": "...", "de": "..."}
  choix jsonb not null,                -- [{"fr": "...", "en": "...", ...}, ...] (2 à 6 choix)
  actif boolean not null default false,
  cree_le timestamptz not null default now()
);
comment on table public.sondages is 'Question de la semaine sur l''accueil. Une seule ligne avec actif = true à la fois.';
create table if not exists public.sondage_votes (
  sondage_id bigint not null references public.sondages (id) on delete cascade,
  auteur uuid not null references auth.users (id) on delete cascade,
  choix integer not null check (choix between 0 and 5),
  cree_le timestamptz not null default now(),
  primary key (sondage_id, auteur)
);
alter table public.sondages enable row level security;
alter table public.sondage_votes enable row level security;
revoke all on public.sondages, public.sondage_votes from anon, authenticated;

create or replace function public.sondage_actuel() returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'question', s.question, 'choix', s.choix,
    'votes', (select coalesce(jsonb_agg(n order by i), '[]'::jsonb) from (
        select i, (select count(*) from public.sondage_votes v where v.sondage_id = s.id and v.choix = i) as n
        from generate_series(0, jsonb_array_length(s.choix) - 1) as i) t),
    'mon_choix', (select v.choix from public.sondage_votes v where v.sondage_id = s.id and v.auteur = (select auth.uid())))
  from public.sondages s where s.actif order by s.cree_le desc limit 1;
$$;
revoke all on function public.sondage_actuel() from public;
grant execute on function public.sondage_actuel() to anon, authenticated;

create or replace function public.sondage_voter(p_choix integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if not public.est_eleve() then raise exception 'réservé aux élèves'; end if;
  select * into s from public.sondages where actif order by cree_le desc limit 1;
  if s is null or p_choix < 0 or p_choix >= jsonb_array_length(s.choix) then raise exception 'choix invalide'; end if;
  insert into public.sondage_votes (sondage_id, auteur, choix) values (s.id, (select auth.uid()), p_choix)
    on conflict (sondage_id, auteur) do update set choix = excluded.choix, cree_le = now();
  return public.sondage_actuel();
end $$;
revoke all on function public.sondage_voter(integer) from public, anon;
grant execute on function public.sondage_voter(integer) to authenticated;

-- Première question (Impact peut la changer dans Table Editor > sondages)
insert into public.sondages (question, choix, actif)
select '{"fr": "Qu''est-ce qui compte le plus pour choisir ton stage ?", "en": "What matters most when choosing your internship?", "it": "Cosa conta di più nella scelta del tuo stage?", "de": "Was zählt für dich bei der Wahl deines Praktikums am meisten?"}'::jsonb,
       '[{"fr": "Les missions", "en": "The tasks", "it": "Le mansioni", "de": "Die Aufgaben"},
         {"fr": "L''entreprise", "en": "The company", "it": "L''azienda", "de": "Das Unternehmen"},
         {"fr": "La gratification", "en": "The pay", "it": "Il rimborso", "de": "Die Vergütung"},
         {"fr": "Le lieu", "en": "The location", "it": "Il luogo", "de": "Der Ort"}]'::jsonb,
       true
where not exists (select 1 from public.sondages);

-- =====================================================================
-- Impact ESTP : lot 6, profil vérifié, « J'y vais » aux évènements, statistiques
-- Peut être relancé sans risque. À lancer APRÈS les scripts 05 et 06.
-- =====================================================================

-- 1. Badge « Profil vérifié » : coché à la main par Impact (Table Editor > etudiants > verifie).
alter table public.etudiants add column if not exists verifie boolean not null default false;
-- L'élève ne peut pas se vérifier lui-même : la valeur reste celle d'Impact.
create or replace function public.verifie_fige() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.verifie := false;
    else new.verifie := old.verifie; new.ambassadeur := old.ambassadeur; new.equipe_impact := old.equipe_impact;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists etudiants_verifie on public.etudiants;
create trigger etudiants_verifie before insert or update on public.etudiants
  for each row execute function public.verifie_fige();

-- 2. « J'y vais » sur les évènements de l'agenda (rappel par mail la veille)
create table if not exists public.evenements_participants (
  evenement_id text not null check (char_length(evenement_id) between 1 and 120),
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (evenement_id, etudiant_id)
);
alter table public.evenements_participants enable row level security;
drop policy if exists "eleve gere ses evenements" on public.evenements_participants;
create policy "eleve gere ses evenements" on public.evenements_participants
  for all to authenticated using ((select auth.uid()) = etudiant_id) with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()));
revoke all on public.evenements_participants from anon, authenticated;
grant select, delete on public.evenements_participants to authenticated;
grant insert (evenement_id, etudiant_id) on public.evenements_participants to authenticated;

-- Nombre d'élèves inscrits par évènement (visible de tous : pas de noms).
create or replace function public.evenements_compteurs() returns table (evenement_id text, n bigint)
language sql security definer stable set search_path = '' as $$
  select evenement_id, count(*) from public.evenements_participants group by evenement_id;
$$;
revoke all on function public.evenements_compteurs() from public;
grant execute on function public.evenements_compteurs() to anon, authenticated;

-- 3. Statistiques pour Impact (SQL Editor : select * from statistiques;)
create or replace view public.statistiques with (security_invoker = true) as
  select 'Élèves inscrits' as indicateur, count(*)::text as valeur from public.etudiants
  union all select 'Inscrits ces 7 derniers jours', count(*)::text from public.etudiants where cree_le > now() - interval '7 days'
  union all select 'Profils complets (CV + présentation)', count(*)::text from public.etudiants where cv_nom <> '' and presentation <> ''
  union all select 'Profils visibles par les entreprises', count(*)::text from public.etudiants where visible_entreprises
  union all select 'Profils vérifiés', count(*)::text from public.etudiants where verifie
  union all select 'Candidatures en un clic', count(*)::text from public.candidatures
  union all select 'Sujets du forum', count(*)::text from public.forum_sujets
  union all select 'Réponses du forum', count(*)::text from public.forum_reponses
  union all select 'Inscrits grâce au parrainage', count(*)::text from public.etudiants where parraine_par <> ''
  union all select 'Votes à la question de la semaine', count(*)::text from public.sondage_votes;
revoke all on public.statistiques from anon, authenticated;

create or replace view public.statistiques_ecoles with (security_invoker = true) as
  select coalesce(nullif(ecole_autre, ''), nullif(ecole, ''), '(non renseignée)') as ecole, count(*) as eleves,
         count(*) filter (where visible_entreprises) as visibles
  from public.etudiants group by 1 order by 2 desc;
revoke all on public.statistiques_ecoles from anon, authenticated;

create or replace view public.statistiques_specialites with (security_invoker = true) as
  select coalesce(nullif(specialite, ''), '(non renseignée)') as specialite, annee, count(*) as eleves
  from public.etudiants group by 1, 2 order by 3 desc;
revoke all on public.statistiques_specialites from anon, authenticated;

create or replace view public.statistiques_semaines with (security_invoker = true) as
  select date_trunc('week', cree_le)::date as semaine, count(*) as nouveaux_inscrits
  from public.etudiants group by 1 order by 1 desc;
revoke all on public.statistiques_semaines from anon, authenticated;
