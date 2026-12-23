-- =====================================================================
-- Impact ESTP : SQL 50 (23 déc. 2026) : modération et blocage, demandés par Apple (règle 1.2, contenu écrit par les utilisateurs).
--   1. Filtre de mots : un message du forum, un commentaire de réel, une annonce, une fiche ou un nom de dossier
--      qui contient une insulte ou une menace de la liste est refusé avant d'être enregistré.
--   2. Bloquer : l'élève ne voit plus ce qu'écrit une personne. Bloquer compte aussi comme un signalement.
-- Le forum est anonyme : un blocage fait sur le forum ne vaut QUE sur le forum. Sinon, voir un « Prénom N. »
-- disparaître des réels ou de l'Entraide révélerait qui a écrit le message anonyme.
-- La base ne dit jamais qui est bloqué : l'élève voit seulement un nombre, et peut tout débloquer.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- Demande les SQL 06, 21, 48 et 49.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Filtre de mots
-- ---------------------------------------------------------------------
-- Pour ajouter un mot : Table Editor > moderation_mots (minuscules, sans accent). Le pluriel en s ou x est compris.
-- Laissés de côté exprès, car courants dans le BTP ou à l'école : bâtard (mortier), suceuse (drague), PD (permis de démolir).
create table if not exists public.moderation_mots (mot text primary key check (mot = lower(btrim(mot)) and mot <> ''));
comment on table public.moderation_mots is 'Mots et expressions refusés à la publication (forum, commentaires des réels, Entraide). Minuscules, sans accent.';
alter table public.moderation_mots enable row level security;
revoke all on public.moderation_mots from anon, authenticated;
insert into public.moderation_mots (mot) values
  ('connard'), ('connarde'), ('connasse'), ('conard'), ('conasse'), ('encule'), ('enculee'), ('enculer'),
  ('salope'), ('salopard'), ('pute'), ('pouffiasse'), ('petasse'), ('nique'), ('niquer'), ('niquez'),
  ('ntm'), ('fdp'), ('tarlouze'), ('tafiole'), ('pede'), ('gouine'), ('negre'), ('negresse'),
  ('bougnoul'), ('bougnoule'), ('youpin'), ('youpine'), ('chinetoque'), ('niakoue'), ('bamboula'), ('branleur'),
  ('branleuse'), ('branlette'), ('porno'), ('pornhub'), ('partouze'), ('sodomie'), ('fuck'), ('fucking'),
  ('fucker'), ('motherfucker'), ('bitch'), ('cunt'), ('whore'), ('slut'), ('asshole'), ('nigger'),
  ('nigga'), ('faggot'), ('kys'), ('porn'), ('puttana'), ('vaffanculo'), ('frocio'), ('stronzo'),
  ('hurensohn'), ('fotze'), ('schwuchtel'), ('arschloch'), ('puta'), ('maricon'), ('gilipollas'), ('cabron'),
  ('caralho'), ('viado'), ('orospu'), ('siktir'), ('kurwa'), ('jebac'), ('chuj'), ('ta gueule'),
  ('va te faire foutre'), ('fils de pute'), ('suicide toi'), ('va te suicider'), ('va te pendre'), ('tu vas crever'), ('tue toi'), ('je vais te tuer'),
  ('je vais te frapper'), ('sale arabe'), ('sale juif'), ('sale juive'), ('sale noir'), ('sale noire'), ('heil hitler'), ('sieg heil'),
  ('kill yourself'), ('i will kill you'), ('hijo de puta')
on conflict do nothing;

