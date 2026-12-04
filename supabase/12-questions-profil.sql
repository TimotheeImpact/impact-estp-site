-- 12 : réponses facultatives du profil (pourquoi toi, spécialisation, façon d'apprendre) et idée jointe à une candidature.
-- Visibles par Impact, et par les entreprises clientes seulement pour les profils visibles / candidatures transmises (règles existantes).
alter table public.etudiants add column if not exists q_pourquoi text not null default '' check (char_length(q_pourquoi) <= 600);
alter table public.etudiants add column if not exists q_specialite text not null default '' check (char_length(q_specialite) <= 600);
alter table public.etudiants add column if not exists q_apprendre text not null default '' check (char_length(q_apprendre) <= 600);
alter table public.candidatures add column if not exists idee text not null default '' check (char_length(idee) <= 600);
grant insert (idee) on public.candidatures to authenticated;
notify pgrst, 'reload schema';
select 'ok' as resultat;
