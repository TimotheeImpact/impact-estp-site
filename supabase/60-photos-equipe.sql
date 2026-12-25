-- Photo de chaque membre du bureau d'une asso (Timo, 25 déc. 2026 : « que les gens puissent uploader une photo d'eux »).
-- Chacun ajoute, change ou retire SA photo. Elle n'est visible que par les personnes qui partagent un bureau avec lui :
-- dossier privé, adresses temporaires. À coller dans Supabase > SQL Editor, puis Run. Peut être relancé.
begin;

-- 1. La photo choisie par chaque membre
create table if not exists public.membres_photos (
  membre_id uuid primary key references auth.users(id) on delete cascade,
  chemin text not null check (chemin ~ '^[0-9a-f-]{36}/[0-9]{10,16}\.(webp|jpg)$'),
  maj_le timestamptz not null default now()
);
alter table public.membres_photos enable row level security;
revoke all on public.membres_photos from public, anon, authenticated;

-- 2. Qui peut voir le dossier d'un membre : lui, et ceux qui sont dans le bureau d'une même asso
create or replace function public.photo_visible(p_dossier text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    p_dossier = (select auth.uid())::text
    or exists (select 1 from public.assos_membres moi join public.assos_membres lui on lui.asso_id = moi.asso_id
               where moi.membre_id = (select auth.uid()) and lui.membre_id::text = p_dossier));
$$;
create or replace function public.photo_a_moi(p_nom text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and p_nom ~ ('^' || (select auth.uid())::text || '/[0-9]{10,16}\.(webp|jpg)$')
    and exists (select 1 from public.assos_membres m where m.membre_id = (select auth.uid()));
$$;
revoke all on function public.photo_visible(text), public.photo_a_moi(text) from public, anon;
grant execute on function public.photo_visible(text), public.photo_a_moi(text) to authenticated;

-- 3. Stockage privé, 200 Ko au plus
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('membres', 'membres', false, 204800, array['image/webp', 'image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = 204800, allowed_mime_types = array['image/webp', 'image/jpeg'];
drop policy if exists "membres lecture bureau" on storage.objects;
create policy "membres lecture bureau" on storage.objects for select to authenticated
  using (bucket_id = 'membres' and (select public.photo_visible((storage.foldername(name))[1])));
drop policy if exists "membres depot photo" on storage.objects;
create policy "membres depot photo" on storage.objects for insert to authenticated
  with check (bucket_id = 'membres' and public.photo_a_moi(name));
drop policy if exists "membres retrait photo" on storage.objects;
create policy "membres retrait photo" on storage.objects for delete to authenticated
  using (bucket_id = 'membres' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 4. Choisir ou retirer sa photo (chemin vide = retirer)
create or replace function public.ma_photo_regler(p_chemin text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'connexion requise'; end if;
  if coalesce(p_chemin, '') = '' then
    delete from public.membres_photos where membre_id = (select auth.uid());
    return 'retiree';
  end if;
  if not public.photo_a_moi(p_chemin) then raise exception 'photo refusee' using errcode = '22023'; end if;
  insert into public.membres_photos (membre_id, chemin) values ((select auth.uid()), p_chemin)
    on conflict (membre_id) do update set chemin = excluded.chemin, maj_le = now();
  return 'ok';
end $$;
revoke all on function public.ma_photo_regler(text) from public, anon;
grant execute on function public.ma_photo_regler(text) to authenticated;

-- 5. L'équipe d'une asso, avec la photo de chacun
drop function if exists public.asso_equipe(text);
create function public.asso_equipe(p_asso text)
returns table (membre_id uuid, nom text, titre text, admin boolean, moi boolean, tresorier boolean, photo text)
language sql stable security definer set search_path = '' as $$
  select m.membre_id, coalesce(public.asso_nom_membre(m.membre_id), 'Membre'), m.titre, m.admin, m.membre_id = (select auth.uid()), m.tresorier,
    coalesce(p.chemin, '')
  from public.assos_membres m left join public.membres_photos p on p.membre_id = m.membre_id
  where m.asso_id = p_asso and public.est_membre_asso(p_asso)
  order by m.admin desc, m.cree_le;
$$;
revoke all on function public.asso_equipe(text) from public, anon;
grant execute on function public.asso_equipe(text) to authenticated;

commit;
select 'SQL 60 en place : photos du bureau' as resultat;
