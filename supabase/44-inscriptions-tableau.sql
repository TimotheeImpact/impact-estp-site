-- SQL 44 : inscriptions validées par le bureau et tableau de bord des assos (Timo, 22 déc 2026).
--   1. À la création d'un évènement, l'asso choisit l'admission : ouverte (billet tout de suite) ou « je valide »
--      (l'élève envoie une demande, le bureau accepte ou non), et une date limite d'inscription.
--   2. Demandes d'inscription : l'élève demande, le bureau accepte (billet + notification) ou refuse.
--   3. Vues de la page de l'asso, comptées une fois par jour et par téléphone.
--   4. Tableau de bord du bureau : tout en un seul appel.
-- À coller dans Supabase > SQL Editor, en une fois. Se rejoue sans risque.

-- ---------- 1. Admission et date limite ----------
alter table public.assos_evenements add column if not exists admission text;
alter table public.assos_evenements add column if not exists inscriptions_fin timestamptz;
alter table public.assos_evenements drop constraint if exists assos_evenements_admission_check;
alter table public.assos_evenements add constraint assos_evenements_admission_check check (admission is null or admission = 'validation');
grant insert (admission, inscriptions_fin), update (admission, inscriptions_fin) on public.assos_evenements to authenticated;

-- ---------- 2. Demandes d'inscription ----------
create table if not exists public.assos_candidatures (
  evenement_id uuid not null references public.assos_evenements(id) on delete cascade,
  etudiant_id uuid not null references auth.users(id) on delete cascade,
  statut text not null default 'attente' check (statut in ('attente', 'refuse')),
  cree_le timestamptz not null default now(),
  decide_le timestamptz,
  primary key (evenement_id, etudiant_id)
);
alter table public.assos_candidatures enable row level security;
revoke all on public.assos_candidatures from anon, authenticated;
grant select, delete on public.assos_candidatures to authenticated;
drop policy if exists "eleve voit ses demandes" on public.assos_candidatures;
create policy "eleve voit ses demandes" on public.assos_candidatures for select to authenticated using (etudiant_id = (select auth.uid()));
drop policy if exists "eleve retire sa demande" on public.assos_candidatures;
create policy "eleve retire sa demande" on public.assos_candidatures for delete to authenticated using (etudiant_id = (select auth.uid()) and statut = 'attente');

-- Prendre un billet : refusé si les inscriptions sont closes ou si le bureau valide (il faut alors demander).
create or replace function public.billet_prendre(p_evt uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_places integer;
  v_paiement text;
  v_admission text;
  v_limite timestamptz;
  v_code text;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.places, e.paiement, e.admission, e.inscriptions_fin into v_places, v_paiement, v_admission, v_limite
    from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now()
    for update of e;
  if v_places is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  if v_paiement is not null then raise exception 'payant' using errcode = 'P0001'; end if;
  select b.code into v_code from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid());
  if v_code is not null then return v_code; end if;
  if v_limite is not null and v_limite < now() then raise exception 'clos' using errcode = 'P0001'; end if;
  if v_admission = 'validation' then raise exception 'validation' using errcode = 'P0001'; end if;
  if (select count(*) from public.assos_billets b where b.evenement_id = p_evt)
     + (select count(*) from public.assos_billets_attente w where w.evenement_id = p_evt and w.expire_le > now()) >= v_places then
    raise exception 'complet' using errcode = 'P0001';
  end if;
  insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, (select auth.uid())) returning code into v_code;
  return v_code;
end $$;

-- Liste d'attente : pas après la date limite, pas pour un évènement validé par le bureau.
create or replace function public.attente_rejoindre(p_evt uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_places int; v_paiement text; v_admission text; v_limite timestamptz; v_rang int;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.places, e.paiement, e.admission, e.inscriptions_fin into v_places, v_paiement, v_admission, v_limite
    from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now();
  if v_places is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  if v_paiement is not null then raise exception 'payant' using errcode = 'P0001'; end if;
  if v_admission = 'validation' then raise exception 'validation' using errcode = 'P0001'; end if;
  if v_limite is not null and v_limite < now() then raise exception 'clos' using errcode = 'P0001'; end if;
  if exists (select 1 from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid())) then
    raise exception 'deja' using errcode = 'P0001';
  end if;
  insert into public.assos_liste_attente (evenement_id, etudiant_id) values (p_evt, (select auth.uid())) on conflict do nothing;
  select count(*)::int into v_rang from public.assos_liste_attente w
    where w.evenement_id = p_evt and w.cree_le <= (select x.cree_le from public.assos_liste_attente x where x.evenement_id = p_evt and x.etudiant_id = (select auth.uid()));
  perform public.attente_promouvoir(p_evt);
  return v_rang;
