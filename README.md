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

## Tableau PDF → Excel

Sur l'écran d'accueil, **Convertir un PDF** récupère les tableaux d'un PDF (facture, relevé, liste) dans un fichier
Excel (.xlsx), **sur l'appareil** : le document n'est envoyé nulle part.

- Les lignes et les colonnes sont reconstituées d'après la position des textes (`pdf-table.js`).
- Les montants deviennent de vrais nombres utilisables dans des calculs : « 15 000 », « 1 234,56 », « 1,234.56 »,
  « 18 % », « (2 500) » (négatif), « 2 500 FCFA ». Les dates, téléphones et références restent du texte.
- Choix : tout dans une seule feuille (pratique pour un relevé sur plusieurs pages) ou une feuille par page.
- Le fichier Excel est écrit sans bibliothèque (`xlsx.js`) et s'ouvre dans Excel, LibreOffice et Google Sheets.
- Limite : un PDF scanné ou photographié ne contient pas de texte et ne peut pas être converti (il faudrait une
  reconnaissance de caractères). Sur des mises en page complexes, des colonnes peuvent être décalées : un aperçu
  permet de vérifier avant de télécharger.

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

## Gratuit

L'application est **entièrement gratuite**, sans limite de documents, sans mention ajoutée au PDF et sans compte.
Le **journal de preuve** (page récapitulative ajoutée au PDF signé, avec l'empreinte SHA-256 de l'original, la date
et l'heure, le signataire, les éléments apposés et l'historique, et le même contenu joint en `journal-de-preuve.json`)
est proposé à tous par une case à cocher dans l'éditeur.

La commercialisation viendra plus tard, une fois l'usage établi. L'ancien système d'offres et de licences
(codes d'activation signés, prix par région, page vendeur) est conservé dans l'historique Git, au commit `aa0dc82`
et suivants jusqu'à `765b110`, pour pouvoir le réutiliser.

## Statistiques anonymes

Pour mesurer l'usage sans rien collecter de personnel, l'application peut envoyer des **compteurs anonymes** à
[GoatCounter](https://www.goatcounter.com) : une visite par jour et par appareil (`/app` ou `/app-installee`) et des
événements (`document-ouvert`, `document-signe`, `partage`, `signature-creee`, `installation`, `excel-converti`). Jamais de document,
de signature, de nom de fichier ni de nom de personne ; pas de cookie ni de script externe (simple image de 1 pixel).

Mise en route : créer un compte gratuit sur goatcounter.com, choisir un code (ex. `signaturenumerique`), puis le
mettre dans `config.js` (`STATS_GOATCOUNTER`). Sans code, rien n'est envoyé et le réglage n'apparaît pas.
L'utilisateur peut couper les statistiques dans **Paramètres → Statistiques anonymes**.

## Langues

L'application est en **français** et en **anglais**. Elle démarre en français (réglage `DEFAULT_LANG` de
`config.js` ; `null` pour suivre la langue du téléphone) et la langue se change dans **Paramètres → Langue**. Le journal de preuve ajouté au PDF signé est écrit dans la langue choisie.
Les traductions sont dans `i18n.js` : le texte français sert de clé. Pour ajouter une langue, il suffit d'y ajouter
un dictionnaire.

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
| `config.js` | Version, langue par défaut, code du compteur anonyme |
| `pdf-table.js` | Reconstitution des tableaux d'un PDF, lecture des montants |
| `xlsx.js` | Écriture des fichiers Excel (.xlsx) sans bibliothèque |
| `stats.js` | Compteur anonyme d'utilisation (GoatCounter), désactivable |
| `i18n.js` | Traductions (français, anglais) et formats de date selon la langue |
| `sw.js`, `manifest.webmanifest` | PWA : installation et fonctionnement hors connexion |
| `vendor/` | [PDF.js](https://mozilla.github.io/pdf.js/) 4.10 (affichage) et [pdf-lib](https://pdf-lib.js.org/) 1.17 (écriture du PDF) |

## À savoir

La signature apposée est une **signature électronique simple** (image de votre signature intégrée au PDF),
comme une signature manuscrite scannée. Ce n'est pas une signature électronique « qualifiée » avec certificat
(type eIDAS / PAdES), qui nécessite un certificat délivré par une autorité de certification.
