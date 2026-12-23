-- ============================================================
-- 53. Compte de démonstration pour l'examen de l'App Store (23 déc. 2026)
-- À coller dans Supabase > SQL Editor > New query > Run. Peut être relancé sans risque.
--
-- Apple demande un compte qui ouvre toute l'appli. Ce compte est isolé des vrais élèves, dans les deux sens :
--   - il ne voit que des contenus fictifs (assos, évènements, forum, entraide, classement) et jamais un vrai élève ;
--   - les vrais élèves, les assos, les entreprises et les statistiques ne le voient pas.
-- Le mot de passe n'est PAS ici : il est dans Supabase > Edge Functions > Secrets (DEMO_APPLE_MDP), vérifié par la fonction « demo ».
--
-- Après l'examen :        select public.demo_arreter();   -- supprime le compte et ses contenus, plus aucune connexion
-- Avant un autre examen : select public.demo_ouvrir();
-- ============================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Qui est un compte de démonstration, et l'interrupteur
-- ---------------------------------------------------------------------
create table if not exists public.demo_comptes (
  id uuid primary key references auth.users (id) on delete cascade
);
create table if not exists public.demo_etat (
  seul boolean primary key default true check (seul),
  actif boolean not null default true
);
insert into public.demo_etat (seul) values (true) on conflict do nothing;
alter table public.demo_comptes enable row level security;
alter table public.demo_etat enable row level security;
revoke all on public.demo_comptes, public.demo_etat from public, anon, authenticated;
grant select, insert, delete on public.demo_comptes to service_role;
grant select on public.demo_etat to service_role;

create or replace function public.est_demo_id(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.demo_comptes d where d.id = p);
$$;
create or replace function public.est_demo() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_demo_id((select auth.uid()));
$$;
-- Le dossier d'un fichier (premier morceau du chemin = le compte qui l'a déposé) est-il du même monde que moi ?
create or replace function public.demo_meme_dossier(p_dossier text) returns boolean
language sql stable security definer set search_path = '' as $$
  -- Identifiants fixes (fonction « demo ») : ses fichiers restent cachés des élèves même une fois le compte supprimé.
  select (coalesce(p_dossier, '') like 'd0000000-0000-4000-8000-%') = public.est_demo();
