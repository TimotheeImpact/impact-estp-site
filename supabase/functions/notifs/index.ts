// Fonction Supabase « notifs » : notifications sur le téléphone des élèves (Web Push), voir supabase/19-notifications.sql.
//   GET  ?cle                       : clé publique VAPID (créée au premier appel, rangée dans notifs_cles)
//   POST {mode:"test"} + jeton élève : notification d'essai sur ses téléphones
//   POST {mode:"asso_evt", id}       : nouvel évènement d'une asso, à ses abonnés (déclencheur SQL)
//   POST {mode:"ent_evt", id}        : nouvel évènement d'une entreprise, à ses abonnés (SQL 24)
//   POST {mode:"ent_actu", id}       : actualité ou recrutement d'une entreprise suivie (SQL 24)
//   POST {mode:"asso_recrute", id}   : une asso coche « On recrute », à ses abonnés (SQL 47, une fois par mois au plus)
//   POST {mode:"attente", id}        : place libérée, billet donné au premier de la liste d'attente (SQL 43)
//   POST {mode:"accepte"|"refus", id} : inscription validée ou refusée par le bureau (SQL 44)
//   POST {mode:"profil"}             : profil vide 2 jours après l'inscription, une fois (SQL 62)
//   POST {mode:"quotidien"}          : rappels du lendemain (abonnés et inscrits) + avis après l'évènement (SQL 45)
//                                      + nouvelles offres + cours + tâches du bureau (pg_cron, 18 h à Paris)
//                                      cours (SQL 30) : une seule notification la veille (premier cours, salle, évènements du lendemain),
//                                      et emploi du temps modifié 2 jours avant
// Chaque élève choisit ce qu'il reçoit (notifs_reglages, SQL 24 ; pas de ligne = tout).
// Les appels de la base portent le jeton secret x-impact-jeton (le même que la fonction « mails »).
// À déployer avec « Verify JWT » décoché (la fonction vérifie elle-même le jeton ou la session).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

const SITE = 'https://impactestp.fr';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ENTETES = {
  'Access-Control-Allow-Origin': SITE,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const repondre = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...ENTETES, 'Content-Type': 'application/json' } });

type Langue = 'fr' | 'en' | 'it' | 'de';
const prefixe = (l: string) => (l === 'fr' ? '' : '/' + l);
const T: Record<Langue, Record<string, string>> = {
  fr: { cours_t: 'Demain %h : %c', cours_n: '%n cours', salle: 'Salle %s', change_t: 'Emploi du temps modifié : %j', annule_c: 'annulé', ajoute_c: 'nouveau', test_t: 'Notifications activées', test_c: 'Tu recevras ici tes rappels d’évènements et les nouvelles offres.', demain: 'Demain : %e', demain_asso: 'Demain avec %a : %e', nouvel_asso: '%a : nouvel évènement', part_invite: '%a vous invite', part_ok: '%a a accepté', offres_t: '%n nouvelle(s) offre(s) pour toi', offres_c: '%o', actu_ent: 'Du nouveau chez %a', recrute: '%a recrute', annule: '%a : évènement annulé', place_t: 'Une place s’est libérée', place_c: '%e : ton billet est prêt', tache_t: 'À faire avant demain : %t', tache_c: '%a' , accepte_t: 'Inscription acceptée', accepte_c: '%e : ton billet est prêt', refus_t: 'Inscription non retenue', refus_c: '%e : pas de place cette fois', avis_t: '%e : tu as aimé ?', avis_c: 'Ton avis en 10 secondes', qr: 'ton QR code est prêt', salle_ok: 'Salle accordée : %s', salle_non: 'Salle refusée' },
  en: { cours_t: 'Tomorrow %h: %c', cours_n: '%n classes', salle: 'Room %s', change_t: 'Timetable changed: %j', annule_c: 'cancelled', ajoute_c: 'new', test_t: 'Notifications on', test_c: 'You will get event reminders and new offers here.', demain: 'Tomorrow: %e', demain_asso: 'Tomorrow with %a: %e', nouvel_asso: '%a: new event', part_invite: '%a invites you', part_ok: '%a accepted', offres_t: '%n new offer(s) for you', offres_c: '%o', actu_ent: 'News from %a', recrute: '%a is hiring', annule: '%a: event cancelled', place_t: 'A spot opened up', place_c: '%e: your ticket is ready', tache_t: 'Due tomorrow: %t', tache_c: '%a' , accepte_t: 'Registration accepted', accepte_c: '%e: your ticket is ready', refus_t: 'Registration not accepted', refus_c: '%e: no seat this time', avis_t: '%e: did you enjoy it?', avis_c: 'Your feedback in 10 seconds', qr: 'your QR code is ready', salle_ok: 'Room approved: %s', salle_non: 'Room declined' },
  it: { cours_t: 'Domani %h: %c', cours_n: '%n lezioni', salle: 'Aula %s', change_t: 'Orario modificato: %j', annule_c: 'annullato', ajoute_c: 'nuovo', test_t: 'Notifiche attivate', test_c: 'Riceverai qui i promemoria degli eventi e le nuove offerte.', demain: 'Domani: %e', demain_asso: 'Domani con %a: %e', nouvel_asso: '%a: nuovo evento', part_invite: '%a vi invita', part_ok: '%a ha accettato', offres_t: '%n nuova/e offerta/e per te', offres_c: '%o', actu_ent: 'Novità da %a', recrute: '%a assume', annule: '%a: evento annullato', place_t: 'Si è liberato un posto', place_c: '%e: il tuo biglietto è pronto', tache_t: 'Da fare entro domani: %t', tache_c: '%a' , accepte_t: 'Iscrizione accettata', accepte_c: '%e: il tuo biglietto è pronto', refus_t: 'Iscrizione non accettata', refus_c: '%e: niente posto questa volta', avis_t: '%e: ti è piaciuto?', avis_c: 'Il tuo parere in 10 secondi', qr: 'il tuo QR code è pronto', salle_ok: 'Aula concessa: %s', salle_non: 'Aula rifiutata' },
  de: { cours_t: 'Morgen %h: %c', cours_n: '%n Kurse', salle: 'Raum %s', change_t: 'Stundenplan geändert: %j', annule_c: 'entfällt', ajoute_c: 'neu', test_t: 'Benachrichtigungen aktiv', test_c: 'Hier bekommst du Erinnerungen an Veranstaltungen und neue Angebote.', demain: 'Morgen: %e', demain_asso: 'Morgen mit %a: %e', nouvel_asso: '%a: neue Veranstaltung', part_invite: '%a lädt euch ein', part_ok: '%a hat zugesagt', offres_t: '%n neue(s) Angebot(e) für dich', offres_c: '%o', actu_ent: 'Neues von %a', recrute: '%a stellt ein', annule: '%a: Veranstaltung abgesagt', place_t: 'Ein Platz ist frei geworden', place_c: '%e: dein Ticket ist bereit', tache_t: 'Bis morgen fällig: %t', tache_c: '%a' , accepte_t: 'Anmeldung angenommen', accepte_c: '%e: dein Ticket ist bereit', refus_t: 'Anmeldung nicht angenommen', refus_c: '%e: diesmal kein Platz', avis_t: '%e: hat es dir gefallen?', avis_c: 'Deine Meinung in 10 Sekunden', qr: 'dein QR-Code ist bereit', salle_ok: 'Raum genehmigt: %s', salle_non: 'Raum abgelehnt' },
};
const tx = (l: string) => T[(['fr', 'en', 'it', 'de'].includes(l) ? l : 'fr') as Langue];

