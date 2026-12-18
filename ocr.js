// Lecture des scans et des photos (reconnaissance de texte, OCR), sur l'appareil, avec Tesseract.js.
// Les fichiers du moteur (vendor/tesseract, ≈ 5 Mo pour le français) ne sont téléchargés depuis
// l'application qu'à la première utilisation, puis gardés en cache : l'image n'est jamais envoyée.

const BASE = new URL('./vendor/tesseract/', import.meta.url).href;
const MAX_SIDE = 3000; // taille maximale de l'image analysée (pixels)

let scriptPromise = null;
function loadLibrary() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `${BASE}tesseract.min.js`;
      s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('ocr-load')));
      s.onerror = () => { scriptPromise = null; s.remove(); reject(new Error('ocr-load')); };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

/**
 * Prépare le moteur. onProgress({ step: 'load' | 'read', progress: 0..1 }).
 * lang : 'fr' ou 'en' (langue de l'application). Renvoie un objet { read(canvas), close() }.
 */
export async function createOcr(lang, onProgress = () => {}, { clean = true, passes = 2 } = {}) {
  const Tesseract = await loadLibrary();
  let reading = false, pass = 0;
  const worker = await Tesseract.createWorker(lang === 'en' ? 'eng' : 'fra', 1, {
    workerPath: `${BASE}worker.min.js`,
    corePath: `${BASE}core/`,
    langPath: `${BASE}lang`,
    workerBlobURL: false,
    cacheMethod: 'none', // le cache du navigateur (service worker) suffit
    logger: (m) => {
      if (typeof m.progress !== 'number') return;
      if (reading && m.status === 'recognizing text') onProgress({ step: 'read', progress: (pass + m.progress) / passes });
      else if (!reading) onProgress({ step: 'load', progress: m.progress });
    },
  });
  await worker.setParameters({ preserve_interword_spaces: '1' });
  return {
    /**
     * Mots reconnus sur un canvas : [{ str, x0, x1, y, fs }] (coordonnées en pixels).
     * Deux lectures complémentaires : « texte épars » (mode 11, trouve les mots dans les cases du tableau)
     * puis « bloc » (mode 6, retrouve les chiffres isolés que le premier mode laisse passer).
     */
    async read(canvas) {
      reading = true;
      try {
        const img = clean ? cleanImage(canvas) : canvas;
        pass = 0;
        await worker.setParameters({ tessedit_pageseg_mode: '11' });
        const a = (await worker.recognize(img)).data;
        if (passes < 2) return wordsToItems(a.words || [], a.lines || []);
        pass = 1;
        await worker.setParameters({ tessedit_pageseg_mode: '6' });
        const b = (await worker.recognize(img)).data;
        return wordsToItems(mergeWords(a.words || [], b.words || []), [...(b.lines || []), ...(a.lines || [])]);
      } finally {
        reading = false;
      }
    },
    close: () => worker.terminate().catch(() => {}),
  };
}

/**
 * Nettoie l'image avant lecture : noir et blanc (seuil adapté localement, utile si l'éclairage est
 * inégal) et suppression des traits longs du quadrillage, qui gênent la lecture des tableaux.
 */
function cleanImage(src) {
  const w = src.width, h = src.height;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  // moyenne locale par image intégrale (fenêtre ≈ 1/40 de la largeur)
  const integ = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integ[(y + 1) * (w + 1) + x + 1] = integ[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(w / 40));
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = integ[y1 * (w + 1) + x1] - integ[y0 * (w + 1) + x1] - integ[y1 * (w + 1) + x0] + integ[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      ink[y * w + x] = gray[y * w + x] < mean * 0.82 && gray[y * w + x] < 200 ? 1 : 0;
    }
  }
  // traits horizontaux et verticaux bien plus longs qu'une lettre : quadrillage
  const minH = Math.round(w * 0.06), minV = Math.round(h * 0.03);
  const erase = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w;) {
      if (!ink[y * w + x]) { x++; continue; }
      let e = x;
      while (e < w && (ink[y * w + e] || (e + 1 < w && ink[y * w + e + 1]))) e++;
      if (e - x >= minH) for (let k = x; k < e; k++) erase[y * w + k] = 1;
      x = e + 1;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h;) {
      if (!ink[y * w + x]) { y++; continue; }
      let e = y;
      while (e < h && (ink[e * w + x] || (e + 1 < h && ink[(e + 1) * w + x]))) e++;
      if (e - y >= minV) for (let k = y; k < e; k++) erase[k * w + x] = 1;
      y = e + 1;
    }
  }
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const o = octx.createImageData(w, h);
  for (let j = 0, i = 0; j < ink.length; j++, i += 4) {
    const v = ink[j] && !erase[j] ? 0 : 255;
    o.data[i] = o.data[i + 1] = o.data[i + 2] = v;
    o.data[i + 3] = 255;
  }
  octx.putImageData(o, 0, 0);
  return out;
}

