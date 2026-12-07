-- 16 : notifications par mail liées aux pages entreprise (à coller dans Supabase > SQL Editor, après le 14).
--   1. Un élève reçoit un mail quand l'entreprise répond à sa question (une fois la question publiée par Impact).
--   2. Les comptes de l'entreprise reçoivent un mail quand Impact publie une question qui attend leur réponse.
--   3. Les abonnés d'une entreprise reçoivent un mail quand elle publie une actualité ou met à jour son encart Recrutement
--      (au plus un mail par entreprise et par jour pour chaque élève).
-- Les mails partent de la fonction « mails » (modes question_reponse, question_entreprise, abonnes).

-- Journal des nouveautés publiées (sert d'identifiant à la fonction mails, et d'historique).
create table if not exists public.entreprises_nouveautes (
  id bigint generated always as identity primary key,
  entreprise_id text not null,
  type text not null,
  cree_le timestamptz not null default now()
);
alter table public.entreprises_nouveautes enable row level security;
revoke all on public.entreprises_nouveautes from anon, authenticated;

create or replace function public.encart_nouveaute() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  if new.type not in ('actu', 'recrutement') or new.masque or btrim(new.texte) = '' then return new; end if;
  if tg_op = 'UPDATE' and new.texte is not distinct from old.texte and new.titre is not distinct from old.titre and not (old.masque and not new.masque) then
    return new;
  end if;
  insert into public.entreprises_nouveautes (entreprise_id, type) values (new.entreprise_id, new.type) returning id into n;
  perform public.appeler_mails('abonnes', n);
  return new;
end $$;
revoke all on function public.encart_nouveaute() from public, anon, authenticated;
drop trigger if exists entreprises_encarts_nouveaute on public.entreprises_encarts;
create trigger entreprises_encarts_nouveaute after insert or update on public.entreprises_encarts
  for each row execute function public.encart_nouveaute();

create or replace function public.question_entreprise_mail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut <> 'publiee' then return new; end if;
  -- Réponse de l'entreprise (ou question publiée alors qu'elle avait déjà une réponse) : mail à l'élève.
  if new.reponse <> '' and (new.reponse is distinct from old.reponse or old.statut <> 'publiee') then
    perform public.appeler_mails('question_reponse', new.id);
  -- Question tout juste publiée par Impact, sans réponse : mail à l'entreprise.
  elsif new.reponse = '' and old.statut <> 'publiee' then
    perform public.appeler_mails('question_entreprise', new.id);
  end if;
  return new;
end $$;
revoke all on function public.question_entreprise_mail() from public, anon, authenticated;
drop trigger if exists entreprises_questions_mail on public.entreprises_questions;
create trigger entreprises_questions_mail after update on public.entreprises_questions
  for each row execute function public.question_entreprise_mail();
