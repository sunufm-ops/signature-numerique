import { MARKET } from './config.js';
// Traductions de l'interface. Le texte français sert de clé : t('Fermer') → 'Close' en anglais.
// Pour ajouter une langue : ajouter un dictionnaire dans DICTS et une entrée dans LANGS.

export const LANGS = { fr: 'Français', en: 'English' };

const norm = (s) => s.replace(/\s+/g, ' ').trim();

function detectLang() {
  try {
    const saved = localStorage.getItem('lang');
    if (saved && LANGS[saved]) return saved;
  } catch { /* stockage indisponible */ }
  if (MARKET === 'senegal') return 'fr'; // version Sénégal : français par défaut (l'anglais reste au choix)
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || 'fr'];
  for (const l of prefs) {
    const base = String(l).toLowerCase().slice(0, 2);
    if (LANGS[base]) return base;
  }
  return 'en';
}

export const lang = detectLang();

/** Locale BCP 47 pour les dates et les montants (ex. fr-FR, en-US, en-GB). */
export function locale() {
  const nav = navigator.language || '';
  if (nav.toLowerCase().startsWith(lang)) return nav;
  return lang === 'fr' ? 'fr-FR' : 'en-GB';
}

const EN = {
  // --- Page principale (index.html) ---
  'Signature Numérique': 'Digital Signature',
  'PRO': 'PRO',
  'Signer': 'Sign',
  'Mes signatures': 'My signatures',
  'Historique': 'History',
  'Paramètres': 'Settings',
  'Verrouiller': 'Lock',
  'Verrouiller maintenant': 'Lock now',
  '🔐 Protégez vos signatures et documents par un': '🔐 Protect your signatures and documents with a',
  'code PIN': 'PIN code',
  ': ils seront chiffrés sur cet appareil.': '— they will be encrypted on this device.',
  'Activer': 'Enable',
  'Plus tard': 'Later',
  'Ouvrir un document PDF': 'Open a PDF document',
  'Glissez-déposez un fichier ici ou': 'Drag and drop a file here or',
  'Choisir un PDF': 'Choose a PDF',
  'Ajouter': 'Add',
  '+ Nouvelle signature': '+ New signature',
  '📅 Date': '📅 Date',
  '🔤 Texte': '🔤 Text',
  "Touchez une signature puis touchez la page à l'endroit voulu. Faites glisser pour déplacer, tirez le coin pour redimensionner.":
    'Tap a signature, then tap the page where you want it. Drag to move, pull the corner to resize.',
  'Terminer': 'Finish',
  'Ajoute au PDF une page récapitulative : empreinte du document, date et heure, éléments signés':
    'Adds a summary page to the PDF: document fingerprint, date and time, signed elements',
  'Joindre le journal de preuve': 'Attach the proof log',
  '⬇️ Exporter': '⬇️ Export',
  'le PDF signé': 'the signed PDF',
  '📤 Partager': '📤 Share',
  'Fermer': 'Close',
  "Touchez la page pour placer l'élément": 'Tap the page to place the element',
  'Annuler': 'Cancel',
  'Vos signatures sont enregistrées uniquement sur cet appareil.': 'Your signatures are saved on this device only.',
  'Historique des documents': 'Document history',
  'Rechercher…': 'Search…',
  'Sauvegarder': 'Back up',
  'Astuce : glissez un document vers la gauche pour le supprimer.': 'Tip: swipe a document to the left to delete it.',
  "Tout reste sur cet appareil : aucun document ni aucune signature n'est envoyé sur Internet.":
    'Everything stays on this device: no document or signature is sent over the Internet.',
  '⭐ Mon offre': '⭐ My plan',
  'Voir les offres': 'See plans',
  'Retirer la licence': 'Remove licence',
  "Collez ici votre code d'activation (SN1-…)": 'Paste your activation code here (SN1-…)',
  '👤 Signataire': '👤 Signer',
  'Votre nom (affiché dans le journal de preuve)': 'Your name (shown in the proof log)',
  'Ex. : Awa Diop': 'E.g. Jane Smith',
  '🔐 Code PIN': '🔐 PIN code',
  'Activer le code PIN': 'Enable PIN code',
  'Changer le code': 'Change code',
  'Désactiver': 'Disable',
  'Verrouillage automatique après': 'Auto-lock after',
  '1 minute': '1 minute',
  '5 minutes': '5 minutes',
  '15 minutes': '15 minutes',
  '30 minutes': '30 minutes',
  "Le code PIN chiffre vos signatures et documents sur l'appareil. Sans le code, personne ne peut les lire,":
    'The PIN code encrypts your signatures and documents on the device. Without the code, nobody can read them,',
  'vous non plus': 'not even you',
  ': faites des sauvegardes.': '— so make backups.',
  '💾 Sauvegarde': '💾 Backup',
  'Créer une sauvegarde': 'Create a backup',
  'Restaurer une sauvegarde': 'Restore a backup',
  'La sauvegarde est un fichier chiffré par un mot de passe. Gardez-le où vous voulez (Google Drive, clé USB, e-mail à vous-même) : sans le mot de passe, il est illisible. Il sert aussi à passer vos documents sur un autre téléphone.':
    'The backup is a password-encrypted file. Keep it wherever you like (Google Drive, USB stick, an e-mail to yourself): without the password it cannot be read. It also lets you move your documents to another phone.',
  '📦 Stockage': '📦 Storage',
  "Protéger contre l'effacement automatique": 'Protect against automatic deletion',
  '⚠️ Zone sensible': '⚠️ Danger zone',
  'Efface toutes les signatures et tous les documents de cet appareil. Action irréversible sans sauvegarde.':
    'Deletes all signatures and documents from this device. Cannot be undone without a backup.',
  'Effacer toutes les données': 'Erase all data',
  'Entrez votre code PIN': 'Enter your PIN code',
  'Effacer': 'Delete',
  'Valider': 'OK',
  'Code oublié ?': 'Forgot code?',
  'Mot de passe (8 caractères minimum)': 'Password (at least 8 characters)',
  'Confirmez le mot de passe': 'Confirm the password',
  'Nouvelle signature': 'New signature',
  '✍️ Dessiner': '✍️ Draw',
  '⌨️ Écrire': '⌨️ Type',
  '🖼️ Image': '🖼️ Image',
  'Noir': 'Black',
  'Bleu': 'Blue',
  'Rouge': 'Red',
  'Votre nom': 'Your name',
  '📷 Photo ou image de votre signature': '📷 Photo or image of your signature',
  'Supprimer le fond (papier)': 'Remove background (paper)',
  'Nettoyage du fond': 'Background cleanup',
  "Couleur de l'encre": 'Ink colour',
  "Couleur d'origine": 'Original colour',
  'Nom de la signature (ex. : Signature complète, Paraphe)': 'Signature name (e.g. Full signature, Initials)',
  'Enregistrer': 'Save',
  '🌐 Langue': '🌐 Language',
  'Language': 'Language',
  'Langue de l’application et des PDF signés (journal de preuve).': 'Language of the app and of signed PDFs (proof log).',
  'Nos offres': 'Our plans',

  // --- app.js ---
  'Partage direct non disponible sur cet appareil : le fichier a été téléchargé.': 'Direct sharing is not available on this device: the file was downloaded.',
  'Aucune signature. Créez-en une ci-dessous.': 'No signature yet. Create one below.',
  "Vous n'avez pas encore de signature.": "You don't have a signature yet.",
  'Cliquez sur « Nouvelle signature » pour en créer une.': 'Click “New signature” to create one.',
  'Télécharger PNG': 'Download PNG',
  'Supprimer': 'Delete',
  'Supprimer la signature « {name} » ?': 'Delete the signature “{name}”?',
  'Signature supprimée': 'Signature deleted',
  'Votre signature': 'Your signature',
  "Format d'image non pris en charge. Utilisez une photo JPG ou PNG.": 'Unsupported image format. Use a JPG or PNG photo.',
  'Dessinez votre signature dans le cadre.': 'Draw your signature in the box.',
  'Écrivez votre nom.': 'Type your name.',
  'Importez une image.': 'Import an image.',
  'La signature est vide.': 'The signature is empty.',
  'Signature enregistrée ✔': 'Signature saved ✔',
  "Ce fichier n'est pas un PDF.": 'This file is not a PDF.',
  'Impossible de lire ce PDF (fichier protégé ou endommagé ?).': 'Cannot read this PDF (protected or damaged file?).',
  'Page {i} / {n}': 'Page {i} / {n}',
  "Ouvrez d'abord un document PDF.": 'Open a PDF document first.',
  'Texte à ajouter (nom, mention « Lu et approuvé », lieu…) :': 'Text to add (name, “Read and approved”, place…):',
  'Lu et approuvé': 'Read and approved',
  'Modifier le texte :': 'Edit text:',
  'Modifier': 'Edit',
  'Redimensionner': 'Resize',
  'Signature': 'Signature',
  'signature': 'signature',
  'texte': 'text',
  'Signature électronique simple apposée sur l\'appareil du signataire, sans transmission du document à un tiers.':
    "Simple electronic signature applied on the signer's device, without sending the document to any third party.",
  'Journal de preuve de signature': 'Signature proof log',
  'Établi par Signature Numérique {v} le {date} ({tz}).': 'Generated by Digital Signature {v} on {date} ({tz}).',
  'Document': 'Document',
  'Nom : {name}': 'Name: {name}',
  'Nombre de pages : {n} (hors présente page)': 'Number of pages: {n} (excluding this page)',
  'Empreinte SHA-256 du document original :': 'SHA-256 fingerprint of the original document:',
  'Date et heure : {date} · {iso} (UTC)': 'Date and time: {date} · {iso} (UTC)',
  'Signataire déclaré : {name}': 'Declared signer: {name}',
  'non renseigné': 'not provided',
  'Licence : {id}': 'Licence: {id}',
  'Appareil : {ua}': 'Device: {ua}',
  'Éléments apposés ({n})': 'Elements applied ({n})',
  'Aucun élément.': 'No element.',
  '• Page {page} : {type} « {content} »': '• Page {page}: {type} “{content}”',
  'Historique du document': 'Document history',
  'Nature de la signature': 'Type of signature',
  "Signature électronique simple, apposée sur l'appareil du signataire. Le document n'a été transmis à aucun serveur. L'empreinte SHA-256 du fichier signé final est conservée dans l'historique de l'application du signataire ; toute modification ultérieure du fichier change cette empreinte. Le détail de ce journal est joint au PDF (journal-de-preuve.json).":
    "Simple electronic signature, applied on the signer's device. The document was not sent to any server. The SHA-256 fingerprint of the final signed file is kept in the signer's app history; any later change to the file changes this fingerprint. The details of this log are attached to the PDF (journal-de-preuve.json).",
  'Signé avec Signature Numérique': 'Signed with Digital Signature',
  'Document signé le {date}': 'Document signed on {date}',
  "Aucune signature n'a été placée. Exporter quand même ?": 'No signature has been placed. Export anyway?',
  'PDF signé exporté ✔': 'Signed PDF exported ✔',
  'Erreur lors de la génération du PDF.': 'Error while generating the PDF.',
  'Le partage a échoué.': 'Sharing failed.',
  'Aucun résultat.': 'No results.',
  'Aucun document pour le moment.': 'No documents yet.',
  'Les PDF que vous ouvrez et signez apparaîtront ici.': 'The PDFs you open and sign will appear here.',
  '{n} page(s) · {size} · modifié le {date}': '{n} page(s) · {size} · modified {date}',
  'Signé': 'Signed',
  'Brouillon': 'Draft',
  '« {name} » supprimé': '“{name}” deleted',
  'Document restauré': 'Document restored',
  '{n} page(s) · original {size}': '{n} page(s) · original {size}',
  'Importé le {date}': 'Imported on {date}',
  'Signé le {date}': 'Signed on {date}',
  "Empreinte SHA-256 du PDF signé, pour vérifier qu'il n'a pas été modifié": 'SHA-256 fingerprint of the signed PDF, to check it has not been modified',
  'Empreinte :': 'Fingerprint:',
  'Modifier / re-signer': 'Edit / sign again',
  'Continuer la signature': 'Continue signing',
  '📤 Partager le PDF signé': '📤 Share the signed PDF',
  '⬇️ Télécharger le PDF signé': '⬇️ Download the signed PDF',
  "📄 Télécharger l'original": '📄 Download the original',
  '🗑️ Supprimer': '🗑️ Delete',
  'Impossible de rouvrir ce document.': 'Cannot reopen this document.',
  "Supprimer « {name} » de l'historique ?": 'Delete “{name}” from the history?',
  'Document supprimé': 'Document deleted',
  'Ko': 'KB',
  'Mo': 'MB',
  // Événements de l'historique
  'Document importé': 'Document imported',
  'Signé ({sig}, {txt})': 'Signed ({sig}, {txt})',
  '{n} signature': '{n} signature',
  '{n} signatures': '{n} signatures',
  '{n} texte': '{n} text',
  '{n} textes': '{n} texts',
  'Exporté (téléchargement)': 'Exported (download)',
  'Partagé': 'Shared',
  'Rouvert pour modification': 'Reopened for editing',

  // --- security.js ---
  'Le code doit avoir au moins {n} chiffres.': 'The code must have at least {n} digits.',
  'Vérification…': 'Checking…',
  'Sans le code PIN, vos documents chiffrés ne peuvent pas être récupérés.\n\nVoulez-vous EFFACER toutes les données de cet appareil ? Vous pourrez ensuite restaurer une sauvegarde depuis Paramètres.':
    'Without the PIN code, your encrypted documents cannot be recovered.\n\nDo you want to ERASE all data on this device? You can then restore a backup from Settings.',
  'Confirmez : tout effacer sur cet appareil ?': 'Confirm: erase everything on this device?',
  "Trop d'essais. Réessayez dans {s} s.": 'Too many attempts. Try again in {s} s.',
  'Code incorrect. Patientez {s} s avant de réessayer.': 'Wrong code. Wait {s} s before trying again.',
  'Code incorrect. 1 essai avant blocage temporaire.': 'Wrong code. 1 attempt left before a temporary lock.',
  'Code incorrect. {n} essais avant blocage temporaire.': 'Wrong code. {n} attempts left before a temporary lock.',
  'Vos documents sont chiffrés sur cet appareil': 'Your documents are encrypted on this device',
  "4 à 6 chiffres. Avec 6 chiffres, c'est plus sûr.": '4 to 6 digits. 6 digits is safer.',
  'Confirmez le code PIN': 'Confirm the PIN code',
  'Saisissez-le une deuxième fois': 'Enter it a second time',
  'Les deux codes ne correspondent pas. Recommencez.': 'The two codes do not match. Start again.',
  'Code PIN actuel': 'Current PIN code',
  'Choisissez un code PIN': 'Choose a PIN code',
  'Chiffrement en cours…': 'Encrypting…',
  "Vos signatures et documents sont chiffrés sur l'appareil.": 'Your signatures and documents are being encrypted on the device.',
  'Code PIN activé ✔ Vos données sont chiffrées.': 'PIN code enabled ✔ Your data is encrypted.',
  "Impossible d'activer le code PIN.": 'Could not enable the PIN code.',
  'Nouveau code PIN': 'New PIN code',
  'Enregistrement…': 'Saving…',
  'Code PIN modifié ✔': 'PIN code changed ✔',
  "Le code PIN n'a pas pu être modifié.": 'The PIN code could not be changed.',
  'Désactiver le code PIN ? Vos signatures et documents seront stockés SANS chiffrement sur cet appareil.':
    'Disable the PIN code? Your signatures and documents will be stored WITHOUT encryption on this device.',
  'Déchiffrement en cours…': 'Decrypting…',
  'Code PIN désactivé.': 'PIN code disabled.',
  'Échec de la désactivation.': 'Could not disable.',
  "Verrouillage automatique après {n} min d'inactivité.": 'Auto-lock after {n} min of inactivity.',
  'Mot de passe de la sauvegarde': 'Backup password',
  'Au moins 8 caractères.': 'At least 8 characters.',
  'Les deux mots de passe sont différents.': 'The two passwords are different.',
  'Saisissez le mot de passe.': 'Enter the password.',
  'Choisissez un mot de passe pour chiffrer la sauvegarde. Notez-le bien : sans lui, la restauration est impossible.':
    'Choose a password to encrypt the backup. Write it down: without it, the backup cannot be restored.',
  'Préparation de la sauvegarde…': 'Preparing the backup…',
  'Chiffrement de vos signatures et documents.': 'Encrypting your signatures and documents.',
  'La sauvegarde a échoué.': 'The backup failed.',
  'Sauvegarde Signature Numérique': 'Digital Signature backup',
  'Sauvegarde annulée.': 'Backup cancelled.',
  'Sauvegarde créée ✔ Gardez le fichier en lieu sûr.': 'Backup created ✔ Keep the file somewhere safe.',
  'Fichier : {name}': 'File: {name}',
  'Restauration en cours…': 'Restoring…',
  'Restauré : {d} document(s), {s} signature(s) ✔': 'Restored: {d} document(s), {s} signature(s) ✔',
  'Mot de passe incorrect.': 'Wrong password.',
  "Ce fichier n'est pas une sauvegarde Signature Numérique.": 'This file is not a Digital Signature backup.',
  'La restauration a échoué.': 'The restore failed.',
  'Dernière sauvegarde il y a {n} jours. Si cet appareil est perdu, les documents récents le seront aussi.':
    'Last backup {n} days ago. If this device is lost, recent documents will be lost too.',
  'Aucune sauvegarde. Si cet appareil est perdu ou réinitialisé, vos documents seront perdus.':
    'No backup. If this device is lost or reset, your documents will be lost.',
  'Stockage protégé ✔': 'Storage protected ✔',
  "Le navigateur a refusé. Installez l'application sur l'écran d'accueil puis réessayez.":
    'The browser refused. Install the app on the home screen, then try again.',
  'Effacer TOUTES les signatures et TOUS les documents de cet appareil ?': 'Erase ALL signatures and ALL documents from this device?',
  'Dernière confirmation : cette action est irréversible sans sauvegarde.': 'Last confirmation: this cannot be undone without a backup.',
  'Activé ({n} chiffres) : vos données sont chiffrées sur cet appareil.': 'Enabled ({n} digits): your data is encrypted on this device.',
  'Désactivé : vos données ne sont pas chiffrées.': 'Disabled: your data is not encrypted.',
  'Dernière sauvegarde : {date}': 'Last backup: {date}',
  "Aucune sauvegarde pour l'instant.": 'No backup yet.',
  ' · {n} Mo utilisés': ' · {n} MB used',
  "Protégé contre l'effacement automatique": 'Protected against automatic deletion',
  "Non protégé : le navigateur peut effacer les données si l'appareil manque de place":
    'Not protected: the browser may delete the data if the device runs out of space',
  'Information non disponible sur ce navigateur.': 'Information not available in this browser.',
  "Vous pourrez l'activer plus tard dans ⚙️ Paramètres.": 'You can enable it later in ⚙️ Settings.',

  // --- offer.js / config.js ---
  "Code invalide : vérifiez qu'il a été copié en entier.": 'Invalid code: check that it was copied in full.',
  "Ce code n'est pas valide.": 'This code is not valid.',
  'Ce code a expiré.': 'This code has expired.',
  "L'activation des licences n'est pas encore configurée dans cette version.": 'Licence activation is not configured in this version yet.',
  'Activation impossible.': 'Activation failed.',
  'Offre {plan} activée ✔ {until}': '{plan} plan activated ✔ {until}',
  "jusqu'au {date}": 'until {date}',
  'à vie': 'for life',
  'ENTREPRISE': 'BUSINESS',
  'Offre {plan}': '{plan} plan',
  "Valable jusqu'au {date}": 'Valid until {date}',
  'Licence à vie': 'Lifetime licence',
  'n° {id}': 'no. {id}',
  "Votre licence a expiré le {date}. Renouvelez-la pour retrouver l'offre {plan}.": 'Your licence expired on {date}. Renew it to get the {plan} plan back.',
  '{used} / {limit} documents signés ce mois-ci': '{used} / {limit} documents signed this month',
  'Collez le code reçu du vendeur.': 'Paste the code you received from the vendor.',
  "Retirer la licence de cet appareil ? Vous repasserez à l'offre gratuite.": 'Remove the licence from this device? You will go back to the free plan.',
  'Licence retirée.': 'Licence removed.',
  'Nom enregistré ✔': 'Name saved ✔',
  "Vous avez utilisé vos {n} documents gratuits de ce mois-ci. Passez à l'offre Pro pour signer sans limite.":
    "You have used your {n} free documents this month. Upgrade to Pro to sign without limits.",
  "Bonjour, je souhaite l'offre {plan} ({period}) de Signature Numérique.": 'Hello, I would like the {plan} plan ({period}) of Digital Signature.',
  'Bonjour, je souhaite l\'offre {plan} ({period}) de Signature Numérique. Région : {region}.':
    'Hello, I would like the {plan} plan ({period}) of Digital Signature. Region: {region}.',
  'mensuelle': 'monthly',
  'annuelle': 'yearly',
  'Mensuel': 'Monthly',
  'Annuel': 'Yearly',
  'Actuelle': 'Current',
  'Gratuit': 'Free',
  'Pro': 'Pro',
  'Entreprise': 'Business',
  '{price} / mois': '{price} / month',
  'ou {price} / an (2 mois offerts)': 'or {price} / year (2 months free)',
  "ou {price} / an · jusqu'à 5 utilisateurs": 'or {price} / year · up to 5 users',
  '{n} documents signés par mois': '{n} signed documents per month',
  'Mention « Signé avec Signature Numérique »': '“Signed with Digital Signature” notice',
  'Code PIN et sauvegarde chiffrée': 'PIN code and encrypted backup',
  'Documents illimités': 'Unlimited documents',
  'Sans mention sur le PDF': 'No notice on the PDF',
  'Journal de preuve joint au PDF': 'Proof log attached to the PDF',
  'Tout ce qui est dans Pro': 'Everything in Pro',
  "Jusqu'à 5 utilisateurs": 'Up to 5 users',
  'Assistance prioritaire': 'Priority support',
  'Logo et cachet (bientôt)': 'Logo and stamp (coming soon)',
  'Région de facturation': 'Billing region',
  'Afrique (zone FCFA)': 'Africa (CFA franc zone)',
  'Afrique (autres pays)': 'Africa (other countries)',
  'Europe': 'Europe',
  'Amérique du Nord': 'North America',
  'Reste du monde': 'Rest of the world',
  'Paiement par Mobile Money (Wave, Orange Money, MTN…). Vous recevez ensuite un code d\'activation par WhatsApp.':
    "Payment by Mobile Money (Wave, Orange Money, MTN…). You then receive an activation code via WhatsApp.",
  "Paiement par Wave, Orange Money ou Free Money. Vous recevez ensuite un code d'activation par WhatsApp.":
    'Payment by Wave, Orange Money or Free Money. You then receive an activation code via WhatsApp.',
  "Paiement sécurisé en ligne. Vous recevez ensuite votre code d'activation par e-mail.":
    'Secure online payment. You then receive your activation code by e-mail.',
  "Écrivez-nous sur WhatsApp pour payer. Vous recevez ensuite un code d'activation.":
    'Message us on WhatsApp to pay. You then receive an activation code.',
  "Contactez votre revendeur pour payer et recevoir un code d'activation.": 'Contact your reseller to pay and receive an activation code.',
  "Vos documents restent sur votre appareil, quelle que soit l'offre.": 'Your documents stay on your device, whatever the plan.',
  "J'ai un code d'activation": 'I have an activation code',
};

