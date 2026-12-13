-- Comptes des assos (demande de Timo du 13 décembre 2026).
-- Impact crée les assos à l'avance (liste de la plaquette). Chaque asso a un lien secret de revendication :
-- Timo l'envoie au président dans le groupe WhatsApp des présidents. Le président l'ouvre, Impact valide d'un clic
-- (Table Editor > assos_demandes > statut = valide), puis le président invite son équipe avec un lien et donne à chacun le rôle de son choix.
-- Une asso : logo, description, liens, campus, annonces, sondages, évènements (avec lien d'inscription), abonnés.
-- Prérequis : SQL 18 (assos). À coller une seule fois dans Supabase > SQL Editor > New query, puis Run.
-- Le script peut être relancé sans risque.
--
-- Pour Timo, la liste des liens à envoyer sur WhatsApp :   select * from public.assos_liens;

-- 1. La page de l'asso
alter table public.assos add column if not exists description text not null default '' check (char_length(description) <= 1500);
alter table public.assos add column if not exists logo text not null default '' check (logo = '' or (logo ~ '^https://[^\s<>"]+$' and char_length(logo) <= 400));
alter table public.assos add column if not exists campus text not null default 'cachan' check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'tous'));
alter table public.assos add column if not exists categorie text not null default 'autre' check (categorie in ('bde', 'fete', 'sport', 'culture', 'cuisine', 'pro', 'solidarite', 'international', 'autre'));
alter table public.assos add column if not exists instagram text not null default '' check (instagram = '' or (instagram ~ '^https://[^\s<>"]+$' and char_length(instagram) <= 300));
alter table public.assos add column if not exists site_web text not null default '' check (site_web = '' or (site_web ~ '^https://[^\s<>"]+$' and char_length(site_web) <= 300));
alter table public.assos add column if not exists lien_inscription text not null default '' check (lien_inscription = '' or (lien_inscription ~ '^https://[^\s<>"]+$' and char_length(lien_inscription) <= 400));
alter table public.assos add column if not exists modifie_le timestamptz not null default now();
alter table public.assos drop constraint if exists assos_campus_check;
alter table public.assos add constraint assos_campus_check check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix', 'tous'));
alter table public.assos drop constraint if exists assos_categorie_check;
alter table public.assos add constraint assos_categorie_check check (categorie in ('bde', 'fete', 'sport', 'culture', 'cuisine', 'pro', 'solidarite', 'international', 'autre'));
comment on column public.assos.lien_inscription is 'Lien par défaut pour s''inscrire aux évènements (ex. la page LeaderPlanning de l''asso).';

grant update (nom, description, logo, campus, categorie, instagram, site_web, lien_inscription) on public.assos to authenticated;
drop policy if exists "membre modifie son asso" on public.assos;
create policy "membre modifie son asso" on public.assos for update to authenticated
  using ((select public.est_membre_asso(id))) with check ((select public.est_membre_asso(id)));
create or replace function public.assos_avant_modif() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.id := old.id; new.active := old.active; new.cree_le := old.cree_le; new.modifie_le := now();
  return new;
end $$;
drop trigger if exists assos_avant_modif on public.assos;
create trigger assos_avant_modif before update on public.assos for each row execute function public.assos_avant_modif();

-- 2. Équipe : chaque asso nomme ses rôles comme elle veut (titre libre : Présidente, Resp. com, Trésorier…).
--    Tous les membres publient ; les admins gèrent aussi l'équipe.
alter table public.assos_membres add column if not exists titre text not null default '' check (char_length(titre) <= 40);
alter table public.assos_membres add column if not exists admin boolean not null default false;
alter table public.assos_demandes add column if not exists admin boolean not null default false;

create or replace function public.est_admin_asso(p_asso text) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.assos_membres m where m.asso_id = p_asso and m.membre_id = (select auth.uid()) and m.admin);
$$;
revoke all on function public.est_admin_asso(text) from public, anon;
grant execute on function public.est_admin_asso(text) to authenticated;

