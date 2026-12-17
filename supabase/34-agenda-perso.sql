-- =====================================================================
-- Impact ESTP : « Mon calendrier perso » dans l'agenda et pseudo (demande de Timo, 17 déc. 2026).
-- L'élève colle le lien secret iCal de son Google Agenda, Outlook ou iCloud : ses évènements perso
-- s'affichent dans l'agenda d'Impact, à côté de ses cours et des évènements des assos.
-- Ce lien est personnel : seul l'élève peut le lire ou le changer (même principe que agendas_eleves, SQL 15).
-- La fonction Supabase « agenda » (appelée avec ?source=perso) lit le calendrier côté serveur.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================
create table if not exists public.agendas_perso (
  etudiant_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https://[A-Za-z0-9.-]+/[^\s<>"]*$' and char_length(url) <= 600),
  cree_le timestamptz not null default now()
);
comment on table public.agendas_perso is 'Lien privé du calendrier personnel de chaque élève (Google, Outlook, iCloud). Lu seulement par l''élève et par la fonction agenda.';
alter table public.agendas_perso enable row level security;

drop policy if exists "eleve gere son calendrier perso" on public.agendas_perso;
create policy "eleve gere son calendrier perso" on public.agendas_perso
  for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));
revoke all on public.agendas_perso from anon, authenticated;
grant select, delete on public.agendas_perso to authenticated;
grant insert (etudiant_id, url) on public.agendas_perso to authenticated;
grant update (url) on public.agendas_perso to authenticated;

-- ---------------------------------------------------------------------
-- Pseudo choisi à la première connexion (Timo, 17 déc.) : 3 à 20 caractères (lettres, chiffres, _ . -),
-- unique sans tenir compte des majuscules. Servira aux parcours (classements) sans montrer le vrai nom.
-- ---------------------------------------------------------------------
alter table public.etudiants add column if not exists pseudo text;
alter table public.etudiants drop constraint if exists etudiants_pseudo_format;
alter table public.etudiants add constraint etudiants_pseudo_format check (pseudo is null or pseudo ~ '^[[:alnum:]_.-]{3,20}$');
create unique index if not exists etudiants_pseudo_unique on public.etudiants (lower(pseudo));

-- Vérification : doit afficher « agendas_perso et pseudo prêts ».
select 'agendas_perso et pseudo prêts' as resultat
where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'agendas_perso')
  and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'etudiants' and column_name = 'pseudo');
