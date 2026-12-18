# Reconnaissance de texte (OCR) hors connexion

- `tesseract.min.js`, `worker.min.js` : [Tesseract.js](https://github.com/naptha/tesseract.js) 5.1.1 (Apache-2.0)
- `core/` : tesseract.js-core 5.1.1, moteur LSTM en WebAssembly (avec et sans SIMD)
- `lang/` : modèles `4.0.0_best_int` français et anglais de `@tesseract.js-data` 1.0.0
  (issus de tessdata, Apache-2.0)

Ces fichiers ne sont téléchargés par l'application qu'à la première lecture d'un scan, puis gardés en cache.
