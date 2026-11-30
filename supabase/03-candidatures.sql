-- =====================================================================
-- Impact ESTP : lot 2, postuler en un clic
-- À coller une seule fois dans Supabase : SQL Editor > New query > Run. Peut être relancé sans risque.
-- =====================================================================

-- Une ligne par candidature : un élève connecté postule à une offre Impact ou à une entreprise d'interview.
-- Le profil et le CV de l'élève restent dans « etudiants » et dans le dossier « cv » : Impact les transmet à l'entreprise.
create table if not exists public.candidatures (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null references public.etudiants (id) on delete cascade,
  cible_type text not null check (cible_type in ('offre', 'entreprise')),
  cible_id text not null check (char_length(cible_id) between 1 and 120),
  cible_nom text not null default '' check (char_length(cible_nom) <= 200),
  page text not null default '' check (char_length(page) <= 300),
  message text not null default '' check (char_length(message) <= 600),
  statut text not null default 'envoyee' check (statut in ('envoyee', 'transmise', 'entretien', 'retenue', 'non_retenue')),
  cree_le timestamptz not null default now(),
  unique (etudiant_id, cible_type, cible_id)
);

comment on table public.candidatures is 'Candidatures « en un clic » des élèves. Statut à changer à la main par Impact : envoyee, transmise, entretien, retenue, non_retenue.';
create index if not exists candidatures_cree_le on public.candidatures (cree_le desc);

alter table public.candidatures enable row level security;

-- L'élève voit ses candidatures et peut en créer (seulement s'il a un profil, et toujours au statut « envoyee »).
drop policy if exists "eleve lit ses candidatures" on public.candidatures;
create policy "eleve lit ses candidatures" on public.candidatures
  for select to authenticated using ((select auth.uid()) = etudiant_id);

drop policy if exists "eleve postule" on public.candidatures;
create policy "eleve postule" on public.candidatures
  for insert to authenticated
  with check ((select auth.uid()) = etudiant_id and statut = 'envoyee');

-- L'élève peut retirer une candidature tant qu'Impact ne l'a pas encore transmise.
drop policy if exists "eleve retire sa candidature" on public.candidatures;
create policy "eleve retire sa candidature" on public.candidatures
  for delete to authenticated using ((select auth.uid()) = etudiant_id and statut = 'envoyee');

revoke all on public.candidatures from anon;
revoke all on public.candidatures from authenticated;
grant select, delete on public.candidatures to authenticated;
grant insert (etudiant_id, cible_type, cible_id, cible_nom, page, message) on public.candidatures to authenticated;
