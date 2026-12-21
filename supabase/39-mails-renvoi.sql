-- 39 : renvoi automatique des mails qui ne sont pas partis (21 déc. 2026, demande de Timo).
-- Le 21 déc., l'appel au programme d'envoi (fonction mails) a dépassé 5 s : aucun mail n'est parti
-- (confirmation d'adresse @estp.fr de la présidente de Zik).
-- Désormais : on attend jusqu'à 20 s, chaque appel est noté, et un appel sans réponse (ou erreur serveur)
-- est relancé une minute plus tard, 3 essais au plus. Les refus normaux (409 « déjà envoyé ») ne sont pas relancés.
-- À coller dans Supabase > SQL Editor > Run. Aucune donnée existante n'est modifiée.

create table if not exists public.mails_file (
  req bigint primary key,            -- numéro de la requête pg_net (net._http_response.id)
  mode text not null,
  ref bigint,
  essai int not null default 1,
  cree_le timestamptz not null default now()
);
alter table public.mails_file enable row level security;   -- aucune policy : lu seulement par les fonctions ci-dessous
revoke all on public.mails_file from anon, authenticated;

create or replace function public.mails_envoi(p_mode text, p_id bigint, p_essai int)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare jeton text; r bigint;
begin
  select decrypted_secret into jeton from vault.decrypted_secrets where name = 'mails_jeton';
  if jeton is null then return; end if;
  r := net.http_post(
    url := 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/mails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-impact-jeton', jeton),
    body := jsonb_build_object('mode', p_mode, 'id', p_id),
    timeout_milliseconds := 20000
  );
  insert into public.mails_file (req, mode, ref, essai) values (r, p_mode, p_id, p_essai)
  on conflict (req) do nothing;
end $function$;
revoke all on function public.mails_envoi(text, bigint, int) from public, anon, authenticated;

-- Même nom et mêmes paramètres qu'avant : tous les appels existants passent par la file.
create or replace function public.appeler_mails(mode text, id bigint default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public.mails_envoi(mode, id, 1);
end $function$;

create or replace function public.mails_relancer()
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare f record;
begin
  for f in
    select m.req, m.mode, m.ref, m.essai
    from public.mails_file m
    join net._http_response h on h.id = m.req
    where (h.status_code is null or h.status_code >= 500)
      and m.essai < 3
  loop
    delete from public.mails_file where req = f.req;
    perform public.mails_envoi(f.mode, f.ref, f.essai + 1);
  end loop;
  -- Les appels réussis, refusés normalement ou trop anciens sortent de la file.
  delete from public.mails_file m
  where m.cree_le < now() - interval '1 hour'
     or exists (select 1 from net._http_response h where h.id = m.req and h.status_code between 200 and 499);
end $function$;
revoke all on function public.mails_relancer() from public, anon, authenticated;

-- Vérification chaque minute.
select cron.unschedule('mails-relance') where exists (select 1 from cron.job where jobname = 'mails-relance');
select cron.schedule('mails-relance', '* * * * *', 'select public.mails_relancer()');

-- ---------------------------------------------------------------------------------------------
-- Récupération d'une page d'asso sans friction (21 déc. 2026, Timo : « hyper simple, sans friction »).

-- 1. Le lien de confirmation de l'adresse @estp.fr marche dans n'importe quel navigateur ou appli de mail,
--    même sans être connecté : le jeton (48 caractères aléatoires) suffit, il ne sert qu'une fois et vit 3 jours.
create or replace function public.ecole_confirmer(p_jeton text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare ok boolean := false;
begin
  if p_jeton is null or p_jeton !~ '^[0-9a-f]{48}$' then return false; end if;
  update public.ecole_verifications set confirme_le = now(), jeton = null
  where jeton = p_jeton and envoye_le > now() - interval '3 days'
  returning true into ok;
  return coalesce(ok, false);
end $function$;
grant execute on function public.ecole_confirmer(text) to anon, authenticated;

-- 2. Nom et logo de l'asso d'un lien privé (/assos/rejoindre/?c=…), affichés avant la connexion :
--    « Récupère la page de Zik ». Rien d'autre n'est renvoyé, et seulement pour un code existant.
create or replace function public.asso_par_code(p_code text)
returns table (id text, nom text, logo text)
language sql
stable
security definer
set search_path to ''
as $function$
  select a.id, a.nom, a.logo
  from public.assos_codes c
  join public.assos a on a.id = c.asso_id
  where p_code ~ '^[A-Za-z0-9]{10,40}$' and c.code = p_code;
$function$;
revoke all on function public.asso_par_code(text) from public;
grant execute on function public.asso_par_code(text) to anon, authenticated;
