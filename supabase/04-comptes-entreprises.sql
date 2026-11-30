-- Comptes entreprises (lot 3). À coller une seule fois dans Supabase > SQL Editor > New query, puis Run.
-- Principe (décision de Timo du 30 novembre 2026) :
--   * une entreprise crée son compte (lien magique) et fait une demande d'accès ;
--   * elle ne voit rien tant qu'Impact ne l'a pas validée ET ne lui a pas ouvert l'accès (offre payante) ;
--   * avec l'accès, elle voit les élèves qui ont coché « visible par les entreprises » et leur CV,
--     les candidatures qu'Impact lui a transmises, et elle peut en changer le statut.
-- Le script peut être relancé sans risque.

-- 1. Les comptes entreprise
create table if not exists public.entreprises_comptes (
  id uuid primary key references auth.users (id) on delete cascade,
  nom_entreprise text not null default '' check (char_length(nom_entreprise) <= 120),
  contact_nom text not null default '' check (char_length(contact_nom) <= 120),
  fonction text not null default '' check (char_length(fonction) <= 120),
  site text not null default '' check (char_length(site) <= 200),
  message text not null default '' check (char_length(message) <= 1000),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'valide', 'refuse')),
  acces_vivier boolean not null default false,
  acces_jusqu_au date,
  entreprise_id text not null default '' check (char_length(entreprise_id) <= 120),
  cree_le timestamptz not null default now()
);
comment on table public.entreprises_comptes is
  'Comptes entreprise. À remplir par Impact : statut (valide/refuse), acces_vivier (true si client), acces_jusqu_au (fin du contrat), entreprise_id (nom de la fiche sur le site, ex. kaufman-broad).';

alter table public.entreprises_comptes enable row level security;

drop policy if exists "entreprise lit son compte" on public.entreprises_comptes;
create policy "entreprise lit son compte" on public.entreprises_comptes
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "entreprise demande un acces" on public.entreprises_comptes;
create policy "entreprise demande un acces" on public.entreprises_comptes
  for insert to authenticated
  with check (id = (select auth.uid()) and statut = 'en_attente' and acces_vivier = false and acces_jusqu_au is null and entreprise_id = '');

drop policy if exists "entreprise modifie son compte" on public.entreprises_comptes;
create policy "entreprise modifie son compte" on public.entreprises_comptes
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- L'entreprise ne peut jamais toucher à statut, acces_vivier, acces_jusqu_au ni entreprise_id : seul Impact le fait.
revoke all on public.entreprises_comptes from anon, authenticated;
grant select on public.entreprises_comptes to authenticated;
grant insert (id, nom_entreprise, contact_nom, fonction, site, message) on public.entreprises_comptes to authenticated;
grant update (nom_entreprise, contact_nom, fonction, site) on public.entreprises_comptes to authenticated;

-- 2. Les candidatures savent à quelle entreprise elles s'adressent
alter table public.candidatures add column if not exists entreprise_id text not null default ''
  check (char_length(entreprise_id) <= 120);
grant insert (entreprise_id) on public.candidatures to authenticated;
create index if not exists candidatures_entreprise_idx on public.candidatures (entreprise_id);

-- 3. Petites fonctions de contrôle (utilisées par les règles ci-dessous)
create or replace function public.entreprise_acces() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entreprises_comptes c
    where c.id = auth.uid() and c.statut = 'valide' and c.acces_vivier
      and (c.acces_jusqu_au is null or c.acces_jusqu_au >= current_date)
  );
$$;

create or replace function public.mon_entreprise_id() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.entreprise_id from public.entreprises_comptes c
    where c.id = auth.uid() and c.statut = 'valide' and c.acces_vivier
      and (c.acces_jusqu_au is null or c.acces_jusqu_au >= current_date) and c.entreprise_id <> ''
  ), '');
$$;