-- La validation d'une demande donne le rôle demandé (président pour une revendication).
create or replace function public.assos_demande_validee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
begin
  if new.statut = 'valide' and old.statut is distinct from 'valide' then
    v_id := new.asso_id;
    if v_id is null then
      v_id := trim(both '-' from regexp_replace(translate(lower(new.nom_asso), 'àâäáãçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaceeeeiiiinooooouuuuyyoa'), '[^a-z0-9]+', '-', 'g'));
      v_id := left(v_id, 60);
      if char_length(v_id) < 2 then v_id := 'asso-' || new.id; end if;
      insert into public.assos (id, nom) values (v_id, left(new.nom_asso, 80)) on conflict (id) do nothing;
      new.asso_id := v_id;
    end if;
    -- Admin si la demande vient du lien de revendication, ou si l'asso n'a encore personne pour gérer l'équipe.
    insert into public.assos_membres (asso_id, membre_id, titre, admin)
      values (v_id, new.membre_id, left(new.role, 40),
              new.admin or not exists (select 1 from public.assos_membres m where m.asso_id = v_id and m.admin))
      on conflict (asso_id, membre_id) do update set admin = public.assos_membres.admin or excluded.admin,
        titre = case when excluded.titre <> '' then excluded.titre else public.assos_membres.titre end;
    perform public.appeler_mails('asso_valide', new.id);
  end if;
  return new;
end $$;

-- 3. Liens secrets : revendication (un par asso, validé par Impact) et invitation d'équipe (créé par le président)
create table if not exists public.assos_codes (
  code text primary key check (code ~ '^[A-Za-z0-9]{10,40}$'),
  asso_id text not null references public.assos (id) on delete cascade,
  type text not null check (type in ('revendication', 'invitation')),
  cree_par uuid references auth.users (id) on delete set null,
  expire_le timestamptz,
  utilise_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now()
);
comment on table public.assos_codes is 'Liens secrets des assos. Revendication : envoyé par Timo au président. Invitation : créé par le président pour son bureau (7 jours, un seul usage).';
alter table public.assos_codes enable row level security;
revoke all on public.assos_codes from anon, authenticated;

create or replace function public.code_aleatoire() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', 1 + floor(random() * 56)::int, 1), '')
  from generate_series(1, 16);
$$;
revoke all on function public.code_aleatoire() from public, anon, authenticated;

-- Chaque asso créée reçoit son lien de revendication.
create or replace function public.assos_apres_creation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.assos_codes (code, asso_id, type) values (public.code_aleatoire(), new.id, 'revendication');
  return new;
end $$;
drop trigger if exists assos_apres_creation on public.assos;
create trigger assos_apres_creation after insert on public.assos for each row execute function public.assos_apres_creation();
insert into public.assos_codes (code, asso_id, type)
  select public.code_aleatoire(), a.id, 'revendication' from public.assos a
  where not exists (select 1 from public.assos_codes c where c.asso_id = a.id and c.type = 'revendication');

-- Pour Timo : les liens à copier dans WhatsApp (lisible seulement dans le SQL Editor).
create or replace view public.assos_liens with (security_invoker = true) as
  select a.nom, 'https://impactestp.fr/assos/rejoindre/?c=' || c.code as lien,
    exists (select 1 from public.assos_membres m where m.asso_id = a.id and m.admin) as president_inscrit
  from public.assos a join public.assos_codes c on c.asso_id = a.id and c.type = 'revendication'
  order by a.nom;
revoke all on public.assos_liens from anon, authenticated;

-- Un admin crée un lien d'équipe (7 jours, un seul usage).
create or replace function public.asso_inviter(p_asso text) returns text
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  if (select count(*) from public.assos_codes c where c.asso_id = p_asso and c.type = 'invitation' and c.cree_le > now() - interval '1 day') >= 20 then
    raise exception 'trop de liens';
  end if;
  v := public.code_aleatoire();
  insert into public.assos_codes (code, asso_id, type, cree_par, expire_le) values (v, p_asso, 'invitation', (select auth.uid()), now() + interval '7 days');
  return v;