$$;
revoke all on function public.est_demo_id(uuid), public.est_demo(), public.demo_meme_dossier(text) from public, anon;
grant execute on function public.est_demo(), public.demo_meme_dossier(text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Assos : le compte de démonstration ne voit que les assos fictives, les élèves ne voient que les vraies.
--    Règles « restrictives » : elles s'ajoutent aux règles existantes sans les changer.
-- ---------------------------------------------------------------------
drop policy if exists "demo a part" on public.assos;
create policy "demo a part" on public.assos as restrictive for select to authenticated
  using ((id like 'demo-apple-%') = (select public.est_demo()));
drop policy if exists "demo a part" on public.assos_evenements;
create policy "demo a part" on public.assos_evenements as restrictive for select to authenticated
  using ((asso_id like 'demo-apple-%') = (select public.est_demo()));
drop policy if exists "demo a part" on public.assos_annonces;
create policy "demo a part" on public.assos_annonces as restrictive for select to authenticated
  using ((asso_id like 'demo-apple-%') = (select public.est_demo()));
drop policy if exists "demo a part" on public.assos_sondages;
create policy "demo a part" on public.assos_sondages as restrictive for select to authenticated
  using ((asso_id like 'demo-apple-%') = (select public.est_demo()));
drop policy if exists "demo a part" on public.sports;
create policy "demo a part" on public.sports as restrictive for select to authenticated
  using ((asso_id like 'demo-apple-%') = (select public.est_demo()));

drop policy if exists "demo a part" on public.sports_creneaux;
create policy "demo a part" on public.sports_creneaux as restrictive for select to authenticated
  using (exists (select 1 from public.sports s where s.id = sport_id));
drop policy if exists "demo a part" on public.sports_matchs;
create policy "demo a part" on public.sports_matchs as restrictive for select to authenticated
  using (exists (select 1 from public.sports s where s.id = sport_id));

create or replace function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean, a_venir bigint, membres bigint, prochain timestamptz, recrute boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'),
    (select count(*) from public.assos_adherents h where h.asso_id = a.id and h.statut = 'valide')
      + (select count(*) from public.assos_membres m where m.asso_id = a.id),
    (select min(e.debut) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'),
    a.recrute
  from public.assos a
  where a.active and public.est_eleve() and (a.id like 'demo-apple-%') = (select public.est_demo())
  order by a.nom;
$$;

-- Le compte de démonstration ne peut pas agir sur une vraie asso (et l'inverse), même en connaissant son identifiant.
create or replace function public.demo_garde_asso() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l jsonb := to_jsonb(new); v_qui uuid; v_asso text;
begin
  v_qui := coalesce(l ->> 'etudiant_id', l ->> 'membre_id')::uuid;
  v_asso := coalesce(l ->> 'asso_id',
    (select e.asso_id from public.assos_evenements e where e.id = (l ->> 'evenement_id')::uuid));
  if v_asso is not null and (v_asso like 'demo-apple-%') <> public.est_demo_id(v_qui) then
    raise exception 'introuvable' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.demo_garde_asso() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['assos_abonnes', 'assos_adherents', 'assos_membres', 'assos_demandes', 'assos_roles_demandes',
    'assos_billets', 'assos_billets_attente', 'assos_candidatures', 'assos_liste_attente'] loop
    execute format('drop trigger if exists demo_garde on public.%I', t);
    execute format('create trigger demo_garde before insert on public.%I for each row execute function public.demo_garde_asso()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Forum, commentaires des réels, logements, fiches : ces listes passent toutes par est_bloque().
--    Un auteur d'un « autre monde » (démonstration ou non) est traité comme un auteur bloqué.
-- ---------------------------------------------------------------------
create or replace function public.est_bloque(p_espace text, p_auteur uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_demo_id(p_auteur) <> public.est_demo()
    or exists (select 1 from public.blocages b where b.bloqueur = (select auth.uid()) and b.espace = p_espace and b.bloque = p_auteur);
$$;

-- Dossiers des annales : ceux de l'école (sans auteur) pour tous, les autres chacun de son côté.
create or replace function public.entraide_dossiers_liste()
returns table (id bigint, parent_id bigint, niveau text, nom text, mien boolean, signalable boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  return query select d.id, d.parent_id, d.niveau, d.nom, coalesce(d.cree_par = (select auth.uid()), false), coalesce(d.cree_par <> (select auth.uid()), false)
    from public.entraide_dossiers d
    where d.statut = 'publie' and (d.cree_par is null or public.est_demo_id(d.cree_par) = (select public.est_demo()))
    order by d.nom limit 5000;
end $$;

drop policy if exists "entraide lecture eleves" on storage.objects;
create policy "entraide lecture eleves" on storage.objects for select to authenticated
  using (bucket_id = 'entraide' and (select public.est_eleve()) and public.demo_meme_dossier((storage.foldername(name))[1]));

-- ---------------------------------------------------------------------
-- 4. Classement des jeux, retours de stage, « J'aime »
-- ---------------------------------------------------------------------
create or replace function public.classement_top(p_cursus text default '')
returns table (rang bigint, pseudo text, points integer, moi boolean)
language sql stable security definer set search_path = '' as $$
  with base as (
    select c.etudiant_id, e.pseudo, (c.points_parcours + c.points_jeux) as points
    from public.classement c
    join public.etudiants e on e.id = c.etudiant_id
    where e.pseudo is not null
      and (coalesce(p_cursus, '') = '' or c.cursus = p_cursus)
      and (c.points_parcours + c.points_jeux) > 0
      and public.est_demo_id(c.etudiant_id) = (select public.est_demo())
  ), r as (
    select rank() over (order by points desc) as rang, pseudo, points, etudiant_id = (select auth.uid()) as moi from base
  )
  select rang, pseudo, points, moi from r
  where public.est_eleve() and (rang <= 10 or moi)
  order by rang, pseudo
  limit 11;
$$;

-- Le compte de démonstration lit les retours de stage sans la signature des élèves.
create or replace function public.retours_liste(p_entreprise text default null)
returns table (id bigint, entreprise_id text, entreprise_nom text, poste text, type_stage text, ville text, annee integer, mois_debut integer,
  duree_mois integer, missions text, encadrement integer, ambiance integer, note integer, gratification integer, heures_semaine integer,
  teletravail text, avantages text, conseil text, recommande boolean, auteur text, cree_le timestamptz, mien boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_demo boolean;
begin
  if not public.est_eleve() then raise exception 'connexion requise' using errcode = '42501'; end if;
  v_demo := public.est_demo();
  return query
    select r.id, r.entreprise_id, r.entreprise_nom, r.poste, r.type_stage, r.ville, r.annee, r.mois_debut, r.duree_mois, r.missions,
      r.encadrement, r.ambiance, r.note, r.gratification, r.heures_semaine, r.teletravail, r.avantages,
      r.conseil, r.recommande,
      case when r.anonyme or v_demo then '' else coalesce(nullif(btrim(e.prenom || ' ' || left(coalesce(e.nom, ''), 1) || '.'), '.'), '') end,
      r.cree_le, r.etudiant_id = (select auth.uid())
    from public.retours_stage r left join public.etudiants e on e.id = r.etudiant_id
    where r.statut = 'publie' and (p_entreprise is null or r.entreprise_id = p_entreprise)
      and (v_demo or not public.est_demo_id(r.etudiant_id))
    order by r.cree_le desc limit 500;
end $$;

create or replace function public.reels_compteurs(p_reels text[])
returns table (reel text, jaime bigint, commentaires bigint, moi_jaime boolean, moi_enregistre boolean)
language sql stable security definer set search_path = '' as $$
  select r.reel,
    (select count(*) from public.reels_jaime j where j.reel = r.reel and (j.membre = (select auth.uid()) or not public.est_demo_id(j.membre))),
    (select count(*) from public.reels_commentaires c where c.reel = r.reel and c.statut = 'publie' and not public.est_bloque('signe', c.auteur)),
    exists (select 1 from public.reels_jaime j where j.reel = r.reel and j.membre = (select auth.uid())),
    exists (select 1 from public.reels_enregistres e where e.reel = r.reel and e.membre = (select auth.uid()))
  from unnest(p_reels[1:60]) as r(reel);
$$;

-- ---------------------------------------------------------------------
-- 5. Chiffres : le compte de démonstration n'y compte pas
-- ---------------------------------------------------------------------
create or replace function public.communaute_chiffres() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'eleves', (select count(*) from public.etudiants e where not public.est_demo_id(e.id)),
    'semaine', (select count(*) from public.etudiants e where e.cree_le > now() - interval '7 days' and not public.est_demo_id(e.id)),
    'sujets_semaine', (select count(*) from public.forum_sujets s where s.statut = 'publie' and s.cree_le > now() - interval '7 days' and not public.est_demo_id(s.auteur)));
$$;

create or replace function public.evenements_compteurs()
returns table (evenement_id text, n bigint)
language sql stable security definer set search_path = '' as $$
  select p.evenement_id, count(*) from public.evenements_participants p
  where p.etudiant_id = (select auth.uid()) or not public.est_demo_id(p.etudiant_id)
  group by p.evenement_id;
$$;

-- Salaires, votes, questions aux entreprises, entreprises suivies : rien n'est enregistré pour ce compte.
create or replace function public.demo_ignore() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l jsonb := to_jsonb(new);
begin
  if public.est_demo_id(coalesce(l ->> 'etudiant_id', l ->> 'auteur')::uuid) then return null; end if;
  return new;
end $$;
revoke all on function public.demo_ignore() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['gratifications', 'classement_votes', 'sondage_votes', 'entreprises_questions', 'entreprises_abonnes'] loop
    execute format('drop trigger if exists a_demo_ignore on public.%I', t);
    execute format('create trigger a_demo_ignore before insert on public.%I for each row execute function public.demo_ignore()', t);
  end loop;
end $$;

-- Jamais visible par une entreprise, même si la case du profil est cochée pendant l'examen.
create or replace function public.demo_profil_cache() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.est_demo_id(new.id) then new.visible_entreprises := false; new.alerte_offres := false; end if;
  return new;
end $$;
revoke all on function public.demo_profil_cache() from public, anon, authenticated;
drop trigger if exists demo_profil_cache on public.etudiants;
create trigger demo_profil_cache before insert or update on public.etudiants for each row execute function public.demo_profil_cache();

-- Tableau de bord de Timo.
create or replace view public.etudiants_reels with (security_invoker = true) as
  select e.* from public.etudiants e where not exists (select 1 from public.demo_comptes d where d.id = e.id);
revoke all on public.etudiants_reels from public, anon, authenticated;

create or replace view public.statistiques as
  select 'Élèves inscrits'::text as indicateur, count(*)::text as valeur from public.etudiants_reels
  union all select 'Inscrits ces 7 derniers jours', count(*)::text from public.etudiants_reels where cree_le > now() - interval '7 days'
  union all select 'Profils complets (CV + présentation)', count(*)::text from public.etudiants_reels where cv_nom <> '' and presentation <> ''
  union all select 'Profils visibles par les entreprises', count(*)::text from public.etudiants_reels where visible_entreprises
  union all select 'Profils vérifiés', count(*)::text from public.etudiants_reels where verifie
  union all select 'Candidatures en un clic', count(*)::text from public.candidatures c where not public.est_demo_id(c.etudiant_id)
  union all select 'Sujets du forum', count(*)::text from public.forum_sujets s where not public.est_demo_id(s.auteur)
  union all select 'Réponses du forum', count(*)::text from public.forum_reponses r where not public.est_demo_id(r.auteur)
  union all select 'Inscrits grâce au parrainage', count(*)::text from public.etudiants_reels where parraine_par <> ''
  union all select 'Votes à la question de la semaine', count(*)::text from public.sondage_votes;
create or replace view public.statistiques_semaines as
  select date_trunc('week', cree_le)::date as semaine, count(*) as nouveaux_inscrits
  from public.etudiants_reels group by 1 order by 1 desc;
create or replace view public.statistiques_ecoles as
  select coalesce(nullif(ecole_autre, ''), nullif(ecole, ''), '(non renseignée)') as ecole, count(*) as eleves,
    count(*) filter (where visible_entreprises) as visibles
  from public.etudiants_reels group by 1 order by 2 desc;
create or replace view public.statistiques_specialites as
  select coalesce(nullif(specialite, ''), '(non renseignée)') as specialite, annee, count(*) as eleves
  from public.etudiants_reels group by 1, annee order by 3 desc;
create or replace view public.assos_liens as
  select a.nom, 'https://impactestp.fr/assos/rejoindre/?c=' || c.code as lien,
    exists (select 1 from public.assos_membres m where m.asso_id = a.id and m.admin) as president_inscrit
  from public.assos a join public.assos_codes c on c.asso_id = a.id and c.type = 'revendication'
  where a.id not like 'demo-apple-%'
  order by a.nom;

-- ---------------------------------------------------------------------
-- 6. Contenus fictifs. Appelé par la fonction « demo » à chaque connexion : crée ce qui manque et remet les dates à venir.
--    p_moi = le compte de l'examinateur, p_autre = un second élève fictif, auteur des messages et des annonces.
-- ---------------------------------------------------------------------
create or replace function public.demo_preparer(p_moi uuid, p_autre uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j date := (now() at time zone 'Europe/Paris')::date;
  v_sujet bigint; v_matiere bigint; v_spe bigint;
  h constant text := 'Europe/Paris';
begin
  if not (select actif from public.demo_etat) then raise exception 'ferme'; end if;
  insert into public.demo_comptes (id) values (p_moi), (p_autre) on conflict do nothing;
  insert into public.etudiants (id, prenom, nom, ecole, annee, specialite, recherche, disponibilite, presentation, langue, pseudo, visible_entreprises, alerte_offres)
  values (p_moi, 'Alex', 'Exemple', 'ESTP', '2e année', 'Bâtiment', array['Stage 2A'], '', 'Profil fictif, créé pour la démonstration de l''appli.', 'fr', 'Alex_demo', false, false),
         (p_autre, 'Camille', 'Exemple', 'ESTP', '3e année', 'Travaux publics', '{}', '', '', 'fr', 'Camille_demo', false, false)
  on conflict (id) do nothing;
  insert into public.ecole_verifications (etudiant_id, email_ecole, envoye_le, confirme_le)
  select u.id, u.email, now(), now() from auth.users u where u.id in (p_moi, p_autre)
  on conflict (etudiant_id) do nothing;
  insert into public.agendas_eleves (etudiant_id, url) values (p_moi, 'https://demo.impactestp.fr/emploi-du-temps.ics') on conflict (etudiant_id) do nothing;

  -- Assos et évènements.
  insert into public.assos (id, nom, campus, categorie, description) values
    ('demo-apple-cine', 'Ciné-club (démo)', 'cachan', 'culture', 'Asso fictive. Une projection par mois, suivie d''un débat.'),
    ('demo-apple-voile', 'Club voile (démo)', 'cachan', 'sport', 'Asso fictive. Sorties en mer et initiation pour les débutants.'),
    ('demo-apple-chantiers', 'Visites de chantiers (démo)', 'tous', 'pro', 'Asso fictive. Une visite de chantier par mois avec des ingénieurs.')
  on conflict (id) do nothing;
  delete from public.assos_codes where asso_id like 'demo-apple-%';
  insert into public.assos_evenements (id, asso_id, titre, debut, fin, lieu, description, places, visibilite) values
    ('d0000000-0000-4000-8000-000000000001', 'demo-apple-cine', 'Projection et débat', (j + 2 + time '18:30') at time zone h, (j + 2 + time '21:00') at time zone h, 'Amphi A', 'Évènement fictif. Prends ton billet pour voir le QR code.', 80, 'public'),
    ('d0000000-0000-4000-8000-000000000002', 'demo-apple-chantiers', 'Visite d''un chantier de gare', (j + 6 + time '14:00') at time zone h, (j + 6 + time '17:00') at time zone h, 'Rendez-vous devant l''école', 'Évènement fictif. Casque et chaussures fournis.', 20, 'public'),
    ('d0000000-0000-4000-8000-000000000003', 'demo-apple-voile', 'Sortie d''initiation', (j + 11 + time '09:00') at time zone h, (j + 11 + time '18:00') at time zone h, 'Base nautique', 'Évènement fictif, ouvert aux débutants.', 12, 'public')
  on conflict (id) do update set debut = excluded.debut, fin = excluded.fin, statut = 'publie'
    where public.assos_evenements.debut < now() + interval '1 day';
  insert into public.assos_abonnes (asso_id, etudiant_id) values ('demo-apple-cine', p_moi) on conflict do nothing;

  -- Classement des jeux.
  insert into public.classement (etudiant_id, cursus, points_parcours, points_jeux) values (p_moi, '', 40, 20), (p_autre, '', 90, 30)
  on conflict (etudiant_id) do nothing;

  -- Forum.
  if not exists (select 1 from public.forum_sujets where auteur = p_autre) then
    insert into public.forum_sujets (auteur, rubrique, titre, texte)
    values (p_autre, 'vie-ecole', 'Où réviser au calme sur le campus ?', 'Message fictif. Je cherche un endroit calme pour préparer les partiels, vous allez où ?') returning id into v_sujet;
    insert into public.forum_reponses (sujet_id, auteur, texte) values (v_sujet, p_autre, 'Message fictif. La bibliothèque reste ouverte plus tard en période de partiels.');
    insert into public.forum_sujets (auteur, rubrique, titre, texte)
    values (p_autre, 'bons-plans', 'Quand chercher son stage de 2e année ?', 'Message fictif. Vous avez commencé vos recherches combien de mois avant ?');
  end if;

  -- Entraide : ces tables notent l'auteur connecté, on se met donc à la place du second élève fictif.
  perform set_config('request.jwt.claim.sub', p_autre::text, true);
  if not exists (select 1 from public.entraide_logements where etudiant_id = p_autre) then
    insert into public.entraide_logements (type, campus, ville, titre, texte, loyer, debut, meuble, contact)
    values ('coloc', 'cachan', 'Cachan', 'Chambre dans une colocation de 3', 'Annonce fictive. Dix minutes à pied du campus.', 520, j + 30, true, 'contact@impactestp.fr');
  else
    update public.entraide_logements set expire_le = now() + interval '60 days', debut = j + 30 where etudiant_id = p_autre;
  end if;
  if not exists (select 1 from public.entraide_fiches where etudiant_id = p_autre) then
    select d.id into v_spe from public.entraide_dossiers d where d.parent_id is null and d.cle = 'tronc commun';
    if v_spe is not null then
      insert into public.entraide_dossiers (parent_id, niveau, nom, cle, cree_par)
      values (v_spe, 'matiere', 'Matière de démonstration', 'demo apple', p_autre) returning id into v_matiere;
      insert into public.entraide_fiches (dossier_id, matiere, type, annee, titre, chemin, taille)
      values (v_matiere, 'Matière de démonstration', 'fiche', 'a2', 'Fiche de démonstration', p_autre::text || '/1-demo01.pdf', 1000);
    end if;
  end if;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
revoke all on function public.demo_preparer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_preparer(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------
-- 7. Tout effacer, fermer, rouvrir
-- ---------------------------------------------------------------------
create or replace function public.demo_effacer() returns void
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[] := array(select id from public.demo_comptes);
begin
  -- Les dossiers d'annales restent quand leur auteur part : on les retire d'abord, sinon les élèves les verraient.
  delete from public.entraide_fiches where etudiant_id = any (v_ids);
  delete from public.entraide_dossiers where cree_par = any (v_ids) and niveau = 'dossier';
  delete from public.entraide_dossiers where cree_par = any (v_ids) and niveau = 'matiere';
  delete from public.entraide_dossiers where cree_par = any (v_ids);
  delete from public.assos where id like 'demo-apple-%';
  delete from auth.users where id = any (v_ids);
end $$;
create or replace function public.demo_arreter() returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.demo_etat set actif = false where seul;
  perform public.demo_effacer();
  return 'Compte de démonstration fermé et effacé.';
end $$;
create or replace function public.demo_ouvrir() returns text
language plpgsql security definer set search_path = '' as $$
begin
  update public.demo_etat set actif = true where seul;
  return 'Compte de démonstration ouvert : il se recrée à la prochaine connexion.';
end $$;
revoke all on function public.demo_effacer(), public.demo_arreter(), public.demo_ouvrir() from public, anon, authenticated, service_role;

-- L'examinateur essaie « Supprimer mon compte » : tout part, et la connexion suivante repart de zéro.
create or replace function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if public.est_demo() then perform public.demo_effacer(); return; end if;
  delete from auth.users where id = auth.uid();
end $$;

commit;

select 'SQL 53 en place' as resultat, (select actif from public.demo_etat) as ouvert;
