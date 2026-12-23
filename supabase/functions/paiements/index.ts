// Fonction Supabase « paiements » : billetterie payante par Impact avec Stripe Connect (SQL 40, 22 déc. 2026).
// Chaque asso a SON compte Stripe : l'élève paie l'asso directement (« direct charge »), Impact prend seulement ses frais
// de service (application_fee). Impact n'a jamais l'argent des billets sur son compte.
//
//   POST {action:"compte", asso, langue}  (admin ou trésorier) : crée le compte Stripe de l'asso si besoin, renvoie le lien
//                                          d'inscription Stripe (Stripe demande les infos de l'asso et son RIB).
//   POST {action:"etat", asso}             (équipe de l'asso) : relit le compte chez Stripe, renvoie { pret, peut }.
//   POST {action:"payer", evt}             (élève connecté) : garde une place 35 min et ouvre le paiement Stripe
//                                          intégré à l'appli. Renvoie { secret, compte, cle } pour Stripe.js.
//   POST {action:"confirmer", evt}         (élève) : juste après le paiement, crée le billet sans attendre Stripe.
//   POST (en-tête Stripe-Signature)        : webhook Stripe (évènements des comptes connectés).
//
// Secrets à coller par Timo dans Supabase > Edge Functions > Secrets (jamais dans le code) :
//   STRIPE_SECRET_KEY       sk_test_… (mode test) puis sk_live_… le jour où l'on encaisse pour de vrai
//   STRIPE_PUBLISHABLE_KEY  pk_test_… (clé publique, renvoyée à l'appli)
//   STRIPE_WEBHOOK_SECRET   whsec_… (endpoint « Comptes connectés » créé dans Stripe)
//   STRIPE_FRAIS_FIXE       facultatif : frais Impact fixes par billet, en centimes (défaut 0)
//   STRIPE_FRAIS_POURCENT   facultatif : frais Impact en % du prix (défaut 0 : Timo le 23 déc. 2026, Impact ne prend aucune commission ; avant : 3, 1,5 puis 0,8)
// À déployer avec « Verify JWT » décoché : la fonction vérifie elle-même la session de l'élève ou la signature Stripe.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SITE = 'https://impactestp.fr';
const VERSION_STRIPE = '2026-12-16.endive';
const URL_SB = Deno.env.get('SUPABASE_URL')!;
const CLE_ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(URL_SB, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const ENTETES = {
  'Access-Control-Allow-Origin': SITE,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};
const repondre = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...ENTETES, 'Content-Type': 'application/json' } });

