// Sécurité locale : code PIN, verrouillage automatique, sauvegarde chiffrée, stockage persistant.
import {
  vault, initVault, unlock, lockNow, enablePin, changePin, disablePin, wipeAll,
  exportBackup, importBackup, meta, docs,
} from './db.js';

const $ = (sel) => document.querySelector(sel);
let app = null; // fonctions fournies par app.js : toast, onUnlocked, beforeLock, reload

const fmtDay = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const daysAgo = (ts) => Math.floor((Date.now() - ts) / 86400000);
const BACKUP_REMIND_DAYS = 7;
const MAX_TRIES = 5;

// ---------------------------------------------------------------------------
// Clavier de saisie du code PIN (écran plein)
// ---------------------------------------------------------------------------
const lockEl = $('#lock');
let pin = null; // état de la saisie en cours

function askPin(opts) {
  return new Promise((resolve) => {
    pin = { minLen: 4, maxLen: 6, ...opts, value: '', busy: false, resolve };
    $('#lock-title').textContent = opts.title;
    $('#lock-sub').textContent = opts.sub || '';
    $('#lock-msg').textContent = '';
    $('#lock-cancel').classList.toggle('hidden', !opts.cancellable);
    $('#lock-forgot').classList.toggle('hidden', !opts.forgot);
    $('#keypad').classList.remove('hidden');
    $('#keypad [data-k="ok"]').style.visibility = opts.fixedLength ? 'hidden' : 'visible';
    lockEl.classList.remove('hidden');
    renderDots();
  });
}

function renderDots() {
  const n = pin.fixedLength || Math.max(pin.value.length, pin.minLen);
  $('#lock-dots').innerHTML = Array.from({ length: n }, (_, i) => `<span class="${i < pin.value.length ? 'on' : ''}"></span>`).join('');
}

function closePin(result) {
  const p = pin;
  pin = null;
  lockEl.classList.add('hidden');
  p.resolve(result);
}

function showBusy(title, sub = '') {
  $('#lock-title').textContent = title;
  $('#lock-sub').textContent = sub;
  $('#lock-msg').textContent = '';
  $('#lock-dots').innerHTML = '';
  $('#keypad').classList.add('hidden');
  $('#lock-cancel').classList.add('hidden');
  $('#lock-forgot').classList.add('hidden');
  lockEl.classList.remove('hidden');
}
const hideBusy = () => lockEl.classList.add('hidden');

async function submitPin() {
  if (pin.value.length < pin.minLen) {
    $('#lock-msg').textContent = `Le code doit avoir au moins ${pin.minLen} chiffres.`;
    return;
  }
  pin.busy = true;
  $('#lock-msg').textContent = 'Vérification…';
  const res = pin.validate ? await pin.validate(pin.value) : true;
  pin.busy = false;
  if (res === true) return closePin(pin.value);
  $('#lock-msg').textContent = res;
  pin.value = '';
  renderDots();
  const dots = $('#lock-dots');
  dots.classList.remove('shake');
  void dots.offsetWidth;
  dots.classList.add('shake');
}

function pressKey(k) {
  if (!pin || pin.busy) return;
  if (k === 'back') pin.value = pin.value.slice(0, -1);
  else if (k === 'ok') return submitPin();
  else if (/^\d$/.test(k) && pin.value.length < (pin.fixedLength || pin.maxLen)) pin.value += k;
  renderDots();
  if (pin.fixedLength && pin.value.length === pin.fixedLength) submitPin();
}

