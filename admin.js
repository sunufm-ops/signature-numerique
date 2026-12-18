// Espace vendeur : clés de licence et création de codes d'activation.
// Tout se passe dans ce navigateur ; la clé privée n'est envoyée nulle part.
const $ = (s) => document.querySelector(s);
const toB64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const toB64u = (u8) => toB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const PLAN_LABEL = { pro: 'Pro', entreprise: 'Entreprise' };
const fmtDay = (ts) => (ts ? new Date(ts).toLocaleDateString('fr-FR') : 'à vie');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3000);
}

// --- Petit stockage local (IndexedDB) ----------------------------------------
const dbp = new Promise((res, rej) => {
  const r = indexedDB.open('signature-numerique-vendeur', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('kv', { keyPath: 'id' });
    r.result.createObjectStore('issued', { keyPath: 'id' });
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function op(store, mode, fn) {
  const db = await dbp;
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const q = fn(t.objectStore(store));
    t.oncomplete = () => res(q.result);
    t.onerror = () => rej(t.error);
  });
}

// --- Clés --------------------------------------------------------------------
let keys = null; // { privateJwk, publicB64, privateKey }

async function loadKeys() {
  const k = await op('kv', 'readonly', (s) => s.get('keys'));
  if (k) {
    keys = { ...k, privateKey: await crypto.subtle.importKey('jwk', k.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  }
  render();
}

async function saveKeys(privateJwk, publicB64) {
  await op('kv', 'readwrite', (s) => s.put({ id: 'keys', privateJwk, publicB64, createdAt: Date.now() }));
  await loadKeys();
}

$('#btn-gen').onclick = async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicB64 = toB64(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
  await saveKeys(privateJwk, publicB64);
  toast('Clés créées ✔ Pensez à les sauvegarder.');
};

$('#btn-copy-pub').onclick = async () => {
  await navigator.clipboard.writeText(keys.publicB64);
  toast('Clé publique copiée');
};

$('#btn-export-keys').onclick = () => {
  const blob = new Blob([JSON.stringify({ app: 'signature-numerique-vendeur', privateJwk: keys.privateJwk, publicB64: keys.publicB64 }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'cles-licence-SECRET.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

$('#keys-file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j.privateJwk || !j.publicB64) throw new Error();
    if (keys && keys.publicB64 !== j.publicB64 && !confirm('Remplacer les clés actuelles ? Les codes déjà créés avec les anciennes clés ne seront plus reconnus par une application configurée avec les nouvelles.')) return;
    await saveKeys(j.privateJwk, j.publicB64);
    toast('Clés restaurées ✔');
  } catch {
    toast('Fichier de clés invalide.');
  }
};

// --- Création d'un code -------------------------------------------------------
function addMonths(ts, n) {
  const d = new Date(ts);
  d.setMonth(d.getMonth() + n);
  d.setHours(23, 59, 59, 0);
  return d.getTime();
}

let lastMessage = '';
let lastSubject = '';
$('#btn-create').onclick = async () => {
  const name = $('#c-name').value.trim();
  if (!name) return toast('Indiquez le nom du client.');
  const tel = $('#c-tel').value.replace(/\D/g, '');
  const plan = $('#c-plan').value;
  const dur = $('#c-duration').value;
  const now = Date.now();
  // Code court SN2 : 10 octets (version, offre, numéro, jour d'émission, dernier jour) + signature de 64 octets
  const DAY0 = Date.UTC(2024, 0, 1), DAY = 86400000;
  const rnd = crypto.getRandomValues(new Uint8Array(4));
  const data = new Uint8Array(10);
  const dv = new DataView(data.buffer);
  data[0] = 2;
  data[1] = plan === 'entreprise' ? 2 : 1;
  data.set(rnd, 2);
  dv.setUint16(6, Math.floor((now - DAY0) / DAY));
  const expires = dur === 'life' ? null : addMonths(now, +dur);
  const lastDay = expires == null ? 0xFFFF : Math.floor((expires - DAY0) / DAY);
  dv.setUint16(8, lastDay);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, data));
  const full = new Uint8Array(74);
  full.set(data); full.set(sig, 10);
  const token = `SN2-${toB64u(full)}`;
  const id = 'L' + [...rnd].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  const payload = { v: 2, id, plan, name, tel: tel || undefined, issued: now, expires: lastDay === 0xFFFF ? null : DAY0 + (lastDay + 1) * DAY - 1 };
  const link = `${$('#c-url').value.trim()}#licence=${token}`;

  await op('issued', 'readwrite', (s) => s.put({ ...payload, email: $('#c-email').value.trim() || undefined, note: $('#c-note').value.trim(), token }));
  $('#r-code').textContent = token;
  $('#r-link').textContent = link;
  const email = $('#c-email').value.trim();
  const lang = $('#c-lang').value;
  const until = dur === 'life' ? null : new Date(payload.expires);
  if (lang === 'en') {
    const planEn = { pro: 'Pro', entreprise: 'Business' }[plan];
    const validity = until ? `valid until ${until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'lifetime';
    lastSubject = `Your Digital Signature ${planEn} activation code`;
    lastMessage = `Hello ${name},\nthank you for purchasing the ${planEn} plan of Digital Signature (${validity}).\n\nOpen this link on your phone or computer to activate it:\n${link}\n\nOr paste this code in Settings > My plan:\n${token}`;
  } else {
    lastSubject = `Votre code d'activation Signature Numérique ${PLAN_LABEL[plan]}`;
    lastMessage = `Bonjour ${name},\nmerci pour votre achat de l'offre ${PLAN_LABEL[plan]} de Signature Numérique (${dur === 'life' ? 'à vie' : `valable jusqu'au ${fmtDay(payload.expires)}`}).\n\nOuvrez ce lien sur votre téléphone pour l'activer :\n${link}\n\nOu collez ce code dans Paramètres > Mon offre :\n${token}`;
  }
  $('#r-wa').href = `https://wa.me/${tel}?text=${encodeURIComponent(lastMessage)}`;
  $('#r-wa').classList.toggle('hidden', !tel);
  $('#r-mail').href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(lastSubject)}&body=${encodeURIComponent(lastMessage)}`;
  $('#r-mail').classList.toggle('hidden', !email);
  $('#result').classList.remove('hidden');
  renderList();
  toast('Code créé ✔');
};

$('#r-copy').onclick = async () => {
  await navigator.clipboard.writeText(lastMessage);
  toast('Message copié');
};

// --- Liste -------------------------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function issued() {
  return (await op('issued', 'readonly', (s) => s.getAll())).sort((a, b) => b.issued - a.issued);
}
async function renderList() {
  const rows = await issued();
  $('#list').innerHTML = rows.map((r) => `<tr><td>${fmtDay(r.issued)}</td><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${PLAN_LABEL[r.plan]}</td><td>${fmtDay(r.expires)}</td><td>${esc(r.note)}</td></tr>`).join('')
    || '<tr><td colspan="6" class="muted">Aucun code pour l\'instant.</td></tr>';
}
$('#btn-csv').onclick = async () => {
  const rows = await issued();
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = ['date;numero;client;whatsapp;email;offre;fin;note;code']
    .concat(rows.map((r) => [fmtDay(r.issued), r.id, r.name, r.tel, r.email, PLAN_LABEL[r.plan], fmtDay(r.expires), r.note, r.token].map(q).join(';')))
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = 'licences.csv';
  a.click();
};

function render() {
  $('#keys-status').textContent = keys ? `Clés créées le ${fmtDay(keys.createdAt)}.` : 'Aucune clé pour l\'instant.';
  $('#keys-none').classList.toggle('hidden', !!keys);
  $('#keys-ok').classList.toggle('hidden', !keys);
  $('#create-panel').classList.toggle('hidden', !keys);
  $('#list-panel').classList.toggle('hidden', !keys);
  if (keys) $('#pub-key').textContent = keys.publicB64;
}

$('#c-url').value = new URL('./', location.href).href;
loadKeys();
renderList();
