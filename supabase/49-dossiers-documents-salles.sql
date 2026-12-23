-- =====================================================================
-- Impact ESTP : SQL 49 (Timo, 23 déc. 2026).
--   1. Fiches et annales : les élèves créent eux-mêmes les spécialités, les matières et les dossiers.
--   2. Documents du bureau : statuts, PV, assemblées générales… visibles seulement de l'équipe de l'asso.
--   3. Demandes de salle : l'asso demande, l'école répond par un lien (sans compte) quand elle a donné son accord.
--   4. Trésorerie : import d'un relevé de banque sans doublon.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Fiches et annales : spécialité > matière > dossier
-- ---------------------------------------------------------------------
-- Même nom à un accent, une majuscule ou un espace près = même dossier.
create or replace function public.entraide_cle(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(translate(lower(coalesce(p, '')),
    'àáâãäåçèéêëìíîïñòóôõöùúûüýÿœæ’', 'aaaaaaceeeeiiiinooooouuuuyyoa'''), '[^a-z0-9+#]+', ' ', 'g'));
$$;

create table if not exists public.entraide_dossiers (
  id bigint generated always as identity primary key,
  parent_id bigint references public.entraide_dossiers (id) on delete restrict,
  niveau text not null check (niveau in ('specialite', 'matiere', 'dossier')),
  nom text not null check (char_length(nom) between 2 and 80),
  cle text not null check (cle <> ''),
  cree_par uuid references auth.users (id) on delete set null,
  statut text not null default 'publie' check (statut in ('publie', 'masque')),
  signalements integer not null default 0,
  cree_le timestamptz not null default now(),
  check ((niveau = 'specialite') = (parent_id is null))
);
create unique index if not exists entraide_dossiers_unique on public.entraide_dossiers (coalesce(parent_id, 0), cle);
comment on table public.entraide_dossiers is 'Entraide : spécialités, matières et dossiers créés par les élèves pour ranger les fiches et annales.';
alter table public.entraide_dossiers enable row level security;
revoke all on public.entraide_dossiers from anon, authenticated;

alter table public.entraide_fiches add column if not exists dossier_id bigint references public.entraide_dossiers (id) on delete restrict;
create index if not exists entraide_fiches_dossier on public.entraide_fiches (dossier_id);

-- Point de départ : les spécialités de l'ESTP. Les élèves ajoutent les autres.
insert into public.entraide_dossiers (niveau, nom, cle)
select 'specialite', n, public.entraide_cle(n)
from unnest(array['Tronc commun', 'Bâtiment', 'Travaux publics', 'Génie mécanique et électrique', 'Topographie et géomatique', 'Civil Engineering', 'Bachelor']) as n
on conflict do nothing;

-- Civil Engineering : les matières du programme déjà dans Parcours.
insert into public.entraide_dossiers (parent_id, niveau, nom, cle)
select (select id from public.entraide_dossiers where parent_id is null and cle = 'civil engineering'), 'matiere', n, public.entraide_cle(n)
from unnest(array['TECE Mathematics (optional)', 'Challenges for cities and territories', 'Materials science', 'Construction materials engineering', 'Technical design of structures and Eurocodes', 'Planning and networks', 'Thermodynamics', 'Energy of electrical systems', 'Leadership & communication 1', 'Vibration mechanics', 'Energy policies, transition and engineering project', 'Stakeholders and challenges of the construction project', 'Labour law', 'Organisation of construction sites', 'Digital analysis', 'Probability and statistics', 'Digital signal processing', 'Fluid mechanics and hydraulics', 'Soil mechanics', 'Performance of concrete materials', 'Strength of materials', 'Road innovation', 'Leadership & communication 2', 'Smart city: principles and challenges', 'Digital tools for collaborative projects (BIM)', 'Reinforced concrete', 'Construction site technology', 'Leadership & communication 3', 'Urban and environmental legislation', 'Engineering and research project 1', 'Finite element method (FEM)', 'Price studies', 'Steel construction and other structures', 'Acoustics', 'Geotechnics', 'Prestressed concrete', 'Principles of environmental regulations (RE2020) and developments', 'Climate change and dimensioning', 'Construction project management', 'Life cycle assessment of a structure']) as n
on conflict do nothing;

