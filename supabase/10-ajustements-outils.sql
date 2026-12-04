-- =====================================================================
-- Impact ESTP : ajustements du 2026-12-04 au soir. Peut être relancé sans risque.
-- 1. Tout compte connecté qui n'est pas un compte entreprise compte comme élève (vote, forum, baromètre…),
--    même s'il n'a pas encore enregistré sa fiche profil (sinon : erreur « réservé aux élèves »).
-- 2. Baromètre : aussi pour les emplois (premier emploi CDI/CDD, VIE), montant jusqu'à 15 000 €/mois brut.
-- 3. Mentorat : 3 questions obligatoires + texte libre, donc message plus long (3 000 caractères).
-- =====================================================================
create or replace function public.est_eleve() returns boolean
language sql security definer stable set search_path = '' as $$
  select (select auth.uid()) is not null
     and not exists (select 1 from public.entreprises_comptes c where c.id = (select auth.uid()));
$$;
revoke all on function public.est_eleve() from public, anon;
grant execute on function public.est_eleve() to authenticated;

alter table public.gratifications drop constraint if exists gratifications_type_stage_check;
alter table public.gratifications add constraint gratifications_type_stage_check
  check (type_stage in ('ouvrier', 'assistant', 'ingenieur', 'cesure', 'alternance', 'emploi', 'vie'));
alter table public.gratifications drop constraint if exists gratifications_montant_check;
alter table public.gratifications add constraint gratifications_montant_check check (montant between 0 and 15000);

alter table public.mentorat_demandes drop constraint if exists mentorat_demandes_message_check;
alter table public.mentorat_demandes add constraint mentorat_demandes_message_check check (char_length(message) between 10 and 3000);
alter table public.mentorat_demandes drop constraint if exists mentorat_demandes_domaine_check;
alter table public.mentorat_demandes add constraint mentorat_demandes_domaine_check check (char_length(domaine) <= 160);

select 'ok' as resultat;