/** Inclinaison de la page (radians), d'après la pente des lignes de texte reconnues. */
function skewAngle(lines, words) {
  const src = (lines.length ? lines : words).filter((l) => l.baseline && l.baseline.x1 - l.baseline.x0 > 40);
  const angles = src.map((l) => ({ a: Math.atan2(l.baseline.y1 - l.baseline.y0, l.baseline.x1 - l.baseline.x0), len: l.baseline.x1 - l.baseline.x0 }))
    .filter((v) => Math.abs(v.a) < 0.2)
    .sort((p, q) => p.a - q.a);
  if (!angles.length) return 0;
  // médiane pondérée par la longueur des lignes
  const total = angles.reduce((n, v) => n + v.len, 0);
  let acc = 0;
  for (const v of angles) { acc += v.len; if (acc >= total / 2) return v.a; }
  return 0;
}

/** Réunit deux lectures : un mot de la seconde n'est ajouté que s'il est nouveau et fiable. */
function mergeWords(first, second) {
  const inter = (p, q) => Math.max(0, Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)) * Math.max(0, Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0));
  const area = (p) => (p.x1 - p.x0) * (p.y1 - p.y0) || 1;
  const kept = first.filter((w) => w.text && w.text.trim());
  for (const w of second) {
    const t = (w.text || '').trim();
    if (!t || w.confidence < 60 || !(/\d/.test(t) || /\p{L}{3,}/u.test(t))) continue;
    if (kept.some((k) => inter(k.bbox, w.bbox) > 0.2 * Math.min(area(k.bbox), area(w.bbox)))) continue;
    kept.push(w);
  }
  return kept;
}

/** Retire les signes parasites collés au mot par la lecture (guillemets, traits, crochets…). */
function tidy(text) {
  let t = text.trim().replace(/^[“”‘’"'_[\]{}|«»`~]+|[“”‘’"'_[\]{}|«»`~]+$/g, '');
  if (/\d\.$/.test(t) && !/\d\.\d/.test(t)) t = t.slice(0, -1); // « 12000. »
  return t.trim();
}

function wordsToItems(words, lines = []) {
  const ok = words.filter((w) => w.text && w.text.trim()
    && w.confidence >= 25
    && !/^[|_\-—–=~.:,;!'"`¦‘’“”°]+$/.test(w.text.trim())); // traits ou taches lus comme du texte
  if (!ok.length) return [];
  // taille de police estimée à partir de la hauteur médiane des mots (≈ hauteur des majuscules)
  const heights = ok.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
  const fs = Math.max(4, heights[Math.floor(heights.length / 2)] / 0.72);
  // page légèrement de travers : on redresse les positions pour garder les lignes du tableau
  const a = -skewAngle(lines, ok), cos = Math.cos(a), sin = Math.sin(a);
  return ok.map((w) => {
    // ligne de base du mot (plus fiable que le bas du cadre, faussé par « p », « _ »…)
    const bl = w.baseline && Number.isFinite(w.baseline.y0) && w.baseline.y0 > 0 ? (w.baseline.y0 + w.baseline.y1) / 2 : w.bbox.y1;
    const cx = w.bbox.x0, cy = Math.min(bl, w.bbox.y1);
    const x = cx * cos - cy * sin, y = cx * sin + cy * cos;
    // un titre en grand garde sa propre taille : ses espaces entre mots ne sont pas pris pour des colonnes
    const own = Math.min(3 * fs, Math.max(fs, (w.bbox.y1 - w.bbox.y0) / 0.72));
    return { str: tidy(w.text), x0: x, x1: x + (w.bbox.x1 - w.bbox.x0), y, fs: own };
  }).filter((it) => it.str);
}

/** Canvas d'une page de PDF, assez grand pour bien lire (≈ 250 à 300 points par pouce). */
export async function renderPdfPage(page) {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(4, MAX_SIDE / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return canvas;
}

/** Canvas d'une photo (JPG, PNG…), orientation de l'appareil photo respectée. */
export async function renderImage(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bmp = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bmp.width, h = bmp.height;
  // petite image agrandie (meilleure lecture), grande image réduite (mémoire du téléphone)
  const scale = Math.max(w, h) < 1500 ? Math.min(2, MAX_SIDE / Math.max(w, h)) : Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  if (bmp.close) bmp.close();
  return canvas;
}