const LANGUES = ['fr', 'en', 'it', 'de', 'es', 'pt', 'tr', 'sq', 'hi', 'pl'];
const prefixe = (l: unknown) => (typeof l === 'string' && LANGUES.includes(l) && l !== 'fr' ? '/' + l : '');
const ASSO = /^[a-z0-9-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const COMPTE = /^acct_[A-Za-z0-9]{6,64}$/;

// ---------- Stripe (API REST, sans bibliothèque) ----------
const aplatir = (o: Record<string, unknown>, pre = '', f = new URLSearchParams()) => {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const cle = pre ? `${pre}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? aplatir(x as Record<string, unknown>, `${cle}[${i}]`, f) : f.append(`${cle}[${i}]`, String(x))));
    else if (typeof v === 'object') aplatir(v as Record<string, unknown>, cle, f);
    else f.append(cle, String(v));
  }
  return f;
};
async function stripe(methode: 'GET' | 'POST', chemin: string, params?: Record<string, unknown>, compte?: string) {
  const cle = Deno.env.get('STRIPE_SECRET_KEY');
  if (!cle) throw new Error('stripe_non_configure');
  const h: Record<string, string> = { Authorization: 'Bearer ' + cle, 'Stripe-Version': VERSION_STRIPE };
  if (compte) h['Stripe-Account'] = compte;
  let url = 'https://api.stripe.com/v1' + chemin;
  let body: string | undefined;
  if (params && methode === 'POST') { h['Content-Type'] = 'application/x-www-form-urlencoded'; body = aplatir(params).toString(); }
  else if (params) url += '?' + aplatir(params).toString();
  const r = await fetch(url, { method: methode, headers: h, body });
  const d = await r.json();
  if (!r.ok) { console.error('stripe', chemin, r.status, d?.error?.message); throw new Error('stripe_' + (d?.error?.code || r.status)); }
  return d;
}
// API v2 de Stripe (comptes des assos) : corps en JSON. Stripe refuse les comptes v1 pour les nouvelles plateformes Connect.
async function stripeV2(methode: 'GET' | 'POST', chemin: string, corps?: Record<string, unknown>) {
  const cle = Deno.env.get('STRIPE_SECRET_KEY');
  if (!cle) throw new Error('stripe_non_configure');
  const h: Record<string, string> = { Authorization: 'Bearer ' + cle, 'Stripe-Version': VERSION_STRIPE };
  if (corps) h['Content-Type'] = 'application/json';
  const r = await fetch('https://api.stripe.com/v2' + chemin, { method: methode, headers: h, body: corps ? JSON.stringify(corps) : undefined });
  const d = await r.json();
  if (!r.ok) { console.error('stripe v2', chemin, r.status, d?.error?.message); throw new Error('stripe_' + (d?.error?.code || r.status) + ':' + (d?.error?.message || '')); }
  return d;
}
// Paiement par carte actif pour le compte de l'asso (compte v2, ou ancien compte v1).
async function compteActif(compte: string) {
  try {
    const a = await stripeV2('GET', '/core/accounts/' + compte + '?include[0]=configuration.merchant');
    return a?.configuration?.merchant?.capabilities?.card_payments?.status === 'active';
  } catch {
    const a = await stripe('GET', '/accounts/' + compte);
    return !!a.charges_enabled;
  }
}

// Frais Impact : fixe + pourcentage, jamais plus de la moitié du billet.
const frais = (montant: number) => {
  const fixe = Number(Deno.env.get('STRIPE_FRAIS_FIXE') ?? '0');
  const pc = Number(Deno.env.get('STRIPE_FRAIS_POURCENT') ?? '0');
  const f = Math.round((Number.isFinite(fixe) ? fixe : 0) + montant * (Number.isFinite(pc) ? pc : 0) / 100);
  return Math.max(0, Math.min(f, Math.floor(montant / 2)));
};

// ---------- Session de l'élève : appels à la base avec SES droits ----------
const commeEleve = (jwt: string) => createClient(URL_SB, CLE_ANON, {
  global: { headers: { Authorization: 'Bearer ' + jwt } },
  auth: { persistSession: false, autoRefreshToken: false },
});

async function compteAsso(asso: string) {
  const { data } = await admin.from('assos_stripe').select('compte, pret').eq('asso_id', asso).maybeSingle();
  return data as { compte: string; pret: boolean } | null;
}
async function relireCompte(asso: string, compte: string) {
  const pret = await compteActif(compte);
  await admin.from('assos_stripe').update({ pret, maj_le: new Date().toISOString() }).eq('asso_id', asso);
  return { pret };
}

// Paiement réussi : la réservation devient un billet. Paiement en double (déjà un billet) : remboursé tout de suite.
async function billetPaye(session: Record<string, any>, compte: string) {
  if (session.payment_status !== 'paid') return null;
  const m = session.metadata || {};
  if (!UUID.test(m.reservation || '') || !UUID.test(m.evt || '') || !UUID.test(m.etudiant || '')) return null;
  const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  const { data: code, error } = await admin.rpc('billet_paye', {
    p_reservation: m.reservation, p_evt: m.evt, p_etudiant: m.etudiant, p_montant: session.amount_total, p_paiement: pi,
  });
  if (error) throw new Error('billet_paye: ' + error.message);
  if (!code && pi) {
    const { data: deja } = await admin.from('assos_billets').select('code').eq('stripe_paiement', pi).maybeSingle();
    if (deja?.code) return deja.code;
    await stripe('POST', '/refunds', { payment_intent: pi, refund_application_fee: frais(session.amount_total || 0) > 0 ? true : undefined, metadata: { motif: 'billet_en_double' } }, compte);
  }
  return code || null;
}

// ---------- Webhook Stripe ----------
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function signatureOk(corps: string, entete: string) {
  const secrets = (Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const parts = Object.fromEntries(entete.split(',').map((p) => p.split('=') as [string, string]).filter((p) => p.length === 2));
  const t = Number(parts.t);
  const recues = entete.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!secrets.length || !t || !recues.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  for (const s of secrets) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const attendu = hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${corps}`)));
    if (recues.some((v) => v.length === attendu.length && v === attendu)) return true;
  }
  return false;
}
async function webhook(req: Request) {
  const corps = await req.text();
  if (!(await signatureOk(corps, req.headers.get('stripe-signature') ?? ''))) return new Response('signature', { status: 400 });
  const ev = JSON.parse(corps);
  const o = ev.data?.object ?? {};
  const compte = typeof ev.account === 'string' && COMPTE.test(ev.account) ? ev.account : '';
  try {
    if ((ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') && compte) {
      await billetPaye(o, compte);
    } else if (ev.type === 'checkout.session.expired') {
      await admin.from('assos_billets_attente').delete().eq('session', o.id);
    } else if (ev.type === 'charge.refunded' && o.refunded && typeof o.payment_intent === 'string') {
      // Remboursement complet fait par l'asso dans Stripe : le billet disparaît.
      await admin.from('assos_billets').delete().eq('stripe_paiement', o.payment_intent).is('scanne_le', null);
    } else if (ev.type === 'account.updated' && COMPTE.test(o.id || '')) {
      await admin.from('assos_stripe').update({ pret: !!o.charges_enabled, maj_le: new Date().toISOString() }).eq('compte', o.id);
    }
  } catch (e) {
    console.error('webhook', ev.type, (e as Error).message);
    return new Response('erreur', { status: 500 });   // Stripe renverra l'évènement plus tard
  }
  return new Response('ok');
}

// ---------- Actions de l'appli ----------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: ENTETES });
  if (req.method !== 'POST') return repondre({ erreur: 'methode' }, 405);
  if (req.headers.get('stripe-signature')) return webhook(req);

  const auth = req.headers.get('authorization') ?? '';
  const jwt = auth.replace(/^Bearer\s+/i, '');
  if (!jwt || jwt === auth) return repondre({ erreur: 'connexion' }, 401);
  const { data: u } = await admin.auth.getUser(jwt);
  if (!u?.user) return repondre({ erreur: 'connexion' }, 401);
  const eleve = commeEleve(jwt);

  let c: Record<string, unknown> = {};
  try { c = await req.json(); } catch { return repondre({ erreur: 'format' }, 400); }
  if (!Deno.env.get('STRIPE_SECRET_KEY')) return repondre({ erreur: 'stripe_non_configure' }, 503);

  try {
    // L'asso ouvre (ou reprend) son inscription chez Stripe.
    if (c.action === 'compte' || c.action === 'etat') {
      const asso = String(c.asso ?? '');
      if (!ASSO.test(asso)) return repondre({ erreur: 'asso' }, 400);
      // Activer le paiement par carte : admin de la page ou trésorier de l'équipe (Timo, 22 déc. ; SQL 42 du fil Appli).
      // Tant que est_tresorier_asso n'existe pas dans la base, on retombe sur est_admin_asso.
      const peutGerer = async () => {
        const t = await eleve.rpc('est_tresorier_asso', { p_asso: asso });
        if (!t.error) return t.data === true;
        const a = await eleve.rpc('est_admin_asso', { p_asso: asso });
        return a.data === true;
      };
      const ok = c.action === 'compte' ? await peutGerer() : (await eleve.rpc('est_membre_asso', { p_asso: asso })).data === true;
      if (!ok) return repondre({ erreur: 'interdit' }, 403);
      let cs = await compteAsso(asso);
      if (c.action === 'etat') {
        const peut = await peutGerer();
        return repondre(cs ? { compte: true, peut, ...(await relireCompte(asso, cs.compte)) } : { compte: false, pret: false, peut });
      }
      if (!cs) {
        // Plateforme basée en France : Stripe refuse que notre serveur envoie l'identité de l'asso (nom, e-mail, site…),
        // seul le pays est accepté. L'asso remplit tout le reste dans le formulaire Stripe. (Testé en mode test le 22 déc.)
        const nouveau = await stripeV2('POST', '/core/accounts', {
          identity: { country: 'fr' },
          dashboard: 'full',
          configuration: { merchant: { mcc: '8641', capabilities: { card_payments: { requested: true } } } },
          defaults: { currency: 'eur', locales: ['fr-FR'], responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' } },
          metadata: { asso_id: asso },
        });
        const { error } = await admin.from('assos_stripe').insert({ asso_id: asso, compte: nouveau.id });
        if (error) { cs = await compteAsso(asso); if (!cs) throw new Error(error.message); }
        else cs = { compte: nouveau.id, pret: false };
      }
      const retour = SITE + prefixe(c.langue) + '/assos/gerer/?stripe=';
      const lien = await stripeV2('POST', '/core/account_links', {
        account: cs.compte,
        use_case: { type: 'account_onboarding', account_onboarding: { refresh_url: retour + 'refaire', return_url: retour + 'retour' } },
      });
      return repondre({ url: lien.url });
    }

    // L'élève paie sa place.
    if (c.action === 'payer' || c.action === 'confirmer') {
      const evt = String(c.evt ?? '');
      if (!UUID.test(evt)) return repondre({ erreur: 'evt' }, 400);
      if (c.action === 'confirmer') {
        const { data: w } = await admin.from('assos_billets_attente').select('session, evenement_id').eq('evenement_id', evt).eq('etudiant_id', u.user.id).maybeSingle();
        const { data: e } = await admin.from('assos_evenements').select('asso_id').eq('id', evt).maybeSingle();
        const cs = e ? await compteAsso(e.asso_id) : null;
        if (w?.session && cs) {
          const s = await stripe('GET', '/checkout/sessions/' + w.session, undefined, cs.compte);
          if (s.metadata?.etudiant === u.user.id) await billetPaye(s, cs.compte);
        }
        const { data: b } = await admin.from('assos_billets').select('code').eq('evenement_id', evt).eq('etudiant_id', u.user.id).maybeSingle();
        return repondre({ code: b?.code ?? null });
      }

      const { data: r, error } = await eleve.rpc('billet_reserver', { p_evt: evt });
      if (error) return repondre({ erreur: /complet|deja|ferme|membres|compte/.exec(error.message)?.[0] ?? 'reserver' }, 409);
      const res = (r as Array<Record<string, any>>)?.[0];
      if (!res) return repondre({ erreur: 'reserver' }, 409);
      const cle = Deno.env.get('STRIPE_PUBLISHABLE_KEY') ?? '';
      // Paiement déjà ouvert (fenêtre fermée puis rouverte) : on reprend le même, jamais deux paiements pour une place.
      if (res.session) {
        const s = await stripe('GET', '/checkout/sessions/' + res.session, undefined, res.compte);
        if (s.status === 'open' && s.client_secret) return repondre({ secret: s.client_secret, compte: res.compte, cle });
        if (s.status === 'complete') return repondre({ erreur: 'deja_paye' }, 409);
      }
      const montant = Number(res.montant);
      const session = await stripe('POST', '/checkout/sessions', {
        mode: 'payment',
        ui_mode: 'embedded_page',
        redirect_on_completion: 'never',
        locale: 'auto',
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
        customer_email: u.user.email || undefined,
        client_reference_id: u.user.id,
        line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: montant, product_data: { name: String(res.titre).slice(0, 200), description: ('Billet · ' + String(res.asso_nom || '')).slice(0, 300) } } }],
        // Sans commission (0 %), aucun application_fee n'est envoyé à Stripe.
        payment_intent_data: { application_fee_amount: frais(montant) || undefined, metadata: { evt, etudiant: u.user.id } },
        metadata: { reservation: res.reservation, evt, etudiant: u.user.id },
      }, res.compte);
      await admin.from('assos_billets_attente').update({ session: session.id, expire_le: new Date(Date.now() + 35 * 60000).toISOString() }).eq('id', res.reservation);
      return repondre({ secret: session.client_secret, compte: res.compte, cle });
    }
  } catch (e) {
    console.error('paiements', c.action, (e as Error).message);
    return repondre({ erreur: (e as Error).message.startsWith('stripe') ? 'stripe' : 'serveur' }, 502);
  }
  return repondre({ erreur: 'action' }, 400);
});
