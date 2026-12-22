-- 47 : « On recrute » des assos et bilan du semestre envoyé au bureau (22 déc. 2026, demandes de Timo).
-- 1. Case « On recrute » sur la page de l'asso : badge sur /assos/, filtre « On recrute », bandeau « Je candidate »
--    sur la fiche (la candidature passe par la demande de rôle du SQL 42, l'admin de la page accepte ou refuse).
--    Quand la case s'allume : une notification aux abonnés de l'asso (au plus une par mois).
-- 2. Bilan du semestre : fin janvier et fin mai, un mail aux admins de chaque asso, pour leur asso seulement.
--    Jamais au BDE (Timo) : les assos de la catégorie « bde » ne reçoivent rien et ne sont comptées nulle part.
-- À coller dans Supabase > SQL Editor > Run. Aucune donnée existante n'est modifiée.

-- ---------- 1. On recrute ----------
alter table public.assos add column if not exists recrute boolean not null default false;
alter table public.assos add column if not exists recrute_texte text not null default ''
  check (char_length(recrute_texte) <= 160);
alter table public.assos add column if not exists recrute_depuis timestamptz;
grant select (recrute, recrute_texte) on public.assos to anon, authenticated;
grant update (recrute, recrute_texte) on public.assos to authenticated;

create or replace function public.assos_recrute_date() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.recrute and not coalesce(old.recrute, false) then new.recrute_depuis := now(); end if;
  if not new.recrute then new.recrute_depuis := null; end if;
  new.recrute_texte := btrim(coalesce(new.recrute_texte, ''));
  return new;
end $$;
drop trigger if exists assos_recrute_date on public.assos;
create trigger assos_recrute_date before update of recrute, recrute_texte on public.assos
  for each row execute function public.assos_recrute_date();

-- Notification aux abonnés (fonction notifs, mode « asso_recrute ») ; la fonction évite les doublons du mois.
create or replace function public.assos_recrute_notif() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.recrute and not coalesce(old.recrute, false) and new.active then
    perform public.appeler_notifs('asso_recrute', new.id);
  end if;
  return new;
end $$;
revoke all on function public.assos_recrute_notif() from public, anon, authenticated;
drop trigger if exists assos_recrute_notif on public.assos;
create trigger assos_recrute_notif after update of recrute on public.assos
  for each row execute function public.assos_recrute_notif();

-- Page Associations : la liste renvoie aussi « recrute » (badge et filtre).
drop function if exists public.assos_liste();
create function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean,
               a_venir bigint, membres bigint, prochain timestamptz, recrute boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'),
    (select count(*) from public.assos_adherents h where h.asso_id = a.id and h.statut = 'valide')
      + (select count(*) from public.assos_membres m where m.asso_id = a.id),
    (select min(e.debut) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'),
    a.recrute
  from public.assos a where a.active and public.est_eleve() order by a.nom;
$$;
revoke all on function public.assos_liste() from public, anon;
grant execute on function public.assos_liste() to authenticated;

-- ---------- 2. Bilan du semestre ----------
-- Chiffres d'une asso entre deux dates. Lu seulement par la fonction « mails » (clé service).
create or replace function public.asso_bilan(p_asso text, p_debut timestamptz, p_fin timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ev as (
    select e.id, e.titre from public.assos_evenements e
    where e.asso_id = p_asso and e.statut = 'publie' and e.debut >= p_debut and e.debut < p_fin
  ), bi as (
    select b.evenement_id, b.scanne_le from public.assos_billets b where b.evenement_id in (select id from ev)
  )
  select jsonb_build_object(
    'vues', (select coalesce(sum(v.vues), 0) from public.assos_vues v
             where v.asso_id = p_asso and v.jour >= (p_debut at time zone 'Europe/Paris')::date and v.jour < (p_fin at time zone 'Europe/Paris')::date),
    'abonnes', (select count(*) from public.assos_abonnes s where s.asso_id = p_asso),
    'abonnes_gagnes', (select count(*) from public.assos_abonnes s where s.asso_id = p_asso and s.cree_le >= p_debut and s.cree_le < p_fin),
    'evenements', (select count(*) from ev),
    'inscrits', (select count(*) from bi),
    'venus', (select count(*) from bi where scanne_le is not null),
    'avis', (select count(*) from public.assos_avis a where a.evenement_id in (select id from ev)),
    'avis_oui', (select count(*) from public.assos_avis a where a.evenement_id in (select id from ev) and a.aime),
    'sponsors', (select coalesce(sum(s.montant), 0) from public.assos_sponsors s
                 where s.asso_id = p_asso and s.statut in ('signe', 'paye') and s.cree_le >= p_debut and s.cree_le < p_fin),
    'top', (select ev.titre from ev left join bi on bi.evenement_id = ev.id group by ev.id, ev.titre
            order by count(bi.evenement_id) desc, ev.titre limit 1)
  );
$$;
revoke all on function public.asso_bilan(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.asso_bilan(text, timestamptz, timestamptz) to service_role;

-- 28 janvier et 28 mai, 9 h à Paris (8 h UTC en hiver, 7 h UTC en été).
select cron.unschedule(jobname) from cron.job where jobname in ('bilan-janvier', 'bilan-mai');
select cron.schedule('bilan-janvier', '0 8 28 1 *', $$select public.appeler_mails('bilan')$$);
select cron.schedule('bilan-mai', '0 7 28 5 *', $$select public.appeler_mails('bilan')$$);
