-- =====================================================================
-- Impact ESTP : pages entreprise personnalisables (demande de Timo, 2026-12-06).
-- Principe : Impact garde la main sur le logo et la description de la fiche (fichiers du site).
-- En dessous, des encarts vides que l'entreprise remplit elle-même depuis son espace :
--   une journée chez nous, nos métiers, nos projets, les profils recherchés, comment on recrute,
--   en chiffres, où nous rencontrer, nos actualités, pour aller plus loin.
-- Plus deux briques de communauté :
--   * les élèves posent des questions à l'entreprise : Impact les relit avant parution
--     (même règle que le forum pour les messages sur une entreprise), puis l'entreprise répond ;
--   * les élèves peuvent « suivre » une entreprise (compteur visible, base des futures notifications).
-- Qui peut écrire : un compte entreprise validé par Impact (statut = valide) relié à sa fiche (entreprise_id).
-- L'accès au vivier n'est pas nécessaire pour personnaliser sa page.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================

-- 0. La fiche que ce compte entreprise a le droit de modifier ('' sinon).
create or replace function public.ma_fiche_entreprise() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.entreprise_id from public.entreprises_comptes c
    where c.id = auth.uid() and c.statut = 'valide' and c.entreprise_id <> ''
  ), '');
$$;
revoke all on function public.ma_fiche_entreprise() from public, anon;
grant execute on function public.ma_fiche_entreprise() to authenticated;

-- 1. Les encarts
create table if not exists public.entreprises_encarts (
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  type text not null check (type in ('journee', 'metiers', 'projets', 'profils', 'recrutement', 'chiffres', 'rencontrer', 'actu', 'liens')),
  titre text not null default '' check (char_length(titre) <= 80),
  texte text not null default '' check (char_length(texte) <= 1500),
  lien text not null default '' check (lien = '' or (lien ~ '^https://[^\s<>"]+$' and char_length(lien) <= 300)),
  lien_texte text not null default '' check (char_length(lien_texte) <= 60),
  masque boolean not null default false,
  modifie_le timestamptz not null default now(),
  primary key (entreprise_id, type)
);
comment on table public.entreprises_encarts is
  'Encarts remplis par les entreprises sur leur fiche. Impact : masque = true pour cacher un encart sans le supprimer.';
alter table public.entreprises_encarts enable row level security;

drop policy if exists "entreprise lit ses encarts" on public.entreprises_encarts;
create policy "entreprise lit ses encarts" on public.entreprises_encarts
  for select to authenticated using (entreprise_id = (select public.ma_fiche_entreprise()));
drop policy if exists "entreprise cree ses encarts" on public.entreprises_encarts;
create policy "entreprise cree ses encarts" on public.entreprises_encarts
  for insert to authenticated with check (entreprise_id <> '' and entreprise_id = (select public.ma_fiche_entreprise()) and not masque);
drop policy if exists "entreprise modifie ses encarts" on public.entreprises_encarts;
create policy "entreprise modifie ses encarts" on public.entreprises_encarts
  for update to authenticated
  using (entreprise_id = (select public.ma_fiche_entreprise()))
  with check (entreprise_id = (select public.ma_fiche_entreprise()));
drop policy if exists "entreprise vide ses encarts" on public.entreprises_encarts;
create policy "entreprise vide ses encarts" on public.entreprises_encarts
  for delete to authenticated using (entreprise_id = (select public.ma_fiche_entreprise()));

revoke all on public.entreprises_encarts from anon, authenticated;
grant select, delete on public.entreprises_encarts to authenticated;
grant insert (entreprise_id, type, titre, texte, lien, lien_texte) on public.entreprises_encarts to authenticated;
grant update (titre, texte, lien, lien_texte) on public.entreprises_encarts to authenticated;

create or replace function public.encarts_date() returns trigger
language plpgsql set search_path = '' as $$
begin new.modifie_le := now(); return new; end $$;
drop trigger if exists entreprises_encarts_date on public.entreprises_encarts;
create trigger entreprises_encarts_date before insert or update on public.entreprises_encarts
  for each row execute function public.encarts_date();

-- 2. Questions des élèves à l'entreprise
create table if not exists public.entreprises_questions (
  id bigint generated always as identity primary key,
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  auteur uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question text not null check (char_length(question) between 10 and 500),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'publiee', 'masquee')),
  reponse text not null default '' check (char_length(reponse) <= 2000),
  repondu_le timestamptz,
  cree_le timestamptz not null default now()
);
comment on table public.entreprises_questions is
  'Questions des élèves sur les fiches entreprise. Impact : statut en_attente → publiee pour valider, masquee pour cacher. L''entreprise répond ensuite depuis son espace.';
create index if not exists entreprises_questions_fiche on public.entreprises_questions (entreprise_id, cree_le desc);
alter table public.entreprises_questions enable row level security;

drop policy if exists "eleve pose une question a une entreprise" on public.entreprises_questions;
create policy "eleve pose une question a une entreprise" on public.entreprises_questions
  for insert to authenticated with check ((select auth.uid()) = auteur and (select public.est_inscrit()));