-- Sans accent ni ponctuation, « c0nn@rd » et « connaaaard » ramenés à « connard ».
create or replace function public.moderation_refuse(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  with t as (select ' ' || regexp_replace(public.entraide_cle(translate(lower(coalesce(p, '')), '@$013457', 'asoieast')), '(.)\1{2,}', '\1', 'g') || ' ' as x)
  select exists (select 1 from t, public.moderation_mots m
    where strpos(t.x, ' ' || m.mot || ' ') > 0 or strpos(t.x, ' ' || m.mot || 's ') > 0 or strpos(t.x, ' ' || m.mot || 'x ') > 0);
$$;
revoke all on function public.moderation_refuse(text) from public, anon, authenticated;

-- Un seul déclencheur pour toutes les tables : les colonnes à lire sont données en paramètres.
create or replace function public.moderation_avant() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; ligne jsonb := to_jsonb(new);
begin
  foreach k in array tg_argv loop
    if public.moderation_refuse(ligne ->> k) then raise exception 'mots refuses' using errcode = '22023'; end if;
  end loop;
  return new;
end $$;
revoke all on function public.moderation_avant() from public, anon, authenticated;

drop trigger if exists moderation_mots on public.forum_sujets;
create trigger moderation_mots before insert or update of titre, texte on public.forum_sujets
  for each row execute function public.moderation_avant('titre', 'texte');
drop trigger if exists moderation_mots on public.forum_reponses;
create trigger moderation_mots before insert or update of texte on public.forum_reponses
  for each row execute function public.moderation_avant('texte');
drop trigger if exists moderation_mots on public.reels_commentaires;
create trigger moderation_mots before insert or update of texte on public.reels_commentaires
  for each row execute function public.moderation_avant('texte');
drop trigger if exists moderation_mots on public.entraide_logements;
create trigger moderation_mots before insert or update of titre, texte, ville, contact on public.entraide_logements
  for each row execute function public.moderation_avant('titre', 'texte', 'ville', 'contact');
drop trigger if exists moderation_mots on public.entraide_fiches;
create trigger moderation_mots before insert or update of titre on public.entraide_fiches
  for each row execute function public.moderation_avant('titre');
drop trigger if exists moderation_mots on public.entraide_dossiers;
create trigger moderation_mots before insert or update of nom on public.entraide_dossiers
  for each row execute function public.moderation_avant('nom');

-- ---------------------------------------------------------------------
-- 2. Bloquer l'auteur d'un message
-- ---------------------------------------------------------------------
-- espace : 'forum' (anonyme) ou 'signe' (commentaires des réels et Entraide, où le prénom s'affiche déjà).
create table if not exists public.blocages (
  bloqueur uuid not null references auth.users (id) on delete cascade,
  bloque uuid not null references auth.users (id) on delete cascade,
  espace text not null check (espace in ('forum', 'signe')),
  cree_le timestamptz not null default now(),
  primary key (bloqueur, espace, bloque),
  check (bloqueur <> bloque)
);
comment on table public.blocages is 'Qui ne veut plus voir qui. Jamais lisible depuis l''appli (forum anonyme).';
alter table public.blocages enable row level security;
revoke all on public.blocages from anon, authenticated;

-- Réservée aux fonctions de lecture : un élève ne peut pas l'appeler pour tester une personne.
create or replace function public.est_bloque(p_espace text, p_auteur uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocages b where b.bloqueur = (select auth.uid()) and b.espace = p_espace and b.bloque = p_auteur);
$$;
revoke all on function public.est_bloque(text, uuid) from public, anon, authenticated;

-- L'auteur est retrouvé par la base à partir du message ; rien n'est renvoyé sur lui.
create or replace function public.bloquer_auteur(p_type text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare moi uuid := (select auth.uid()); v_auteur uuid; v_espace text := 'signe';
begin
  if moi is null or (p_type <> 'reel' and not public.est_eleve()) then raise exception 'connexion requise' using errcode = '42501'; end if;
  case p_type
    when 'sujet' then v_espace := 'forum'; select s.auteur into v_auteur from public.forum_sujets s where s.id = p_id and s.statut = 'publie';
    when 'reponse' then v_espace := 'forum'; select r.auteur into v_auteur from public.forum_reponses r where r.id = p_id and r.statut = 'publie';
    when 'reel' then select c.auteur into v_auteur from public.reels_commentaires c where c.id = p_id and c.statut = 'publie';
    when 'logement' then select l.etudiant_id into v_auteur from public.entraide_logements l where l.id = p_id and l.statut = 'publie';
    when 'fiche' then select f.etudiant_id into v_auteur from public.entraide_fiches f where f.id = p_id and f.statut = 'publie';
    else raise exception 'type' using errcode = '22023';
  end case;
  if v_auteur is null or v_auteur = moi then raise exception 'introuvable' using errcode = '22023'; end if;
  insert into public.blocages (bloqueur, bloque, espace) values (moi, v_auteur, v_espace) on conflict do nothing;
  if v_espace = 'forum' then perform public.forum_signaler(p_type, p_id);
  elsif p_type = 'reel' then perform public.reels_signaler(p_id);
  else perform public.entraide_signaler(p_type, p_id); end if;
end $$;
revoke all on function public.bloquer_auteur(text, bigint) from public, anon;
grant execute on function public.bloquer_auteur(text, bigint) to authenticated;

-- Mon profil > Compte : combien de personnes bloquées, et tout débloquer.
create or replace function public.mes_blocages() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.blocages where bloqueur = (select auth.uid());
$$;
revoke all on function public.mes_blocages() from public, anon;
grant execute on function public.mes_blocages() to authenticated;
create or replace function public.tout_debloquer() returns void
language sql security definer set search_path = '' as $$
  delete from public.blocages where bloqueur = (select auth.uid());
$$;
revoke all on function public.tout_debloquer() from public, anon;
grant execute on function public.tout_debloquer() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Lectures : les mêmes fonctions qu'avant, sans les messages des personnes bloquées
-- ---------------------------------------------------------------------
-- Forum (SQL 06)
create or replace function public.forum_liste(p_rubrique text default '', p_entreprise text default '', p_limite integer default 30, p_avant timestamptz default null)
returns table (id bigint, rubrique text, entreprise_id text, entreprise_nom text, titre text, extrait text, auteur jsonb, est_moi boolean, statut text, nb_reponses integer, a_reponse_pro boolean, cree_le timestamptz, derniere_activite timestamptz)
language plpgsql security definer stable set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.est_eleve() then return; end if;
  return query
    select s.id, s.rubrique, s.entreprise_id, s.entreprise_nom, s.titre, left(s.texte, 220), public.forum_signature(s.auteur),
           s.auteur = (select auth.uid()), s.statut,
           greatest(s.nb_reponses - (select count(*) from public.forum_reponses r where r.sujet_id = s.id and r.statut = 'publie' and public.est_bloque('forum', r.auteur))::integer, 0),
           s.reponse_pro <> '', s.cree_le, s.derniere_activite
    from public.forum_sujets s
    where (s.statut = 'publie' or s.auteur = (select auth.uid()))
      and not public.est_bloque('forum', s.auteur)
      and (p_rubrique = '' or s.rubrique = p_rubrique)
      and (p_entreprise = '' or s.entreprise_id = p_entreprise)
      and (p_avant is null or s.derniere_activite < p_avant)
    order by s.derniere_activite desc
    limit least(greatest(p_limite, 1), 50);
end $$;

create or replace function public.forum_sujet(p_id bigint) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare s record; moi uuid := (select auth.uid());
begin
  if not public.est_eleve() then return null; end if;
  select * into s from public.forum_sujets where id = p_id and (statut = 'publie' or auteur = moi) and not public.est_bloque('forum', auteur);
  if s is null then return null; end if;
  return jsonb_build_object(
    'id', s.id, 'rubrique', s.rubrique, 'entreprise_id', s.entreprise_id, 'entreprise_nom', s.entreprise_nom,
    'titre', s.titre, 'texte', s.texte, 'statut', s.statut, 'cree_le', s.cree_le,
    'auteur', public.forum_signature(s.auteur), 'est_moi', s.auteur = moi,
    'reponse_pro', s.reponse_pro, 'reponse_pro_auteur', s.reponse_pro_auteur,
    'reponses', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'texte', r.texte, 'statut', r.statut, 'cree_le', r.cree_le, 'utiles', r.utiles,
        'auteur', public.forum_signature(r.auteur), 'est_moi', r.auteur = moi,
        'est_auteur_sujet', r.auteur = s.auteur,
        'a_vote', exists (select 1 from public.forum_utiles u where u.reponse_id = r.id and u.auteur = moi)
      ) order by r.cree_le)
      from public.forum_reponses r where r.sujet_id = s.id and (r.statut = 'publie' or r.auteur = moi)
        and not public.est_bloque('forum', r.auteur)), '[]'::jsonb)
  );