end $$;
revoke all on function public.asso_inviter(text) from public, anon;
grant execute on function public.asso_inviter(text) to authenticated;

-- Ouvrir un lien : invitation = entrée directe dans l'équipe ; revendication = demande à Impact.
create or replace function public.asso_rejoindre(p_code text)
returns table (resultat text, asso_id text, nom text)
language plpgsql security definer set search_path = '' as $$
declare c record; v_nom text;
begin
  if (select auth.uid()) is null or not public.est_inscrit() then raise exception 'connexion requise'; end if;
  select * into c from public.assos_codes where code = p_code;
  if c is null then return query select 'inconnu'::text, null::text, null::text; return; end if;
  select a.nom into v_nom from public.assos a where a.id = c.asso_id;
  if public.est_membre_asso(c.asso_id) and (c.type = 'invitation' or public.est_admin_asso(c.asso_id)) then
    return query select 'deja'::text, c.asso_id, v_nom; return;
  end if;
  if c.type = 'invitation' then
    if c.utilise_par is not null or c.expire_le < now() then return query select 'expire'::text, c.asso_id, v_nom; return; end if;
    update public.assos_codes set utilise_par = (select auth.uid()) where code = p_code;
    insert into public.assos_membres (asso_id, membre_id) values (c.asso_id, (select auth.uid())) on conflict do nothing;
    return query select 'membre'::text, c.asso_id, v_nom; return;
  end if;
  -- Revendication : une demande en attente, validée par Impact.
  if exists (select 1 from public.assos_demandes d where d.membre_id = (select auth.uid()) and d.statut = 'en_attente') then
    return query select 'attente'::text, c.asso_id, v_nom; return;
  end if;
  insert into public.assos_demandes (membre_id, asso_id, role, admin) values ((select auth.uid()), c.asso_id, 'Président', true);
  return query select 'attente'::text, c.asso_id, v_nom;
end $$;
revoke all on function public.asso_rejoindre(text) from public, anon;
grant execute on function public.asso_rejoindre(text) to authenticated;

-- L'équipe (visible par l'équipe seulement) et sa gestion par les admins
drop function if exists public.asso_equipe(text);
create or replace function public.asso_equipe(p_asso text)
returns table (membre_id uuid, nom text, titre text, admin boolean, moi boolean)
language sql security definer stable set search_path = '' as $$
  select m.membre_id, coalesce(nullif(btrim(e.prenom || ' ' || e.nom), ''), 'Membre'), m.titre, m.admin, m.membre_id = (select auth.uid())
  from public.assos_membres m left join public.etudiants e on e.id = m.membre_id
  where m.asso_id = p_asso and public.est_membre_asso(p_asso)
  order by m.admin desc, m.cree_le;
$$;
revoke all on function public.asso_equipe(text) from public, anon;
grant execute on function public.asso_equipe(text) to authenticated;

