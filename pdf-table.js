// Reconstitution des tableaux d'un PDF à partir de la position des textes (pdf.js), sur l'appareil.
// Fonctionne avec les PDF créés par un logiciel (facture, relevé, export) ; un PDF scanné (image) n'a pas de texte.
import { Util } from './vendor/pdf.min.mjs';

/**
 * Lit un texte de cellule comme un nombre quand c'est clair : « 15 000 », « 1 234,56 », « 1,234.56 »,
 * « 18 % », « (1 500) », « 2 500 FCFA ». Renvoie { n, fmt } ou null (le texte est alors gardé tel quel).
 * lang sert seulement pour les cas ambigus comme « 1,234 » ou « 1.234 ».
 */
export function parseNumber(text, lang = 'fr') {
  let s = String(text).trim().replace(/[\u00a0\u202f\u2009]/g, ' ');
  if (!/\d/.test(s) || s.length > 40) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  let pct = false;
  if (s.endsWith('%')) { pct = true; s = s.slice(0, -1).trim(); }
  const CUR = '(?:F\\s?CFA|FCFA|CFA|XOF|EUR|USD|€|\\$|£)';
  s = s.replace(new RegExp(`^${CUR}\\s*`, 'i'), '').replace(new RegExp(`\\s*(?:${CUR}|F)$`, 'i'), '');
  if (/^[+-]/.test(s)) { if (s[0] === '-') neg = !neg; s = s.slice(1).trim(); }
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1).trim(); } // comptabilité : « 1 500- »
  if (!/^\d[\d .,']*\d$|^\d$/.test(s)) return null;

  const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
  let decSep = null;
  if (lastComma >= 0 && lastDot >= 0) decSep = lastComma > lastDot ? ',' : '.';
  else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? ',' : '.';
    const count = s.split(sep).length - 1;
    const after = s.length - s.lastIndexOf(sep) - 1;
    if (count > 1) decSep = null; // séparateur de milliers répété
    else if (after !== 3) decSep = sep;
    else decSep = (lang === 'fr') === (sep === ',') ? sep : null; // « 1,234 » : décimal en français
  }
  const intPart = decSep ? s.slice(0, s.lastIndexOf(decSep)) : s;
  const decPart = decSep ? s.slice(s.lastIndexOf(decSep) + 1) : '';
  if (decSep && !/^\d+$/.test(decPart)) return null;
  const groups = intPart.trim().split(/[ .,']+/);
  if (groups.length > 1) {
    // milliers : groupes de 3 chiffres (sinon c'est un numéro de téléphone, une référence…)
    if (!/^\d{1,3}$/.test(groups[0]) || groups.slice(1).some((g) => !/^\d{3}$/.test(g))) return null;
  } else if (!/^\d+$/.test(intPart)) return null;
  const digits = groups.join('');
  if (digits.length > 1 && digits[0] === '0' && !decSep) return null; // identifiant « 00123 »
  if (digits.length + decPart.length > 15) return null; // numéro de compte, code…
  let n = Number(digits + (decPart ? `.${decPart}` : ''));
  if (!Number.isFinite(n)) return null;
  if (neg) n = -n;
  if (pct) n = Number((n / 100).toPrecision(15));
  const fmt = pct ? (decPart ? 'pct2' : 'pct')
    : groups.length > 1 ? (decPart.length === 2 ? 'th2' : decPart ? null : 'th') : null;
  return { n, fmt };
}

/** Textes d'une page : { str, x0, x1, y, fs }, remis à l'horizontale si la page est tournée. */
async function pageItems(page) {
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const raw = [];
  const votes = [0, 0, 0, 0];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const t = Util.transform(vp.transform, it.transform);
    const q = ((Math.round(Math.atan2(t[1], t[0]) / (Math.PI / 2)) % 4) + 4) % 4;
    votes[q]++;
    raw.push({ it, t, q });
  }
  const q = votes.indexOf(Math.max(...votes));
  const a = -q * (Math.PI / 2), cos = Math.round(Math.cos(a)), sin = Math.round(Math.sin(a));
  return raw.filter((r) => r.q === q).map(({ it, t }) => {
    const x = t[4] * cos - t[5] * sin;
    const y = t[4] * sin + t[5] * cos;
    const fs = Math.hypot(t[2], t[3]) || 10;
    return { str: it.str, x0: x, x1: x + (it.width || fs * it.str.length * 0.5), y, fs };
  });
}

/** Regroupe les textes en lignes, puis en segments (cellules) séparés par un espace net. */
function toRows(items) {
  items.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const rows = [];
  for (const it of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(it.y - row.y) <= 0.5 * Math.min(it.fs, row.fs)) row.items.push(it);
    else rows.push({ y: it.y, fs: it.fs, items: [it] });
  }
  return rows.map((row) => {
    const sorted = row.items.sort((a, b) => a.x0 - b.x0);
    const segs = [];
    for (const it of sorted) {
      const last = segs[segs.length - 1];
      const fs = Math.max(it.fs, last ? last.fs : 0);
      const gap = last ? it.x0 - last.x1 : Infinity;
      if (last && gap <= 0.6 * fs) {
        last.text += (gap > 0.15 * fs && !last.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str;
        last.x1 = Math.max(last.x1, it.x1);
        last.fs = fs;
      } else {
        segs.push({ text: it.str, x0: it.x0, x1: it.x1, fs: it.fs });
      }
    }
    for (const s of segs) s.text = s.text.replace(/\s+/g, ' ').trim();
    return segs.filter((s) => s.text);
  }).filter((segs) => segs.length);
}

const overlap = (s, b) => Math.min(s.x1, b.x1) - Math.max(s.x0, b.x0);

/** Bandes verticales (colonnes) déduites des lignes qui ont plusieurs cellules. */
function columnBands(rows) {
  const multi = rows.filter((r) => r.length >= 2);
  if (!multi.length) return [];
  // nombre de cellules le plus fréquent : les lignes du tableau principal
  const freq = new Map();
  for (const r of multi) freq.set(r.length, (freq.get(r.length) || 0) + 1);
  const mode = [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  const merge = (segs) => {
    const sorted = segs.map((s) => ({ x0: s.x0, x1: s.x1 })).sort((a, b) => a.x0 - b.x0);
    const bands = [];
    for (const s of sorted) {
      const last = bands[bands.length - 1];
      if (last && s.x0 <= last.x1 + 1) last.x1 = Math.max(last.x1, s.x1);
      else bands.push({ ...s });
    }
    return bands;
  };
  let bands = merge(multi.filter((r) => r.length === mode).flat());
  // colonnes présentes seulement dans d'autres lignes (ex. une colonne souvent vide)
  const extra = multi.filter((r) => r.length !== mode).flat().filter((s) => !bands.some((b) => overlap(s, b) > 0));
  if (extra.length) bands = merge([...bands, ...extra]);
  return bands;
}

function placeRows(rows, bands) {
  if (!bands.length) return rows.map((segs) => [segs.map((s) => s.text).join(' ')]);
  const center = (o) => (o.x0 + o.x1) / 2;
  // 1. chaque cellule va dans la bande qu'elle recouvre le plus (sinon la plus proche)
  const placed = rows.map((segs) => segs.map((s) => {
    let best = 0, bestScore = -Infinity;
    bands.forEach((b, i) => {
      const ov = overlap(s, b);
      const score = ov > 0 ? ov : -Math.abs(center(s) - center(b)) - 1e6;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    // un titre ou une note seul sur sa ligne et large de plusieurs colonnes va en colonne A
    if (segs.length === 1 && bands.filter((b) => overlap(s, b) > 0).length >= 2) best = 0;
    return { text: s.text, band: best };
  }));
  // 2. deux colonnes voisines jamais remplies sur une même ligne n'en font qu'une
  //    (ex. un titre aligné à gauche et des montants alignés à droite)
  const used = rows.map((segs, r) => (segs.length >= 2 ? new Set(placed[r].map((c) => c.band)) : null)).filter(Boolean);
  const groupOf = new Array(bands.length);
  let group = [0];
  groupOf[0] = 0;
  let g = 0;
  for (let i = 1; i < bands.length; i++) {
    const clash = used.some((set) => set.has(i) && group.some((j) => set.has(j)));
    if (clash) { g++; group = [i]; } else group.push(i);
    groupOf[i] = g;
  }
  return placed.map((cells) => {
    const out = new Array(g + 1).fill('');
    for (const c of cells) {
      const k = groupOf[c.band];
      out[k] = out[k] ? `${out[k]} ${c.text}` : c.text;
    }
    while (out.length && !out[out.length - 1]) out.pop();
    return out;
  });
}

/** Lignes et colonnes reconstituées à partir de textes positionnés { str, x0, x1, y, fs }. */
export function tableFromItems(items) {
  const rows = toRows(items);
  return dropEmptyColumns(placeRows(rows, columnBands(rows)));
}

/** Retire les colonnes entièrement vides (fréquentes après une lecture de scan). */
function dropEmptyColumns(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const keep = [];
  for (let c = 0; c < width; c++) if (rows.some((r) => (r[c] || '').trim())) keep.push(c);
  if (keep.length === width) return rows;
  return rows.map((r) => keep.map((c) => r[c] ?? ''));
}

/**
 * Extrait le contenu de chaque page sous forme de lignes et colonnes de textes.
 * Renvoie [{ page, rows: [[texte, …], …], ocr }]. onProgress(i, n) est appelé à chaque page.
 * ocrPage(page, i, n) (facultatif) lit une page sans texte (scan) et renvoie des textes positionnés.
 */
export async function extractTables(pdf, onProgress = () => {}, ocrPage = null) {
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress(i, pdf.numPages);
    const page = await pdf.getPage(i);
    let items = await pageItems(page);
    let ocr = false;
    if (items.length < 5 && ocrPage) { // page scannée : pas (ou presque pas) de texte
      items = await ocrPage(page, i, pdf.numPages);
      ocr = true;
    }
    pages.push({ page: i, rows: tableFromItems(items), ocr });
    page.cleanup();
  }
  return pages;
}
