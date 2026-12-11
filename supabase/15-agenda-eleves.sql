-- =====================================================================
-- Impact ESTP : « Mon agenda » dans Mon profil (demande de Timo, 2026-12-06).
-- L'élève colle le lien de son emploi du temps MyESTP (MyESTP > emploi du temps > exporter :
-- un lien https://connecteur.alcuin.com/ADS/ESTP.mvc/api/ics/…). Ce lien est personnel :
-- seul l'élève peut le lire ou le changer. La fonction Supabase « agenda » lit le calendrier
-- côté serveur et renvoie les cours des deux prochaines semaines, affichés avec les évènements Impact.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================
create table if not exists public.agendas_eleves (
  etudiant_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https://[A-Za-z0-9.-]+/[^\s<>"]*$' and char_length(url) <= 400),
  cree_le timestamptz not null default now()
);
comment on table public.agendas_eleves is 'Lien privé de l''emploi du temps de chaque élève (MyESTP / Alcuin). Lu seulement par l''élève et par la fonction agenda.';
alter table public.agendas_eleves enable row level security;

drop policy if exists "eleve gere son agenda" on public.agendas_eleves;
create policy "eleve gere son agenda" on public.agendas_eleves
  for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));
revoke all on public.agendas_eleves from anon, authenticated;
grant select, delete on public.agendas_eleves to authenticated;
grant insert (etudiant_id, url) on public.agendas_eleves to authenticated;
grant update (url) on public.agendas_eleves to authenticated;
