import { buildStats, fetchBookFromGitHub, getGitHubConfig } from './_github.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const { token, owner, repo } = getGitHubConfig();
  if (!token) {
    return res.status(200).json({
      storageMode: 'browser',
      githubConfigured: false,
      fallbackUrl: '/data/marcela.json',
      repo: `${owner}/${repo}`,
    });
  }

  try {
    const { db } = await fetchBookFromGitHub();
    return res.status(200).json({
      meta: db.meta,
      pages: db.pages,
      stats: buildStats(db.pages),
      storageMode: 'github',
      githubConfigured: true,
      repo: `${owner}/${repo}`,
    });
  } catch (err) {
    console.error('Vercel /api/book error:', err);
    return res.status(500).json({
      error: err.message || 'No se pudo leer data/marcela.json desde GitHub.',
    });
  }
}
