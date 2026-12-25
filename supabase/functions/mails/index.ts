// Fonction Supabase « mails » : les mails automatiques envoyés aux élèves, depuis contact@impactestp.fr.
// Appelée seulement par la base (déclencheur et tâches programmées du script 05), avec un jeton secret.
//   mode "statut"  : le statut d'une candidature a changé (transmise, entretien, retenue, non retenue)
//   mode "hebdo"   : lundi matin, les nouvelles offres qui correspondent à la recherche de l'élève
//   mode "ecole"   : lien de confirmation de l'adresse d'école
//   mode "mentorat" : nouvelle demande de mentorat (pilote), alerte à contact@
//   mode "relance" : une seule fois, 3 jours après l'inscription, si le profil n'est pas complet
//   mode "question_reponse"    : l'entreprise a répondu à la question d'un élève (SQL 16)
//   mode "question_entreprise" : Impact a publié une question, l'entreprise est invitée à répondre (SQL 16)
//   mode "abonnes"             : actualité ou recrutement d'une entreprise suivie, aux abonnés (SQL 16)
//   mode "bilan"                : 28 janvier et 28 mai, bilan du semestre aux admins de chaque asso, sauf le BDE (SQL 47)
//   mode "inactifs"            : chaque nuit, prévient les comptes inactifs depuis 23 mois, supprime ceux de 24 mois déjà prévenus (SQL 61)
//   mode "asso_demande" / "asso_valide" : demande d'accès asso (alerte à contact@), puis accès validé (mail au membre) (SQL 18)
// Réglage : Edge Functions > Secrets.
//   Envoi par Brevo (recommandé, domaine signé DKIM, accepté par iCloud) : BREVO_SMTP_USER = identifiant SMTP Brevo,
//   BREVO_SMTP_KEY = clé SMTP Brevo (Brevo > SMTP & API > SMTP). Sans ces deux secrets : boîte OVH avec SMTP_PASS.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@6.9.16';

const SITE = 'https://impactestp.fr';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const BREVO_USER = Deno.env.get('BREVO_SMTP_USER') ?? '';
const BREVO_KEY = Deno.env.get('BREVO_SMTP_KEY') ?? '';
const smtp = BREVO_USER && BREVO_KEY
  ? nodemailer.createTransport({ host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true, auth: { user: BREVO_USER, pass: BREVO_KEY } })
  : nodemailer.createTransport({ host: 'ssl0.ovh.net', port: 465, secure: true, auth: { user: 'contact@impactestp.fr', pass: Deno.env.get('SMTP_PASS') ?? '' } });