end $$;

-- Place libérée : jamais de billet automatique quand le bureau valide les inscriptions.
create or replace function public.attente_promouvoir(p_evt uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_places int; v_libres int; w record; v_billet uuid; n int := 0;
begin
  select e.places into v_places from public.assos_evenements e
    where e.id = p_evt and e.statut = 'publie' and e.fin > now() and e.paiement is null and e.places is not null and e.admission is null
    for update of e;
  if v_places is null then return 0; end if;
  v_libres := v_places - (select count(*) from public.assos_billets b where b.evenement_id = p_evt)
    - (select count(*) from public.assos_billets_attente h where h.evenement_id = p_evt and h.expire_le > now());
  for w in select * from public.assos_liste_attente where evenement_id = p_evt order by cree_le limit greatest(v_libres, 0) loop
    delete from public.assos_liste_attente where evenement_id = p_evt and etudiant_id = w.etudiant_id;
    insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, w.etudiant_id)
      on conflict (evenement_id, etudiant_id) do nothing returning id into v_billet;
    if v_billet is not null then
      n := n + 1;
      perform public.appeler_notifs('attente', v_billet::text);
    end if;
  end loop;
  return n;
end $$;

-- Places restantes, vues par l'élève : avec l'admission, la date limite et l'état de sa demande.
drop function if exists public.billets_places(uuid[]);
create function public.billets_places(p_ids uuid[])
returns table (evenement_id uuid, places integer, pris integer, mien boolean, paiement text, prix numeric,
               admission text, inscriptions_fin timestamptz, demande text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.places,
         (select count(*)::int from public.assos_billets b where b.evenement_id = e.id)
           + (select count(*)::int from public.assos_billets_attente w where w.evenement_id = e.id and w.expire_le > now()),
         exists (select 1 from public.assos_billets b where b.evenement_id = e.id and b.etudiant_id = (select auth.uid())),
         case when e.paiement = 'impact' and exists (select 1 from public.assos_stripe s where s.asso_id = e.asso_id and s.pret) then 'impact' end,
         e.prix,
         e.admission,
         e.inscriptions_fin,
         (select c.statut from public.assos_candidatures c where c.evenement_id = e.id and c.etudiant_id = (select auth.uid()))
  from public.assos_evenements e
  where e.id = any (p_ids[1:200]) and e.places is not null and e.statut = 'publie';
$$;
grant execute on function public.billets_places(uuid[]) to anon, authenticated;

-- L'élève demande à venir.
create or replace function public.candidature_envoyer(p_evt uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_admission text; v_limite timestamptz; v_places int; v_statut text;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.admission, e.inscriptions_fin, e.places into v_admission, v_limite, v_places
    from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now();
  if v_places is null then raise exception 'ferme' using errcode = 'P0001'; end if;
  if v_admission is distinct from 'validation' then raise exception 'libre' using errcode = 'P0001'; end if;
  if v_limite is not null and v_limite < now() then raise exception 'clos' using errcode = 'P0001'; end if;
  if exists (select 1 from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid())) then
    return 'accepte';
  end if;
  insert into public.assos_candidatures (evenement_id, etudiant_id) values (p_evt, (select auth.uid())) on conflict do nothing;
  select c.statut into v_statut from public.assos_candidatures c where c.evenement_id = p_evt and c.etudiant_id = (select auth.uid());
  return v_statut;
end $$;
revoke all on function public.candidature_envoyer(uuid) from public, anon;
grant execute on function public.candidature_envoyer(uuid) to authenticated;

-- Le bureau voit les demandes : nom, année, spécialité, et sa présence passée aux évènements de l'asso.
create or replace function public.asso_candidatures(p_evt uuid)
returns table (etudiant_id uuid, prenom text, nom text, annee text, specialite text, statut text, cree_le timestamptz,
               venus integer, absents integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_asso text;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return query
    select c.etudiant_id, coalesce(et.prenom, ''), coalesce(et.nom, ''), coalesce(et.annee, ''), coalesce(et.specialite, ''),
      c.statut, c.cree_le,
      (select count(*)::int from public.assos_billets b join public.assos_evenements x on x.id = b.evenement_id
        where b.etudiant_id = c.etudiant_id and x.asso_id = v_asso and b.scanne_le is not null),
      (select count(*)::int from public.assos_billets b join public.assos_evenements x on x.id = b.evenement_id
        where b.etudiant_id = c.etudiant_id and x.asso_id = v_asso and b.scanne_le is null and x.fin < now() and x.statut = 'publie')
    from public.assos_candidatures c left join public.etudiants et on et.id = c.etudiant_id
    where c.evenement_id = p_evt
    order by c.statut, c.cree_le
    limit 1000;
end $$;
revoke all on function public.asso_candidatures(uuid) from public, anon;
grant execute on function public.asso_candidatures(uuid) to authenticated;

-- Le bureau accepte (billet + notification) ou refuse (notification). Accepter un refus est possible.
create or replace function public.candidature_decider(p_evt uuid, p_etudiant uuid, p_ok boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_asso text; v_places int; v_billet uuid;
begin
  select e.asso_id, e.places into v_asso, v_places from public.assos_evenements e where e.id = p_evt for update of e;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  if not exists (select 1 from public.assos_candidatures c where c.evenement_id = p_evt and c.etudiant_id = p_etudiant) then
    raise exception 'introuvable' using errcode = 'P0001';
  end if;
  if not p_ok then
    update public.assos_candidatures c set statut = 'refuse', decide_le = now()
      where c.evenement_id = p_evt and c.etudiant_id = p_etudiant and c.statut = 'attente';
    if found then perform public.appeler_notifs('refus', p_evt::text || ':' || p_etudiant::text); end if;
    return 'refuse';
  end if;
  if v_places is not null and (select count(*) from public.assos_billets b where b.evenement_id = p_evt) >= v_places then
    raise exception 'complet' using errcode = 'P0001';
  end if;
  insert into public.assos_billets (evenement_id, etudiant_id) values (p_evt, p_etudiant)
    on conflict (evenement_id, etudiant_id) do nothing returning id into v_billet;
  delete from public.assos_candidatures c where c.evenement_id = p_evt and c.etudiant_id = p_etudiant;
  if v_billet is not null then perform public.appeler_notifs('accepte', v_billet::text); end if;
  return 'accepte';
end $$;
revoke all on function public.candidature_decider(uuid, uuid, boolean) from public, anon;
grant execute on function public.candidature_decider(uuid, uuid, boolean) to authenticated;

-- ---------- 3. Vues de la page de l'asso ----------
create table if not exists public.assos_vues (
  asso_id text not null references public.assos(id) on delete cascade,
  jour date not null,
  vues integer not null default 0,
  primary key (asso_id, jour)
);
alter table public.assos_vues enable row level security;
revoke all on public.assos_vues from anon, authenticated;

-- Appelée par la fiche de l'asso, une fois par jour et par téléphone (le téléphone s'en souvient).
create or replace function public.asso_vue(p_asso text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.assos a where a.id = p_asso and a.active) then return; end if;
  insert into public.assos_vues (asso_id, jour, vues) values (p_asso, (now() at time zone 'Europe/Paris')::date, 1)
    on conflict (asso_id, jour) do update set vues = public.assos_vues.vues + 1;
end $$;
revoke all on function public.asso_vue(text) from public;
grant execute on function public.asso_vue(text) to anon, authenticated;

-- ---------- 4. Tableau de bord ----------
create or replace function public.asso_tableau(p_asso text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_admin boolean;
  v_tresorier boolean;
  r jsonb;
begin
  if not public.est_membre_asso(p_asso) then raise exception 'reserve au bureau' using errcode = '42501'; end if;
  v_admin := public.est_admin_asso(p_asso);
  v_tresorier := public.est_tresorier_asso(p_asso);
  select jsonb_build_object(
    'vues_7', (select coalesce(sum(v.vues), 0) from public.assos_vues v where v.asso_id = p_asso and v.jour > v_jour - 7),
    'vues_30', (select coalesce(sum(v.vues), 0) from public.assos_vues v where v.asso_id = p_asso and v.jour > v_jour - 30),
    'vues_30_avant', (select coalesce(sum(v.vues), 0) from public.assos_vues v where v.asso_id = p_asso and v.jour <= v_jour - 30 and v.jour > v_jour - 60),
    'serie', (select coalesce(jsonb_agg(coalesce(v.vues, 0) order by d.jour), '[]'::jsonb)
              from generate_series(v_jour - 29, v_jour, interval '1 day') d(jour)
              left join public.assos_vues v on v.asso_id = p_asso and v.jour = d.jour::date),
    'abonnes', (select count(*) from public.assos_abonnes a where a.asso_id = p_asso),
    'abonnes_30', (select count(*) from public.assos_abonnes a where a.asso_id = p_asso and a.cree_le > now() - interval '30 days'),
    'equipe', (select count(*) from public.assos_membres m where m.asso_id = p_asso),
    'billets_30', (select count(*) from public.assos_billets b join public.assos_evenements e on e.id = b.evenement_id
                   where e.asso_id = p_asso and b.cree_le > now() - interval '30 days'),
    'venus', (select count(*) from public.assos_billets b join public.assos_evenements e on e.id = b.evenement_id
              where e.asso_id = p_asso and e.fin < now() and e.fin > now() - interval '400 days' and b.scanne_le is not null),
    'inscrits_passes', (select count(*) from public.assos_billets b join public.assos_evenements e on e.id = b.evenement_id
                        where e.asso_id = p_asso and e.fin < now() and e.fin > now() - interval '400 days'),
    'demandes', (select count(*) from public.assos_candidatures c join public.assos_evenements e on e.id = c.evenement_id
                 where e.asso_id = p_asso and c.statut = 'attente' and e.fin > now()),
    'taches_ouvertes', (select count(*) from public.assos_taches t where t.asso_id = p_asso and not t.fait),
    'taches_retard', (select count(*) from public.assos_taches t where t.asso_id = p_asso and not t.fait and t.echeance < v_jour),
    'mes_taches', (select count(*) from public.assos_taches t where t.asso_id = p_asso and not t.fait and t.responsable = (select auth.uid())),
    'sponsors_signes', (select coalesce(sum(s.montant), 0) from public.assos_sponsors s where s.asso_id = p_asso and s.statut in ('signe', 'paye')),
    'sponsors_en_cours', (select count(*) from public.assos_sponsors s where s.asso_id = p_asso and s.statut in ('piste', 'discussion')),
    'roles', case when v_admin then (select count(*) from public.assos_roles_demandes d where d.asso_id = p_asso) end,
    'notes', case when v_tresorier then (select count(*) from public.tresor_notes n where n.asso_id = p_asso and n.statut = 'attente') end,
    'solde', case when v_tresorier then (select coalesce(sum(l.montant), 0) from public.tresor_lignes l where l.asso_id = p_asso) end,
    'admin', v_admin,
    'tresorier', v_tresorier,
    'evts', (select coalesce(jsonb_agg(x order by x.debut), '[]'::jsonb) from (
        select e.id, e.titre, e.debut, e.fin, e.lieu, e.places, e.prix, e.admission, e.inscriptions_fin, e.paiement, e.lien, e.visibilite,
          (select count(*) from public.assos_billets b where b.evenement_id = e.id) as billets,
          (select count(*) from public.assos_candidatures c where c.evenement_id = e.id and c.statut = 'attente') as demandes,
          (select count(*) from public.assos_liste_attente w where w.evenement_id = e.id) as attente
        from public.assos_evenements e
        where e.asso_id = p_asso and e.statut = 'publie' and e.fin > now()
        order by e.debut limit 6) x)
  ) into r;
  return r;
end $$;
revoke all on function public.asso_tableau(text) from public, anon;
grant execute on function public.asso_tableau(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. « Ajouter un camarade » envoie un mail (Timo, 22 déc.) :
--    - adresse @estp.fr sans compte : lien d'invitation (7 jours) envoyé tout seul, avec le rôle choisi ;
--    - camarade qui a déjà un compte : il est ajouté et reçoit un mail « tu fais partie de l'équipe ».
-- ---------------------------------------------------------------------------
alter table public.assos_codes add column if not exists titre text check (titre is null or char_length(titre) <= 40);

create table if not exists public.assos_invitations_mails (
  id bigserial primary key,
  asso_id text not null references public.assos (id) on delete cascade,
  email text not null check (char_length(email) <= 160),
  type text not null check (type in ('invitation', 'ajout')),
  code text references public.assos_codes (code) on delete cascade,
  membre_id uuid references auth.users (id) on delete cascade,
  titre text,
  cree_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now()
);
comment on table public.assos_invitations_mails is 'Mails envoyés par « Ajouter un camarade » (lus par la fonction mails, mode asso_invitation).';
alter table public.assos_invitations_mails enable row level security;
-- Aucune policy : seules les fonctions security definer et la fonction mails y touchent.

-- Le rôle choisi à l'invitation est donné quand le camarade ouvre le lien.
create or replace function public.code_titre_applique() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.type = 'invitation' and new.titre is not null and new.utilise_par is not null and old.utilise_par is null then
    update public.assos_membres set titre = new.titre
    where asso_id = new.asso_id and membre_id = new.utilise_par and coalesce(titre, '') = '';
  end if;
  return new;
end $$;
drop trigger if exists code_titre_applique on public.assos_codes;
create trigger code_titre_applique after update of utilise_par on public.assos_codes
  for each row execute function public.code_titre_applique();

create or replace function public.asso_ajouter(p_asso text, p_email text, p_titre text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_mail text := lower(btrim(p_email)); v_titre text := nullif(left(btrim(p_titre), 40), ''); v_code text; v_ligne bigint;
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  select u.id into v_id from auth.users u where lower(u.email) = v_mail and u.email_confirmed_at is not null limit 1;
  if v_id is null then
    select v.etudiant_id into v_id from public.ecole_verifications v where lower(v.email_ecole) = v_mail and v.confirme_le is not null limit 1;
  end if;
  if v_id is null then
    -- Pas de compte : mail d'invitation, seulement vers une adresse de l'école, une fois par jour et par adresse.
    if v_mail !~ '^[a-z0-9._%+-]+@estp\.fr$' then return 'inconnu'; end if;
    if exists (select 1 from public.assos_invitations_mails m where m.asso_id = p_asso and m.email = v_mail and m.cree_le > now() - interval '1 day') then
      return 'invite_deja';
    end if;
    v_code := public.asso_inviter(p_asso);  -- même limite : 20 liens par jour et par asso
    update public.assos_codes set titre = v_titre where code = v_code;
    insert into public.assos_invitations_mails (asso_id, email, type, code, titre, cree_par)
      values (p_asso, v_mail, 'invitation', v_code, v_titre, (select auth.uid())) returning id into v_ligne;
    perform public.appeler_mails('asso_invitation', v_ligne);
    return 'invite';
  end if;
  if exists (select 1 from public.assos_membres where asso_id = p_asso and membre_id = v_id) then
    update public.assos_membres set titre = coalesce(v_titre, titre) where asso_id = p_asso and membre_id = v_id;
    return 'deja';
  end if;
  insert into public.assos_membres (asso_id, membre_id, titre) values (p_asso, v_id, v_titre);
  delete from public.assos_roles_demandes where asso_id = p_asso and etudiant_id = v_id;
  if v_id <> (select auth.uid()) then
    insert into public.assos_invitations_mails (asso_id, email, type, membre_id, titre, cree_par)
      values (p_asso, v_mail, 'ajout', v_id, v_titre, (select auth.uid())) returning id into v_ligne;
    perform public.appeler_mails('asso_invitation', v_ligne);
  end if;
  return 'ajoute';
end $$;
revoke all on function public.asso_ajouter(text, text, text) from public, anon;
grant execute on function public.asso_ajouter(text, text, text) to authenticated;
