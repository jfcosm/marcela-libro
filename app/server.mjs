import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureFullJpg, listRawPhotos } from '../scripts/convert_heic.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DATA_FILE = path.join(DATA_DIR, 'marcela.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const PHOTOS_DIR = path.join(ROOT_DIR, 'photos');
const DIST_DIR = path.join(__dirname, 'dist');

const VALID_STATUSES = new Set(['pendiente', 'revisada', 'con_dudas', 'aprobada']);
const BACKUP_THROTTLE_MS = 60_000;
const MAX_BACKUPS = 60;

let lastBackupAt = 0;

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function getPhotoStem(filename) {
  return path.parse(filename).name;
}

function formatBackupStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

async function createBackup({ force = false, reason = 'auto' } = {}) {
  if (!(await fileExists(DATA_FILE))) return null;
  const now = Date.now();
  if (!force && now - lastBackupAt < BACKUP_THROTTLE_MS) {
    return null;
  }

  await fs.mkdir(BACKUPS_DIR, { recursive: true });
  const filename = `marcela-${formatBackupStamp()}-${reason}.json`;
  const backupPath = path.join(BACKUPS_DIR, filename);
  await fs.copyFile(DATA_FILE, backupPath);
  lastBackupAt = now;

  const entries = (await fs.readdir(BACKUPS_DIR))
    .filter((f) => f.startsWith('marcela-') && f.endsWith('.json'))
    .sort();
  if (entries.length > MAX_BACKUPS) {
    const toDelete = entries.slice(0, entries.length - MAX_BACKUPS);
    await Promise.all(toDelete.map((f) => fs.unlink(path.join(BACKUPS_DIR, f)).catch(() => {})));
  }

  return filename;
}

async function readDatabase() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  if (!(await fileExists(DATA_FILE))) {
    const now = new Date().toISOString();
    return {
      meta: {
        bookTitle: 'Marcela',
        author: 'Noelle',
        createdAt: now,
        updatedAt: now,
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
      },
      pages: [],
    };
  }
  const raw = await fs.readFile(DATA_FILE, 'utf-8');
  const db = JSON.parse(raw);
  if (!db.meta) {
    db.meta = {
      bookTitle: db.bookTitle || 'Marcela',
      author: db.author || 'Noelle',
      createdAt: db.createdAt || new Date().toISOString(),
      updatedAt: db.updatedAt || new Date().toISOString(),
      model: db.model || process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    };
  }
  db.pages = (Array.isArray(db.pages) ? db.pages : []).sort((a, b) => a.order - b.order);
  return db;
}

