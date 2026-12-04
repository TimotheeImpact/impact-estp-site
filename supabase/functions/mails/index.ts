// Fonction Supabase « mails » : les mails automatiques envoyés aux élèves, depuis contact@impactestp.fr.
// Appelée seulement par la base (déclencheur et tâches programmées du script 05), avec un jeton secret.
//   mode "statut"  : le statut d'une candidature a changé (transmise, entretien, retenue, non retenue)
//   mode "hebdo"   : lundi matin, les nouvelles offres qui correspondent à la recherche de l'élève
//   mode "relance" : une seule fois, 3 jours après l'inscription, si le profil n'est pas complet
// Réglage : Edge Functions > Secrets > SMTP_PASS = mot de passe de la boîte contact@impactestp.fr (OVH).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@6.9.16';

const SITE = 'https://impactestp.fr';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const smtp = nodemailer.createTransport({
  host: 'ssl0.ovh.net',
  port: 465,
  secure: true,
  auth: { user: 'contact@impactestp.fr', pass: Deno.env.get('SMTP_PASS') ?? '' },
});

type Langue = 'fr' | 'en' | 'it' | 'de';
const prefixe = (l: Langue) => (l === 'fr' ? '' : '/' + l);
const echap = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const T: Record<Langue, Record<string, string>> = {
  fr: {
    bonjour: 'Bonjour %p,', bonjour_seul: 'Bonjour,',
    pied: 'Tu reçois ce mail parce que tu as un compte élève sur impactestp.fr.', gerer: 'Gérer mes mails',
    voir_cand: 'Voir mes candidatures', voir_offres: 'Voir les offres', completer: 'Compléter mon profil',
    s_transmise: 'Ta candidature pour %c a été transmise', c_transmise: "Bonne nouvelle : Impact a relu ta candidature pour <b>%c</b> et l'a transmise à l'entreprise. Tu seras prévenu dès qu'elle répond.",
    s_entretien: '%c veut te rencontrer', c_entretien: "<b>%c</b> souhaite te rencontrer pour un entretien. L'entreprise ou Impact te contacte très vite pour fixer la date. Pense à revoir l'interview de l'entreprise sur le site avant le rendez-vous.",
    s_retenue: 'Félicitations, %c a retenu ta candidature', c_retenue: '<b>%c</b> a retenu ta candidature. Bravo ! Tiens-nous au courant de la suite, on adore raconter ce genre d\'histoires.',
    s_non_retenue: 'Ta candidature pour %c', c_non_retenue: "<b>%c</b> n'a pas retenu ta candidature cette fois. Ne lâche rien : de nouvelles offres arrivent chaque semaine, et ton profil reste visible pour les autres entreprises si tu l'as choisi.",
    s_hebdo: '%n nouvelle(s) offre(s) pour toi', c_hebdo: 'Voici les nouvelles offres publiées sur Impact ESTP cette semaine qui correspondent à ta recherche :',
    s_relance: 'Ton profil Impact est presque prêt', c_relance: "Tu as créé ton compte Impact il y a quelques jours, mais ton profil n'est pas encore complet. Il ne manque que quelques minutes : un profil complet te permet de postuler en un clic aux offres et aux entreprises des interviews.",
  },
  en: {
    bonjour: 'Hi %p,', bonjour_seul: 'Hi,',
    pied: 'You are receiving this email because you have a student account on impactestp.fr.', gerer: 'Manage my emails',
    voir_cand: 'See my applications', voir_offres: 'See the offers', completer: 'Complete my profile',
    s_transmise: 'Your application to %c has been passed on', c_transmise: 'Good news: Impact reviewed your application to <b>%c</b> and passed it on to the company. We will let you know as soon as they reply.',
    s_entretien: '%c wants to meet you', c_entretien: '<b>%c</b> would like to meet you for an interview. The company or Impact will contact you very soon to set a date. Watch the company\'s interview on our site before the meeting.',
    s_retenue: 'Congratulations, %c selected you', c_retenue: '<b>%c</b> selected your application. Well done! Keep us posted, we love telling these stories.',
    s_non_retenue: 'Your application to %c', c_non_retenue: '<b>%c</b> did not select your application this time. Keep going: new offers arrive every week, and your profile stays visible to other companies if you chose so.',
    s_hebdo: '%n new offer(s) for you', c_hebdo: 'Here are the new offers published on Impact ESTP this week that match your search:',
    s_relance: 'Your Impact profile is almost ready', c_relance: 'You created your Impact account a few days ago, but your profile is not complete yet. It only takes a few minutes: a complete profile lets you apply in one click to offers and to the companies in our interviews.',
  },
  it: {
    bonjour: 'Ciao %p,', bonjour_seul: 'Ciao,',
    pied: 'Ricevi questa e-mail perché hai un account studente su impactestp.fr.', gerer: 'Gestisci le mie e-mail',
    voir_cand: 'Vedi le mie candidature', voir_offres: 'Vedi le offerte', completer: 'Completa il mio profilo',
    s_transmise: 'La tua candidatura per %c è stata trasmessa', c_transmise: "Buone notizie: Impact ha riletto la tua candidatura per <b>%c</b> e l'ha trasmessa all'azienda. Ti avviseremo appena risponde.",
    s_entretien: '%c vuole incontrarti', c_entretien: "<b>%c</b> vorrebbe incontrarti per un colloquio. L'azienda o Impact ti contatterà a breve per fissare la data. Riguarda l'intervista dell'azienda sul sito prima dell'incontro.",
    s_retenue: 'Complimenti, %c ha scelto la tua candidatura', c_retenue: '<b>%c</b> ha scelto la tua candidatura. Bravo! Tienici aggiornati, adoriamo raccontare queste storie.',
    s_non_retenue: 'La tua candidatura per %c', c_non_retenue: '<b>%c</b> non ha scelto la tua candidatura questa volta. Non mollare: ogni settimana arrivano nuove offerte, e il tuo profilo resta visibile alle altre aziende se l\'hai scelto.',
    s_hebdo: '%n nuova/e offerta/e per te', c_hebdo: 'Ecco le nuove offerte pubblicate su Impact ESTP questa settimana in linea con la tua ricerca:',
    s_relance: 'Il tuo profilo Impact è quasi pronto', c_relance: 'Hai creato il tuo account Impact qualche giorno fa, ma il tuo profilo non è ancora completo. Bastano pochi minuti: con un profilo completo puoi candidarti in un clic alle offerte e alle aziende delle interviste.',
  },
  de: {
    bonjour: 'Hallo %p,', bonjour_seul: 'Hallo,',
    pied: 'Du erhältst diese E-Mail, weil du ein Studierendenkonto auf impactestp.fr hast.', gerer: 'Meine E-Mails verwalten',
    voir_cand: 'Meine Bewerbungen ansehen', voir_offres: 'Angebote ansehen', completer: 'Profil vervollständigen',
    s_transmise: 'Deine Bewerbung bei %c wurde weitergeleitet', c_transmise: 'Gute Nachricht: Impact hat deine Bewerbung bei <b>%c</b> geprüft und an das Unternehmen weitergeleitet. Wir melden uns, sobald es antwortet.',
    s_entretien: '%c möchte dich kennenlernen', c_entretien: '<b>%c</b> möchte dich zu einem Gespräch einladen. Das Unternehmen oder Impact meldet sich sehr bald, um einen Termin festzulegen. Schau dir vorher das Interview des Unternehmens auf unserer Seite an.',
    s_retenue: 'Glückwunsch, %c hat dich ausgewählt', c_retenue: '<b>%c</b> hat deine Bewerbung ausgewählt. Bravo! Halte uns auf dem Laufenden, solche Geschichten erzählen wir gern.',
    s_non_retenue: 'Deine Bewerbung bei %c', c_non_retenue: '<b>%c</b> hat deine Bewerbung diesmal nicht ausgewählt. Bleib dran: Jede Woche kommen neue Angebote, und dein Profil bleibt für andere Unternehmen sichtbar, wenn du das gewählt hast.',
    s_hebdo: '%n neue(s) Angebot(e) für dich', c_hebdo: 'Hier sind die neuen Angebote dieser Woche auf Impact ESTP, die zu deiner Suche passen:',
    s_relance: 'Dein Impact-Profil ist fast fertig', c_relance: 'Du hast dein Impact-Konto vor ein paar Tagen erstellt, aber dein Profil ist noch nicht vollständig. Es dauert nur ein paar Minuten: Mit einem vollständigen Profil bewirbst du dich mit einem Klick auf Angebote und bei den Unternehmen aus unseren Interviews.',
  },
};