$('#keypad').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) pressKey(b.dataset.k);
});
document.addEventListener('keydown', (e) => {
  if (!pin) return;
  if (/^\d$/.test(e.key)) pressKey(e.key);
  else if (e.key === 'Backspace') pressKey('back');
  else if (e.key === 'Enter') pressKey('ok');
  else if (e.key === 'Escape' && pin.cancellable) closePin(null);
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);
$('#lock-cancel').onclick = () => pin && closePin(null);
$('#lock-forgot').onclick = async () => {
  const ok = confirm('Sans le code PIN, vos documents chiffrés ne peuvent pas être récupérés.\n\nVoulez-vous EFFACER toutes les données de cet appareil ? Vous pourrez ensuite restaurer une sauvegarde depuis Paramètres.');
  if (!ok || !confirm('Confirmez : tout effacer sur cet appareil ?')) return;
  await wipeAll();
  location.reload();
};

// ---------------------------------------------------------------------------
// Verrouillage / déverrouillage
// ---------------------------------------------------------------------------
async function tryUnlock(value) {
  const f = (await meta.get('pinFails')) || { count: 0, until: 0 };
  if (Date.now() < f.until) {
    return `Trop d'essais. Réessayez dans ${Math.ceil((f.until - Date.now()) / 1000)} s.`;
  }
  if (await unlock(value)) {
    await meta.del('pinFails');
    return true;
  }
  f.count++;
  if (f.count >= MAX_TRIES) {
    f.until = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (f.count - MAX_TRIES));
    await meta.set('pinFails', f);
    return `Code incorrect. Patientez ${Math.round((f.until - Date.now()) / 1000)} s avant de réessayer.`;
  }
  await meta.set('pinFails', f);
  const left = MAX_TRIES - f.count;
  return `Code incorrect. ${left} essai${left > 1 ? 's' : ''} avant blocage temporaire.`;
}

async function showLockScreen() {
  await askPin({
    title: 'Entrez votre code PIN',
    sub: 'Vos documents sont chiffrés sur cet appareil',
    fixedLength: vault.pinLength,
    forgot: true,
    validate: tryUnlock,
  });
  lastActivity = Date.now();
  updateLockButton();
  app.onUnlocked();
}

async function lockApp() {
  if (!vault.enabled || !vault.key || pin) return;
  await app.beforeLock();
  lockNow();
  showLockScreen();
}

// Verrouillage automatique (inactivité ou application en arrière-plan)
let lastActivity = Date.now();
let hiddenAt = null;
let autoLockMin = 5;
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) =>
  document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (hiddenAt && Date.now() - hiddenAt >= autoLockMin * 60000) lockApp();
  hiddenAt = null;
});
setInterval(() => {
  if (Date.now() - lastActivity >= autoLockMin * 60000) lockApp();
}, 15000);

function updateLockButton() {
  $('#btn-lock').classList.toggle('hidden', !vault.enabled);
}
$('#btn-lock').onclick = () => lockApp();

// ---------------------------------------------------------------------------
// Gestion du code PIN
// ---------------------------------------------------------------------------
async function chooseNewPin(title) {
  const p1 = await askPin({ title, sub: '4 à 6 chiffres. Avec 6 chiffres, c\'est plus sûr.', cancellable: true });
  if (!p1) return null;
  const p2 = await askPin({
    title: 'Confirmez le code PIN',
    sub: 'Saisissez-le une deuxième fois',
    fixedLength: p1.length,
    cancellable: true,
    validate: async (v) => v === p1 || 'Les deux codes ne correspondent pas. Recommencez.',
  });
  return p2;
}

async function askCurrentPin() {
  return askPin({
    title: 'Code PIN actuel',
    fixedLength: vault.pinLength,
    cancellable: true,
    validate: tryUnlock,
  });
}

async function setupPin() {
  const p = await chooseNewPin('Choisissez un code PIN');
  if (!p) return;
  showBusy('Chiffrement en cours…', 'Vos signatures et documents sont chiffrés sur l\'appareil.');
  try {
    await enablePin(p);
    await meta.set('pinBannerDismissed', true);
    app.toast('Code PIN activé ✔ Vos données sont chiffrées.');
  } catch (e) {
    console.error(e);
    app.toast('Impossible d\'activer le code PIN.', 4000);
  } finally {
    hideBusy();
    lastActivity = Date.now();
    updateLockButton();
    refreshPinBanner();
    renderSettings();
  }
}

async function changePinFlow() {
  const old = await askCurrentPin();
  if (!old) return;
  const p = await chooseNewPin('Nouveau code PIN');
  if (!p) return;
  showBusy('Enregistrement…');
  const ok = await changePin(old, p);
  hideBusy();
  app.toast(ok ? 'Code PIN modifié ✔' : 'Le code PIN n\'a pas pu être modifié.');
  renderSettings();
}

async function disablePinFlow() {
  const cur = await askCurrentPin();
  if (!cur) return;
  if (!confirm('Désactiver le code PIN ? Vos signatures et documents seront stockés SANS chiffrement sur cet appareil.')) return;
  showBusy('Déchiffrement en cours…');
  const ok = await disablePin(cur);
  hideBusy();
  app.toast(ok ? 'Code PIN désactivé.' : 'Échec de la désactivation.');
  updateLockButton();
  renderSettings();
}

