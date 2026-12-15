-- Notifications sur le téléphone (V2 de l'appli, 12 décembre 2026).
-- L'élève active les notifications dans Mon profil ; la fonction Supabase « notifs » les envoie :
--   - la veille d'un évènement Impact où il a cliqué « J'y vais » (18 h) ;
--   - la veille d'un évènement d'une asso qu'il suit (18 h) ;
--   - quand une asso qu'il suit publie un nouvel évènement ;
--   - quand de nouvelles offres correspondent à sa recherche (au plus une par jour).
-- Les clés de chiffrement (VAPID) sont créées par la fonction elle-même au premier appel et rangées
-- dans notifs_cles, lisible seulement par la fonction : personne n'a à les copier.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run, APRÈS les scripts 17 et 18.

-- 1. Les téléphones abonnés (un élève peut en avoir plusieurs)
create table if not exists public.notifs_abonnements (
  id bigint generated always as identity primary key,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  langue text not null default 'fr' check (langue in ('fr', 'en', 'it', 'de')),
  cree_le timestamptz not null default now()
);
comment on table public.notifs_abonnements is 'Téléphones qui reçoivent les notifications Impact (supprimés automatiquement quand ils expirent).';
create index if not exists notifs_abonnements_etudiant_idx on public.notifs_abonnements (etudiant_id);
alter table public.notifs_abonnements enable row level security;
revoke all on public.notifs_abonnements from anon, authenticated;
grant select, delete on public.notifs_abonnements to authenticated;
grant insert (etudiant_id, endpoint, p256dh, auth, langue) on public.notifs_abonnements to authenticated;
drop policy if exists "eleve gere ses notifs" on public.notifs_abonnements;
create policy "eleve gere ses notifs" on public.notifs_abonnements for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit()));

-- 2. Envois déjà faits (une notification par sujet et par élève) et offres déjà signalées
create table if not exists public.notifs_envois (
  cle text primary key,
  cree_le timestamptz not null default now()
);
create table if not exists public.notifs_offres_connues (
  id text primary key,
  cree_le timestamptz not null default now()
);
-- 3. Clés VAPID (créées par la fonction notifs)
create table if not exists public.notifs_cles (
  id int primary key default 1 check (id = 1),
  publique text not null,
  privee text not null,
  cree_le timestamptz not null default now()
);
alter table public.notifs_envois enable row level security;
alter table public.notifs_offres_connues enable row level security;
alter table public.notifs_cles enable row level security;
revoke all on public.notifs_envois, public.notifs_offres_connues, public.notifs_cles from anon, authenticated;

-- 4. Appel de la fonction depuis la base (même jeton secret que la fonction « mails »)
create or replace function public.appeler_notifs(mode text, id text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare jeton text;
begin
  select decrypted_secret into jeton from vault.decrypted_secrets where name = 'mails_jeton';
  if jeton is null then return; end if;
  perform net.http_post(
    url := 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/notifs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-impact-jeton', jeton),
    body := jsonb_build_object('mode', mode, 'id', id)
  );
end $$;
revoke all on function public.appeler_notifs(text, text) from public, anon, authenticated;

-- Nouvel évènement d'une asso : notification à ses abonnés.
create or replace function public.assos_evenement_notif() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'publie' then perform public.appeler_notifs('asso_evt', new.id::text); end if;
  return new;
end $$;
revoke all on function public.assos_evenement_notif() from public, anon, authenticated;
drop trigger if exists assos_evenement_notif on public.assos_evenements;
create trigger assos_evenement_notif after insert on public.assos_evenements
  for each row execute function public.assos_evenement_notif();

-- Chaque jour à 17 h UTC (18 h à Paris en hiver) : rappels du lendemain et nouvelles offres.
select cron.unschedule(jobname) from cron.job where jobname = 'notifs-quotidien';
select cron.schedule('notifs-quotidien', '0 17 * * *', $$select public.appeler_notifs('quotidien')$$);