-- Modifier un membre : son rôle (titre libre), admin ou non, ou le retirer.
-- Un admin modifie tout le monde ; chacun peut changer son propre titre. Il reste toujours au moins un admin.
drop function if exists public.asso_changer_role(text, uuid, text);
create or replace function public.asso_membre(p_asso text, p_membre uuid, p_titre text default null, p_admin boolean default null, p_retirer boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_admins int;
begin
  if not public.est_admin_asso(p_asso) and not (p_membre = (select auth.uid()) and p_admin is null and not p_retirer) then
    raise exception 'reserve aux admins';
  end if;
  if not exists (select 1 from public.assos_membres where asso_id = p_asso and membre_id = p_membre) then raise exception 'membre inconnu'; end if;
  select count(*) into v_admins from public.assos_membres where asso_id = p_asso and admin;
  if (p_retirer or p_admin is false) and v_admins < 2
     and exists (select 1 from public.assos_membres where asso_id = p_asso and membre_id = p_membre and admin) then
    raise exception 'dernier admin';
  end if;
  if p_retirer then delete from public.assos_membres where asso_id = p_asso and membre_id = p_membre; return; end if;
  update public.assos_membres set
    titre = coalesce(left(btrim(p_titre), 40), titre),
    admin = coalesce(p_admin, admin)
  where asso_id = p_asso and membre_id = p_membre;
end $$;
revoke all on function public.asso_membre(text, uuid, text, boolean, boolean) from public, anon;
grant execute on function public.asso_membre(text, uuid, text, boolean, boolean) to authenticated;

-- Quitter une asso (sauf le dernier admin)
create or replace function public.asso_quitter(p_asso text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.est_admin_asso(p_asso)
     and (select count(*) from public.assos_membres where asso_id = p_asso and admin) < 2 then
    raise exception 'dernier admin';
  end if;
  delete from public.assos_membres where asso_id = p_asso and membre_id = (select auth.uid());
end $$;
revoke all on function public.asso_quitter(text) from public, anon;
grant execute on function public.asso_quitter(text) to authenticated;

-- Mes assos gérées (admin ou non)
drop function if exists public.mes_assos_gerees();
create or replace function public.mes_assos_gerees()
returns table (asso_id text, nom text, admin boolean)
language sql security definer stable set search_path = '' as $$
  select m.asso_id, a.nom, m.admin from public.assos_membres m join public.assos a on a.id = m.asso_id
  where m.membre_id = (select auth.uid()) order by a.nom;
$$;
revoke all on function public.mes_assos_gerees() from public, anon;
grant execute on function public.mes_assos_gerees() to authenticated;

-- 4. Liste publique des assos, avec le nombre d'abonnés et « je suis » (pour la page Associations)
create or replace function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean, a_venir bigint)
language sql security definer stable set search_path = '' as $$
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now())
  from public.assos a where a.active order by a.nom;
$$;
revoke all on function public.assos_liste() from public;
grant execute on function public.assos_liste() to anon, authenticated;

-- 5. Annonces de l'asso (fil de la page)
create table if not exists public.assos_annonces (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos (id) on delete cascade,
  texte text not null check (char_length(btrim(texte)) between 1 and 1000),
  lien text not null default '' check (lien = '' or (lien ~ '^https://[^\s<>"]+$' and char_length(lien) <= 400)),
  cree_par uuid default auth.uid() references auth.users (id) on delete set null,
  cree_le timestamptz not null default now()
);
create index if not exists assos_annonces_asso on public.assos_annonces (asso_id, cree_le desc);
alter table public.assos_annonces enable row level security;
revoke all on public.assos_annonces from anon, authenticated;
grant select on public.assos_annonces to anon, authenticated;
grant insert (asso_id, texte, lien) on public.assos_annonces to authenticated;
grant delete on public.assos_annonces to authenticated;
drop policy if exists "annonces visibles" on public.assos_annonces;
create policy "annonces visibles" on public.assos_annonces for select to anon, authenticated
  using (exists (select 1 from public.assos a where a.id = asso_id and a.active));
drop policy if exists "equipe publie une annonce" on public.assos_annonces;
create policy "equipe publie une annonce" on public.assos_annonces for insert to authenticated
  with check ((select public.est_membre_asso(asso_id)));
drop policy if exists "equipe supprime une annonce" on public.assos_annonces;
create policy "equipe supprime une annonce" on public.assos_annonces for delete to authenticated
  using ((select public.est_membre_asso(asso_id)));

