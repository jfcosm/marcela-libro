#!/usr/bin/env node
/**
 * Pipeline local de recorte + extracción OCR con Gemini para el libro "Marcela" (Noelle).
 *
 * Funciones:
 *  - Lee imágenes de photos/raw/ en orden alfabético/numérico natural.
 *  - Convierte .HEIC a .JPG en photos/full/ (sin tocar photos/raw/).
 *  - Recorta cada hoja en página izquierda y derecha en photos/pages/ con margen de seguridad central.
 *  - Extrae texto impreso y notas manuscritas con salida JSON estructurada de Gemini.
 *  - Guarda progreso incremental en data/marcela.json (modo reanudable).
 *
 * Uso:
 *   node scripts/process_photos.mjs --limit 3
 *   node scripts/process_photos.mjs
 *   node scripts/process_photos.mjs --reprocess IMG_2024.heic
 *   node scripts/process_photos.mjs --reprocess IMG_2024 --reset-edits
 */

import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { GoogleGenAI, Type } from '@google/genai';
import { ensureFullJpg, listRawPhotos } from './convert_heic.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const PAGES_DIR = path.join(ROOT_DIR, 'photos', 'pages');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const DATA_FILE = path.join(DATA_DIR, 'marcela.json');

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_THINKING_BUDGET =
  process.env.GEMINI_THINKING_BUDGET !== undefined
    ? Number(process.env.GEMINI_THINKING_BUDGET)
    : null;
const DEFAULT_OVERLAP = Number(process.env.CROP_OVERLAP_PERCENT ?? 3);
const DEFAULT_DELAY_MS = Number(process.env.OCR_DELAY_MS ?? 1200);

const OCR_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    printedPageNumber: {
      type: Type.STRING,
      nullable: true,
      description: 'Número de página impreso si aparece visible en la esquina o pie de página; null si no hay número de página impreso.',
    },
    printedText: {
      type: Type.STRING,
      description: 'Transcripción literal y fiel del texto impreso de esta página. Respeta exactamente saltos de línea, estrofas, párrafos, mayúsculas, tildes y puntuación. No inventes ni corrijas palabras. No incluyas las notas escritas a mano aquí.',
    },
    hasHandwrittenNotes: {
      type: Type.BOOLEAN,
      description: 'true si hay cualquier nota, corrección, palabra, número, flecha, tachadura o marca escrita a mano en la página; false si la página solo tiene texto impreso o está en blanco.',
    },
    handwrittenNotes: {
      type: Type.ARRAY,
      description: 'Lista de todas las notas o marcas escritas a mano detectadas en esta página. Vacía si hasHandwrittenNotes es false.',
      items: {
        type: Type.OBJECT,
        properties: {
          location: {
            type: Type.STRING,
            description: 'Ubicación clara en español (ej.: "margen superior", "entre líneas (estrofa 2)", "margen inferior", "esquina inferior izquierda", "margen derecho").',
          },
          text: {
            type: Type.STRING,
            description: 'Transcripción fiel de lo escrito a mano. Si hay flechas, círculos o tachaduras que conectan con texto impreso, indícalo brevemente entre corchetes. Usa [ilegible] solo si realmente no se distingue.',
          },
          confidence: {
            type: Type.STRING,
            enum: ['alta', 'media', 'baja'],
            description: 'Nivel de confianza de la lectura manuscrita: alta, media o baja.',
          },
        },
        required: ['location', 'text', 'confidence'],
      },
    },
  },
  required: ['printedPageNumber', 'printedText', 'hasHandwrittenNotes', 'handwrittenNotes'],
};

