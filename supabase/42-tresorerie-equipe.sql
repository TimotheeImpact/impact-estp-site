-- 42 : trésorerie des assos et onglet Équipe refait (Timo, 22 déc 2026).
-- Livre de caisse, budgets d'évènement, notes de frais, justificatifs. Réservé à l'équipe de l'asso (assos_membres).
-- Montants en centimes. Impact ne touche jamais l'argent : c'est un outil pour tenir les comptes.

-- 0. Qui tient les comptes : l'admin de la page ou le membre dont le rôle est « trésorier » (toutes langues de l'appli).
--    Les autres membres de l'équipe voient les comptes et envoient leurs notes de frais.
create or replace function public.est_tresorier_asso(p_asso text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assos_membres m
    where m.asso_id = p_asso and m.membre_id = (select auth.uid())
      and (m.admin or coalesce(m.titre, '') ~* '(tr[eé]sor|treasur|tesor|schatz|sayman|arkëtar|skarbnik|कोषाध्यक्ष)')
  );
$$;
revoke all on function public.est_tresorier_asso(text) from public, anon;
grant execute on function public.est_tresorier_asso(text) to authenticated;

-- 1. Livre de caisse : + entrée, - sortie
create table if not exists public.tresor_lignes (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos(id) on delete cascade,
  date_op date not null default current_date,
  libelle text not null check (char_length(libelle) between 1 and 160),
  montant integer not null check (montant <> 0 and abs(montant) <= 100000000),
  categorie text not null default 'autre' check (categorie in ('cotisations','subvention','sponsor','billetterie','ventes','achats','nourriture','transport','location','communication','remboursement','banque','autre')),
  evenement_id uuid references public.assos_evenements(id) on delete set null,
  justificatif text check (justificatif is null or char_length(justificatif) <= 300),
  note_id uuid,
  cree_par uuid default auth.uid() references auth.users(id) on delete set null,
  cree_le timestamptz not null default now()
);
create index if not exists tresor_lignes_asso on public.tresor_lignes (asso_id, date_op desc);
alter table public.tresor_lignes enable row level security;
drop policy if exists "equipe lit le livre" on public.tresor_lignes;
create policy "equipe lit le livre" on public.tresor_lignes for select to authenticated using ((select public.est_membre_asso(asso_id)));
drop policy if exists "equipe ecrit le livre" on public.tresor_lignes;
create policy "equipe ecrit le livre" on public.tresor_lignes for insert to authenticated with check ((select public.est_tresorier_asso(asso_id)) and cree_par = (select auth.uid()));
drop policy if exists "equipe corrige le livre" on public.tresor_lignes;
create policy "equipe corrige le livre" on public.tresor_lignes for update to authenticated using ((select public.est_tresorier_asso(asso_id))) with check ((select public.est_tresorier_asso(asso_id)));
drop policy if exists "equipe retire du livre" on public.tresor_lignes;
create policy "equipe retire du livre" on public.tresor_lignes for delete to authenticated using ((select public.est_tresorier_asso(asso_id)));
grant select, insert, update, delete on public.tresor_lignes to authenticated;

-- 2. Budget prévu d'un évènement (le réel vient du livre et des billets)
create table if not exists public.tresor_budgets (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos(id) on delete cascade,
  evenement_id uuid not null references public.assos_evenements(id) on delete cascade,
  libelle text not null check (char_length(libelle) between 1 and 120),
  montant integer not null check (montant <> 0 and abs(montant) <= 100000000),
  cree_le timestamptz not null default now()
);
create index if not exists tresor_budgets_evt on public.tresor_budgets (evenement_id);
alter table public.tresor_budgets enable row level security;
drop policy if exists "equipe gere les budgets" on public.tresor_budgets;
drop policy if exists "equipe lit les budgets" on public.tresor_budgets;
create policy "equipe lit les budgets" on public.tresor_budgets for select to authenticated using ((select public.est_membre_asso(asso_id)));
create policy "equipe gere les budgets" on public.tresor_budgets for all to authenticated
  using ((select public.est_tresorier_asso(asso_id))) with check ((select public.est_tresorier_asso(asso_id)));
