// Stockage local (IndexedDB), chiffré par code PIN si l'utilisateur l'active.
// Les documents ne quittent jamais l'appareil.
import {
  PIN_ITERATIONS, randomBytes, deriveWrappingKey, derivePasswordKey, generateDataKey,
  wrapDataKey, unwrapDataKey, encrypt, decrypt, pack, unpack, u32, readU32, concat, toB64, fromB64,
} from './crypto.js';

export function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

const DB_NAME = 'signature-numerique';
const DB_VERSION = 2;
const SECURE_STORES = ['signatures', 'documents', 'files'];
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = req.result;
        const t = req.transaction;
        if (!db.objectStoreNames.contains('signatures')) db.createObjectStore('signatures', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('documents')) db.createObjectStore('documents', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
        // v1 -> v2 : les PDF (lourds) sont séparés des fiches de l'historique (légères)
        if (e.oldVersion === 1) {
          const files = t.objectStore('files');
          t.objectStore('documents').openCursor().onsuccess = (ev) => {
            const cur = ev.target.result;
            if (!cur) return;
            const d = cur.value;
            if (d.originalBlob) files.put({ id: `${d.id}:original`, blob: d.originalBlob });
            if (d.signedBlob) files.put({ id: `${d.id}:signed`, blob: d.signedBlob });
            delete d.originalBlob;
            delete d.signedBlob;
            cur.update(d);
            cur.continue();
          };
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req && 'result' in req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const raw = {
  all: (s) => tx(s, 'readonly', (o) => o.getAll()),
  get: (s, id) => tx(s, 'readonly', (o) => o.get(id)),
  put: (s, v) => tx(s, 'readwrite', (o) => o.put(v)),
  del: (s, id) => tx(s, 'readwrite', (o) => o.delete(id)),
  clear: (s) => tx(s, 'readwrite', (o) => o.clear()),
};

// ---------------------------------------------------------------------------
// Coffre : état du verrouillage
// ---------------------------------------------------------------------------
export const vault = { enabled: false, key: null, pinLength: 0 };
let waiters = [];
export const isLocked = () => vault.enabled && !vault.key;
export function whenUnlocked() {
  if (!isLocked()) return Promise.resolve();
  return new Promise((r) => waiters.push(r));
}
function setKey(key) {
  vault.key = key;
  if (key) { waiters.forEach((r) => r()); waiters = []; }
}

export const meta = {
  get: async (id) => (await raw.get('meta', id))?.value,
  set: (id, value) => raw.put('meta', { id, value }),
  del: (id) => raw.del('meta', id),
};

/** À appeler au démarrage. Indique si un code PIN est requis. */
export async function initVault() {
  const lock = await meta.get('lock');
  vault.enabled = !!lock;
  vault.pinLength = lock?.pinLength || 0;
  vault.key = null;
  return { locked: vault.enabled };
}

async function dataKeyFromPin(pin) {
  const lock = await meta.get('lock');
  const kek = await deriveWrappingKey(pin, lock.salt, lock.iterations);
  return unwrapDataKey({ iv: lock.iv, wrapped: lock.wrapped }, kek);
}

export async function unlock(pin) {
  try {
    setKey(await dataKeyFromPin(pin));
    return true;
  } catch {
    return false;
  }
}

export function lockNow() {
  if (vault.enabled) vault.key = null;
}

async function storeLock(dek, pin) {
  const salt = randomBytes(16);
  const kek = await deriveWrappingKey(pin, salt, PIN_ITERATIONS);
  const w = await wrapDataKey(dek, kek);
  await meta.set('lock', { salt, iterations: PIN_ITERATIONS, iv: w.iv, wrapped: w.wrapped, pinLength: pin.length });
  vault.pinLength = pin.length;
}

/** Active le code PIN et chiffre tout ce qui est déjà enregistré. */
export async function enablePin(pin) {
  const dek = await generateDataKey();
  await storeLock(dek, pin);
  vault.enabled = true;
  setKey(dek);
  for (const s of SECURE_STORES) {
    for (const rec of await raw.all(s)) {
      if (!rec.__enc) await raw.put(s, await encode(rec));
    }
  }
}

export async function changePin(oldPin, newPin) {
  let dek;
  try { dek = await dataKeyFromPin(oldPin); } catch { return false; }
  await storeLock(dek, newPin);
  setKey(dek);
  return true;
}

/** Retire le code PIN : tout est déchiffré et stocké en clair sur l'appareil. */
export async function disablePin(pin) {
  let dek;
  try { dek = await dataKeyFromPin(pin); } catch { return false; }
  setKey(dek);
  for (const s of SECURE_STORES) {
    for (const rec of await raw.all(s)) {
      if (rec.__enc) await raw.put(s, await decode(rec));
    }
  }
  await meta.del('lock');
  vault.enabled = false;
  vault.key = null;
  vault.pinLength = 0;
  return true;
}

/** Efface toutes les données de l'application sur cet appareil. */
export async function wipeAll() {
  for (const s of [...SECURE_STORES, 'meta']) await raw.clear(s);
  vault.enabled = false;
  vault.key = null;
  vault.pinLength = 0;
}

// ---------------------------------------------------------------------------
// Lecture / écriture (transparentes : chiffrées si le PIN est actif)
// ---------------------------------------------------------------------------
async function encode(value) {
  if (!vault.enabled) return value;
  await whenUnlocked();
  const { iv, ct } = await encrypt(vault.key, await pack(value));
  return { id: value.id, __enc: 1, iv, ct };
}

async function decode(rec) {
  if (!rec || !rec.__enc) return rec;
  await whenUnlocked();
  return unpack(await decrypt(vault.key, rec.iv, rec.ct));
}

export const db = {
  all: async (s) => Promise.all((await raw.all(s)).map(decode)),
  get: async (s, id) => decode(await raw.get(s, id)),
  put: async (s, v) => raw.put(s, await encode(v)),
  del: (s, id) => raw.del(s, id),
};

// ---------------------------------------------------------------------------
// Documents : fiche (légère) + fichiers PDF (lourds) stockés à part
// ---------------------------------------------------------------------------
export const docs = {
  list: () => db.all('documents'),
  getFile: async (id, kind) => (await db.get('files', `${id}:${kind}`))?.blob || null,
  async load(id) {
    const d = await db.get('documents', id);
    if (!d) return null;
    d.originalBlob = await docs.getFile(id, 'original');
    d.signedBlob = await docs.getFile(id, 'signed');
    return d;
  },
  /** files : { original: true, signed: true } pour (ré)écrire les PDF. */
  async save(doc, files = {}) {
    const { originalBlob, signedBlob, pages, ...record } = doc;
    record.hasSigned = !!signedBlob || !!record.hasSigned;
    await db.put('documents', record);
    if (files.original && originalBlob) await db.put('files', { id: `${doc.id}:original`, blob: originalBlob });
    if (files.signed && signedBlob) await db.put('files', { id: `${doc.id}:signed`, blob: signedBlob });
  },
  async remove(id) {
    await db.del('documents', id);
    await db.del('files', `${id}:original`);
    await db.del('files', `${id}:signed`);
  },
};

// ---------------------------------------------------------------------------
// Sauvegarde chiffrée (fichier .snbak protégé par mot de passe)
// ---------------------------------------------------------------------------
const MAGIC = new TextEncoder().encode('SNBK');
const BACKUP_ITERATIONS = 310000;

export async function exportBackup(password) {
  const entries = [];
  for (const s of SECURE_STORES) {
    for (const v of await db.all(s)) entries.push(await pack({ ...v, __store: s }));
  }
  const body = concat([u32(entries.length), ...entries.flatMap((e) => [u32(e.length), e])]);
  const salt = randomBytes(16);
  const key = await derivePasswordKey(password, salt, BACKUP_ITERATIONS);
  const { iv, ct } = await encrypt(key, body);
  const header = new TextEncoder().encode(JSON.stringify({
    app: 'signature-numerique', version: 1, createdAt: Date.now(),
    salt: toB64(salt), iterations: BACKUP_ITERATIONS, iv: toB64(iv),
  }));
  return new Blob([MAGIC, u32(1), u32(header.length), header, ct], { type: 'application/octet-stream' });
}

/** Renvoie { signatures, documents } importés, ou lève 'format' / 'password'. */
export async function importBackup(file, password) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.length < 12 || new TextDecoder().decode(buf.subarray(0, 4)) !== 'SNBK') throw new Error('format');
  const hLen = readU32(buf, 8);
  const header = JSON.parse(new TextDecoder().decode(buf.subarray(12, 12 + hLen)));
  const key = await derivePasswordKey(password, fromB64(header.salt), header.iterations);
  let body;
  try {
    body = await decrypt(key, fromB64(header.iv), buf.subarray(12 + hLen));
  } catch {
    throw new Error('password');
  }
  const count = readU32(body, 0);
  let off = 4;
  const imported = new Set();
  const stats = { signatures: 0, documents: 0 };
  for (let i = 0; i < count; i++) {
    const len = readU32(body, off);
    const v = unpack(body.subarray(off + 4, off + 4 + len));
    off += 4 + len;
    const store = v.__store;
    delete v.__store;
    const existing = await db.get(store, v.id);
    if (store === 'signatures') {
      if (!existing) { await db.put(store, v); stats.signatures++; }
    } else if (store === 'documents') {
      if (!existing || (existing.updatedAt || 0) < (v.updatedAt || 0)) {
        await db.put(store, v);
        imported.add(v.id);
        stats.documents++;
      }
    } else if (store === 'files') {
      if (imported.has(v.id.split(':')[0]) || !existing) await db.put(store, v);
    }
  }
  return stats;
}