create or replace function public.entraide_dossier_creer(p_parent bigint, p_nom text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_nom text := btrim(regexp_replace(coalesce(p_nom, ''), '\s+', ' ', 'g'));
  v_cle text := public.entraide_cle(p_nom);
  v_niveau text := 'specialite';
  v_pere text;
  d public.entraide_dossiers%rowtype;
  v_id bigint;
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  if char_length(v_nom) < 2 or char_length(v_nom) > 80 or v_cle = '' then raise exception 'nom' using errcode = '22023'; end if;
  if p_parent is not null then
    select niveau into v_pere from public.entraide_dossiers where id = p_parent and statut = 'publie';
    if v_pere is null then raise exception 'introuvable' using errcode = '22023'; end if;
    if v_pere = 'dossier' then raise exception 'niveau' using errcode = '22023'; end if;
    v_niveau := case v_pere when 'specialite' then 'matiere' else 'dossier' end;
  end if;
  select * into d from public.entraide_dossiers where coalesce(parent_id, 0) = coalesce(p_parent, 0) and cle = v_cle;
  if found then
    if d.statut <> 'publie' then raise exception 'masque' using errcode = '22023'; end if;
    return d.id;
  end if;
  if (select count(*) from public.entraide_dossiers where cree_par = (select auth.uid()) and cree_le > now() - interval '1 day') >= 60 then
    raise exception 'limite du jour' using errcode = '42501';
  end if;
  insert into public.entraide_dossiers (parent_id, niveau, nom, cle, cree_par)
    values (p_parent, v_niveau, v_nom, v_cle, (select auth.uid()))
    on conflict do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.entraide_dossiers where coalesce(parent_id, 0) = coalesce(p_parent, 0) and cle = v_cle;
  end if;
  return v_id;
end $$;
revoke all on function public.entraide_dossier_creer(bigint, text) from public, anon;
grant execute on function public.entraide_dossier_creer(bigint, text) to authenticated;

-- Retirer un dossier vide que l'on a créé (faute de frappe).
create or replace function public.entraide_dossier_retirer(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.entraide_dossiers where parent_id = p_id)
    or exists (select 1 from public.entraide_fiches where dossier_id = p_id) then return false; end if;
  delete from public.entraide_dossiers where id = p_id and cree_par = (select auth.uid());
  return found;
end $$;
revoke all on function public.entraide_dossier_retirer(bigint) from public, anon;
grant execute on function public.entraide_dossier_retirer(bigint) to authenticated;

drop function if exists public.entraide_dossiers_liste();
create or replace function public.entraide_dossiers_liste()
returns table (id bigint, parent_id bigint, niveau text, nom text, mien boolean, signalable boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  return query select d.id, d.parent_id, d.niveau, d.nom, coalesce(d.cree_par = (select auth.uid()), false), coalesce(d.cree_par <> (select auth.uid()), false)
    from public.entraide_dossiers d where d.statut = 'publie' order by d.nom limit 5000;
end $$;
revoke all on function public.entraide_dossiers_liste() from public, anon;
grant execute on function public.entraide_dossiers_liste() to authenticated;

-- Une fiche est toujours rangée dans une matière ou dans un dossier ; la matière est recopiée pour la recherche.
create or replace function public.entraide_avant_fiche() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d public.entraide_dossiers%rowtype;
begin
  -- Ancienne version de la page (matière écrite à la main) : la matière est créée dans « Tronc commun ».
  if new.dossier_id is null and char_length(btrim(coalesce(new.matiere, ''))) >= 2 then
    new.dossier_id := public.entraide_dossier_creer((select id from public.entraide_dossiers where parent_id is null and cle = 'tronc commun'), new.matiere);
  end if;
  select * into d from public.entraide_dossiers where id = new.dossier_id and statut = 'publie';
  if not found or d.niveau = 'specialite' then raise exception 'dossier' using errcode = '22023'; end if;
  if d.niveau = 'dossier' then select * into d from public.entraide_dossiers where id = d.parent_id; end if;
  new.matiere := d.nom;
  new.etudiant_id := (select auth.uid()); new.statut := 'publie'; new.signalements := 0;
  new.telechargements := 0; new.cree_le := now(); new.titre := btrim(new.titre);
  return new;
end $$;
revoke all on function public.entraide_avant_fiche() from public, anon, authenticated;

-- Les fiches déjà déposées avant ce SQL : une matière chacune, dans « Tronc commun ».
insert into public.entraide_dossiers (parent_id, niveau, nom, cle, cree_par)
select distinct on (public.entraide_cle(f.matiere)) t.id, 'matiere', left(btrim(f.matiere), 80), public.entraide_cle(f.matiere), f.etudiant_id
from public.entraide_fiches f, public.entraide_dossiers t
where f.dossier_id is null and public.entraide_cle(f.matiere) <> '' and char_length(btrim(f.matiere)) >= 2 and t.parent_id is null and t.cle = 'tronc commun'
order by public.entraide_cle(f.matiere), f.cree_le
on conflict do nothing;
update public.entraide_fiches f set dossier_id = d.id
from public.entraide_dossiers d join public.entraide_dossiers t on t.id = d.parent_id and t.parent_id is null and t.cle = 'tronc commun'
where f.dossier_id is null and d.cle = public.entraide_cle(f.matiere);

create or replace function public.entraide_peut_publier(p_cible text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_eleve() and case p_cible
    when 'logement' then (select count(*) from public.entraide_logements l
      where l.etudiant_id = (select auth.uid()) and l.expire_le > now()) < 3
    else (select count(*) from public.entraide_fiches f
      where f.etudiant_id = (select auth.uid()) and f.cree_le > now() - interval '1 day') < 60
  end;
$$;

drop function if exists public.entraide_fiches_liste();
create or replace function public.entraide_fiches_liste()
returns table (id bigint, dossier_id bigint, matiere text, type text, annee text, titre text, chemin text, taille integer, telechargements integer,
  auteur text, cree_le timestamptz, mien boolean, masque boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  return query
    select f.id, f.dossier_id, f.matiere, f.type, f.annee, f.titre, f.chemin, f.taille, f.telechargements,
      coalesce(nullif(btrim(coalesce(e.prenom, '') || ' ' || left(coalesce(e.nom, ''), 1) || '.'), '.'), ''),
      f.cree_le, f.etudiant_id = (select auth.uid()), f.statut = 'masque'
    from public.entraide_fiches f left join public.etudiants e on e.id = f.etudiant_id
    where f.statut = 'publie' or f.etudiant_id = (select auth.uid())
    order by f.cree_le desc limit 2000;
end $$;
revoke all on function public.entraide_fiches_liste() from public, anon;
grant execute on function public.entraide_fiches_liste() to authenticated;

-- Signaler un nom de dossier déplacé, comme une fiche ou une annonce.
alter table public.entraide_signalements drop constraint if exists entraide_signalements_cible_check;
alter table public.entraide_signalements add constraint entraide_signalements_cible_check check (cible in ('logement', 'fiche', 'dossier'));
create or replace function public.entraide_signaler(p_cible text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.est_eleve() or p_cible not in ('logement', 'fiche', 'dossier') then return; end if;
  insert into public.entraide_signalements (cible, cible_id, auteur) values (p_cible, p_id, (select auth.uid())) on conflict do nothing;
  if not found then return; end if;
  if p_cible = 'logement' then
    update public.entraide_logements set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 then 'masque' else statut end
      where id = p_id and etudiant_id <> (select auth.uid()) returning signalements into n;
  elsif p_cible = 'fiche' then
    update public.entraide_fiches set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 then 'masque' else statut end
      where id = p_id and etudiant_id <> (select auth.uid()) returning signalements into n;
  else
    -- Les spécialités de départ (sans auteur) ne se signalent pas.
    update public.entraide_dossiers set signalements = signalements + 1,
      statut = case when signalements + 1 >= 3 then 'masque' else statut end
      where id = p_id and cree_par is not null and cree_par <> (select auth.uid()) returning signalements into n;
  end if;
  if n = 3 then perform public.appeler_mails('moderation', null); end if;
end $$;
revoke all on function public.entraide_signaler(text, bigint) from public, anon;
grant execute on function public.entraide_signaler(text, bigint) to authenticated;

create or replace view public.entraide_a_revoir with (security_invoker = true) as
  select 'logement' as cible, id, titre, signalements, cree_le from public.entraide_logements where statut = 'masque'
  union all
  select 'fiche', id, titre, signalements, cree_le from public.entraide_fiches where statut = 'masque'
  union all
  select 'dossier', id, nom, signalements, cree_le from public.entraide_dossiers where statut = 'masque';
revoke all on public.entraide_a_revoir from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Documents du bureau
-- ---------------------------------------------------------------------
create table if not exists public.assos_documents (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos (id) on delete cascade,
  categorie text not null check (categorie in ('statuts', 'pv', 'ag', 'contrat', 'assurance', 'finances', 'autre')),
  titre text not null check (char_length(titre) between 2 and 120),
  date_doc date not null default current_date,
  chemin text not null check (chemin ~ '^[a-z0-9-]+/[0-9]+-[a-z0-9]{6}\.(pdf|jpg|docx|xlsx|pptx|odt|ods)$'),
  taille integer not null default 0,
  depose_par uuid default auth.uid() references auth.users (id) on delete set null,
  depose_nom text not null default '',
  cree_le timestamptz not null default now()
);
create index if not exists assos_documents_asso on public.assos_documents (asso_id, date_doc desc);
comment on table public.assos_documents is 'Documents du bureau d''une asso (statuts, PV, AG…) : fichiers dans le seau privé « assos-docs », lus par l''équipe seulement.';
alter table public.assos_documents enable row level security;
revoke all on public.assos_documents from anon, authenticated;
grant select, delete on public.assos_documents to authenticated;
grant insert (asso_id, categorie, titre, date_doc, chemin, taille) on public.assos_documents to authenticated;

create or replace function public.assos_documents_avant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.depose_par := (select auth.uid()); new.cree_le := now(); new.titre := btrim(new.titre);
  select btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')) into new.depose_nom from public.etudiants e where e.id = new.depose_par;
  new.depose_nom := coalesce(new.depose_nom, '');
  if (select count(*) from public.assos_documents d where d.asso_id = new.asso_id) >= 500 then raise exception 'limite' using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function public.assos_documents_avant() from public, anon, authenticated;
drop trigger if exists assos_documents_avant on public.assos_documents;
create trigger assos_documents_avant before insert on public.assos_documents for each row execute function public.assos_documents_avant();

drop policy if exists "equipe lit les documents" on public.assos_documents;
create policy "equipe lit les documents" on public.assos_documents for select to authenticated using ((select public.est_membre_asso(asso_id)));
drop policy if exists "equipe depose un document" on public.assos_documents;
create policy "equipe depose un document" on public.assos_documents for insert to authenticated
  with check ((select public.est_membre_asso(asso_id)) and split_part(chemin, '/', 1) = asso_id);
drop policy if exists "equipe retire un document" on public.assos_documents;
create policy "equipe retire un document" on public.assos_documents for delete to authenticated
  using ((select public.est_admin_asso(asso_id)) or (depose_par = (select auth.uid()) and (select public.est_membre_asso(asso_id))));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assos-docs', 'assos-docs', false, 20971520, array['application/pdf', 'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet'])
on conflict (id) do nothing;
drop policy if exists "assos-docs lecture equipe" on storage.objects;
create policy "assos-docs lecture equipe" on storage.objects for select to authenticated
  using (bucket_id = 'assos-docs' and (select public.est_membre_asso((storage.foldername(name))[1])));
drop policy if exists "assos-docs depot equipe" on storage.objects;
create policy "assos-docs depot equipe" on storage.objects for insert to authenticated
  with check (bucket_id = 'assos-docs' and (select public.est_membre_asso((storage.foldername(name))[1])));
-- Un fichier se retire avec sa ligne : par un admin, ou par celui qui l'a déposé.
create or replace function public.assos_document_retirable(p_chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_admin_asso(split_part(p_chemin, '/', 1)) or (
    public.est_membre_asso(split_part(p_chemin, '/', 1)) and (
      exists (select 1 from public.assos_documents d where d.chemin = p_chemin and d.depose_par = (select auth.uid()))
      or not exists (select 1 from public.assos_documents d where d.chemin = p_chemin)));
$$;
revoke all on function public.assos_document_retirable(text) from public, anon;
grant execute on function public.assos_document_retirable(text) to authenticated;
drop policy if exists "assos-docs retrait equipe" on storage.objects;
create policy "assos-docs retrait equipe" on storage.objects for delete to authenticated
  using (bucket_id = 'assos-docs' and public.assos_document_retirable(name));

-- ---------------------------------------------------------------------
-- 3. Demandes de salle
-- ---------------------------------------------------------------------
-- Contact de l'école par campus. VIDE au départ : tant que l'école n'a pas donné son accord, l'asso envoie
-- la demande elle-même (mail prêt) et note la réponse. Dès qu'une ligne existe, Impact envoie la demande à ce
-- contact avec un lien pour répondre. Exemple : insert into public.salles_contacts values ('cachan', 'Prénom Nom', 'adresse@estp.fr');
create table if not exists public.salles_contacts (
  campus text primary key check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  nom text not null default '',
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
alter table public.salles_contacts enable row level security;
revoke all on public.salles_contacts from anon, authenticated;

create table if not exists public.assos_salles (
  id bigint generated always as identity primary key,
  asso_id text not null references public.assos (id) on delete cascade,
  evenement_id uuid references public.assos_evenements (id) on delete set null,
  campus text not null check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix')),
  objet text not null check (char_length(objet) between 2 and 120),
  date_salle date not null,
  debut time not null,
  fin time not null,
  personnes integer not null check (personnes between 1 and 5000),
  besoins text not null default '' check (char_length(besoins) <= 600),
  statut text not null default 'attente' check (statut in ('attente', 'accordee', 'refusee', 'annulee')),
  salle text not null default '' check (char_length(salle) <= 80),
  reponse text not null default '' check (char_length(reponse) <= 600),
  repondu_par text not null default '' check (char_length(repondu_par) <= 80),
  repondu_le timestamptz,
  envoi text not null default 'asso' check (envoi in ('asso', 'impact')),
  code text not null unique default encode(extensions.gen_random_bytes(20), 'hex'),
  demandeur uuid references auth.users (id) on delete set null,
  demandeur_nom text not null default '',
  cree_le timestamptz not null default now(),
  check (fin > debut)
);
create index if not exists assos_salles_asso on public.assos_salles (asso_id, date_salle desc);
create index if not exists assos_salles_jour on public.assos_salles (campus, date_salle);
comment on table public.assos_salles is 'Demandes de salle des assos. « code » = lien de réponse de l''école : jamais lisible par l''asso.';
alter table public.assos_salles enable row level security;
revoke all on public.assos_salles from anon, authenticated;
grant select (id, asso_id, evenement_id, campus, objet, date_salle, debut, fin, personnes, besoins, statut, salle, reponse, repondu_par, repondu_le, envoi, demandeur_nom, cree_le)
  on public.assos_salles to authenticated;
grant insert (asso_id, evenement_id, campus, objet, date_salle, debut, fin, personnes, besoins) on public.assos_salles to authenticated;
drop policy if exists "equipe lit ses salles" on public.assos_salles;
create policy "equipe lit ses salles" on public.assos_salles for select to authenticated using ((select public.est_membre_asso(asso_id)));
drop policy if exists "equipe demande une salle" on public.assos_salles;
create policy "equipe demande une salle" on public.assos_salles for insert to authenticated with check ((select public.est_membre_asso(asso_id)));

create or replace function public.assos_salles_avant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.demandeur := (select auth.uid()); new.objet := btrim(new.objet); new.besoins := btrim(new.besoins);
  new.statut := 'attente'; new.salle := ''; new.reponse := ''; new.repondu_par := ''; new.repondu_le := null; new.cree_le := now();
  select btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')) into new.demandeur_nom from public.etudiants e where e.id = new.demandeur;
  new.demandeur_nom := coalesce(new.demandeur_nom, '');
  if new.date_salle < current_date or new.date_salle > current_date + 400 then raise exception 'date' using errcode = '22023'; end if;
  if new.evenement_id is not null and not exists (select 1 from public.assos_evenements e where e.id = new.evenement_id and e.asso_id = new.asso_id) then
    new.evenement_id := null;
  end if;
  if (select count(*) from public.assos_salles s where s.asso_id = new.asso_id and s.cree_le > now() - interval '1 day') >= 10 then
    raise exception 'limite du jour' using errcode = '42501';
  end if;
  new.envoi := case when exists (select 1 from public.salles_contacts c where c.campus = new.campus) then 'impact' else 'asso' end;
  return new;
end $$;
revoke all on function public.assos_salles_avant() from public, anon, authenticated;
drop trigger if exists assos_salles_avant on public.assos_salles;
create trigger assos_salles_avant before insert on public.assos_salles for each row execute function public.assos_salles_avant();

create or replace function public.assos_salles_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.envoi = 'impact' then perform public.appeler_mails('salle', new.id); end if;
  elsif new.statut is distinct from old.statut and new.statut in ('accordee', 'refusee') then
    -- Salle accordée : elle devient le lieu de l'évènement s'il n'en avait pas.
    if new.statut = 'accordee' and new.evenement_id is not null and new.salle <> '' then
      update public.assos_evenements set lieu = new.salle where id = new.evenement_id and asso_id = new.asso_id and btrim(lieu) = '';
    end if;
    if new.envoi = 'impact' then perform public.appeler_notifs('salle', new.id::text); end if;
  end if;
  return new;
end $$;
revoke all on function public.assos_salles_apres() from public, anon, authenticated;
drop trigger if exists assos_salles_apres on public.assos_salles;
create trigger assos_salles_apres after insert or update of statut on public.assos_salles for each row execute function public.assos_salles_apres();

-- L'asso note elle-même la réponse reçue par mail (seulement si Impact n'a pas envoyé la demande), ou annule sa demande.
create or replace function public.salle_noter(p_id bigint, p_statut text, p_salle text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare s public.assos_salles%rowtype;
begin
  select * into s from public.assos_salles where id = p_id;
  if not found or not public.est_membre_asso(s.asso_id) then raise exception 'refuse' using errcode = '42501'; end if;
  if p_statut = 'annulee' then
    update public.assos_salles set statut = 'annulee' where id = p_id;
  elsif p_statut in ('accordee', 'refusee') and s.envoi = 'asso' and s.statut <> 'annulee' then
    update public.assos_salles set statut = p_statut, salle = case when p_statut = 'accordee' then left(btrim(coalesce(p_salle, '')), 80) else '' end,
      repondu_le = now() where id = p_id;
  else raise exception 'refuse' using errcode = '42501'; end if;
end $$;
revoke all on function public.salle_noter(bigint, text, text) from public, anon;
grant execute on function public.salle_noter(bigint, text, text) to authenticated;

-- Page de réponse de l'école (/salle/?c=…), sans compte : le code du mail suffit.
create or replace function public.salle_par_code(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('asso', a.nom, 'campus', s.campus, 'objet', s.objet, 'date', s.date_salle, 'debut', to_char(s.debut, 'HH24:MI'), 'fin', to_char(s.fin, 'HH24:MI'),
    'personnes', s.personnes, 'besoins', s.besoins, 'statut', s.statut, 'salle', s.salle, 'reponse', s.reponse, 'demandeur', s.demandeur_nom,
    'ce_jour', coalesce((select jsonb_agg(jsonb_build_object('asso', b.nom, 'salle', o.salle, 'debut', to_char(o.debut, 'HH24:MI'), 'fin', to_char(o.fin, 'HH24:MI')) order by o.debut)
      from public.assos_salles o join public.assos b on b.id = o.asso_id
      where o.campus = s.campus and o.date_salle = s.date_salle and o.statut = 'accordee' and o.id <> s.id), '[]'::jsonb))
  from public.assos_salles s join public.assos a on a.id = s.asso_id
  where p_code ~ '^[0-9a-f]{40}$' and s.code = p_code and s.envoi = 'impact' and s.date_salle > current_date - 30;
$$;
revoke all on function public.salle_par_code(text) from public;
grant execute on function public.salle_par_code(text) to anon, authenticated;

create or replace function public.salle_repondre(p_code text, p_statut text, p_salle text, p_reponse text, p_nom text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{40}$' or p_statut not in ('accordee', 'refusee') then return false; end if;
  if p_statut = 'accordee' and btrim(coalesce(p_salle, '')) = '' then return false; end if;
  update public.assos_salles set statut = p_statut, salle = case when p_statut = 'accordee' then left(btrim(p_salle), 80) else '' end,
    reponse = left(btrim(coalesce(p_reponse, '')), 600), repondu_par = left(btrim(coalesce(p_nom, '')), 80), repondu_le = now()
    where code = p_code and envoi = 'impact' and statut <> 'annulee' and date_salle >= current_date;
  return found;
end $$;
revoke all on function public.salle_repondre(text, text, text, text, text) from public;
grant execute on function public.salle_repondre(text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Import d'un relevé de banque dans le livre : la même opération n'entre qu'une fois.
-- ---------------------------------------------------------------------
alter table public.tresor_lignes add column if not exists import_ref text check (import_ref is null or char_length(import_ref) <= 120);
create unique index if not exists tresor_lignes_import on public.tresor_lignes (asso_id, import_ref);
