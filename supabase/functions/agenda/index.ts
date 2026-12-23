// Fonction Supabase « agenda » : l'emploi du temps MyESTP de l'élève connecté, pour « Mon agenda » (Mon profil).
// L'élève a collé son lien de calendrier (table agendas_eleves, supabase/15-agenda-eleves.sql).
// Avec ?source=perso : son calendrier personnel (Google, Outlook, iCloud ; table agendas_perso, supabase/34-agenda-perso.sql).
// La fonction lit ce lien avec les droits de l'élève (il ne voit que le sien), télécharge le calendrier
// côté serveur (le navigateur ne peut pas le faire lui-même) et renvoie les cours du lundi de cette semaine à 20 semaines plus tard (tout le semestre).
// Réglage dans Supabase : Edge Functions > agenda > « Verify JWT » laissé COCHÉ (seul un élève connecté peut l'appeler).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// Seuls ces serveurs de calendrier sont acceptés (sécurité : la fonction ne va jamais chercher ailleurs).
const HOTES = ['connecteur.alcuin.com'];
// Calendrier perso (Timo, 17 déc.) : liens secrets iCal de Google Agenda, Outlook et iCloud seulement.
const HOTES_PERSO = ['calendar.google.com', 'outlook.office365.com', 'outlook.office.com', 'outlook.live.com'];
const hotePerso = (h: string) => HOTES_PERSO.includes(h) || /^[a-z0-9-]+\.icloud\.com$/.test(h);
// Compte de démonstration (App Store, supabase/53-compte-demonstration.sql) : faux emploi du temps, rien n'est téléchargé.
const LIEN_DEMO = 'https://demo.impactestp.fr/emploi-du-temps.ics';
const JOURS = 7 * 20;
const ORIGINES = ['https://impactestp.fr', 'https://www.impactestp.fr'];

const entetes = (origine: string | null) => ({
  'Access-Control-Allow-Origin': origine && (ORIGINES.includes(origine) || origine.startsWith('http://localhost')) ? origine : ORIGINES[0],
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Vary': 'Origin',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, max-age=300',
});

// Heure de Paris → instant UTC (gère l'heure d'été).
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

type Evt = { debut: string; fin: string; titre: string; lieu: string; journee: boolean };

