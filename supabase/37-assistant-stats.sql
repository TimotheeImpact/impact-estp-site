-- =====================================================================
-- Impact ESTP : statistiques de l'Assistant (chatbot) pour le tableau de bord (demande de Timo, 17 déc. 2026).
-- Une ligne par jour : questions, élèves différents, erreurs, refus, tokens et coût estimé en dollars.
-- Aucun texte, aucun nom d'élève : seulement des totaux par jour.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- Lecture (tableau de bord, SQL Editor) : select * from public.stats_assistant('2026-12-14');
-- =====================================================================
create table if not exists public.assistant_stats (
  jour date primary key default ((now() at time zone 'Europe/Paris')::date),
  questions integer not null default 0,
  eleves integer not null default 0,
  erreurs integer not null default 0,
  refus integer not null default 0,
  tokens_entree bigint not null default 0,
  tokens_cache_lus bigint not null default 0,
  tokens_cache_ecrits bigint not null default 0,
  tokens_sortie bigint not null default 0,
  cout_usd numeric(12, 6) not null default 0
);
comment on table public.assistant_stats is 'Totaux par jour de l''Assistant (questions, tokens, coût estimé en $). Écrit par la fonction assistant, lu par le tableau de bord.';
alter table public.assistant_stats enable row level security;
revoke all on public.assistant_stats from anon, authenticated;

-- Ajoute un appel aux totaux du jour (appelé par la fonction assistant après chaque réponse ou erreur).
create or replace function public.assistant_noter(
  p_entree bigint, p_cache_lus bigint, p_cache_ecrits bigint, p_sortie bigint,
  p_cout numeric, p_erreur boolean default false, p_refus boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_eleves integer := (select count(*) from public.assistant_compteur where jour = v_jour);
begin
  insert into public.assistant_stats as s (jour, questions, eleves, erreurs, refus, tokens_entree, tokens_cache_lus, tokens_cache_ecrits, tokens_sortie, cout_usd)
  values (v_jour, 1, v_eleves, p_erreur::int, p_refus::int, coalesce(p_entree, 0), coalesce(p_cache_lus, 0), coalesce(p_cache_ecrits, 0), coalesce(p_sortie, 0), coalesce(p_cout, 0))
  on conflict (jour) do update set
    questions = s.questions + 1,
    eleves = greatest(s.eleves, excluded.eleves),
    erreurs = s.erreurs + excluded.erreurs,
    refus = s.refus + excluded.refus,
    tokens_entree = s.tokens_entree + excluded.tokens_entree,
    tokens_cache_lus = s.tokens_cache_lus + excluded.tokens_cache_lus,
    tokens_cache_ecrits = s.tokens_cache_ecrits + excluded.tokens_cache_ecrits,
    tokens_sortie = s.tokens_sortie + excluded.tokens_sortie,
    cout_usd = s.cout_usd + excluded.cout_usd;
end;
$$;
revoke all on function public.assistant_noter(bigint, bigint, bigint, bigint, numeric, boolean, boolean) from public, anon, authenticated;
grant execute on function public.assistant_noter(bigint, bigint, bigint, bigint, numeric, boolean, boolean) to service_role;

-- Totaux par semaine (lundi), pour le tableau de bord hebdo.
create or replace function public.stats_assistant(depuis date default current_date - 60)
returns table (semaine date, questions bigint, eleves_max_jour integer, erreurs bigint, refus bigint,
               tokens_total bigint, tokens_entree bigint, tokens_cache_lus bigint, tokens_cache_ecrits bigint, tokens_sortie bigint,
               cout_usd numeric, cout_par_question_usd numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select date_trunc('week', s.jour)::date, sum(s.questions), max(s.eleves), sum(s.erreurs), sum(s.refus),
         sum(s.tokens_entree + s.tokens_cache_lus + s.tokens_cache_ecrits + s.tokens_sortie),
         sum(s.tokens_entree), sum(s.tokens_cache_lus), sum(s.tokens_cache_ecrits), sum(s.tokens_sortie),
         round(sum(s.cout_usd), 4), round(sum(s.cout_usd) / nullif(sum(s.questions), 0), 4)
  from public.assistant_stats s
  where s.jour >= depuis
  group by 1 order by 1;
$$;
revoke all on function public.stats_assistant(date) from public, anon, authenticated;
grant execute on function public.stats_assistant(date) to service_role;

-- Premiers essais du 17 déc. 2026 (relevés dans les journaux de la fonction, avant ce suivi) : 6 questions.
insert into public.assistant_stats (jour, questions, eleves, tokens_entree, tokens_cache_lus, tokens_sortie, cout_usd)
values ('2026-12-17', 6, 1, 2060, 1708, 1757, 0.043722)
on conflict (jour) do nothing;