end $$;

create or replace function public.forum_apres_reponse() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'publie' and (tg_op = 'INSERT' or old.statut <> 'publie') then
    update public.forum_sujets set nb_reponses = nb_reponses + 1, derniere_activite = now() where id = new.sujet_id;
    -- Pas de mail si l'auteur du sujet a bloqué l'auteur de la réponse.
    if not exists (select 1 from public.blocages b join public.forum_sujets s on s.auteur = b.bloqueur
        where s.id = new.sujet_id and b.bloque = new.auteur and b.espace = 'forum') then
      perform public.appeler_mails('reponse', new.id);
    end if;
  elsif tg_op = 'UPDATE' and old.statut = 'publie' and new.statut <> 'publie' then
    update public.forum_sujets set nb_reponses = greatest(nb_reponses - 1, 0) where id = new.sujet_id;
  end if;
  if new.statut = 'en_attente' and tg_op = 'INSERT' then perform public.appeler_mails('moderation', null); end if;
  return new;
end $$;

-- Commentaires des réels (SQL 21)
create or replace function public.reels_commentaires_lire(p_reel text)
returns table (id bigint, qui text, texte text, cree_le timestamptz, mien boolean, en_attente boolean)
language sql security definer stable set search_path = '' as $$
  select c.id,
    coalesce(nullif(btrim(e.prenom || ' ' || left(e.nom, 1) || case when e.nom <> '' then '.' else '' end), ''), 'Élève'),
    c.texte, c.cree_le, c.auteur = (select auth.uid()), c.statut = 'en_attente'
  from public.reels_commentaires c
  left join public.etudiants e on e.id = c.auteur
  where c.reel = p_reel and (c.statut = 'publie' or (c.statut = 'en_attente' and c.auteur = (select auth.uid())))
    and not public.est_bloque('signe', c.auteur)
  order by c.cree_le desc
  limit 100;