$('#btn-pin-enable').onclick = setupPin;
$('#btn-pin-change').onclick = changePinFlow;
$('#btn-pin-disable').onclick = disablePinFlow;
$('#autolock-select').onchange = async (e) => {
  autoLockMin = +e.target.value;
  await meta.set('autoLockMin', autoLockMin);
  app.toast(`Verrouillage automatique après ${autoLockMin} min d'inactivité.`);
};

// ---------------------------------------------------------------------------
// Mot de passe de sauvegarde
// ---------------------------------------------------------------------------
const pwdDialog = $('#pwd-dialog');
function askPassword({ title, text, confirm: needConfirm }) {
  return new Promise((resolve) => {
    $('#pwd-title').textContent = title;
    $('#pwd-text').textContent = text;
    $('#pwd-msg').textContent = '';
    $('#pwd-1').value = '';
    $('#pwd-2').value = '';
    $('#pwd-1').placeholder = needConfirm ? 'Mot de passe (8 caractères minimum)' : 'Mot de passe de la sauvegarde';
    $('#pwd-1').autocomplete = needConfirm ? 'new-password' : 'current-password';
    $('#pwd-2').classList.toggle('hidden', !needConfirm);
    let done = false;
    const finish = (v) => { if (done) return; done = true; pwdDialog.close(); resolve(v); };
    $('#pwd-form').onsubmit = (e) => {
      e.preventDefault();
      const p1 = $('#pwd-1').value;
      if (needConfirm) {
        if (p1.length < 8) { $('#pwd-msg').textContent = 'Au moins 8 caractères.'; return; }
        if (p1 !== $('#pwd-2').value) { $('#pwd-msg').textContent = 'Les deux mots de passe sont différents.'; return; }
      } else if (!p1) { $('#pwd-msg').textContent = 'Saisissez le mot de passe.'; return; }
      finish(p1);
    };
    $('#pwd-cancel').onclick = () => finish(null);
    pwdDialog.onclose = () => finish(null);
    pwdDialog.showModal();
    $('#pwd-1').focus();
  });
}

// ---------------------------------------------------------------------------
// Sauvegarde / restauration
// ---------------------------------------------------------------------------
async function createBackup() {
  const pwd = await askPassword({
    title: 'Créer une sauvegarde',
    text: 'Choisissez un mot de passe pour chiffrer la sauvegarde. Notez-le bien : sans lui, la restauration est impossible.',
    confirm: true,
  });
  if (!pwd) return;
  showBusy('Préparation de la sauvegarde…', 'Chiffrement de vos signatures et documents.');
  let blob;
  try {
    blob = await exportBackup(pwd);
  } catch (e) {
    console.error(e);
    hideBusy();
    return app.toast('La sauvegarde a échoué.', 4000);
  }
  hideBusy();
  const name = `signature-numerique-sauvegarde-${new Date().toISOString().slice(0, 10)}.snbak`;
  const file = new File([blob], name, { type: 'application/octet-stream' });
  let shared = false;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Sauvegarde Signature Numérique' });
      shared = true;
    } catch (e) {
      if (e.name === 'AbortError') return app.toast('Sauvegarde annulée.');
    }
  }
  if (!shared) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  await meta.set('lastBackupAt', Date.now());
  app.toast('Sauvegarde créée ✔ Gardez le fichier en lieu sûr.', 4000);
  refreshBackupBanner();
  renderSettings();
}

$('#btn-backup-create').onclick = createBackup;
$('#btn-backup-banner').onclick = createBackup;

$('#backup-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const pwd = await askPassword({ title: 'Restaurer une sauvegarde', text: `Fichier : ${file.name}`, confirm: false });
  if (!pwd) return;
  showBusy('Restauration en cours…');
  try {
    const st = await importBackup(file, pwd);
    hideBusy();
    app.toast(`Restauré : ${st.documents} document(s), ${st.signatures} signature(s) ✔`, 4000);
    app.reload();
    renderSettings();
  } catch (err) {
    hideBusy();
    if (err.message === 'password') app.toast('Mot de passe incorrect.', 4000);
    else if (err.message === 'format') app.toast('Ce fichier n\'est pas une sauvegarde Signature Numérique.', 4000);
    else { console.error(err); app.toast('La restauration a échoué.', 4000); }
  }
});

