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
| `db.js` | Stockage local (IndexedDB) |
| `sw.js`, `manifest.webmanifest` | PWA : installation et fonctionnement hors connexion |
| `vendor/` | [PDF.js](https://mozilla.github.io/pdf.js/) 4.10 (affichage) et [pdf-lib](https://pdf-lib.js.org/) 1.17 (écriture du PDF) |

## À savoir

La signature apposée est une **signature électronique simple** (image de votre signature intégrée au PDF),
comme une signature manuscrite scannée. Ce n'est pas une signature électronique « qualifiée » avec certificat
(type eIDAS / PAdES), qui nécessite un certificat délivré par une autorité de certification.
