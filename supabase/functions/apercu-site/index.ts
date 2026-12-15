// Fonction Supabase « apercu-site » : carte d'aperçu du site internet d'une asso (Timo, 15 déc. 2026).
//   GET ?asso=<id>         : { titre, description, site, image } lus dans les balises Open Graph du site de l'asso
//   GET ?asso=<id>&img=1   : l'image d'aperçu elle-même (servie depuis Supabase, autorisée par la CSP du site)
// On ne lit JAMAIS une adresse donnée par le visiteur : seulement assos.site_web, rempli par l'équipe de l'asso.
// À déployer avec « Verify JWT » décoché (lecture publique, aucune donnée privée).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SITE = 'https://impactestp.fr';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ENTETES = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const CACHE = { 'Cache-Control': 'public, max-age=86400' };
const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { ...ENTETES, ...CACHE, 'Content-Type': 'application/json' } });

// Adresse publique en https seulement : pas d'adresse IP, pas de nom local.
const sure = (u: string) => {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || x.username || x.password || (x.port && x.port !== '443')) return null;
    const h = x.hostname.toLowerCase();
    if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || /(^|\.)(localhost|local|internal|lan)$/.test(h) || h.endsWith('.supabase.co')) return null;
    return x;
  } catch (_) { return null; }
};
// Lecture limitée en taille et en temps ; on suit au plus 3 redirections, chacune revérifiée.
async function lire(u: URL, accept: string, max: number) {
  let url = u;
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { Accept: accept, 'User-Agent': 'Mozilla/5.0 (compatible; ImpactESTP-apercu/1.0)' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      const suite = sure(new URL(r.headers.get('location')!, url).toString());
      if (!suite) return null;
      url = suite; continue;
    }
    if (!r.ok || !r.body) return null;
    const lecteur = r.body.getReader();
    const morceaux: Uint8Array[] = [];
    let n = 0;
    while (true) {
      const { done, value } = await lecteur.read();
      if (done) break;
      n += value.length;
      if (n > max) { await lecteur.cancel(); if (accept.startsWith('text')) break; return null; }
      morceaux.push(value);
    }
    const tout = new Uint8Array(morceaux.reduce((s, m) => s + m.length, 0));
    let k = 0; for (const m of morceaux) { tout.set(m, k); k += m.length; }
    return { url, type: r.headers.get('content-type') || '', corps: tout };
  }
  return null;
}
const ENTITES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
// Une seule passe : « &amp;lt; » donne « &lt; » et pas « < » (pas de double décodage).
const entites = (s: string) => s.replace(/&(#\d{1,7}|[a-z]{2,4});/gi, (m, e: string) => {
  if (e[0] === '#') { const n = +e.slice(1); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m; }
  return ENTITES[e.toLowerCase()] ?? m;
}).replace(/\s+/g, ' ').trim();
const meta = (html: string, noms: string[]) => {
  for (const nom of noms) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${nom}["'][^>]*>`, 'i');
    const m = re.exec(html);
    if (m) { const c = /content=["']([^"']*)["']/i.exec(m[0]); if (c && c[1].trim()) return entites(c[1]); }
  }
  return '';
};
async function apercu(id: string) {
  const { data: a } = await sb.from('assos').select('site_web').eq('id', id).maybeSingle();
  const u = a?.site_web ? sure(a.site_web) : null;
  if (!u) return null;
  const page = await lire(u, 'text/html', 600_000);
  if (!page || !/html/i.test(page.type)) return { site: u.hostname.replace(/^www\./, ''), titre: '', description: '', image: false, url: u.toString() };
  const html = new TextDecoder().decode(page.corps);
  const titre = meta(html, ['og:title', 'twitter:title']) || entites((/<title[^>]*>([^<]*)<\/title>/i.exec(html) || [])[1] || '');
  const description = meta(html, ['og:description', 'twitter:description', 'description']);
  const img = meta(html, ['og:image', 'og:image:url', 'twitter:image']);
  const imgUrl = img ? sure(new URL(img, page.url).toString()) : null;
  return { site: page.url.hostname.replace(/^www\./, ''), titre: titre.slice(0, 140), description: description.slice(0, 220), image: !!imgUrl, imgUrl, url: u.toString() };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('', { headers: ENTETES });
  if (req.method !== 'GET') return json({ erreur: 'methode' }, 405);
  const q = new URL(req.url).searchParams;
  const id = q.get('asso') || '';
  if (!/^[a-z0-9-]{1,60}$/.test(id)) return json({ erreur: 'asso' }, 400);
  try {
    const x = await apercu(id);
    if (!x) return json({ erreur: 'aucun site' }, 404);
    if (q.get('img') === '1') {
      if (!x.imgUrl) return new Response('', { status: 404, headers: ENTETES });
      const im = await lire(x.imgUrl, 'image/*', 3_000_000);
      if (!im || !/^image\/(png|jpe?g|webp|gif|avif)/i.test(im.type)) return new Response('', { status: 404, headers: ENTETES });
      return new Response(im.corps, { headers: { ...ENTETES, ...CACHE, 'Content-Type': im.type.split(';')[0], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
    }
    const { imgUrl: _, ...public_ } = x;
    return json(public_);
  } catch (e) {
    console.error('apercu', String(e).slice(0, 200));
    return json({ erreur: 'lecture' }, 502);
  }
});
