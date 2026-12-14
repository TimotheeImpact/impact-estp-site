// Fonction Supabase « notifs » : notifications sur le téléphone des élèves (Web Push), voir supabase/19-notifications.sql.
//   GET  ?cle                       : clé publique VAPID (créée au premier appel, rangée dans notifs_cles)
//   POST {mode:"test"} + jeton élève : notification d'essai sur ses téléphones
//   POST {mode:"asso_evt", id}       : nouvel évènement d'une asso, à ses abonnés (déclencheur SQL)
//   POST {mode:"ent_evt", id}        : nouvel évènement d'une entreprise, à ses abonnés (SQL 24)
//   POST {mode:"ent_actu", id}       : actualité ou recrutement d'une entreprise suivie (SQL 24)
//   POST {mode:"quotidien"}          : rappels du lendemain + nouvelles offres (pg_cron, 18 h à Paris)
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
  fr: { test_t: 'Notifications activées', test_c: 'Tu recevras ici tes rappels d’évènements et les nouvelles offres.', demain: 'Demain : %e', demain_asso: 'Demain avec %a : %e', nouvel_asso: '%a : nouvel évènement', offres_t: '%n nouvelle(s) offre(s) pour toi', offres_c: '%o', actu_ent: 'Du nouveau chez %a', recrute: '%a recrute', annule: '%a : évènement annulé' },
  en: { test_t: 'Notifications on', test_c: 'You will get event reminders and new offers here.', demain: 'Tomorrow: %e', demain_asso: 'Tomorrow with %a: %e', nouvel_asso: '%a: new event', offres_t: '%n new offer(s) for you', offres_c: '%o', actu_ent: 'News from %a', recrute: '%a is hiring', annule: '%a: event cancelled' },
  it: { test_t: 'Notifiche attivate', test_c: 'Riceverai qui i promemoria degli eventi e le nuove offerte.', demain: 'Domani: %e', demain_asso: 'Domani con %a: %e', nouvel_asso: '%a: nuovo evento', offres_t: '%n nuova/e offerta/e per te', offres_c: '%o', actu_ent: 'Novità da %a', recrute: '%a assume', annule: '%a: evento annullato' },
  de: { test_t: 'Benachrichtigungen aktiv', test_c: 'Hier bekommst du Erinnerungen an Veranstaltungen und neue Angebote.', demain: 'Morgen: %e', demain_asso: 'Morgen mit %a: %e', nouvel_asso: '%a: neue Veranstaltung', offres_t: '%n neue(s) Angebot(e) für dich', offres_c: '%o', actu_ent: 'Neues von %a', recrute: '%a stellt ein', annule: '%a: Veranstaltung abgesagt' },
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
async function pousser(a: Abo, titre: string, corps: string, url: string, tag: string) {
  const k = await lesCles();
  webpush.setVapidDetails('mailto:contact@impactestp.fr', k.publique, k.privee);
  try {
    await webpush.sendNotification(
      { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
      JSON.stringify({ titre: titre.slice(0, 120), corps: corps.slice(0, 240), url, tag }),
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
type Sujet = 'assos' | 'entreprises' | 'offres' | 'rappels';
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

// Évènement ouvert : les abonnés de l'asso. Réservé aux membres (SQL 28) : les membres validés et l'équipe seulement.
async function destinatairesAsso(e: { asso_id: string; visibilite?: string }) {
  if (e.visibilite === 'membres') {
    const { data: m1 } = await sb.from('assos_adherents').select('etudiant_id').eq('asso_id', e.asso_id).eq('statut', 'valide');
    const { data: m2 } = await sb.from('assos_membres').select('membre_id').eq('asso_id', e.asso_id);
    return [...(m1 ?? []).map((r) => ({ etudiant_id: r.etudiant_id })), ...(m2 ?? []).map((r) => ({ etudiant_id: r.membre_id }))];
  }
  const { data } = await sb.from('assos_abonnes').select('etudiant_id').eq('asso_id', e.asso_id);
  return data ?? [];
}

async function assoEvt(id: string) {
  const { data: e } = await sb.from('assos_evenements').select('*').eq('id', id).maybeSingle();
  if (!e || e.statut !== 'publie') return 'rien';
  const { data: a } = await sb.from('assos').select('nom').eq('id', e.asso_id).maybeSingle();
  const ab = await destinatairesAsso(e);
  const quand = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(e.debut));
  let n = 0;
  for (const x of await abosDe([...new Set(ab.map((r) => r.etudiant_id))], 'assos')) {
    if (!(await reserver(`asso_evt:${e.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.nouvel_asso.replace('%a', a?.nom ?? ''), `${e.titre} · ${quand}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/mon-profil/`, `asso-${e.id}`)) n++;
  }
  return `${n} notif(s)`;
}

// Évènement annulé (SQL 29) : mêmes destinataires que l'annonce, plus les élèves qui avaient un billet.
async function assoAnnule(id: string) {
  const { data: e } = await sb.from('assos_evenements').select('*').eq('id', id).maybeSingle();
  if (!e || e.statut !== 'annule') return 'rien';
  const { data: a } = await sb.from('assos').select('nom').eq('id', e.asso_id).maybeSingle();
  const { data: b } = await sb.from('assos_billets').select('etudiant_id').eq('evenement_id', e.id);
  const ids = [...(await destinatairesAsso(e)).map((r) => r.etudiant_id), ...(b ?? []).map((r) => r.etudiant_id as string)];
  let n = 0;
  for (const x of await abosDe([...new Set(ids)], 'assos')) {
    if (!(await reserver(`asso_annule:${e.id}:${x.id}`))) continue;
    const t = tx(x.langue);
    if (await pousser(x, t.annule.replace('%a', a?.nom ?? ''), `${e.titre} · ${quandFr(e.debut)}`, `${SITE}${prefixe(x.langue)}/mon-profil/`, `asso-${e.id}`)) n++;
  }
  return `${n} notif(s)`;
}

async function entEvt(id: string) {
  const { data: e } = await sb.from('entreprises_evenements').select('id, entreprise_id, titre, debut, lieu, statut').eq('id', id).maybeSingle();
  if (!e || e.statut !== 'publie') return 'rien';
  const nom = await nomEntreprise(e.entreprise_id);
  let n = 0;
  for (const x of await abosDe(await suiveurs(e.entreprise_id), 'entreprises')) {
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
    const { data: a } = await sb.from('assos').select('nom').eq('id', e.asso_id).maybeSingle();
    const ab = await destinatairesAsso(e);
    for (const x of await abosDe([...new Set(ab.map((r) => r.etudiant_id))], 'rappels')) {
      if (!(await reserver(`rappel_asso:${e.id}:${x.id}`))) continue;
      const t = tx(x.langue);
      if (await pousser(x, t.demain_asso.replace('%a', a?.nom ?? '').replace('%e', e.titre), `${heureParis(e.debut)}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/mon-profil/`, `asso-${e.id}`)) n++;
    }
  }
  // Évènements des entreprises suivies (SQL 24 ; table absente : rien)
  const { data: ee } = await sb.from('entreprises_evenements').select('id, entreprise_id, titre, debut, lieu').eq('statut', 'publie')
    .gte('debut', new Date(Date.now()).toISOString()).lt('debut', new Date(Date.now() + 3 * 86400000).toISOString());
  for (const e of (ee ?? []).filter((x) => jourDe(x.debut) === demain)) {
    const nom = await nomEntreprise(e.entreprise_id);
    for (const x of await abosDe(await suiveurs(e.entreprise_id), 'rappels')) {
      if (!(await reserver(`rappel_ent:${e.id}:${x.id}`))) continue;
      const t = tx(x.langue);
      if (await pousser(x, t.demain_asso.replace('%a', nom).replace('%e', e.titre), `${heureParis(e.debut)}${e.lieu ? ' · ' + e.lieu : ''}`, `${SITE}${prefixe(x.langue)}/evenements/`, `ent-${e.id}`)) n++;
    }
  }
  return n;
}

type Offre = { id: string; cle: string; entreprise: string; entreprise_id?: string; titre: Record<string, string> };
const CLES: Record<string, string> = { Stage: 'stage', Alternance: 'alternance', 'Premier emploi': 'emploi' };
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
    else if (corps.mode === 'asso_annule' && corps.id) r = await assoAnnule(String(corps.id));
    else if (corps.mode === 'ent_evt' && corps.id) r = await entEvt(String(corps.id));
    else if (corps.mode === 'ent_actu' && corps.id) r = await entActu(String(corps.id));
    else if (corps.mode === 'quotidien') r = { rappels: await rappels(), offres: await offres() };
    return repondre({ ok: true, r });
  } catch (err) {
    console.error(err);
    return repondre({ ok: false }, 500);
  }
});
