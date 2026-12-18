import * as pdfjsLib from './vendor/pdf.min.mjs';
import { db, docs, meta, uid } from './db.js';
import { APP_VERSION } from './config.js';
import { initSecurity, requestPersist, refreshBackupBanner } from './security.js';
import { countVisit, countEvent, statsConfigured, statsEnabled, setStatsEnabled } from './stats.js';
import { extractTables, tableFromItems, parseNumber } from './pdf-table.js';
import { buildXlsx } from './xlsx.js';
import { t as tr, tMaybe, locale, applyI18n, LANGS, lang, setLang, isPlural } from './i18n.js';

applyI18n();

pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.mjs';
const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function toast(msg, ms = 2600, action = null) {
  const t = $('#toast');
  t.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-btn';
    b.textContent = action.label;
    b.onclick = () => { t.classList.remove('show'); action.onClick(); };
    t.appendChild(b);
  }
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

const fmtDate = (ts) => new Date(ts).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const fmtSize = (n) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} ${tr('Ko')}` : `${(n / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: 1 })} ${tr('Mo')}`);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baseName = (name) => name.replace(/\.pdf$/i, '');
// Les polices standard du PDF ne savent écrire que l'alphabet latin (WinAnsi) : on remplace le reste.
const pdfSafe = (s) => String(s).replace(/[^\x20-\x7E\u00A0-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]/g, '?');

async function sha256(blob) {
  const buf = await blob.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function shareBlob(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type || 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text: title });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
      throw e;
    }
  }
  downloadBlob(blob, filename);
  toast(tr('Partage direct non disponible sur cet appareil : le fichier a été téléchargé.'), 4000);
  return 'downloaded';
}

/** Rogne un canvas autour des pixels non transparents. */
function trimCanvas(src, pad = 6) {
  const ctx = src.getContext('2d');
  const { width, height } = src;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d').drawImage(src, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
function showView(name) {
  if (!name) return;
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'signatures') renderSignatureList();
  if (name === 'history') renderHistory();
}
$$('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));

// ---------------------------------------------------------------------------
// Signatures enregistrées
// ---------------------------------------------------------------------------
let signatures = [];

async function loadSignatures() {
  signatures = (await db.all('signatures')).sort((a, b) => a.createdAt - b.createdAt);
  renderPalette();
}

function renderPalette() {
  const pal = $('#sig-palette');
  pal.innerHTML = '';
  if (!signatures.length) {
    pal.innerHTML = `<div class="empty">${tr('Aucune signature. Créez-en une ci-dessous.')}</div>`;
    return;
  }
  for (const s of signatures) {
    const b = document.createElement('button');
    b.className = 'sig-chip';
    b.title = s.name;
    b.innerHTML = `<img src="${s.dataUrl}" alt="${escapeHtml(s.name)}" />`;
    b.addEventListener('click', () => startPlacing({ kind: 'image', src: s.dataUrl, ratio: s.width / s.height, label: s.name }, b));
    pal.appendChild(b);
  }
}

function renderSignatureList() {
  const list = $('#sig-list');
  list.innerHTML = '';
  if (!signatures.length) {
    list.innerHTML = `<div class="empty-state" style="grid-column:1/-1">${tr("Vous n'avez pas encore de signature.")}<br/>${tr('Cliquez sur « Nouvelle signature » pour en créer une.')}</div>`;
    return;
  }
  for (const s of signatures) {
    const card = document.createElement('div');
    card.className = 'sig-card';
    card.innerHTML = `
      <div class="img"><img src="${s.dataUrl}" alt="" /></div>
      <div class="meta"><span><strong>${escapeHtml(s.name)}</strong><br/><span class="muted">${fmtDate(s.createdAt)}</span></span></div>
      <div class="row-btns">
        <button class="btn ghost small" data-act="dl">${tr('Télécharger PNG')}</button>
        <button class="btn danger small" data-act="del">${tr('Supprimer')}</button>
      </div>`;
    card.querySelector('[data-act="del"]').onclick = async () => {
      if (!confirm(tr('Supprimer la signature « {name} » ?', { name: s.name }))) return;
      await db.del('signatures', s.id);
      await loadSignatures();
      renderSignatureList();
      toast(tr('Signature supprimée'));
    };
    card.querySelector('[data-act="dl"]').onclick = async () => {
      const blob = await (await fetch(s.dataUrl)).blob();
      downloadBlob(blob, `${s.name}.png`);
    };
    list.appendChild(card);
  }
}

// ---------------------------------------------------------------------------
// Création d'une signature (dessin / texte / image)
// ---------------------------------------------------------------------------
const sigDialog = $('#sig-dialog');
let sigMode = 'draw';
let inkColor = '#111111';
let typedFont = 0;
let importedCanvas = null;
let sigDialogOnSave = null;

const SIG_FONTS = [
  "italic 600 72px 'Segoe Script', 'Brush Script MT', 'Snell Roundhand', 'URW Chancery L', cursive",
  "72px 'Lucida Handwriting', 'Apple Chancery', 'Comic Sans MS', cursive",
  "italic 64px Georgia, 'Times New Roman', serif",
];

// Pad de dessin
const pad = $('#draw-pad');
const padCtx = pad.getContext('2d');
let padDrawn = false;

function setupPad() {
  const r = pad.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  pad.width = Math.round(r.width * dpr);
  pad.height = Math.round(r.height * dpr);
  padCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  padCtx.lineCap = 'round';
  padCtx.lineJoin = 'round';
  padDrawn = false;
}

(function initPad() {
  let drawing = false;
  let pts = [];
  const pos = (e) => {
    const r = pad.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure || 0.5 };
  };
  pad.addEventListener('pointerdown', (e) => {
    drawing = true;
    pad.setPointerCapture(e.pointerId);
    pts = [pos(e)];
    padCtx.fillStyle = inkColor;
    padCtx.beginPath();
    padCtx.arc(pts[0].x, pts[0].y, 1.3, 0, Math.PI * 2);
    padCtx.fill();
    padDrawn = true;
  });
  pad.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs) {
      pts.push(pos(ev));
      if (pts.length < 3) continue;
      const [a, b, c] = pts.slice(-3);
      const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const m2 = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
      const dist = Math.hypot(c.x - a.x, c.y - a.y);
      padCtx.strokeStyle = inkColor;
      padCtx.lineWidth = Math.max(2, Math.min(4, 4.2 - dist * 0.06));
      padCtx.beginPath();
      padCtx.moveTo(m1.x, m1.y);
      padCtx.quadraticCurveTo(b.x, b.y, m2.x, m2.y);
      padCtx.stroke();
    }
  });
  const end = () => { drawing = false; pts = []; };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
})();

$('#btn-clear-pad').onclick = () => { padCtx.clearRect(0, 0, pad.width, pad.height); padDrawn = false; };
$$('#ink-colors .ink').forEach((b) => b.addEventListener('click', () => {
  $$('#ink-colors .ink').forEach((x) => x.classList.remove('active'));
  b.classList.add('active');
  inkColor = b.dataset.color;
  renderFontChoices();
}));

function setSigMode(mode) {
  sigMode = mode;
  $$('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  $$('#sig-form .mode').forEach((m) => m.classList.toggle('hidden', !m.classList.contains(`mode-${mode}`)));
  if (mode === 'draw') setupPad();
  if (mode === 'type') { renderFontChoices(); $('#type-input').focus(); }
}
$$('.seg-btn').forEach((b) => b.addEventListener('click', () => setSigMode(b.dataset.mode)));

function textCanvas(text, fontIdx) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = SIG_FONTS[fontIdx];
  const w = Math.ceil(ctx.measureText(text).width) + 40;
  c.width = Math.max(w, 10);
  c.height = 120;
  ctx.font = SIG_FONTS[fontIdx];
  ctx.fillStyle = inkColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 20, 60);
  return c;
}

function renderFontChoices() {
  const wrap = $('#font-choices');
  const text = $('#type-input').value.trim() || tr('Votre signature');
  wrap.innerHTML = '';
  SIG_FONTS.forEach((_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'font-choice' + (i === typedFont ? ' active' : '');
    b.appendChild(textCanvas(text, i));
    b.onclick = () => { typedFont = i; renderFontChoices(); };
    wrap.appendChild(b);
  });
}
$('#type-input').addEventListener('input', renderFontChoices);

let importedImage = null;

/**
 * Supprime le fond d'une photo de signature, même quand le papier est gris,
 * mal éclairé ou avec des ombres : on estime la luminosité du papier localement
 * (par zones) puis on ne garde que ce qui est nettement plus foncé que le papier.
 */
function removeBackground(ctx, w, h, strength, ink) {
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  const n = w * h;
  const L = new Float32Array(n);
  for (let i = 0, p = 0; p < n; i += 4, p++) L[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

  // 1. Luminosité du papier par zone (percentile 90 : ignore l'encre et le bruit)
  const cell = Math.max(16, Math.round(Math.max(w, h) / 30));
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  let grid = new Float32Array(gw * gh);
  const hist = new Uint32Array(256);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      hist.fill(0);
      let cnt = 0;
      for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y++) {
        for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x++) { hist[L[y * w + x] | 0]++; cnt++; }
      }
      let acc = 0, v = 255;
      for (let k = 0; k < 256; k++) { acc += hist[k]; if (acc >= cnt * 0.9) { v = k; break; } }
      grid[gy * gw + gx] = v;
    }
  }
  // Zones entièrement couvertes d'encre : on prend le maximum des voisines
  const g2 = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = gy + dy, xx = gx + dx;
        if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) m = Math.max(m, grid[yy * gw + xx]);
      }
      g2[gy * gw + gx] = m;
    }
  }
  grid = g2;

  // 2. Seuil réglable : plus "strength" est grand, plus on efface
  const t0 = 0.06 + strength * 0.30; // écart minimal avec le papier pour être de l'encre
  const t1 = t0 + 0.18;              // écart à partir duquel l'encre est totalement opaque
  const inkRGB = ink === 'original' ? null : [1, 3, 5].map((o) => parseInt(ink.slice(o, o + 2), 16));

  for (let y = 0; y < h; y++) {
    // interpolation bilinéaire de la luminosité du papier
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), wy = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), wx = fx - x0;
      const bg = (grid[y0 * gw + x0] * (1 - wx) + grid[y0 * gw + x1] * wx) * (1 - wy)
               + (grid[y1 * gw + x0] * (1 - wx) + grid[y1 * gw + x1] * wx) * wy;
      const p = y * w + x, i = p * 4;
      const dark = (Math.max(bg, 1) - L[p]) / Math.max(bg, 1);
      let a = (dark - t0) / (t1 - t0);
      a = a <= 0 ? 0 : a >= 1 ? 1 : a;
      if (a < 0.12) a = 0;
      d[i + 3] = Math.round(a * 255);
      if (inkRGB) { d[i] = inkRGB[0]; d[i + 1] = inkRGB[1]; d[i + 2] = inkRGB[2]; }
    }
  }
  ctx.putImageData(id, 0, 0);
}

function processImportedImage() {
  if (!importedImage) return;
  const img = importedImage;
  const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const on = $('#img-remove-bg').checked;
  $('#bg-opts').classList.toggle('hidden', !on);
  if (on) removeBackground(ctx, c.width, c.height, $('#img-threshold').value / 100, $('#img-ink').value);
  importedCanvas = c;
  $('#img-preview').src = c.toDataURL('image/png');
}

$('#img-input').addEventListener('change', async () => {
  const file = $('#img-input').files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    importedImage = await loadImage(url);
  } catch {
    importedImage = null;
    return toast(tr("Format d'image non pris en charge. Utilisez une photo JPG ou PNG."), 4000);
  } finally {
    URL.revokeObjectURL(url);
  }
  processImportedImage();
});
$('#img-remove-bg').addEventListener('change', processImportedImage);
$('#img-ink').addEventListener('change', processImportedImage);
let thrTimer;
$('#img-threshold').addEventListener('input', () => { clearTimeout(thrTimer); thrTimer = setTimeout(processImportedImage, 80); });

function openSigDialog(onSave) {
  sigDialogOnSave = onSave || null;
  $('#sig-name').value = '';
  $('#type-input').value = '';
  $('#img-input').value = '';
  $('#img-preview').removeAttribute('src');
  importedCanvas = null;
  importedImage = null;
  sigDialog.showModal();
  setSigMode('draw');
}
$('#btn-new-sig').onclick = () => openSigDialog((s) => startPlacing({ kind: 'image', src: s.dataUrl, ratio: s.width / s.height, label: s.name }));
$('#btn-new-sig-2').onclick = () => openSigDialog(() => renderSignatureList());
$('#btn-sig-cancel').onclick = () => sigDialog.close();

$('#btn-sig-save').onclick = async () => {
  let src = null;
  if (sigMode === 'draw') {
    if (!padDrawn) return toast(tr('Dessinez votre signature dans le cadre.'));
    src = pad;
  } else if (sigMode === 'type') {
    const t = $('#type-input').value.trim();
    if (!t) return toast(tr('Écrivez votre nom.'));
    src = textCanvas(t, typedFont);
  } else {
    if (!importedCanvas) return toast(tr('Importez une image.'));
    src = importedCanvas;
  }
  const trimmed = trimCanvas(src);
  if (!trimmed) return toast(tr('La signature est vide.'));
  const name = $('#sig-name').value.trim() || `Signature ${signatures.length + 1}`;
  const sig = {
    id: uid(),
    name,
    dataUrl: trimmed.toDataURL('image/png'),
    width: trimmed.width,
    height: trimmed.height,
    createdAt: Date.now(),
  };
  await db.put('signatures', sig);
  await loadSignatures();
  sigDialog.close();
  toast(tr('Signature enregistrée ✔'));
  countEvent('signature-creee');
  if (sigDialogOnSave) sigDialogOnSave(sig);
};

// ---------------------------------------------------------------------------
// Éditeur de document
// ---------------------------------------------------------------------------
/**
 * Document courant :
 * { id, name, size, originalBlob, pages: [{ w, h, rotation, el }], items: [...] }
 * Les éléments placés sont stockés en points PDF, dans le repère de la page
 * TELLE QU'AFFICHÉE (origine en haut à gauche), ce qui rend l'affichage indépendant du zoom.
 */
let current = null;
let pdfjsDoc = null;
let placing = null;
let saveTimer = null;

const TEXT_FONT_CSS = 'Helvetica, Arial, sans-serif';
const measureCtx = document.createElement('canvas').getContext('2d');
function textWidthPt(text, size) {
  measureCtx.font = `${size}px ${TEXT_FONT_CSS}`;
  return measureCtx.measureText(text).width;
}

async function openPdfFile(file) {
  if (!file) return;
  if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
    return toast(tr("Ce fichier n'est pas un PDF."));
  }
  const blob = new Blob([await file.arrayBuffer()], { type: 'application/pdf' });
  const doc = {
    id: uid(),
    name: file.name || 'document.pdf',
    size: blob.size,
    originalBlob: blob,
    signedBlob: null,
    signedHash: null,
    items: [],
    status: 'draft',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    events: [{ type: 'import', at: Date.now(), label: 'Document importé' }],
  };
  try {
    await loadIntoEditor(doc);
  } catch (e) {
    console.error(e);
    return toast(tr('Impossible de lire ce PDF (fichier protégé ou endommagé ?).'), 4000);
  }
  await persistCurrent({ original: true });
  requestPersist();
  countEvent('document-ouvert');
}

async function loadIntoEditor(doc) {
  const bytes = new Uint8Array(await doc.originalBlob.arrayBuffer());
  pdfjsDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
  current = { ...doc, pages: [] };
  doc.pageCount = pdfjsDoc.numPages;
  current.pageCount = pdfjsDoc.numPages;

  $('#drop-zone').classList.add('hidden');
  $('#tools-zone').classList.add('hidden');
  $('#editor').classList.remove('hidden');
  $('#doc-name').textContent = doc.name;
  showView('sign');

  const pagesEl = $('#pages');
  pagesEl.innerHTML = '';
  const maxCss = Math.min(pagesEl.clientWidth || window.innerWidth - 20, 900);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  for (let i = 1; i <= pdfjsDoc.numPages; i++) {
    const page = await pdfjsDoc.getPage(i);
    const vp1 = page.getViewport({ scale: 1 });
    const cssScale = maxCss / vp1.width;
    const vp = page.getViewport({ scale: cssScale * dpr });

    const pageEl = document.createElement('div');
    pageEl.className = 'page';
    pageEl.style.width = `${Math.floor(vp1.width * cssScale)}px`;
    pageEl.style.aspectRatio = `${vp1.width} / ${vp1.height}`;
    pageEl.dataset.index = i - 1;

    const canvas = document.createElement('canvas');
    canvas.className = 'pdf';
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    pageEl.appendChild(canvas);
    const num = document.createElement('div');
    num.className = 'page-num';
    num.textContent = tr('Page {i} / {n}', { i, n: pdfjsDoc.numPages });
    pageEl.appendChild(num);
    pagesEl.appendChild(pageEl);

    current.pages.push({ w: vp1.width, h: vp1.height, rotation: page.rotate, el: pageEl });
    pageEl.addEventListener('pointerdown', onPagePointerDown);

    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    if (i === 1 && !current.thumb) current.thumb = makeThumb(canvas);
  }
  for (const it of current.items) renderItem(it);
}

function makeThumb(canvas) {
  const t = document.createElement('canvas');
  const s = 360 / canvas.width;
  t.width = 360;
  t.height = Math.round(canvas.height * s);
  t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.7);
}

function closeEditor() {
  current = null;
  pdfjsDoc = null;
  cancelPlacing();
  $('#pages').innerHTML = '';
  $('#editor').classList.add('hidden');
  $('#drop-zone').classList.remove('hidden');
  $('#tools-zone').classList.remove('hidden');
  $('#pdf-input').value = '';
}

// Ouverture du fichier
$('#pdf-input').addEventListener('change', (e) => openPdfFile(e.target.files[0]));
const dz = $('#drop-zone');
['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', (e) => openPdfFile(e.dataTransfer.files[0]));
$('#btn-close').onclick = async () => { await persistCurrent(); closeEditor(); };

// --- Placement -------------------------------------------------------------
function startPlacing(spec, chip) {
  if (!current) {
    toast(tr("Ouvrez d'abord un document PDF."));
    showView('sign');
    return;
  }
  placing = spec;
  $$('.sig-chip').forEach((c) => c.classList.toggle('selected', c === chip));
  $('#pages').classList.add('placing');
  $('#place-banner').classList.remove('hidden');
}
function cancelPlacing() {
  placing = null;
  $$('.sig-chip').forEach((c) => c.classList.remove('selected'));
  $('#pages').classList.remove('placing');
  $('#place-banner').classList.add('hidden');
}
$('#btn-cancel-place').onclick = cancelPlacing;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancelPlacing(); });

$('#btn-add-date').onclick = () => {
  const d = new Date().toLocaleDateString(locale());
  startPlacing({ kind: 'text', text: d });
};
$('#btn-add-text').onclick = () => {
  const t = prompt(tr('Texte à ajouter (nom, mention « Lu et approuvé », lieu…) :'), tr('Lu et approuvé'));
  if (t && t.trim()) startPlacing({ kind: 'text', text: t.trim() });
};

function onPagePointerDown(e) {
  if (!placing || e.target.closest('.item')) return;
  const pageEl = e.currentTarget;
  const idx = +pageEl.dataset.index;
  const pg = current.pages[idx];
  const r = pageEl.getBoundingClientRect();
  const k = pg.w / r.width; // points PDF par pixel écran
  const cx = (e.clientX - r.left) * k;
  const cy = (e.clientY - r.top) * k;

  let item;
  if (placing.kind === 'image') {
    const w = Math.min(160, pg.w * 0.35);
    const h = w / placing.ratio;
    item = { id: uid(), page: idx, kind: 'image', src: placing.src, label: placing.label, x: cx - w / 2, y: cy - h / 2, w, h };
  } else {
    const size = 12;
    const w = textWidthPt(placing.text, size) + 4;
    const h = size * 1.3;
    item = { id: uid(), page: idx, kind: 'text', text: placing.text, size, x: cx, y: cy - h / 2, w, h };
  }
  clampItem(item);
  current.items.push(item);
  renderItem(item, true);
  cancelPlacing();
  scheduleSave();
}

function clampItem(it) {
  const pg = current.pages[it.page];
  it.x = Math.max(0, Math.min(it.x, pg.w - it.w));
  it.y = Math.max(0, Math.min(it.y, pg.h - it.h));
}

function layoutItem(it, el) {
  const pg = current.pages[it.page];
  el.style.left = `${(it.x / pg.w) * 100}%`;
  el.style.top = `${(it.y / pg.h) * 100}%`;
  el.style.width = `${(it.w / pg.w) * 100}%`;
  el.style.height = `${(it.h / pg.h) * 100}%`;
  if (it.kind === 'text') {
    const pageCss = pg.el.getBoundingClientRect().width;
    el.querySelector('.txt').style.fontSize = `${it.size * (pageCss / pg.w)}px`;
  }
}

function renderItem(it, activate = false) {
  const pg = current.pages[it.page];
  const el = document.createElement('div');
  el.className = 'item';
  el.dataset.id = it.id;
  if (it.kind === 'image') {
    el.innerHTML = `<img src="${it.src}" alt="" />`;
  } else {
    el.innerHTML = `<div class="txt"></div><button class="edit" title="${tr('Modifier')}">✎</button>`;
    el.querySelector('.txt').textContent = it.text;
  }
  el.insertAdjacentHTML('beforeend', `<button class="del" title="${tr('Supprimer')}">✕</button><div class="resize" title="${tr('Redimensionner')}">⤡</div>`);
  pg.el.appendChild(el);
  layoutItem(it, el);

  el.querySelector('.del').addEventListener('pointerdown', (e) => e.stopPropagation());
  el.querySelector('.del').addEventListener('click', () => {
    current.items = current.items.filter((x) => x.id !== it.id);
    el.remove();
    scheduleSave();
  });
  const edit = el.querySelector('.edit');
  if (edit) {
    edit.addEventListener('pointerdown', (e) => e.stopPropagation());
    edit.addEventListener('click', () => {
      const t = prompt(tr('Modifier le texte :'), it.text);
      if (!t || !t.trim()) return;
      it.text = t.trim();
      it.w = textWidthPt(it.text, it.size) + 4;
      el.querySelector('.txt').textContent = it.text;
      clampItem(it);
      layoutItem(it, el);
      scheduleSave();
    });
  }

  // Déplacer
  el.addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('resize')) return;
    e.preventDefault();
    setActive(el);
    const r = pg.el.getBoundingClientRect();
    const k = pg.w / r.width;
    const sx = e.clientX, sy = e.clientY, ox = it.x, oy = it.y;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      it.x = ox + (ev.clientX - sx) * k;
      it.y = oy + (ev.clientY - sy) * k;
      clampItem(it);
      layoutItem(it, el);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      scheduleSave();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });

  // Redimensionner (en gardant les proportions)
  const handle = el.querySelector('.resize');
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setActive(el);
    const r = pg.el.getBoundingClientRect();
    const k = pg.w / r.width;
    const sx = e.clientX, ow = it.w, oh = it.h, osize = it.size;
    handle.setPointerCapture(e.pointerId);
    const move = (ev) => {
      let nw = Math.max(20, ow + (ev.clientX - sx) * k);
      nw = Math.min(nw, pg.w - it.x);
      const f = nw / ow;
      if (it.y + oh * f > pg.h) return;
      it.w = nw;
      it.h = oh * f;
      if (it.kind === 'text') it.size = osize * f;
      layoutItem(it, el);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      scheduleSave();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });

  if (activate) setActive(el);
}

function setActive(el) {
  $$('.item.active').forEach((x) => x !== el && x.classList.remove('active'));
  el.classList.add('active');
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.item')) $$('.item.active').forEach((x) => x.classList.remove('active'));
});
window.addEventListener('resize', () => {
  if (!current) return;
  for (const it of current.items) {
    const el = $(`.item[data-id="${it.id}"]`);
    if (el) layoutItem(it, el);
  }
});

// --- Sauvegarde dans l'historique ------------------------------------------
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistCurrent, 600);
}

/** files : { original, signed } pour enregistrer aussi les PDF (sinon seulement la fiche). */
async function persistCurrent(files = {}) {
  clearTimeout(saveTimer);
  if (!current) return;
  current.updatedAt = Date.now();
  await docs.save(current, files);
}

function addEvent(doc, type, label, extra = {}) {
  doc.events = doc.events || [];
  doc.events.push({ type, at: Date.now(), label, ...extra });
}

/** Libellé d'un événement dans la langue de l'application (les anciens libellés restent tels quels). */
function eventLabel(e) {
  if (e.type === 'sign' && e.sig != null) {
    return tr('Signé ({sig}, {txt})', {
      sig: tr(isPlural(e.sig) ? '{n} signatures' : '{n} signature', { n: e.sig }),
      txt: tr(isPlural(e.txt) ? '{n} textes' : '{n} texte', { n: e.txt }),
    });
  }
  return tMaybe(e.label);
}

// --- Export : génération du PDF signé --------------------------------------
/** Repère d'une page telle qu'affichée : dimensions et conversion vers le repère PDF (selon la rotation). */
function pageFrame(page) {
  const box = page.getCropBox();
  const W = box.width, H = box.height;
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  const toPdf = (dx, dy) => {
    let px, py;
    switch (rot) {
      case 90: px = dy; py = dx; break;
      case 180: px = W - dx; py = dy; break;
      case 270: px = W - dy; py = H - dx; break;
      default: px = dx; py = H - dy;
    }
    return { x: px + box.x, y: py + box.y };
  };
  const swap = rot === 90 || rot === 270;
  return { toPdf, rot, dw: swap ? H : W, dh: swap ? W : H };
}

/** Ajoute une page « Journal de preuve de signature » et joint le même contenu en JSON. */
async function addProofPage(pdf, doc, opts, font, bold) {
  const when = new Date(opts.signedAt);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const elements = doc.items.map((it) => ({
    page: it.page + 1,
    type: tr(it.kind === 'image' ? 'signature' : 'texte'),
    contenu: it.kind === 'image' ? (it.label || tr('Signature')) : it.text,
  }));
  const journal = {
    application: `Signature Numérique ${APP_VERSION}`,
    document: doc.name,
    pages: doc.pageCount,
    empreinteOriginalSha256: opts.originalHash,
    signeLe: when.toISOString(),
    fuseauHoraire: tz,
    signataire: opts.signer || null,
    elements,
    historique: (doc.events || []).map((e) => ({ date: new Date(e.at).toISOString(), evenement: eventLabel(e) })),
    appareil: navigator.userAgent,
    langue: lang,
    nature: tr("Signature électronique simple apposée sur l'appareil du signataire, sans transmission du document à un tiers."),
  };

  const page = pdf.addPage([595.28, 841.89]);
  const M = 50, Wt = 595.28 - 2 * M;
  let y = 841.89 - 60;
  const ink = rgb(0.11, 0.14, 0.19), grey = rgb(0.42, 0.46, 0.53), blue = rgb(0.12, 0.23, 0.37);
  const wrap = (text, f, size) => {
    const words = pdfSafe(text).split(/(\s+)/);
    const lines = [];
    let line = '';
    for (const w of words) {
      const next = line + w;
      if (f.widthOfTextAtSize(next, size) > Wt && line.trim()) { lines.push(line.trimEnd()); line = w.trimStart(); } else line = next;
      while (f.widthOfTextAtSize(line, size) > Wt) { // mot plus long que la ligne (ex. empreinte)
        let cut = line.length;
        while (cut > 1 && f.widthOfTextAtSize(line.slice(0, cut), size) > Wt) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  };
  const write = (text, { f = font, size = 10, color = ink, gap = 4 } = {}) => {
    for (const l of wrap(text, f, size)) {
      if (y < 60) { y = 841.89 - 60; pdf.addPage([595.28, 841.89]); }
      pdf.getPages().at(-1).drawText(l, { x: M, y, size, font: f, color });
      y -= size + gap;
    }
  };
  const section = (title) => { y -= 8; write(title, { f: bold, size: 11.5, color: blue, gap: 6 }); };

  page.drawRectangle({ x: 0, y: 841.89 - 8, width: 595.28, height: 8, color: blue });
  write(tr('Journal de preuve de signature'), { f: bold, size: 18, gap: 8 });
  write(tr('Établi par Signature Numérique {v} le {date} ({tz}).', { v: APP_VERSION, date: when.toLocaleString(locale()), tz }), { size: 9.5, color: grey, gap: 10 });

  section(tr('Document'));
  write(tr('Nom : {name}', { name: doc.name }));
  write(tr('Nombre de pages : {n} (hors présente page)', { n: doc.pageCount || '?' }));
  write(tr('Empreinte SHA-256 du document original :'));
  write(opts.originalHash, { size: 8.5, color: grey });

  section(tr('Signature'));
  write(tr('Date et heure : {date} · {iso} (UTC)', { date: when.toLocaleString(locale()), iso: when.toISOString() }));
  write(tr('Signataire déclaré : {name}', { name: opts.signer || tr('non renseigné') }));
  write(tr('Appareil : {ua}', { ua: navigator.userAgent }), { size: 8.5, color: grey });

  section(tr('Éléments apposés ({n})', { n: elements.length }));
  if (!elements.length) write(tr('Aucun élément.'));
  for (const e of elements) write(tr('• Page {page} : {type} « {content} »', { page: e.page, type: e.type, content: e.contenu }));

  section(tr('Historique du document'));
  for (const e of (doc.events || []).slice(-12)) write(`• ${new Date(e.at).toLocaleString(locale())} : ${eventLabel(e)}`);

  section(tr('Nature de la signature'));
  write(tr("Signature électronique simple, apposée sur l'appareil du signataire. Le document n'a été transmis à aucun serveur. "
    + "L'empreinte SHA-256 du fichier signé final est conservée dans l'historique de l'application du signataire ; "
    + 'toute modification ultérieure du fichier change cette empreinte. Le détail de ce journal est joint au PDF (journal-de-preuve.json).'), { size: 9.5, color: grey });

  await pdf.attach(new TextEncoder().encode(JSON.stringify(journal, null, 2)), 'journal-de-preuve.json', {
    mimeType: 'application/json',
    description: pdfSafe(tr('Journal de preuve de signature')),
    creationDate: when,
    modificationDate: when,
  });
}

async function buildSignedPdf(doc, opts = {}) {
  const pdf = await PDFDocument.load(await doc.originalBlob.arrayBuffer(), { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const signedPages = new Set();
  const imgCache = new Map();
  const pages = pdf.getPages();

  for (const it of doc.items) {
    const page = pages[it.page];
    if (!page) continue;
    signedPages.add(it.page);
    const { toPdf, rot } = pageFrame(page);

    if (it.kind === 'image') {
      let img = imgCache.get(it.src);
      if (!img) {
        img = await pdf.embedPng(it.src);
        imgCache.set(it.src, img);
      }
      const anchor = toPdf(it.x, it.y + it.h); // coin bas-gauche de l'image affichée
      page.drawImage(img, { x: anchor.x, y: anchor.y, width: it.w, height: it.h, rotate: degrees(rot) });
    } else {
      // ligne de base du texte, centrée verticalement dans la boîte
      const baseline = it.y + it.h / 2 + it.size * 0.35;
      const anchor = toPdf(it.x + 2 * (it.size / 12), baseline);
      page.drawText(pdfSafe(it.text), { x: anchor.x, y: anchor.y, size: it.size, font, color: rgb(0.07, 0.07, 0.07), rotate: degrees(rot) });
    }
  }

  // Journal de preuve (case à cocher) : page récapitulative + même contenu en pièce jointe JSON
  if (opts.proof) await addProofPage(pdf, doc, opts, font, bold);

  const now = new Date();
  pdf.setModificationDate(now);
  pdf.setProducer(`Signature Numérique ${APP_VERSION}`);
  if (opts.signer) pdf.setAuthor(pdfSafe(opts.signer));
  pdf.setSubject(pdfSafe(tr('Document signé le {date}', { date: now.toLocaleString(locale()) })));
  const bytes = await pdf.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

async function finalizeCurrent() {
  if (!current) return null;
  if (!current.items.length) {
    if (!confirm(tr("Aucune signature n'a été placée. Exporter quand même ?"))) return null;
  }
  const profile = (await meta.get('profile')) || {};
  const signedAt = Date.now();
  const blob = await buildSignedPdf(current, {
    proof: $('#proof-toggle').checked,
    signer: profile.name || '',
    originalHash: await sha256(current.originalBlob),
    signedAt,
  });
  current.signedBlob = blob;
  current.signedHash = await sha256(blob);
  current.signedAt = signedAt;
  current.status = 'signed';
  const n = current.items.filter((i) => i.kind === 'image').length;
  const nt = current.items.length - n;
  countEvent('document-signe');
  addEvent(current, 'sign', `Signé (${n} signature${n > 1 ? 's' : ''}, ${nt} texte${nt > 1 ? 's' : ''})`, { sig: n, txt: nt });
  await persistCurrent({ signed: true });
  return blob;
}

const signedName = (doc) => `${baseName(doc.name)}-signe.pdf`;

$('#btn-export').onclick = async () => {
  const btn = $('#btn-export');
  btn.disabled = true;
  try {
    const blob = await finalizeCurrent();
    if (!blob) return;
    downloadBlob(blob, signedName(current));
    addEvent(current, 'export', 'Exporté (téléchargement)');
    await persistCurrent();
    toast(tr('PDF signé exporté ✔'));
  } catch (e) {
    console.error(e);
    toast(tr('Erreur lors de la génération du PDF.'), 4000);
  } finally {
    btn.disabled = false;
  }
};

$('#btn-share').onclick = async () => {
  const btn = $('#btn-share');
  btn.disabled = true;
  try {
    const blob = await finalizeCurrent();
    if (!blob) return;
    const res = await shareBlob(blob, signedName(current), current.name);
    if (res === 'shared') { addEvent(current, 'share', 'Partagé'); countEvent('partage'); }
    if (res === 'downloaded') addEvent(current, 'export', 'Exporté (téléchargement)');
    await persistCurrent();
  } catch (e) {
    console.error(e);
    toast(tr('Le partage a échoué.'), 4000);
  } finally {
    btn.disabled = false;
  }
};

// ---------------------------------------------------------------------------
// Historique
// ---------------------------------------------------------------------------
async function renderHistory() {
  const list = $('#history-list');
  const q = $('#history-search').value.trim().toLowerCase();
  refreshBackupBanner();
  let items = (await docs.list()).sort((a, b) => b.updatedAt - a.updatedAt);
  if (q) items = items.filter((d) => d.name.toLowerCase().includes(q));
  list.innerHTML = '';
  if (!items.length) {
    list.innerHTML = `<div class="empty-state">${q ? tr('Aucun résultat.') : `${tr('Aucun document pour le moment.')}<br/>${tr('Les PDF que vous ouvrez et signez apparaîtront ici.')}`}</div>`;
    return;
  }
  for (const d of items) {
    const row = document.createElement('div');
    row.className = 'doc-row';
    const signed = d.status === 'signed';
    row.innerHTML = `
      ${d.thumb ? `<img class="doc-thumb" src="${d.thumb}" alt="" />` : '<div class="doc-thumb doc-thumb-empty">PDF</div>'}
      <div>
        <div class="doc-title">${escapeHtml(d.name)}</div>
        <div class="doc-sub">${tr('{n} page(s) · {size} · modifié le {date}', { n: d.pageCount || '?', size: fmtSize(d.size), date: fmtDate(d.updatedAt) })}</div>
      </div>
      <span class="badge ${signed ? 'signed' : 'draft'}">${tr(signed ? 'Signé' : 'Brouillon')}</span>`;
    row.onclick = () => openDocDetail(d.id);

    // Ligne glissable : glisser vers la gauche fait apparaître « Supprimer »
    const wrap = document.createElement('div');
    wrap.className = 'swipe';
    wrap.innerHTML = `<button class="swipe-del" aria-label="${tr('Supprimer')}">🗑️<span>${tr('Supprimer')}</span></button>`;
    wrap.appendChild(row);
    wrap.querySelector('.swipe-del').onclick = () => deleteDocFromHistory(d, wrap);
    enableSwipe(wrap, row);
    list.appendChild(wrap);
  }
}

const SWIPE_W = 96;
let openSwipe = null;

function setSwipe(wrap, row, open) {
  row.style.transition = 'transform .2s ease';
  row.style.transform = open ? `translateX(-${SWIPE_W}px)` : '';
  wrap.classList.toggle('open', open);
  if (open) {
    if (openSwipe && openSwipe.wrap !== wrap) setSwipe(openSwipe.wrap, openSwipe.row, false);
    openSwipe = { wrap, row };
  } else if (openSwipe && openSwipe.wrap === wrap) {
    openSwipe = null;
  }
}

function enableSwipe(wrap, row) {
  let sx = 0, sy = 0, base = 0, dx = 0, mode = null, id = null, justSwiped = false;
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    sx = e.clientX; sy = e.clientY; dx = 0; mode = null; id = e.pointerId;
    base = wrap.classList.contains('open') ? -SWIPE_W : 0;
    if (openSwipe && openSwipe.wrap !== wrap) setSwipe(openSwipe.wrap, openSwipe.row, false);
  });
  row.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const mx = e.clientX - sx, my = e.clientY - sy;
    if (!mode) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      mode = Math.abs(mx) > Math.abs(my) ? 'swipe' : 'scroll';
      if (mode === 'swipe') { row.setPointerCapture(id); row.style.transition = 'none'; }
    }
    if (mode !== 'swipe') return;
    dx = Math.max(-SWIPE_W * 1.3, Math.min(0, base + mx));
    row.style.transform = `translateX(${dx}px)`;
  });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (mode === 'swipe') {
      setSwipe(wrap, row, dx < -SWIPE_W / 2);
      // le « click » qui suit un glissement ne doit ni ouvrir le détail ni refermer la ligne
      justSwiped = true;
      setTimeout(() => { justSwiped = false; }, 350);
    }
    mode = null;
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  // Un appui sur une ligne ouverte la referme au lieu d'ouvrir le détail
  row.addEventListener('click', (ev) => {
    if (justSwiped) {
      justSwiped = false;
      ev.stopImmediatePropagation();
      return;
    }
    if (wrap.classList.contains('open')) {
      ev.stopImmediatePropagation();
      setSwipe(wrap, row, false);
    }
  }, { capture: true });
}

document.addEventListener('pointerdown', (e) => {
  if (openSwipe && !openSwipe.wrap.contains(e.target)) setSwipe(openSwipe.wrap, openSwipe.row, false);
});

async function deleteDocFromHistory(d, wrap) {
  const full = await docs.load(d.id);
  await docs.remove(d.id);
  if (current && current.id === d.id) closeEditor();
  openSwipe = null;
  wrap.style.height = `${wrap.offsetHeight}px`;
  wrap.classList.add('removing');
  requestAnimationFrame(() => { wrap.style.height = '0px'; });
  setTimeout(renderHistory, 260);
  toast(tr('« {name} » supprimé', { name: d.name }), 5000, {
    label: tr('Annuler'),
    onClick: async () => {
      if (full) await docs.save(full, { original: true, signed: true });
      renderHistory();
      toast(tr('Document restauré'));
    },
  });
}
$('#history-search').addEventListener('input', renderHistory);

const docDialog = $('#doc-dialog');
async function openDocDetail(id) {
  const d = await docs.load(id);
  if (!d) return;
  const body = $('#doc-dialog-body');
  const signed = d.status === 'signed' && d.signedBlob;
  const events = [...(d.events || [])].reverse();
  body.innerHTML = `
    <h2 style="word-break:break-word">${escapeHtml(d.name)}</h2>
    ${d.thumb ? `<img class="doc-detail-preview" src="${d.thumb}" alt="" />` : ''}
    <div class="muted">
      ${tr('{n} page(s) · original {size}', { n: d.pageCount || '?', size: fmtSize(d.size) })}<br/>
      ${tr('Importé le {date}', { date: fmtDate(d.createdAt) })}${signed ? `<br/>${tr('Signé le {date}', { date: fmtDate(d.signedAt) })}` : ''}
      ${d.signedHash ? `<br/><span title="${tr("Empreinte SHA-256 du PDF signé, pour vérifier qu'il n'a pas été modifié")}">${tr('Empreinte :')} <code style="font-size:.72rem;word-break:break-all">${d.signedHash}</code></span>` : ''}
    </div>
    <h3 style="margin:4px 0 0">${tr('Historique')}</h3>
    <ul class="timeline">${events.map((e) => `<li>${escapeHtml(eventLabel(e))}<time>${fmtDate(e.at)}</time></li>`).join('')}</ul>
    <div class="detail-actions">
      <button class="btn primary" data-act="open">✍️ ${tr(signed ? 'Modifier / re-signer' : 'Continuer la signature')}</button>
      ${signed ? `<button class="btn secondary" data-act="share">${tr('📤 Partager le PDF signé')}</button>` : ''}
      ${signed ? `<button class="btn ghost" data-act="dl">${tr('⬇️ Télécharger le PDF signé')}</button>` : ''}
      <button class="btn ghost" data-act="orig">${tr("📄 Télécharger l'original")}</button>
      <button class="btn danger" data-act="del">${tr('🗑️ Supprimer')}</button>
      <button class="btn ghost" data-act="close">${tr('Fermer')}</button>
    </div>`;

  const act = (name, fn) => { const b = body.querySelector(`[data-act="${name}"]`); if (b) b.onclick = fn; };
  act('close', () => docDialog.close());
  act('open', async () => {
    docDialog.close();
    if (current) await persistCurrent();
    try {
      addEvent(d, 'open', 'Rouvert pour modification');
      await loadIntoEditor(d);
      await persistCurrent();
    } catch (e) {
      console.error(e);
      toast(tr('Impossible de rouvrir ce document.'));
    }
  });
  act('dl', async () => {
    downloadBlob(d.signedBlob, signedName(d));
    addEvent(d, 'export', 'Exporté (téléchargement)');
    await saveDoc(d);
  });
  act('share', async () => {
    try {
      const res = await shareBlob(d.signedBlob, signedName(d), d.name);
      if (res === 'shared') { addEvent(d, 'share', 'Partagé'); countEvent('partage'); }
      if (res === 'downloaded') addEvent(d, 'export', 'Exporté (téléchargement)');
      await saveDoc(d);
    } catch (e) {
      toast(tr('Le partage a échoué.'));
    }
  });
  act('orig', () => downloadBlob(d.originalBlob, d.name));
  act('del', async () => {
    if (!confirm(tr("Supprimer « {name} » de l'historique ?", { name: d.name }))) return;
    await docs.remove(d.id);
    if (current && current.id === d.id) closeEditor();
    docDialog.close();
    renderHistory();
    toast(tr('Document supprimé'));
  });
  docDialog.showModal();
}

async function saveDoc(d) {
  d.updatedAt = Date.now();
  await docs.save(d);
  if (current && current.id === d.id) current.events = d.events;
  renderHistory();
}

// Fermer les dialogues en cliquant à l'extérieur
for (const dlg of [sigDialog, docDialog]) {
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
}

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
window.addEventListener('beforeunload', () => { if (current) persistCurrent(); });

// --- Langue --------------------------------------------------------------------
const langSel = $('#lang-select');
langSel.innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === lang ? 'selected' : ''}>${v}</option>`).join('');
langSel.addEventListener('change', async () => {
  if (current) await persistCurrent();
  setLang(langSel.value);
});

