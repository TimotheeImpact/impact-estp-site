-- SQL 45 : questions à l'inscription, avis après l'évènement, rôles libres de l'équipe (Timo, 22 déc 2026).
--   1. Questions à l'inscription : l'asso pose jusqu'à 5 questions (« Année ? », « Lien vers ton CV ? »…),
--      l'élève répond avant de prendre son billet, de demander à venir ou de rejoindre la liste d'attente.
--   2. Avis après l'évènement : « Tu as aimé ? » oui / non + « Quoi améliorer ? » (question changeable par l'asso).
--      Seuls les élèves qui avaient un billet répondent, jusqu'à 30 jours après. Le bureau voit les réponses sans les noms.
--   3. Équipe : chaque membre change son propre titre. L'accès à la trésorerie ne dépend plus du texte du titre
--      mais d'une case « tresorier » que seul un admin donne (en choisissant le rôle Trésorier(e)).
-- Le rappel la veille aux inscrits est dans la fonction « notifs » (rien à coller pour lui).
-- À coller dans Supabase > SQL Editor, en une fois. Se rejoue sans risque.

-- ---------- 1. Questions à l'inscription ----------
alter table public.assos_evenements add column if not exists questions text[];
alter table public.assos_evenements add column if not exists sondage text;
alter table public.assos_evenements drop constraint if exists assos_evenements_questions_check;
alter table public.assos_evenements add constraint assos_evenements_questions_check
  check (questions is null or (cardinality(questions) <= 5 and length(array_to_string(questions, '')) <= 1000));
alter table public.assos_evenements drop constraint if exists assos_evenements_sondage_check;
alter table public.assos_evenements add constraint assos_evenements_sondage_check check (sondage is null or length(sondage) <= 160);
grant insert (questions, sondage), update (questions, sondage) on public.assos_evenements to authenticated;

create table if not exists public.assos_reponses (
  evenement_id uuid not null references public.assos_evenements(id) on delete cascade,
  etudiant_id uuid not null references auth.users(id) on delete cascade,
  reponses text[] not null,
  maj timestamptz not null default now(),
  primary key (evenement_id, etudiant_id)
);
alter table public.assos_reponses enable row level security;
revoke all on public.assos_reponses from anon, authenticated;
grant select, delete on public.assos_reponses to authenticated;
drop policy if exists "eleve voit ses reponses" on public.assos_reponses;
create policy "eleve voit ses reponses" on public.assos_reponses for select to authenticated using (etudiant_id = (select auth.uid()));
drop policy if exists "eleve retire ses reponses" on public.assos_reponses;
create policy "eleve retire ses reponses" on public.assos_reponses for delete to authenticated using (etudiant_id = (select auth.uid()));

