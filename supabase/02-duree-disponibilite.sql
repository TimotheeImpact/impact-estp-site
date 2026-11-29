-- Impact ESTP : ajout du 29 novembre 2026 (disponibilité plus précise : mois, année et durée)
-- À coller dans Supabase : SQL Editor > New query > Run. Sans risque, peut être relancé.
alter table public.etudiants add column if not exists duree text not null default '' check (char_length(duree) <= 60);
comment on column public.etudiants.disponibilite is 'Début de disponibilité au format AAAA-MM';
comment on column public.etudiants.duree is 'Durée souhaitée : 1 à 2 mois, 3 à 4 mois, 5 à 6 mois, Plus de 6 mois, Alternance, Emploi';