async function writeDatabase(db, { forceBackup = false, backupReason = 'auto' } = {}) {
  await createBackup({ force: forceBackup, reason: backupReason });
  const now = new Date().toISOString();
  db.meta = {
    bookTitle: 'Marcela',
    author: 'Noelle',
    ...(db.meta || {}),
    updatedAt: now,
  };
  db.pages.sort((a, b) => a.order - b.order);
  const tmpFile = `${DATA_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(db, null, 2) + '\n', 'utf-8');
  await fs.rename(tmpFile, DATA_FILE);
}

const app = express();
app.use(express.json({ limit: '10mb' }));

// Fallback bajo demanda para hojas completas en /photos/full/<stem>.jpg
app.get('/photos/full/:filename', async (req, res, next) => {
  try {
    const safeName = path.basename(req.params.filename);
    const fullPath = path.join(PHOTOS_DIR, 'full', safeName);
    if (await fileExists(fullPath)) {
      return res.sendFile(fullPath);
    }

    const stem = getPhotoStem(safeName);
    const rawFiles = await listRawPhotos();
    const match = rawFiles.find((f) => getPhotoStem(f).toLowerCase() === stem.toLowerCase());
    if (!match) {
      return res.status(404).json({ error: 'Imagen original no encontrada' });
    }

    const converted = await ensureFullJpg(match);
    return res.sendFile(converted.fullPath);
  } catch (err) {
    return next(err);
  }
});

// Servir imágenes locales (photos/pages, photos/full, etc.)
app.use(
  '/photos',
  express.static(PHOTOS_DIR, {
    maxAge: '1h',
  })
);

// Obtener libro completo + estadísticas
app.get('/api/book', async (_req, res, next) => {
  try {
    const db = await readDatabase();
    let totalRawPhotos = 0;
    try {
      totalRawPhotos = (await listRawPhotos()).length;
    } catch {
      totalRawPhotos = 0;
    }

    let backupsCount = 0;
    try {
      backupsCount = (await fs.readdir(BACKUPS_DIR)).filter((f) => f.endsWith('.json')).length;
    } catch {
      backupsCount = 0;
    }

    res.json({
      meta: db.meta,
      pages: db.pages,
      stats: {
        totalRawPhotos,
        processedPhotos: new Set(db.pages.map((p) => p.sourcePhoto)).size,
        expectedTotalPages: totalRawPhotos * 2,
        processedPages: db.pages.length,
        pagesWithNotes: db.pages.filter((p) => p.hasHandwrittenNotes).length,
        approvedPages: db.pages.filter((p) => p.status === 'aprobada').length,
        backupsCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Actualizar una página individual (auto-guardado + changeLog + backup)
app.patch('/api/pages/:id', async (req, res, next) => {
  try {
    const db = await readDatabase();
    const page = db.pages.find((p) => p.id === req.params.id);
    if (!page) {
      return res.status(404).json({ error: `Página "${req.params.id}" no encontrada` });
    }

    const body = req.body || {};
    const changedFields = [];

    if (typeof body.printedText === 'string' && body.printedText !== page.printedText) {
      page.printedText = body.printedText;
      changedFields.push('texto impreso');
    }

    if (body.printedPageNumber !== undefined) {
      const normalized =
        body.printedPageNumber === null || String(body.printedPageNumber).trim() === ''
          ? null
          : String(body.printedPageNumber).trim();
      if (normalized !== page.printedPageNumber) {
        page.printedPageNumber = normalized;
        changedFields.push('número de página');
      }
    }

    if (typeof body.status === 'string' && VALID_STATUSES.has(body.status) && body.status !== page.status) {
      const prev = page.status;
      page.status = body.status;
      changedFields.push(`estado (${prev} -> ${body.status})`);
    }

    if (typeof body.editorialNotes === 'string' && body.editorialNotes !== page.editorialNotes) {
      page.editorialNotes = body.editorialNotes;
      changedFields.push('notas editoriales');
    }

    if (typeof body.hasHandwrittenNotes === 'boolean' && body.hasHandwrittenNotes !== page.hasHandwrittenNotes) {
      page.hasHandwrittenNotes = body.hasHandwrittenNotes;
      changedFields.push(body.hasHandwrittenNotes ? 'marcada con notas a mano' : 'desmarcada sin notas a mano');
    }

    if (Array.isArray(body.handwrittenNotes)) {
      const sanitizedNotes = body.handwrittenNotes.map((n) => ({
        location: String(n?.location || 'sin especificar').trim(),
        text: String(n?.text || '').trim(),
        confidence: ['alta', 'media', 'baja'].includes(n?.confidence) ? n.confidence : 'media',
      }));
      if (JSON.stringify(sanitizedNotes) !== JSON.stringify(page.handwrittenNotes)) {
        page.handwrittenNotes = sanitizedNotes;
        if (sanitizedNotes.length > 0 && body.hasHandwrittenNotes === undefined) {
          page.hasHandwrittenNotes = true;
        }
        changedFields.push('notas manuscritas');
      }
    }

    if (changedFields.length > 0) {
      const now = new Date().toISOString();
      page.changeLog = Array.isArray(page.changeLog) ? page.changeLog : [];
      page.changeLog.push({
        timestamp: now,
        action: 'edicion',
        summary: `Actualizado: ${changedFields.join(', ')}`,
      });
      if (page.changeLog.length > 80) {
        page.changeLog = page.changeLog.slice(-80);
      }
      await writeDatabase(db, { backupReason: 'edit' });
    }

    res.json({ page, updatedAt: db.meta.updatedAt });
  } catch (err) {
    next(err);
  }
});

// Reordenar páginas sin perder referencia a la foto original
app.put('/api/pages/reorder', async (req, res, next) => {
  try {
    const { orderedIds } = req.body || {};
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ error: 'Se requiere orderedIds como arreglo no vacío' });
    }

    const db = await readDatabase();
    const byId = new Map(db.pages.map((p) => [p.id, p]));
    const seen = new Set();
    const reordered = [];

    for (const id of orderedIds) {
      const page = byId.get(id);
      if (page && !seen.has(id)) {
        seen.add(id);
        reordered.push(page);
      }
    }
    for (const page of db.pages) {
      if (!seen.has(page.id)) {
        reordered.push(page);
      }
    }

    const now = new Date().toISOString();
    reordered.forEach((page, index) => {
      const newOrder = index + 1;
      if (page.order !== newOrder) {
        page.changeLog = Array.isArray(page.changeLog) ? page.changeLog : [];
        page.changeLog.push({
          timestamp: now,
          action: 'reorden',
          summary: `Orden actualizado: #${page.order} -> #${newOrder}`,
        });
        page.order = newOrder;
      }
    });

    db.pages = reordered;
    await writeDatabase(db, { forceBackup: true, backupReason: 'reorder' });

    res.json({ pages: db.pages, updatedAt: db.meta.updatedAt });
  } catch (err) {
    next(err);
  }
});

// Respaldo manual inmediato
app.post('/api/backup', async (_req, res, next) => {
  try {
    const filename = await createBackup({ force: true, reason: 'manual' });
    if (!filename) {
      return res.status(404).json({ error: 'Aún no existe data/marcela.json para respaldar' });
    }
    res.json({ ok: true, filename: `data/backups/${filename}` });
  } catch (err) {
    next(err);
  }
});

