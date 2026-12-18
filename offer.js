// Écrans liés à l'offre : badge, bloc « Mon offre », fenêtre des offres, activation par lien.
import { meta } from './db.js';
import { PLANS, REGIONS, SALES_WHATSAPP, FREE_DOCS_PER_MONTH, MARKET } from './config.js';
import { getLicence, currentPlan, activate, deactivate, freeUsage, licencesConfigured } from './licence.js';
import { t, locale } from './i18n.js';

const $ = (sel) => document.querySelector(sel);
const fmtDay = (ts) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let toast = () => {};
const planLabel = (key) => t(PLANS[key]?.label || key || '');

const ERRORS = {
  format: "Code invalide : vérifiez qu'il a été copié en entier.",
  signature: "Ce code n'est pas valide.",
  expired: 'Ce code a expiré.',
  config: "L'activation des licences n'est pas encore configurée dans cette version.",
};

async function tryActivate(token) {
  const r = await activate(token);
  if (r.error) {
    toast(t(ERRORS[r.error] || 'Activation impossible.'), 4500);
    return false;
  }
  const p = r.payload;
  toast(t('Offre {plan} activée ✔ {until}', {
    plan: planLabel(p.plan),
    until: p.expires ? t("jusqu'au {date}", { date: fmtDay(p.expires) }) : t('à vie'),
  }), 4500);
  await refreshOffer();
  return true;
}

// --- Région de facturation ----------------------------------------------------
// Pays de la zone franc CFA (UEMOA + CEMAC), reconnus par leur fuseau horaire.
const FCFA_ZONES = ['Dakar', 'Abidjan', 'Bamako', 'Ouagadougou', 'Niamey', 'Lome', 'Porto-Novo', 'Bissau',
  'Douala', 'Libreville', 'Malabo', 'Bangui', 'Ndjamena', 'Brazzaville'].map((c) => `Africa/${c}`);
const FCFA_COUNTRIES = ['SN', 'CI', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GW', 'CM', 'GA', 'GQ', 'CF', 'TD', 'CG'];
const NA_COUNTRIES = ['US', 'CA'];

/** Devine la région à partir du fuseau horaire et de la langue du navigateur (sans réseau). */
export function detectRegion() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const country = ((navigator.language || '').split('-')[1] || '').toUpperCase();
  if (FCFA_ZONES.includes(tz)) return 'afrique-fcfa';
  if (tz.startsWith('Africa/')) return FCFA_COUNTRIES.includes(country) ? 'afrique-fcfa' : 'afrique';
  if (tz.startsWith('Europe/')) return 'europe';
  if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal|Detroit|Boise|Indiana|Kentucky|North_Dakota|Juneau|Sitka|Nome|Adak|Moncton|Glace_Bay|Whitehorse|Yellowknife)|Pacific\/Honolulu|US\/|Canada\/)/.test(tz)) return 'amerique-nord';
  if (!tz && NA_COUNTRIES.includes(country)) return 'amerique-nord';
  if (!tz && FCFA_COUNTRIES.includes(country)) return 'afrique-fcfa';
  return 'monde';
}

export function currentRegion() {
  if (MARKET === 'senegal') return 'afrique-fcfa';
  try {
    const r = localStorage.getItem('region');
    if (r && REGIONS[r]) return r;
  } catch { /* ignore */ }
  return detectRegion();
}

