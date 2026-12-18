// Chiffrement local (Web Crypto, rien ne quitte l'appareil).
//
// Schéma :
//  - une clé de données (DEK, AES-GCM 256 bits) chiffre chaque enregistrement ;
//  - la DEK est elle-même chiffrée (« enveloppée ») par une clé dérivée du code PIN
//    (PBKDF2-SHA-256). Changer de PIN = ré-envelopper la DEK, sans tout re-chiffrer.
//  - un mauvais PIN est détecté par l'échec du déchiffrement authentifié (AES-GCM).

const te = new TextEncoder();
const td = new TextDecoder();
export const PIN_ITERATIONS = 310000;

export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

async function deriveKey(secret, salt, iterations, usages) {
  const base = await crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export const deriveWrappingKey = (pin, salt, iterations) => deriveKey(pin, salt, iterations, ['wrapKey', 'unwrapKey']);
export const derivePasswordKey = (pwd, salt, iterations) => deriveKey(pwd, salt, iterations, ['encrypt', 'decrypt']);

export function generateDataKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function wrapDataKey(dek, kek) {
  const iv = randomBytes(12);
  const wrapped = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  return { iv, wrapped: new Uint8Array(wrapped) };
}

/** Lève une erreur si le PIN (donc la clé d'enveloppe) est faux. */
export function unwrapDataKey(w, kek) {
  return crypto.subtle.unwrapKey('raw', w.wrapped, kek, { name: 'AES-GCM', iv: w.iv },
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function encrypt(key, bytes) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  return { iv, ct: new Uint8Array(ct) };
}

export async function decrypt(key, iv, ct) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
}

// --- Sérialisation d'un enregistrement (JSON + Blobs de premier niveau) ------
export async function pack(obj) {
  const blobs = [];
  const json = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v instanceof Blob) {
      blobs.push(new Uint8Array(await v.arrayBuffer()));
      json[k] = { __blob: blobs.length - 1, type: v.type };
    } else {
      json[k] = v;
    }
  }
  json.__sizes = blobs.map((b) => b.length);
  const head = te.encode(JSON.stringify(json));
  return concat([u32(head.length), head, ...blobs]);
}

export function unpack(bytes) {
  const len = readU32(bytes, 0);
  const json = JSON.parse(td.decode(bytes.subarray(4, 4 + len)));
  let off = 4 + len;
  const parts = json.__sizes.map((n) => { const p = bytes.slice(off, off + n); off += n; return p; });
  delete json.__sizes;
  for (const [k, v] of Object.entries(json)) {
    if (v && typeof v === 'object' && '__blob' in v) json[k] = new Blob([parts[v.__blob]], { type: v.type });
  }
  return json;
}

// --- Petits utilitaires binaires ---------------------------------------------
export function u32(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
}
export const readU32 = (b, off) => new DataView(b.buffer, b.byteOffset + off, 4).getUint32(0);
export function concat(parts) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}
export const toB64 = (u8) => btoa(String.fromCharCode(...u8));
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
