// Fonction Supabase « offres » : l'API qui permet à une entreprise de brancher ses offres sur impactestp.fr.
// Documentation pour les entreprises : https://impactestp.fr/api/ (supabase/17-api-offres.sql pour les tables).
//
// Deux usages :
//  1. Une entreprise, avec sa clé (en-tête « Authorization: Bearer imp_… ») :
//       GET    → ses offres
//       POST   → ajoute ou met à jour une offre, ou une liste { "offres": [...] } (repérées par « ref »)
//       PUT    → synchronise : la liste envoyée devient la liste complète, les autres offres sont retirées
//       DELETE → retire l'offre ?ref=…
//  2. La base, toutes les heures (en-tête x-impact-jeton) : { "mode": "flux" } relit les flux JSON ou XML des entreprises.
// Réglage dans Supabase : Edge Functions > offres > « Verify JWT » DÉCOCHÉ (les entreprises n'ont pas de compte Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const MAX_PAR_ENVOI = 200;
const MAX_PAR_ENTREPRISE = 300;
const MAX_CORPS = 1_000_000;
const MAX_FLUX = 5_000_000;

const entetes = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};
const repondre = (statut: number, corps: unknown) => new Response(JSON.stringify(corps, null, 2), { status: statut, headers: entetes });
const erreur = (statut: number, code: string, message: string) => repondre(statut, { erreur: code, message });

// ---------- Nettoyage des textes ----------
const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ecirc: 'ê', ocirc: 'ô', ucirc: 'û', icirc: 'î', rsquo: '’', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', euro: '€' };
const decoder = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITES[n.toLowerCase()] ?? m);
const texte = (v: unknown, max: number) => {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
  s = decoder(s);
  s = s.replace(/<(br|\/p|\/li|\/div|\/h\d)\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '• ').replace(/<[^>]+>/g, '');
  s = decoder(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*/g, '\n\n').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
};
const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const typeDe = (v: string) => {
  const s = sansAccents(v);
  if (/altern|apprenti|apprentice|work.?study|contrat pro/.test(s)) return 'alternance';
  if (/\bv\.?i\.?e\b|volontariat/.test(s)) return 'vie';
  if (/stage|intern|stagiaire|trainee|praktik|tirocinio/.test(s)) return 'stage';
  if (s === '') return 'stage';
  return 'emploi';
};

const IDF = ['paris', 'ile-de-france', 'ile de france', 'idf', 'la defense', 'puteaux', 'courbevoie', 'nanterre', 'boulogne', 'issy', 'saint-denis', 'saint denis', 'roissy', 'orly', 'tremblay', 'cachan', 'versailles', 'guyancourt', 'velizy', 'massy', 'creteil', 'montreuil', 'rueil', 'levallois', 'neuilly', 'clichy', 'saint-ouen', 'vincennes', 'cergy', 'marne-la-vallee', 'noisy', 'evry', 'saclay', 'meudon', 'sevres', 'suresnes', 'colombes', 'gennevilliers', 'antony', 'ivry', 'vitry', 'pantin', 'aubervilliers', 'bobigny', 'saint-quentin-en-yvelines'];
const PAYS_FR = ['france', 'fr', 'fra'];
const zoneDe = (lieu: string, pays: string) => {
  const l = sansAccents(lieu);
  const p = sansAccents(pays);
  if (p && !PAYS_FR.includes(p)) return 'etranger';
  if (/\b(75|77|78|91|92|93|94|95)\d{3}\b/.test(l) || IDF.some((k) => l.includes(k))) return 'idf';
  if (l === '') return '';
  return 'regions';
};

