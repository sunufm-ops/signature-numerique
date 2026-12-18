// Réglages commerciaux de l'application.
export const APP_VERSION = '1.3.0';

// Clé publique de vérification des licences (format SPKI, base64).
// Elle se génère sur la page vendeur admin.html (bouton « Générer mes clés »).
// La clé PRIVÉE correspondante reste dans le navigateur du vendeur et ne doit jamais être publiée.
export const LICENCE_PUBLIC_KEY = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAExUcfUnb634Oftr9Z0d/gcZRO4jjN8E5h9WPf6avj4wSYcNEB+3JMjP89Zc0jUMPllgDYRKHt1wNfqMIcrsQdrA==';

// Numéro WhatsApp du vendeur au format international sans « + » (ex. '221770000000').
// Laissé vide, l'écran des offres indique simplement de contacter le vendeur.
export const SALES_WHATSAPP = '221776831648';

// Marché visé :
//  'senegal'       → français par défaut, prix en FCFA uniquement, paiement Wave / Orange Money / Free Money ;
//  'international' → langue du téléphone, prix selon la région (choix de la région dans la fenêtre des offres).
export const MARKET = 'senegal';

export const FREE_DOCS_PER_MONTH = 3;

// Offres. Les textes sont en français et traduits à l'affichage (i18n.js).
// Les prix dépendent de la région de facturation (REGIONS ci-dessous).
export const PLANS = {
  gratuit: {
    label: 'Gratuit',
    features: [['{n} documents signés par mois', { n: FREE_DOCS_PER_MONTH }], 'Mention « Signé avec Signature Numérique »', 'Code PIN et sauvegarde chiffrée'],
  },
  pro: {
    label: 'Pro',
    alt: 'ou {price} / an (2 mois offerts)',
    features: ['Documents illimités', 'Sans mention sur le PDF', 'Journal de preuve joint au PDF', 'Code PIN et sauvegarde chiffrée'],
  },
  entreprise: {
    label: 'Entreprise',
    alt: "ou {price} / an · jusqu'à 5 utilisateurs",
    features: ['Tout ce qui est dans Pro', "Jusqu'à 5 utilisateurs", 'Assistance prioritaire', 'Logo et cachet (bientôt)'],
  },
};

// Prix par région : [mensuel, annuel] dans la devise de la région (code ISO 4217).
// pay : 'mobile' = Mobile Money + code envoyé par WhatsApp ; 'card' = carte bancaire.
// checkout (facultatif) : liens de paiement en ligne (ex. Stripe Payment Links, Paystack, CinetPay)
//   par offre et période ; s'il est vide, l'achat passe par WhatsApp (SALES_WHATSAPP).
export const REGIONS = {
  'afrique-fcfa': {
    label: 'Afrique (zone FCFA)', currency: 'XOF', pay: 'mobile',
    prices: { pro: [3000, 30000], entreprise: [20000, 200000] },
    checkout: {},
  },
  afrique: {
    label: 'Afrique (autres pays)', currency: 'USD', pay: 'mobile',
    prices: { pro: [5, 50], entreprise: [35, 350] },
    checkout: {},
  },
  europe: {
    label: 'Europe', currency: 'EUR', pay: 'card',
    prices: { pro: [6.99, 59], entreprise: [29, 290] },
    checkout: {}, // ex. { pro: { m: 'https://buy.stripe.com/…', y: 'https://buy.stripe.com/…' } }
  },
  'amerique-nord': {
    label: 'Amérique du Nord', currency: 'USD', pay: 'card',
    prices: { pro: [7.99, 69], entreprise: [34, 340] },
    checkout: {},
  },
  monde: {
    label: 'Reste du monde', currency: 'USD', pay: 'card',
    prices: { pro: [4.99, 45], entreprise: [25, 250] },
    checkout: {},
  },
};
