const LOCAL_STORAGE_KEY = 'marcela_libro_editorial_state_v1';

export const STATUS_OPTIONS = [
  {
    value: 'pendiente',
    label: 'Pendiente',
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
    dotClass: 'bg-stone-400',
  },
  {
    value: 'revisada',
    label: 'Revisada',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  {
    value: 'con_dudas',
    label: 'Con dudas',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  {
    value: 'aprobada',
    label: 'Aprobada',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
];

export const STATUS_MAP = Object.fromEntries(STATUS_OPTIONS.map((s) => [s.value, s]));

export const CONFIDENCE_MAP = {
  alta: { label: 'Confianza alta', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  media: { label: 'Confianza media', className: 'bg-amber-100 text-amber-900 border-amber-300' },
  baja: { label: 'Confianza baja', className: 'bg-rose-100 text-rose-800 border-rose-200' },
};

function computeStats(pages) {
  const uniquePhotos = new Set(pages.map((p) => p.sourcePhoto).filter(Boolean)).size;
  return {
    totalRawPhotos: uniquePhotos,
    expectedTotalPages: pages.length,
    processedPages: pages.length,
    pagesWithNotes: pages.filter((p) => p.hasHandwrittenNotes).length,
    approvedPages: pages.filter((p) => p.status === 'aprobada').length,
  };
}

function readBrowserDraft() {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeBrowserDraft(meta, pages) {
  try {
    const payload = {
      meta: {
        bookTitle: 'Marcela',
        author: 'Noelle',
        ...(meta || {}),
        updatedAt: new Date().toISOString(),
      },
      pages,
    };
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    return payload.meta.updatedAt;
  } catch {
    return new Date().toISOString();
  }
}

export function clearBrowserDraft() {
  try {
    window.localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function fetchStaticBookJson() {
  const res = await fetch('/data/marcela.json', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('No se pudo cargar /data/marcela.json');
  }
  const db = await res.json();
  const pages = (Array.isArray(db.pages) ? db.pages : []).sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  return {
    meta: db.meta || { bookTitle: 'Marcela', author: 'Noelle' },
    pages,
  };
}

/**
 * Carga el libro intentando primero la API en la nube / local (/api/book).
 * Si Vercel no tiene GITHUB_TOKEN configurado o solo sirve archivos estáticos,
 * carga automáticamente /data/marcela.json y persiste cambios en localStorage.
 */
export async function fetchBook() {
  try {
    const res = await fetch('/api/book', { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';

    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();

      // Modo Vercel con GitHub API activo
      if (data.storageMode === 'github' && Array.isArray(data.pages)) {
        return {
          meta: data.meta || { bookTitle: 'Marcela', author: 'Noelle' },
          pages: data.pages,
          stats: data.stats || computeStats(data.pages),
          storageMode: 'github',
          repo: data.repo || 'jfcosm/marcela-libro',
        };
      }

      // Modo servidor local Express (npm start)
      if (!data.storageMode && Array.isArray(data.pages)) {
        return {
          meta: data.meta || { bookTitle: 'Marcela', author: 'Noelle' },
          pages: data.pages,
          stats: data.stats || computeStats(data.pages),
          storageMode: 'local_server',
        };
      }
    }
  } catch {
    // Fallback al modo estático + navegador
  }

  // Modo web sin token de GitHub: cargar JSON estático + borrador del navegador si existe
  const staticBook = await fetchStaticBookJson();
  const browserDraft = readBrowserDraft();

  if (browserDraft) {
    return {
      meta: browserDraft.meta || staticBook.meta,
      pages: browserDraft.pages,
      stats: computeStats(browserDraft.pages),
      storageMode: 'browser',
      hasBrowserDraft: true,
    };
  }

  return {
    meta: staticBook.meta,
    pages: staticBook.pages,
    stats: computeStats(staticBook.pages),
    storageMode: 'browser',
    hasBrowserDraft: false,
  };
}

export async function savePagePatch(pageId, payload, { storageMode, allPages, meta } = {}) {
  if (storageMode === 'github') {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'patch_page', pageId, patch: payload }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al guardar en GitHub');
    }
    return res.json();
  }

  if (storageMode === 'local_server') {
    const res = await fetch(`/api/pages/${encodeURIComponent(pageId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al guardar cambios');
    }
    return res.json();
  }

  // Modo navegador (localStorage)
  const now = new Date().toISOString();
  const nextPages = (allPages || []).map((p) => {
    if (p.id !== pageId) return p;
    const nextLog = Array.isArray(p.changeLog) ? [...p.changeLog] : [];
    nextLog.push({
      timestamp: now,
      action: 'edicion_navegador',
      summary: `Editado (${Object.keys(payload).join(', ')})`,
    });
    return { ...p, ...payload, changeLog: nextLog.slice(-80) };
  });
  const updatedAt = writeBrowserDraft(meta, nextPages);
  const updatedPage = nextPages.find((p) => p.id === pageId);
  return { page: updatedPage, updatedAt };
}

export async function reorderPagesApi(orderedIds, { storageMode, allPages, meta } = {}) {
  if (storageMode === 'github') {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reorder', orderedIds }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al reordenar en GitHub');
    }
    return res.json();
  }

  if (storageMode === 'local_server') {
    const res = await fetch('/api/pages/reorder', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al reordenar páginas');
    }
    return res.json();
  }

  // Modo navegador (localStorage)
  const byId = new Map((allPages || []).map((p) => [p.id, p]));
  const seen = new Set();
  const reordered = [];
  for (const id of orderedIds) {
    const p = byId.get(id);
    if (p && !seen.has(id)) {
      seen.add(id);
      reordered.push(p);
    }
  }
  for (const p of allPages || []) {
    if (!seen.has(p.id)) reordered.push(p);
  }
  const now = new Date().toISOString();
  const finalPages = reordered.map((p, idx) => {
    const nextOrder = idx + 1;
    if (p.order !== nextOrder) {
      const nextLog = Array.isArray(p.changeLog) ? [...p.changeLog] : [];
      nextLog.push({
        timestamp: now,
        action: 'reorden_navegador',
        summary: `Orden actualizado: #${p.order} -> #${nextOrder}`,
      });
      return { ...p, order: nextOrder, changeLog: nextLog.slice(-80) };
    }
    return { ...p, order: nextOrder };
  });
  const updatedAt = writeBrowserDraft(meta, finalPages);
  return { pages: finalPages, updatedAt };
}

export function getPhotoUrl(relPath) {
  if (!relPath) return '';
  return relPath.startsWith('/') ? relPath : `/${relPath}`;
}

export function getFallbackFullPhoto(page) {
  if (page.fullPhoto) return getPhotoUrl(page.fullPhoto);
  if (!page.sourcePhoto) return '';
  const stem = page.sourcePhoto.replace(/\.[^.]+$/, '');
  return `/photos/full/${stem}.jpg`;
}
