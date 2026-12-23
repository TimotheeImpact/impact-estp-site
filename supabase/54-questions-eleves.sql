-- 54. Questions aux élèves (Timo, 23 déc. 2026) : une nouvelle question à chaque visite, réponses comptées pour les entreprises.
-- À coller dans Supabase > SQL Editor > Run. Peut être relancé sans risque. Les votes déjà enregistrés sont gardés.
-- Le site actuel continue de marcher après ce script (sondage_actuel et sondage_voter ne changent pas).

alter table public.sondages add column if not exists cle text;
alter table public.sondages add column if not exists theme text;
alter table public.sondages add column if not exists ordre integer not null default 100;
create unique index if not exists sondages_cle on public.sondages (cle);
comment on column public.sondages.cle is 'Nom court de la question, pour ne pas l''ajouter deux fois.';
comment on column public.sondages.ordre is 'Ordre d''affichage : la plus petite valeur d''abord.';
comment on table public.sondages is 'Questions posées aux élèves sur l''accueil. Toutes celles avec actif = true sont posées, une par visite.';

update public.sondages set cle = 'choix-stage', theme = 'Stage', ordre = 10
  where cle is null and question ->> 'fr' = 'Qu''est-ce qui compte le plus pour choisir ton stage ?';

insert into public.sondages (cle, theme, ordre, actif, cree_le, question, choix)
select x.cle, x.theme, x.ordre, true, '2026-12-01'::timestamptz, x.question::jsonb, x.choix::jsonb
from (values
('premier-employeur', 'Premier emploi', 20,
 '{"fr":"Où aimerais-tu commencer ta carrière ?","en":"Where would you like to start your career?","it":"Dove vorresti iniziare la tua carriera?","de":"Wo möchtest du deine Karriere beginnen?"}',
 '[{"fr":"Grand groupe","en":"Large group","it":"Grande gruppo","de":"Großkonzern"},{"fr":"PME ou ETI","en":"Small or mid-size company","it":"PMI","de":"Mittelstand"},{"fr":"Bureau d''études","en":"Engineering consultancy","it":"Studio di ingegneria","de":"Ingenieurbüro"},{"fr":"Start-up","en":"Start-up","it":"Start-up","de":"Start-up"}]'),
('chantier-bureau', 'Métier', 30,
 '{"fr":"Plutôt chantier ou bureau ?","en":"Site or office?","it":"Cantiere o ufficio?","de":"Baustelle oder Büro?"}',
 '[{"fr":"Chantier","en":"Site","it":"Cantiere","de":"Baustelle"},{"fr":"Bureau","en":"Office","it":"Ufficio","de":"Büro"},{"fr":"Un mélange","en":"A mix","it":"Un misto","de":"Beides"}]'),
('secteur', 'Métier', 40,
 '{"fr":"Quel secteur t''attire le plus ?","en":"Which sector attracts you most?","it":"Quale settore ti attira di più?","de":"Welche Branche reizt dich am meisten?"}',
 '[{"fr":"Bâtiment","en":"Buildings","it":"Edilizia","de":"Hochbau"},{"fr":"Travaux publics","en":"Civil works","it":"Opere pubbliche","de":"Tiefbau"},{"fr":"Énergie","en":"Energy","it":"Energia","de":"Energie"},{"fr":"Immobilier","en":"Real estate","it":"Immobiliare","de":"Immobilien"}]'),
('trouver-stage', 'Stage', 50,
 '{"fr":"Comment as-tu trouvé ton dernier stage ?","en":"How did you find your last internship?","it":"Come hai trovato il tuo ultimo stage?","de":"Wie hast du dein letztes Praktikum gefunden?"}',
 '[{"fr":"Mon réseau","en":"My network","it":"La mia rete","de":"Mein Netzwerk"},{"fr":"Un forum","en":"A careers fair","it":"Un forum","de":"Eine Jobmesse"},{"fr":"Une offre en ligne","en":"An online offer","it":"Un annuncio online","de":"Ein Onlineangebot"},{"fr":"Candidature spontanée","en":"Unsolicited application","it":"Candidatura spontanea","de":"Initiativbewerbung"},{"fr":"Pas encore de stage","en":"No internship yet","it":"Ancora nessuno stage","de":"Noch kein Praktikum"}]'),
('mobilite', 'Premier emploi', 60,
 '{"fr":"Où es-tu prêt à travailler ?","en":"Where are you willing to work?","it":"Dove sei disposto a lavorare?","de":"Wo würdest du arbeiten?"}',
 '[{"fr":"Île-de-France","en":"Paris region","it":"Regione di Parigi","de":"Großraum Paris"},{"fr":"Partout en France","en":"Anywhere in France","it":"Ovunque in Francia","de":"Überall in Frankreich"},{"fr":"À l''étranger","en":"Abroad","it":"All''estero","de":"Im Ausland"}]'),
('refus-offre', 'Recrutement', 70,
 '{"fr":"Qu''est-ce qui te ferait refuser une offre ?","en":"What would make you turn down an offer?","it":"Cosa ti farebbe rifiutare un''offerta?","de":"Weshalb würdest du ein Angebot ablehnen?"}',
 '[{"fr":"Le salaire","en":"The pay","it":"Lo stipendio","de":"Das Gehalt"},{"fr":"Des missions floues","en":"Unclear tasks","it":"Mansioni poco chiare","de":"Unklare Aufgaben"},{"fr":"La distance","en":"The distance","it":"La distanza","de":"Die Entfernung"},{"fr":"L''image de l''entreprise","en":"The company''s image","it":"L''immagine dell''azienda","de":"Das Image der Firma"}]'),
('delai-reponse', 'Recrutement', 80,
 '{"fr":"Combien de temps attends-tu une réponse avant de passer à autre chose ?","en":"How long do you wait for a reply before moving on?","it":"Quanto aspetti una risposta prima di passare ad altro?","de":"Wie lange wartest du auf eine Antwort, bevor du weitersuchst?"}',
 '[{"fr":"Une semaine","en":"One week","it":"Una settimana","de":"Eine Woche"},{"fr":"Deux semaines","en":"Two weeks","it":"Due settimane","de":"Zwei Wochen"},{"fr":"Un mois","en":"One month","it":"Un mese","de":"Einen Monat"}]'),
('voir-entreprise', 'Recrutement', 90,
 '{"fr":"Que veux-tu voir en premier sur une entreprise ?","en":"What do you want to see first about a company?","it":"Cosa vuoi vedere prima di tutto di un''azienda?","de":"Was willst du über ein Unternehmen zuerst sehen?"}',
 '[{"fr":"Un métier en vidéo","en":"A job on video","it":"Un mestiere in video","de":"Einen Beruf im Video"},{"fr":"L''avis d''un stagiaire","en":"An intern''s opinion","it":"Il parere di uno stagista","de":"Die Meinung eines Praktikanten"},{"fr":"Les salaires","en":"The pay","it":"Gli stipendi","de":"Die Gehälter"},{"fr":"Une visite de chantier","en":"A site visit","it":"Una visita in cantiere","de":"Eine Baustellenführung"}]'),
('salaire', 'Premier emploi', 100,
 '{"fr":"Quel salaire brut annuel vises-tu pour ton premier emploi ?","en":"What gross yearly salary do you aim for in your first job?","it":"A quale stipendio lordo annuo punti per il primo lavoro?","de":"Welches Bruttojahresgehalt strebst du beim ersten Job an?"}',
 '[{"fr":"Moins de 38 000 €","en":"Under €38,000","it":"Meno di 38.000 €","de":"Unter 38.000 €"},{"fr":"38 000 à 42 000 €","en":"€38,000 to €42,000","it":"Da 38.000 a 42.000 €","de":"38.000 bis 42.000 €"},{"fr":"Plus de 42 000 €","en":"Over €42,000","it":"Più di 42.000 €","de":"Über 42.000 €"}]'),
('environnement', 'Entreprise', 110,
 '{"fr":"Les engagements écologiques d''une entreprise, dans ton choix, c''est…","en":"How much do a company''s environmental commitments weigh in your choice?","it":"Quanto pesano gli impegni ecologici di un''azienda nella tua scelta?","de":"Wie wichtig ist dir das Umweltengagement eines Unternehmens?"}',
 '[{"fr":"Décisif","en":"Decisive","it":"Decisivi","de":"Entscheidend"},{"fr":"Un plus","en":"A plus","it":"Un vantaggio","de":"Ein Pluspunkt"},{"fr":"Secondaire","en":"Secondary","it":"Secondari","de":"Nebensächlich"}]'),
('ia', 'Outils', 120,
 '{"fr":"Tu utilises l''IA pour tes études ?","en":"Do you use AI for your studies?","it":"Usi l''IA per i tuoi studi?","de":"Nutzt du KI für dein Studium?"}',
 '[{"fr":"Tous les jours","en":"Every day","it":"Ogni giorno","de":"Jeden Tag"},{"fr":"Chaque semaine","en":"Every week","it":"Ogni settimana","de":"Jede Woche"},{"fr":"Rarement","en":"Rarely","it":"Raramente","de":"Selten"},{"fr":"Jamais","en":"Never","it":"Mai","de":"Nie"}]')
) as x (cle, theme, ordre, question, choix)
on conflict (cle) do nothing;