// ---------- Clés VAPID : créées une seule fois par la fonction ----------
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let cles: { publique: string; privee: string } | null = null;
async function lesCles() {
  if (cles) return cles;
  const { data } = await sb.from('notifs_cles').select('publique, privee').eq('id', 1).maybeSingle();
  if (data) { cles = data; return cles; }
  const paire = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', paire.privateKey);
  const pub = new Uint8Array([4, ...deB64url(jwk.x!), ...deB64url(jwk.y!)]);
  const neuves = { publique: b64url(pub), privee: jwk.d! };
  // Si deux appels arrivent en même temps, on garde la première paire enregistrée.
  await sb.from('notifs_cles').upsert({ id: 1, ...neuves }, { onConflict: 'id', ignoreDuplicates: true });
  const { data: relu } = await sb.from('notifs_cles').select('publique, privee').eq('id', 1).maybeSingle();
  cles = relu ?? neuves;
  return cles;
}

// ---------- Envoi ----------
type Abo = { id: number; etudiant_id: string; endpoint: string; p256dh: string; auth: string; langue: string };
const reserver = async (cle: string) => {
  const { error } = await sb.from('notifs_envois').insert({ cle });
  return !error;
};
// Logo d'une asso pour la grande icône de la notification (Timo, 15 déc.) : seulement une image de notre stockage.
const STOCKAGE_ASSOS = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/assos/`;
const iconeAsso = (logo?: string | null) => (logo && logo.startsWith(STOCKAGE_ASSOS) ? logo : undefined);
async function pousser(a: Abo, titre: string, corps: string, url: string, tag: string, icone?: string) {
  const k = await lesCles();
  webpush.setVapidDetails('mailto:contact@impactestp.fr', k.publique, k.privee);
  try {
    await webpush.sendNotification(
      { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
      JSON.stringify({ titre: titre.slice(0, 120), corps: corps.slice(0, 240), url, tag, icone }),
      { TTL: 86400, urgency: 'normal' },
    );
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    // Téléphone désabonné ou abonnement expiré : on le retire.
    if (code === 404 || code === 410) await sb.from('notifs_abonnements').delete().eq('id', a.id);
    else console.error('push', code, String(e));
    return false;
  }
}
// Réglages des élèves (SQL 24). Pas de ligne, ou table absente : tout est activé.
type Sujet = 'assos' | 'entreprises' | 'offres' | 'rappels' | 'cours';
const coupes = async (ids: string[], sujet: Sujet) => {
  const non = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from('notifs_reglages').select('etudiant_id').in('etudiant_id', ids.slice(i, i + 200)).eq(sujet, false);
    if (error) return non;
    for (const r of data ?? []) non.add(r.etudiant_id);
  }
  return non;
};
const abosDe = async (ids: string[], sujet?: Sujet) => {
  ids = [...new Set(ids)];
  if (sujet && ids.length) { const non = await coupes(ids, sujet); ids = ids.filter((x) => !non.has(x)); }
  if (!ids.length) return [] as Abo[];
  const tous: Abo[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from('notifs_abonnements').select('id, etudiant_id, endpoint, p256dh, auth, langue').in('etudiant_id', ids.slice(i, i + 200));
    tous.push(...((data ?? []) as Abo[]));
  }
  return tous;
};

// Agenda, assos, cours et évènements : seulement les élèves ESTP vérifiés (SQL 31, fonction eleves_parmi).
const eleves = async (ids: string[]) => {
  ids = [...new Set(ids.filter(Boolean))];
  if (!ids.length) return [] as string[];
  const ok = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const { data, error } = await sb.rpc('eleves_parmi', { p_ids: ids.slice(i, i + 500) });
    if (error) return [] as string[];
    for (const x of (data ?? []) as unknown[]) ok.add(typeof x === 'string' ? x : String(Object.values(x as Record<string, unknown>)[0]));
  }
  return ids.filter((x) => ok.has(x));
};

// Nom affiché d'une entreprise (flux du site), et adresse de sa fiche.
let noms: Record<string, string> | null = null;
const nomEntreprise = async (slug: string) => {
  if (!noms) {
    try { const r = await fetch(`${SITE}/entreprises.json`, { headers: { 'Cache-Control': 'no-cache' } }); noms = r.ok ? await r.json() : {}; } catch (_) { noms = {}; }
  }
  return noms?.[slug] || slug.split('-').map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(' ');
};
const fiche = (l: string, slug: string) => `${SITE}${prefixe(l)}/entreprises/${encodeURIComponent(slug)}/`;
const suiveurs = async (slug: string) => {
  const { data } = await sb.from('entreprises_abonnes').select('etudiant_id').eq('entreprise_id', slug);
  return (data ?? []).map((r) => r.etudiant_id as string);
};
const quandFr = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

// Date du jour à Paris, décalée de n jours (AAAA-MM-JJ).
const jourParis = (n = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + n * 86400000));
const heureParis = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
// Minuit pile : l'asso n'a pas encore donné l'heure, on ne l'affiche pas.
const heureEvt = (iso: string) => { const h = heureParis(iso); return h === '00:00' ? '' : h; };

// ---------- Modes ----------
async function test(etudiant: string) {
  const abos = await abosDe([etudiant]);
  let n = 0;
  for (const a of abos) {
    const t = tx(a.langue);
    if (await pousser(a, t.test_t, t.test_c, `${SITE}${prefixe(a.langue)}/mon-profil/`, 'test')) n++;
  }
  return n;
}

// Assos partenaires qui ont accepté (SQL 56 ; table absente : aucune).
const partenairesDe = async (evt: string) => {
  const { data } = await sb.from('assos_evenements_partenaires').select('asso_id').eq('evenement_id', evt).eq('statut', 'accepte');
  return (data ?? []).map((r) => r.asso_id as string);
};
// Évènement ouvert : les abonnés de l'asso et de ses partenaires. Réservé aux membres (SQL 28) : les membres validés et l'équipe seulement.
async function destinatairesAsso(e: { id: string; asso_id: string; visibilite?: string }, assos?: string[]) {
  const ids = assos ?? [e.asso_id, ...(await partenairesDe(e.id))];
  if (e.visibilite === 'membres') {
    const { data: m1 } = await sb.from('assos_adherents').select('etudiant_id').in('asso_id', ids).eq('statut', 'valide');
    const { data: m2 } = await sb.from('assos_membres').select('membre_id').in('asso_id', ids);
    return unSeul([...(m1 ?? []).map((r) => ({ etudiant_id: r.etudiant_id })), ...(m2 ?? []).map((r) => ({ etudiant_id: r.membre_id }))]);
  }
  const { data } = await sb.from('assos_abonnes').select('etudiant_id').in('asso_id', ids);
  return unSeul(data ?? []);
}
// Un élève abonné à deux assos du même évènement ne compte qu'une fois.
const unSeul = (l: { etudiant_id: string }[]) => [...new Set(l.map((r) => r.etudiant_id))].map((etudiant_id) => ({ etudiant_id }));

async function assoEvt(id: string) {
  const { data: e } = await sb.from('assos_evenements').select('*').eq('id', id).maybeSingle();
  if (!e || e.statut !== 'publie') return 'rien';
  const { data: a } = await sb.from('assos').select('nom, logo').eq('id', e.asso_id).maybeSingle();
  const ab = await destinatairesAsso(e);
  const quand = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(e.debut));
  let n = 0;
  for (const x of await abosDe(await eleves(ab.map((r) => r.etudiant_id)), 'assos')) {
    if (!(await reserver(`asso_evt:${e.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.nouvel_asso.replace('%a', a?.nom ?? ''), `${e.titre} · ${quand}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/mon-profil/`, `asso-${e.id}`, iconeAsso(a?.logo))) n++;
  }
  return `${n} notif(s)`;
}

