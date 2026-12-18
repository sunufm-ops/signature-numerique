// Réglages commerciaux de l'application.
export const APP_VERSION = '1.2.0';

// Clé publique de vérification des licences (format SPKI, base64).
// Elle se génère sur la page vendeur admin.html (bouton « Générer mes clés »).
// La clé PRIVÉE correspondante reste dans le navigateur du vendeur et ne doit jamais être publiée.
export const LICENCE_PUBLIC_KEY = '';

// Numéro WhatsApp du vendeur au format international sans « + » (ex. '221770000000').
// Laissé vide, l'écran des offres indique simplement de contacter le vendeur.
export const SALES_WHATSAPP = '';

export const FREE_DOCS_PER_MONTH = 3;

export const PLANS = {
  gratuit: {
    label: 'Gratuit',
    price: '0 FCFA',
    features: [`${FREE_DOCS_PER_MONTH} documents signés par mois`, 'Mention « Signé avec Signature Numérique »', 'Code PIN et sauvegarde chiffrée'],
  },
  pro: {
    label: 'Pro',
    price: '3 000 FCFA / mois',
    alt: 'ou 30 000 FCFA / an (2 mois offerts)',
    features: ['Documents illimités', 'Sans mention sur le PDF', 'Journal de preuve joint au PDF', 'Code PIN et sauvegarde chiffrée'],
  },
  entreprise: {
    label: 'Entreprise',
    price: '20 000 FCFA / mois',
    alt: 'ou 200 000 FCFA / an · jusqu\'à 5 utilisateurs',
    features: ['Tout ce qui est dans Pro', 'Jusqu\'à 5 utilisateurs', 'Assistance prioritaire', 'Logo et cachet (bientôt)'],
  },
};