function buildPrompt(side) {
  const sideLabel = side === 'left' ? 'IZQUIERDA' : 'DERECHA';
  const marginSide = side === 'left' ? 'derecho' : 'izquierdo';

  return `Eres un asistente editorial experto en digitalización de libros de poesía y literatura en español.
Analiza esta fotografía que corresponde únicamente a la página ${sideLabel} recortada de una hoja tamaño carta del libro "Marcela" de la escritora Noelle.

Instrucciones estrictas:
1. TEXTO IMPRESO (printedText):
   - Transcribe con fidelidad absoluta TODO el texto impreso de esta página.
   - Respeta exactamente los saltos de línea (versos), líneas en blanco entre estrofas o párrafos, signos de puntuación, comillas, mayúsculas y tildes tal como aparecen impresos (no corrijas ortografía ni inventes palabras).
   - Como el recorte incluye un pequeño margen de seguridad central, si en el borde ${marginSide} extremo se asoma algún fragmento mínimo de la página vecina, ignóralo.
   - Si la página está en blanco, devuelve "".
   - NO mezcles las notas escritas a mano dentro de printedText.

2. NÚMERO DE PÁGINA IMPRESO (printedPageNumber):
   - Si la página tiene un número de folio/página impreso (en encabezado o pie), devuélvelo como texto (ej. "14"). Si no tiene número de página impreso (los números de título de poema como "1." o "3." NO son números de página), devuelve null.

3. NOTAS ESCRITAS A MANO (hasHandwrittenNotes y handwrittenNotes):
   - Inspecciona muy cuidadosamente TODA la hoja: margen superior, margen inferior, márgenes laterales, esquinas y espacio entre líneas.
   - Si existe CUALQUIER texto manuscrito, corrección a lápiz/bolígrafo, círculo alrededor de palabras, flecha, tachadura o número manuscrito (como un número encerrado en un círculo), marca hasHandwrittenNotes = true.
   - Registra cada bloque o anotación manuscrita por separado en handwrittenNotes con:
     - location: ubicación exacta y útil en español.
     - text: transcripción fiel línea por línea de lo escrito a mano, respetando lo que realmente dice (si hay una flecha o círculo sobre una palabra impresa, acláralo brevemente entre corchetes). Si alguna palabra es realmente dudosa, marca [?].
     - confidence: "alta", "media" o "baja".
   - Si no hay absolutamente nada escrito a mano, devuelve hasHandwrittenNotes = false y handwrittenNotes = [].`;
}

