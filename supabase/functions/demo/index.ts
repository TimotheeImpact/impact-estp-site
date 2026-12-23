// Fonction Supabase « demo » : connexion par mot de passe du compte de démonstration, pour l'examen de l'App Store (23 déc. 2026).
// Tous les autres comptes gardent le lien ou le code reçu par mail : cette fonction ne sait connecter que l'adresse ci-dessous.
//   1. elle compare le mot de passe au secret DEMO_APPLE_MDP, choisi par Timo et rangé dans Supabase ;
//   2. elle crée le compte s'il n'existe pas et prépare ses contenus fictifs (supabase/53-compte-demonstration.sql) ;
//   3. elle renvoie un jeton à usage unique, que la page échange contre une connexion.
// Ce compte est isolé des vrais élèves par la base. Le fermer après l'examen : select public.demo_arreter();
// Réglages dans Supabase :
//   - Edge Functions > demo > « Verify JWT » DÉCOCHÉ (l'examinateur n'est pas encore connecté) ;
//   - Edge Functions > Secrets : DEMO_APPLE_MDP, 14 caractères au moins. Sans ce secret, la fonction refuse tout le monde.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const ADRESSE = 'demo.apple@impactestp.fr';
const COMPTES = [
  { id: 'd0000000-0000-4000-8000-0000000000a1', email: ADRESSE },
  { id: 'd0000000-0000-4000-8000-0000000000a2', email: 'demo.camille@impactestp.fr' }, // second élève fictif, auteur des messages
];
const MDP_MIN = 14;
const ATTENTE_ECHEC = 1500; // ralentit les essais au hasard, sans jamais bloquer l'examinateur
const ORIGINES = ['https://impactestp.fr', 'https://www.impactestp.fr'];

const entetes = (origine: string | null) => ({
  'Access-Control-Allow-Origin': origine && (ORIGINES.includes(origine) || origine.startsWith('http://localhost')) ? origine : ORIGINES[0],
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
});

const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const empreinte = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
// Comparaison à durée constante : le temps de réponse n'apprend rien sur le mot de passe.
const pareil = async (a: string, b: string) => {
  const [x, y] = await Promise.all([empreinte(a), empreinte(b)]);
  let ecart = 0;
  for (let i = 0; i < x.length; i++) ecart |= x[i] ^ y[i];
  return ecart === 0;
};

// Une page de PDF, pour que la fiche de démonstration s'ouvre vraiment.
const pdf = () => {
  const texte = 'BT /F1 20 Tf 60 760 Td (Fiche de demonstration) Tj 0 -34 Td /F1 12 Tf (Document fictif, sans contenu de cours.) Tj ET';
  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${texte.length} >>\nstream\n${texte}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let doc = '%PDF-1.4\n';
  const places = objets.map((o, i) => { const debut = doc.length; doc += `${i + 1} 0 obj\n${o}\nendobj\n`; return debut; });
  const table = doc.length;
  doc += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${places.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  doc += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return new Blob([doc], { type: 'application/pdf' });
};

Deno.serve(async (req) => {
  const h = entetes(req.headers.get('origin'));
  const repondre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: h });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (req.method !== 'POST') return repondre({ erreur: 'methode' }, 405);

  let corps: { email?: unknown; mdp?: unknown } = {};
  try { corps = JSON.parse((await req.text()).slice(0, 1000)); } catch { /* refusé juste après */ }
  const email = typeof corps?.email === 'string' ? corps.email.trim().toLowerCase() : '';
  const mdp = typeof corps?.mdp === 'string' ? corps.mdp : '';
  const attendu = Deno.env.get('DEMO_APPLE_MDP') ?? '';
  const juste = await pareil(mdp, attendu);
  if (email !== ADRESSE || attendu.length < MDP_MIN || !juste) {
    await new Promise((r) => setTimeout(r, ATTENTE_ECHEC));
    return repondre({ erreur: 'mdp' }, 401);
  }

  const { data: etat } = await service.from('demo_etat').select('actif').maybeSingle();
  if (!etat?.actif) return repondre({ erreur: 'ferme' }, 403);

  // Comptes créés à la première connexion (ou après « Supprimer mon compte »), toujours avec les mêmes identifiants.
  for (const c of COMPTES) {
    const { data } = await service.auth.admin.getUserById(c.id);
    if (data?.user) continue;
    const { error } = await service.auth.admin.createUser({ ...c, email_confirm: true } as Parameters<typeof service.auth.admin.createUser>[0]);
    if (error) { console.error('demo : création', error.message); return repondre({ erreur: 'compte' }, 500); }
  }
  const { error: souci } = await service.rpc('demo_preparer', { p_moi: COMPTES[0].id, p_autre: COMPTES[1].id });
  if (souci) { console.error('demo : contenus', souci.message); return repondre({ erreur: 'contenus' }, 500); }
  const { error: fichier } = await service.storage.from('entraide').upload(`${COMPTES[1].id}/1-demo01.pdf`, pdf(), { contentType: 'application/pdf', upsert: true });
  if (fichier) console.warn('demo : fiche', fichier.message);

  const { data: lien, error } = await service.auth.admin.generateLink({ type: 'magiclink', email: ADRESSE });
  // Dernière vérification : le jeton est bien celui du compte de démonstration.
  if (error || lien?.user?.id !== COMPTES[0].id || !lien.properties?.hashed_token) {
    console.error('demo : jeton', error?.message ?? 'autre compte');
    return repondre({ erreur: 'jeton' }, 500);
  }
  return repondre({ jeton: lien.properties.hashed_token });
});