const dateDe = (v: unknown) => {
  const s = texte(v, 40);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const lienDe = (v: unknown) => {
  const s = texte(v, 500);
  return /^https:\/\/[^\s<>"]+$/.test(s) ? s : '';
};

type Offre = {
  ref: string; titre: string; titre_en: string; type: string; lieu: string; zone: string; region: string;
  duree: string; debut: string; description: string; lien: string; expire_le: string | null;
};

// Une offre envoyée par une entreprise, en français, en anglais ou au format schema.org JobPosting.
const lireOffre = (o: Record<string, unknown>): { offre?: Offre; probleme?: string } => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { probleme: 'offre illisible (objet attendu)' };
  const g = (...cles: string[]) => { for (const c of cles) if (o[c] !== undefined && o[c] !== null && o[c] !== '') return o[c]; return ''; };
  // Lieu : texte simple, ou jobLocation.address de schema.org
  let lieu = '', pays = '', region = '';
  const jl = (Array.isArray(o.jobLocation) ? o.jobLocation[0] : o.jobLocation) as Record<string, unknown> | undefined;
  const adr = (jl && typeof jl === 'object' ? jl.address : undefined) as Record<string, unknown> | undefined;
  if (adr && typeof adr === 'object') {
    lieu = texte(adr.addressLocality, 120);
    region = texte(adr.addressRegion, 80);
    const c = adr.addressCountry as unknown;
    pays = texte(typeof c === 'object' && c ? (c as Record<string, unknown>).name : c, 60);
  }
  if (!lieu) lieu = texte(g('lieu', 'ville', 'location', 'city', 'localisation'), 120);
  if (!pays) pays = texte(g('pays', 'country'), 60);
  if (!region) region = texte(g('region'), 80);
  const id = (o.identifier && typeof o.identifier === 'object') ? (o.identifier as Record<string, unknown>).value : o.identifier;
  const ref = texte(g('ref', 'reference', 'id') || id || g('url', 'lien'), 120);
  const titre = texte(g('titre', 'title', 'intitule', 'name'), 200);
  if (!ref) return { probleme: 'champ « ref » manquant (identifiant de l\'offre chez vous)' };
  if (titre.length < 3) return { probleme: `offre ${ref} : champ « titre » manquant` };
  const zoneDonnee = texte(g('zone'), 10);
  const typeBrut = g('type', 'contrat', 'employmentType', 'contract', 'contractType');
  return {
    offre: {
      ref, titre,
      titre_en: texte(g('titre_en', 'title_en'), 200),
      type: typeDe(texte(Array.isArray(typeBrut) ? typeBrut.join(' ') : typeBrut, 80)),
      lieu, region,
      zone: ['idf', 'regions', 'etranger'].includes(zoneDonnee) ? zoneDonnee : zoneDe(lieu, pays),
      duree: texte(g('duree', 'duration'), 60),
      debut: texte(g('debut', 'start', 'startDate', 'date_debut'), 60),
      description: texte(g('description', 'resume', 'summary'), 4000),
      lien: lienDe(g('lien', 'url', 'apply_url', 'applyUrl', 'link')),
      expire_le: dateDe(g('expire_le', 'validThrough', 'expires', 'date_fin_publication')),
    },
  };
};

const listeDe = (corps: unknown): unknown[] | null => {
  if (Array.isArray(corps)) return corps;
  if (corps && typeof corps === 'object') {
    const c = corps as Record<string, unknown>;
    for (const k of ['offres', 'jobs', 'offers', 'items', 'data', 'results', 'itemListElement']) {
      if (Array.isArray(c[k])) return (c[k] as unknown[]).map((x) => (x && typeof x === 'object' && (x as Record<string, unknown>).item) ? (x as Record<string, unknown>).item : x);
    }
    if (c['@graph'] && Array.isArray(c['@graph'])) return c['@graph'] as unknown[];
    return [corps];
  }
  return null;
};

// ---------- Flux XML (RSS, flux d'annonces type Indeed, exports d'ATS) ----------
const BLOCS = ['job', 'item', 'offre', 'offer', 'vacancy', 'position', 'annonce', 'entry', 'posting'];
const lireXml = (xml: string): Record<string, unknown>[] => {
  for (const b of BLOCS) {
    const re = new RegExp(`<${b}\\b[^>]*>([\\s\\S]*?)</${b}>`, 'gi');
    const blocs = [...xml.matchAll(re)].map((m) => m[1]);
    if (blocs.length === 0) continue;
    return blocs.map((corps) => {
      const o: Record<string, unknown> = {};
      for (const m of corps.matchAll(/<([a-zA-Z_][\w:.-]*)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
        const cle = m[1].replace(/^.*:/, '').toLowerCase();
        if (o[cle] === undefined) o[cle] = m[3];
      }
      for (const m of corps.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*\/?>/gi)) if (!o.link) o.link = m[1];
      return {
        ref: o.referencenumber ?? o.reference ?? o.ref ?? o.id ?? o.guid ?? o.jobid ?? o.link ?? o.url,
        titre: o.title ?? o.titre ?? o.jobtitle ?? o.intitule,
        description: o.description ?? o.content ?? o.summary ?? o.descriptif,
        lieu: o.city ?? o.ville ?? o.location ?? o.lieu ?? o.localisation,
        pays: o.country ?? o.pays,
        region: o.state ?? o.region,
        type: o.jobtype ?? o.contracttype ?? o.contrat ?? o.type ?? o.employmenttype,
        lien: o.url ?? o.link ?? o.applyurl ?? o.lien,
        expire_le: o.expirationdate ?? o.validthrough ?? o.expire_le,
        debut: o.startdate ?? o.debut,
        duree: o.duration ?? o.duree,
      };
    });
  }
  return [];
};

// ---------- Écriture en base ----------
const enregistrer = async (entrepriseId: string, entreprise: string, offres: Offre[], origine: 'api' | 'flux', synchro: boolean) => {
  const maintenant = new Date().toISOString();
  offres = [...new Map(offres.map((o) => [o.ref, o])).values()];
  const refs = new Set(offres.map((o) => o.ref));
  let total = refs.size;
  if (!synchro) {
    const { data: deja } = await sb.from('offres_api').select('ref').eq('entreprise_id', entrepriseId).eq('statut', 'publiee');
    total += (deja ?? []).filter((r) => !refs.has(r.ref as string)).length;
  }
  if (total > MAX_PAR_ENTREPRISE) return { erreur: `au plus ${MAX_PAR_ENTREPRISE} offres publiées par entreprise` };
  const lignes = offres.map((o) => ({ ...o, entreprise_id: entrepriseId, entreprise, origine, statut: 'publiee', maj_le: maintenant }));
  let ecrites = 0;
  for (let i = 0; i < lignes.length; i += 100) {
    const { error, data } = await sb.from('offres_api').upsert(lignes.slice(i, i + 100), { onConflict: 'entreprise_id,ref' }).select('id');
    if (error) return { erreur: 'enregistrement impossible : ' + error.message };
    ecrites += data?.length ?? 0;
  }
  let retirees = 0;
  if (synchro) {
    const { data: avant } = await sb.from('offres_api').select('ref').eq('entreprise_id', entrepriseId).eq('origine', origine).eq('statut', 'publiee');
    const aRetirer = (avant ?? []).map((r) => r.ref as string).filter((r) => !refs.has(r));
    for (let i = 0; i < aRetirer.length; i += 100) {
      const { data } = await sb.from('offres_api').update({ statut: 'retiree', maj_le: maintenant })
        .eq('entreprise_id', entrepriseId).in('ref', aRetirer.slice(i, i + 100)).select('id');
      retirees += data?.length ?? 0;
    }
  }
  const { count: apres } = await sb.from('offres_api').select('id', { count: 'exact', head: true })
    .eq('entreprise_id', entrepriseId).eq('statut', 'publiee');
  return { publiees: ecrites, retirees, total_en_ligne: apres ?? 0 };
};

// ---------- Les flux, toutes les heures ----------
const relireFlux = async () => {
  const { data: flux } = await sb.from('entreprises_flux').select('*').eq('actif', true);
  const bilan: Record<string, string> = {};
  for (const f of flux ?? []) {
    let resultat = '';
    try {
      const ctrl = new AbortController();
      const minuteur = setTimeout(() => ctrl.abort(), 25_000);
      const r = await fetch(f.url, { signal: ctrl.signal, headers: { 'User-Agent': 'ImpactESTP-offres/1.0', Accept: 'application/json, application/xml, text/xml, */*' }, redirect: 'follow' });
      clearTimeout(minuteur);
      if (!r.ok) throw new Error(`le flux répond ${r.status}`);
      const brut = await r.text();
      if (brut.length > MAX_FLUX) throw new Error('flux trop lourd (plus de 5 Mo)');
      let objets: unknown[] = [];
      const debut = brut.trimStart()[0];
      if (debut === '{' || debut === '[') objets = listeDe(JSON.parse(brut)) ?? [];
      else {
        // JSON-LD dans une page HTML de carrières
        const ld = [...brut.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
        if (ld.length) {
          for (const m of ld) { try { objets.push(...(listeDe(JSON.parse(m[1])) ?? [])); } catch { /* bloc illisible */ } }
          objets = objets.filter((o) => o && typeof o === 'object' && /JobPosting/i.test(String((o as Record<string, unknown>)['@type'] ?? '')));
        } else objets = lireXml(brut);
      }
      const offres: Offre[] = [];
      const problemes: string[] = [];
      for (const o of objets.slice(0, MAX_PAR_ENTREPRISE)) {
        const l = lireOffre(o as Record<string, unknown>);
        if (l.offre) offres.push(l.offre); else if (l.probleme) problemes.push(l.probleme);
      }
      if (objets.length > 0 && offres.length === 0) throw new Error('aucune offre lisible : ' + (problemes[0] ?? 'format inconnu'));
      const res = await enregistrer(f.entreprise_id, f.entreprise, offres, 'flux', objets.length > 0);
      resultat = 'erreur' in res ? 'erreur : ' + res.erreur : `ok : ${res.publiees} offres lues, ${res.retirees} retirées, ${res.total_en_ligne} en ligne${problemes.length ? `, ${problemes.length} ignorées` : ''}`;
    } catch (e) {
      resultat = 'erreur : ' + (e instanceof Error ? e.message : String(e));
    }
    bilan[f.entreprise_id] = resultat;
    await sb.from('entreprises_flux').update({ dernier_import: new Date().toISOString(), dernier_resultat: resultat.slice(0, 500) }).eq('entreprise_id', f.entreprise_id);
  }
  return bilan;
};

// ---------- La clé de l'entreprise ----------
const empreinte = async (cle: string) => {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cle));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const qui = async (req: Request) => {
  const m = /^Bearer\s+(imp_[0-9a-f]{48})\s*$/i.exec(req.headers.get('authorization') ?? '');
  if (!m) return null;
  const { data } = await sb.from('entreprises_cles_api').select('id, entreprise_id, entreprise')
    .eq('empreinte', await empreinte(m[1].toLowerCase())).eq('active', true).maybeSingle();
  if (!data) return null;
  await sb.from('entreprises_cles_api').update({ utilisee_le: new Date().toISOString() }).eq('id', data.id);
  return data as { id: string; entreprise_id: string; entreprise: string };
};

const champsPublics = 'ref, titre, titre_en, type, lieu, zone, region, duree, debut, description, lien, statut, origine, expire_le, cree_le, maj_le';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes });

  // Appel interne de la base : relire les flux
  const jeton = req.headers.get('x-impact-jeton');
  if (jeton) {
    const { data: bon } = await sb.rpc('jeton_mails');
    if (!bon || jeton !== bon) return erreur(401, 'non_autorise', 'jeton invalide');
    return repondre(200, { flux: await relireFlux() });
  }

  const ent = await qui(req);
  if (!ent) return erreur(401, 'cle_invalide', 'Clé API absente ou invalide. En-tête attendu : « Authorization: Bearer imp_… ». Écrivez à contact@impactestp.fr pour en obtenir une.');

  if (req.method === 'GET' && new URL(req.url).searchParams.has('stats')) {
    // Vues et clics des 90 derniers jours, par offre, et candidatures en un clic reçues par Impact.
    const depuis = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
    const { data: lignes } = await sb.from('offres_stats').select('offre, evenement, n').eq('entreprise_id', ent.entreprise_id).gte('jour', depuis);
    const parOffre: Record<string, { vues: number; clics: number }> = {};
    for (const l of lignes ?? []) {
      const k = String(l.offre).replace(/^api:/, '');
      parOffre[k] ??= { vues: 0, clics: 0 };
      parOffre[k][l.evenement === 'vue' ? 'vues' : 'clics'] += l.n as number;
    }
    const { count } = await sb.from('candidatures').select('id', { count: 'exact', head: true }).eq('entreprise_id', ent.entreprise_id).gte('cree_le', depuis);
    const total = Object.values(parOffre).reduce((a, v) => ({ vues: a.vues + v.vues, clics: a.clics + v.clics }), { vues: 0, clics: 0 });
    return repondre(200, { entreprise: ent.entreprise_id, depuis, total: { ...total, candidatures_impact: count ?? 0 }, offres: parOffre });
  }

  if (req.method === 'GET') {
    const { data, error } = await sb.from('offres_api').select(champsPublics).eq('entreprise_id', ent.entreprise_id)
      .order('maj_le', { ascending: false }).limit(1000);
    if (error) return erreur(500, 'lecture', error.message);
    return repondre(200, { entreprise: ent.entreprise_id, offres: data });
  }

  if (req.method === 'DELETE') {
    const ref = (new URL(req.url).searchParams.get('ref') ?? '').slice(0, 120);
    if (!ref) return erreur(400, 'ref_manquante', 'Indiquez l\'offre à retirer : DELETE …/offres?ref=VOTRE_REFERENCE');
    const { data } = await sb.from('offres_api').update({ statut: 'retiree', maj_le: new Date().toISOString() })
      .eq('entreprise_id', ent.entreprise_id).eq('ref', ref).select('ref');
    if (!data || data.length === 0) return erreur(404, 'introuvable', `Aucune offre avec la référence « ${ref} ».`);
    return repondre(200, { retiree: ref });
  }

  if (req.method !== 'POST' && req.method !== 'PUT') return erreur(405, 'methode', 'Méthodes acceptées : GET, POST, PUT, DELETE.');

  const brut = await req.text();
  if (brut.length > MAX_CORPS) return erreur(413, 'trop_lourd', 'Envoi trop lourd (1 Mo au plus).');
  let corps: unknown;
  try { corps = JSON.parse(brut); } catch { return erreur(400, 'json', 'Le corps de la requête doit être du JSON.'); }
  const objets = listeDe(corps) ?? [];
  if (objets.length === 0 && req.method === 'POST') return erreur(400, 'vide', 'Aucune offre dans l\'envoi.');
  if (objets.length > MAX_PAR_ENVOI) return erreur(400, 'trop_d_offres', `Au plus ${MAX_PAR_ENVOI} offres par envoi.`);

  const offres: Offre[] = [];
  const refusees: string[] = [];
  for (const o of objets) {
    const l = lireOffre(o as Record<string, unknown>);
    if (l.offre) offres.push(l.offre); else refusees.push(l.probleme ?? 'offre illisible');
  }
  if (offres.length === 0 && objets.length > 0) return repondre(400, { erreur: 'aucune_offre_valide', refusees });

  const res = await enregistrer(ent.entreprise_id, ent.entreprise, offres, 'api', req.method === 'PUT');
  if ('erreur' in res) return erreur(400, 'limite', res.erreur as string);
  return repondre(200, { ...res, refusees, page: 'https://impactestp.fr/stages/' });
});
