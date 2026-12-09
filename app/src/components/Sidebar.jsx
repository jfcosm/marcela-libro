import { useState } from 'react';
import {
  Search,
  X,
  PenTool,
  ArrowUp,
  ArrowDown,
  GripVertical,
  CheckCircle2,
  Clock,
  AlertCircle,
  Eye,
} from 'lucide-react';

export const STATUS_META = {
  pendiente: {
    label: 'Pendiente',
    badgeClass: 'bg-stone-100 text-stone-700 ring-stone-300',
    dotClass: 'bg-stone-400',
    Icon: Clock,
  },
  revisada: {
    label: 'Revisada',
    badgeClass: 'bg-sky-50 text-sky-800 ring-sky-300',
    dotClass: 'bg-sky-500',
    Icon: Eye,
  },
  con_dudas: {
    label: 'Con dudas',
    badgeClass: 'bg-rose-50 text-rose-800 ring-rose-300',
    dotClass: 'bg-rose-500',
    Icon: AlertCircle,
  },
  aprobada: {
    label: 'Aprobada',
    badgeClass: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
    dotClass: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
};

export default function Sidebar({
  allPages,
  filteredPages,
  selectedId,
  onSelect,
  searchQuery,
  onSearchChange,
  onlyHandwritten,
  onToggleHandwritten,
  statusFilter,
  onStatusFilterChange,
  onReorder,
}) {
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);

  const isFiltered =
    searchQuery.trim() !== '' || onlyHandwritten || statusFilter !== 'all';

  const notesCount = allPages.filter((p) => p.hasHandwrittenNotes).length;

  const moveByDelta = (pageId, delta) => {
    const idx = allPages.findIndex((p) => p.id === pageId);
    if (idx === -1) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= allPages.length) return;

    const nextIds = allPages.map((p) => p.id);
    const [moved] = nextIds.splice(idx, 1);
    nextIds.splice(targetIdx, 0, moved);
    onReorder(nextIds);
  };

  const handleDrop = (targetId) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const nextIds = allPages.map((p) => p.id);
    const fromIdx = nextIds.indexOf(draggedId);
    const toIdx = nextIds.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = nextIds.splice(fromIdx, 1);
      nextIds.splice(toIdx, 0, moved);
      onReorder(nextIds);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <aside
      aria-label="Índice y filtros de páginas"
      className="flex h-full min-h-0 w-64 shrink-0 flex-col border-r border-stone-200 bg-stone-50 xl:w-72"
    >
      {/* Buscador y filtros */}
      <search className="space-y-2.5 border-b border-stone-200 bg-white p-3">
        <div>
          <label htmlFor="page-search" className="sr-only">
            Buscar en el texto del libro, notas a mano o archivo
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              id="page-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar texto, nota o foto..."
              autoCorrect="off"
              spellCheck={false}
              className="w-full rounded-lg border border-stone-300 bg-stone-50 py-1.5 pr-8 pl-8 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Filtros principales: Todas vs Solo con notas a mano */}
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Filtro por notas a mano">
          <button
            type="button"
            aria-pressed={!onlyHandwritten}
            onClick={() => onToggleHandwritten(false)}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              !onlyHandwritten
                ? 'bg-stone-900 text-white shadow-xs'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            Todas ({allPages.length})
          </button>
          <button
            type="button"
            aria-pressed={onlyHandwritten}
            onClick={() => onToggleHandwritten(true)}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
              onlyHandwritten
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-amber-50 text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100'
            }`}
          >
            <PenTool className="h-3 w-3 shrink-0" aria-hidden="true" />
            A mano ({notesCount})
          </button>
        </div>

        {/* Filtro por estado */}
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por estado">
          <button
            type="button"
            aria-pressed={statusFilter === 'all'}
            onClick={() => onStatusFilterChange('all')}
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
              statusFilter === 'all'
                ? 'bg-stone-800 text-white'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
            }`}
          >
            Todos
          </button>
          {Object.entries(STATUS_META).map(([key, meta]) => (
            <button
              key={key}
              type="button"
              aria-pressed={statusFilter === key}
              onClick={() => onStatusFilterChange(key)}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                statusFilter === key
                  ? 'bg-stone-800 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
              {meta.label}
            </button>
          ))}
        </div>
      </search>

      {/* Cabecera de lista */}
      <div className="flex items-center justify-between border-b border-stone-200 px-3 py-1.5 text-[11px] text-stone-500">
        <span>
          Mostrando <strong className="text-stone-800">{filteredPages.length}</strong> de{' '}
          {allPages.length}
        </span>
        <span title="Arrastra o usa las flechas para reordenar">
          {isFiltered ? 'Reordenar disponible sin filtros' : 'Arrastra o usa ↑↓'}
        </span>
      </div>

      {/* Lista de páginas */}
      <div className="flex-1 overflow-y-auto p-2">
        {filteredPages.length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-white p-4 text-center text-xs text-stone-500">
            No hay páginas que coincidan con los filtros actuales.
          </div>
        ) : (
          <ol className="space-y-1.5">
            {filteredPages.map((page) => {
              const isSelected = page.id === selectedId;
              const statusInfo = STATUS_META[page.status] || STATUS_META.pendiente;
              const StatusIcon = statusInfo.Icon;
              const firstLine =
                (page.printedText || '')
                  .split('\n')
                  .map((l) => l.trim())
                  .find(Boolean) || '(Página en blanco)';
              const globalIdx = allPages.findIndex((p) => p.id === page.id);

              return (
                <li
                  key={page.id}
                  draggable={!isFiltered}
                  onDragStart={() => setDraggedId(page.id)}
                  onDragOver={(e) => {
                    if (isFiltered) return;
                    e.preventDefault();
                    if (dragOverId !== page.id) setDragOverId(page.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === page.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(page.id);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  className={`group relative rounded-xl border transition ${
                    dragOverId === page.id && draggedId !== page.id
                      ? 'border-amber-500 bg-amber-50/70'
                      : isSelected
                        ? 'border-amber-600 bg-white shadow-sm ring-1 ring-amber-600/20'
                        : 'border-stone-200 bg-white/80 hover:border-stone-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-stretch">
                    {/* Handle visual para arrastrar */}
                    {!isFiltered && (
                      <div
                        className="flex cursor-grab items-center pl-1.5 text-stone-300 group-hover:text-stone-500 select-none"
                        title="Arrastrar para reordenar"
                        aria-hidden="true"
                      >
                        <GripVertical className="h-4 w-4" />
                      </div>
                    )}

                    {/* Botón principal de selección */}
                    <button
                      type="button"
                      onClick={() => onSelect(page.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className="min-w-0 flex-1 px-2.5 py-2 text-left"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex h-5 min-w-6 items-center justify-center rounded bg-stone-900 px-1.5 font-mono text-[11px] font-semibold text-white">
                            #{page.order}
                          </span>
                          <span className="truncate font-mono text-[11px] text-stone-600">
                            {page.sourcePhoto.replace(/\.[^.]+$/, '')}
                          </span>
                          <span className="rounded bg-stone-100 px-1 py-0.5 text-[10px] font-medium text-stone-600">
                            {page.side === 'left' ? 'Izq' : 'Der'}
                          </span>
                        </div>

                        {page.printedPageNumber && (
                          <span className="shrink-0 font-mono text-[10px] text-stone-500">
                            p.{page.printedPageNumber}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 truncate text-xs text-stone-800">{firstLine}</p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ring-1 ${statusInfo.badgeClass}`}
                        >
                          <StatusIcon className="h-2.5 w-2.5" aria-hidden="true" />
                          {statusInfo.label}
                        </span>

                        {page.hasHandwrittenNotes && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 ring-1 ring-amber-300">
                            <PenTool className="h-2.5 w-2.5" aria-hidden="true" />
                            A mano
                            {page.handwrittenNotes?.length > 0
                              ? ` (${page.handwrittenNotes.length})`
                              : ''}
                          </span>
                        )}

                        {(page.editorialNotes || '').trim() !== '' && (
                          <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-800 ring-1 ring-indigo-200">
                            Nota ed.
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Botones subir / bajar accesibles por teclado */}
                    {!isFiltered && (
                      <div className="flex flex-col justify-center gap-0.5 border-l border-stone-100 px-1 py-1">
                        <button
                          type="button"
                          disabled={globalIdx <= 0}
                          onClick={() => moveByDelta(page.id, -1)}
                          aria-label={`Subir página #${page.order}`}
                          title="Subir en el orden"
                          className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-25"
                        >
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={globalIdx >= allPages.length - 1}
                          onClick={() => moveByDelta(page.id, 1)}
                          aria-label={`Bajar página #${page.order}`}
                          title="Bajar en el orden"
                          className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-25"
                        >
                          <ArrowDown className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </aside>
  );
}