const langueDe = (x: unknown): Langue => (['fr', 'en', 'it', 'de'].includes(String(x)) ? (x as Langue) : 'fr');

// Mise en page sobre, lisible partout (y compris Outlook).
const gabarit = (l: Langue, prenom: string, corps: string, bouton: { url: string; texte: string }) => {
  const t = T[l];
  const salut = prenom ? t.bonjour.replace('%p', echap(prenom)) : t.bonjour_seul;
  return `<!doctype html><html lang="${l}"><body style="margin:0;background:#f3f5f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#14202b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e1e6e4">
<tr><td style="padding:28px 32px 8px"><img src="${SITE}/assets/img/logo.png" alt="Impact ESTP" height="36" style="height:36px"></td></tr>
<tr><td style="padding:8px 32px 0;font-size:16px;line-height:1.6"><p style="margin:16px 0">${salut}</p>${corps}</td></tr>
<tr><td style="padding:8px 32px 32px"><a href="${bouton.url}" style="display:inline-block;background:#0e3b4a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${echap(bouton.texte)}</a></td></tr>
</table>
<p style="max-width:560px;font-size:12px;line-height:1.5;color:#5b6b73;margin:16px auto 0">${t.pied} <a href="${SITE}${prefixe(l)}/mon-profil/#c-g-visibilite" style="color:#5b6b73">${t.gerer}</a></p>
</td></tr></table></body></html>`;
};

