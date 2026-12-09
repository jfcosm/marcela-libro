#!/usr/bin/env node
/**
 * Genera activos web ligeros dentro de app/public/ para despliegue directo en Vercel:
 *  - app/public/data/marcela.json (copia base de data/marcela.json)
 *  - app/public/photos/pages/*.jpg (recortes optimizados para lectura y zoom en web)
 *  - app/public/photos/full/*.jpg  (hojas completas optimizadas para vista completa)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const SRC_DATA = path.join(ROOT_DIR, 'data', 'marcela.json');
const SRC_PAGES = path.join(ROOT_DIR, 'photos', 'pages');
const SRC_FULL = path.join(ROOT_DIR, 'photos', 'full');

const DEST_PUBLIC = path.join(ROOT_DIR, 'app', 'public');
const DEST_DATA = path.join(DEST_PUBLIC, 'data', 'marcela.json');
const DEST_PAGES = path.join(DEST_PUBLIC, 'photos', 'pages');
const DEST_FULL = path.join(DEST_PUBLIC, 'photos', 'full');

async function optimizeDir(srcDir, destDir, { maxWidth, quality, concurrency = 8 }) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = (await fs.readdir(srcDir))
    .filter((f) => f.toLowerCase().endsWith('.jpg'))
    .sort();

  let done = 0;
  let idx = 0;

  async function worker() {
    while (idx < entries.length) {
      const file = entries[idx++];
      const inPath = path.join(srcDir, file);
      const outPath = path.join(destDir, file);
      await sharp(inPath)
        .resize({ width: maxWidth, withoutEnlargement: true })
        .jpeg({ quality, mozjpeg: true, progressive: true })
        .toFile(outPath);
      done++;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, entries.length) }, () => worker())
  );
  return done;
}

async function main() {
  await fs.mkdir(path.dirname(DEST_DATA), { recursive: true });
  await fs.copyFile(SRC_DATA, DEST_DATA);
  console.log('✓ Copiado data/marcela.json -> app/public/data/marcela.json');

  const pagesCount = await optimizeDir(SRC_PAGES, DEST_PAGES, {
    maxWidth: 1500,
    quality: 75,
  });
  console.log(`✓ Optimizadas ${pagesCount} páginas recortadas en app/public/photos/pages/`);

  const fullCount = await optimizeDir(SRC_FULL, DEST_FULL, {
    maxWidth: 1800,
    quality: 72,
  });
  console.log(`✓ Optimizadas ${fullCount} hojas completas en app/public/photos/full/`);
}

main().catch((err) => {
  console.error('Error generando activos web:', err);
  process.exit(1);
});
