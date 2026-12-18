# Signature Numérique

Application web (PWA, fonctionne hors connexion) pour **signer des documents PDF**, les **exporter**, les **partager** et garder l'**historique** de vos documents.

## Fonctionnalités

- **Mes signatures** : créez vos signatures et paraphes de 3 façons :
  - ✍️ dessinées au doigt, au stylet ou à la souris (noir, bleu ou rouge) ;
  - ⌨️ écrites au clavier avec un style manuscrit ;
  - 🖼️ importées depuis une photo ou un scan (le fond blanc devient transparent).
- **Signer un PDF** : ouvrez un PDF, touchez une signature puis l'endroit voulu sur la page.
  Déplacez et redimensionnez-la. Ajoutez aussi la **date** ou un **texte** (« Lu et approuvé », nom, lieu…).
  Fonctionne sur toutes les pages, y compris les pages en mode paysage ou pivotées.
- **Exporter** : télécharge `nom-du-document-signe.pdf`.
- **Partager** : ouvre le menu de partage du téléphone (WhatsApp, e-mail, Drive…).
  Sur un ordinateur qui ne le propose pas, le fichier est téléchargé.
- **Historique** : chaque document ouvert est enregistré (original, PDF signé, aperçu,
  dates d'import, de signature, d'export et de partage). Vous pouvez rechercher un document,
  le rouvrir pour le modifier, re-télécharger l'original ou la version signée, ou le supprimer.
  Une **empreinte SHA-256** du PDF signé permet de vérifier qu'il n'a pas été modifié ensuite.

Toutes les données (signatures et documents) restent **sur votre appareil** (IndexedDB du navigateur) :
rien n'est envoyé sur un serveur.

## Sécurité et sauvegarde (⚙️ Paramètres)

