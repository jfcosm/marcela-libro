#!/usr/bin/env node
/**
 * Convierte las fotos .HEIC / .HEIF de photos/raw/ a .JPG en photos/full/
 * manteniendo intactos los archivos originales en photos/raw/.
 *
 * Uso:
 *   node scripts/convert_heic.mjs            # Convierte todas las faltantes
 *   node scripts/convert_heic.mjs --limit 3  # Convierte solo las primeras 3 faltantes
 *   node scripts/convert_heic.mjs --force    # Reconvierte todas aunque ya existan
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';

const execFileAsync = promisify(execFile);

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const RAW_DIR = path.join(ROOT_DIR, 'photos', 'raw');
const FULL_DIR = path.join(ROOT_DIR, 'photos', 'full');

const IMAGE_EXTS = new Set(['.heic', '.heif', '.jpg', '.jpeg', '.png', '.webp']);
const HEIC_EXTS = new Set(['.heic', '.heif']);

export function naturalSort(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export async function listRawPhotos() {
  const entries = await fs.readdir(RAW_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((name) => IMAGE_EXTS.has(path.extname(name).toLowerCase()))
    .sort(naturalSort);
}

export async function ensureFullJpg(sourceFilename, { force = false } = {}) {
  await fs.mkdir(FULL_DIR, { recursive: true });
  const ext = path.extname(sourceFilename).toLowerCase();
  const stem = path.parse(sourceFilename).name;
  const rawPath = path.join(RAW_DIR, sourceFilename);
  const outFilename = `${stem}.jpg`;
  const outPath = path.join(FULL_DIR, outFilename);

  if (!force) {
    try {
      await fs.access(outPath);
      return {
        sourceFilename,
        fullPath: outPath,
        relativeFullPath: path.posix.join('photos', 'full', outFilename),
        converted: false,
      };
    } catch {
      // File does not exist yet
    }
  }

  if (HEIC_EXTS.has(ext)) {
    // macOS native sips converts HEIC reliably and fast preserving orientation
    await execFileAsync('sips', [
      '-s', 'format', 'jpeg',
      '-s', 'formatOptions', '90',
      rawPath,
      '--out', outPath,
    ]);
  } else {
    await sharp(rawPath)
      .rotate()
      .jpeg({ quality: 90, mozjpeg: true })
      .toFile(outPath);
  }

  return {
    sourceFilename,
    fullPath: outPath,
    relativeFullPath: path.posix.join('photos', 'full', outFilename),
    converted: true,
  };
}

function parseArgs(argv) {
  const opts = { force: false, limit: null, concurrency: 6 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--force') opts.force = true;
    else if (arg === '--limit' && argv[i + 1]) {
      opts.limit = parseInt(argv[++i], 10);
    } else if (arg === '--concurrency' && argv[i + 1]) {
      opts.concurrency = Math.max(1, parseInt(argv[++i], 10));
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = await listRawPhotos();
  if (files.length === 0) {
    console.log('No se encontraron imágenes en photos/raw/.');
    return;
  }

  const queue = opts.limit ? files.slice(0, opts.limit) : files;
  console.log(`Convirtiendo ${queue.length} de ${files.length} fotos de photos/raw/ a photos/full/*.jpg...`);

  let convertedCount = 0;
  let skippedCount = 0;
  let index = 0;

  async function worker() {
    while (index < queue.length) {
      const current = queue[index++];
      const res = await ensureFullJpg(current, { force: opts.force });
      if (res.converted) {
        convertedCount++;
        console.log(`  [JPG] ${current} -> ${res.relativeFullPath}`);
      } else {
        skippedCount++;
      }
    }
  }

  const workers = Array.from({ length: Math.min(opts.concurrency, queue.length) }, () => worker());
  await Promise.all(workers);

  console.log(`\nListo: ${convertedCount} convertidas, ${skippedCount} ya existían.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('Error convirtiendo imágenes:', err);
    process.exit(1);
  });
}
