-- =====================================================================
-- Impact ESTP : l'Assistant (chatbot) de l'appli (demande de Timo, 17 déc. 2026).
-- Un compteur de questions par élève et par jour, pour plafonner la dépense (30 questions par jour).
-- On ne garde AUCUNE question ni réponse : seulement le nombre de questions du jour.
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis Run. Peut être relancé sans risque.
-- =====================================================================
create table if not exists public.assistant_compteur (
  etudiant_id uuid not null references auth.users (id) on delete cascade,
  jour date not null default ((now() at time zone 'Europe/Paris')::date),
  n integer not null default 0,
  primary key (etudiant_id, jour)
);
comment on table public.assistant_compteur is 'Nombre de questions posées à l''Assistant par élève et par jour (aucun texte gardé). Lu et écrit seulement par la fonction assistant.';
alter table public.assistant_compteur enable row level security;
revoke all on public.assistant_compteur from anon, authenticated;

-- Ajoute une question au compteur du jour et renvoie le nouveau total, ou null si le plafond est atteint.
create or replace function public.assistant_compter(p_etudiant uuid, p_max integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_n integer;
begin
  insert into public.assistant_compteur as c (etudiant_id, jour, n) values (p_etudiant, v_jour, 1)
  on conflict (etudiant_id, jour) do update set n = c.n + 1 where c.n < p_max
  returning n into v_n;
  delete from public.assistant_compteur where jour < v_jour - 30;
  return v_n;
end;
$$;
revoke all on function public.assistant_compter(uuid, integer) from public, anon, authenticated;
grant execute on function public.assistant_compter(uuid, integer) to service_role;
