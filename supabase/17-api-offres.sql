-- API des offres (demande de Timo du 8 décembre 2026, après l'appel avec ADP) :
-- une entreprise cliente branche ses offres directement sur le site, sans les saisir à la main.
-- Deux portes d'entrée, gérées par la fonction Supabase « offres » :
--   1. une clé API par entreprise (ajouter, modifier, retirer, ou synchroniser toutes ses offres) ;
--   2. un flux d'offres (adresse JSON ou XML) que le site relit toutes les heures.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Le script peut être relancé sans risque.

create extension if not exists pgcrypto;

-- 1. Les offres arrivées par l'API ou par un flux
create table if not exists public.offres_api (
  id uuid primary key default gen_random_uuid(),
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  entreprise text not null default '' check (char_length(entreprise) <= 120),
  ref text not null check (char_length(ref) between 1 and 120),
  titre text not null check (char_length(titre) between 3 and 200),
  titre_en text not null default '' check (char_length(titre_en) <= 200),
  type text not null default 'stage' check (type in ('stage', 'alternance', 'emploi', 'vie')),
  lieu text not null default '' check (char_length(lieu) <= 120),
  zone text not null default '' check (zone in ('', 'idf', 'regions', 'etranger')),
  region text not null default '' check (char_length(region) <= 80),
  duree text not null default '' check (char_length(duree) <= 60),
  debut text not null default '' check (char_length(debut) <= 60),
  description text not null default '' check (char_length(description) <= 4000),
  lien text not null default '' check (lien = '' or lien ~ '^https://'),
  origine text not null default 'api' check (origine in ('api', 'flux')),
  statut text not null default 'publiee' check (statut in ('publiee', 'retiree')),
  expire_le date,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  unique (entreprise_id, ref)
);
comment on table public.offres_api is
  'Offres envoyées par les entreprises (fonction offres). Pour retirer une offre à la main : statut = retiree.';
create index if not exists offres_api_visibles_idx on public.offres_api (statut, expire_le);

alter table public.offres_api enable row level security;
revoke all on public.offres_api from anon, authenticated;
grant select on public.offres_api to anon, authenticated;
drop policy if exists "offres api publiees" on public.offres_api;
create policy "offres api publiees" on public.offres_api
  for select to anon, authenticated
  using (statut = 'publiee' and (expire_le is null or expire_le >= current_date));

-- 2. Les clés API : seule leur empreinte est gardée, la clé elle-même n'est montrée qu'une fois.
create table if not exists public.entreprises_cles_api (
  id uuid primary key default gen_random_uuid(),
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  entreprise text not null default '' check (char_length(entreprise) <= 120),
  nom text not null default '' check (char_length(nom) <= 80),
  empreinte text not null unique,
  debut text not null default '',
  active boolean not null default true,
  cree_le timestamptz not null default now(),
  utilisee_le timestamptz
);
comment on table public.entreprises_cles_api is
  'Clés API des entreprises (empreinte SHA-256 seulement). Pour couper une clé : active = false.';
alter table public.entreprises_cles_api enable row level security;
revoke all on public.entreprises_cles_api from anon, authenticated;

-- 3. Les flux d'offres à relire toutes les heures
create table if not exists public.entreprises_flux (
  entreprise_id text primary key check (char_length(entreprise_id) between 1 and 120),
  entreprise text not null default '' check (char_length(entreprise) <= 120),
  url text not null check (url ~ '^https://' and char_length(url) <= 500),
  actif boolean not null default true,
  dernier_import timestamptz,
  dernier_resultat text not null default ''
);
comment on table public.entreprises_flux is
  'Flux d''offres des entreprises (JSON ou XML), relus chaque heure par la fonction offres.';
alter table public.entreprises_flux enable row level security;
revoke all on public.entreprises_flux from anon, authenticated;

-- 4. Créer une clé pour une entreprise (Timo, dans le SQL Editor) :
--      select public.creer_cle_api('groupe-adp', 'Groupe ADP', 'Clé principale');
--    La clé s'affiche une seule fois : la copier et l'envoyer à l'entreprise.
create or replace function public.creer_cle_api(p_entreprise_id text, p_entreprise text, p_nom text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare
  cle text := 'imp_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into public.entreprises_cles_api (entreprise_id, entreprise, nom, empreinte, debut)
  values (p_entreprise_id, p_entreprise, p_nom, encode(extensions.digest(cle, 'sha256'), 'hex'), left(cle, 10));
  return cle;
end;
$$;
revoke all on function public.creer_cle_api(text, text, text) from public, anon, authenticated;

-- Une entreprise validée (espace entreprise) peut créer sa propre clé.
create or replace function public.ma_cle_api() returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  cle text := 'imp_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  select entreprise_id, nom_entreprise into c from public.entreprises_comptes
  where id = auth.uid() and statut = 'valide' and entreprise_id <> '';
  if not found then raise exception 'compte entreprise non valide'; end if;
  if (select count(*) from public.entreprises_cles_api k where k.entreprise_id = c.entreprise_id and k.active) >= 5 then
    raise exception 'trop de cles actives';
  end if;
  insert into public.entreprises_cles_api (entreprise_id, entreprise, nom, empreinte, debut)
  values (c.entreprise_id, c.nom_entreprise, 'Espace entreprise', encode(extensions.digest(cle, 'sha256'), 'hex'), left(cle, 10));
  return cle;
end;
$$;
revoke all on function public.ma_cle_api() from public, anon;
grant execute on function public.ma_cle_api() to authenticated;

-- 5. Relire les flux toutes les heures (même jeton secret que la fonction mails)
create extension if not exists pg_cron;
create or replace function public.appeler_offres_flux() returns void
language plpgsql security definer set search_path = '' as $$
declare jeton text;
begin
  select decrypted_secret into jeton from vault.decrypted_secrets where name = 'mails_jeton';
  perform net.http_post(
    url := 'https://unongkmijrgveiwumrmt.supabase.co/functions/v1/offres',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-impact-jeton', jeton),
    body := jsonb_build_object('mode', 'flux')
  );
end;
$$;
revoke all on function public.appeler_offres_flux() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname = 'offres-flux';
select cron.schedule('offres-flux', '17 * * * *', $$select public.appeler_offres_flux()$$);

-- 6. Mesure par entreprise (pour le calcul du coût par candidature, voir le tableau de bord ROI) :
--    vues d'une offre à l'écran, clics sur « Postuler » / « Voir l'offre ». Compteurs par jour, aucune donnée personnelle.
--    Les candidatures en un clic sont déjà comptées dans la table candidatures (colonne entreprise_id).
create table if not exists public.offres_stats (
  jour date not null default current_date,
  entreprise_id text not null check (char_length(entreprise_id) between 1 and 120),
  offre text not null check (char_length(offre) between 1 and 160),
  evenement text not null check (evenement in ('vue', 'clic')),
  n integer not null default 0,
  primary key (jour, entreprise_id, offre, evenement)
);
comment on table public.offres_stats is 'Vues et clics des offres, par jour (compter_offre). Lecture : stats_offres().';
alter table public.offres_stats enable row level security;
revoke all on public.offres_stats from anon, authenticated;

create or replace function public.compter_offre(p_entreprise_id text, p_offre text, p_evenement text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_evenement not in ('vue', 'clic') or coalesce(p_entreprise_id, '') = '' or coalesce(p_offre, '') = ''
     or char_length(p_entreprise_id) > 120 or char_length(p_offre) > 160 then return; end if;
  insert into public.offres_stats (jour, entreprise_id, offre, evenement, n)
  values (current_date, p_entreprise_id, p_offre, p_evenement, 1)
  on conflict (jour, entreprise_id, offre, evenement) do update set n = public.offres_stats.n + 1;
end;
$$;
revoke all on function public.compter_offre(text, text, text) from public;
grant execute on function public.compter_offre(text, text, text) to anon, authenticated;

-- Bilan par entreprise (Timo, SQL Editor) : select * from public.stats_offres('2026-12-01');
create or replace function public.stats_offres(depuis date default current_date - 30)
returns table (entreprise_id text, vues bigint, clics bigint, candidatures bigint, taux_clic numeric)
language sql stable security definer set search_path = '' as $$
  with s as (
    select o.entreprise_id,
      sum(o.n) filter (where o.evenement = 'vue') as vues,
      sum(o.n) filter (where o.evenement = 'clic') as clics
    from public.offres_stats o where o.jour >= depuis group by o.entreprise_id
  ), c as (
    select c.entreprise_id, count(*) as candidatures from public.candidatures c
    where c.entreprise_id <> '' and c.cree_le >= depuis group by c.entreprise_id
  )
  select coalesce(s.entreprise_id, c.entreprise_id), coalesce(s.vues, 0), coalesce(s.clics, 0), coalesce(c.candidatures, 0),
    case when coalesce(s.vues, 0) > 0 then round(100.0 * coalesce(s.clics, 0) / s.vues, 1) else 0 end
  from s full join c on c.entreprise_id = s.entreprise_id
  order by 2 desc;
$$;
revoke all on function public.stats_offres(date) from public, anon, authenticated;
grant execute on function public.stats_offres(date) to service_role;
