-- 13. Réparation (2026-12-05) : « infinite recursion detected in policy ».
-- Une règle RLS ne peut pas compter les lignes de sa propre table. On compte dans des fonctions « security definer ».
-- Concerne : questions aux invités (5 par jour), gratifications (10 max), demandes de mentorat (3 en cours).

create or replace function public.nb_questions_jour() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.questions_invites q where q.etudiant_id = (select auth.uid()) and q.cree_le > now() - interval '1 day';
$$;
create or replace function public.nb_gratifications() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.gratifications g where g.etudiant_id = (select auth.uid());
$$;
create or replace function public.nb_mentorats_en_cours() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.mentorat_demandes d where d.etudiant_id = (select auth.uid()) and d.statut = 'nouvelle';
$$;
revoke all on function public.nb_questions_jour(), public.nb_gratifications(), public.nb_mentorats_en_cours() from public, anon;
grant execute on function public.nb_questions_jour(), public.nb_gratifications(), public.nb_mentorats_en_cours() to authenticated;

drop policy if exists "eleve pose une question" on public.questions_invites;
create policy "eleve pose une question" on public.questions_invites
  for insert to authenticated with check ((select auth.uid()) = etudiant_id and statut = 'nouvelle' and (select public.nb_questions_jour()) < 5);

drop policy if exists "eleve declare" on public.gratifications;
create policy "eleve declare" on public.gratifications for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and (select public.est_eleve()) and (select public.nb_gratifications()) < 10);

drop policy if exists "eleve demande" on public.mentorat_demandes;
create policy "eleve demande" on public.mentorat_demandes for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'nouvelle' and (select public.est_inscrit()) and (select public.nb_mentorats_en_cours()) < 3);

notify pgrst, 'reload schema';
