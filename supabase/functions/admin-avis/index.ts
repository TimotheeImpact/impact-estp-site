// Fonction Supabase « admin-avis » : notifications et mails des outils de l'Administration (supabase/57-administration-outils.sql).
//   salle            : nouvelle demande de salle, notification à qui gère les salles du campus (le mail part de « mails », SQL 49)
//   demarche         : prêt de matériel ou évènement déclaré, notification et mail à qui s'en occupe sur ce campus
//   demarche_reponse : réponse de l'école, notification à l'élève qui a demandé
//   acces            : quelqu'un demande un accès, notification et mail aux administrateurs
//   acces_reponse    : accès donné, notification et mail à la personne
//   relance          : documents manquants, notification et mail aux responsables de l'asso
//   annonce          : annonce officielle, notification aux élèves concernés
// Appelée seulement par la base, avec le jeton secret x-impact-jeton (le même que « mails » et « notifs »).
// À déployer avec « Verify JWT » décoché (la fonction vérifie elle-même le jeton).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@6.9.16';
import webpush from 'npm:web-push@3.6.7';

const SITE = 'https://impactestp.fr';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const BREVO_USER = Deno.env.get('BREVO_SMTP_USER') ?? '';
const BREVO_KEY = Deno.env.get('BREVO_SMTP_KEY') ?? '';
const smtp = BREVO_USER && BREVO_KEY
  ? nodemailer.createTransport({ host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true, auth: { user: BREVO_USER, pass: BREVO_KEY } })
  : nodemailer.createTransport({ host: 'ssl0.ovh.net', port: 465, secure: true, auth: { user: 'contact@impactestp.fr', pass: Deno.env.get('SMTP_PASS') ?? '' } });

const CAMPUS: Record<string, string> = { cachan: 'Cachan', troyes: 'Troyes', dijon: 'Dijon', orleans: 'Orléans', aix: 'Aix-en-Provence' };
const OUTILS: Record<string, string> = { salles: 'Demandes de salle', materiel: 'Prêt de matériel', evenements: 'Évènements déclarés', dossiers: 'Dossiers des assos', stages: 'Tableau des stages', annonces: 'Annonces officielles', classements: 'Classements' };
const DOCS: Record<string, string> = { statuts: 'les statuts', ag: "le PV de la dernière assemblée générale", assurance: "l'attestation d'assurance" };
const echap = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const uneLigne = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
const quand = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

// Une seule fois par sujet et par personne (table de « notifs », clés préfixées « admin: »).
const reserver = async (cle: string) => !(await sb.from('notifs_envois').insert({ cle: 'admin:' + cle })).error;

type Abo = { id: number; etudiant_id: string; endpoint: string; p256dh: string; auth: string };
async function pousser(ids: string[], titre: string, corps: string, chemin: string, tag: string) {
  const uniques = [...new Set(ids)];
  if (!uniques.length) return 0;
  const { data: k } = await sb.from('notifs_cles').select('publique, privee').eq('id', 1).maybeSingle();
  if (!k) return 0;
  webpush.setVapidDetails('mailto:contact@impactestp.fr', k.publique, k.privee);
  let n = 0;
  for (let i = 0; i < uniques.length; i += 100) {
    const { data } = await sb.from('notifs_abonnements').select('id, etudiant_id, endpoint, p256dh, auth').in('etudiant_id', uniques.slice(i, i + 100));
    const liste = (data ?? []) as Abo[];
    // Par paquets de 20 : assez vite pour une promo entière.
    for (let j = 0; j < liste.length; j += 20) {
      await Promise.all(liste.slice(j, j + 20).map(async (a) => {
        try {
          await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
            JSON.stringify({ titre: uneLigne(titre).slice(0, 120), corps: uneLigne(corps).slice(0, 240), url: SITE + chemin, tag }), { TTL: 86400, urgency: 'normal' });
          n++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await sb.from('notifs_abonnements').delete().eq('id', a.id);
          else console.error('push', code);
        }
      }));
    }
  }
  return n;
}

