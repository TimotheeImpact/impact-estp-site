-- 29. Évènements d'assos : affiche et annulation (Timo, 14 déc. 2026)
-- Affiche : image déposée par l'équipe dans le stockage public « assos » (dossier = id de l'asso, déjà protégé par le SQL 22).
-- Annulé : l'évènement reste visible, barré, avec « Annulé » ; plus de billets ; les inscrits et abonnés sont prévenus.
-- À coller dans Supabase > SQL Editor. Peut être relancé sans risque.

-- 1. Affiche
alter table public.assos_evenements add column if not exists affiche text not null default ''
  check (affiche = '' or (affiche ~ '^https://unongkmijrgveiwumrmt\.supabase\.co/storage/v1/object/public/assos/[^\s<>"]+$' and char_length(affiche) <= 400));
grant insert (affiche) on public.assos_evenements to authenticated;
grant update (affiche) on public.assos_evenements to authenticated;

-- 2. Annulé
alter table public.assos_evenements drop constraint if exists assos_evenements_statut_check;
alter table public.assos_evenements add constraint assos_evenements_statut_check check (statut in ('publie', 'retire', 'annule'));
comment on table public.assos_evenements is
  'Évènements publiés par les assos. Retirer = statut retire (disparaît). Annuler = statut annule (reste affiché, barré).';

drop policy if exists "evenements assos visibles" on public.assos_evenements;
create policy "evenements assos visibles" on public.assos_evenements for select to anon, authenticated
  using (statut in ('publie', 'annule') and fin > now() - interval '1 day'
         and exists (select 1 from public.assos a where a.id = asso_id and a.active)
         and (visibilite = 'public' or (select public.est_adherent_asso(asso_id))));

-- 3. Annulation : notification aux abonnés (ou aux membres) et aux élèves qui ont un billet.
create or replace function public.assos_evenement_annule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.statut = 'publie' and new.statut = 'annule' and new.fin > now() then
    perform public.appeler_notifs('asso_annule', new.id::text);
  end if;
  return new;
end $$;
revoke all on function public.assos_evenement_annule() from public, anon, authenticated;
drop trigger if exists assos_evenement_annule on public.assos_evenements;
create trigger assos_evenement_annule after update of statut on public.assos_evenements
  for each row execute function public.assos_evenement_annule();

-- 4. Logos et affiches : l'envoi échouait (erreur 400) faute de droit de lecture pour l'équipe sur ses propres fichiers.
drop policy if exists "equipe voit ses fichiers" on storage.objects;
create policy "equipe voit ses fichiers" on storage.objects for select to authenticated
  using (bucket_id = 'assos' and (select public.est_membre_asso((storage.foldername(name))[1])));

-- 5. Mail de l'asso vraiment privé : la table était lisible en entier, mail compris. On liste les colonnes publiques.
--    (Le site lit maintenant des colonnes précises, plus jamais « select=* ».)
alter table public.assos add column if not exists linkedin text not null default ''
  check (linkedin = '' or (linkedin ~ '^https://([a-z]{2,3}\.)?linkedin\.com/[^\s<>"]+$' and char_length(linkedin) <= 300));
revoke select on public.assos from anon, authenticated;
grant select (id, nom, ecole, active, cree_le, description, logo, campus, categorie, instagram, site_web, lien_inscription, modifie_le, linkedin)
  on public.assos to anon, authenticated;
grant update (linkedin) on public.assos to authenticated;

-- 6. Page Associations : nombre de membres (adhérents validés + équipe) et prochain évènement, pour trier.
drop function if exists public.assos_liste();
create function public.assos_liste()
returns table (id text, nom text, logo text, description text, campus text, categorie text, abonnes bigint, suivie boolean, a_venir bigint, membres bigint, prochain timestamptz)
language sql security definer stable set search_path = '' as $$
  select a.id, a.nom, a.logo, a.description, a.campus, a.categorie,
    (select count(*) from public.assos_abonnes s where s.asso_id = a.id),
    exists (select 1 from public.assos_abonnes s where s.asso_id = a.id and s.etudiant_id = (select auth.uid())),
    (select count(*) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public'),
    (select count(*) from public.assos_adherents h where h.asso_id = a.id and h.statut = 'valide')
      + (select count(*) from public.assos_membres m where m.asso_id = a.id),
    (select min(e.debut) from public.assos_evenements e where e.asso_id = a.id and e.statut = 'publie' and e.fin > now() and e.visibilite = 'public')
  from public.assos a where a.active order by a.nom;
$$;
revoke all on function public.assos_liste() from public;
grant execute on function public.assos_liste() to anon, authenticated;