-- Une entreprise avec accès voit un élève s'il est visible, ou s'il lui a écrit (candidature transmise par Impact).
create or replace function public.peut_voir_eleve(eleve text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.entreprise_acces() and (
    exists (select 1 from public.etudiants e where e.id::text = eleve and e.visible_entreprises)
    or exists (
      select 1 from public.candidatures c
      where c.etudiant_id::text = eleve and c.statut <> 'envoyee'
        and c.entreprise_id <> '' and c.entreprise_id = public.mon_entreprise_id()
    )
  );
$$;

-- E-mail d'un candidat, seulement pour l'entreprise à qui Impact a transmis la candidature.
create or replace function public.email_candidat(candidature bigint) returns text
language sql stable security definer set search_path = '' as $$
  select u.email from public.candidatures c join auth.users u on u.id = c.etudiant_id
  where c.id = candidature and c.statut <> 'envoyee'
    and c.entreprise_id <> '' and c.entreprise_id = public.mon_entreprise_id();
$$;

revoke all on function public.entreprise_acces() from public, anon;
revoke all on function public.mon_entreprise_id() from public, anon;
revoke all on function public.peut_voir_eleve(text) from public, anon;
revoke all on function public.email_candidat(bigint) from public, anon;
grant execute on function public.entreprise_acces() to authenticated;
grant execute on function public.mon_entreprise_id() to authenticated;
grant execute on function public.peut_voir_eleve(text) to authenticated;
grant execute on function public.email_candidat(bigint) to authenticated;

-- 4. Ce que l'entreprise peut lire et modifier
drop policy if exists "entreprise lit les profils visibles" on public.etudiants;
create policy "entreprise lit les profils visibles" on public.etudiants
  for select to authenticated using (public.peut_voir_eleve(id::text));

drop policy if exists "entreprise lit ses candidatures" on public.candidatures;
create policy "entreprise lit ses candidatures" on public.candidatures
  for select to authenticated
  using (statut <> 'envoyee' and entreprise_id <> '' and entreprise_id = public.mon_entreprise_id());

drop policy if exists "entreprise suit ses candidatures" on public.candidatures;
create policy "entreprise suit ses candidatures" on public.candidatures
  for update to authenticated
  using (statut <> 'envoyee' and entreprise_id <> '' and entreprise_id = public.mon_entreprise_id())
  with check (statut in ('transmise', 'entretien', 'retenue', 'non_retenue') and entreprise_id = public.mon_entreprise_id());
grant update (statut) on public.candidatures to authenticated;

drop policy if exists "entreprise lit les cv" on storage.objects;
create policy "entreprise lit les cv" on storage.objects
  for select to authenticated
  using (bucket_id = 'cv' and public.peut_voir_eleve((storage.foldername(name))[1]));

-- 5. « Je suis intéressé » : l'entreprise signale un profil, Impact organise la mise en relation
create table if not exists public.interets (
  id bigint generated always as identity primary key,
  entreprise_compte uuid not null default auth.uid() references public.entreprises_comptes (id) on delete cascade,
  etudiant_id uuid not null references public.etudiants (id) on delete cascade,
  message text not null default '' check (char_length(message) <= 600),
  cree_le timestamptz not null default now(),
  unique (entreprise_compte, etudiant_id)
);
comment on table public.interets is 'Profils signalés par les entreprises (« Je suis intéressé »). Impact met en relation.';
alter table public.interets enable row level security;

drop policy if exists "entreprise lit ses interets" on public.interets;
create policy "entreprise lit ses interets" on public.interets
  for select to authenticated using (entreprise_compte = (select auth.uid()));

drop policy if exists "entreprise signale un profil" on public.interets;
create policy "entreprise signale un profil" on public.interets
  for insert to authenticated
  with check (entreprise_compte = (select auth.uid()) and public.peut_voir_eleve(etudiant_id::text));

drop policy if exists "entreprise retire un interet" on public.interets;
create policy "entreprise retire un interet" on public.interets
  for delete to authenticated using (entreprise_compte = (select auth.uid()));

revoke all on public.interets from anon, authenticated;
grant select, delete on public.interets to authenticated;
grant insert (entreprise_compte, etudiant_id, message) on public.interets to authenticated;