-- 6. Sondages
create table if not exists public.assos_sondages (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 3 and 200),
  options text[] not null check (cardinality(options) between 2 and 6),
  ferme boolean not null default false,
  cree_par uuid default auth.uid() references auth.users (id) on delete set null,
  cree_le timestamptz not null default now()
);
create table if not exists public.assos_sondages_votes (
  sondage_id uuid not null references public.assos_sondages (id) on delete cascade,
  etudiant_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  choix smallint not null check (choix between 0 and 5),
  cree_le timestamptz not null default now(),
  primary key (sondage_id, etudiant_id)
);
alter table public.assos_sondages enable row level security;
alter table public.assos_sondages_votes enable row level security;
revoke all on public.assos_sondages, public.assos_sondages_votes from anon, authenticated;
grant select on public.assos_sondages to anon, authenticated;
grant insert (asso_id, question, options) on public.assos_sondages to authenticated;
grant update (ferme) on public.assos_sondages to authenticated;
grant delete on public.assos_sondages to authenticated;
drop policy if exists "sondages visibles" on public.assos_sondages;
create policy "sondages visibles" on public.assos_sondages for select to anon, authenticated
  using (exists (select 1 from public.assos a where a.id = asso_id and a.active));
drop policy if exists "equipe cree un sondage" on public.assos_sondages;
create policy "equipe cree un sondage" on public.assos_sondages for insert to authenticated
  with check ((select public.est_membre_asso(asso_id)));
drop policy if exists "equipe ferme un sondage" on public.assos_sondages;
create policy "equipe ferme un sondage" on public.assos_sondages for update to authenticated
  using ((select public.est_membre_asso(asso_id))) with check ((select public.est_membre_asso(asso_id)));
drop policy if exists "equipe supprime un sondage" on public.assos_sondages;
create policy "equipe supprime un sondage" on public.assos_sondages for delete to authenticated
  using ((select public.est_membre_asso(asso_id)));

grant select, insert, delete on public.assos_sondages_votes to authenticated;
drop policy if exists "eleve vote" on public.assos_sondages_votes;
create policy "eleve vote" on public.assos_sondages_votes for all to authenticated
  using ((select auth.uid()) = etudiant_id)
  with check ((select auth.uid()) = etudiant_id and (select public.est_inscrit())
    and exists (select 1 from public.assos_sondages s where s.id = sondage_id and not s.ferme
                and choix < cardinality(s.options)));

create or replace function public.asso_sondages_resultats(p_asso text)
returns table (sondage_id uuid, choix smallint, n bigint, mon_choix smallint)
language sql security definer stable set search_path = '' as $$
  select s.id, v.choix, count(*),
    (select v2.choix from public.assos_sondages_votes v2 where v2.sondage_id = s.id and v2.etudiant_id = (select auth.uid()))
  from public.assos_sondages s join public.assos_sondages_votes v on v.sondage_id = s.id
  where s.asso_id = p_asso
  group by s.id, v.choix;
$$;
revoke all on function public.asso_sondages_resultats(text) from public;
grant execute on function public.asso_sondages_resultats(text) to anon, authenticated;

