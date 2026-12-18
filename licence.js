// Licences vérifiées sur l'appareil, sans serveur.
//
// Un code de licence a la forme « SN1-<données>.<signature> » :
//  - <données> : JSON en base64url { v, id, plan, name, tel, issued, expires } ;
//  - <signature> : ECDSA P-256 / SHA-256 des <données>, faite avec la clé PRIVÉE du vendeur (admin.html).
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

/** Renvoie { payload } ou { error: 'format' | 'config' | 'signature' }. */
export async function verifyToken(token) {
  const m = /^SN1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(token || '').replace(/\s+/g, ''));
  if (!m) return { error: 'format' };
  const key = await getPublicKey();
  if (!key) return { error: 'config' };
  let ok = false;
  try {
    ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromB64u(m[2]), new TextEncoder().encode(m[1]));
  } catch { ok = false; }
  if (!ok) return { error: 'signature' };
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