// Évènement inter-assos (SQL 56). « id » = évènement:asso partenaire.
// Invitation : le bureau de l'asso invitée. Accord : le bureau qui organise, puis les abonnés du partenaire pas encore prévenus.
async function partenaire(mode: string, id: string) {
  const [evt, invitee] = id.split(':');
  if (!/^[0-9a-f-]{36}$/.test(evt ?? '') || !/^[a-z0-9-]{1,60}$/.test(invitee ?? '')) return 'rien';
  const { data: e } = await sb.from('assos_evenements').select('*').eq('id', evt).maybeSingle();
  const { data: p } = await sb.from('assos_evenements_partenaires').select('statut').eq('evenement_id', evt).eq('asso_id', invitee).maybeSingle();
  if (!e || e.statut !== 'publie' || p?.statut !== (mode === 'partenaire_ok' ? 'accepte' : 'invite')) return 'rien';
  const { data: l } = await sb.from('assos').select('id, nom, logo').in('id', [e.asso_id, invitee]);
  const orga = (l ?? []).find((a) => a.id === e.asso_id), avec = (l ?? []).find((a) => a.id === invitee);
  const bureau = async (asso: string) => {
    const { data } = await sb.from('assos_membres').select('membre_id').eq('asso_id', asso);
    return (data ?? []).map((r) => r.membre_id as string);
  };
  const detail = `${e.titre} · ${quandFr(e.debut)}`;
  let n = 0;
  const [equipe, qui] = mode === 'partenaire_ok' ? [await bureau(e.asso_id), avec] : [await bureau(invitee), orga];
  for (const x of await abosDe(await eleves(equipe))) {
    if (!(await reserver(`${mode}:${evt}:${invitee}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, (mode === 'partenaire_ok' ? t.part_ok : t.part_invite).replace('%a', qui?.nom ?? ''), detail, `${SITE}${prefixe(x.langue)}/assos/gerer/`, `partenaire-${evt}`, iconeAsso(qui?.logo))) n++;
  }
  if (mode !== 'partenaire_ok') return `${n} notif(s)`;
  // Déjà abonnés à l'asso qui organise : prévenus à la publication, on ne les dérange pas deux fois.
  const deja = new Set((await destinatairesAsso(e, [e.asso_id])).map((r) => r.etudiant_id));
  const nouveaux = (await destinatairesAsso(e, [invitee])).map((r) => r.etudiant_id).filter((x) => !deja.has(x));
  for (const x of await abosDe(await eleves(nouveaux), 'assos')) {
    if (!(await reserver(`asso_evt:${e.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.nouvel_asso.replace('%a', `${orga?.nom ?? ''} × ${avec?.nom ?? ''}`), `${detail}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/evenements/`, `asso-${e.id}`, iconeAsso(avec?.logo))) n++;
  }
  return `${n} notif(s)`;
}

// « On recrute » (SQL 47) : les abonnés de l'asso, une seule fois par mois même si la case est recochée.
async function assoRecrute(id: string) {
  const { data: a } = await sb.from('assos').select('id, nom, logo, recrute, recrute_texte, active').eq('id', id).maybeSingle();
  if (!a || !a.recrute || !a.active) return 'rien';
  const mois = jourParis().slice(0, 7);
  const { data: ab } = await sb.from('assos_abonnes').select('etudiant_id').eq('asso_id', a.id);
  let n = 0;
  for (const x of await abosDe(await eleves((ab ?? []).map((r) => r.etudiant_id as string)), 'assos')) {
    if (!(await reserver(`asso_recrute:${a.id}:${mois}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.recrute.replace('%a', a.nom ?? ''), String(a.recrute_texte || ''), `${SITE}${prefixe(x.langue)}/assos/fiche/?id=${encodeURIComponent(a.id)}`, `recrute-${a.id}`, iconeAsso(a.logo))) n++;
  }
  return `${n} notif(s)`;
}

// Évènement annulé (SQL 29) : mêmes destinataires que l'annonce, plus les élèves qui avaient un billet.
async function assoAnnule(id: string) {
  const { data: e } = await sb.from('assos_evenements').select('*').eq('id', id).maybeSingle();
  if (!e || e.statut !== 'annule') return 'rien';
  const { data: a } = await sb.from('assos').select('nom, logo').eq('id', e.asso_id).maybeSingle();
  const { data: b } = await sb.from('assos_billets').select('etudiant_id').eq('evenement_id', e.id);
  const ids = [...(await destinatairesAsso(e)).map((r) => r.etudiant_id), ...(b ?? []).map((r) => r.etudiant_id as string)];
  let n = 0;
  for (const x of await abosDe(await eleves(ids), 'assos')) {
    if (!(await reserver(`asso_annule:${e.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.annule.replace('%a', a?.nom ?? ''), `${e.titre} · ${quandFr(e.debut)}`, `${SITE}${prefixe(x.langue)}/mon-profil/`, `asso-${e.id}`, iconeAsso(a?.logo))) n++;
  }
  return `${n} notif(s)`;
}

async function entEvt(id: string) {
  const { data: e } = await sb.from('entreprises_evenements').select('id, entreprise_id, titre, debut, lieu, statut').eq('id', id).maybeSingle();
  if (!e || e.statut !== 'publie') return 'rien';
  const nom = await nomEntreprise(e.entreprise_id);
  let n = 0;
  for (const x of await abosDe(await eleves(await suiveurs(e.entreprise_id)), 'entreprises')) {
    if (!(await reserver(`ent_evt:${e.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.nouvel_asso.replace('%a', nom), `${e.titre} · ${quandFr(e.debut)}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/evenements/`, `ent-${e.id}`)) n++;
  }
  return `${n} notif(s)`;
}

async function entActu(id: string) {
  const { data: nv } = await sb.from('entreprises_nouveautes').select('id, entreprise_id, type').eq('id', id).maybeSingle();
  if (!nv) return 'introuvable';
  const { data: enc } = await sb.from('entreprises_encarts').select('titre, texte, masque').eq('entreprise_id', nv.entreprise_id).eq('type', nv.type).maybeSingle();
  if (!enc || enc.masque || !enc.texte) return 'rien';
  const nom = await nomEntreprise(nv.entreprise_id);
  const jour = jourParis();
  let n = 0;
  for (const x of await abosDe(await suiveurs(nv.entreprise_id), 'entreprises')) {
    // Au plus une par entreprise et par jour pour chaque téléphone.
    if (!(await reserver(`ent_actu:${nv.entreprise_id}:${jour}:${x.id}`))) continue;
    const t = tx(x.langue);
    const titre = (nv.type === 'recrutement' ? t.recrute : t.actu_ent).replace('%a', nom);
    if (await pousser(x, titre, enc.titre || enc.texte, fiche(x.langue, nv.entreprise_id), `actu-${nv.entreprise_id}`)) n++;
  }
  return `${n} notif(s)`;
}

type EvtSite = { id: string; debut: string; titre: Record<string, string>; ville: string };
async function rappels() {
  const demain = jourParis(1);
  let n = 0;
  // Évènements Impact (« J'y vais »)
  try {
    const r = await fetch(`${SITE}/evenements.json`, { headers: { 'Cache-Control': 'no-cache' } });
    const evts: EvtSite[] = r.ok ? await r.json() : [];
    for (const e of evts.filter((x) => x.debut === demain)) {
      const { data: ins } = await sb.from('evenements_participants').select('etudiant_id').eq('evenement_id', e.id);
      for (const x of await abosDe((ins ?? []).map((r) => r.etudiant_id), 'rappels')) {
        if (!(await reserver(`rappel:${e.id}:${x.id}`))) continue;
        const t = tx(x.langue);
        if (await pousser(x, t.demain.replace('%e', e.titre[x.langue] || e.titre.fr), e.ville || '', `${SITE}${prefixe(x.langue)}/evenements/#evt-${e.id}`, `evt-${e.id}`)) n++;
      }
    }
  } catch (_) { /* site indisponible : on passe */ }
  // Évènements des assos suivies
  const { data: ae } = await sb.from('assos_evenements').select('*').eq('statut', 'publie')
    .gte('debut', new Date(Date.now()).toISOString()).lt('debut', new Date(Date.now() + 3 * 86400000).toISOString());
  const jourDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(iso));
  for (const e of (ae ?? []).filter((x) => jourDe(x.debut) === demain)) {
    const { data: a } = await sb.from('assos').select('nom, logo').eq('id', e.asso_id).maybeSingle();
    // Les abonnés de l'asso, et tous les inscrits (billet) même s'ils ne suivent pas l'asso (SQL 45).
    const ab = await destinatairesAsso(e);
    const { data: bi } = await sb.from('assos_billets').select('etudiant_id').eq('evenement_id', e.id).limit(5000);
    const avecBillet = new Set((bi ?? []).map((r) => r.etudiant_id as string));
    const ids = [...ab.map((r) => r.etudiant_id as string), ...avecBillet];
    for (const x of await abosDe(await eleves(ids), 'rappels')) {
      if (!(await reserver(`rappel_asso:${e.id}:${x.id}`))) continue;
      const t = tx(x.langue);
      // Avec un billet : la notif ouvre directement le QR code (Timo 22 déc) ; sinon la page de l'asso.
      const url = avecBillet.has(x.etudiant_id)
        ? `${SITE}${prefixe(x.langue)}/mon-profil/?billet=${encodeURIComponent(e.id)}`
        : `${SITE}${prefixe(x.langue)}/assos/fiche/?id=${encodeURIComponent(e.asso_id)}`;
      const corps = [heureEvt(e.debut), e.lieu, avecBillet.has(x.etudiant_id) ? t.qr : ''].filter(Boolean).join(' · ');
      if (await pousser(x, t.demain_asso.replace('%a', a?.nom ?? '').replace('%e', e.titre), corps, url, `asso-${e.id}`, iconeAsso(a?.logo))) n++;
    }
  }
  // Évènements des entreprises suivies (SQL 24 ; table absente : rien)
  const { data: ee } = await sb.from('entreprises_evenements').select('id, entreprise_id, titre, debut, lieu').eq('statut', 'publie')
    .gte('debut', new Date(Date.now()).toISOString()).lt('debut', new Date(Date.now() + 3 * 86400000).toISOString());
  for (const e of (ee ?? []).filter((x) => jourDe(x.debut) === demain)) {
    const nom = await nomEntreprise(e.entreprise_id);
    for (const x of await abosDe(await eleves(await suiveurs(e.entreprise_id)), 'rappels')) {
      if (!(await reserver(`rappel_ent:${e.id}:${x.id}`))) continue;
      const t = tx(x.langue);
      if (await pousser(x, t.demain_asso.replace('%a', nom).replace('%e', e.titre), `${heureParis(e.debut)}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/evenements/`, `ent-${e.id}`)) n++;
    }
  }
  return n;
}

// ---------- Cours MyESTP (SQL 30) ----------
// Même lecture du calendrier que la fonction « agenda » (lien privé de l'élève, table agendas_eleves).
const HOTES_ICS = ['connecteur.alcuin.com'];
const decalageParis = (utc: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utc;
};
const parisVersUtc = (y: number, mo: number, d: number, h: number, mi: number, s: number) => {
  const naif = Date.UTC(y, mo - 1, d, h, mi, s);
  let t = naif - decalageParis(naif);
  t = naif - decalageParis(t);
  return t;
};
const lireDateIcs = (v: string): { t: number; journee: boolean } | null => {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v.trim());
  if (!m) return null;
  if (!m[4]) return { t: parisVersUtc(+m[1], +m[2], +m[3], 0, 0, 0), journee: true };
  if (m[7]) return { t: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)), journee: false };
  return { t: parisVersUtc(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)), journee: false };
};
const texteIcs = (v: string) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
type Cours = { d: string; f: string; t: string; l: string };
const jourDeIso = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(t));
// Cours (hors journées entières et cours annulés) rangés par jour de Paris, entre deux dates AAAA-MM-JJ incluses.
const coursParJour = (ics: string, de: string, a: string) => {
  const parJour: Record<string, Cours[]> = {};
  const lignes = ics.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  let cur: Record<string, string> | null = null;
  for (const l of lignes) {
    if (l === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (l === 'END:VEVENT') {
      if (cur && cur.DTSTART && (cur.STATUS || '').toUpperCase() !== 'CANCELLED') {
        const d = lireDateIcs(cur.DTSTART), f = cur.DTEND ? lireDateIcs(cur.DTEND) : null;
        if (d && !d.journee) {
          const j = jourDeIso(d.t);
          if (j >= de && j <= a) {
            const fin = f ? f.t : d.t + 3600000;
            (parJour[j] ??= []).push({ d: heureParis(new Date(d.t).toISOString()), f: heureParis(new Date(fin).toISOString()), t: texteIcs(cur.SUMMARY || '').slice(0, 120), l: texteIcs(cur.LOCATION || '').slice(0, 80) });
          }
        }
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const i = l.indexOf(':');
    if (i < 0) continue;
    const cle = l.slice(0, i).split(';')[0].toUpperCase();
    if (['DTSTART', 'DTEND', 'SUMMARY', 'LOCATION', 'STATUS'].includes(cle)) cur[cle] = l.slice(i + 1);
  }
  for (const k of Object.keys(parJour)) parJour[k].sort((x, y) => x.d.localeCompare(y.d) || x.t.localeCompare(y.t));
  return parJour;
};
const lireIcs = async (lien: string) => {
  let url: URL;
  try { url = new URL(lien); } catch (_) { return null; }
  if (url.protocol !== 'https:' || !HOTES_ICS.includes(url.hostname)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow', headers: { Accept: 'text/calendar' } });
    if (!r.ok || !HOTES_ICS.includes(new URL(r.url).hostname)) return null;
    const ics = (await r.text()).slice(0, 5_000_000);
    return ics.includes('BEGIN:VCALENDAR') ? ics : null;
  } catch (_) { return null; }
};
// Ce qui a changé dans une journée, en une ligne : « Maths 08:30 → 10:15 · Physique 14:00 annulé · nouveau : Anglais 16:00 ».
const resumeChangement = (avant: Cours[], apres: Cours[], t: Record<string, string>) => {
  const parts: string[] = [];
  const reste = [...apres];
  const ailleurs: Cours[] = [];
  for (const x of avant) {
    const i = reste.findIndex((y) => y.t === x.t && y.d === x.d && y.f === x.f && y.l === x.l);
    if (i >= 0) reste.splice(i, 1); else ailleurs.push(x);
  }
  for (const x of ailleurs) {
    const j = reste.findIndex((y) => y.t === x.t);
    if (j < 0) { parts.push(`${x.t} ${x.d} ${t.annule_c}`); continue; }
    const y = reste.splice(j, 1)[0];
    if (y.d !== x.d || y.f !== x.f) parts.push(`${x.t} ${x.d} → ${y.d}`);
    if (y.l !== x.l && y.l) parts.push(`${x.t} : ${t.salle.replace('%s', y.l)}`);
  }
  for (const y of reste) parts.push(`${t.ajoute_c} : ${y.t} ${y.d}`);
  return parts.join(' · ');
};
const jourLong = (jour: string, l: string) => {
  const [y, m, d] = jour.split('-').map(Number);
  try { return new Intl.DateTimeFormat(l, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(Date.UTC(y, m - 1, d, 12))); } catch (_) { return jour; }
};
// Évènements du lendemain à glisser dans la notification des cours (Timo, 23 déc. 2026 : une notification utile, pas trois).
// Les élèves qui ont un billet gardent leur rappel à part : il ouvre le QR code. « cle » : la même réservation que rappels(), pour ne rien envoyer deux fois.
type EvtDemain = { cle: string; texte: string; h: string };
async function evtsDemain() {
  const demain = jourParis(1);
  const par: Record<string, EvtDemain[]> = {};
  const ajouter = async (ids: string[], x: EvtDemain) => {
    const ok = await eleves(ids);
    const non = await coupes(ok, 'rappels');
    for (const id of ok) if (!non.has(id)) (par[id] ??= []).push(x);
  };
  const bornes = [new Date().toISOString(), new Date(Date.now() + 3 * 86400000).toISOString()];
  const jourDe = (iso: string) => jourDeIso(new Date(iso).getTime());
  const { data: ae } = await sb.from('assos_evenements').select('*').eq('statut', 'publie').gte('debut', bornes[0]).lt('debut', bornes[1]);
  for (const e of (ae ?? []).filter((x) => jourDe(x.debut) === demain)) {
    const { data: bi } = await sb.from('assos_billets').select('etudiant_id').eq('evenement_id', e.id).limit(5000);
    const avecBillet = new Set((bi ?? []).map((r) => r.etudiant_id as string));
    const h = heureEvt(e.debut);
    await ajouter((await destinatairesAsso(e)).map((r) => r.etudiant_id as string).filter((x) => !avecBillet.has(x)), { cle: `rappel_asso:${e.id}`, texte: `${h} ${e.titre}`.trim(), h });
  }
  const { data: ee } = await sb.from('entreprises_evenements').select('id, entreprise_id, titre, debut').eq('statut', 'publie').gte('debut', bornes[0]).lt('debut', bornes[1]);
  for (const e of (ee ?? []).filter((x) => jourDe(x.debut) === demain)) {
    const h = heureParis(e.debut);
    await ajouter(await suiveurs(e.entreprise_id), { cle: `rappel_ent:${e.id}`, texte: `${h} ${e.titre}`, h });
  }
  for (const l of Object.values(par)) l.sort((x, y) => x.h.localeCompare(y.h));
  return par;
}
async function coursEleve(etu: string, lien: string, abos: Abo[], evts: EvtDemain[]) {
  const ics = await lireIcs(lien);
  if (!ics) return 0;
  const j1 = jourParis(1), j2 = jourParis(2), j14 = jourParis(14);
  const parJour = coursParJour(ics, j1, j14);
  let n = 0;
  // 1. La veille : premier cours, salle, nombre de cours, et les évènements du lendemain dans la même notification.
  const jour1 = parJour[j1] ?? [];
  const premier = jour1[0];
  if (premier && (await reserver(`cours_veille:${etu}:${j1}`))) {
    for (const a of abos) {
      const t = tx(a.langue);
      const salle = premier.l.replace(/^CA-/i, '');
      const corps = [salle ? t.salle.replace('%s', salle) : '', jour1.length > 1 ? t.cours_n.replace('%n', String(jour1.length)) : '', ...evts.slice(0, 2).map((x) => x.texte)].filter(Boolean).join(' · ');
      if (!(await pousser(a, t.cours_t.replace('%h', premier.d).replace('%c', premier.t), corps, `${SITE}${prefixe(a.langue)}/evenements/`, 'cours-veille'))) continue;
      n++;
      // Déjà annoncés ici : rappels() ne les renvoie pas sur ce téléphone.
      for (const x of evts.slice(0, 2)) await reserver(`${x.cle}:${a.id}`);
    }
  }
  // 2. Changements : chaque jour garde l'emploi du temps que l'élève connaît (cours_reference).
  //    Un changement est annoncé quand le jour est dans 2 jours ou moins, puis la référence est mise à jour.
  //    Calendrier vide sur 2 semaines (vacances, panne de l'école) : on ne compare rien.
  if (!Object.keys(parJour).length) return n;
  const { data: refs, error } = await sb.from('cours_reference').select('jour, cours').eq('etudiant_id', etu).gte('jour', j1);
  if (error) return n; // SQL 30 pas encore collé
  const connu: Record<string, Cours[]> = {};
  for (const r of refs ?? []) connu[r.jour] = r.cours as Cours[];
  const aEcrire: { etudiant_id: string; jour: string; cours: Cours[]; maj: string }[] = [];
  for (let k = 1; k <= 14; k++) {
    const jour = jourParis(k);
    const maintenant = parJour[jour] ?? [];
    const avant = connu[jour];
    if (!avant) { aEcrire.push({ etudiant_id: etu, jour, cours: maintenant, maj: new Date().toISOString() }); continue; }
    if (jour > j2 || JSON.stringify(avant) === JSON.stringify(maintenant)) continue;
    aEcrire.push({ etudiant_id: etu, jour, cours: maintenant, maj: new Date().toISOString() });
    if (!(await reserver(`cours_change:${etu}:${jour}:${JSON.stringify(maintenant).length}:${maintenant.map((c) => c.d + c.l).join('')}`.slice(0, 200)))) continue;
    for (const a of abos) {
      const t = tx(a.langue);
      const resume = resumeChangement(avant, maintenant, t);
      if (!resume) continue;
      if (await pousser(a, t.change_t.replace('%j', jourLong(jour, a.langue)), resume, `${SITE}${prefixe(a.langue)}/evenements/`, `cours-${jour}`)) n++;
    }
  }
  if (aEcrire.length) await sb.from('cours_reference').upsert(aEcrire, { onConflict: 'etudiant_id,jour' });
  await sb.from('cours_reference').delete().eq('etudiant_id', etu).lt('jour', j1);
  return n;
}
async function cours() {
  const { data: liens } = await sb.from('agendas_eleves').select('etudiant_id, url');
  if (!liens?.length) return 0;
  const abos = await abosDe(await eleves(liens.map((l) => l.etudiant_id)), 'cours');
  const parEleve: Record<string, Abo[]> = {};
  for (const a of abos) (parEleve[a.etudiant_id] ??= []).push(a);
  const file = liens.filter((l) => parEleve[l.etudiant_id]);
  if (!file.length) return 0;
  const evts = await evtsDemain();
  let n = 0;
  // Quatre calendriers à la fois, pour ne pas surcharger le serveur de l'école.
  const travail = async () => {
    for (let x = file.shift(); x; x = file.shift()) {
      try { n += await coursEleve(x.etudiant_id, x.url, parEleve[x.etudiant_id], evts[x.etudiant_id] ?? []); } catch (e) { console.error('cours', String(e).slice(0, 160)); }
    }
  };
  await Promise.all([travail(), travail(), travail(), travail()]);
  return n;
}

type Offre = { id: string; cle: string; entreprise: string; entreprise_id?: string; titre: Record<string, string> };
const CLES: Record<string, string> = { Stage: 'stage', 'Stage 1A': 'stage', 'Stage 2A': 'stage', TFE: 'stage', Alternance: 'alternance', 'Premier emploi': 'emploi' };
async function offres() {
  let liste: Offre[] = [];
  try {
    const r = await fetch(`${SITE}/offres.json`, { headers: { 'Cache-Control': 'no-cache' } });
    if (r.ok) liste = await r.json();
  } catch (_) { /* rien */ }
  const { data: api } = await sb.from('offres_api').select('id, entreprise, entreprise_id, titre, type').eq('statut', 'publiee');
  for (const o of api ?? []) liste.push({ id: `offre-api-${o.id}`, cle: o.type === 'alternance' ? 'alternance' : o.type === 'stage' ? 'stage' : 'emploi', entreprise: o.entreprise || o.entreprise_id, entreprise_id: o.entreprise_id, titre: { fr: o.titre } });
  if (!liste.length) return 0;
  const { data: connues } = await sb.from('notifs_offres_connues').select('id');
  const deja = new Set((connues ?? []).map((o) => o.id));
  const nouvelles = liste.filter((o) => !deja.has(o.id));
  if (nouvelles.length) await sb.from('notifs_offres_connues').upsert(nouvelles.map((o) => ({ id: o.id })), { ignoreDuplicates: true });
  // Premier passage : on enregistre les offres existantes sans rien envoyer.
  if (!deja.size || !nouvelles.length) return 0;
  const { data: tous } = await sb.from('notifs_abonnements').select('id, etudiant_id, endpoint, p256dh, auth, langue');
  const parEleve: Record<string, Abo[]> = {};
  for (const a of (tous ?? []) as Abo[]) (parEleve[a.etudiant_id] ??= []).push(a);
  const ids = Object.keys(parEleve);
  const { data: eleves } = ids.length ? await sb.from('etudiants').select('id, recherche').in('id', ids) : { data: [] };
  const recherche: Record<string, string[]> = {};
  for (const e of eleves ?? []) recherche[e.id] = (e.recherche ?? []).map((x: string) => CLES[x]).filter(Boolean);
  // Entreprises suivies par chaque élève : leurs offres arrivent même hors de sa recherche.
  const suivies: Record<string, Set<string>> = {};
  const parEnt = [...new Set(nouvelles.map((o) => o.entreprise_id).filter(Boolean))] as string[];
  if (parEnt.length) {
    const { data: abs } = await sb.from('entreprises_abonnes').select('etudiant_id, entreprise_id').in('entreprise_id', parEnt);
    for (const r of abs ?? []) (suivies[r.etudiant_id] ??= new Set()).add(r.entreprise_id);
  }
  const sansOffres = await coupes(ids, 'offres');
  const sansEnt = await coupes(ids, 'entreprises');
  const jour = jourParis();
  let n = 0;
  for (const id of ids) {
    const veut = recherche[id] ?? [];
    const miennes = sansEnt.has(id) ? new Set<string>() : (suivies[id] ?? new Set<string>());
    const suivi = (o: Offre) => !!o.entreprise_id && miennes.has(o.entreprise_id);
    const pour = nouvelles.filter((o) => suivi(o) || (!sansOffres.has(id) && (!veut.length || veut.includes(o.cle))));
    if (!pour.length || !(await reserver(`offres:${jour}:${id}`))) continue;
    // Les offres des entreprises suivies d'abord.
    pour.sort((a, b) => Number(suivi(b)) - Number(suivi(a)));
    for (const a of parEleve[id]) {
      const t = tx(a.langue);
      const apercu = pour.slice(0, 2).map((o) => `${o.entreprise} : ${o.titre[a.langue] || o.titre.fr}`).join(' · ');
      const titre = pour.length === 1 && suivi(pour[0]) ? t.recrute.replace('%a', pour[0].entreprise) : t.offres_t.replace('%n', String(pour.length));
      if (await pousser(a, titre, apercu, `${SITE}${prefixe(a.langue)}/stages/`, 'offres')) n++;
    }
  }
  return n;
}

// Liste d'attente (SQL 43) : l'élève a reçu le billet d'une place libérée.
async function attente(id: string) {
  const { data: b } = await sb.from('assos_billets').select('id, etudiant_id, evenement_id').eq('id', id).maybeSingle();
  if (!b) return 'rien';
  const { data: e } = await sb.from('assos_evenements').select('id, asso_id, titre').eq('id', b.evenement_id).maybeSingle();
  if (!e) return 'rien';
  const { data: a } = await sb.from('assos').select('nom, logo').eq('id', e.asso_id).maybeSingle();
  let n = 0;
  for (const x of await abosDe(await eleves([b.etudiant_id]))) {
    if (!(await reserver(`attente:${b.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.place_t, t.place_c.replace('%e', e.titre), `${SITE}${prefixe(x.langue)}/mon-profil/`, `asso-${e.id}`, iconeAsso(a?.logo))) n++;
  }
  return `${n} notif(s)`;
}

// Inscriptions validées par le bureau (SQL 44) : l'élève apprend la décision.
async function decision(mode: 'accepte' | 'refus', id: string) {
  let etu = '', evt = '', cle = '';
  if (mode === 'accepte') {
    const { data: b } = await sb.from('assos_billets').select('id, etudiant_id, evenement_id').eq('id', id).maybeSingle();
    if (!b) return 'rien';
    etu = b.etudiant_id; evt = b.evenement_id; cle = `accepte:${b.id}`;
  } else {
    const m = /^([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(id);
    if (!m) return 'rien';
    evt = m[1]; etu = m[2]; cle = `refus:${evt}:${etu}`;
  }
  const { data: e } = await sb.from('assos_evenements').select('id, asso_id, titre').eq('id', evt).maybeSingle();
  if (!e) return 'rien';
  const { data: a } = await sb.from('assos').select('logo').eq('id', e.asso_id).maybeSingle();
  let n = 0;
  for (const x of await abosDe(await eleves([etu]))) {
    if (!(await reserver(`${cle}:${x.id}`))) continue;
    const t = tx(x.langue);
    const url = mode === 'accepte' ? `${SITE}${prefixe(x.langue)}/mon-profil/` : `${SITE}${prefixe(x.langue)}/assos/`;
    if (await pousser(x, t[`${mode}_t`], t[`${mode}_c`].replace('%e', e.titre), url, `asso-${e.id}`, iconeAsso(a?.logo))) n++;
  }
  return `${n} notif(s)`;
}

// Avis après l'évènement (SQL 45) : aux élèves qui avaient un billet, pour les évènements finis depuis moins de 24 h.
async function avis() {
  const maintenant = Date.now();
  const { data: l, error } = await sb.from('assos_evenements').select('id, asso_id, titre, sondage, fin').eq('statut', 'publie')
    .gt('fin', new Date(maintenant - 86400000).toISOString()).lte('fin', new Date(maintenant).toISOString()).limit(500);
  if (error || !l?.length) return 0;
  let n = 0;
  for (const e of l) {
    const { data: bi } = await sb.from('assos_billets').select('etudiant_id').eq('evenement_id', e.id).limit(5000);
    if (!bi?.length) continue;
    const { data: a } = await sb.from('assos').select('logo').eq('id', e.asso_id).maybeSingle();
    for (const x of await abosDe(await eleves(bi.map((r) => r.etudiant_id as string)), 'rappels')) {
      if (!(await reserver(`avis:${e.id}:${x.id}`))) continue;
      const t = tx(x.langue);
      if (await pousser(x, t.avis_t.replace('%e', e.titre), e.sondage || t.avis_c, `${SITE}${prefixe(x.langue)}/mon-profil/?avis=${encodeURIComponent(e.id)}`, `avis-${e.id}`, iconeAsso(a?.logo))) n++;
    }
  }
  return n;
}

// Tâches du bureau (SQL 43) : la veille de l'échéance, au responsable.
async function taches() {
  const demain = jourParis(1);
  const { data: l, error } = await sb.from('assos_taches').select('id, asso_id, titre, responsable, evenement_id').eq('echeance', demain).eq('fait', false).not('responsable', 'is', null).limit(2000);
  if (error || !l?.length) return 0;
  const noms: Record<string, string> = {};
  const { data: lesAssos } = await sb.from('assos').select('id, nom').in('id', [...new Set(l.map((x) => x.asso_id))]);
  for (const a of lesAssos ?? []) noms[a.id] = a.nom;
  const abos = await abosDe(await eleves(l.map((x) => x.responsable as string)), 'assos');
  let n = 0;
  for (const tache of l) {
    for (const x of abos.filter((a) => a.etudiant_id === tache.responsable)) {
      if (!(await reserver(`tache:${tache.id}:${demain}:${x.id}`))) continue;
      const t = tx(x.langue);
      if (await pousser(x, t.tache_t.replace('%t', tache.titre), t.tache_c.replace('%a', noms[tache.asso_id] ?? ''), `${SITE}${prefixe(x.langue)}/assos/gerer/`, `tache-${tache.id}`)) n++;
    }
  }
  return n;
}

// Réponse de l'école à une demande de salle (SQL 49) : notification à l'élève qui l'a faite.
async function salleReponse(id: string) {
  if (!/^\d{1,15}$/.test(id)) return 'rien';
  const { data: s } = await sb.from('assos_salles').select('id, asso_id, demandeur, objet, statut, salle, repondu_le').eq('id', Number(id)).maybeSingle();
  if (!s?.demandeur || !['accordee', 'refusee'].includes(s.statut)) return 'rien';
  const { data: a } = await sb.from('assos').select('logo').eq('id', s.asso_id).maybeSingle();
  let n = 0;
  for (const x of await abosDe(await eleves([s.demandeur]))) {
    if (!(await reserver(`salle:${s.id}:${s.statut}:${s.repondu_le}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, s.statut === 'accordee' ? t.salle_ok.replace('%s', s.salle) : t.salle_non, s.objet, `${SITE}${prefixe(x.langue)}/assos/gerer/`, `salle-${s.id}`, iconeAsso(a?.logo))) n++;
  }
  return `${n} notif(s)`;
}

// Rappel de profil (SQL 62) : une fois par élève, 2 jours après l'inscription. Rien avant le 2 janvier 2027 (Timo, 25 déc.).
const PROFIL: Record<Langue, [string, string]> = {
  fr: ['Ton profil en 30 secondes', 'École, année, ce que tu cherches : on te signale les offres qui te correspondent.'],
  en: ['Your profile in 30 seconds', 'School, year, what you are looking for: we tell you about the offers that suit you.'],
  it: ['Il tuo profilo in 30 secondi', 'Scuola, anno, cosa cerchi: ti segnaliamo le offerte adatte a te.'],
  de: ['Dein Profil in 30 Sekunden', 'Hochschule, Jahr, was du suchst: Wir melden dir die passenden Angebote.'],
};
async function profil() {
  if (Date.now() < Date.parse('2027-01-02T10:00:00Z')) return 'pas avant le 2 janvier';
  const { data, error } = await sb.rpc('profils_a_rappeler');
  if (error) throw error;
  const abos = await abosDe(((data ?? []) as { user_id: string }[]).map((x) => x.user_id), 'offres');
  let n = 0;
  for (const a of abos) {
    if (!(await reserver(`profil:${a.id}`))) continue;
    const [titre, texte] = PROFIL[(a.langue in PROFIL ? a.langue : 'fr') as Langue];
    if (await pousser(a, titre, texte, `${SITE}${prefixe(a.langue)}/mon-profil/?profil`, 'profil')) n++;
  }
  return `${n} notif(s)`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('', { headers: ENTETES });
  const url = new URL(req.url);
  try {
    if (req.method === 'GET' && url.searchParams.has('cle')) return repondre({ cle: (await lesCles()).publique });
    if (req.method !== 'POST') return repondre({ erreur: 'methode' }, 405);
    let corps: { mode?: string; id?: string } = {};
    try { corps = await req.json(); } catch (_) { /* vide */ }
    // Essai demandé par l'élève lui-même (session Supabase).
    if (corps.mode === 'test') {
      const jeton = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data } = await sb.auth.getUser(jeton);
      if (!data?.user) return repondre({ erreur: 'session' }, 401);
      return repondre({ ok: true, n: await test(data.user.id) });
    }
    const { data: bon } = await sb.rpc('jeton_mails');
    if (!bon || req.headers.get('x-impact-jeton') !== bon) return repondre({ erreur: 'non autorisé' }, 401);
    let r: unknown = 'mode inconnu';
    if (corps.mode === 'asso_evt' && corps.id) r = await assoEvt(String(corps.id));
    else if ((corps.mode === 'partenaire_invite' || corps.mode === 'partenaire_ok') && corps.id) r = await partenaire(corps.mode, String(corps.id));
    else if (corps.mode === 'asso_recrute' && corps.id) r = await assoRecrute(String(corps.id));
    else if (corps.mode === 'asso_annule' && corps.id) r = await assoAnnule(String(corps.id));
    else if (corps.mode === 'ent_evt' && corps.id) r = await entEvt(String(corps.id));
    else if (corps.mode === 'ent_actu' && corps.id) r = await entActu(String(corps.id));
    else if (corps.mode === 'salle' && corps.id) r = await salleReponse(String(corps.id));
    else if (corps.mode === 'attente' && corps.id) r = await attente(String(corps.id));
    else if ((corps.mode === 'accepte' || corps.mode === 'refus') && corps.id) r = await decision(corps.mode, String(corps.id));
    else if (corps.mode === 'quotidien') {
      // Les cours d'abord : ils annoncent aussi les évènements du lendemain, rappels() envoie ensuite ce qui reste.
      const c = await cours();
      r = { cours: c, rappels: await rappels(), avis: await avis(), offres: await offres(), taches: await taches() };
    }
    else if (corps.mode === 'profil') r = await profil();
    else if (corps.mode === 'cours') r = { cours: await cours() };
    return repondre({ ok: true, r });
  } catch (err) {
    console.error(err);
    return repondre({ ok: false }, 500);
  }
});