const lireDate = (cle: string, valeur: string): { t: number; journee: boolean } | null => {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(valeur.trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (!m[4]) return { t: parisVersUtc(y, mo, d, 0, 0, 0), journee: true };
  const [h, mi, s] = [+m[4], +m[5], +(m[6] || 0)];
  if (m[7]) return { t: Date.UTC(y, mo - 1, d, h, mi, s), journee: false };
  // Heure locale (TZID ou sans fuseau) : les écoles concernées sont en France.
  void cle;
  return { t: parisVersUtc(y, mo, d, h, mi, s), journee: false };
};
// Heure de Paris d'un instant (pour répéter un évènement à la même heure locale, été comme hiver).
const enParis = (t: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
};
const JSEM = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
// Évènements répétés des calendriers perso (cours de sport chaque mardi, etc.) : DAILY, WEEKLY (BYDAY), MONTHLY, YEARLY,
// avec INTERVAL, COUNT, UNTIL et les dates retirées (EXDATE). Renvoie les débuts (UTC) qui tombent dans la fenêtre.
const repeter = (debut: number, duree: number, regle: string, sauf: Set<number>, de: number, a: number): number[] => {
  const r: Record<string, string> = Object.fromEntries(regle.split(';').map((x) => x.split('=') as [string, string]));
  const freq = (r.FREQ || '').toUpperCase();
  const pas = Math.max(1, Math.min(366, parseInt(r.INTERVAL || '1', 10) || 1));
  const total = r.COUNT ? Math.max(0, parseInt(r.COUNT, 10) || 0) : Infinity;
  let jusqu = Infinity;
  if (r.UNTIL) { const u = lireDate('', r.UNTIL); if (u) jusqu = u.t + (u.journee ? 86399999 : 0); }
  const borne = Math.min(jusqu, a);
  const L = enParis(debut);
  const jours = r.BYDAY ? r.BYDAY.split(',').map((x) => JSEM.indexOf(x.slice(-2).toUpperCase())).filter((i) => i >= 0) : null;
  const sortie: number[] = [];
  let n = 0;
  const garder = (t: number) => {
    if (t < debut) return true;
    if (t > borne) return false;
    n++;
    if (n > total) return false;
    if (!sauf.has(t) && t + duree > de) sortie.push(t);
    return sortie.length < 400;
  };
  const jourUtc = (k: number) => new Date(Date.UTC(L.y, L.mo - 1, L.d + k));
  const versT = (dd: Date) => parisVersUtc(dd.getUTCFullYear(), dd.getUTCMonth() + 1, dd.getUTCDate(), L.h, L.mi, L.s);
  if (freq === 'DAILY' || freq === 'WEEKLY') {
    // Sans COUNT, on part près de la fenêtre (un évènement hebdo créé en 2019 n'oblige pas à tout recompter).
    const k0 = total === Infinity ? Math.max(0, Math.floor((de - debut) / 86400000) - 14) : 0;
    const decal = (jourUtc(0).getUTCDay() + 6) % 7;
    for (let k = k0; k < k0 + (total === Infinity ? 400 : 4000); k++) {
      const dd = jourUtc(k);
      const ok = freq === 'DAILY'
        ? k % pas === 0 && (!jours || jours.includes(dd.getUTCDay()))
        : Math.floor((k + decal) / 7) % pas === 0 && (jours ? jours.includes(dd.getUTCDay()) : k % 7 === 0);
      if (ok && !garder(versT(dd))) break;
    }
  } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
    const mois = freq === 'MONTHLY' ? pas : 12 * pas;
    const ecart = (enParis(de).y - L.y) * 12 + (enParis(de).mo - L.mo);
    const k0 = total === Infinity ? Math.max(0, Math.floor(ecart / mois) - 1) : 0;
    for (let k = k0; k < k0 + (total === Infinity ? 30 : 600); k++) {
      const dd = new Date(Date.UTC(L.y, L.mo - 1 + k * mois, L.d));
      if (dd.getUTCDate() !== L.d) continue; // 31 du mois, 29 février : ce mois-là n'a pas ce jour
      if (!garder(versT(dd))) break;
    }
  } else if (debut + duree > de && debut < a) sortie.push(debut);
  return sortie;
};
// Emploi du temps fictif : les mêmes cours chaque semaine, [jour depuis lundi, début, fin, matière, salle].
const COURS_DEMO: [number, string, string, string, string][] = [
  [0, '08:30', '10:30', 'Mathématiques', 'Salle A12'], [0, '10:45', '12:45', 'Résistance des matériaux', 'Amphi B'], [0, '14:00', '16:00', 'Anglais', 'Salle C04'],
  [1, '08:30', '12:30', 'Topographie, travaux pratiques', 'Atelier'], [1, '14:00', '17:00', 'Projet de construction', 'Salle D21'],
  [2, '09:00', '11:00', 'Matériaux de construction', 'Amphi A'], [2, '11:15', '12:45', 'Droit du travail', 'Salle A08'],
  [3, '08:30', '10:30', 'Mécanique des sols', 'Amphi B'], [3, '10:45', '12:45', 'Informatique', 'Salle info 2'], [3, '14:00', '18:00', 'Dessin technique', 'Salle D10'],
  [4, '09:00', '12:00', 'Gestion de projet', 'Salle C11'], [4, '13:30', '15:30', 'Thermique du bâtiment', 'Salle A12'],
];
const agendaDemo = (lundi: Date): Evt[] => {
  const evts: Evt[] = [];
  for (let s = 0; s < JOURS / 7; s++) {
    for (const [j, d, f, titre, lieu] of COURS_DEMO) {
      const jour = new Date(lundi.getTime() + (s * 7 + j) * 86400000);
      const instant = (hm: string) => new Date(parisVersUtc(jour.getUTCFullYear(), jour.getUTCMonth() + 1, jour.getUTCDate(), +hm.slice(0, 2), +hm.slice(3), 0)).toISOString();
      evts.push({ debut: instant(d), fin: instant(f), titre, lieu, journee: false });
    }
  }
  return evts;
};
// Lundi de la semaine en cours (heure de Paris), pour voir aussi les jours déjà passés de la semaine.
const lundiCourant = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const recul = (new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay() + 6) % 7;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day - recul));
};
const texteIcs = (v: string) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

const analyser = (ics: string, de: number, a: number): Evt[] => {
  const lignes = ics.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const bruts: Record<string, string>[] = [];
  const exdates: string[][] = [];
  let cur: Record<string, string> | null = null;
  let ex: string[] = [];
  for (const l of lignes) {
    if (l === 'BEGIN:VEVENT') { cur = {}; ex = []; continue; }
    if (l === 'END:VEVENT') {
      if (cur && cur.DTSTART && (cur.STATUS || '').toUpperCase() !== 'CANCELLED') { bruts.push(cur); exdates.push(ex); }
      cur = null;
      if (bruts.length > 5000) break;
      continue;
    }
    if (!cur) continue;
    const i = l.indexOf(':');
    if (i < 0) continue;
    const [nom, ...params] = l.slice(0, i).split(';');
    const cle = nom.toUpperCase();
    if (cle === 'EXDATE') { ex.push(...l.slice(i + 1).split(',')); continue; }
    if (['DTSTART', 'DTEND', 'SUMMARY', 'LOCATION', 'STATUS', 'RRULE', 'UID', 'RECURRENCE-ID'].includes(cle)) {
      cur[cle] = l.slice(i + 1);
      if (params.length) cur[cle + '_P'] = params.join(';');
    }
  }
  // Occurrences modifiées à part (RECURRENCE-ID) : elles remplacent l'occurrence d'origine.
  const remplacees: Record<string, Set<number>> = {};
  for (const c of bruts) {
    if (!c['RECURRENCE-ID'] || !c.UID) continue;
    const r = lireDate('', c['RECURRENCE-ID']);
    if (r) (remplacees[c.UID] = remplacees[c.UID] || new Set()).add(r.t);
  }
  const sortie: Evt[] = [];
  bruts.forEach((c, idx) => {
    const d = lireDate(c.DTSTART_P || '', c.DTSTART);
    if (!d) return;
    const f = c.DTEND ? lireDate(c.DTEND_P || '', c.DTEND) : null;
    const duree = Math.max(0, (f ? f.t : d.t + (d.journee ? 86400000 : 3600000)) - d.t) || (d.journee ? 86400000 : 3600000);
    const sauf = new Set<number>();
    exdates[idx].forEach((v) => { const x = lireDate('', v); if (x) sauf.add(x.t); });
    if (c.UID && remplacees[c.UID] && !c['RECURRENCE-ID']) remplacees[c.UID].forEach((t) => sauf.add(t));
    const debuts = c.RRULE && !c['RECURRENCE-ID'] ? repeter(d.t, duree, c.RRULE, sauf, de, a) : (d.t + duree > de && d.t < a ? [d.t] : []);
    for (const t of debuts) {
      if (sortie.length >= 1500) return;
      sortie.push({ debut: new Date(t).toISOString(), fin: new Date(t + duree).toISOString(), titre: texteIcs(c.SUMMARY || '').slice(0, 200), lieu: texteIcs(c.LOCATION || '').slice(0, 200), journee: d.journee });
    }
  });
  return sortie.sort((x, y) => x.debut.localeCompare(y.debut));
};