grant select, insert, update, delete on public.tresor_budgets to authenticated;

-- 3. Notes de frais : un membre de l'équipe avance, un autre membre valide puis rembourse
create table if not exists public.tresor_notes (
  id uuid primary key default gen_random_uuid(),
  asso_id text not null references public.assos(id) on delete cascade,
  demandeur uuid not null default auth.uid() references auth.users(id) on delete cascade,
  demandeur_nom text check (demandeur_nom is null or char_length(demandeur_nom) <= 80),
  date_achat date not null default current_date,
  libelle text not null check (char_length(libelle) between 1 and 160),
  montant integer not null check (montant > 0 and montant <= 10000000),
  evenement_id uuid references public.assos_evenements(id) on delete set null,
  justificatif text check (justificatif is null or char_length(justificatif) <= 300),
  statut text not null default 'attente' check (statut in ('attente','validee','refusee','remboursee')),
  traite_par uuid references auth.users(id) on delete set null,
  traite_le timestamptz,
  cree_le timestamptz not null default now()
);
create index if not exists tresor_notes_asso on public.tresor_notes (asso_id, cree_le desc);
alter table public.tresor_notes enable row level security;
drop policy if exists "equipe lit les notes" on public.tresor_notes;
create policy "equipe lit les notes" on public.tresor_notes for select to authenticated using ((select public.est_membre_asso(asso_id)));
drop policy if exists "membre envoie sa note" on public.tresor_notes;
create policy "membre envoie sa note" on public.tresor_notes for insert to authenticated
  with check ((select public.est_membre_asso(asso_id)) and demandeur = (select auth.uid()) and statut = 'attente' and traite_par is null);
drop policy if exists "membre retire sa note" on public.tresor_notes;
create policy "membre retire sa note" on public.tresor_notes for delete to authenticated
  using (demandeur = (select auth.uid()) and statut = 'attente');
grant select, insert, delete on public.tresor_notes to authenticated;

