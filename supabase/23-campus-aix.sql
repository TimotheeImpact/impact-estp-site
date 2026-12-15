-- Campus d'Aix-en-Provence pour les assos (13 déc. 2026). À coller une fois dans Supabase > SQL Editor, puis Run.
alter table public.assos drop constraint if exists assos_campus_check;
alter table public.assos add constraint assos_campus_check check (campus in ('cachan', 'troyes', 'dijon', 'orleans', 'aix', 'tous'));