function money(amount, currency) {
  const digits = Number.isInteger(amount) ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale(), { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

/** Prix affichés d'une offre pour une région : { price, alt } (textes traduits). */
export function planPrice(key, regionKey = currentRegion()) {
  const r = REGIONS[regionKey];
  if (key === 'gratuit') return { price: money(0, r.currency), alt: '' };
  const [m, y] = r.prices[key];
  return {
    price: t('{price} / mois', { price: money(m, r.currency) }),
    alt: t(PLANS[key].alt, { price: money(y, r.currency) }),
  };
}

const featureText = (f) => (Array.isArray(f) ? t(f[0], f[1]) : t(f));

// --- Badge et case « journal de preuve » -------------------------------------
export async function refreshOffer() {
  const plan = await currentPlan();
  const badge = $('#plan-badge');
  badge.textContent = t(plan === 'entreprise' ? 'ENTREPRISE' : 'PRO');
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
  $('#offer-plan').textContent = t('Offre {plan}', { plan: planLabel(plan) });
  let detail = '';
  if (lic && !lic.expired) {
    detail = `${lic.expires ? t("Valable jusqu'au {date}", { date: fmtDay(lic.expires) }) : t('Licence à vie')}${lic.name ? ` · ${esc(lic.name)}` : ''} · ${t('n° {id}', { id: esc(lic.id) })}`;
  } else if (lic && lic.expired) {
    detail = t("Votre licence a expiré le {date}. Renouvelez-la pour retrouver l'offre {plan}.", { date: fmtDay(lic.expires), plan: esc(planLabel(lic.plan)) });
  }
  $('#offer-detail').innerHTML = detail;
  const usage = $('#offer-usage');
  if (plan === 'gratuit') {
    const u = await freeUsage();
    usage.textContent = t('{used} / {limit} documents signés ce mois-ci', u);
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
  if (!v) return toast(t('Collez le code reçu du vendeur.'));
  if (await tryActivate(v)) $('#licence-input').value = '';
};
$('#btn-licence-remove').onclick = async () => {
  if (!confirm(t("Retirer la licence de cet appareil ? Vous repasserez à l'offre gratuite."))) return;
  await deactivate();
  await refreshOffer();
  await renderOfferBlock();
  toast(t('Licence retirée.'));
};
$('#btn-see-plans').onclick = () => openPlans();
$('#profile-name').addEventListener('change', async (e) => {
  await meta.set('profile', { name: e.target.value.trim() });
  toast(t('Nom enregistré ✔'));
});
document.querySelector('.tab[data-view="settings"]').addEventListener('click', renderOfferBlock);

// --- Fenêtre des offres -------------------------------------------------------
const plansDialog = $('#plans-dialog');
function waLink(text) {
  return `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(text)}`;
}

let lastReason = null;
export async function openPlans(reason) {
  lastReason = reason;
  const plan = await currentPlan();
  const regionKey = currentRegion();
  const region = REGIONS[regionKey];
  const msg = reason === 'quota'
    ? `<p class="plans-reason">${t("Vous avez utilisé vos {n} documents gratuits de ce mois-ci. Passez à l'offre Pro pour signer sans limite.", { n: FREE_DOCS_PER_MONTH })}</p>`
    : '';
  const buyLink = (key, period) => {
    const url = region.checkout?.[key]?.[period];
    if (url) return url;
    if (!SALES_WHATSAPP) return '';
    const vars = { plan: planLabel(key), period: t(period === 'm' ? 'mensuelle' : 'annuelle'), region: t(region.label) };
    return waLink(MARKET === 'senegal'
      ? t("Bonjour, je souhaite l'offre {plan} ({period}) de Signature Numérique.", vars)
      : t("Bonjour, je souhaite l'offre {plan} ({period}) de Signature Numérique. Région : {region}.", vars));
  };
  const canBuy = (key) => key !== 'gratuit' && buyLink(key, 'm');
  const card = (key) => {
    const p = PLANS[key];
    const { price, alt } = planPrice(key, regionKey);
    const isCurrent = plan === key;
    const buy = !canBuy(key) ? '' : `
      <div class="plan-buy">
        <a class="btn primary small" target="_blank" rel="noopener" href="${esc(buyLink(key, 'm'))}">${t('Mensuel')}</a>
        <a class="btn ghost small" target="_blank" rel="noopener" href="${esc(buyLink(key, 'y'))}">${t('Annuel')}</a>
      </div>`;
    return `
      <div class="plan-card ${key === 'pro' ? 'highlight' : ''}">
        <div class="plan-head"><strong>${planLabel(key)}</strong>${isCurrent ? `<span class="badge signed">${t('Actuelle')}</span>` : ''}</div>
        <div class="plan-price">${price}</div>
        ${alt ? `<div class="plan-alt">${alt}</div>` : ''}
        <ul>${p.features.map((f) => `<li>${esc(featureText(f))}</li>`).join('')}</ul>
        ${buy}
      </div>`;
  };
  const anyBuy = canBuy('pro') || canBuy('entreprise');
  const online = Boolean(region.checkout?.pro?.m || region.checkout?.entreprise?.m);
  const payText = !anyBuy
    ? t("Contactez votre revendeur pour payer et recevoir un code d'activation.")
    : online
      ? t("Paiement sécurisé en ligne. Vous recevez ensuite votre code d'activation par e-mail.")
      : MARKET === 'senegal'
        ? t("Paiement par Wave, Orange Money ou Free Money. Vous recevez ensuite un code d'activation par WhatsApp.")
      : region.pay === 'mobile'
        ? t("Paiement par Mobile Money (Wave, Orange Money, MTN…). Vous recevez ensuite un code d'activation par WhatsApp.")
        : t("Écrivez-nous sur WhatsApp pour payer. Vous recevez ensuite un code d'activation.");
  const options = Object.entries(REGIONS)
    .map(([k, r]) => `<option value="${k}" ${k === regionKey ? 'selected' : ''}>${esc(t(r.label))}</option>`).join('');
  $('#plans-body').innerHTML = `
    <h2>${t('Nos offres')}</h2>
    ${msg}
    <label class="region-select ${MARKET === 'senegal' ? 'hidden' : ''}">${t('Région de facturation')}
      <select id="region-select">${options}</select>
    </label>
    <div class="plan-grid">${card('gratuit')}${card('pro')}${card('entreprise')}</div>
    <p class="muted small-text">${payText}
      ${t("Vos documents restent sur votre appareil, quelle que soit l'offre.")}</p>
    <div class="dialog-actions">
      <button class="btn ghost" id="btn-have-code">${t("J'ai un code d'activation")}</button>
      <button class="btn primary" id="btn-plans-close">${t('Fermer')}</button>
    </div>`;
  $('#region-select').onchange = (e) => {
    try { localStorage.setItem('region', e.target.value); } catch { /* ignore */ }
    openPlans(lastReason);
  };
  $('#btn-plans-close').onclick = () => plansDialog.close();
  $('#btn-have-code').onclick = () => {
    plansDialog.close();
    document.querySelector('.tab[data-view="settings"]').click();
    setTimeout(() => $('#licence-input').focus(), 150);
  };
  if (!plansDialog.open) plansDialog.showModal();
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
