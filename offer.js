// Écrans liés à l'offre : badge, bloc « Mon offre », fenêtre des offres, activation par lien.
import { meta } from './db.js';
import { PLANS, SALES_WHATSAPP, FREE_DOCS_PER_MONTH } from './config.js';
import { getLicence, currentPlan, activate, deactivate, freeUsage, licencesConfigured } from './licence.js';

const $ = (sel) => document.querySelector(sel);
const fmtDay = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let toast = () => {};

const ERRORS = {
  format: 'Code invalide : vérifiez qu\'il a été copié en entier.',
  signature: 'Ce code n\'est pas valide.',
  expired: 'Ce code a expiré.',
  config: 'L\'activation des licences n\'est pas encore configurée dans cette version.',
};

async function tryActivate(token) {
  const r = await activate(token);
  if (r.error) {
    toast(ERRORS[r.error] || 'Activation impossible.', 4500);
    return false;
  }
  const p = r.payload;
  toast(`Offre ${PLANS[p.plan]?.label || p.plan} activée ✔ ${p.expires ? `jusqu'au ${fmtDay(p.expires)}` : 'à vie'}`, 4500);
  await refreshOffer();
  return true;
}

// --- Badge et case « journal de preuve » -------------------------------------
export async function refreshOffer() {
  const plan = await currentPlan();
  const badge = $('#plan-badge');
  badge.textContent = plan === 'entreprise' ? 'ENTREPRISE' : 'PRO';
  badge.classList.toggle('hidden', plan === 'gratuit');

  const paid = plan !== 'gratuit';
  const proof = $('#proof-toggle');
  proof.disabled = !paid;
  if (!paid) proof.checked = false;
  else if (!proof.dataset.touched) proof.checked = true;
  $('#proof-row').classList.toggle('locked', !paid);

  if ($('#view-settings').classList.contains('active')) await renderOfferBlock();
}

// --- Bloc « Mon offre » des Paramètres ---------------------------------------
async function renderOfferBlock() {
  const lic = await getLicence();
  const plan = await currentPlan();
  $('#offer-plan').textContent = `Offre ${PLANS[plan].label}`;
  let detail = '';
  if (lic && !lic.expired) {
    detail = `${lic.expires ? `Valable jusqu'au ${fmtDay(lic.expires)}` : 'Licence à vie'}${lic.name ? ` · ${esc(lic.name)}` : ''} · n° ${esc(lic.id)}`;
  } else if (lic && lic.expired) {
    detail = `Votre licence a expiré le ${fmtDay(lic.expires)}. Renouvelez-la pour retrouver l'offre ${esc(PLANS[lic.plan]?.label || '')}.`;
  }
  $('#offer-detail').innerHTML = detail;
  const usage = $('#offer-usage');
  if (plan === 'gratuit') {
    const u = await freeUsage();
    usage.textContent = `${u.used} / ${u.limit} documents signés ce mois-ci`;
    usage.classList.remove('hidden');
  } else {
    usage.classList.add('hidden');
  }
  $('#btn-licence-remove').classList.toggle('hidden', !lic);
  $('#licence-form').classList.toggle('hidden', !licencesConfigured());
  const profile = (await meta.get('profile')) || {};
  $('#profile-name').value = profile.name || '';
}

$('#btn-licence-activate').onclick = async () => {
  const v = $('#licence-input').value.trim();
  if (!v) return toast('Collez le code reçu du vendeur.');
  if (await tryActivate(v)) $('#licence-input').value = '';
};
$('#btn-licence-remove').onclick = async () => {
  if (!confirm('Retirer la licence de cet appareil ? Vous repasserez à l\'offre gratuite.')) return;
  await deactivate();
  await refreshOffer();
  await renderOfferBlock();
  toast('Licence retirée.');
};
$('#btn-see-plans').onclick = () => openPlans();
$('#profile-name').addEventListener('change', async (e) => {
  await meta.set('profile', { name: e.target.value.trim() });
  toast('Nom enregistré ✔');
});
document.querySelector('.tab[data-view="settings"]').addEventListener('click', renderOfferBlock);

// --- Fenêtre des offres -------------------------------------------------------
const plansDialog = $('#plans-dialog');
function waLink(text) {
  return `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(text)}`;
}

export async function openPlans(reason) {
  const plan = await currentPlan();
  const msg = reason === 'quota'
    ? `<p class="plans-reason">Vous avez utilisé vos ${FREE_DOCS_PER_MONTH} documents gratuits de ce mois-ci. Passez à l'offre Pro pour signer sans limite.</p>`
    : '';
  const card = (key) => {
    const p = PLANS[key];
    const isCurrent = plan === key;
    const buy = key === 'gratuit' || !SALES_WHATSAPP ? '' : `
      <div class="plan-buy">
        <a class="btn primary small" target="_blank" rel="noopener" href="${waLink(`Bonjour, je souhaite l'offre ${p.label} mensuelle de Signature Numérique.`)}">Mensuel</a>
        <a class="btn ghost small" target="_blank" rel="noopener" href="${waLink(`Bonjour, je souhaite l'offre ${p.label} annuelle de Signature Numérique.`)}">Annuel</a>
      </div>`;
    return `
      <div class="plan-card ${key === 'pro' ? 'highlight' : ''}">
        <div class="plan-head"><strong>${p.label}</strong>${isCurrent ? '<span class="badge signed">Actuelle</span>' : ''}</div>
        <div class="plan-price">${p.price}</div>
        ${p.alt ? `<div class="plan-alt">${p.alt}</div>` : ''}
        <ul>${p.features.map((f) => `<li>${f}</li>`).join('')}</ul>
        ${buy}
      </div>`;
  };
  $('#plans-body').innerHTML = `
    <h2>Nos offres</h2>
    ${msg}
    <div class="plan-grid">${card('gratuit')}${card('pro')}${card('entreprise')}</div>
    <p class="muted small-text">${SALES_WHATSAPP
      ? 'Le paiement se fait par Wave ou Orange Money. Vous recevez ensuite un code d\'activation par WhatsApp.'
      : 'Contactez votre revendeur pour payer par Wave ou Orange Money et recevoir un code d\'activation.'}
      Vos documents restent sur votre appareil, quelle que soit l'offre.</p>
    <div class="dialog-actions">
      <button class="btn ghost" id="btn-have-code">J'ai un code d'activation</button>
      <button class="btn primary" id="btn-plans-close">Fermer</button>
    </div>`;
  $('#btn-plans-close').onclick = () => plansDialog.close();
  $('#btn-have-code').onclick = () => {
    plansDialog.close();
    document.querySelector('.tab[data-view="settings"]').click();
    setTimeout(() => $('#licence-input').focus(), 150);
  };
  plansDialog.showModal();
}
plansDialog.addEventListener('click', (e) => { if (e.target === plansDialog) plansDialog.close(); });

// Case « journal de preuve » verrouillée en offre gratuite : un appui ouvre les offres
$('#proof-row').addEventListener('click', (e) => {
  if ($('#proof-toggle').disabled) { e.preventDefault(); openPlans(); }
});
$('#proof-toggle').addEventListener('change', (e) => { e.target.dataset.touched = '1'; });

// --- Activation par lien : https://…/#licence=SN1-… ---------------------------
async function activateFromLink() {
  const m = /^#licence=(.+)$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  await tryActivate(decodeURIComponent(m[1]));
}

window.addEventListener('hashchange', async () => { await activateFromLink(); await refreshOffer(); });

export async function initOffer(toastFn) {
  toast = toastFn;
  await activateFromLink();
  await refreshOffer();
}
