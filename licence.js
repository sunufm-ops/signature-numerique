// Licences vérifiées sur l'appareil, sans serveur.
//
// Un code de licence est signé (ECDSA P-256 / SHA-256) avec la clé PRIVÉE du vendeur (admin.html).
// Format actuel : code court « SN2-… » (voir verifyToken). Les anciens codes longs « SN1-… » restent acceptés.
// L'application vérifie la signature avec la clé PUBLIQUE de config.js : un code modifié est refusé.
import { meta } from './db.js';
import { LICENCE_PUBLIC_KEY, FREE_DOCS_PER_MONTH } from './config.js';

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const fromB64u = (s) => fromB64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));

let publicKey = null;
async function getPublicKey() {
  if (!LICENCE_PUBLIC_KEY) return null;
  if (!publicKey) {
    publicKey = await crypto.subtle.importKey('spki', fromB64(LICENCE_PUBLIC_KEY),
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  }
  return publicKey;
}

export const licencesConfigured = () => !!LICENCE_PUBLIC_KEY;

// Code court « SN2-… » (≈ 100 caractères) : 10 octets de données + 64 octets de signature, en base64url.
//  octet 0 : version (2) · octet 1 : offre (1 = pro, 2 = entreprise) · octets 2-5 : numéro aléatoire
//  octets 6-7 : jour d'émission · octets 8-9 : dernier jour de validité (0xFFFF = à vie)
//  Les jours sont comptés depuis le 1er janvier 2024 (UTC).
export const DAY0 = Date.UTC(2024, 0, 1);
const DAY = 86400000;
const PLAN_CODES = { 1: 'pro', 2: 'entreprise' };

async function verifySig(sig, data) {
  const key = await getPublicKey();
  if (!key) return 'config';
  try {
    return (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, data)) ? 'ok' : 'signature';
  } catch {
    return 'signature';
  }
}

/** Renvoie { payload } ou { error: 'format' | 'config' | 'signature' }. Accepte les codes courts (SN2) et longs (SN1). */
export async function verifyToken(token) {
  const clean = String(token || '').replace(/\s+/g, '');

  const short = /^SN2-([A-Za-z0-9_-]+)$/.exec(clean);
  if (short) {
    let bytes;
    try { bytes = fromB64u(short[1]); } catch { return { error: 'format' }; }
    if (bytes.length !== 74 || bytes[0] !== 2 || !PLAN_CODES[bytes[1]]) return { error: 'format' };
    const res = await verifySig(bytes.slice(10), bytes.slice(0, 10));
    if (res !== 'ok') return { error: res };
    const dv = new DataView(bytes.buffer, bytes.byteOffset, 10);
    const issuedDay = dv.getUint16(6), lastDay = dv.getUint16(8);
    const id = 'L' + [...bytes.slice(2, 6)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
    return {
      payload: {
        v: 2, id, plan: PLAN_CODES[bytes[1]],
        issued: DAY0 + issuedDay * DAY,
        expires: lastDay === 0xFFFF ? null : DAY0 + (lastDay + 1) * DAY - 1,
      },
      token: clean,
    };
  }

  const m = /^SN1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(clean);
  if (!m) return { error: 'format' };
  let sig;
  try { sig = fromB64u(m[2]); } catch { return { error: 'format' }; }
  const res = await verifySig(sig, new TextEncoder().encode(m[1]));
  if (res !== 'ok') return { error: res };
  try {
    return { payload: JSON.parse(new TextDecoder().decode(fromB64u(m[1]))), token: `SN1-${m[1]}.${m[2]}` };
  } catch {
    return { error: 'format' };
  }
}

/** Heure « qui ne recule pas » : reculer la date du téléphone ne prolonge pas une licence. */
export async function trustedNow() {
  const last = (await meta.get('clock')) || 0;
  const now = Math.max(Date.now(), last);
  if (now > last) await meta.set('clock', now);
  return now;
}

export async function getLicence() {
  const token = await meta.get('licence');
  if (!token) return null;
  const r = await verifyToken(token);
  if (!r.payload) return null;
  const now = await trustedNow();
  return { ...r.payload, token, expired: r.payload.expires != null && now > r.payload.expires };
}

export async function currentPlan() {
  const l = await getLicence();
  return l && !l.expired ? l.plan : 'gratuit';
}

/** Active un code. Renvoie { payload } ou { error: 'format' | 'config' | 'signature' | 'expired' }. */
export async function activate(token) {
  const r = await verifyToken(token);
  if (r.error) return r;
  if (r.payload.expires != null && (await trustedNow()) > r.payload.expires) return { error: 'expired' };
  await meta.set('licence', r.token);
  return r;
}

export async function deactivate() {
  await meta.del('licence');
}

// --- Quota de l'offre gratuite (documents distincts signés dans le mois) -----
async function usage() {
  const month = new Date(await trustedNow()).toISOString().slice(0, 7);
  const u = await meta.get('usage');
  return u && u.month === month ? u : { month, docs: [] };
}

export async function freeUsage() {
  const u = await usage();
  return { used: u.docs.length, limit: FREE_DOCS_PER_MONTH };
}

/** Un document déjà compté ce mois-ci peut être ré-exporté sans consommer de quota. */
export async function canSign(docId) {
  if ((await currentPlan()) !== 'gratuit') return true;
  const u = await usage();
  return u.docs.includes(docId) || u.docs.length < FREE_DOCS_PER_MONTH;
}

export async function recordSign(docId) {
  if ((await currentPlan()) !== 'gratuit') return;
  const u = await usage();
  if (!u.docs.includes(docId)) {
    u.docs.push(docId);
    await meta.set('usage', u);
  }
}
