// Fonction Supabase « agenda » : l'emploi du temps MyESTP de l'élève connecté, pour « Mon agenda » (Mon profil).
// L'élève a collé son lien de calendrier (table agendas_eleves, supabase/15-agenda-eleves.sql).
// La fonction lit ce lien avec les droits de l'élève (il ne voit que le sien), télécharge le calendrier
// côté serveur (le navigateur ne peut pas le faire lui-même) et renvoie les cours du lundi de cette semaine à 20 semaines plus tard (tout le semestre).
// Réglage dans Supabase : Edge Functions > agenda > « Verify JWT » laissé COCHÉ (seul un élève connecté peut l'appeler).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

// Seuls ces serveurs de calendrier sont acceptés (sécurité : la fonction ne va jamais chercher ailleurs).
const HOTES = ['connecteur.alcuin.com'];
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
const texteIcs = (v: string) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

const analyser = (ics: string, de: number, a: number): Evt[] => {
  const lignes = ics.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const sortie: Evt[] = [];
  let cur: Record<string, string> | null = null;
  for (const l of lignes) {
    if (l === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (l === 'END:VEVENT') {
      if (cur && cur.DTSTART) {
        const d = lireDate(cur.DTSTART_P || '', cur.DTSTART);
        const f = cur.DTEND ? lireDate(cur.DTEND_P || '', cur.DTEND) : null;
        if (d && (cur.STATUS || '').toUpperCase() !== 'CANCELLED') {
          const fin = f ? f.t : d.t + (d.journee ? 86400000 : 3600000);
          if (fin > de && d.t < a) {
            sortie.push({ debut: new Date(d.t).toISOString(), fin: new Date(fin).toISOString(), titre: texteIcs(cur.SUMMARY || '').slice(0, 200), lieu: texteIcs(cur.LOCATION || '').slice(0, 200), journee: d.journee });
          }
        }
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const i = l.indexOf(':');
    if (i < 0) continue;
    const [nom, ...params] = l.slice(0, i).split(';');
    const cle = nom.toUpperCase();
    if (['DTSTART', 'DTEND', 'SUMMARY', 'LOCATION', 'STATUS'].includes(cle)) {
      cur[cle] = l.slice(i + 1);
      if (params.length) cur[cle + '_P'] = params.join(';');
    }
    if (sortie.length > 1500) break;
  }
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
  const { data: ligne, error } = await sb.from('agendas_eleves').select('url').maybeSingle();
  if (error) return new Response(JSON.stringify({ erreur: 'base' }), { status: 500, headers: h });
  if (!ligne) return new Response(JSON.stringify({ evenements: [], lien: false }), { headers: h });

  let url: URL;
  try { url = new URL(ligne.url); } catch { return new Response(JSON.stringify({ erreur: 'lien' }), { status: 400, headers: h }); }
  if (url.protocol !== 'https:' || !HOTES.includes(url.hostname)) return new Response(JSON.stringify({ erreur: 'hote' }), { status: 400, headers: h });

  let ics = '';
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow', headers: { Accept: 'text/calendar' } });
    if (!HOTES.includes(new URL(r.url).hostname)) return new Response(JSON.stringify({ erreur: 'hote' }), { status: 400, headers: h });
    if (!r.ok) {
      // Diagnostic (sans le lien de l'élève) : serveur qui répond et début de la page d'erreur.
      const debut = (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
      console.warn('agenda : MyESTP a répondu', r.status, '| server', r.headers.get('server') ?? '-', '| retry-after', r.headers.get('retry-after') ?? '-', '| type', r.headers.get('content-type') ?? '-', '|', debut);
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

  const maintenant = new Date();
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(maintenant).map((x) => [x.type, x.value]));
  // Du lundi de la semaine en cours (heure de Paris), pour voir aussi les jours déjà passés de la semaine.
  const recul = (new Date(Date.UTC(+p.year, +p.month - 1, +p.day)).getUTCDay() + 6) % 7;
  const lundi = new Date(Date.UTC(+p.year, +p.month - 1, +p.day - recul));
  const de = parisVersUtc(lundi.getUTCFullYear(), lundi.getUTCMonth() + 1, lundi.getUTCDate(), 0, 0, 0);
  const a = de + JOURS * 86400000;
  return new Response(JSON.stringify({ evenements: analyser(ics, de, a), lien: true, jusqu: new Date(a).toISOString() }), { headers: h });
});