- **Code PIN (4 à 6 chiffres)** : chiffre les signatures, les fiches et les PDF stockés sur l'appareil
  (AES-GCM 256 bits ; clé de données protégée par une clé dérivée du PIN avec PBKDF2-SHA-256, 310 000 itérations).
  Écran de verrouillage au démarrage, bouton 🔒, verrouillage automatique après 1 à 30 minutes d'inactivité.
  Après 5 codes faux, attente croissante (30 s, puis 1 min, 2 min… jusqu'à 15 min).
- **Sauvegarde chiffrée** : fichier `.snbak` protégé par un mot de passe (8 caractères minimum), à garder
  où l'on veut (Drive, clé USB, e-mail à soi-même). Sert aussi à passer ses documents sur un autre appareil.
  Un bandeau rappelle de sauvegarder si la dernière sauvegarde date de plus de 7 jours.
- **Stockage persistant** : l'application demande au navigateur de ne pas effacer ses données automatiquement.

> ⚠️ Sans le code PIN, les données chiffrées sont **irrécupérables**. « Code oublié ? » permet seulement
> de tout effacer, puis de restaurer une sauvegarde. Un PIN à 4 chiffres protège contre un accès
> occasionnel au téléphone ; 6 chiffres sont recommandés.

## Offres et licences (vente sans serveur)

| Offre | Contenu |
|---|---|
| Gratuit | 3 documents signés par mois, mention discrète « Signé avec Signature Numérique » en bas des pages signées |
| Pro | Documents illimités, sans mention, **journal de preuve** ajouté au PDF |
| Entreprise | Comme Pro, pour 5 utilisateurs (logo et cachet : phase 3) |

Les prix et le numéro WhatsApp du vendeur se règlent dans `config.js`.

**Version Sénégal / internationale** : `MARKET` dans `config.js`. Par défaut `'senegal'` : application en français,
prix en FCFA uniquement, paiement Wave / Orange Money / Free Money avec code envoyé par WhatsApp. L'anglais reste
disponible dans Paramètres. Passer `MARKET` à `'international'` active la langue du téléphone et les prix par région
ci-dessous.

**Prix par région** (version internationale) (`REGIONS` dans `config.js`). La région est devinée à partir du fuseau horaire de l'appareil,
sans connexion, et le client peut la changer dans la fenêtre des offres :

| Région | Pro (mois / an) | Entreprise (mois / an) | Paiement |
|---|---|---|---|
| Afrique, zone FCFA | 3 000 / 30 000 FCFA | 20 000 / 200 000 FCFA | Mobile Money + code par WhatsApp |
| Afrique, autres pays | 5 / 50 $ | 35 / 350 $ | Mobile Money + code par WhatsApp |
| Europe | 6,99 / 59 € | 29 / 290 € | Carte bancaire |
| Amérique du Nord | 7,99 / 69 $ | 34 / 340 $ | Carte bancaire |
| Reste du monde | 4,99 / 45 $ | 25 / 250 $ | Carte bancaire |

Pour chaque région, `checkout` peut recevoir des liens de paiement en ligne (Stripe Payment Links, Paystack, CinetPay…).
Sans lien, les boutons d'achat ouvrent WhatsApp avec un message prérempli (offre, période, région).

**Après un paiement en ligne** : réglez le lien de paiement pour rediriger vers `merci.html` (page bilingue qui annonce
l'envoi du code par e-mail). Le paiement vous est notifié par le prestataire ; créez alors le code dans `admin.html`
en indiquant l'e-mail et la langue du client, puis cliquez sur **Envoyer par e-mail**.

## Langues

L'application est en **français** et en **anglais**. La langue suit celle du téléphone et se change dans
**Paramètres → Langue**. Le PDF signé (mention gratuite, journal de preuve) est écrit dans la langue choisie.
Les traductions sont dans `i18n.js` : le texte français sert de clé. Pour ajouter une langue, il suffit d'y ajouter
un dictionnaire.

**Journal de preuve (Pro)** : une page est ajoutée à la fin du PDF signé. Elle indique l'empreinte SHA-256 de l'original,
la date et l'heure, le signataire, les éléments apposés et l'historique. Le même contenu est joint au PDF
(`journal-de-preuve.json`).

**Codes d'activation** : un code court `SN2-…` (environ 100 caractères ; les anciens codes `SN1-…` restent acceptés) est signé (ECDSA P-256) avec la clé privée du vendeur. L'application le
vérifie hors connexion avec la clé publique de `config.js`. Un code modifié est refusé, et reculer la date du téléphone
ne prolonge pas une licence.

### Mise en route pour le vendeur

1. Ouvrir `admin.html` (page non liée depuis l'application), cliquer sur **Générer mes clés**, puis **Sauvegarder mes clés**.
   Ce fichier est secret : gardez-le hors du dépôt.
2. Copier la **clé publique** dans `config.js` (`LICENCE_PUBLIC_KEY`), ainsi que votre numéro WhatsApp (`SALES_WHATSAPP`).
3. Pour chaque vente (paiement reçu par Wave ou Orange Money), créer un code dans `admin.html`, puis l'envoyer par WhatsApp.
   Le client ouvre le lien et l'offre s'active toute seule, ou il colle le code dans **Paramètres → Mon offre**.

## Lancer l'application

Il suffit de servir le dossier avec n'importe quel serveur web statique, par exemple :

```bash
python3 -m http.server 8080
```

puis ouvrir http://localhost:8080. Pour l'utiliser sur un téléphone, publiez le dossier
(GitHub Pages, Netlify, Firebase Hosting…) puis choisissez « Ajouter à l'écran d'accueil ».

## Structure

| Fichier | Rôle |
|---|---|
| `index.html` | Interface (onglets Signer / Mes signatures / Historique) |
| `app.css` | Styles, adaptés mobile |
| `app.js` | Logique : création des signatures, éditeur PDF, export, partage, historique |
| `db.js` | Stockage local (IndexedDB), chiffrement transparent, sauvegarde / restauration |
| `crypto.js` | Primitives de chiffrement (Web Crypto) |
| `security.js` | Code PIN, écran de verrouillage, verrouillage automatique, écran Paramètres |
| `config.js` | Offres, prix par région, clé publique de licence, numéro WhatsApp du vendeur |
| `licence.js` | Vérification des codes, quota gratuit, horloge protégée |
| `offer.js` | Écran des offres, prix par région, bloc « Mon offre », activation par lien |
| `i18n.js` | Traductions (français, anglais) et formats de date selon la langue |
| `admin.html`, `admin.js` | Espace vendeur : clés et création des codes d'activation |
| `sw.js`, `manifest.webmanifest` | PWA : installation et fonctionnement hors connexion |
| `vendor/` | [PDF.js](https://mozilla.github.io/pdf.js/) 4.10 (affichage) et [pdf-lib](https://pdf-lib.js.org/) 1.17 (écriture du PDF) |

## À savoir

La signature apposée est une **signature électronique simple** (image de votre signature intégrée au PDF),
comme une signature manuscrite scannée. Ce n'est pas une signature électronique « qualifiée » avec certificat
(type eIDAS / PAdES), qui nécessite un certificat délivré par une autorité de certification.
