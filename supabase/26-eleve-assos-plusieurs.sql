-- Réparations du 14 décembre 2026 (Timo) : agenda et Suivre perdus, plusieurs assos par président, bouton + pour créer une asso.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Le script peut être relancé sans risque.

-- 1. Un compte élève qui a rempli par erreur le formulaire « entreprise » redevient élève.
--    Avant : n'importe quelle ligne dans entreprises_comptes coupait l'accès élève (agenda, Suivre, assos).
--    Maintenant : seul un vrai compte entreprise (créé depuis l'espace entreprise, ou validé par Impact) est exclu.
create or replace function public.est_inscrit() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and not exists (
       select 1 from public.entreprises_comptes c
       where c.id = (select auth.uid())
         and (c.statut = 'valide'
              or coalesce((select u.raw_user_meta_data ->> 'role' from auth.users u where u.id = c.id), '') = 'entreprise'));
$$;

-- La demande d'essai « xxx » du 13 déc. faite depuis un compte élève : supprimée.
delete from public.entreprises_comptes
  where nom_entreprise = 'xxx' and contact_nom = 'xxx' and statut = 'en_attente'
    and coalesce((select u.raw_user_meta_data ->> 'role' from auth.users u where u.id = entreprises_comptes.id), '') <> 'entreprise';

-- 2. Revendiquer plusieurs assos (ex. président de deux assos) : une demande en attente par asso, 5 au plus.
drop index if exists public.assos_demandes_une_en_attente;
create unique index if not exists assos_demandes_une_par_asso on public.assos_demandes
  (membre_id, coalesce(asso_id, lower(btrim(nom_asso)))) where statut = 'en_attente';

-- 3. Bouton + « Ajouter une asso » : le président propose une asso absente de la liste, Impact valide.
alter table public.assos_demandes add column if not exists campus text not null default ''
  check (campus in ('', 'cachan', 'troyes', 'dijon', 'orleans', 'aix', 'tous'));
alter table public.assos_demandes add column if not exists categorie text not null default ''
  check (categorie in ('', 'bde', 'fete', 'sport', 'culture', 'cuisine', 'pro', 'solidarite', 'international', 'autre'));
grant insert (asso_id, nom_asso, role, campus, categorie) on public.assos_demandes to authenticated;
-- Compté par une fonction (une policy qui lit sa propre table tourne en boucle).
create or replace function public.mes_demandes_assos_n() returns integer
language sql security definer stable set search_path = '' as $$
  select count(*)::integer from public.assos_demandes d where d.membre_id = (select auth.uid()) and d.statut = 'en_attente';
$$;
revoke all on function public.mes_demandes_assos_n() from public, anon;
grant execute on function public.mes_demandes_assos_n() to authenticated;
drop policy if exists "membre demande un acces" on public.assos_demandes;
create policy "membre demande un acces" on public.assos_demandes for insert to authenticated
  with check ((select auth.uid()) = membre_id and statut = 'en_attente' and not admin and (select public.est_inscrit())
    and (select public.mes_demandes_assos_n()) < 5);

-- Validation par Impact (statut = valide) : l'asso est créée avec son campus et sa catégorie, le demandeur la gère.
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
      insert into public.assos (id, nom, campus, categorie)
        values (v_id, left(new.nom_asso, 80), coalesce(nullif(new.campus, ''), 'cachan'), coalesce(nullif(new.categorie, ''), 'autre'))
        on conflict (id) do nothing;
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
revoke all on function public.assos_demande_validee() from public, anon, authenticated;

-- 4. Lien de revendication : une demande en attente pour une autre asso ne bloque plus.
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
  if exists (select 1 from public.assos_demandes d where d.membre_id = (select auth.uid()) and d.statut = 'en_attente' and d.asso_id = c.asso_id) then
    return query select 'attente'::text, c.asso_id, v_nom; return;
  end if;
  insert into public.assos_demandes (membre_id, asso_id, role, admin) values ((select auth.uid()), c.asso_id, 'Président', true);
  return query select 'attente'::text, c.asso_id, v_nom;
end $$;
revoke all on function public.asso_rejoindre(text) from public, anon;
grant execute on function public.asso_rejoindre(text) to authenticated;

-- 5. Mes demandes en attente (pour afficher « en attente de validation » sur la page Associations).
create or replace function public.mes_demandes_assos()
returns table (id bigint, asso_id text, nom text, cree_le timestamptz)
language sql security definer stable set search_path = '' as $$
  select d.id, d.asso_id, coalesce(a.nom, d.nom_asso), d.cree_le
  from public.assos_demandes d left join public.assos a on a.id = d.asso_id
  where d.membre_id = (select auth.uid()) and d.statut = 'en_attente' order by d.cree_le desc;
$$;
revoke all on function public.mes_demandes_assos() from public, anon;
grant execute on function public.mes_demandes_assos() to authenticated;