-- Valider, refuser ou rembourser : un AUTRE membre de l'équipe. Le remboursement s'inscrit seul dans le livre.
create or replace function public.tresor_note_statut(p_note uuid, p_statut text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tresor_notes;
begin
  if p_statut not in ('validee','refusee','remboursee','attente') then raise exception 'statut inconnu'; end if;
  select * into v from public.tresor_notes where id = p_note for update;
  if not found or not public.est_tresorier_asso(v.asso_id) then raise exception 'reserve au tresorier'; end if;
  if v.demandeur = (select auth.uid()) then raise exception 'pas sa propre note'; end if;
  if v.statut = 'remboursee' then raise exception 'deja remboursee'; end if;
  update public.tresor_notes set statut = p_statut, traite_par = (select auth.uid()), traite_le = now() where id = p_note;
  if p_statut = 'remboursee' then
    insert into public.tresor_lignes (asso_id, date_op, libelle, montant, categorie, evenement_id, justificatif, note_id, cree_par)
    values (v.asso_id, current_date, left('Note de frais : ' || v.libelle || coalesce(' (' || v.demandeur_nom || ')', ''), 160),
            -v.montant, 'remboursement', v.evenement_id, v.justificatif, v.id, (select auth.uid()));
  end if;
end $$;
revoke all on function public.tresor_note_statut(uuid, text) from public, anon;
grant execute on function public.tresor_note_statut(uuid, text) to authenticated;

-- 4. Ventes de billets par carte, par évènement (montants bruts, en centimes)
create or replace function public.tresor_billets(p_asso text)
returns table (evenement_id uuid, titre text, debut timestamptz, n integer, brut bigint)
language sql stable security definer set search_path = '' as $$
  select e.id, e.titre::text, e.debut, count(b.id)::integer, coalesce(sum(b.montant), 0)::bigint
  from public.assos_evenements e
  join public.assos_billets b on b.evenement_id = e.id and b.montant is not null
  where e.asso_id = p_asso and public.est_membre_asso(p_asso)
  group by e.id, e.titre, e.debut
  order by e.debut desc;
$$;
revoke all on function public.tresor_billets(text) from public, anon;
grant execute on function public.tresor_billets(text) to authenticated;

-- 5. Justificatifs (photos, PDF) : seau privé, un dossier par asso
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tresorerie', 'tresorerie', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
drop policy if exists "tresorerie lecture equipe" on storage.objects;
create policy "tresorerie lecture equipe" on storage.objects for select to authenticated
  using (bucket_id = 'tresorerie' and (select public.est_membre_asso((storage.foldername(name))[1])));
drop policy if exists "tresorerie depot equipe" on storage.objects;
create policy "tresorerie depot equipe" on storage.objects for insert to authenticated
  with check (bucket_id = 'tresorerie' and (select public.est_membre_asso((storage.foldername(name))[1])));
drop policy if exists "tresorerie retrait equipe" on storage.objects;
create policy "tresorerie retrait equipe" on storage.objects for delete to authenticated
  using (bucket_id = 'tresorerie' and (select public.est_tresorier_asso((storage.foldername(name))[1])));

-- ============================================================
-- 6. Équipe (Timo, 22 déc) : l'admin nomme ses camarades et leur rôle ; un élève peut demander un rôle, l'admin valide.
-- ============================================================

-- Nom affiché : profil élève, sinon tiré de l'adresse (prenom.nom@estp.fr → Prenom Nom).
create or replace function public.asso_nom_membre(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    nullif(btrim(coalesce(e.prenom, '') || ' ' || coalesce(e.nom, '')), ''),
    nullif(initcap(replace(replace(split_part(u.email, '@', 1), '.', ' '), '-', ' ')), ''),
    'Membre')
  from auth.users u left join public.etudiants e on e.id = u.id
  where u.id = p_id;
$$;
revoke all on function public.asso_nom_membre(uuid) from public, anon, authenticated;

create or replace function public.asso_equipe(p_asso text)
returns table (membre_id uuid, nom text, titre text, admin boolean, moi boolean)
language sql stable security definer set search_path = '' as $$
  select m.membre_id, coalesce(public.asso_nom_membre(m.membre_id), 'Membre'), m.titre, m.admin, m.membre_id = (select auth.uid())
  from public.assos_membres m
  where m.asso_id = p_asso and public.est_membre_asso(p_asso)
  order by m.admin desc, m.cree_le;
$$;

-- Demandes de rôle
create table if not exists public.assos_roles_demandes (
  asso_id text not null references public.assos(id) on delete cascade,
  etudiant_id uuid not null references auth.users(id) on delete cascade,
  titre text not null check (char_length(titre) between 1 and 40),
  cree_le timestamptz not null default now(),
  primary key (asso_id, etudiant_id)
);
alter table public.assos_roles_demandes enable row level security;
drop policy if exists "eleve voit sa demande de role" on public.assos_roles_demandes;
create policy "eleve voit sa demande de role" on public.assos_roles_demandes for select to authenticated using (etudiant_id = (select auth.uid()));
grant select on public.assos_roles_demandes to authenticated;

create or replace function public.asso_role_demander(p_asso text, p_titre text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.est_eleve() then raise exception 'connexion requise'; end if;
  if char_length(btrim(coalesce(p_titre, ''))) < 1 then raise exception 'role vide'; end if;
  if public.est_membre_asso(p_asso) then return 'deja'; end if;
  insert into public.assos_roles_demandes (asso_id, etudiant_id, titre) values (p_asso, (select auth.uid()), left(btrim(p_titre), 40))
  on conflict (asso_id, etudiant_id) do update set titre = excluded.titre, cree_le = now();
  return 'attente';
end $$;

create or replace function public.asso_roles_demandes(p_asso text)
returns table (etudiant_id uuid, nom text, titre text, cree_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin_asso(p_asso) then return; end if;
  return query select d.etudiant_id, coalesce(public.asso_nom_membre(d.etudiant_id), 'Élève'), d.titre, d.cree_le
    from public.assos_roles_demandes d where d.asso_id = p_asso order by d.cree_le;
end $$;

create or replace function public.asso_role_traiter(p_asso text, p_etudiant uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_titre text;
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  select titre into v_titre from public.assos_roles_demandes where asso_id = p_asso and etudiant_id = p_etudiant;
  if v_titre is null then return; end if;
  if p_ok then
    insert into public.assos_membres (asso_id, membre_id, titre) values (p_asso, p_etudiant, v_titre)
    on conflict (asso_id, membre_id) do update set titre = excluded.titre;
  end if;
  delete from public.assos_roles_demandes where asso_id = p_asso and etudiant_id = p_etudiant;
end $$;

-- L'admin ajoute directement un camarade qui a déjà un compte (adresse confirmée).
create or replace function public.asso_ajouter(p_asso text, p_email text, p_titre text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  select u.id into v_id from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null limit 1;
  if v_id is null then
    select v.etudiant_id into v_id from public.ecole_verifications v where lower(v.email_ecole) = lower(btrim(p_email)) and v.confirme_le is not null limit 1;
  end if;
  if v_id is null then return 'inconnu'; end if;
  if exists (select 1 from public.assos_membres where asso_id = p_asso and membre_id = v_id) then
    update public.assos_membres set titre = coalesce(nullif(left(btrim(p_titre), 40), ''), titre) where asso_id = p_asso and membre_id = v_id;
    return 'deja';
  end if;
  insert into public.assos_membres (asso_id, membre_id, titre) values (p_asso, v_id, nullif(left(btrim(p_titre), 40), ''));
  delete from public.assos_roles_demandes where asso_id = p_asso and etudiant_id = v_id;
  return 'ajoute';
end $$;

revoke all on function public.asso_role_demander(text, text), public.asso_roles_demandes(text), public.asso_role_traiter(text, uuid, boolean), public.asso_ajouter(text, text, text) from public, anon;
grant execute on function public.asso_role_demander(text, text), public.asso_roles_demandes(text), public.asso_role_traiter(text, uuid, boolean), public.asso_ajouter(text, text, text), public.asso_equipe(text) to authenticated;

-- 7. Sécurité : le rôle donne l'accès à la trésorerie, donc seul un admin de la page peut changer un rôle
--    (avant : un membre pouvait changer son propre titre). Un membre peut toujours quitter l'asso.
create or replace function public.asso_membre(p_asso text, p_membre uuid, p_titre text default null, p_admin boolean default null, p_retirer boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_admins int;
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  if not exists (select 1 from public.assos_membres where asso_id = p_asso and membre_id = p_membre) then raise exception 'membre inconnu'; end if;
  select count(*) into v_admins from public.assos_membres where asso_id = p_asso and admin;
  if (p_retirer or p_admin is false) and v_admins < 2
     and exists (select 1 from public.assos_membres where asso_id = p_asso and membre_id = p_membre and admin) then
    raise exception 'dernier admin';
  end if;
  if p_retirer then delete from public.assos_membres where asso_id = p_asso and membre_id = p_membre; return; end if;
  update public.assos_membres set
    titre = coalesce(nullif(left(btrim(p_titre), 40), ''), case when p_titre is not null then null else titre end),
    admin = coalesce(p_admin, admin)
  where asso_id = p_asso and membre_id = p_membre;
end $$;
revoke all on function public.asso_membre(text, uuid, text, boolean, boolean) from public, anon;
grant execute on function public.asso_membre(text, uuid, text, boolean, boolean) to authenticated;