const DICTS = { en: EN };
const dict = DICTS[lang] ? Object.fromEntries(Object.entries(DICTS[lang]).map(([k, v]) => [norm(k), v])) : null;
const missing = new Set();
if (dict) window.__i18nMissing = missing;

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);

/** Traduit un texte français (clé) dans la langue de l'application, avec variables {nom}. */
export function t(s, vars) {
  if (!dict || s == null) return fill(String(s ?? ''), vars);
  const tr = dict[norm(s)];
  if (tr === undefined) { missing.add(s); return fill(s, vars); }
  return fill(tr, vars);
}

/** Comme t(), mais sans signaler l'absence (anciens libellés enregistrés). */
export function tMaybe(s) {
  if (!dict || s == null) return s;
  return dict[norm(s)] ?? s;
}

/** Traduit les textes fixes de la page (nœuds texte + placeholder/title/aria-label). */
export function applyI18n(root = document.body) {
  document.documentElement.lang = lang;
  if (!dict) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('script,style,code,[data-no-i18n]')
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const v = n.nodeValue;
    if (!/\p{L}/u.test(v)) continue; // chiffres, symboles, émojis seuls
    const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
    n.nodeValue = lead + t(v.trim()) + trail;
  }
  for (const el of root.querySelectorAll('[placeholder],[title],[aria-label]')) {
    for (const a of ['placeholder', 'title', 'aria-label']) {
      const v = el.getAttribute(a);
      if (v && v.trim()) el.setAttribute(a, t(v));
    }
  }
  if (document.title) document.title = t(document.title);
}

/** Pluriel selon la langue : en français 0 et 1 sont au singulier, en anglais seul 1 l'est. */
export const isPlural = (n) => (lang === 'fr' ? n > 1 : n !== 1);

export function setLang(l) {
  try { localStorage.setItem('lang', l); } catch { /* ignore */ }
  location.reload();
}
