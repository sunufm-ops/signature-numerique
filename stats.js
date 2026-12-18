// Compteur anonyme d'utilisation (GoatCounter), pour mesurer l'usage de l'application.
// Seuls des NOMS D'ÉVÉNEMENTS sont envoyés (ex. « document-signe ») : jamais un document, une signature,
// un nom de fichier, un nom de personne ni un contenu. Pas de cookie, pas de script externe :
// une simple image de 1 × 1 pixel. L'utilisateur peut le désactiver dans Paramètres.
import { STATS_GOATCOUNTER } from './config.js';

const KEY = 'stats';
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export const statsConfigured = () => Boolean(STATS_GOATCOUNTER);

export function statsEnabled() {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}

export function setStatsEnabled(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* ignore */ }
}

function send(p, event) {
  if (!STATS_GOATCOUNTER || !statsEnabled() || location.protocol === 'file:' || !navigator.onLine) return;
  // en développement (localhost), on ne compte pas, sauf test explicite
  try { if (local && localStorage.getItem('stats-debug') !== '1') return; } catch { return; }
  const q = new URLSearchParams({ p, rnd: Math.random().toString(36).slice(2) });
  if (event) q.set('e', 'true');
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.src = `https://${STATS_GOATCOUNTER}.goatcounter.com/count?${q}`;
}

/** Ouverture de l'application (une fois par jour et par appareil). */
export function countVisit() {
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem('stats-day') === today) return;
    localStorage.setItem('stats-day', today);
  } catch { /* ignore */ }
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  send(installed ? '/app-installee' : '/app', false);
}

/** Événement anonyme : 'document-ouvert', 'document-signe', 'partage', 'signature-creee', 'installation'. */
export function countEvent(name) {
  send(name, true);
}
