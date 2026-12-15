-- 32. Groupe WhatsApp des assos (Timo, 15 déc. 2026)
-- L'équipe d'une asso peut mettre le lien d'invitation de son groupe WhatsApp (Gérer > Page) ;
-- la page de l'asso affiche alors « Rejoindre le groupe WhatsApp ».
-- Lien lisible seulement par les comptes connectés (les élèves ESTP vérifiés voient les assos, SQL 31), jamais par les visiteurs.
-- À coller dans Supabase > SQL Editor > New query, puis Run.

alter table public.assos add column if not exists whatsapp text not null default ''
  check (whatsapp = '' or whatsapp ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9_-]{8,64}$');

grant select (whatsapp) on public.assos to authenticated;
grant update (whatsapp) on public.assos to authenticated;

notify pgrst, 'reload schema';
