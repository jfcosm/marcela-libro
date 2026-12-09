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

export async function fetchBook() {
  const res = await fetch('/api/book');
  if (!res.ok) throw new Error('No se pudo cargar data/marcela.json');
  return res.json();
}

export async function savePagePatch(pageId, payload) {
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

export async function reorderPagesApi(orderedIds) {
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
