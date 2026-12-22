-- 41 : baromètre des stages, durée en semaines (Timo, 22 déc 2026).
-- La colonne « mois » reste pour les anciennes versions de l'appli, mais n'est plus obligatoire.
alter table public.gratifications add column if not exists semaines integer;
alter table public.gratifications drop constraint if exists gratifications_semaines_ok;
alter table public.gratifications add constraint gratifications_semaines_ok check (semaines is null or semaines between 1 and 156);
alter table public.gratifications alter column mois drop not null;
grant insert (semaines), select (semaines) on public.gratifications to authenticated;
