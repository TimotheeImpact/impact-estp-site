-- =====================================================================
-- Impact ESTP : SQL 61 (Timo, 25 déc. 2026) : comptes inactifs depuis deux ans (promesse de la politique de confidentialité).
--   1. Au bout de 23 mois sans ouvrir l'appli ni le site connecté : un mail d'avertissement.
--   2. Au bout de 24 mois, et au moins 30 jours après ce mail : le compte et ses fichiers sont supprimés.
--   Il suffit de rouvrir l'appli, connecté, pour tout annuler.
-- L'envoi et la suppression sont faits par la fonction « mails » (mode « inactifs »), chaque nuit, 50 comptes au plus.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque. Ne supprime rien.
-- =====================================================================
begin;

-- Un avertissement par compte. Lu et écrit seulement par la fonction « mails ».
create table if not exists public.comptes_avertis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  averti_le timestamptz not null default now()
);
alter table public.comptes_avertis enable row level security;
revoke all on public.comptes_avertis from anon, authenticated;
grant select, insert, update, delete on public.comptes_avertis to service_role;
comment on table public.comptes_avertis is 'Comptes inactifs prévenus par mail avant suppression (SQL 61).';

-- Dernier signe de vie. L'appli garde la session ouverte : last_sign_in_at ne suffit pas, la session se renouvelle sans nouvelle connexion.
create or replace function public.compte_vu_le(p_user uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(u.created_at, u.last_sign_in_at,
    (select max(greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc')) from auth.sessions s where s.user_id = u.id))
  from auth.users u
  where u.id = p_user;
$$;
revoke all on function public.compte_vu_le(uuid) from public, anon, authenticated;
grant execute on function public.compte_vu_le(uuid) to service_role;

-- Ce qu'il y a à faire aujourd'hui : « avertir » ou « supprimer ». Le compte de démonstration n'est jamais concerné.
create or replace function public.comptes_inactifs() returns table (user_id uuid, etape text)
language sql stable security definer set search_path = '' as $$
  select x.id, x.etape from (
    select u.id, public.compte_vu_le(u.id) as vu, a.averti_le,
      case
        when a.averti_le is not null and a.averti_le > public.compte_vu_le(u.id)
          then case when public.compte_vu_le(u.id) < now() - interval '24 months' and a.averti_le < now() - interval '30 days' then 'supprimer' end
        else 'avertir'
      end as etape
    from auth.users u
    left join public.comptes_avertis a on a.user_id = u.id
    where u.created_at < now() - interval '23 months' and not public.est_demo_id(u.id)
  ) x
  where x.etape is not null and x.vu < now() - interval '23 months'
  order by x.vu
  limit 50;
$$;
revoke all on function public.comptes_inactifs() from public, anon, authenticated;
grant execute on function public.comptes_inactifs() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'comptes-inactifs';
    perform cron.schedule('comptes-inactifs', '40 3 * * *', $c$select public.appeler_mails('inactifs')$c$);
  end if;
end $$;

commit;

select 'SQL 61 en place' as resultat, (select count(*) from public.comptes_inactifs()) as comptes_concernes;