const mailDe = async (id: string) => {
  const { data } = await sb.auth.admin.getUserById(id);
  const m = data?.user?.email ?? '';
  return /^demo\.[a-z]+@impactestp\.fr$/i.test(m) ? '' : m; // comptes de démonstration : ces adresses n'existent pas
};
async function ecrire(ids: string[], sujet: string, phrases: string[], lignes: [string, unknown][], bouton: string, chemin: string, pied: string) {
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f3f5f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#14202b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e1e6e4">
<tr><td style="padding:28px 32px 8px"><img src="${SITE}/assets/img/logo.png" alt="Impact ESTP" height="36" style="height:36px"></td></tr>
<tr><td style="padding:8px 32px 0;font-size:16px;line-height:1.6"><p style="margin:16px 0">Bonjour,</p>${phrases.map((p) => `<p style="margin:0 0 16px">${echap(p)}</p>`).join('')}
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;margin:0 0 16px">${lignes.filter((l) => l[1]).map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#5b6b73;vertical-align:top">${echap(k)}</td><td style="padding:4px 0"><b>${echap(v)}</b></td></tr>`).join('')}</table></td></tr>
<tr><td style="padding:8px 32px 32px"><a href="${SITE}${chemin}" style="display:inline-block;background:#0e3b4a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${echap(bouton)}</a></td></tr>
</table><p style="max-width:560px;font-size:12px;line-height:1.5;color:#5b6b73;margin:16px auto 0">${echap(pied)}</p></td></tr></table></body></html>`;
  let n = 0;
  for (const id of [...new Set(ids)]) {
    const a = await mailDe(id);
    if (!a) continue;
    try { await smtp.sendMail({ from: 'Impact ESTP <contact@impactestp.fr>', to: a, subject: uneLigne(sujet).slice(0, 180), html }); n++; } catch (e) { console.error('mail', String((e as Error)?.message ?? '').slice(0, 120)); }
  }
  return n;
}
const PIED_ECOLE = "Vous recevez ce mail car vous utilisez cet outil dans l'Administration d'Impact ESTP.";
const nomAsso = async (id: string) => (await sb.from('assos').select('nom').eq('id', id).maybeSingle()).data?.nom ?? id;

async function salle(id: string) {
  const { data: s } = await sb.from('assos_salles').select('id, asso_id, campus, objet, date_salle, debut, fin, statut').eq('id', Number(id)).maybeSingle();
  if (!s || s.statut !== 'attente' || !(await reserver(`salle:${id}`))) return 'rien';
  const { data: g } = await sb.from('admin_salles').select('user_id').eq('campus', s.campus);
  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${s.date_salle}T12:00:00Z`));
  return await pousser((g ?? []).map((x) => x.user_id), `Demande de salle : ${await nomAsso(s.asso_id)}`, `${s.objet}, ${jour}, ${String(s.debut).slice(0, 5)} à ${String(s.fin).slice(0, 5)}`, '/administration/salles/', `admin-salle-${id}`);
}

async function demarche(id: string) {
  const { data: d } = await sb.from('assos_demarches').select('*').eq('id', Number(id)).maybeSingle();
  if (!d || d.statut !== 'attente' || !(await reserver(`demarche:${id}`))) return 'rien';
  const mat = d.type === 'materiel', outil = mat ? 'materiel' : 'evenements';
  const { data: g } = await sb.from('admin_outils').select('user_id, mail').eq('outil', outil).in('campus', ['', d.campus]);
  const asso = await nomAsso(d.asso_id), chemin = mat ? '/administration/materiel/' : '/administration/evenements/';
  const titre = `${mat ? 'Prêt de matériel' : 'Évènement déclaré'} : ${asso}`;
  const quoi = mat ? (d.details?.lignes ?? []).map((l: { n: number; nom: string }) => `${l.n} × ${l.nom}`).join(', ') : '';
  const p = await pousser((g ?? []).map((x) => x.user_id), titre, `${d.objet}, ${quand(d.debut)}`, chemin, `admin-demarche-${id}`);
  const m = await ecrire((g ?? []).filter((x) => x.mail).map((x) => x.user_id), titre,
    [mat ? `L'association ${asso} demande du matériel sur le campus de ${CAMPUS[d.campus]}.` : `L'association ${asso} déclare un évènement sur le campus de ${CAMPUS[d.campus]}.`],
    [['Objet', d.objet], ['Matériel', quoi], ['Début', quand(d.debut)], ['Fin', quand(d.fin)], ['Lieu', d.details?.lieu], ['Personnes', d.personnes],
      ['Alcool', mat ? '' : d.details?.alcool ? 'Oui' : 'Non'], ['Extérieurs à l’école', mat ? '' : d.details?.exterieurs ? 'Oui' : 'Non'], ['Demandé par', d.demandeur_nom]],
    'Répondre à la demande', chemin, PIED_ECOLE);
  return { p, m };
}

async function demarcheReponse(id: string) {
  const { data: d } = await sb.from('assos_demarches').select('id, type, objet, statut, reponse, demandeur, repondu_le').eq('id', Number(id)).maybeSingle();
  if (!d?.demandeur || !['accordee', 'refusee'].includes(d.statut) || !(await reserver(`reponse:${id}:${d.statut}:${d.repondu_le}`))) return 'rien';
  const oui = d.statut === 'accordee';
  const titre = d.type === 'materiel' ? (oui ? 'Matériel accordé' : 'Matériel refusé') : (oui ? "Évènement validé par l'école" : "Évènement refusé par l'école");
  return await pousser([d.demandeur], titre, d.objet + (d.reponse ? ` : ${d.reponse}` : ''), '/assos/gerer/', `demarche-${id}`);
}

async function acces(id: string) {
  const { data: d } = await sb.from('admin_demandes').select('*').eq('id', Number(id)).maybeSingle();
  if (!d || d.statut !== 'attente' || !(await reserver(`acces:${id}`))) return 'rien';
  const { data: g } = await sb.from('admin_roles').select('user_id').eq('role', 'admin');
  const ids = (g ?? []).map((x) => x.user_id), qui = (await mailDe(d.user_id)) || 'Un compte';
  const quoi = OUTILS[d.outil] + (d.campus ? `, ${CAMPUS[d.campus]}` : '');
  const p = await pousser(ids, "Demande d'accès à l'Administration", `${qui} : ${quoi}`, '/administration/acces/', `admin-acces-${id}`);
  const m = await ecrire(ids, `Demande d'accès : ${OUTILS[d.outil]}`, ["Une personne demande un accès à l'Administration. Rien n'est ouvert tant que tu n'as pas validé."],
    [['Compte', qui], ['Outil', OUTILS[d.outil]], ['Campus', d.campus ? CAMPUS[d.campus] : ''], ['Message', d.message]], 'Choisir et valider', '/administration/acces/', 'Tu reçois ce mail car tu administres Impact ESTP.');
  return { p, m };
}

