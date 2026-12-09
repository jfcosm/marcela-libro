import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Maximize2,
  BookOpen,
  FileImage,
  Hand,
} from 'lucide-react';

export default function ImageViewer({ page }) {
  const [viewMode, setViewMode] = useState('cropped'); // 'cropped' | 'full'
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const viewportRef = useRef(null);

  // Reset zoom/pan/rotation when switching pages or image mode
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
  }, [page?.id, viewMode]);

  const clampZoom = (val) => Math.min(4.5, Math.max(0.5, Number(val.toFixed(2))));

  const handleZoomIn = () => setZoom((z) => clampZoom(z + 0.25));
  const handleZoomOut = () => setZoom((z) => clampZoom(z - 0.25));
  const handleReset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
  }, []);

  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.16 : -0.16;
    setZoom((z) => {
      const next = clampZoom(z + delta);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const handleDoubleClick = () => {
    if (zoom > 1.1) {
      handleReset();
    } else {
      setZoom(2);
    }
  };

  if (!page) {
    return (
      <section className="flex flex-1 items-center justify-center bg-[#26231f] text-[#c7bfb2]">
        <p className="text-sm">Selecciona una página para inspeccionar su imagen.</p>
      </section>
    );
  }

  const imageSrc =
    viewMode === 'full'
      ? `/${page.fullPhoto || `photos/full/${page.sourcePhoto.replace(/\.[^.]+$/, '.jpg')}`}`
      : `/${page.croppedPhoto}`;

  const sideLabel = page.side === 'left' ? 'Página izquierda' : 'Página derecha';

  return (
    <section
      aria-label="Visor de imagen de la página"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#221f1c] text-[#f5f0e6]"
    >
      {/* Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a352f] bg-[#2b2723] px-3 py-2">
        {/* Cropped vs Full sheet switch */}
        <div
          role="group"
          aria-label="Modo de vista de imagen"
          className="inline-flex rounded-lg bg-[#1d1a17] p-0.5 border border-[#3f3933]"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'cropped'}
            onClick={() => setViewMode('cropped')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'cropped'
                ? 'bg-[#f5f0e6] text-[#1f1c18] shadow-xs'
                : 'text-[#c9c1b4] hover:text-white'
            }`}
          >
            <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
            Página recortada
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'full'}
            onClick={() => setViewMode('full')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'full'
                ? 'bg-[#f5f0e6] text-[#1f1c18] shadow-xs'
                : 'text-[#c9c1b4] hover:text-white'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Hoja completa
          </button>
        </div>

        {/* Zoom & Rotation controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Alejar imagen"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#443e37] bg-[#332e29] text-[#ebe5da] hover:bg-[#413b34]"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span
            aria-label="Nivel de zoom actual"
            className="min-w-[3.2rem] text-center text-xs font-mono text-[#dfd8ca]"
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Acercar imagen"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#443e37] bg-[#332e29] text-[#ebe5da] hover:bg-[#413b34]"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div className="mx-1 h-4 w-px bg-[#443e37]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
            aria-label="Rotar 90 grados a la izquierda"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#443e37] bg-[#332e29] text-[#ebe5da] hover:bg-[#413b34]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="Rotar 90 grados a la derecha"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#443e37] bg-[#332e29] text-[#ebe5da] hover:bg-[#413b34]"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Ajustar imagen a la vista"
            className="ml-1 inline-flex h-7 items-center gap-1 rounded-md border border-[#443e37] bg-[#332e29] px-2 text-xs text-[#ebe5da] hover:bg-[#413b34]"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            Ajustar
          </button>
        </div>
      </div>

      {/* Interactive Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <img
          src={imageSrc}
          alt={`${sideLabel} de ${page.sourcePhoto}${
            viewMode === 'full' ? ' (hoja completa)' : ' (recortada)'
          }`}
          draggable={false}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotate(${rotation}deg)`,
            transition: isDragging ? 'none' : 'transform 120ms ease-out',
          }}
          className="max-h-[calc(100%-1.5rem)] max-w-[calc(100%-1.5rem)] rounded shadow-2xl object-contain"
        />

        {/* Subtle interaction hint */}
        <div className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-[#e5dfd5] backdrop-blur-xs">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Rueda para zoom · Arrastra para mover · Doble clic para 200%
        </div>
      </div>

      {/* Footer Metadata Bar */}
      <div className="flex items-center justify-between border-t border-[#3a352f] bg-[#2b2723] px-3 py-1.5 text-xs text-[#bfb7aa]">
        <span>
          Original: <strong className="font-mono text-[#efe9de]">{page.sourcePhoto}</strong> ·{' '}
          {sideLabel}
        </span>
        <span className="font-mono text-[11px] text-[#a39b8e]">
          {viewMode === 'full' ? page.fullPhoto : page.croppedPhoto}
        </span>
      </div>
    </section>
  );
}