drop policy if exists "eleve lit ses questions entreprise" on public.entreprises_questions;
create policy "eleve lit ses questions entreprise" on public.entreprises_questions
  for select to authenticated using ((select auth.uid()) = auteur);
revoke all on public.entreprises_questions from anon, authenticated;
grant select on public.entreprises_questions to authenticated;
grant insert (entreprise_id, question) on public.entreprises_questions to authenticated;

-- Statut forcé à la création + anti-flood (5 questions par jour et par élève).
create or replace function public.questions_entreprise_avant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.entreprises_questions q where q.auteur = new.auteur and q.cree_le > now() - interval '1 day') >= 5 then
    raise exception 'trop de questions aujourd''hui, réessaie demain';
  end if;
  new.statut := 'en_attente'; new.reponse := ''; new.repondu_le := null; new.cree_le := now();
  return new;
end $$;
drop trigger if exists entreprises_questions_avant on public.entreprises_questions;
create trigger entreprises_questions_avant before insert on public.entreprises_questions
  for each row execute function public.questions_entreprise_avant();

-- L'entreprise répond à une question publiée sur sa fiche (texte vide = retirer sa réponse).
create or replace function public.entreprise_repondre(p_id bigint, p_reponse text) returns void
language plpgsql security definer set search_path = '' as $$
declare f text := public.ma_fiche_entreprise(); r text := trim(coalesce(p_reponse, ''));
begin
  if f = '' then raise exception 'reserve aux entreprises validees'; end if;
  if char_length(r) > 2000 then raise exception 'reponse trop longue'; end if;
  update public.entreprises_questions
     set reponse = r, repondu_le = case when r = '' then null else now() end
   where id = p_id and entreprise_id = f and statut = 'publiee';
  if not found then raise exception 'question introuvable'; end if;
end $$;
revoke all on function public.entreprise_repondre(bigint, text) from public, anon;
grant execute on function public.entreprise_repondre(bigint, text) to authenticated;

-- 3. Suivre une entreprise
create table if not exists public.entreprises_abonnes (
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  cree_le timestamptz not null default now(),
  primary key (etudiant_id, entreprise_id)
);
comment on table public.entreprises_abonnes is 'Élèves qui suivent une entreprise (bouton « Suivre » de la fiche).';
alter table public.entreprises_abonnes enable row level security;
drop policy if exists "eleve gere ses abonnements" on public.entreprises_abonnes;
create policy "eleve gere ses abonnements" on public.entreprises_abonnes
  for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));
revoke all on public.entreprises_abonnes from anon, authenticated;
grant select, delete on public.entreprises_abonnes to authenticated;
grant insert (etudiant_id, entreprise_id) on public.entreprises_abonnes to authenticated;

-- 4. Tout ce qu'affiche une fiche, en un seul appel, pour tout le monde (même sans compte).
-- Ne renvoie jamais l'auteur d'une question.
create or replace function public.page_entreprise(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'encarts', coalesce((
      select jsonb_agg(jsonb_build_object('type', e.type, 'titre', e.titre, 'texte', e.texte, 'lien', e.lien, 'lien_texte', e.lien_texte, 'modifie_le', e.modifie_le))
      from public.entreprises_encarts e where e.entreprise_id = p_slug and not e.masque and (e.texte <> '' or e.lien <> '')
    ), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(x order by x->>'cree_le' desc) from (
        select jsonb_build_object('id', q.id, 'question', q.question, 'reponse', q.reponse, 'repondu_le', q.repondu_le, 'cree_le', q.cree_le) as x
        from public.entreprises_questions q where q.entreprise_id = p_slug and q.statut = 'publiee'
        order by q.cree_le desc limit 30
      ) s
    ), '[]'::jsonb),
    'abonnes', (select count(*) from public.entreprises_abonnes a where a.entreprise_id = p_slug),
    'je_suis', exists (select 1 from public.entreprises_abonnes a where a.entreprise_id = p_slug and a.etudiant_id = auth.uid())
  );
$$;
revoke all on function public.page_entreprise(text) from public;
grant execute on function public.page_entreprise(text) to anon, authenticated;

-- 5. Pour l'espace entreprise : les questions publiées sur sa fiche et le nombre d'abonnés.
create or replace function public.ma_page_entreprise() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.ma_fiche_entreprise() = '' then null else jsonb_build_object(
    'fiche', public.ma_fiche_entreprise(),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'reponse', q.reponse, 'cree_le', q.cree_le) order by q.cree_le desc)
      from public.entreprises_questions q where q.entreprise_id = public.ma_fiche_entreprise() and q.statut = 'publiee'
    ), '[]'::jsonb),
    'en_attente', (select count(*) from public.entreprises_questions q where q.entreprise_id = public.ma_fiche_entreprise() and q.statut = 'en_attente'),
    'abonnes', (select count(*) from public.entreprises_abonnes a where a.entreprise_id = public.ma_fiche_entreprise())
  ) end;
$$;
revoke all on function public.ma_page_entreprise() from public, anon;
grant execute on function public.ma_page_entreprise() to authenticated;