async function accesReponse(id: string) {
  const { data: d } = await sb.from('admin_demandes').select('user_id, statut').eq('id', Number(id)).maybeSingle();
  if (!d || d.statut !== 'acceptee' || !(await reserver(`acces-ok:${id}`))) return 'rien';
  const p = await pousser([d.user_id], 'Votre accès est ouvert', "Vos outils sont dans l'Administration.", '/administration/', `acces-ok-${id}`);
  const m = await ecrire([d.user_id], "Votre accès à l'Administration est ouvert", ["Votre accès est validé. Connectez-vous avec cette adresse : vos outils sont dans l'onglet Administration.",
    'Pour être prévenu sur votre téléphone, ouvrez cette page depuis le téléphone et touchez « Me prévenir sur cet appareil ».'], [], "Ouvrir l'Administration", '/administration/', PIED_ECOLE);
  return { p, m };
}

async function relance(id: string) {
  const { data: r } = await sb.from('admin_relances').select('asso_id, manque').eq('id', Number(id)).maybeSingle();
  if (!r || !(await reserver(`relance:${id}`))) return 'rien';
  const { data: g } = await sb.from('assos_membres').select('membre_id').eq('asso_id', r.asso_id).eq('admin', true);
  const ids = (g ?? []).map((x) => x.membre_id), asso = await nomAsso(r.asso_id);
  const manque = String(r.manque).split(',').map((x) => DOCS[x]).filter(Boolean).join(', ');
  const p = await pousser(ids, `${asso} : documents à mettre à jour`, `L'école attend ${manque}.`, '/assos/gerer/', `relance-${id}`);
  const m = await ecrire(ids, `${asso} : documents à mettre à jour`, [`L'école te demande de déposer ${manque} pour ${asso}.`, "Dépose-les dans Bureau > Documents. L'école voit seulement que le document existe et sa date, jamais son contenu."],
    [], 'Déposer les documents', '/assos/gerer/', `Tu reçois ce mail car tu es responsable de ${asso} sur Impact ESTP.`);
  return { p, m };
}

async function annonce(id: string) {
  const { data: a } = await sb.from('annonces').select('*').eq('id', Number(id)).maybeSingle();
  if (!a || a.retiree || !(await reserver(`annonce:${id}`))) return 'rien';
  const ids: string[] = [];
  for (let de = 0; ; de += 1000) {
    const { data } = await sb.rpc('annonce_cible', { p_campus: a.campus, p_annees: a.annees }).order('id').range(de, de + 999);
    (data ?? []).forEach((x: { id: string }) => ids.push(x.id));
    if (!data || data.length < 1000) break;
  }
  const { data: non } = await sb.from('notifs_reglages').select('etudiant_id').eq('ecole', false);
  const coupes = new Set((non ?? []).map((x) => x.etudiant_id));
  return await pousser(ids.filter((x) => !coupes.has(x)), a.titre, a.corps, '/annonces/', `annonce-${id}`);
}

const MODES: Record<string, (id: string) => Promise<unknown>> = { salle, demarche, demarche_reponse: demarcheReponse, acces, acces_reponse: accesReponse, relance, annonce };
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('', { status: 405 });
  const { data: bon } = await sb.rpc('jeton_mails');
  if (!bon || req.headers.get('x-impact-jeton') !== bon) return new Response('non autorisé', { status: 401 });
  let corps: { mode?: string; id?: string } = {};
  try { corps = await req.json(); } catch (_) { /* vide */ }
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
  try {
    const mode = String(corps.mode ?? ''), id = String(corps.id ?? '');
    if (!Object.hasOwn(MODES, mode) || !/^\d{1,15}$/.test(id)) return json({ ok: true, r: 'mode inconnu' });
    return json({ ok: true, r: await MODES[mode](id) });
  } catch (err) {
    console.error(err);
    return json({ ok: false }, 500);
  }
});
