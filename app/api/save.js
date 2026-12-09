import {
  applyPagePatch,
  applyReorder,
  commitBookToGitHub,
  fetchBookFromGitHub,
  getGitHubConfig,
} from './_github.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const { token } = getGitHubConfig();
  if (!token) {
    return res.status(503).json({
      error: 'GITHUB_TOKEN no está configurado en las variables de entorno de Vercel.',
      code: 'GITHUB_NOT_CONFIGURED',
    });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const { action } = body;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { db, sha } = await fetchBookFromGitHub();

      if (action === 'patch_page') {
        const { pageId, patch } = body;
        const { page, changedFields } = applyPagePatch(db, pageId, patch);
        if (changedFields.length === 0) {
          return res.status(200).json({
            page,
            updatedAt: db.meta?.updatedAt || new Date().toISOString(),
            storageMode: 'github',
          });
        }
        const commitMsg = `editorial: pág. #${page.order} (${page.id}) — ${changedFields.join(', ')}`;
        const { updatedAt } = await commitBookToGitHub(db, sha, commitMsg);
        return res.status(200).json({
          page,
          updatedAt,
          storageMode: 'github',
        });
      }

      if (action === 'reorder') {
        const pages = applyReorder(db, body.orderedIds);
        const { updatedAt } = await commitBookToGitHub(db, sha, 'editorial: reordena páginas del libro');
        return res.status(200).json({
          pages,
          updatedAt,
          storageMode: 'github',
        });
      }

      if (action === 'replace_all') {
        if (!Array.isArray(body.pages) || body.pages.length === 0) {
          return res.status(400).json({ error: 'Se requiere un arreglo válido de páginas.' });
        }
        db.pages = body.pages;
        if (body.meta && typeof body.meta === 'object') {
          db.meta = { ...db.meta, ...body.meta };
        }
        const { updatedAt } = await commitBookToGitHub(
          db,
          sha,
          'editorial: sincroniza cambios locales a GitHub'
        );
        return res.status(200).json({
          pages: db.pages,
          updatedAt,
          storageMode: 'github',
        });
      }

      return res.status(400).json({ error: `Acción desconocida: "${action}"` });
    } catch (err) {
      if (err.status === 409 && attempt < 2) {
        continue;
      }
      console.error('Vercel /api/save error:', err);
      return res.status(err.status || 500).json({
        error: err.message || 'Error guardando en GitHub.',
      });
    }
  }
}