export async function refreshBackupBanner() {
  const banner = $('#backup-banner');
  if (!banner) return;
  const count = (await docs.list()).length;
  const last = await meta.get('lastBackupAt');
  const due = count > 0 && (!last || daysAgo(last) >= BACKUP_REMIND_DAYS);
  banner.classList.toggle('hidden', !due);
  if (due) {
    $('#backup-banner-text').textContent = last
      ? `Dernière sauvegarde il y a ${daysAgo(last)} jours. Si cet appareil est perdu, les documents récents le seront aussi.`
      : 'Aucune sauvegarde. Si cet appareil est perdu ou réinitialisé, vos documents seront perdus.';
  }
}

// ---------------------------------------------------------------------------
// Stockage persistant (évite l'effacement automatique par le navigateur)
// ---------------------------------------------------------------------------
export async function requestPersist() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

$('#btn-persist').onclick = async () => {
  const ok = await requestPersist();
  app.toast(ok ? 'Stockage protégé ✔' : 'Le navigateur a refusé. Installez l\'application sur l\'écran d\'accueil puis réessayez.', 4500);
  renderSettings();
};

$('#btn-wipe').onclick = async () => {
  if (!confirm('Effacer TOUTES les signatures et TOUS les documents de cet appareil ?')) return;
  if (!confirm('Dernière confirmation : cette action est irréversible sans sauvegarde.')) return;
  await wipeAll();
  location.reload();
};

// ---------------------------------------------------------------------------
// Écran Paramètres
// ---------------------------------------------------------------------------
async function renderSettings() {
  const st = $('#pin-status');
  st.textContent = vault.enabled
    ? `Activé (${vault.pinLength} chiffres) : vos données sont chiffrées sur cet appareil.`
    : 'Désactivé : vos données ne sont pas chiffrées.';
  st.className = `set-status ${vault.enabled ? 'ok' : 'off'}`;
  $('#btn-pin-enable').classList.toggle('hidden', vault.enabled);
  $('#btn-pin-change').classList.toggle('hidden', !vault.enabled);
  $('#btn-pin-disable').classList.toggle('hidden', !vault.enabled);
  $('#autolock-row').classList.toggle('hidden', !vault.enabled);
  $('#autolock-select').value = String(autoLockMin);

  const last = await meta.get('lastBackupAt');
  const bs = $('#backup-status');
  bs.textContent = last ? `Dernière sauvegarde : ${fmtDay(last)}` : 'Aucune sauvegarde pour l\'instant.';
  bs.className = `set-status ${last && daysAgo(last) < BACKUP_REMIND_DAYS ? 'ok' : 'off'}`;

  const ss = $('#storage-status');
  if (navigator.storage && navigator.storage.persisted) {
    const persisted = await navigator.storage.persisted();
    const est = navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const used = est ? ` · ${(est.usage / 1048576).toFixed(1)} Mo utilisés` : '';
    ss.textContent = (persisted ? 'Protégé contre l\'effacement automatique' : 'Non protégé : le navigateur peut effacer les données si l\'appareil manque de place') + used;
    ss.className = `set-status ${persisted ? 'ok' : 'off'}`;
    $('#btn-persist').classList.toggle('hidden', persisted);
  } else {
    ss.textContent = 'Information non disponible sur ce navigateur.';
    $('#btn-persist').classList.add('hidden');
  }
}

document.querySelector('.tab[data-view="settings"]').addEventListener('click', renderSettings);

// Bandeau d'invitation à activer le PIN
async function refreshPinBanner() {
  const show = !vault.enabled && !(await meta.get('pinBannerDismissed'));
  $('#pin-banner').classList.toggle('hidden', !show);
}
$('#btn-pin-banner-on').onclick = setupPin;
$('#btn-pin-banner-later').onclick = async () => {
  await meta.set('pinBannerDismissed', true);
  refreshPinBanner();
  app.toast('Vous pourrez l\'activer plus tard dans ⚙️ Paramètres.');
};

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
export async function initSecurity(hooks) {
  app = hooks;
  const { locked } = await initVault();
  autoLockMin = (await meta.get('autoLockMin')) || 5;
  updateLockButton();
  refreshPinBanner();
  if (locked) {
    showLockScreen();
  } else {
    app.onUnlocked();
    if ((await docs.list()).length) requestPersist();
  }
}
