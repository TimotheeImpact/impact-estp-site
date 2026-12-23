-- ============================================================
-- 51. Droits techniques resserrés (sécurité, 23 déc. 2026)
-- À coller dans Supabase > SQL Editor > New query > Run. Peut être relancé sans risque.
-- Les règles RLS protègent déjà chaque ligne ; ce fichier retire en plus les droits dont le site ne se sert jamais.
-- Aucune donnée n'est modifiée ni supprimée.
-- ============================================================
begin;

-- 1. Tables des assos réservées aux comptes connectés : plus aucun droit pour un visiteur sans compte.
revoke all on table public.assos_invitations_mails, public.assos_roles_demandes,
  public.tresor_budgets, public.tresor_lignes, public.tresor_notes from anon;

-- 2. Vider une table, poser un déclencheur ou une référence : jamais utile depuis le site.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- 3. Les compteurs d'identifiants : un visiteur sans compte n'écrit dans aucune table.
revoke all on all sequences in schema public from anon;

-- 4. Les fonctions internes des déclencheurs ne s'appellent pas depuis le site (les déclencheurs marchent toujours).
do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
    where pronamespace = 'public'::regnamespace and prorettype = 'pg_catalog.trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- 5. Pareil pour les prochaines tables : fermées aux visiteurs tant qu'on ne les ouvre pas exprès.
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon;

commit;

-- Contrôle : les trois nombres doivent être à 0.
select
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and grantee in ('anon', 'authenticated') and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')) as droits_en_trop,
  (select count(*) from information_schema.role_table_grants where table_schema = 'public'
    and grantee = 'anon' and privilege_type <> 'SELECT') as ecriture_visiteur,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prorettype = 'pg_catalog.trigger'::regtype
    and has_function_privilege('anon', oid, 'execute')) as fonctions_internes;