Deno.serve(async (req) => {
  const h = entetes(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return new Response(JSON.stringify({ erreur: 'connexion' }), { status: 401, headers: h });

  // Client avec les droits de l'élève : la base ne lui renvoie que SON lien.
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const perso = new URL(req.url).searchParams.get('source') === 'perso';
  const permis = (hote: string) => perso ? hotePerso(hote) : HOTES.includes(hote);
  const { data: ligne, error } = await sb.from(perso ? 'agendas_perso' : 'agendas_eleves').select('url').maybeSingle();
  if (error) return new Response(JSON.stringify({ erreur: 'base' }), { status: 500, headers: h });
  if (!ligne) return new Response(JSON.stringify({ evenements: [], lien: false }), { headers: h });

  const lundi = lundiCourant();
  const de = parisVersUtc(lundi.getUTCFullYear(), lundi.getUTCMonth() + 1, lundi.getUTCDate(), 0, 0, 0);
  const a = de + JOURS * 86400000;
  if (!perso && ligne.url === LIEN_DEMO) return new Response(JSON.stringify({ evenements: agendaDemo(lundi), lien: true, jusqu: new Date(a).toISOString() }), { headers: h });

  let url: URL;
  try { url = new URL(ligne.url); } catch { return new Response(JSON.stringify({ erreur: 'lien' }), { status: 400, headers: h }); }
  if (url.protocol !== 'https:' || !permis(url.hostname)) return new Response(JSON.stringify({ erreur: 'hote' }), { status: 400, headers: h });

  let ics = '';
  try {
    // Redirections suivies à la main : chaque étape doit rester sur un serveur autorisé.
    let r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'manual', headers: { Accept: 'text/calendar' } });
    for (let n = 0; n < 3 && r.status >= 300 && r.status < 400 && r.headers.get('location'); n++) {
      const suite = new URL(r.headers.get('location')!, url);
      if (suite.protocol !== 'https:' || !permis(suite.hostname)) return new Response(JSON.stringify({ erreur: 'hote' }), { status: 400, headers: h });
      url = suite;
      r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'manual', headers: { Accept: 'text/calendar' } });
    }
    if (!r.ok) {
      // Diagnostic (sans le lien de l'élève) : serveur qui répond et début de la page d'erreur.
      const debut = (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
      console.warn(perso ? 'agenda perso : le calendrier a répondu' : 'agenda : MyESTP a répondu', r.status, '| server', r.headers.get('server') ?? '-', '| retry-after', r.headers.get('retry-after') ?? '-', '| type', r.headers.get('content-type') ?? '-', '|', debut);
      // 401, 403, 404, 410 : le lien exporté n'est plus valable (il faut le refaire dans MyESTP).
      const perime = [401, 403, 404, 410].includes(r.status);
      return new Response(JSON.stringify({ erreur: perime ? 'lien_perime' : 'ecole', statut: r.status }), { status: 502, headers: h });
    }
    ics = (await r.text()).slice(0, 5_000_000);
  } catch (e) {
    console.warn('agenda : MyESTP injoignable', String(e).slice(0, 120));
    return new Response(JSON.stringify({ erreur: 'ecole' }), { status: 502, headers: h });
  }
  if (!ics.includes('BEGIN:VCALENDAR')) console.warn('agenda : réponse sans VCALENDAR', ics.length);
  if (!ics.includes('BEGIN:VCALENDAR')) return new Response(JSON.stringify({ erreur: 'format' }), { status: 502, headers: h });

  return new Response(JSON.stringify({ evenements: analyser(ics, de, a), lien: true, jusqu: new Date(a).toISOString() }), { headers: h });
});