-- L'élève répond (ou corrige ses réponses). Une réponse par question, 500 caractères au plus.
create or replace function public.reponses_envoyer(p_evt uuid, p_reponses text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_q text[]; v_r text[] := '{}'; i int;
begin
  if not public.est_inscrit() then raise exception 'compte' using errcode = 'P0001'; end if;
  select e.questions into v_q from public.assos_evenements e
    join public.assos a on a.id = e.asso_id and a.active
    where e.id = p_evt and e.statut = 'publie' and e.fin > now();
  if not found then raise exception 'ferme' using errcode = 'P0001'; end if;
  if coalesce(cardinality(v_q), 0) = 0 then return; end if;
  if coalesce(cardinality(p_reponses), 0) <> cardinality(v_q) then raise exception 'reponses' using errcode = 'P0001'; end if;
  for i in 1 .. cardinality(v_q) loop
    if coalesce(btrim(p_reponses[i]), '') = '' then raise exception 'reponses' using errcode = 'P0001'; end if;
    v_r := v_r || left(btrim(p_reponses[i]), 500);
  end loop;
  insert into public.assos_reponses (evenement_id, etudiant_id, reponses) values (p_evt, (select auth.uid()), v_r)
  on conflict (evenement_id, etudiant_id) do update set reponses = excluded.reponses, maj = now();
end $$;
revoke all on function public.reponses_envoyer(uuid, text[]) from public, anon;
grant execute on function public.reponses_envoyer(uuid, text[]) to authenticated;

-- Sans réponses, pas de billet, de demande ni de liste d'attente pour soi-même.
-- (Un billet donné par le bureau, la liste d'attente ou le paiement par carte n'est pas concerné.)
create or replace function public.reponses_exigees() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and new.etudiant_id = (select auth.uid())
     and exists (select 1 from public.assos_evenements e where e.id = new.evenement_id and coalesce(cardinality(e.questions), 0) > 0)
     and not exists (select 1 from public.assos_reponses r where r.evenement_id = new.evenement_id and r.etudiant_id = new.etudiant_id) then
    raise exception 'questions' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists reponses_exigees on public.assos_billets;
create trigger reponses_exigees before insert on public.assos_billets for each row execute function public.reponses_exigees();
drop trigger if exists reponses_exigees on public.assos_candidatures;
create trigger reponses_exigees before insert on public.assos_candidatures for each row execute function public.reponses_exigees();
drop trigger if exists reponses_exigees on public.assos_liste_attente;
create trigger reponses_exigees before insert on public.assos_liste_attente for each row execute function public.reponses_exigees();

-- Le bureau lit les réponses : inscrits, demandes et liste d'attente.
create or replace function public.asso_reponses(p_evt uuid)
returns table (etudiant_id uuid, prenom text, nom text, etat text, reponses text[])
language plpgsql stable security definer set search_path = '' as $$
declare v_asso text;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return query
    select r.etudiant_id, coalesce(et.prenom, ''), coalesce(et.nom, ''),
      case when exists (select 1 from public.assos_billets b where b.evenement_id = p_evt and b.etudiant_id = r.etudiant_id) then 'billet'
           when exists (select 1 from public.assos_candidatures c where c.evenement_id = p_evt and c.etudiant_id = r.etudiant_id and c.statut = 'attente') then 'demande'
           when exists (select 1 from public.assos_liste_attente w where w.evenement_id = p_evt and w.etudiant_id = r.etudiant_id) then 'attente'
           else 'autre' end,
      r.reponses
    from public.assos_reponses r left join public.etudiants et on et.id = r.etudiant_id
    where r.evenement_id = p_evt
    order by et.prenom, et.nom
    limit 2000;
end $$;
revoke all on function public.asso_reponses(uuid) from public, anon;
grant execute on function public.asso_reponses(uuid) to authenticated;

-- ---------- 2. Avis après l'évènement ----------
create table if not exists public.assos_avis (
  evenement_id uuid not null references public.assos_evenements(id) on delete cascade,
  etudiant_id uuid not null references auth.users(id) on delete cascade,
  aime boolean not null,
  ameliorer text not null default '' check (length(ameliorer) <= 1000),
  cree_le timestamptz not null default now(),
  primary key (evenement_id, etudiant_id)
);
alter table public.assos_avis enable row level security;
revoke all on public.assos_avis from anon, authenticated;
grant select on public.assos_avis to authenticated;
drop policy if exists "eleve voit ses avis" on public.assos_avis;
create policy "eleve voit ses avis" on public.assos_avis for select to authenticated using (etudiant_id = (select auth.uid()));

create or replace function public.avis_donner(p_evt uuid, p_aime boolean, p_texte text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_aime is null then raise exception 'avis' using errcode = 'P0001'; end if;
  if not exists (
    select 1 from public.assos_billets b join public.assos_evenements e on e.id = b.evenement_id
    where b.evenement_id = p_evt and b.etudiant_id = (select auth.uid())
      and e.debut < now() and e.fin > now() - interval '30 days' and e.statut = 'publie'
  ) then raise exception 'avis' using errcode = 'P0001'; end if;
  insert into public.assos_avis (evenement_id, etudiant_id, aime, ameliorer)
  values (p_evt, (select auth.uid()), p_aime, left(btrim(coalesce(p_texte, '')), 1000))
  on conflict (evenement_id, etudiant_id) do update set aime = excluded.aime, ameliorer = excluded.ameliorer, cree_le = now();
end $$;
revoke all on function public.avis_donner(uuid, boolean, text) from public, anon;
grant execute on function public.avis_donner(uuid, boolean, text) to authenticated;

-- Le bureau : nombre de oui / non et les idées d'amélioration, sans les noms.
create or replace function public.asso_avis(p_evt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_asso text;
begin
  select e.asso_id into v_asso from public.assos_evenements e where e.id = p_evt;
  if v_asso is null or not public.est_membre_asso(v_asso) then raise exception 'interdit' using errcode = '42501'; end if;
  return jsonb_build_object(
    'oui', (select count(*) from public.assos_avis a where a.evenement_id = p_evt and a.aime),
    'non', (select count(*) from public.assos_avis a where a.evenement_id = p_evt and not a.aime),
    'billets', (select count(*) from public.assos_billets b where b.evenement_id = p_evt),
    'idees', coalesce((select jsonb_agg(jsonb_build_object('aime', a.aime, 'texte', a.ameliorer) order by a.cree_le desc)
                       from public.assos_avis a where a.evenement_id = p_evt and a.ameliorer <> ''), '[]'::jsonb)
  );
end $$;
revoke all on function public.asso_avis(uuid) from public, anon;
grant execute on function public.asso_avis(uuid) to authenticated;

-- ---------- 3. Équipe : titre libre, trésorier donné par un admin ----------
alter table public.assos_membres add column if not exists tresorier boolean not null default false;
update public.assos_membres set tresorier = true
  where not tresorier and coalesce(titre, '') ~* '(tr[eé]sor|treasur|tesor|schatz|sayman|arkëtar|skarbnik|कोषाध्यक्ष)';

-- Quand un admin donne un titre (liste, invitation, demande de rôle acceptée), la case suit le titre.
-- Quand le membre change lui-même son titre (mon_titre), la case ne bouge pas.
create or replace function public.membre_tresorier_suit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.titre is distinct from old.titre then
    if coalesce(current_setting('impact.titre_libre', true), '') <> 'on' then
      new.tresorier := coalesce(new.titre, '') ~* '(tr[eé]sor|treasur|tesor|schatz|sayman|arkëtar|skarbnik|कोषाध्यक्ष)';
    elsif tg_op = 'UPDATE' then
      new.tresorier := old.tresorier;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists membre_tresorier_suit on public.assos_membres;
create trigger membre_tresorier_suit before insert or update on public.assos_membres
  for each row execute function public.membre_tresorier_suit();

create or replace function public.est_tresorier_asso(p_asso text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assos_membres m
    where m.asso_id = p_asso and m.membre_id = (select auth.uid()) and (m.admin or m.tresorier)
  );
$$;
revoke all on function public.est_tresorier_asso(text) from public, anon;
grant execute on function public.est_tresorier_asso(text) to authenticated;

-- Le membre change son propre titre (40 caractères). Vide = pas de titre.
create or replace function public.mon_titre(p_asso text, p_titre text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('impact.titre_libre', 'on', true);
  update public.assos_membres set titre = nullif(left(btrim(coalesce(p_titre, '')), 40), '')
  where asso_id = p_asso and membre_id = (select auth.uid());
  if not found then raise exception 'membre inconnu' using errcode = 'P0001'; end if;
  perform set_config('impact.titre_libre', '', true);
end $$;
revoke all on function public.mon_titre(text, text) from public, anon;
grant execute on function public.mon_titre(text, text) to authenticated;

-- L'admin donne ou retire l'accès à la trésorerie, quel que soit le titre (rôles propres à chaque asso).
create or replace function public.asso_tresorier(p_asso text, p_membre uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_asso(p_asso) then raise exception 'reserve aux admins'; end if;
  update public.assos_membres set tresorier = coalesce(p_ok, false) where asso_id = p_asso and membre_id = p_membre;
  if not found then raise exception 'membre inconnu'; end if;
end $$;
revoke all on function public.asso_tresorier(text, uuid, boolean) from public, anon;
grant execute on function public.asso_tresorier(text, uuid, boolean) to authenticated;

-- L'équipe avec la case trésorerie.
drop function if exists public.asso_equipe(text);
create function public.asso_equipe(p_asso text)
returns table (membre_id uuid, nom text, titre text, admin boolean, moi boolean, tresorier boolean)
language sql stable security definer set search_path = '' as $$
  select m.membre_id, coalesce(public.asso_nom_membre(m.membre_id), 'Membre'), m.titre, m.admin, m.membre_id = (select auth.uid()), m.tresorier
  from public.assos_membres m
  where m.asso_id = p_asso and public.est_membre_asso(p_asso)
  order by m.admin desc, m.cree_le;
$$;
revoke all on function public.asso_equipe(text) from public, anon;
grant execute on function public.asso_equipe(text) to authenticated;
