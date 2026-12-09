const VALID_STATUSES = new Set(['pendiente', 'revisada', 'con_dudas', 'aprobada']);

export function getGitHubConfig() {
  const token = process.env.GITHUB_TOKEN || '';
  const owner = process.env.GITHUB_OWNER || 'jfcosm';
  const repo = process.env.GITHUB_REPO || 'marcela-libro';
  const branch = process.env.GITHUB_BRANCH || 'main';
  const dataPath = process.env.GITHUB_DATA_PATH || 'data/marcela.json';
  return { token, owner, repo, branch, dataPath };
}

function ghHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'marcela-libro-editorial-app',
  };
}

export async function fetchBookFromGitHub() {
  const { token, owner, repo, branch, dataPath } = getGitHubConfig();
  if (!token) {
    throw new Error('GITHUB_TOKEN no está configurado');
  }

  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${dataPath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: ghHeaders(token),
    cache: 'no-store',
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub GET falló (${res.status}): ${errText.slice(0, 200)}`);
  }

  const payload = await res.json();
  let rawJson = '';

  if (payload.content && payload.encoding === 'base64') {
    rawJson = Buffer.from(payload.content.replace(/\n/g, ''), 'base64').toString('utf8');
  } else if (payload.sha) {
    // Fallback para archivos > 1 MB usando Git Blobs API
    const blobUrl = `https://api.github.com/repos/${owner}/${repo}/git/blobs/${payload.sha}`;
    const blobRes = await fetch(blobUrl, {
      headers: ghHeaders(token),
      cache: 'no-store',
    });
    if (!blobRes.ok) {
      throw new Error(`GitHub Blob GET falló (${blobRes.status})`);
    }
    const blobData = await blobRes.json();
    rawJson = Buffer.from((blobData.content || '').replace(/\n/g, ''), 'base64').toString('utf8');
  } else {
    throw new Error('Respuesta inesperada de GitHub Contents API');
  }

  const db = JSON.parse(rawJson);
  if (!Array.isArray(db.pages)) db.pages = [];
  db.pages.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (!db.meta) {
    db.meta = { bookTitle: 'Marcela', author: 'Noelle' };
  }

  return { db, sha: payload.sha };
}

export async function commitBookToGitHub(db, sha, commitMessage) {
  const { token, owner, repo, branch, dataPath } = getGitHubConfig();
  if (!token) {
    throw new Error('GITHUB_TOKEN no está configurado');
  }

  db.meta = {
    bookTitle: 'Marcela',
    author: 'Noelle',
    ...(db.meta || {}),
    updatedAt: new Date().toISOString(),
  };
  db.pages.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const contentBase64 = Buffer.from(JSON.stringify(db, null, 2) + '\n', 'utf8').toString('base64');
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${dataPath}`;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      ...ghHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `${commitMessage} [skip ci]`,
      content: contentBase64,
      sha,
      branch,
    }),
  });

  if (res.status === 409) {
    const conflictErr = new Error('Conflicto de versión en GitHub (SHA desactualizado)');
    conflictErr.status = 409;
    throw conflictErr;
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub PUT falló (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = await res.json();
  return {
    sha: data.content?.sha || sha,
    updatedAt: db.meta.updatedAt,
  };
}

export function buildStats(pages) {
  const uniquePhotos = new Set(pages.map((p) => p.sourcePhoto).filter(Boolean)).size;
  return {
    totalRawPhotos: uniquePhotos,
    expectedTotalPages: pages.length,
    processedPages: pages.length,
    pagesWithNotes: pages.filter((p) => p.hasHandwrittenNotes).length,
    approvedPages: pages.filter((p) => p.status === 'aprobada').length,
  };
}

export function applyPagePatch(db, pageId, body = {}) {
  const page = db.pages.find((p) => p.id === pageId);
  if (!page) {
    const err = new Error(`Página "${pageId}" no encontrada`);
    err.status = 404;
    throw err;
  }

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
    changedFields.push(
      body.hasHandwrittenNotes ? 'marcada con notas a mano' : 'desmarcada sin notas a mano'
    );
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
    page.changeLog = Array.isArray(page.changeLog) ? page.changeLog : [];
    page.changeLog.push({
      timestamp: new Date().toISOString(),
      action: 'edicion_web',
      summary: `Actualizado: ${changedFields.join(', ')}`,
    });
    if (page.changeLog.length > 80) {
      page.changeLog = page.changeLog.slice(-80);
    }
  }

  return { page, changedFields };
}

export function applyReorder(db, orderedIds) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    const err = new Error('Se requiere orderedIds como arreglo no vacío');
    err.status = 400;
    throw err;
  }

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
        action: 'reorden_web',
        summary: `Orden actualizado: #${page.order} -> #${newOrder}`,
      });
      page.order = newOrder;
    }
  });

  db.pages = reordered;
  return db.pages;
}
