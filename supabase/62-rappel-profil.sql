-- =====================================================================
-- Impact ESTP : SQL 62 (candidatures, demande de Timo du 25 déc. 2026).
-- Rappel de profil : une seule fois par élève, 2 jours après l'inscription, s'il n'a pas dit son école,
-- son année et ce qu'il cherche. Un mail, et une notification s'il les a activées.
-- Remet aussi en route le mail de la veille des évènements « J'y vais » : le SQL 39 avait repris le nom de sa tâche.
-- RIEN NE PART AVANT LE 2 JANVIER 2027 À 11 H (vacances de Noël) : vérifié ici et dans les deux fonctions.
-- À coller dans Supabase : SQL Editor > New query > Run. Peut être relancé sans risque.
-- =====================================================================
begin;

-- Élèves à prévenir. Jamais : adresse non confirmée, compte entreprise, équipe de l'école, compte de démonstration.
create or replace function public.profils_a_rappeler() returns table (user_id uuid)
language sql stable security definer set search_path = '' as $$
  select u.id
  from auth.users u
  left join public.etudiants e on e.id = u.id
  where now() >= timestamptz '2027-01-02 11:00 Europe/Paris'
    and u.created_at < now() - interval '2 days'
    and u.email_confirmed_at is not null
    and (e.id is null or e.ecole = '' or e.annee = '' or cardinality(e.recherche) = 0)
    and not public.est_demo_id(u.id)
    and not exists (select 1 from public.entreprises_comptes x where x.id = u.id)
    and not exists (select 1 from public.admin_roles x where x.user_id = u.id)
    and not exists (select 1 from public.admin_demandes x where x.user_id = u.id)
    and not exists (select 1 from public.admin_outils x where x.user_id = u.id)
    and not exists (select 1 from public.admin_salles x where x.user_id = u.id)
  order by u.created_at
  limit 200;
$$;
revoke all on function public.profils_a_rappeler() from public, anon, authenticated;
grant execute on function public.profils_a_rappeler() to service_role;

-- Chaque jour à 10 h UTC (11 h à Paris en hiver, midi en été).
create or replace function public.profils_rappeler() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profils_a_rappeler()) then
    perform public.appeler_mails('profil');
    perform public.appeler_notifs('profil');
  end if;
end $$;
revoke all on function public.profils_rappeler() from public, anon, authenticated;

-- Mail de la veille d'un évènement où l'élève a cliqué « J'y vais ».
create or replace function public.mails_veille() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if now() >= timestamptz '2027-01-02 00:00 Europe/Paris' then perform public.appeler_mails('rappels'); end if;
end $$;
revoke all on function public.mails_veille() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('profil-rappel', 'mails-veille');
    perform cron.schedule('mails-veille', '0 9 * * *', $c$select public.mails_veille()$c$);
    perform cron.schedule('profil-rappel', '0 10 * * *', $c$select public.profils_rappeler()$c$);
  end if;
end $$;

commit;

select 'SQL 62 en place' as resultat, (select count(*) from public.profils_a_rappeler()) as a_prevenir_aujourdhui;