$$;

create or replace function public.reels_compteurs(p_reels text[])
returns table (reel text, jaime bigint, commentaires bigint, moi_jaime boolean, moi_enregistre boolean)
language sql security definer stable set search_path = '' as $$
  select r.reel,
    (select count(*) from public.reels_jaime j where j.reel = r.reel),
    (select count(*) from public.reels_commentaires c where c.reel = r.reel and c.statut = 'publie' and not public.est_bloque('signe', c.auteur)),
    exists (select 1 from public.reels_jaime j where j.reel = r.reel and j.membre = (select auth.uid())),
    exists (select 1 from public.reels_enregistres e where e.reel = r.reel and e.membre = (select auth.uid()))
  from unnest(p_reels[1:60]) as r(reel);
$$;

-- Entraide (SQL 48 et 49)
create or replace function public.entraide_logements_liste()
returns table (id bigint, type text, campus text, ville text, titre text, texte text, loyer integer, debut date, meuble boolean,
  contact text, auteur text, cree_le timestamptz, mien boolean, masque boolean)
language plpgsql security definer stable set search_path = '' as $$
begin
  if not public.est_eleve() then raise exception 'reserve aux eleves ESTP' using errcode = '42501'; end if;
  return query
    select l.id, l.type, l.campus, l.ville, l.titre, l.texte, l.loyer, l.debut, l.meuble, l.contact,
      coalesce(nullif(btrim(coalesce(e.prenom, '') || ' ' || left(coalesce(e.nom, ''), 1) || '.'), '.'), ''),
      l.cree_le, l.etudiant_id = (select auth.uid()), l.statut = 'masque'
    from public.entraide_logements l left join public.etudiants e on e.id = l.etudiant_id
    where (l.statut = 'publie' or l.etudiant_id = (select auth.uid())) and l.expire_le > now()
      and not public.est_bloque('signe', l.etudiant_id)
    order by l.cree_le desc limit 500;
end $$;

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
    where (f.statut = 'publie' or f.etudiant_id = (select auth.uid()))
      and not public.est_bloque('signe', f.etudiant_id)
    order by f.cree_le desc limit 2000;
end $$;