const envoyer = async (a: string, sujet: string, html: string) => {
  await smtp.sendMail({ from: 'Impact ESTP <contact@impactestp.fr>', to: a, subject: sujet, html });
};

// Note un envoi une seule fois ; renvoie false si ce mail est déjà parti.
const reserver = async (cle: string, etudiant_id: string) => {
  const { error } = await sb.from('mails_envoyes').insert({ cle, etudiant_id });
  return !error;
};

const mailDe = async (id: string) => {
  const { data } = await sb.auth.admin.getUserById(id);
  return data?.user?.email ?? '';
};

async function statut(id: number) {
  const { data: c } = await sb.from('candidatures').select('id, etudiant_id, cible_nom, statut, statut_notifie').eq('id', id).maybeSingle();
  if (!c || c.statut === 'envoyee' || c.statut === c.statut_notifie) return 'rien';
  // On réserve d'abord (évite deux mails si la fonction est appelée deux fois).
  const { data: pris } = await sb.from('candidatures').update({ statut_notifie: c.statut }).eq('id', id).neq('statut_notifie', c.statut).select('id');
  if (!pris || pris.length === 0) return 'deja';
  const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', c.etudiant_id).maybeSingle();
  const l = langueDe(e?.langue);
  const mail = await mailDe(c.etudiant_id);
  if (!mail) return 'sans mail';
  const nom = echap(c.cible_nom || 'Impact');
  const t = T[l];
  const corps = `<p style="margin:0 0 16px">${t['c_' + c.statut].replace('%c', nom)}</p>`;
  await envoyer(mail, t['s_' + c.statut].replace('%c', c.cible_nom || 'Impact'), gabarit(l, e?.prenom ?? '', corps, { url: `${SITE}${prefixe(l)}/mon-profil/#c-candidatures`, texte: t.voir_cand }));
  return 'envoye';
}

type Offre = { id: string; cle: string; entreprise: string; titre: Record<Langue, string>; lieu: string };
const CLES: Record<string, string> = { Stage: 'stage', Alternance: 'alternance', 'Premier emploi': 'emploi' };