// --- Tableau PDF → Excel (tout se fait sur l'appareil) ---------------------------------
const excelDialog = $('#excel-dialog');
let excel = null; // { name, pages }

function excelSheets() {
  const single = $('input[name="excel-mode"]:checked').value === 'single';
  const cells = (rows) => rows.map((r) => r.map((txt) => (txt ? (parseNumber(txt, lang) || txt) : null)));
  const pages = excel.pages.filter((p) => p.rows.length);
  if (single || pages.length < 2) return [{ name: tr('Tableau'), rows: cells(pages.flatMap((p) => p.rows)) }];
  return pages.map((p) => ({ name: tr('Page {n}', { n: p.page }), rows: cells(p.rows) }));
}

function renderExcelPreview() {
  const sheet = excelSheets()[0];
  const rows = sheet.rows.slice(0, 20);
  const ncol = Math.max(1, ...rows.map((r) => r.length));
  const total = excel.pages.reduce((n, p) => n + p.rows.length, 0);
  const maxCol = Math.max(1, ...excel.pages.flatMap((p) => p.rows.map((r) => r.length)));
  const col = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const fmt = (c) => {
    if (c == null) return '<td></td>';
    if (typeof c === 'string') return `<td>${escapeHtml(c)}</td>`;
    const pct = c.fmt === 'pct' || c.fmt === 'pct2';
    const opts = pct ? { style: 'percent', minimumFractionDigits: c.fmt === 'pct2' ? 2 : 0, maximumFractionDigits: 2 }
      : c.fmt === 'th2' ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 10 };
    const v = c.n.toLocaleString(locale(), opts);
    return `<td class="num">${v}</td>`;
  };
  $('#excel-status').textContent = tr('{p} page(s) · {r} lignes · {c} colonnes', { p: excel.pages.length, r: total, c: maxCol });
  $('#excel-preview').innerHTML = `<table><thead><tr><th></th>${Array.from({ length: ncol }, (_, i) => `<th>${col(i)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r, i) => `<tr><td class="rownum">${i + 1}</td>${Array.from({ length: ncol }, (_, c) => fmt(r[c])).join('')}</tr>`).join('')}</tbody></table>`;
}

let excelRun = 0;
async function convertPdfToExcel(file) {
  if (!file) return;
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImg = /^image\//.test(file.type) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name);
  if (!isPdf && !isImg) return toast(tr('Choisissez un PDF ou une photo (JPG, PNG).'), 4000);
  const run = ++excelRun;
  excel = null;
  $('#excel-file').textContent = tr('Fichier : {name}', { name: file.name });
  const status = $('#excel-status');
  const say = (text, error = false) => { if (run !== excelRun) return; status.textContent = text; status.classList.toggle('error', error); };
  say(tr('Lecture du document…'));
  $('#excel-preview').innerHTML = '';
  ['#excel-options', '#excel-share', '#excel-download', '#excel-ocr-note'].forEach((sel) => $(sel).classList.add('hidden'));
  if (!excelDialog.open) excelDialog.showModal();

  // Lecture des scans (OCR) : moteur chargé seulement si besoin
  let ocr = null, ocrMod = null, where = '';
  const getOcr = async () => {
    if (!ocrMod) ocrMod = await import('./ocr.js');
    if (!ocr) {
      say(tr('Préparation de la lecture des scans…'));
      try {
        ocr = await ocrMod.createOcr(lang, ({ step, progress }) => {
          const pc = Math.round(progress * 100);
          say(step === 'read' ? tr('Lecture du texte {where}… {p} %', { where, p: pc }) : tr('Préparation de la lecture des scans… {p} %', { p: pc }));
        });
      } catch (e) {
        console.error(e);
        throw new Error('ocr-load');
      }
    }
    return ocr;
  };

  let pdf = null;
  try {
    let pages;
    if (isImg) {
      where = tr('de la photo');
      const canvas = await (ocrMod = await import('./ocr.js')).renderImage(file);
      const items = await (await getOcr()).read(canvas);
      pages = [{ page: 1, rows: tableFromItems(items), ocr: true }];
    } else {
      try {
        pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      } catch (e) {
        console.error(e);
        return say(tr('Impossible de lire ce PDF (fichier protégé ou endommagé ?).'), true);
      }
      pages = await extractTables(pdf,
        (i, n) => say(tr('Lecture de la page {i} / {n}…', { i, n })),
        async (page, i, n) => {
          where = tr('(page {i} / {n})', { i, n });
          const o = await getOcr();
          return o.read(await ocrMod.renderPdfPage(page));
        });
    }
    if (run !== excelRun) return;
    if (!pages.some((p) => p.rows.length)) {
      return say(tr("Aucun texte n'a pu être lu. Essayez avec une photo plus nette, bien éclairée et prise bien à plat."), true);
    }
    excel = { name: file.name.replace(/\.[a-z0-9]+$/i, '') || 'tableau', pages, ocr: pages.some((p) => p.ocr) };
    $('#excel-options').classList.toggle('hidden', pages.filter((p) => p.rows.length).length < 2);
    $('#excel-ocr-note').classList.toggle('hidden', !excel.ocr);
    ['#excel-share', '#excel-download'].forEach((sel) => $(sel).classList.remove('hidden'));
    renderExcelPreview();
  } catch (e) {
    console.error(e);
    say(e.message === 'ocr-load'
      ? tr('La lecture des scans doit être téléchargée une première fois (environ 5 Mo) : connectez-vous à Internet puis réessayez.')
      : tr('La conversion a échoué.'), true);
  } finally {
    if (ocr) ocr.close();
    if (pdf) pdf.destroy();
  }
}

$('#excel-input').addEventListener('change', (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  convertPdfToExcel(f);
});
$$('input[name="excel-mode"]').forEach((r) => r.addEventListener('change', () => excel && renderExcelPreview()));
$('#excel-close').onclick = () => excelDialog.close();
$('#excel-download').onclick = () => {
  if (!excel) return;
  downloadBlob(buildXlsx(excelSheets()), `${excel.name}.xlsx`);
  countEvent(excel.ocr ? 'excel-converti-scan' : 'excel-converti');
  toast(tr('Fichier Excel téléchargé ✔'));
};
$('#excel-share').onclick = async () => {
  if (!excel) return;
  try {
    const res = await shareBlob(buildXlsx(excelSheets()), `${excel.name}.xlsx`, excel.name);
    if (res !== 'cancelled') countEvent(excel.ocr ? 'excel-converti-scan' : 'excel-converti');
  } catch (e) {
    console.error(e);
    toast(tr('Le partage a échoué.'), 4000);
  }
};

// --- Nom du signataire (journal de preuve) ---------------------------------------
async function initProfile() {
  const profile = (await meta.get('profile')) || {};
  $('#profile-name').value = profile.name || '';
  // anciennes données des offres payantes (versions 1.x), désormais inutiles
  await meta.del('licence');
  await meta.del('usage');
}
$('#profile-name').addEventListener('change', async (e) => {
  await meta.set('profile', { name: e.target.value.trim() });
  toast(tr('Nom enregistré ✔'));
});

// --- Statistiques anonymes -----------------------------------------------------------
$('#stats-block').classList.toggle('hidden', !statsConfigured());
$('#stats-toggle').checked = statsEnabled();
$('#stats-toggle').addEventListener('change', (e) => {
  setStatsEnabled(e.target.checked);
  toast(tr(e.target.checked ? 'Statistiques anonymes activées.' : 'Statistiques anonymes désactivées.'));
});
window.addEventListener('appinstalled', () => countEvent('installation'));
countVisit();

initSecurity({
  toast,
  // données accessibles (au démarrage, ou après déverrouillage par le code PIN)
  onUnlocked: () => {
    loadSignatures();
    initProfile();
    if ($('#view-history').classList.contains('active')) renderHistory();
  },
  // avant verrouillage : enregistrer le document ouvert et fermer les fenêtres
  beforeLock: async () => {
    await persistCurrent();
    $$('dialog[open]').forEach((dl) => dl.close());
  },
  // après restauration d'une sauvegarde ou effacement des données
  reload: () => {
    closeEditor();
    loadSignatures();
    renderHistory();
  },
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Fichier PDF partagé vers l'application (Web Share Target / ouverture de fichier)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => {
    if (params.files && params.files.length) {
      const f = await params.files[0].getFile();
      openPdfFile(f);
    }
  });
}