function parseArgs(argv) {
  const opts = {
    limit: null,
    reprocess: null,
    overlap: DEFAULT_OVERLAP,
    delayMs: DEFAULT_DELAY_MS,
    resetEdits: false,
    skipOcr: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--limit' && argv[i + 1]) {
      opts.limit = parseInt(argv[++i], 10);
      if (Number.isNaN(opts.limit) || opts.limit <= 0) {
        throw new Error('--limit debe ser un entero positivo.');
      }
    } else if (arg === '--reprocess' && argv[i + 1]) {
      opts.reprocess = argv[++i];
    } else if (arg === '--overlap' && argv[i + 1]) {
      opts.overlap = Number(argv[++i]);
    } else if (arg === '--delay' && argv[i + 1]) {
      opts.delayMs = Math.max(0, Number(argv[++i]));
    } else if (arg === '--reset-edits') {
      opts.resetEdits = true;
    } else if (arg === '--skip-ocr') {
      opts.skipOcr = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Uso:
  node scripts/process_photos.mjs [opciones]

Opciones:
  --limit <N>            Procesa como máximo N fotos pendientes en esta ejecución
  --reprocess <archivo>  Reprocesa una foto específica (ej. IMG_2024.heic o IMG_2024)
  --reset-edits          Usado junto con --reprocess, reinicia status y editorialNotes
  --overlap <porcentaje> Margen de seguridad central en % (por defecto: ${DEFAULT_OVERLAP})
  --delay <ms>           Pausa en ms entre llamadas a Gemini (por defecto: ${DEFAULT_DELAY_MS})
  --skip-ocr             Solo convierte y recorta sin llamar a Gemini`);
      process.exit(0);
    }
  }
  return opts;
}

async function loadDatabase() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.pages)) parsed.pages = [];
    if (!parsed.meta) {
      parsed.meta = {
        bookTitle: parsed.book?.title || 'Marcela',
        author: parsed.book?.author || 'Noelle',
        createdAt: parsed.book?.createdAt || new Date().toISOString(),
        updatedAt: parsed.book?.updatedAt || new Date().toISOString(),
        model: parsed.book?.model || GEMINI_MODEL,
      };
    }
    delete parsed.book;
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return {
        meta: {
          bookTitle: 'Marcela',
          author: 'Noelle',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          model: GEMINI_MODEL,
        },
        pages: [],
      };
    }
    throw err;
  }
}

async function backupDatabaseIfExists(tag = 'batch') {
  try {
    await fs.access(DATA_FILE);
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(BACKUPS_DIR, `marcela_${stamp}_${tag}.json`);
    await fs.copyFile(DATA_FILE, backupPath);
  } catch {
    // Nothing to back up yet
  }
}

async function saveDatabaseAtomic(db) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  db.meta = {
    bookTitle: 'Marcela',
    author: 'Noelle',
    ...(db.meta || {}),
    updatedAt: new Date().toISOString(),
    model: GEMINI_MODEL,
  };
  delete db.book;
  // Keep pages sorted by order
  db.pages.sort((a, b) => a.order - b.order);
  const tmpPath = `${DATA_FILE}.tmp`;
  await fs.writeFile(tmpPath, `${JSON.stringify(db, null, 2)}\n`, 'utf8');
  await fs.rename(tmpPath, DATA_FILE);
}

async function cropSheetIntoPages(fullJpgPath, stem, overlapPercent) {
  await fs.mkdir(PAGES_DIR, { recursive: true });

  const image = sharp(fullJpgPath).rotate();
  const metadata = await image.metadata();
  const width = metadata.width;
  const height = metadata.height;

  if (!width || !height) {
    throw new Error(`No se pudieron leer dimensiones de ${fullJpgPath}`);
  }

  const overlapRatio = Math.max(0, Math.min(15, overlapPercent)) / 100;
  const leftWidth = Math.min(width, Math.round(width * (0.5 + overlapRatio)));
  const rightStart = Math.max(0, Math.round(width * (0.5 - overlapRatio)));
  const rightWidth = width - rightStart;

  const leftFilename = `${stem}_left.jpg`;
  const rightFilename = `${stem}_right.jpg`;
  const leftPath = path.join(PAGES_DIR, leftFilename);
  const rightPath = path.join(PAGES_DIR, rightFilename);

  await sharp(fullJpgPath)
    .rotate()
    .extract({ left: 0, top: 0, width: leftWidth, height })
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(leftPath);

  await sharp(fullJpgPath)
    .rotate()
    .extract({ left: rightStart, top: 0, width: rightWidth, height })
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(rightPath);

  return {
    left: {
      side: 'left',
      absPath: leftPath,
      relPath: path.posix.join('photos', 'pages', leftFilename),
      width: leftWidth,
      height,
    },
    right: {
      side: 'right',
      absPath: rightPath,
      relPath: path.posix.join('photos', 'pages', rightFilename),
      width: rightWidth,
      height,
    },
  };
}

async function runGeminiOcr(ai, imagePath, side, maxAttempts = 5) {
  // Resize a copy in memory to max 2048px wide for fast, sharp Gemini vision upload
  const imgBuffer = await sharp(imagePath)
    .resize({ width: 2048, withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer();

  const base64Data = imgBuffer.toString('base64');
  const prompt = buildPrompt(side);

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: base64Data,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: OCR_RESPONSE_SCHEMA,
          ...(GEMINI_THINKING_BUDGET !== null && Number.isFinite(GEMINI_THINKING_BUDGET) && GEMINI_THINKING_BUDGET >= 0
            ? { thinkingConfig: { thinkingBudget: GEMINI_THINKING_BUDGET } }
            : {}),
        },
      });

      const rawText = response.text;
      if (!rawText) {
        throw new Error('Gemini devolvió una respuesta vacía.');
      }

      const parsed = JSON.parse(rawText);
      const notes = Array.isArray(parsed.handwrittenNotes)
        ? parsed.handwrittenNotes.map((n) => ({
            location: String(n.location || 'sin especificar').trim(),
            text: String(n.text || '').trim(),
            confidence: ['alta', 'media', 'baja'].includes(n.confidence) ? n.confidence : 'media',
          }))
        : [];

      return {
        printedPageNumber: parsed.printedPageNumber ? String(parsed.printedPageNumber).trim() : null,
        printedText: String(parsed.printedText ?? '').trim(),
        hasHandwrittenNotes: Boolean(parsed.hasHandwrittenNotes || notes.length > 0),
        handwrittenNotes: notes,
      };
    } catch (err) {
      lastError = err;
      const msg = String(err.message || '');
      const isDailyQuota =
        err.status === 429 &&
        (msg.includes('PerDay') || msg.includes('per day') || msg.includes('generate_content_free_tier_requests'));

      if (isDailyQuota) {
        const quotaErr = new Error(
          `Cuota diaria de API agotada para ${GEMINI_MODEL}. El progreso hasta aquí ya está guardado en data/marcela.json.`
        );
        quotaErr.isDailyQuota = true;
        throw quotaErr;
      }

      // Extract suggested retry delay if present (e.g. "retry in 14.5s" or "retryDelay":"14s")
      const retryMatch = msg.match(/retry(?:\s+in|\s*Delay["']?:\s*["']?)(\d+(?:\.\d+)?)s/i);
      const waitMs = retryMatch
        ? Math.ceil(Number(retryMatch[1]) * 1000) + 2000
        : attempt * 3000;

      console.warn(`\n    ⚠ Intento ${attempt}/${maxAttempts} falló (${msg.slice(0, 140)}). Reintentando en ${Math.round(waitMs / 1000)}s...`);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }
  throw lastError;
}

function upsertPageRecord(db, pageData, { preserveEditorial = true } = {}) {
  const existingIdx = db.pages.findIndex((p) => p.id === pageData.id);
  const now = new Date().toISOString();

  if (existingIdx >= 0) {
    const existing = db.pages[existingIdx];
    const changeLog = Array.isArray(existing.changeLog) ? [...existing.changeLog] : [];
    changeLog.push({
      timestamp: now,
      action: 'reprocesado_ocr',
      summary: `Reprocesada con ${GEMINI_MODEL}`,
    });

    db.pages[existingIdx] = {
      ...existing,
      sourcePhoto: pageData.sourcePhoto,
      fullPhoto: pageData.fullPhoto,
      croppedPhoto: pageData.croppedPhoto,
      side: pageData.side,
      printedPageNumber: pageData.printedPageNumber,
      printedText: pageData.printedText,
      hasHandwrittenNotes: pageData.hasHandwrittenNotes,
      handwrittenNotes: pageData.handwrittenNotes,
      status: preserveEditorial ? existing.status : 'pendiente',
      editorialNotes: preserveEditorial ? existing.editorialNotes : '',
      changeLog,
    };
  } else {
    const maxOrder = db.pages.reduce((max, p) => Math.max(max, p.order || 0), 0);
    db.pages.push({
      id: pageData.id,
      order: maxOrder + 1,
      sourcePhoto: pageData.sourcePhoto,
      fullPhoto: pageData.fullPhoto,
      croppedPhoto: pageData.croppedPhoto,
      side: pageData.side,
      printedPageNumber: pageData.printedPageNumber,
      printedText: pageData.printedText,
      hasHandwrittenNotes: pageData.hasHandwrittenNotes,
      handwrittenNotes: pageData.handwrittenNotes,
      status: 'pendiente',
      editorialNotes: '',
      changeLog: [
        {
          timestamp: now,
          action: 'ocr_inicial',
          summary: `Extracción automática inicial (${GEMINI_MODEL})`,
        },
      ],
    });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (!opts.skipOcr && !GEMINI_API_KEY) {
    console.error('Error: falta GEMINI_API_KEY en el archivo .env');
    process.exit(1);
  }

  const allRawPhotos = await listRawPhotos();
  if (allRawPhotos.length === 0) {
    console.error('No se encontraron imágenes en photos/raw/.');
    process.exit(1);
  }

  const db = await loadDatabase();
  const processedPhotos = new Set(db.pages.map((p) => p.sourcePhoto));

  let targets = [];
  if (opts.reprocess) {
    const query = opts.reprocess.toLowerCase();
    const match = allRawPhotos.find(
      (f) => f.toLowerCase() === query || path.parse(f).name.toLowerCase() === query
    );
    if (!match) {
      console.error(`No se encontró "${opts.reprocess}" en photos/raw/.`);
      process.exit(1);
    }
    targets = [match];
  } else {
    const pending = allRawPhotos.filter((f) => {
      // Consider a photo processed only if both left and right exist in db
      const stem = path.parse(f).name;
      const hasLeft = db.pages.some((p) => p.id === `${stem}_left`);
      const hasRight = db.pages.some((p) => p.id === `${stem}_right`);
      return !(hasLeft && hasRight);
    });
    targets = opts.limit ? pending.slice(0, opts.limit) : pending;
  }

  console.log(`📚 Libro "Marcela" — Pipeline de digitalización`);
  console.log(`   Modelo Gemini: ${GEMINI_MODEL}`);
  console.log(`   Margen central de seguridad: ±${opts.overlap}%`);
  console.log(`   Fotos en photos/raw/: ${allRawPhotos.length}`);
  console.log(`   Ya procesadas: ${processedPhotos.size} | A procesar ahora: ${targets.length}\n`);

  if (targets.length === 0) {
    console.log('✓ Todas las fotos ya están procesadas en data/marcela.json.');
    return;
  }

  await backupDatabaseIfExists(opts.reprocess ? 'reprocess' : 'batch');
  const ai = opts.skipOcr ? null : new GoogleGenAI({ apiKey: GEMINI_API_KEY });

  for (let i = 0; i < targets.length; i++) {
    const sourcePhoto = targets[i];
    const stem = path.parse(sourcePhoto).name;
    console.log(`[${i + 1}/${targets.length}] Procesando ${sourcePhoto}...`);

    // 1. Convert HEIC -> JPG in photos/full/
    const { fullPath, relativeFullPath, converted } = await ensureFullJpg(sourcePhoto);
    console.log(`  • Hoja completa JPG: ${relativeFullPath}${converted ? ' (convertida)' : ' (existente)'}`);

    // 2. Crop left & right pages with center overlap
    const crops = await cropSheetIntoPages(fullPath, stem, opts.overlap);
    console.log(`  • Recorte izquierdo: ${crops.left.relPath} (${crops.left.width}x${crops.left.height})`);
    console.log(`  • Recorte derecho:   ${crops.right.relPath} (${crops.right.width}x${crops.right.height})`);

    // 3. OCR left and right pages
    for (const side of ['left', 'right']) {
      const crop = crops[side];
      const pageId = `${stem}_${side}`;

      if (!opts.reprocess && db.pages.some((p) => p.id === pageId)) {
        console.log(`  • [${side}] ${pageId} ya estaba procesada, saltando.`);
        continue;
      }

      let ocrResult;
      if (opts.skipOcr) {
        ocrResult = {
          printedPageNumber: null,
          printedText: '',
          hasHandwrittenNotes: false,
          handwrittenNotes: [],
        };
      } else {
        process.stdout.write(`  • [${side}] Ejecutando OCR con ${GEMINI_MODEL}... `);
        ocrResult = await runGeminiOcr(ai, crop.absPath, side);
        const notesSummary = ocrResult.hasHandwrittenNotes
          ? `✍️  ${ocrResult.handwrittenNotes.length} nota(s) a mano`
          : 'sin notas a mano';
        console.log(`OK (${ocrResult.printedText.length} chars, ${notesSummary})`);
      }

      upsertPageRecord(
        db,
        {
          id: pageId,
          sourcePhoto,
          fullPhoto: relativeFullPath,
          croppedPhoto: crop.relPath,
          side,
          ...ocrResult,
        },
        { preserveEditorial: !opts.resetEdits }
      );

      // Guardado incremental inmediato por página para nunca perder avance
      await saveDatabaseAtomic(db);

      if (!opts.skipOcr && opts.delayMs > 0) {
        await new Promise((r) => setTimeout(r, opts.delayMs));
      }
    }

    console.log(`  ✓ Guardado incremental en data/marcela.json (${db.pages.length} páginas totales)\n`);
  }

  const withNotes = db.pages.filter((p) => p.hasHandwrittenNotes).length;
  console.log(`✅ Lote completado: ${db.pages.length} páginas en data/marcela.json (${withNotes} con notas a mano).`);
}

main().catch((err) => {
  console.error('\n❌ Error en el pipeline:', err);
  process.exit(1);
});