async function hebdo() {
  const r = await fetch(`${SITE}/offres.json`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!r.ok) return 'flux indisponible';
  const offres: Offre[] = await r.json();
  const { data: connues } = await sb.from('offres_connues').select('id');
  const deja = new Set((connues ?? []).map((o) => o.id));
  const nouvelles = offres.filter((o) => !deja.has(o.id));
  if (nouvelles.length) await sb.from('offres_connues').upsert(nouvelles.map((o) => ({ id: o.id })));
  // Premier passage : on enregistre les offres existantes sans rien envoyer.
  if (deja.size === 0 || nouvelles.length === 0) return `rien (${nouvelles.length} enregistrées)`;
  const semaine = new Date().toISOString().slice(0, 10);
  const { data: eleves } = await sb.from('etudiants').select('id, prenom, langue, recherche').eq('alerte_offres', true);
  let n = 0;
  for (const e of eleves ?? []) {
    const veut = (e.recherche ?? []).map((x: string) => CLES[x]).filter(Boolean);
    const pour = veut.length ? nouvelles.filter((o) => veut.includes(o.cle)) : nouvelles;
    if (!pour.length) continue;
    if (!(await reserver(`hebdo:${semaine}:${e.id}`, e.id))) continue;
    const mail = await mailDe(e.id);
    if (!mail) continue;
    const l = langueDe(e.langue);
    const t = T[l];
    const liste = pour.slice(0, 8).map((o) => `<li style="margin:0 0 10px"><a href="${SITE}${prefixe(l)}/stages/#${encodeURIComponent(o.id)}" style="color:#0e3b4a;font-weight:600">${echap(o.titre[l] || o.titre.fr)}</a><br><span style="color:#5b6b73;font-size:14px">${echap(o.entreprise)}${o.lieu ? ' · ' + echap(o.lieu) : ''}</span></li>`).join('');
    const corps = `<p style="margin:0 0 12px">${t.c_hebdo}</p><ul style="padding-left:18px;margin:0 0 16px">${liste}</ul>`;
    try {
      await envoyer(mail, t.s_hebdo.replace('%n', String(pour.length)), gabarit(l, e.prenom ?? '', corps, { url: `${SITE}${prefixe(l)}/stages/`, texte: t.voir_offres }));
      n++;
    } catch (_) { /* on passe au suivant */ }
  }
  return `${n} mails`;
}

async function relance() {
  const maintenant = Date.now();
  let page = 1;
  let n = 0;
  for (;;) {
    const { data } = await sb.auth.admin.listUsers({ page, perPage: 500 });
    const users = data?.users ?? [];
    for (const u of users) {
      const age = (maintenant - new Date(u.created_at).getTime()) / 86400000;
      if (age < 3 || age > 10 || !u.email) continue;
      const { data: e } = await sb.from('etudiants').select('prenom, nom, presentation, cv_nom, langue').eq('id', u.id).maybeSingle();
      // Les comptes entreprises n'ont pas de profil élève : on ne les relance pas.
      const { data: ent } = await sb.from('entreprises_comptes').select('id').eq('id', u.id).maybeSingle();
      if (ent) continue;
      const complet = e && e.prenom && e.nom && e.presentation && e.cv_nom;
      if (complet) continue;
      if (!(await reserver(`relance:${u.id}`, u.id))) continue;
      const l = langueDe(e?.langue ?? u.user_metadata?.langue);
      const t = T[l];
      try {
        await envoyer(u.email, t.s_relance, gabarit(l, e?.prenom ?? '', `<p style="margin:0 0 16px">${t.c_relance}</p>`, { url: `${SITE}${prefixe(l)}/mon-profil/`, texte: t.completer }));
        n++;
      } catch (_) { /* suivant */ }
    }
    if (users.length < 500) break;
    page++;
  }
  return `${n} mails`;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('', { status: 405 });
  const { data: bon } = await sb.rpc('jeton_mails');
  if (!bon || req.headers.get('x-impact-jeton') !== bon) return new Response('non autorisé', { status: 401 });
  let corps: { mode?: string; id?: number } = {};
  try { corps = await req.json(); } catch (_) { /* vide */ }
  try {
    let r = 'mode inconnu';
    if (corps.mode === 'statut' && corps.id) r = await statut(Number(corps.id));
    else if (corps.mode === 'hebdo') r = await hebdo();
    else if (corps.mode === 'relance') r = await relance();
    return new Response(JSON.stringify({ ok: true, r }), { headers: { 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
