import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Download,
  PenTool,
  RefreshCw,
  Cloud,
  HardDrive,
  Save,
  FileJson,
  X,
} from 'lucide-react';
import { fetchBook, reorderPagesApi, savePagePatch } from './lib/api.js';
import {
  downloadHandwrittenReportMd,
  downloadJsonBackup,
  downloadManuscriptMd,
  downloadManuscriptTxt,
} from './lib/export.js';
import Sidebar from './components/Sidebar.jsx';
import ImageViewer from './components/ImageViewer.jsx';
import PageEditor from './components/PageEditor.jsx';

export default function App() {
  const [meta, setMeta] = useState({ bookTitle: 'Marcela', author: 'Noelle' });
  const [pages, setPages] = useState([]);
  const [stats, setStats] = useState({ totalRawPhotos: 0, processedPages: 0 });
  const [storageMode, setStorageMode] = useState('github'); // 'github' | 'local_server' | 'browser'
  const [repoName, setRepoName] = useState('jfcosm/marcela-libro');
  const [showBrowserBanner, setShowBrowserBanner] = useState(true);

  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Filtros
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'handwritten'
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Estado de autoguardado
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'dirty' | 'saving' | 'error'
  const [saveError, setSaveError] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(null);

  const pendingPatchRef = useRef(null); // { pageId, payload }
  const saveTimerRef = useRef(null);
  const pagesRef = useRef(pages);
  const metaRef = useRef(meta);
  const storageModeRef = useRef(storageMode);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    metaRef.current = meta;
  }, [meta]);

  useEffect(() => {
    storageModeRef.current = storageMode;
  }, [storageMode]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const data = await fetchBook();
      setMeta(data.meta || { bookTitle: 'Marcela', author: 'Noelle' });
      setPages(data.pages || []);
      setStats(data.stats || {});
      setStorageMode(data.storageMode || 'browser');
      if (data.repo) setRepoName(data.repo);
      if (data.meta?.updatedAt) setLastSavedAt(data.meta.updatedAt);
      setSelectedId((prev) => {
        if (prev && data.pages.some((p) => p.id === prev)) return prev;
        return data.pages[0]?.id ?? null;
      });
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const pending = pendingPatchRef.current;
    if (!pending) return;
    pendingPatchRef.current = null;

    setSaveState('saving');
    setSaveError(null);
    try {
      const { page: savedPage, updatedAt } = await savePagePatch(
        pending.pageId,
        pending.payload,
        {
          storageMode: storageModeRef.current,
          allPages: pagesRef.current,
          meta: metaRef.current,
        }
      );
      if (savedPage) {
        setPages((prev) =>
          prev.map((p) =>
            p.id === savedPage.id ? { ...p, changeLog: savedPage.changeLog } : p
          )
        );
      }
      setLastSavedAt(updatedAt || new Date().toISOString());
      setSaveState(pendingPatchRef.current ? 'dirty' : 'saved');
    } catch (err) {
      // Restaurar el patch pendiente para poder reintentar
      pendingPatchRef.current = pending;
      setSaveState('error');
      setSaveError(err.message);
    }
  }, []);

  // Atajo Cmd/Ctrl+S para guardar de inmediato
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        flushPendingSave();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flushPendingSave]);

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pages.filter((p) => {
      if (filterMode === 'handwritten' && !p.hasHandwrittenNotes) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        const haystack = [
          p.printedText || '',
          p.editorialNotes || '',
          p.sourcePhoto || '',
          p.printedPageNumber || '',
          ...(p.handwrittenNotes || []).map((n) => `${n.location} ${n.text}`),
        ]
          .join('\n')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [pages, filterMode, statusFilter, searchQuery]);

  const selectedPage = useMemo(
    () => pages.find((p) => p.id === selectedId) || null,
    [pages, selectedId]
  );

  const selectedIndexInFiltered = useMemo(
    () => filteredPages.findIndex((p) => p.id === selectedId),
    [filteredPages, selectedId]
  );

  async function handleSelectPage(nextId) {
    if (nextId === selectedId) return;
    await flushPendingSave();
    setSelectedId(nextId);
  }

  function handlePageChange(patch) {
    if (!selectedId) return;
    setPages((prev) =>
      prev.map((p) => (p.id === selectedId ? { ...p, ...patch } : p))
    );

    const existing =
      pendingPatchRef.current && pendingPatchRef.current.pageId === selectedId
        ? pendingPatchRef.current.payload
        : {};
    pendingPatchRef.current = {
      pageId: selectedId,
      payload: { ...existing, ...patch },
    };

    setSaveState('dirty');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    // Debounce más amplio en modo GitHub para agrupar ediciones en un solo commit
    const delayMs = storageModeRef.current === 'github' ? 1800 : 650;
    saveTimerRef.current = setTimeout(() => {
      flushPendingSave();
    }, delayMs);
  }

  async function handleReorderByIds(orderedIds) {
    await flushPendingSave();
    const byId = new Map(pagesRef.current.map((p) => [p.id, p]));
    const optimistic = orderedIds
      .map((id, i) => {
        const p = byId.get(id);
        return p ? { ...p, order: i + 1 } : null;
      })
      .filter(Boolean);
    setPages(optimistic);

    setSaveState('saving');
    setSaveError(null);
    try {
      const { pages: serverPages, updatedAt } = await reorderPagesApi(orderedIds, {
        storageMode: storageModeRef.current,
        allPages: pagesRef.current,
        meta: metaRef.current,
      });
      setPages(serverPages);
      setLastSavedAt(updatedAt);
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setSaveError(err.message);
      await loadData();
    }
  }

  const summary = useMemo(() => {
    const handwritten = pages.filter((p) => p.hasHandwrittenNotes).length;
    const approved = pages.filter((p) => p.status === 'aprobada').length;
    const processedSheets = new Set(pages.map((p) => p.sourcePhoto)).size;
    return { handwritten, approved, processedSheets };
  }, [pages]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#FAF8F5] text-stone-900">
      {/* Barra superior */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-stone-200 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-900 text-amber-400 shadow-xs">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-base font-bold tracking-tight text-stone-900">
                {meta.bookTitle || 'Marcela'}
              </h1>
              <span className="text-xs font-medium text-stone-500">
                de {meta.author || 'Noelle'}
              </span>
              {storageMode === 'github' ? (
                <span
                  title={`Guardado en la nube directo en ${repoName} (data/marcela.json)`}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800"
                >
                  <Cloud className="h-3 w-3" />
                  GitHub
                </span>
              ) : storageMode === 'browser' ? (
                <span
                  title="Los cambios se guardan en este navegador. Configura GITHUB_TOKEN en Vercel para sincronizar con GitHub."
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                >
                  <HardDrive className="h-3 w-3" />
                  Navegador
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-stone-500">
              {pages.length} páginas ({summary.processedSheets}/{stats.totalRawPhotos || summary.processedSheets} hojas) ·{' '}
              <span className="font-semibold text-amber-800">
                {summary.handwritten} con notas a mano
              </span>{' '}
              · {summary.approved} aprobadas
            </p>
          </div>
        </div>

        {/* Estado de guardado y exportación */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Indicador de guardado */}
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              saveState === 'saved'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : saveState === 'saving'
                  ? 'border-sky-200 bg-sky-50 text-sky-800'
                  : saveState === 'dirty'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {saveState === 'saved' && <CheckCircle2 className="h-3.5 w-3.5" />}
            {saveState === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {saveState === 'dirty' && <span className="h-2 w-2 rounded-full bg-amber-500" />}
            {saveState === 'error' && <AlertCircle className="h-3.5 w-3.5" />}
            <span>
              {saveState === 'saved' &&
                (storageMode === 'github' ? 'Guardado en GitHub' : 'Guardado')}
              {saveState === 'saving' &&
                (storageMode === 'github' ? 'Guardando en GitHub…' : 'Guardando…')}
              {saveState === 'dirty' && 'Sin guardar…'}
              {saveState === 'error' && (saveError || 'Error al guardar')}
            </span>
            {saveState === 'saved' && lastSavedAt && (
              <span className="hidden text-[10px] text-emerald-700/80 xl:inline">
                {new Date(lastSavedAt).toLocaleTimeString('es-CL', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
          </div>

          {(saveState === 'dirty' || saveState === 'error') && (
            <button
              type="button"
              onClick={flushPendingSave}
              className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800"
            >
              <Save className="h-3.5 w-3.5" />
              Guardar ahora
            </button>
          )}

          <button
            type="button"
            onClick={loadData}
            title="Recargar datos más recientes"
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recargar
          </button>

          <div className="mx-0.5 h-5 w-px bg-stone-200" />

          <button
            type="button"
            onClick={() => downloadManuscriptMd(meta, pages)}
            disabled={pages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Manuscrito .md
          </button>
          <button
            type="button"
            onClick={() => downloadManuscriptTxt(meta, pages)}
            disabled={pages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            .txt
          </button>
          <button
            type="button"
            onClick={() => downloadJsonBackup(meta, pages)}
            disabled={pages.length === 0}
            title="Descargar copia de seguridad completa marcela.json"
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => downloadHandwrittenReportMd(meta, pages)}
            disabled={pages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-700/20 bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40"
          >
            <PenTool className="h-3.5 w-3.5" />
            Exportar notas a mano
          </button>
        </div>
      </header>

      {/* Aviso discreto cuando aún no se configura GITHUB_TOKEN en Vercel */}
      {!loading && !loadError && storageMode === 'browser' && showBrowserBanner && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/90 px-4 py-1.5 text-xs text-amber-950">
          <p>
            <strong>Guardado temporal en este navegador:</strong> para que cada edición se guarde
            directamente en <code className="rounded bg-amber-100 px-1 font-mono">data/marcela.json</code> de
            tu repo en GitHub (y se sincronice entre dispositivos), agrega la variable{' '}
            <code className="rounded bg-amber-100 px-1 font-mono">GITHUB_TOKEN</code> en Vercel →
            Settings → Environment Variables.
          </p>
          <button
            type="button"
            onClick={() => setShowBrowserBanner(false)}
            aria-label="Cerrar aviso"
            className="rounded p-0.5 text-amber-800 hover:bg-amber-200/60"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Contenido principal */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-stone-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Cargando páginas de Marcela…
        </div>
      ) : loadError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <AlertCircle className="h-8 w-8 text-rose-600" />
          <p className="text-sm font-medium text-stone-800">{loadError}</p>
          <button
            type="button"
            onClick={loadData}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800"
          >
            Reintentar
          </button>
        </div>
      ) : pages.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
          <BookOpen className="h-10 w-10 text-stone-400" />
          <h2 className="text-base font-semibold text-stone-800">
            Aún no hay páginas cargadas
          </h2>
          <p className="max-w-md text-sm text-stone-500">
            Verifica que <code className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-xs">data/marcela.json</code> exista en el repositorio.
          </p>
        </div>
      ) : (
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar
            allPages={pages}
            filteredPages={filteredPages}
            selectedId={selectedId}
            onSelect={handleSelectPage}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onlyHandwritten={filterMode === 'handwritten'}
            onToggleHandwritten={(val) =>
              setFilterMode(val ? 'handwritten' : 'all')
            }
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            onReorder={handleReorderByIds}
          />

          {selectedPage ? (
            <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-2 overflow-hidden md:grid-cols-2 md:grid-rows-1">
              <ImageViewer page={selectedPage} />
              <PageEditor
                page={selectedPage}
                onChange={handlePageChange}
                hasPrev={selectedIndexInFiltered > 0}
                hasNext={
                  selectedIndexInFiltered !== -1 &&
                  selectedIndexInFiltered < filteredPages.length - 1
                }
                onPrev={() => {
                  if (selectedIndexInFiltered > 0) {
                    handleSelectPage(filteredPages[selectedIndexInFiltered - 1].id);
                  }
                }}
                onNext={() => {
                  if (
                    selectedIndexInFiltered !== -1 &&
                    selectedIndexInFiltered < filteredPages.length - 1
                  ) {
                    handleSelectPage(filteredPages[selectedIndexInFiltered + 1].id);
                  }
                }}
              />
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-stone-500">
              Selecciona una página de la lista lateral.
            </div>
          )}
        </main>
      )}
    </div>
  );
}