type Langue = 'fr' | 'en' | 'it' | 'de';
const prefixe = (l: Langue) => (l === 'fr' ? '' : '/' + l);
const echap = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const T: Record<Langue, Record<string, string>> = {
  fr: {
    s_rappel: 'Demain : %e', c_rappel: "Petit rappel : tu as prévu d'aller à <b>%e</b> demain%l. Pense à préparer quelques questions et ton CV, et passe nous dire bonjour si Impact est sur place !", voir_evt: "Voir l'évènement",
    s_reponse: 'Nouvelle réponse à ton sujet « %t »', c_reponse: 'Un élève a répondu à ton sujet <b>« %t »</b> sur le forum Impact :', voir_sujet: 'Lire la réponse',
    forum_titre: 'Ça discute sur le forum', voir_forum: 'Aller sur le forum',
    bonjour: 'Bonjour %p,', bonjour_seul: 'Bonjour,',
    pied: 'Tu reçois ce mail parce que tu as un compte élève sur impactestp.fr.', gerer: 'Gérer mes mails',
    voir_cand: 'Voir mes candidatures', voir_offres: 'Voir les offres', completer: 'Compléter mon profil',
    s_transmise: 'Ta candidature pour %c a été transmise', c_transmise: "Bonne nouvelle : Impact a relu ta candidature pour <b>%c</b> et l'a transmise à l'entreprise. Tu seras prévenu dès qu'elle répond.",
    s_entretien: '%c veut te rencontrer', c_entretien: "<b>%c</b> souhaite te rencontrer pour un entretien. L'entreprise ou Impact te contacte très vite pour fixer la date. Pense à revoir l'interview de l'entreprise sur le site avant le rendez-vous.",
    s_retenue: 'Félicitations, %c a retenu ta candidature', c_retenue: '<b>%c</b> a retenu ta candidature. Bravo ! Tiens-nous au courant de la suite, on adore raconter ce genre d’histoires.',
    s_non_retenue: 'Ta candidature pour %c', c_non_retenue: "<b>%c</b> n'a pas retenu ta candidature cette fois. Ne lâche rien : de nouvelles offres arrivent chaque semaine, et ton profil reste visible pour les autres entreprises si tu l'as choisi.",
    s_hebdo: '%n nouvelle(s) offre(s) pour toi', c_hebdo: 'Voici les nouvelles offres publiées sur Impact ESTP cette semaine qui correspondent à ta recherche :',
    s_relance: 'Ton profil Impact est presque prêt', c_relance: "Tu as créé ton compte Impact il y a quelques jours, mais ton profil n'est pas encore complet. Il ne manque que quelques minutes : un profil complet te permet de postuler en un clic aux offres et aux entreprises des interviews.",
  },
  en: {
    s_rappel: 'Tomorrow: %e', c_rappel: 'Quick reminder: you planned to go to <b>%e</b> tomorrow%l. Prepare a few questions and your CV, and come say hi if Impact is there!', voir_evt: 'See the event',
    s_reponse: 'New reply to your topic "%t"', c_reponse: 'A student replied to your topic <b>"%t"</b> on the Impact forum:', voir_sujet: 'Read the reply',
    forum_titre: 'Hot on the forum', voir_forum: 'Go to the forum',
    bonjour: 'Hi %p,', bonjour_seul: 'Hi,',
    pied: 'You are receiving this email because you have a student account on impactestp.fr.', gerer: 'Manage my emails',
    voir_cand: 'See my applications', voir_offres: 'See the offers', completer: 'Complete my profile',
    s_transmise: 'Your application to %c has been passed on', c_transmise: 'Good news: Impact reviewed your application to <b>%c</b> and passed it on to the company. We will let you know as soon as they reply.',
    s_entretien: '%c wants to meet you', c_entretien: '<b>%c</b> would like to meet you for an interview. The company or Impact will contact you very soon to set a date. Watch the company’s interview on our site before the meeting.',
    s_retenue: 'Congratulations, %c selected you', c_retenue: '<b>%c</b> selected your application. Well done! Keep us posted, we love telling these stories.',
    s_non_retenue: 'Your application to %c', c_non_retenue: '<b>%c</b> did not select your application this time. Keep going: new offers arrive every week, and your profile stays visible to other companies if you chose so.',
    s_hebdo: '%n new offer(s) for you', c_hebdo: 'Here are the new offers published on Impact ESTP this week that match your search:',
    s_relance: 'Your Impact profile is almost ready', c_relance: 'You created your Impact account a few days ago, but your profile is not complete yet. It only takes a few minutes: a complete profile lets you apply in one click to offers and to the companies in our interviews.',
  },
  it: {
    s_rappel: 'Domani: %e', c_rappel: 'Piccolo promemoria: hai previsto di andare a <b>%e</b> domani%l. Prepara qualche domanda e il tuo CV, e passa a salutarci se Impact è presente!', voir_evt: "Vedi l'evento",
    s_reponse: 'Nuova risposta al tuo argomento « %t »', c_reponse: 'Uno studente ha risposto al tuo argomento <b>« %t »</b> sul forum Impact:', voir_sujet: 'Leggi la risposta',
    forum_titre: 'Se ne parla sul forum', voir_forum: 'Vai al forum',
    bonjour: 'Ciao %p,', bonjour_seul: 'Ciao,',
    pied: 'Ricevi questa e-mail perché hai un account studente su impactestp.fr.', gerer: 'Gestisci le mie e-mail',
    voir_cand: 'Vedi le mie candidature', voir_offres: 'Vedi le offerte', completer: 'Completa il mio profilo',
    s_transmise: 'La tua candidatura per %c è stata trasmessa', c_transmise: "Buone notizie: Impact ha riletto la tua candidatura per <b>%c</b> e l'ha trasmessa all'azienda. Ti avviseremo appena risponde.",
    s_entretien: '%c vuole incontrarti', c_entretien: "<b>%c</b> vorrebbe incontrarti per un colloquio. L'azienda o Impact ti contatterà a breve per fissare la data. Riguarda l'intervista dell'azienda sul sito prima dell'incontro.",
    s_retenue: 'Complimenti, %c ha scelto la tua candidatura', c_retenue: '<b>%c</b> ha scelto la tua candidatura. Bravo! Tienici aggiornati, adoriamo raccontare queste storie.',
    s_non_retenue: 'La tua candidatura per %c', c_non_retenue: '<b>%c</b> non ha scelto la tua candidatura questa volta. Non mollare: ogni settimana arrivano nuove offerte, e il tuo profilo resta visibile alle altre aziende se l’hai scelto.',
    s_hebdo: '%n nuova/e offerta/e per te', c_hebdo: 'Ecco le nuove offerte pubblicate su Impact ESTP questa settimana in linea con la tua ricerca:',
    s_relance: 'Il tuo profilo Impact è quasi pronto', c_relance: 'Hai creato il tuo account Impact qualche giorno fa, ma il tuo profilo non è ancora completo. Bastano pochi minuti: con un profilo completo puoi candidarti in un clic alle offerte e alle aziende delle interviste.',
  },
  de: {
    s_rappel: 'Morgen: %e', c_rappel: 'Kleine Erinnerung: Du wolltest morgen zu <b>%e</b>%l. Bereite ein paar Fragen und deinen Lebenslauf vor und sag Hallo, wenn Impact vor Ort ist!', voir_evt: 'Zur Veranstaltung',
    s_reponse: 'Neue Antwort auf dein Thema „%t“', c_reponse: 'Jemand hat auf dein Thema <b>„%t“</b> im Impact-Forum geantwortet:', voir_sujet: 'Antwort lesen',
    forum_titre: 'Gerade im Forum', voir_forum: 'Zum Forum',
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

const envoyer = async (a: string, sujet: string, html: string, repondreA?: string) => {
  await smtp.sendMail({ from: 'Impact ESTP <contact@impactestp.fr>', to: a, subject: sujet, html, ...(repondreA ? { replyTo: repondreA } : {}) });
};

// Note un envoi une seule fois ; renvoie false si ce mail est déjà parti.
const reserver = async (cle: string, etudiant_id: string) => {
  const { error } = await sb.from('mails_envoyes').insert({ cle, etudiant_id });
  return !error;
};

// Comptes de démonstration (fonction « demo ») : ces adresses n'existent pas, on ne leur écrit jamais.
const estDemo = (mail: string) => /^demo\.[a-z]+@impactestp\.fr$/i.test(mail);
const mailDe = async (id: string) => {
  const { data } = await sb.auth.admin.getUserById(id);
  const mail = data?.user?.email ?? '';
  return estDemo(mail) ? '' : mail;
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
const CLES: Record<string, string> = { Stage: 'stage', 'Stage 1A': 'stage', 'Stage 2A': 'stage', TFE: 'stage', Alternance: 'alternance', 'Premier emploi': 'emploi' };

async function hebdo() {
  const r = await fetch(`${SITE}/offres.json`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!r.ok) return 'flux indisponible';
  const offres: Offre[] = await r.json();
  // Offres envoyées par les entreprises via l'API (supabase/17-api-offres.sql), si la table existe.
  const { data: api } = await sb.from('offres_api').select('id, entreprise_id, entreprise, titre, titre_en, type, lieu, expire_le').eq('statut', 'publiee');
  const aujourdhui = new Date().toISOString().slice(0, 10);
  for (const o of api ?? []) {
    if (o.expire_le && o.expire_le < aujourdhui) continue;
    const en = o.titre_en || o.titre;
    offres.push({ id: `offre-api-${o.id}`, cle: o.type === 'alternance' ? 'alternance' : o.type === 'stage' ? 'stage' : 'emploi', entreprise: o.entreprise || o.entreprise_id, titre: { fr: o.titre, en, it: en, de: en }, lieu: o.lieu || '' });
  }
  const { data: connues } = await sb.from('offres_connues').select('id');
  const deja = new Set((connues ?? []).map((o) => o.id));
  const nouvelles = offres.filter((o) => !deja.has(o.id));
  if (nouvelles.length) await sb.from('offres_connues').upsert(nouvelles.map((o) => ({ id: o.id })));
  // Premier passage : on enregistre les offres existantes sans rien envoyer.
  const premier = deja.size === 0;
  // Les fils du forum les plus actifs de la semaine.
  const { data: fils } = await sb.from('forum_sujets').select('id, titre, nb_reponses').eq('statut', 'publie')
    .gte('derniere_activite', new Date(Date.now() - 7 * 86400000).toISOString()).order('nb_reponses', { ascending: false }).limit(3);
  const top = (fils ?? []).filter((f) => f.nb_reponses > 0);
  if (premier && !top.length) return `rien (${nouvelles.length} enregistrées)`;
  const offresDuJour = premier ? [] : nouvelles;
  if (!offresDuJour.length && !top.length) return 'rien';
  const semaine = new Date().toISOString().slice(0, 10);
  const { data: eleves } = await sb.from('etudiants').select('id, prenom, langue, recherche').eq('alerte_offres', true);
  let n = 0;
  for (const e of eleves ?? []) {
    const veut = (e.recherche ?? []).map((x: string) => CLES[x]).filter(Boolean);
    const pour = veut.length ? offresDuJour.filter((o) => veut.includes(o.cle)) : offresDuJour;
    if (!pour.length && !top.length) continue;
    if (!(await reserver(`hebdo:${semaine}:${e.id}`, e.id))) continue;
    const mail = await mailDe(e.id);
    if (!mail) continue;
    const l = langueDe(e.langue);
    const t = T[l];
    const liste = pour.slice(0, 8).map((o) => `<li style="margin:0 0 10px"><a href="${SITE}${prefixe(l)}/stages/#${encodeURIComponent(o.id)}" style="color:#0e3b4a;font-weight:600">${echap(o.titre[l] || o.titre.fr)}</a><br><span style="color:#5b6b73;font-size:14px">${echap(o.entreprise)}${o.lieu ? ' · ' + echap(o.lieu) : ''}</span></li>`).join('');
    const forum = top.length ? `<p style="margin:16px 0 8px;font-weight:600">${t.forum_titre}</p><ul style="padding-left:18px;margin:0 0 16px">${top.map((f) => `<li style="margin:0 0 8px"><a href="${SITE}${prefixe(l)}/forum/?s=${f.id}" style="color:#0e3b4a">${echap(f.titre)}</a> <span style="color:#5b6b73;font-size:14px">(${f.nb_reponses})</span></li>`).join('')}</ul>` : '';
    const corps = (pour.length ? `<p style="margin:0 0 12px">${t.c_hebdo}</p><ul style="padding-left:18px;margin:0 0 16px">${liste}</ul>` : '') + forum;
    try {
      const sujet = pour.length ? t.s_hebdo.replace('%n', String(pour.length)) : t.forum_titre;
      await envoyer(mail, sujet, gabarit(l, e.prenom ?? '', corps, pour.length ? { url: `${SITE}${prefixe(l)}/stages/`, texte: t.voir_offres } : { url: `${SITE}${prefixe(l)}/forum/`, texte: t.voir_forum }));
      n++;
    } catch (_) { /* on passe au suivant */ }
  }
  return `${n} mails`;
}

// Rappel la veille d'un évènement où l'élève a cliqué « J'y vais » (lancé avec la relance quotidienne).
async function rappels() {
  const r = await fetch(`${SITE}/evenements.json`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!r.ok) return 0;
  const evts: { id: string; debut: string; titre: Record<Langue, string>; ville: string; lien: string }[] = await r.json();
  const demain = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  let n = 0;
  for (const e of evts.filter((x) => x.debut === demain)) {
    const { data: inscrits } = await sb.from('evenements_participants').select('etudiant_id').eq('evenement_id', e.id);
    for (const i of inscrits ?? []) {
      if (!(await reserver(`rappel:${e.id}:${i.etudiant_id}`, i.etudiant_id))) continue;
      const { data: el } = await sb.from('etudiants').select('prenom, langue').eq('id', i.etudiant_id).maybeSingle();
      const mail = await mailDe(i.etudiant_id);
      if (!mail) continue;
      const l = langueDe(el?.langue);
      const t = T[l];
      const titre = e.titre[l] || e.titre.fr;
      const corps = `<p style="margin:0 0 16px">${t.c_rappel.replace('%e', echap(titre)).replace('%l', e.ville ? ' (' + echap(e.ville) + ')' : '')}</p>`;
      try {
        await envoyer(mail, t.s_rappel.replace('%e', titre), gabarit(l, el?.prenom ?? '', corps, { url: `${SITE}${prefixe(l)}/evenements/#evt-${e.id}`, texte: t.voir_evt }));
        n++;
      } catch (_) { /* suivant */ }
    }
  }
  return n;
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
      if (age < 3 || age > 10 || !u.email || estDemo(u.email)) continue;
      const { data: e } = await sb.from('etudiants').select('prenom, nom, presentation, cv_nom, langue').eq('id', u.id).maybeSingle();
      // Les comptes entreprises n'ont pas de profil élève : on ne les relance pas.
      const { data: ent } = await sb.from('entreprises_comptes').select('id').eq('id', u.id).maybeSingle();
      if (ent) continue;
      // Équipes de l'école (partie Administration) : pas de profil élève à compléter.
      const acces = await Promise.all(['admin_roles', 'admin_demandes', 'admin_outils', 'admin_salles'].map((table) =>
        sb.from(table).select('user_id').eq('user_id', u.id).limit(1)));
      if (acces.some((r) => r.data?.length)) continue;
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

async function reponse(id: number) {
  const { data: r } = await sb.from('forum_reponses').select('id, sujet_id, auteur, texte, statut').eq('id', id).maybeSingle();
  if (!r || r.statut !== 'publie') return 'rien';
  const { data: s } = await sb.from('forum_sujets').select('id, auteur, titre').eq('id', r.sujet_id).maybeSingle();
  if (!s || s.auteur === r.auteur) return 'rien';
  // Au plus un mail par sujet et par heure, pour ne pas noyer l'auteur.
  const heure = new Date().toISOString().slice(0, 13);
  if (!(await reserver(`reponse:${s.id}:${heure}`, s.auteur))) return 'deja';
  const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', s.auteur).maybeSingle();
  const mail = await mailDe(s.auteur);
  if (!mail) return 'sans mail';
  const l = langueDe(e?.langue);
  const t = T[l];
  const extrait = echap(r.texte.length > 280 ? r.texte.slice(0, 280) + '…' : r.texte);
  const corps = `<p style="margin:0 0 12px">${t.c_reponse.replace('%t', echap(s.titre))}</p><blockquote style="margin:0 0 16px;padding:10px 14px;border-left:3px solid #5c9d3d;background:#f3f7f1;color:#14202b">${extrait}</blockquote>`;
  await envoyer(mail, t.s_reponse.replace('%t', s.titre), gabarit(l, e?.prenom ?? '', corps, { url: `${SITE}${prefixe(l)}/forum/?s=${s.id}`, texte: t.voir_sujet }));
  return 'envoye';
}

// Alerte à Impact : un message attend la validation (ou vient d'être masqué). Au plus une alerte par heure.
async function moderation() {
  const heure = new Date().toISOString().slice(0, 13);
  if (!(await reserver(`moderation:${heure}`, null as unknown as string))) return 'deja';
  const { count: a } = await sb.from('forum_sujets').select('id', { count: 'exact', head: true }).neq('statut', 'publie');
  const { count: b } = await sb.from('forum_reponses').select('id', { count: 'exact', head: true }).neq('statut', 'publie');
  // Commentaires des réels (SQL 21) : la table peut ne pas encore exister.
  const { count: c, error: ec } = await sb.from('reels_commentaires').select('id', { count: 'exact', head: true }).eq('statut', 'en_attente');
  const nr = ec ? 0 : (c ?? 0);
  // Retours de stage (SQL 27) : la table peut ne pas encore exister.
  const { count: rs, error: ers } = await sb.from('retours_stage').select('id', { count: 'exact', head: true }).eq('statut', 'en_attente');
  const nrs = ers ? 0 : (rs ?? 0);
  // Entraide (SQL 48) : annonces et fiches masquées après 3 signalements. La vue peut ne pas encore exister.
  const { count: ea, error: eea } = await sb.from('entraide_a_revoir').select('id', { count: 'exact', head: true });
  const nea = eea ? 0 : (ea ?? 0);
  const n = (a ?? 0) + (b ?? 0);
  if (!n && !nr && !nrs && !nea) return 'rien';
  if (nea) await envoyer('contact@impactestp.fr', `Entraide : ${nea} annonce(s) ou fiche(s) signalée(s)`,
    gabarit('fr', '', `<p style="margin:0 0 16px">${nea} annonce(s) de logement ou fiche(s) ont été masquées après 3 signalements.</p><p style="margin:0 0 16px">Dans Supabase : <b>SQL Editor</b> > <code>select * from entraide_a_revoir;</code>, puis Table Editor > <b>entraide_logements</b> ou <b>entraide_fiches</b> : remets <b>statut</b> sur <b>publie</b> si c'est correct, ou supprime la ligne.</p>`,
      { url: 'https://supabase.com/dashboard/project/unongkmijrgveiwumrmt/editor', texte: 'Ouvrir Supabase' }));
  if (nrs) await envoyer('contact@impactestp.fr', `Retours de stage : ${nrs} à relire`,
    gabarit('fr', '', `<p style="margin:0 0 16px">${nrs} retour(s) de stage attendent ta relecture.</p><p style="margin:0 0 16px">Dans Supabase : <b>SQL Editor</b> > <code>select * from retours_a_relire;</code>, puis Table Editor > <b>retours_stage</b> : mets <b>statut</b> sur <b>publie</b> (la gratification part aussi dans le baromètre) ou <b>refuse</b>.</p>`,
      { url: 'https://supabase.com/dashboard/project/unongkmijrgveiwumrmt/editor', texte: 'Ouvrir Supabase' }));
  if (nr) await envoyer('contact@impactestp.fr', `Réels : ${nr} commentaire(s) à valider`,
    gabarit('fr', '', `<p style="margin:0 0 16px">${nr} commentaire(s) de réels attendent ta décision.</p><p style="margin:0 0 16px">Dans Supabase : Table Editor > <b>reels_commentaires</b> : mets <b>statut</b> sur <b>publie</b> pour publier, ou <b>masque</b>.</p>`,
      { url: 'https://supabase.com/dashboard/project/unongkmijrgveiwumrmt/editor', texte: 'Ouvrir Supabase' }));
  if (!n) return 'envoye';
  await envoyer('contact@impactestp.fr', `Forum : ${n} message(s) à regarder`,
    gabarit('fr', '', `<p style="margin:0 0 16px">${n} message(s) du forum attendent ta décision (à valider, ou masqués après 3 signalements).</p><p style="margin:0 0 16px">Dans Supabase : <b>SQL Editor</b> > <code>select * from forum_a_valider;</code>, puis Table Editor > <b>forum_sujets</b> ou <b>forum_reponses</b> : mets <b>statut</b> sur <b>publie</b> pour valider, ou laisse <b>masque</b>.</p>`,
      { url: 'https://supabase.com/dashboard/project/unongkmijrgveiwumrmt/editor', texte: 'Ouvrir Supabase' }));
  return 'envoye';
}

// Assos (SQL 18) : alerte à Impact pour chaque demande d'accès, puis mail au membre une fois validé.
async function assoDemande(id: number) {
  if (!(await reserver(`asso_demande:${id}`, null as unknown as string))) return 'deja';
  const { data: d } = await sb.from('assos_demandes').select('*').eq('id', id).maybeSingle();
  if (!d) return 'introuvable';
  const { data: e } = await sb.from('etudiants').select('prenom, nom').eq('id', d.membre_id).maybeSingle();
  const mail = await mailDe(d.membre_id);
  const qui = e ? `${echap(e.prenom ?? '')} ${echap(e.nom ?? '')}` : 'un élève';
  let asso = d.nom_asso || '';
  if (d.asso_id) {
    const { data: a } = await sb.from('assos').select('nom').eq('id', d.asso_id).maybeSingle();
    asso = a?.nom || d.asso_id;
  }
  await envoyer('contact@impactestp.fr', `Asso : demande d'accès (${asso})`,
    gabarit('fr', '', `<p style="margin:0 0 16px">${qui} (${echap(mail)}) demande à publier les évènements de <b>${echap(asso)}</b>${d.role ? ` (rôle : ${echap(d.role)})` : ''}.</p>${d.email_asso ? `<p style="margin:0 0 16px">Mail de l'asso : <b>${echap(d.email_asso)}</b></p>` : `<p style="margin:0 0 16px"><b>Pas de mail d'asso indiqué.</b></p>`}<p style="margin:0 0 16px">Pour valider : Supabase > Table Editor > <b>assos_demandes</b>, ligne ${d.id} : <b>statut</b> = <b>valide</b> (ou <b>refuse</b>). L'asso et l'accès sont créés tout seuls, et la personne reçoit un mail.</p>`,
      { url: 'https://supabase.com/dashboard/project/unongkmijrgveiwumrmt/editor', texte: 'Ouvrir Supabase' }));
  return 'envoye';
}

const PA: Record<string, { s: string; c: string; b: string }> = {
  fr: { s: 'Ton accès asso est prêt', c: 'Tu gères maintenant la page de <b>%a</b> sur Impact.', b: 'Gérer mon asso' },
  en: { s: 'Your club access is ready', c: 'You now manage the <b>%a</b> page on Impact.', b: 'Manage my club' },
  it: { s: 'Il tuo accesso associazione è pronto', c: 'Ora gestisci la pagina di <b>%a</b> su Impact.', b: 'Gestisci la mia associazione' },
  de: { s: 'Dein Vereinszugang ist bereit', c: 'Du verwaltest jetzt die Seite von <b>%a</b> auf Impact.', b: 'Meinen Verein verwalten' },
};
async function assoValide(id: number) {
  if (!(await reserver(`asso_valide:${id}`, null as unknown as string))) return 'deja';
  const { data: d } = await sb.from('assos_demandes').select('id, membre_id, asso_id, nom_asso').eq('id', id).maybeSingle();
  if (!d) return 'introuvable';
  const mail = await mailDe(d.membre_id);
  if (!mail) return 'sans mail';
  const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', d.membre_id).maybeSingle();
  const { data: a } = d.asso_id ? await sb.from('assos').select('nom').eq('id', d.asso_id).maybeSingle() : { data: null };
  const l = langueDe(e?.langue);
  const t = PA[l] ?? PA.fr;
  await envoyer(mail, t.s, gabarit(l, e?.prenom ?? '', `<p style="margin:0 0 16px">${t.c.replace('%a', echap(a?.nom || d.nom_asso || ''))}</p>`,
    { url: `${SITE}${prefixe(l)}/assos/gerer/`, texte: t.b }));
  return 'envoye';
}

// « Ajouter un camarade » (SQL 44) : invitation avec lien (pas encore de compte) ou ajout direct.
const INV: Record<string, { s: string; c: string; r: string; b: string; s2: string; c2: string; b2: string }> = {
  fr: { s: '%p t’ajoute à l’équipe de %a', c: '%p t’ajoute à l’équipe de <b>%a</b> sur Impact ESTP%r. Ouvre le lien et connecte-toi avec ton adresse @estp.fr : tu arrives directement dans l’équipe. Le lien est valable 7 jours.', r: ' (rôle : %t)', b: 'Rejoindre l’équipe', s2: 'Tu fais partie de l’équipe de %a', c2: '%p t’a ajouté(e) à l’équipe de <b>%a</b> sur Impact ESTP%r. Tu retrouves l’asso dans Gérer mon asso.', b2: 'Gérer mon asso' },
  en: { s: '%p adds you to the %a team', c: '%p adds you to the <b>%a</b> team on Impact ESTP%r. Open the link and sign in with your @estp.fr address: you go straight into the team. The link is valid for 7 days.', r: ' (role: %t)', b: 'Join the team', s2: 'You are on the %a team', c2: '%p added you to the <b>%a</b> team on Impact ESTP%r. You will find the club in Manage my club.', b2: 'Manage my club' },
  it: { s: '%p ti aggiunge al team di %a', c: '%p ti aggiunge al team di <b>%a</b> su Impact ESTP%r. Apri il link e accedi con il tuo indirizzo @estp.fr: entri direttamente nel team. Il link è valido 7 giorni.', r: ' (ruolo: %t)', b: 'Entra nel team', s2: 'Fai parte del team di %a', c2: '%p ti ha aggiunto al team di <b>%a</b> su Impact ESTP%r. Trovi l’associazione in Gestisci la mia associazione.', b2: 'Gestisci la mia associazione' },
  de: { s: '%p fügt dich zum Team von %a hinzu', c: '%p fügt dich zum Team von <b>%a</b> auf Impact ESTP hinzu%r. Öffne den Link und melde dich mit deiner @estp.fr-Adresse an: Du landest direkt im Team. Der Link ist 7 Tage gültig.', r: ' (Rolle: %t)', b: 'Dem Team beitreten', s2: 'Du bist im Team von %a', c2: '%p hat dich zum Team von <b>%a</b> auf Impact ESTP hinzugefügt%r. Du findest den Verein unter Meinen Verein verwalten.', b2: 'Meinen Verein verwalten' },
};
async function assoInvitation(id: number) {
  if (!(await reserver(`asso_invitation:${id}`, null as unknown as string))) return 'deja';
  const { data: m } = await sb.from('assos_invitations_mails').select('*').eq('id', id).maybeSingle();
  if (!m) return 'introuvable';
  const { data: a } = await sb.from('assos').select('nom').eq('id', m.asso_id).maybeSingle();
  const { data: qui } = m.cree_par ? await sb.from('etudiants').select('prenom, nom').eq('id', m.cree_par).maybeSingle() : { data: null };
  const nomQui = [qui?.prenom, qui?.nom].filter(Boolean).join(' ') || 'Le bureau';
  const asso = a?.nom || m.asso_id;
  let l: Langue = 'fr', prenom = '', mail = m.email as string;
  if (m.type === 'ajout' && m.membre_id) {
    const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', m.membre_id).maybeSingle();
    l = langueDe(e?.langue); prenom = e?.prenom ?? '';
    mail = (await mailDe(m.membre_id)) || mail;
  }
  const t = INV[l] ?? INV.fr;
  const role = m.titre ? t.r.replace('%t', echap(m.titre)) : '';
  const fin = (x: string) => x.replace('%p', echap(nomQui)).replace('%a', echap(asso)).replace('%r', role);
  if (m.type === 'invitation') {
    if (!m.code || !/^[A-Za-z0-9]{10,40}$/.test(m.code)) return 'sans code';
    await envoyer(mail, t.s.replace('%p', nomQui).replace('%a', asso), gabarit(l, '', `<p style="margin:0 0 16px">${fin(t.c)}</p>`,
      { url: `${SITE}/assos/rejoindre/?c=${encodeURIComponent(m.code)}`, texte: t.b }));
  } else {
    await envoyer(mail, t.s2.replace('%a', asso), gabarit(l, prenom, `<p style="margin:0 0 16px">${fin(t.c2)}</p>`,
      { url: `${SITE}${prefixe(l)}/assos/gerer/`, texte: t.b2 }));
  }
  return 'envoye';
}

// Bilan du semestre (SQL 47, Timo 22 déc.) : fin janvier (depuis le 1er sept.) et fin mai (depuis le 1er févr.),
// aux admins de chaque asso pour leur asso seulement. Jamais au BDE (catégorie « bde »).
const BIL: Record<Langue, Record<string, string>> = {
  fr: { s: 'Le bilan du semestre de %a', c: 'Voici ce que <b>%a</b> a fait sur Impact depuis le %d.', vues: 'vues de la page', ab: 'nouveaux abonnés', ab_t: '%n abonnés en tout', ev: 'évènements', ins: 'inscrits', venus: 'venus', avis: 'ont aimé', sp: 'sponsors signés', top: 'Évènement le plus suivi : %e', rien: 'Pas encore d’évènement ce semestre : publie le prochain dans Gérer mon asso, il arrive dans l’agenda des élèves.', prive: 'Ce bilan est envoyé seulement au bureau de l’asso.', b: 'Ouvrir le tableau de bord' },
  en: { s: '%a: your semester report', c: 'Here is what <b>%a</b> did on Impact since %d.', vues: 'page views', ab: 'new followers', ab_t: '%n followers in total', ev: 'events', ins: 'sign-ups', venus: 'attended', avis: 'liked it', sp: 'sponsors signed', top: 'Most popular event: %e', rien: 'No event yet this semester: publish the next one in Manage my club, it goes straight to students’ calendars.', prive: 'This report is only sent to the club’s board.', b: 'Open the dashboard' },
  it: { s: '%a: il bilancio del semestre', c: 'Ecco cosa ha fatto <b>%a</b> su Impact dal %d.', vues: 'visite alla pagina', ab: 'nuovi follower', ab_t: '%n follower in tutto', ev: 'eventi', ins: 'iscritti', venus: 'presenti', avis: 'è piaciuto', sp: 'sponsor firmati', top: 'Evento più seguito: %e', rien: 'Ancora nessun evento questo semestre: pubblica il prossimo in Gestisci la mia associazione, arriva nell’agenda degli studenti.', prive: 'Questo bilancio è inviato solo al direttivo dell’associazione.', b: 'Apri la dashboard' },
  de: { s: '%a: dein Semesterbericht', c: 'Das hat <b>%a</b> seit dem %d auf Impact gemacht.', vues: 'Seitenaufrufe', ab: 'neue Follower', ab_t: '%n Follower insgesamt', ev: 'Veranstaltungen', ins: 'Anmeldungen', venus: 'erschienen', avis: 'hat es gefallen', sp: 'Sponsoren unterschrieben', top: 'Beliebteste Veranstaltung: %e', rien: 'Noch keine Veranstaltung in diesem Semester: Veröffentliche die nächste unter „Meinen Verein verwalten“, sie landet direkt im Kalender der Studierenden.', prive: 'Dieser Bericht geht nur an den Vorstand des Vereins.', b: 'Dashboard öffnen' },
};
const LOCALE: Record<Langue, string> = { fr: 'fr-FR', en: 'en-GB', it: 'it-IT', de: 'de-DE' };
async function bilan() {
  const maintenant = new Date();
  const an = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric' }).format(maintenant));
  const mois = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', month: 'numeric' }).format(maintenant));
  // Janvier (et automne) : depuis le 1er septembre ; de février à août : depuis le 1er février.
  const debut = mois >= 2 && mois <= 8 ? new Date(Date.UTC(an, 1, 1)) : new Date(Date.UTC(mois >= 9 ? an : an - 1, 8, 1));
  const periode = `${an}-${String(mois).padStart(2, '0')}`;
  const { data: assos } = await sb.from('assos').select('id, nom, categorie').eq('active', true);
  let n = 0;
  for (const a of assos ?? []) {
    if (a.categorie === 'bde') continue;
    const { data: admins } = await sb.from('assos_membres').select('membre_id').eq('asso_id', a.id).eq('admin', true);
    if (!(admins ?? []).length) continue;
    const { data: b, error } = await sb.rpc('asso_bilan', { p_asso: a.id, p_debut: debut.toISOString(), p_fin: maintenant.toISOString() });
    if (error || !b) { console.error('bilan', a.id, error); continue; }
    for (const m of admins ?? []) {
      if (!(await reserver(`bilan:${a.id}:${periode}:${m.membre_id}`, m.membre_id))) continue;
      const mail = await mailDe(m.membre_id);
      if (!mail) continue;
      const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', m.membre_id).maybeSingle();
      const l = langueDe(e?.langue);
      const t = BIL[l];
      const fmt = new Intl.NumberFormat(LOCALE[l]);
      const case_ = (v: number, lib: string) => `<td style="padding:10px 8px;text-align:center;border-left:3px solid #7ac25b;background:#f3f5f4;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0e3b4a">${fmt.format(Number(v) || 0)}</div><div style="font-size:12px;color:#5b6b73">${echap(lib)}</div></td>`;
      const lignes = [
        [case_(b.vues, t.vues), case_(b.abonnes_gagnes, t.ab), case_(b.evenements, t.ev)],
        [case_(b.inscrits, t.ins), case_(b.venus, t.venus), b.avis ? case_(Math.round((100 * b.avis_oui) / b.avis), '% ' + t.avis) : case_(b.sponsors, t.sp + ' (€)')],
      ].map((r) => `<tr>${r.join('<td style="width:8px"></td>')}</tr>`).join('<tr><td style="height:8px"></td></tr>');
      const dateDebut = new Intl.DateTimeFormat(LOCALE[l], { day: 'numeric', month: 'long' }).format(debut);
      const corps = `<p style="margin:0 0 16px">${t.c.replace('%a', echap(a.nom)).replace('%d', echap(dateDebut))}</p>`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">${lignes}</table>`
        + `<p style="margin:0 0 8px;color:#5b6b73;font-size:14px">${echap(t.ab_t.replace('%n', fmt.format(Number(b.abonnes) || 0)))}</p>`
        + (b.top ? `<p style="margin:0 0 16px">${echap(t.top.replace('%e', String(b.top)))}</p>` : `<p style="margin:0 0 16px">${echap(t.rien)}</p>`)
        + `<p style="margin:0 0 8px;color:#5b6b73;font-size:13px">${echap(t.prive)}</p>`;
      await envoyer(mail, t.s.replace('%a', a.nom), gabarit(l, e?.prenom ?? '', corps, { url: `${SITE}${prefixe(l)}/assos/gerer/`, texte: t.b }));
      n++;
    }
  }
  return `${n} bilan(s)`;
}

// Mentorat (pilote) : alerte à Impact pour chaque nouvelle demande d'un élève.
async function mentorat(id: number) {
  if (!(await reserver(`mentorat:${id}`, null as unknown as string))) return 'deja';
  const { data: d } = await sb.from('mentorat_demandes').select('id, domaine, message, etudiant_id').eq('id', id).maybeSingle();
  if (!d) return 'introuvable';
  const { data: e } = await sb.from('etudiants').select('prenom, nom').eq('id', d.etudiant_id).maybeSingle();
  const qui = e ? `${echap(e.prenom ?? '')} ${echap(e.nom ?? '')}` : 'un élève';
  await envoyer('contact@impactestp.fr', `Mentorat : nouvelle demande (${d.domaine || 'sans domaine'})`,
    gabarit('fr', '', `<p style="margin:0 0 16px">Nouvelle demande de mentorat de ${qui}.</p><p style="margin:0 0 8px"><b>Domaine :</b> ${echap(d.domaine || '-')}</p><p style="margin:0 0 16px;white-space:pre-wrap">${echap(d.message)}</p><p style="margin:0 0 16px">Trouve un professionnel d'accord pour l'échange, mets-les en contact, puis change le <b>statut</b> dans Table Editor > <b>mentorat_demandes</b> (transmise, faite ou refusee).</p>`,
      { url: 'https://supabase.com/dashboard/project/unongkmijrgveiwumrmt/editor', texte: 'Ouvrir Supabase' }));
  return 'envoye';
}

// Adresse d'école : lien de confirmation envoyé à l'adresse d'école de l'élève (pas à son adresse de connexion).
const ECOLE = {
  fr: { s: 'Confirme ton adresse d’école', c: 'Clique sur le bouton pour confirmer que cette adresse est bien celle de ton école. Tu auras alors accès au forum et au baromètre d’Impact ESTP. Le lien est valable 3 jours.', b: 'Confirmer mon adresse' },
  en: { s: 'Confirm your school email', c: 'Click the button to confirm that this is your school address. You will then get access to the Impact ESTP forum and barometer. The link is valid for 3 days.', b: 'Confirm my address' },
  it: { s: 'Conferma la tua email della scuola', c: 'Clicca sul pulsante per confermare che questo è il tuo indirizzo della scuola. Avrai così accesso al forum e al barometro di Impact ESTP. Il link è valido 3 giorni.', b: 'Conferma il mio indirizzo' },
  de: { s: 'Bestätige deine Hochschul-E-Mail', c: 'Klicke auf den Button, um zu bestätigen, dass dies deine Hochschuladresse ist. Danach hast du Zugang zum Forum und zum Barometer von Impact ESTP. Der Link ist 3 Tage gültig.', b: 'Adresse bestätigen' },
};
// ---------- Pages entreprise (SQL 14 et 16) ----------
let nomsEntreprises: Record<string, string> | null = null;
const nomEntreprise = async (slug: string) => {
  if (!nomsEntreprises) {
    try {
      const r = await fetch(`${SITE}/entreprises.json`, { headers: { 'Cache-Control': 'no-cache' } });
      nomsEntreprises = r.ok ? await r.json() : {};
    } catch (_) { nomsEntreprises = {}; }
  }
  return nomsEntreprises?.[slug] || slug.split('-').map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(' ');
};
const ficheUrl = (l: Langue, slug: string, ancre = '') => `${SITE}${prefixe(l)}/entreprises/${encodeURIComponent(slug)}/${ancre}`;
const citation = (txt: string, max = 400) =>
  `<blockquote style="margin:0 0 16px;padding:10px 14px;border-left:3px solid #5c9d3d;background:#f3f7f1;color:#14202b;white-space:pre-wrap">${echap(txt.length > max ? txt.slice(0, max) + '…' : txt)}</blockquote>`;

const PE = {
  fr: {
    s_rep: '%c a répondu à ta question', c_rep: '<b>%c</b> a répondu à la question que tu as posée sur sa page Impact :', q: 'Ta question', r: 'Sa réponse', b_rep: 'Voir la page',
    s_abo: 'Du nouveau chez %c', c_actu: '<b>%c</b>, que tu suis sur Impact, a publié une actualité :', c_recrut: "<b>%c</b>, que tu suis sur Impact, a mis à jour ce qu'elle recherche :", b_abo: 'Voir la page', stop: 'Tu reçois ce mail parce que tu suis %c. Pour ne plus le recevoir, clique sur « Ne plus suivre » sur sa page.',
  },
  en: {
    s_rep: '%c answered your question', c_rep: '<b>%c</b> answered the question you asked on its Impact page:', q: 'Your question', r: 'Their answer', b_rep: 'See the page',
    s_abo: 'News from %c', c_actu: '<b>%c</b>, which you follow on Impact, posted news:', c_recrut: '<b>%c</b>, which you follow on Impact, updated who it is looking for:', b_abo: 'See the page', stop: 'You are receiving this because you follow %c. To stop, click "Unfollow" on its page.',
  },
  it: {
    s_rep: '%c ha risposto alla tua domanda', c_rep: '<b>%c</b> ha risposto alla domanda che hai fatto sulla sua pagina Impact:', q: 'La tua domanda', r: 'La risposta', b_rep: 'Vedi la pagina',
    s_abo: 'Novità da %c', c_actu: '<b>%c</b>, che segui su Impact, ha pubblicato una novità:', c_recrut: '<b>%c</b>, che segui su Impact, ha aggiornato i profili che cerca:', b_abo: 'Vedi la pagina', stop: 'Ricevi questa e-mail perché segui %c. Per non riceverla più, clicca su « Non seguire più » nella sua pagina.',
  },
  de: {
    s_rep: '%c hat deine Frage beantwortet', c_rep: '<b>%c</b> hat die Frage beantwortet, die du auf seiner Impact-Seite gestellt hast:', q: 'Deine Frage', r: 'Die Antwort', b_rep: 'Seite ansehen',
    s_abo: 'Neues von %c', c_actu: '<b>%c</b>, dem du auf Impact folgst, hat Neuigkeiten veröffentlicht:', c_recrut: '<b>%c</b>, dem du auf Impact folgst, hat aktualisiert, wen es sucht:', b_abo: 'Seite ansehen', stop: 'Du erhältst diese E-Mail, weil du %c folgst. Klicke auf seiner Seite auf „Nicht mehr folgen“, um sie nicht mehr zu erhalten.',
  },
};

async function questionReponse(id: number) {
  const { data: q } = await sb.from('entreprises_questions').select('id, entreprise_id, auteur, question, reponse, statut').eq('id', id).maybeSingle();
  if (!q || q.statut !== 'publiee' || !q.reponse) return 'rien';
  // Une seule fois par réponse (si l'entreprise corrige sa réponse le même jour, pas de second mail).
  if (!(await reserver(`qrep:${q.id}:${new Date().toISOString().slice(0, 10)}`, q.auteur))) return 'deja';
  const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', q.auteur).maybeSingle();
  const mail = await mailDe(q.auteur);
  if (!mail) return 'sans mail';
  const l = langueDe(e?.langue);
  const t = PE[l];
  const nom = await nomEntreprise(q.entreprise_id);
  const corps = `<p style="margin:0 0 12px">${t.c_rep.replace('%c', echap(nom))}</p>`
    + `<p style="margin:0 0 4px;font-size:13px;color:#5b6b73">${t.q}</p>${citation(q.question, 300)}`
    + `<p style="margin:0 0 4px;font-size:13px;color:#5b6b73">${t.r}</p>${citation(q.reponse, 800)}`;
  await envoyer(mail, t.s_rep.replace('%c', nom), gabarit(l, e?.prenom ?? '', corps, { url: ficheUrl(l, q.entreprise_id, '#communaute'), texte: t.b_rep }));
  return 'envoye';
}

async function questionEntreprise(id: number) {
  const { data: q } = await sb.from('entreprises_questions').select('id, entreprise_id, question, reponse, statut').eq('id', id).maybeSingle();
  if (!q || q.statut !== 'publiee' || q.reponse) return 'rien';
  if (!(await reserver(`qent:${q.id}`, null as unknown as string))) return 'deja';
  const { data: comptes } = await sb.from('entreprises_comptes').select('id').eq('entreprise_id', q.entreprise_id).eq('statut', 'valide');
  let n = 0;
  for (const c of comptes ?? []) {
    const mail = await mailDe(c.id);
    if (!mail) continue;
    const corps = `<p style="margin:0 0 12px">Un élève a posé une question sur votre page Impact ESTP :</p>${citation(q.question, 500)}`
      + `<p style="margin:0 0 16px">Vous pouvez y répondre depuis l'onglet <b>Ma page</b> de votre espace entreprise. Votre réponse apparaît sous la question, visible de tous les élèves.</p>`;
    await envoyer(mail, 'Une question vous attend sur Impact ESTP', gabarit('fr', '', corps, { url: `${SITE}/espace-entreprise/`, texte: 'Répondre' }));
    n++;
  }
  return `${n} mail(s)`;
}

async function abonnes(id: number) {
  const { data: nv } = await sb.from('entreprises_nouveautes').select('id, entreprise_id, type').eq('id', id).maybeSingle();
  if (!nv) return 'introuvable';
  const { data: enc } = await sb.from('entreprises_encarts').select('titre, texte, masque').eq('entreprise_id', nv.entreprise_id).eq('type', nv.type).maybeSingle();
  if (!enc || enc.masque || !enc.texte) return 'rien';
  const { data: abos } = await sb.from('entreprises_abonnes').select('etudiant_id').eq('entreprise_id', nv.entreprise_id);
  const nom = await nomEntreprise(nv.entreprise_id);
  const jour = new Date().toISOString().slice(0, 10);
  let n = 0;
  for (const a of abos ?? []) {
    // Au plus un mail par entreprise et par jour pour chaque élève.
    if (!(await reserver(`abo:${nv.entreprise_id}:${a.etudiant_id}:${jour}`, a.etudiant_id))) continue;
    const mail = await mailDe(a.etudiant_id);
    if (!mail) continue;
    const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', a.etudiant_id).maybeSingle();
    const l = langueDe(e?.langue);
    const t = PE[l];
    const corps = `<p style="margin:0 0 12px">${(nv.type === 'actu' ? t.c_actu : t.c_recrut).replace('%c', echap(nom))}</p>`
      + (enc.titre ? `<p style="margin:0 0 6px;font-weight:600">${echap(enc.titre)}</p>` : '') + citation(enc.texte, 600)
      + `<p style="margin:0 0 16px;font-size:13px;color:#5b6b73">${t.stop.replace('%c', echap(nom))}</p>`;
    await envoyer(mail, t.s_abo.replace('%c', nom), gabarit(l, e?.prenom ?? '', corps, { url: ficheUrl(l, nv.entreprise_id), texte: t.b_abo }));
    n++;
  }
  return `${n} mail(s)`;
}

async function ecole(id: number) {
  const { data: v } = await sb.from('ecole_verifications').select('id, etudiant_id, email_ecole, jeton').eq('id', id).maybeSingle();
  if (!v || !v.jeton) return 'rien';
  const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', v.etudiant_id).maybeSingle();
  const l = langueDe(e?.langue);
  const t = ECOLE[l];
  await envoyer(v.email_ecole, t.s, gabarit(l, e?.prenom ?? '', `<p style="margin:0 0 16px">${t.c}</p>`,
    { url: `${SITE}${prefixe(l)}/mon-profil/?ecole=${encodeURIComponent(v.jeton)}#ecole`, texte: t.b }));
  return 'envoye';
}

// Demande de salle d'une asso (SQL 49) : mail au contact de l'école de ce campus, avec un lien pour répondre sans compte.
const CAMPUS_NOM: Record<string, string> = { cachan: 'Cachan', troyes: 'Troyes', dijon: 'Dijon', orleans: 'Orléans', aix: 'Aix-en-Provence' };
async function salle(id: number) {
  const { data: s } = await sb.from('assos_salles').select('*').eq('id', id).maybeSingle();
  if (!s || s.envoi !== 'impact' || s.statut !== 'attente' || !/^[0-9a-f]{40}$/.test(s.code)) return 'rien';
  const { data: c } = await sb.from('salles_contacts').select('nom, email').eq('campus', s.campus).maybeSingle();
  if (!c?.email) return 'sans contact';
  if (!(await reserver(`salle:${id}`, null as unknown as string))) return 'deja';
  const { data: a } = await sb.from('assos').select('nom').eq('id', s.asso_id).maybeSingle();
  const asso = a?.nom || s.asso_id;
  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${s.date_salle}T12:00:00Z`));
  const mailAsso = s.demandeur ? await mailDe(s.demandeur) : '';
  const ligne = (k: string, v: string) => v ? `<tr><td style="padding:4px 16px 4px 0;color:#5b6b73;vertical-align:top">${k}</td><td style="padding:4px 0"><b>${echap(v)}</b></td></tr>` : '';
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f3f5f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#14202b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e1e6e4">
<tr><td style="padding:28px 32px 8px"><img src="${SITE}/assets/img/logo.png" alt="Impact ESTP" height="36" style="height:36px"></td></tr>
<tr><td style="padding:8px 32px 0;font-size:16px;line-height:1.6"><p style="margin:16px 0">Bonjour,</p>
<p style="margin:0 0 16px">L'association <b>${echap(asso)}</b> demande une salle sur le campus de ${echap(CAMPUS_NOM[s.campus] ?? s.campus)}.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px;margin:0 0 16px">${ligne('Objet', s.objet)}${ligne('Date', jour)}${ligne('Horaires', `${String(s.debut).slice(0, 5)} à ${String(s.fin).slice(0, 5)}`)}${ligne('Personnes', String(s.personnes))}${ligne('Besoins', s.besoins)}${ligne('Demandé par', s.demandeur_nom)}</table></td></tr>
<tr><td style="padding:8px 32px 32px"><a href="${SITE}/salle/?c=${s.code}" style="display:inline-block;background:#0e3b4a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">Répondre à la demande</a></td></tr>
</table>
<p style="max-width:560px;font-size:12px;line-height:1.5;color:#5b6b73;margin:16px auto 0">Vous recevez ce mail car vous gérez les salles de ce campus pour les associations. Ce lien vous est réservé.</p>
</td></tr></table></body></html>`;
  await envoyer(c.email, `Demande de salle : ${asso}, ${jour}`, html, mailAsso || undefined);
  return 'envoye';
}

// Comptes inactifs (RGPD, SQL 61) : un mail d'avertissement, puis la suppression un mois plus tard au moins.
const INACTIF: Record<Langue, { s: string; c: string; b: string }> = {
  fr: { s: 'Ton compte Impact sera supprimé dans un mois', c: "Tu n'as pas ouvert Impact depuis presque deux ans. Nous supprimerons ton compte et tout ce qu'il contient dans un mois. Pour le garder, connecte-toi une fois.", b: 'Garder mon compte' },
  en: { s: 'Your Impact account will be deleted in a month', c: 'You have not opened Impact for almost two years. We will delete your account and everything in it in a month. To keep it, sign in once.', b: 'Keep my account' },
  it: { s: 'Il tuo account Impact sarà eliminato tra un mese', c: "Non apri Impact da quasi due anni. Tra un mese elimineremo il tuo account e tutto il suo contenuto. Per tenerlo, accedi una volta.", b: 'Tenere il mio account' },
  de: { s: 'Dein Impact-Konto wird in einem Monat gelöscht', c: 'Du hast Impact seit fast zwei Jahren nicht geöffnet. In einem Monat löschen wir dein Konto mit allem, was darin ist. Um es zu behalten, melde dich einmal an.', b: 'Mein Konto behalten' },
};

// Les fichiers ne partent pas avec la ligne de la base : dossiers rangés par compte, vidés avant la suppression.
async function viderDossier(seau: string, id: string) {
  for (let tour = 0; tour < 20; tour++) {
    const { data, error } = await sb.storage.from(seau).list(id, { limit: 100 });
    if (error) throw error;
    if (!data?.length) return;
    const { error: e } = await sb.storage.from(seau).remove(data.map((f) => `${id}/${f.name}`));
    if (e) throw e;
  }
  throw new Error('dossier trop plein');
}

async function inactifs() {
  const { data, error } = await sb.rpc('comptes_inactifs');
  if (error) throw error;
  let avertis = 0, supprimes = 0, echecs = 0;
  for (const c of (data ?? []) as { user_id: string; etape: string }[]) {
    try {
      if (c.etape === 'avertir') {
        const mail = await mailDe(c.user_id);
        if (!mail) continue;
        const { data: e } = await sb.from('etudiants').select('prenom, langue').eq('id', c.user_id).maybeSingle();
        const l = langueDe(e?.langue);
        const t = INACTIF[l];
        await envoyer(mail, t.s, gabarit(l, e?.prenom ?? '', `<p style="margin:0 0 16px">${t.c}</p>`, { url: `${SITE}${prefixe(l)}/mon-profil/`, texte: t.b }));
        // Noté après l'envoi : sans mail parti, jamais de suppression.
        const { error: n } = await sb.from('comptes_avertis').upsert({ user_id: c.user_id, averti_le: new Date().toISOString() });
        if (n) throw n;
        avertis++;
      } else if (c.etape === 'supprimer') {
        for (const seau of ['cv', 'entraide', 'membres']) await viderDossier(seau, c.user_id);
        const { error: s } = await sb.auth.admin.deleteUser(c.user_id);
        if (s) throw s;
        supprimes++;
      }
    } catch (err) { echecs++; console.error('inactifs', c.etape, err); }
  }
  return `${avertis} avertis, ${supprimes} supprimés, ${echecs} échecs`;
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
    else if (corps.mode === 'relance') r = (await relance()) + ' + ' + (await rappels()) + ' rappels';
    else if (corps.mode === 'reponse' && corps.id) r = await reponse(Number(corps.id));
    else if (corps.mode === 'moderation') r = await moderation();
    else if (corps.mode === 'mentorat' && corps.id) r = await mentorat(Number(corps.id));
    else if (corps.mode === 'ecole' && corps.id) r = await ecole(Number(corps.id));
    else if (corps.mode === 'question_reponse' && corps.id) r = await questionReponse(Number(corps.id));
    else if (corps.mode === 'question_entreprise' && corps.id) r = await questionEntreprise(Number(corps.id));
    else if (corps.mode === 'abonnes' && corps.id) r = await abonnes(Number(corps.id));
    else if (corps.mode === 'salle' && corps.id) r = await salle(Number(corps.id));
    else if (corps.mode === 'bilan') r = await bilan();
    else if (corps.mode === 'inactifs') r = await inactifs();
    // Vérifie le relais (Brevo ou OVH) sans rien envoyer ni montrer de secret.
    else if (corps.mode === 'verif') r = (BREVO_USER && BREVO_KEY ? 'brevo' : 'ovh') + ':' + (await smtp.verify().then(() => 'ok', (e) => 'refus ' + String((e as Error)?.message ?? '').slice(0, 80)));
    else if (corps.mode === 'asso_demande' && corps.id) r = await assoDemande(Number(corps.id));
    else if (corps.mode === 'asso_valide' && corps.id) r = await assoValide(Number(corps.id));
    else if (corps.mode === 'asso_invitation' && corps.id) r = await assoInvitation(Number(corps.id));
    return new Response(JSON.stringify({ ok: true, r }), { headers: { 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ ok: false }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
