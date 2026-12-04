-- Chiffres de la communauté pour le message de bienvenue de Mon profil (lancé le 2026-12-04).
create or replace function public.communaute_chiffres() returns jsonb
language sql security definer stable set search_path = '' as $$
  select jsonb_build_object(
    'eleves', (select count(*) from public.etudiants),
    'semaine', (select count(*) from public.etudiants where cree_le > now() - interval '7 days'),
    'sujets_semaine', (select count(*) from public.forum_sujets where statut = 'publie' and cree_le > now() - interval '7 days'));
$$;
revoke all on function public.communaute_chiffres() from public;
grant execute on function public.communaute_chiffres() to anon, authenticated;