-- Une question avec ses choix. Les résultats ne partent qu'à celui qui a répondu, pour ne pas influencer les autres.
create or replace function public.sondage_fiche(p_sondage bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'question', s.question, 'choix', s.choix, 'mon_choix', m.choix,
    'votes', case when m.choix is null then '[]'::jsonb else
      (select jsonb_agg((select count(*) from public.sondage_votes v where v.sondage_id = s.id and v.choix = i) order by i)
       from generate_series(0, jsonb_array_length(s.choix) - 1) as i) end)
  from public.sondages s
  left join public.sondage_votes m on m.sondage_id = s.id and m.auteur = (select auth.uid())
  where s.id = p_sondage;
$$;
revoke all on function public.sondage_fiche(bigint) from public, anon, authenticated;

-- La question à poser : la première à laquelle cet élève n'a pas répondu. Sans compte : une différente chaque jour.
create or replace function public.sondage_suivant() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_moi uuid := (select auth.uid()); v_id bigint; v_n bigint;
begin
  if v_moi is not null then
    select s.id into v_id from public.sondages s
     where s.actif and not exists (select 1 from public.sondage_votes v where v.sondage_id = s.id and v.auteur = v_moi)
     order by s.ordre, s.id limit 1;
  else
    select count(*) into v_n from public.sondages where actif;
    if v_n > 0 then
      select s.id into v_id from public.sondages s where s.actif order by s.ordre, s.id
       offset (current_date - date '2026-01-01') % v_n limit 1;
    end if;
  end if;
  return public.sondage_fiche(v_id);