// Exportar manuscrito limpio (.md o .txt) respetando orden actual
app.get('/api/export/manuscript', async (req, res, next) => {
  try {
    const format = req.query.format === 'txt' ? 'txt' : 'md';
    const onlyApproved = req.query.onlyApproved === 'true';
    const includeMarkers = req.query.markers === 'true';

    const db = await readDatabase();
    const title = db.meta?.bookTitle || 'Marcela';
    const author = db.meta?.author || 'Noelle';
    const pages = onlyApproved ? db.pages.filter((p) => p.status === 'aprobada') : db.pages;

    let content = '';
    if (format === 'md') {
      const header = `# ${title}\n\n*Por ${author}*\n\n---\n\n`;
      const body = pages
        .map((p) => {
          const text = (p.printedText || '').trim();
          if (!text) return '';
          if (includeMarkers) {
            const pageLabel = p.printedPageNumber ? ` · Pág. impresa ${p.printedPageNumber}` : '';
            return `<!-- Orden #${p.order} | ${p.sourcePhoto} (${p.side})${pageLabel} -->\n\n${text}`;
          }
          return text;
        })
        .filter(Boolean)
        .join('\n\n---\n\n');
      content = header + body + '\n';
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="marcela-manuscrito.md"');
    } else {
      const header = `${title.toUpperCase()}\nPor ${author}\n${'='.repeat(40)}\n\n`;
      const body = pages
        .map((p) => {
          const text = (p.printedText || '').trim();
          if (!text) return '';
          if (includeMarkers) {
            const pageLabel = p.printedPageNumber ? ` | Pág. impresa ${p.printedPageNumber}` : '';
            return `[Orden #${p.order} | ${p.sourcePhoto} (${p.side})${pageLabel}]\n\n${text}`;
          }
          return text;
        })
        .filter(Boolean)
        .join('\n\n\n');
      content = header + body + '\n';
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="marcela-manuscrito.txt"');
    }

    res.send(content);
  } catch (err) {
    next(err);
  }
});

// Exportar resumen separado de páginas con notas a mano y notas editoriales
app.get('/api/export/notes', async (_req, res, next) => {
  try {
    const db = await readDatabase();
    const title = db.meta?.bookTitle || 'Marcela';
    const author = db.meta?.author || 'Noelle';
    const relevant = db.pages.filter(
      (p) =>
        p.hasHandwrittenNotes ||
        (p.handwrittenNotes && p.handwrittenNotes.length > 0) ||
        (p.editorialNotes || '').trim() !== ''
    );

    const lines = [
      `# Notas a mano y comentarios editoriales — "${title}" (${author})`,
      '',
      `- Generado: ${new Date().toLocaleString('es-CL')}`,
      `- Páginas totales procesadas: ${db.pages.length}`,
      `- Páginas con notas a mano o comentarios editoriales: ${relevant.length}`,
      '',
      '---',
      '',
    ];

    if (relevant.length === 0) {
      lines.push('No se registraron páginas con notas a mano ni notas editoriales por el momento.');
    } else {
      for (const p of relevant) {
        const sideEs = p.side === 'left' ? 'Izquierda' : 'Derecha';
        const folio = p.printedPageNumber ? ` · Pág. impresa: ${p.printedPageNumber}` : '';
        lines.push(`## Orden #${p.order} — ${p.sourcePhoto} (${sideEs})${folio}`);
        lines.push(`- **ID:** \`${p.id}\``);
        lines.push(`- **Estado:** ${p.status}`);
        lines.push(`- **Recorte:** \`${p.croppedPhoto}\``);
        lines.push('');

        if (p.hasHandwrittenNotes) {
          lines.push('### Notas manuscritas detectadas');
          if (p.handwrittenNotes && p.handwrittenNotes.length > 0) {
            p.handwrittenNotes.forEach((n, idx) => {
              lines.push(`${idx + 1}. **${n.location}** *(confianza: ${n.confidence})*`);
              const indented = String(n.text || '')
                .split('\n')
                .map((l) => `   > ${l}`)
                .join('\n');
              lines.push(indented);
            });
          } else {
            lines.push('- *(Marcada manualmente con notas a mano, sin transcripción específica)*');
          }
          lines.push('');
        }

        if ((p.editorialNotes || '').trim() !== '') {
          lines.push('### Notas editoriales');
          lines.push(p.editorialNotes.trim());
          lines.push('');
        }

        const snippet = (p.printedText || '').trim().split('\n').slice(0, 4).join(' / ');
        if (snippet) {
          lines.push(`> *Inicio del texto impreso:* ${snippet}`);
          lines.push('');
        }

        lines.push('---', '');
      }
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="marcela-notas-y-edicion.md"');
    res.send(lines.join('\n'));
  } catch (err) {
    next(err);
  }
});

// Servir frontend compilado si existe app/dist/
if (await fileExists(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/photos/')) {
      return next();
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(500).json({ error: err.message || 'Error interno del servidor' });
});

const port = Number.parseInt(process.env.PORT || '3001', 10);
app.listen(port, '127.0.0.1', () => {
  console.log(`Servidor local "Marcela" activo en http://127.0.0.1:${port}`);
});