-- 7. Évènements : tous les évènements publics à venir (les élèves voient en petit ceux des assos qu'ils ne suivent pas)
alter table public.assos_evenements drop constraint if exists assos_evenements_description_check;
alter table public.assos_evenements add constraint assos_evenements_description_check check (char_length(description) <= 1500);

-- 8. Logos : stockage public, écriture par l'équipe de l'asso seulement (dossier = id de l'asso)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('assos', 'assos', true, 524288, array['image/webp', 'image/png', 'image/jpeg'])
  on conflict (id) do update set public = true, file_size_limit = 524288, allowed_mime_types = array['image/webp', 'image/png', 'image/jpeg'];
drop policy if exists "equipe depose le logo" on storage.objects;
create policy "equipe depose le logo" on storage.objects for insert to authenticated
  with check (bucket_id = 'assos' and (select public.est_membre_asso((storage.foldername(name))[1])));
drop policy if exists "equipe remplace le logo" on storage.objects;
create policy "equipe remplace le logo" on storage.objects for update to authenticated
  using (bucket_id = 'assos' and (select public.est_membre_asso((storage.foldername(name))[1])));
drop policy if exists "equipe retire le logo" on storage.objects;
create policy "equipe retire le logo" on storage.objects for delete to authenticated
  using (bucket_id = 'assos' and (select public.est_membre_asso((storage.foldername(name))[1])));

-- 9. Les assos de la plaquette alpha 2025-2026 (4 campus) + Finance ESTP, créées à l'avance.
--    Elles n'ont personne tant que leur président n'a pas ouvert son lien (voir assos_liens).
--    Une asso déjà présente n'est pas modifiée ; ajouter le campus/la catégorie/Instagram s'ils sont vides.
insert into public.assos (id, nom, campus, categorie, instagram) values
  ('le-bloc', 'Le BLOC', 'cachan', 'bde', 'https://www.instagram.com/blocestp/'),
  ('le-pub', 'Le PUB', 'cachan', 'fete', 'https://www.instagram.com/bdi_pub/'),
  ('sound', 'Sound', 'cachan', 'fete', 'https://www.instagram.com/sound.estp/'),
  ('besafe', 'BeSafe', 'cachan', 'solidarite', 'https://www.instagram.com/besafe__estp/'),
  ('shuttle', 'Shuttle', 'cachan', 'solidarite', 'https://www.instagram.com/shuttle_estp/'),
  ('forum-estp', 'Forum ESTP', 'cachan', 'pro', 'https://www.instagram.com/forumestp/'),
  ('junior-estp', 'Junior ESTP', 'cachan', 'pro', 'https://www.instagram.com/juniorestp/'),
  ('passion-btp', 'Passion BTP', 'cachan', 'pro', 'https://www.instagram.com/passionbtpestp/'),
  ('genius', 'Genius', 'cachan', 'pro', 'https://www.instagram.com/genius.estp/'),
  ('polmun', 'POLMUN', 'cachan', 'international', 'https://www.instagram.com/polmun_estp/'),
  ('finance-estp', 'Finance ESTP', 'cachan', 'pro', ''),
  ('hilap', 'HILAP', 'cachan', 'solidarite', 'https://www.instagram.com/hilap_estp/'),
  ('eole', 'EOLE', 'cachan', 'solidarite', 'https://www.instagram.com/eoleestp/'),
  ('btp-mixit', 'BTP Mixit', 'cachan', 'solidarite', 'https://www.instagram.com/btp_mixit/'),
  ('histudent', 'Histudent', 'cachan', 'solidarite', 'https://www.instagram.com/histudent.estp/'),
  ('bds-estp', 'BDS ESTP', 'cachan', 'sport', 'https://www.instagram.com/bds_estp/'),
  ('ski-club', 'Ski Club', 'cachan', 'sport', 'https://www.instagram.com/jacquesskiclub/'),
  ('defi-voile', 'Défi Voile', 'cachan', 'sport', 'https://www.instagram.com/defivoile/'),
  ('riders', 'Riders', 'cachan', 'sport', 'https://www.instagram.com/ridersestp/'),
  ('roselend', 'Roselend', 'cachan', 'sport', 'https://www.instagram.com/roselendestp/'),
  ('hippique', 'Hippique', 'cachan', 'sport', 'https://www.instagram.com/hippique_estp/'),
  ('run-for-them', 'Run For Them', 'cachan', 'sport', 'https://www.instagram.com/rft_estp/'),
  ('sportifs-sur-canape', 'Sportifs sur Canapé', 'cachan', 'sport', 'https://www.instagram.com/sportifs_sur_canape/'),
  ('chess', 'Chess', 'cachan', 'sport', 'https://www.instagram.com/chess_estp/'),
  ('petanque', 'Pétanque', 'cachan', 'sport', 'https://www.instagram.com/estpetanque/'),
  ('le-gec', 'Le GEC', 'cachan', 'sport', 'https://www.instagram.com/legec_estp/'),
  ('larssen', 'Larssen', 'cachan', 'culture', 'https://www.instagram.com/larssenestp/'),
  ('dreams', 'Dreams', 'cachan', 'culture', 'https://www.instagram.com/dreamsestp/'),
  ('rock-n-dance', 'Rock N''Dance', 'cachan', 'culture', 'https://www.instagram.com/rockndance_estp/'),
  ('zik', 'Zik', 'cachan', 'culture', 'https://www.instagram.com/zikestp/'),
  ('classik', 'Classik', 'cachan', 'culture', 'https://www.instagram.com/classikestp/'),
  ('rapiculture', 'RAPIculture', 'cachan', 'culture', 'https://www.instagram.com/rapiculture_estp/'),
  ('meca', 'Méca', 'cachan', 'culture', 'https://www.instagram.com/mecaestp/'),
  ('tournage', 'Tournage', 'cachan', 'culture', 'https://www.instagram.com/tournagestp/'),
  ('talks-estp', 'Talks ESTP', 'cachan', 'culture', 'https://www.instagram.com/talksestp/'),
  ('afro', 'Afro', 'cachan', 'culture', 'https://www.instagram.com/afroestp/'),
  ('asie', 'Asie', 'cachan', 'culture', 'https://www.instagram.com/asie_estp/'),
  ('breizh', 'Breizh', 'cachan', 'culture', 'https://www.instagram.com/breizh_estp/'),
  ('fous-de-la-rampe', 'Fous de la Rampe', 'cachan', 'culture', 'https://www.instagram.com/fousdelarampe/'),
  ('maguen', 'Maguen', 'cachan', 'culture', 'https://www.instagram.com/maguenestp/'),
  ('aumonerie', 'Aumônerie', 'cachan', 'culture', 'https://www.instagram.com/aumonerieestp/'),
  ('mecene', 'Mécène', 'cachan', 'culture', 'https://www.instagram.com/meceneestp/'),
  ('belote', 'Belote', 'cachan', 'culture', 'https://www.instagram.com/barneybelote/'),
  ('oenologie', 'Œnologie', 'cachan', 'cuisine', 'https://www.instagram.com/oenologieestp/'),
  ('gourmet', 'Gourmet', 'cachan', 'cuisine', 'https://www.instagram.com/gourmet.etpparis/'),
  ('patisserie', 'Pâtisserie', 'cachan', 'cuisine', 'https://www.instagram.com/patisserie_estp/'),
  ('mixologie', 'Mixologie', 'cachan', 'cuisine', 'https://www.instagram.com/mixologie.estp/'),
  ('acte', 'L''Acte', 'tous', 'autre', 'https://www.instagram.com/acte.estp/'),
  ('bace', 'BACE', 'cachan', 'autre', 'https://www.instagram.com/bace_estp/'),
  ('b-cube', 'B-Cube', 'troyes', 'bde', 'https://www.instagram.com/cubeestp3/'),
  ('pat-troyes', 'PAT Pub Afterwork Troyes', 'troyes', 'fete', 'https://www.instagram.com/pub_afterwork_troyes/'),
  ('bds-troyes', 'BDS Troyes', 'troyes', 'sport', 'https://www.instagram.com/bdsestptroyes/'),
  ('bda-troyes', 'BDA Troyes', 'troyes', 'culture', 'https://www.instagram.com/bda.estp_troyes/'),
  ('troyale-gamble', 'Troyale Gamble', 'troyes', 'culture', 'https://www.instagram.com/troyale_gamble/'),
  ('ora-troyes', 'Ora''Troyes', 'troyes', 'culture', 'https://www.instagram.com/ora_troyes/'),
  ('troyes-etoiles', 'Troyes Étoiles', 'troyes', 'cuisine', 'https://www.instagram.com/troyes_etoiles_estp/'),
  ('humani3', 'Humani3', 'troyes', 'solidarite', 'https://www.instagram.com/humanitroyes/'),
  ('adventure', 'Adventure', 'troyes', 'sport', 'https://www.instagram.com/adventure_estp/'),
  ('coop-123', 'Coop 123', 'troyes', 'solidarite', 'https://www.instagram.com/coop1.2.3/'),
  ('tprisme', 'TPrisme', 'dijon', 'bde', 'https://www.instagram.com/tprisme_estp/'),
  ('bds-dijon', 'BDS Dijon', 'dijon', 'sport', 'https://www.instagram.com/bds_estp_dijon/'),
  ('pub-dijon', 'Pub et Afterwork Dijon', 'dijon', 'fete', 'https://www.instagram.com/tyranno_pub/'),
  ('bda-dijon', 'BDA Dijon', 'dijon', 'culture', 'https://www.instagram.com/bda_estp_dijon/'),
  ('esthelp', 'Esthelp', 'dijon', 'solidarite', 'https://www.instagram.com/esthelp_estp/'),
  ('estp-projet-21', 'ESTP Projet 21', 'dijon', 'pro', 'https://www.instagram.com/estp_projets21/'),
  ('dijonysos', 'Dijonysos', 'dijon', 'cuisine', 'https://www.instagram.com/dijonysos_estp/'),
  ('capturowl', 'Captur''Owl', 'dijon', 'culture', 'https://www.instagram.com/capturowl_estp/'),
  ('calliope', 'Calliope', 'dijon', 'culture', 'https://www.instagram.com/estp_calliope/'),
  ('l-arc', 'L''Arc', 'orleans', 'bde', 'https://www.instagram.com/arcestp/'),
  ('bds-orleans', 'BDS L''Arche', 'orleans', 'sport', 'https://www.instagram.com/bds_arche/'),
  ('musique-orleans', 'Musique Orléans', 'orleans', 'culture', ''),
  ('cuisine-orleans', 'Cuisine Orléans', 'orleans', 'cuisine', ''),
  ('junior-orleans', 'Junior Entreprise Orléans', 'orleans', 'pro', '')
on conflict (id) do update set
  campus = case when public.assos.campus = 'cachan' and public.assos.description = '' then excluded.campus else public.assos.campus end,
  categorie = case when public.assos.categorie = 'autre' then excluded.categorie else public.assos.categorie end,
  instagram = case when public.assos.instagram = '' then excluded.instagram else public.assos.instagram end;

-- 10. Tableau de bord entreprise (privé : chaque entreprise ne voit que ses propres chiffres).
--     30 derniers jours, et les 30 jours d'avant pour la tendance.
create or replace function public.mes_stats_entreprise()
returns table (vues bigint, vues_avant bigint, clics bigint, clics_avant bigint, candidatures bigint, candidatures_avant bigint, abonnes bigint, abonnes_30j bigint)
language sql stable security definer set search_path = '' as $$
  with f as (select public.ma_fiche_entreprise() as id)
  select
    coalesce((select sum(o.n) from public.offres_stats o, f where o.entreprise_id = f.id and o.evenement = 'vue' and o.jour > current_date - 30), 0)::bigint,
    coalesce((select sum(o.n) from public.offres_stats o, f where o.entreprise_id = f.id and o.evenement = 'vue' and o.jour <= current_date - 30 and o.jour > current_date - 60), 0)::bigint,
    coalesce((select sum(o.n) from public.offres_stats o, f where o.entreprise_id = f.id and o.evenement = 'clic' and o.jour > current_date - 30), 0)::bigint,
    coalesce((select sum(o.n) from public.offres_stats o, f where o.entreprise_id = f.id and o.evenement = 'clic' and o.jour <= current_date - 30 and o.jour > current_date - 60), 0)::bigint,
    (select count(*) from public.candidatures c, f where c.entreprise_id = f.id and c.cree_le > now() - interval '30 days'),
    (select count(*) from public.candidatures c, f where c.entreprise_id = f.id and c.cree_le <= now() - interval '30 days' and c.cree_le > now() - interval '60 days'),
    (select count(*) from public.entreprises_abonnes a, f where a.entreprise_id = f.id),
    (select count(*) from public.entreprises_abonnes a, f where a.entreprise_id = f.id and a.cree_le > now() - interval '30 days')
  from f where f.id <> '';
$$;
revoke all on function public.mes_stats_entreprise() from public, anon;
grant execute on function public.mes_stats_entreprise() to authenticated;