end $$;
revoke all on function public.sondage_suivant() from public;
grant execute on function public.sondage_suivant() to anon, authenticated;

create or replace function public.sondage_repondre(p_sondage bigint, p_choix integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_choix jsonb;
begin
  if not public.est_inscrit() then raise exception 'réservé aux élèves' using errcode = '42501'; end if;
  select choix into v_choix from public.sondages where id = p_sondage and actif;
  if v_choix is null or p_choix is null or p_choix < 0 or p_choix >= jsonb_array_length(v_choix) then raise exception 'choix invalide'; end if;
  insert into public.sondage_votes (sondage_id, auteur, choix) values (p_sondage, (select auth.uid()), p_choix)
    on conflict (sondage_id, auteur) do update set choix = excluded.choix, cree_le = now();
  return public.sondage_fiche(p_sondage);
end $$;
revoke all on function public.sondage_repondre(bigint, integer) from public, anon;
grant execute on function public.sondage_repondre(bigint, integer) to authenticated;

-- Tableau pour les entreprises (/administration/questions/, rôle « admin »). Aucun nom : des totaux, et par année d'études
-- seulement à partir de 5 réponses, pour qu'on ne puisse reconnaître personne.
create or replace function public.sondages_statistiques() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_exiger(array['admin']);
  return (
    with v as (
      select v.sondage_id, v.choix, v.cree_le, coalesce(nullif(trim(e.annee), ''), 'Non précisée') as annee
      from public.sondage_votes v left join public.etudiants e on e.id = v.auteur
      where not public.est_demo_id(v.auteur)
    ), g as (
      select sondage_id, annee, count(*) as total from v group by 1, 2 having count(*) >= 5
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'theme', s.theme, 'actif', s.actif, 'question', s.question ->> 'fr',
      'total', (select count(*) from v where v.sondage_id = s.id),
      'dernier', (select max(v.cree_le) from v where v.sondage_id = s.id),
      'choix', (select jsonb_agg(jsonb_build_object('t', s.choix -> i ->> 'fr', 'n', (select count(*) from v where v.sondage_id = s.id and v.choix = i)) order by i)
                from generate_series(0, jsonb_array_length(s.choix) - 1) as i),
      'annees', (select coalesce(jsonb_agg(jsonb_build_object('annee', g.annee, 'total', g.total,
                   'n', (select jsonb_agg((select count(*) from v where v.sondage_id = s.id and v.annee = g.annee and v.choix = i) order by i)
                         from generate_series(0, jsonb_array_length(s.choix) - 1) as i)) order by g.annee), '[]'::jsonb)
                 from g where g.sondage_id = s.id)
    ) order by s.ordre, s.id), '[]'::jsonb) from public.sondages s);
end $$;
revoke all on function public.sondages_statistiques() from public, anon;
grant execute on function public.sondages_statistiques() to authenticated;

select 'SQL 54 en place : ' || count(*) || ' questions actives' as resultat from public.sondages where actif;
