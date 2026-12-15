# Comptes élèves : réglages Supabase (à faire une seule fois)

Projet Supabase : `unongkmijrgveiwumrmt` (https://unongkmijrgveiwumrmt.supabase.co).
Le site utilise uniquement la clé **publique** (publishable), déjà dans `_config.yml`. Ne jamais mettre la clé secrète dans le site ni l'envoyer à qui que ce soit.

## 1. Créer la base (5 minutes)

1. Dans Supabase, ouvre le projet, puis **SQL Editor** (menu de gauche) > **New query**.
2. Copie tout le contenu du fichier `supabase/01-comptes-eleves.sql` et colle-le.
3. Clique sur **Run**. Le message « Success. No rows returned » veut dire que c'est bon.

Cela crée la table `etudiants` (un profil par élève), le dossier privé `cv` (PDF, 5 Mo maximum) et les règles de sécurité : chaque élève ne voit et ne modifie que son profil et son CV.

## 2. Dire à Supabase où renvoyer les élèves après le clic sur le lien

**Authentication** > **URL Configuration** :

- **Site URL** : `https://impactestp.fr`
- **Redirect URLs** > Add URL : `https://impactestp.fr/**`

Sans ce réglage, le lien reçu par mail renvoie vers une page qui n'existe pas.

## 3. Tester (avant l'ouverture à tous)

1. Va sur https://impactestp.fr/mon-profil/?essai (le `?essai` montre l'espace même si les comptes sont fermés).
2. Mets ton e-mail, clique sur « Recevoir mon lien de connexion », puis clique sur le lien reçu.
3. Remplis ton profil, ajoute un CV en PDF, enregistre. Recharge la page : tout doit être encore là.
4. Dans Supabase, **Table Editor** > `etudiants` : ta ligne apparaît. **Storage** > `cv` : ton CV est dans un dossier à ton identifiant.

Important : sans réglage d'envoi de mails (étape 4), Supabase n'envoie les liens **qu'aux membres de ton équipe Supabase** et seulement quelques-uns par heure. Pour le test, utilise l'adresse avec laquelle tu as créé le projet.

## 4. Avant d'ouvrir à tous : brancher une vraie boîte d'envoi

Solution la plus simple (recommandée au départ) : la boîte OVH contact@impactestp.fr.
**Authentication** > **Emails** > **SMTP Settings** > Enable custom SMTP : serveur `ssl0.ovh.net`, port `465`, identifiant `contact@impactestp.fr` + son mot de passe, expéditeur `contact@impactestp.fr`, nom `Impact ESTP`.

Plus tard, si le volume grossit (newsletter…), on peut passer à Brevo :

1. Crée un compte gratuit sur brevo.com avec contact@impactestp.fr, et ajoute le domaine impactestp.fr (Brevo donne des lignes DNS à copier chez OVH).
2. Dans Brevo : **SMTP & API** > **SMTP** : note le serveur (`smtp-relay.brevo.com`), le port (`587`), l'identifiant et génère une clé SMTP.
3. Dans Supabase : **Authentication** > **Emails** > **SMTP Settings** > Enable custom SMTP. Expéditeur : `contact@impactestp.fr`, nom : `Impact ESTP`, puis colle serveur, port, identifiant et clé SMTP.
4. Toujours dans **Emails** > **Templates** > **Magic Link**, tu peux mettre le mail en français (exemple ci-dessous).

```
Sujet : Ton lien de connexion Impact ESTP

<h2>Ton lien de connexion</h2>
<p>Clique sur ce lien pour te connecter à ton compte Impact ESTP :</p>
<p><a href="{{ .ConfirmationURL }}">Me connecter</a></p>
<p>Ou saisis ce code sur la page Mon profil : <b style="font-size:22px;letter-spacing:4px">{{ .Token }}</b></p>
<p>Ce lien et ce code sont valables une heure. Si tu n'as rien demandé, ignore ce mail.</p>
```

Le code `{{ .Token }}` est indispensable (12 déc. 2026) : les messageries d'école (Outlook / Microsoft 365, dont @estp.fr) ouvrent le lien avant l'élève pour le vérifier, ce qui le rend « expiré ». L'élève saisit alors le code dans Mon profil.

Fais la même chose pour le modèle **Confirm signup** (premier mail d'un nouvel élève).

## 5. Ouvrir les comptes à tous

Dans `_config.yml`, passer `comptes_ouverts: false` à `comptes_ouverts: true` (ou demander à Claude). La page Mon profil affiche alors l'espace compte, et la page Confidentialité ajoute les paragraphes sur les comptes.

## Voir les profils des élèves

Supabase > **Table Editor** > `etudiants`. La colonne `visible_entreprises` dit si l'élève accepte qu'on montre son profil et son CV aux entreprises. Pour ouvrir un CV : **Storage** > `cv` > dossier de l'élève > `cv.pdf`.

## Candidatures « en un clic »

Quand un élève connecté clique sur « Postuler en un clic » (sous une interview ou sur une offre Impact), deux choses se passent :

1. Tu reçois un mail sur contact@impactestp.fr (objet « Candidature en un clic : … ») avec le nom de l'élève, son école, son année, son message et la page d'où il postule.
2. La candidature est rangée dans Supabase > **Table Editor** > `candidatures`.

Le CV est dans **Storage** > `cv` > dossier dont le nom est l'`etudiant_id` de la candidature > `cv.pdf`.

Pour dire à l'élève où en est sa candidature, change la colonne `statut` (double clic sur la case) : `envoyee` (reçue par Impact), `transmise` (envoyée à l'entreprise), `entretien`, `retenue`, `non_retenue`. L'élève voit le changement dans Mon profil > Mes candidatures. Tant que le statut est `envoyee`, il peut retirer sa candidature.

La table se crée une seule fois avec `03-candidatures.sql` (fait le 30 novembre 2026).

## Comptes entreprises (espace /espace-entreprise/)

**À faire une seule fois** : dans SQL Editor > New query, colle tout `04-comptes-entreprises.sql` et clique sur Run (« Success. No rows returned » = c'est bon).

Comment ça marche :

1. Une entreprise va sur https://impactestp.fr/espace-entreprise/, reçoit son lien de connexion et remplit « Demander un accès ». Tu reçois un mail « Demande d'accès entreprise : … » sur contact@.
2. Elle ne voit rien tant que tu n'as pas décidé. Dans **Table Editor** > `entreprises_comptes`, sur sa ligne :
   - `statut` : `valide` (ou `refuse`) ;
   - `acces_vivier` : `true` seulement si elle a une offre payante (décision du 30 novembre 2026) ;
   - `acces_jusqu_au` : la date de fin de son contrat (après cette date, l'accès se ferme tout seul) ;
   - `entreprise_id` : le nom de sa fiche sur le site, par exemple `kaufman-broad` (c'est la fin de l'adresse impactestp.fr/entreprises/kaufman-broad/). C'est ce qui lui donne ses candidatures.
3. Avec l'accès, elle voit :
   - les élèves qui ont coché « visible par les entreprises », avec leur CV ;
   - les candidatures en un clic qui lui sont adressées, **seulement quand tu les passes de `envoyee` à `transmise`**. Tu gardes donc la main : rien n'arrive chez l'entreprise sans toi. Elle peut ensuite changer le statut (entretien, retenue, non retenue) et écrire au candidat ;
   - un bouton « Je suis intéressé » : tu reçois un mail « Profil signalé : … » et tu fais la mise en relation (liste dans la table `interets`).

Pour l'ouvrir à tous : passer `comptes_entreprises_ouverts: true` dans `_config.yml` (ou demander à Claude). En attendant, la page marche avec https://impactestp.fr/espace-entreprise/?essai .

## Une fois par an : supprimer les comptes inactifs

La page Confidentialité promet de supprimer les comptes sans connexion depuis 2 ans. Dans **SQL Editor** :

```sql
delete from auth.users where last_sign_in_at < now() - interval '2 years';
```

(Les CV de ces comptes restent dans Storage : les supprimer à la main dans le dossier `cv`.)

## Pages entreprise personnalisables et Mon agenda (2026-12-06)

1. **SQL** : coller `supabase/14-pages-entreprises.sql` puis `supabase/15-agenda-eleves.sql` dans SQL Editor > New query > Run.
2. **Fonction « agenda »** : Edge Functions > Deploy a new function > Via Editor, nom `agenda`, coller `supabase/functions/agenda/index.ts`, Deploy. Laisser « Verify JWT » coché.
3. **Valider une page entreprise** : Table Editor > `entreprises_comptes` : `statut = valide` et `entreprise_id` = le nom de la fiche (ex. `autodesk`). L'accès au vivier n'est pas nécessaire pour modifier sa page.
4. **Questions des élèves** : Table Editor > `entreprises_questions` : passer `statut` de `en_attente` à `publiee` (ou `masquee`). Un mail arrive sur contact@ à chaque nouvelle question.
5. **Cacher un encart** : Table Editor > `entreprises_encarts` : `masque = true`.

## Notifications des pages entreprise (SQL 16, 2026-12-06)

Coller `supabase/16-notifications-entreprises.sql` dans SQL Editor > New query > Run (la fonction `mails` est mise à jour par Claude). Ensuite, sans rien faire de plus :
- l'élève reçoit un mail quand l'entreprise répond à sa question ;
- l'entreprise reçoit un mail quand Impact publie une question (statut `publiee`) ;
- les abonnés d'une entreprise reçoivent un mail quand elle publie une actualité ou met à jour son encart Recrutement (au plus un par entreprise et par jour).

## API des offres (SQL 17, 2026-12-08)

Les entreprises branchent leurs offres elles-mêmes (documentation publique : /api/).

1. **SQL** : coller `supabase/17-api-offres.sql` dans SQL Editor > New query > Run (la fonction `offres` est déployée par Claude, « Verify JWT » décoché).
2. **Donner une clé à une entreprise** : dans SQL Editor, `select public.creer_cle_api('groupe-adp', 'Groupe ADP', 'Clé principale');` (le premier mot = nom de la fiche entreprise sur le site). La clé s'affiche une seule fois : la copier et l'envoyer. Pour couper une clé : Table Editor > `entreprises_cles_api` > `active = false`.
3. **Brancher un flux d'offres** (le plus simple pour l'entreprise) : Table Editor > `entreprises_flux` > Insert : `entreprise_id`, `entreprise` (nom affiché), `url` (https). Relu toutes les heures ; `dernier_resultat` dit ce qui s'est passé.
4. **Retirer une offre à la main** : Table Editor > `offres_api` > `statut = retiree`.
5. **Chiffres par entreprise** (vues, clics, candidatures, taux de clic) : `select * from public.stats_offres('2026-12-01');`

## Évènements des assos dans Mon agenda (SQL 18, 2026-12-09)

LeaderPlanning ne partage pas ses évènements : les assos publient donc elles-mêmes sur Impact (bloc « Mes assos » de Mon profil).

1. **SQL** : coller `supabase/18-assos.sql` dans SQL Editor > New query > Run (la fonction `mails` est mise à jour par Claude).
2. **Valider une asso** : un membre (BDE, BDS…) demande l'accès depuis Mon profil, tu reçois un mail « Asso : demande d'accès ». Table Editor > `assos_demandes` : `statut = valide` (ou `refuse`). L'asso et l'accès sont créés tout seuls et le membre reçoit un mail.
3. **Retirer un évènement** : Table Editor > `assos_evenements` > `statut = retire`. **Cacher une asso** : `assos` > `active = false`. **Retirer un accès** : supprimer la ligne dans `assos_membres`.
4. Ajouter une asso à la liste sans demande (pour que les élèves la suivent dès le départ) : `insert into public.assos (id, nom) values ('bde-estp', 'BDE ESTP');`

## Notifications sur le téléphone (SQL 19, 2026-12-12)

1. **SQL** : coller `supabase/19-notifications.sql` dans SQL Editor > New query > Run, **après** 17 et 18. La fonction `notifs` est déployée par Claude (« Verify JWT » décoché). Les clés de chiffrement sont créées toutes seules au premier usage.
2. L'élève clique « Activer les notifications » dans Mon profil (sur iPhone : depuis l'appli installée sur l'écran d'accueil).
3. Envois automatiques : nouvel évènement d'une asso suivie (tout de suite), rappels du lendemain (« J'y vais » et assos suivies) et nouvelles offres (au plus une par jour), chaque jour à 18 h.
