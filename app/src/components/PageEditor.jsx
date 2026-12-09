import { useEffect, useRef, useState } from 'react';
import {
  PenTool,
  Plus,
  Trash2,
  CopyPlus,
  ChevronLeft,
  ChevronRight,
  History,
  Type,
  MessageSquareText,
  CaseLower,
  CaseSensitive,
  Undo2,
  Check,
} from 'lucide-react';
import { CONFIDENCE_MAP, STATUS_MAP, STATUS_OPTIONS } from '../lib/api.js';
import {
  toLowerSpanish,
  toSentenceCaseSpanish,
  toVerseCaseSpanish,
} from '../lib/textCase.js';

export default function PageEditor({
  page,
  onChange,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
}) {
  const [fontMode, setFontMode] = useState('serif'); // 'serif' | 'mono'
  const [showHistory, setShowHistory] = useState(false);
  const [undoText, setUndoText] = useState(null);
  const textAreaRef = useRef(null);

  useEffect(() => {
    setUndoText(null);
  }, [page?.id]);

  if (!page) return null;

  function applyCaseTransform(transformFn) {
    const currentText = page.printedText ?? '';
    if (!currentText) return;

    const el = textAreaRef.current;
    const hasSelection =
      el &&
      typeof el.selectionStart === 'number' &&
      typeof el.selectionEnd === 'number' &&
      el.selectionStart !== el.selectionEnd;

    let nextText;
    let nextSelStart = null;
    let nextSelEnd = null;

    if (hasSelection) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = currentText.slice(start, end);
      const converted = transformFn(selected);
      nextText = currentText.slice(0, start) + converted + currentText.slice(end);
      nextSelStart = start;
      nextSelEnd = start + converted.length;
    } else {
      nextText = transformFn(currentText);
    }

    if (nextText === currentText) return;

    setUndoText(currentText);
    onChange({ printedText: nextText });

    if (hasSelection && el) {
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(nextSelStart, nextSelEnd);
      });
    }
  }

  function handleUndoCaseTransform() {
    if (undoText === null) return;
    onChange({ printedText: undoText });
    setUndoText(null);
  }

  const statusInfo = STATUS_MAP[page.status] || STATUS_MAP.pendiente;
  const notes = Array.isArray(page.handwrittenNotes) ? page.handwrittenNotes : [];
  const lineCount = page.printedText ? page.printedText.split('\n').length : 0;
  const wordCount = page.printedText
    ? page.printedText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  function updateHandwrittenNote(idx, field, value) {
    const nextNotes = notes.map((n, i) => (i === idx ? { ...n, [field]: value } : n));
    onChange({
      handwrittenNotes: nextNotes,
      hasHandwrittenNotes: nextNotes.length > 0 || page.hasHandwrittenNotes,
    });
  }

  function addHandwrittenNote() {
    const nextNotes = [
      ...notes,
      { location: 'margen', text: '', confidence: 'media' },
    ];
    onChange({
      hasHandwrittenNotes: true,
      handwrittenNotes: nextNotes,
    });
  }

  function removeHandwrittenNote(idx) {
    const nextNotes = notes.filter((_, i) => i !== idx);
    onChange({
      handwrittenNotes: nextNotes,
      hasHandwrittenNotes: nextNotes.length > 0,
    });
  }

  function appendNoteToPrintedText(noteText) {
    if (!noteText?.trim()) return;
    const base = (page.printedText || '').trimEnd();
    const nextText = base ? `${base}\n\n${noteText.trim()}` : noteText.trim();
    onChange({ printedText: nextText });
  }

  return (
    <section
      aria-label="Editor editorial de página"
      className="custom-scroll flex h-full min-h-0 min-w-0 flex-col overflow-y-auto border-t border-stone-200 bg-[#FAF8F5] md:border-t-0 md:border-l"
    >
      {/* Cabecera fija de la página actual */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white/95 px-4 py-2.5 backdrop-blur-xs">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50 p-0.5">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              title="Página anterior"
              aria-label="Ir a la página anterior"
              className="rounded-md p-1 text-stone-600 hover:bg-white hover:text-stone-900 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-semibold text-stone-800">
              Pág. #{page.order}
            </span>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              title="Página siguiente"
              aria-label="Ir a la página siguiente"
              className="rounded-md p-1 text-stone-600 hover:bg-white hover:text-stone-900 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <span className="text-xs text-stone-500">
            {page.sourcePhoto} · {page.side === 'left' ? 'Izquierda' : 'Derecha'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-stone-600">
            <span>N° impreso:</span>
            <input
              type="text"
              value={page.printedPageNumber ?? ''}
              onChange={(e) => onChange({ printedPageNumber: e.target.value })}
              placeholder="s/n"
              className="w-16 rounded-md border border-stone-300 bg-white px-2 py-1 text-center text-xs text-stone-800 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
            />
          </label>

          <button
            type="button"
            aria-pressed={page.status === 'aprobada'}
            onClick={() =>
              onChange({
                status: page.status === 'aprobada' ? 'pendiente' : 'aprobada',
              })
            }
            title={
              page.status === 'aprobada'
                ? 'Página aprobada (clic para volver a pendiente)'
                : 'Marcar esta página como aprobada en un clic'
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-600/25 ${
              page.status === 'aprobada'
                ? 'border-emerald-700 bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            {page.status === 'aprobada' ? 'Aprobada' : 'Aprobar'}
          </button>

          <label className="flex items-center gap-1.5 text-xs text-stone-600">
            <span className="sr-only">Otros estados de revisión</span>
            <select
              value={page.status === 'aprobada' ? '' : page.status}
              onChange={(e) => {
                if (e.target.value) onChange({ status: e.target.value });
              }}
              aria-label="Cambiar estado de revisión de la página"
              className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-600/20 ${
                page.status === 'aprobada'
                  ? 'border-stone-200 bg-white text-stone-500'
                  : statusInfo.badgeClass
              }`}
            >
              {page.status === 'aprobada' && (
                <option value="" disabled>
                  Cambiar estado…
                </option>
              )}
              {STATUS_OPTIONS.filter((opt) => opt.value !== 'aprobada').map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Cuerpo scrollable del editor */}
      <div className="space-y-4 p-4">
        {/* Panel destacado de notas manuscritas */}
        <div
          className={`rounded-xl border p-3.5 transition ${
            page.hasHandwrittenNotes
              ? 'border-amber-400 bg-amber-50/90 shadow-xs'
              : 'border-stone-200 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  page.hasHandwrittenNotes
                    ? 'bg-amber-600 text-white'
                    : 'bg-stone-100 text-stone-500'
                }`}
              >
                <PenTool className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-stone-900">
                  Notas escritas a mano
                  {notes.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-amber-200/90 px-2 py-0.5 text-xs font-bold text-amber-950">
                      {notes.length}
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-stone-600">
                  {page.hasHandwrittenNotes
                    ? 'Revisa estas anotaciones con cuidado frente a la foto original.'
                    : 'No se detectaron notas manuscritas en esta página.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300/80 bg-white px-2 py-1 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={Boolean(page.hasHandwrittenNotes)}
                  onChange={(e) => onChange({ hasHandwrittenNotes: e.target.checked })}
                  className="rounded border-stone-300 accent-amber-600"
                />
                Tiene notas a mano
              </label>

              <button
                type="button"
                onClick={addHandwrittenNote}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-700/20 bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </button>
            </div>
          </div>

          {notes.length > 0 && (
            <div className="mt-3 space-y-2.5">
              {notes.map((note, idx) => {
                const conf = CONFIDENCE_MAP[note.confidence] || CONFIDENCE_MAP.media;
                return (
                  <div
                    key={idx}
                    className="rounded-lg border border-amber-300/80 bg-white p-2.5 shadow-2xs"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={note.location}
                          onChange={(e) => updateHandwrittenNote(idx, 'location', e.target.value)}
                          placeholder="Ubicación (ej. margen inferior)"
                          aria-label={`Ubicación de nota manuscrita ${idx + 1}`}
                          className="min-w-36 flex-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-800 focus:border-amber-600 focus:bg-white focus:outline-none"
                        />
                        <select
                          value={note.confidence}
                          onChange={(e) => updateHandwrittenNote(idx, 'confidence', e.target.value)}
                          aria-label={`Nivel de confianza de nota ${idx + 1}`}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium focus:outline-none ${conf.className}`}
                        >
                          <option value="alta">Confianza alta</option>
                          <option value="media">Confianza media</option>
                          <option value="baja">Confianza baja</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => appendNoteToPrintedText(note.text)}
                          title="Anexar esta nota al final del texto impreso"
                          className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                        >
                          <CopyPlus className="h-3 w-3" />
                          Al texto
                        </button>
                        <button
                          type="button"
                          onClick={() => removeHandwrittenNote(idx)}
                          title="Eliminar nota"
                          aria-label={`Eliminar nota manuscrita ${idx + 1}`}
                          className="rounded-md p-1 text-stone-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      value={note.text}
                      onChange={(e) => updateHandwrittenNote(idx, 'text', e.target.value)}
                      rows={3}
                      placeholder="Transcripción de la nota manuscrita..."
                      aria-label={`Texto de nota manuscrita ${idx + 1}`}
                      className="autogrow-note rounded-md border border-stone-200 bg-amber-50/30 p-2 text-sm leading-relaxed text-stone-900 focus:border-amber-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Editor del texto impreso */}
        <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <label
                htmlFor="printed-text-editor"
                className="text-sm font-semibold text-stone-900"
              >
                Texto impreso (transcripción)
              </label>
              <span className="ml-2 text-xs text-stone-400">
                {wordCount} palabras · {lineCount} líneas
              </span>
            </div>

            <button
              type="button"
              onClick={() => setFontMode((m) => (m === 'serif' ? 'mono' : 'serif'))}
              className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-1 text-xs text-stone-600 hover:bg-stone-50"
            >
              <Type className="h-3.5 w-3.5" />
              {fontMode === 'serif' ? 'Serif' : 'Monoespaciada'}
            </button>
          </div>

          {/* Barra rápida de conversión de mayúsculas / minúsculas */}
          <div
            role="group"
            aria-label="Conversión de mayúsculas y minúsculas"
            className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-stone-200/80 bg-stone-50 px-2 py-1.5"
          >
            <span className="mr-0.5 text-[11px] font-medium text-stone-500">
              Formato:
            </span>
            <button
              type="button"
              onClick={() => applyCaseTransform(toLowerSpanish)}
              title="Convertir todo (o el fragmento seleccionado) a minúsculas"
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:border-stone-400 hover:bg-stone-100"
            >
              <CaseLower className="h-3.5 w-3.5 text-stone-500" />
              Minúsculas
            </button>
            <button
              type="button"
              onClick={() => applyCaseTransform(toSentenceCaseSpanish)}
              title="Iniciales mayúsculas donde corresponda (inicio de párrafo, tras punto y nombres propios)"
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-950 hover:border-amber-400 hover:bg-amber-100"
            >
              <CaseSensitive className="h-3.5 w-3.5 text-amber-700" />
              Mayúsculas iniciales
            </button>
            <button
              type="button"
              onClick={() => applyCaseTransform(toVerseCaseSpanish)}
              title="Inicial mayúscula en cada línea/verso más nombres propios"
              className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:border-stone-400 hover:bg-stone-100"
            >
              Cada verso
            </button>

            {undoText !== null && (
              <button
                type="button"
                onClick={handleUndoCaseTransform}
                title="Revertir la última conversión de formato en esta página"
                className="ml-auto inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Deshacer
              </button>
            )}
          </div>

          <textarea
            ref={textAreaRef}
            id="printed-text-editor"
            value={page.printedText ?? ''}
            onChange={(e) => onChange({ printedText: e.target.value })}
            rows={16}
            spellCheck
            lang="es"
            placeholder="Transcripción del texto de la página..."
            className={`w-full rounded-lg border border-stone-200 bg-[#FFFEFC] p-3.5 text-[15px] leading-7 text-stone-900 focus:border-stone-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-800/10 ${
              fontMode === 'serif' ? 'font-serif' : 'font-mono text-sm'
            }`}
          />
        </div>

        {/* Caja de notas editoriales */}
        <div className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-2xs">
          <label
            htmlFor="editorial-notes-editor"
            className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-stone-900"
          >
            <MessageSquareText className="h-4 w-4 text-stone-500" />
            Notas editoriales y registro de decisiones
          </label>
          <textarea
            id="editorial-notes-editor"
            value={page.editorialNotes ?? ''}
            onChange={(e) => onChange({ editorialNotes: e.target.value })}
            rows={4}
            spellCheck
            lang="es"
            placeholder="Anota aquí dudas, correcciones aplicadas, decisiones sobre las notas manuscritas o cambios de orden..."
            className="autogrow-textarea rounded-lg border border-stone-200 bg-[#FFFEFC] p-3 text-sm leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-stone-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-stone-800/10"
          />
        </div>

        {/* Historial de cambios desplegable */}
        <div className="rounded-xl border border-stone-200 bg-white/70">
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <span className="inline-flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Historial de cambios ({page.changeLog?.length || 0})
            </span>
            <span>{showHistory ? 'Ocultar' : 'Mostrar'}</span>
          </button>

          {showHistory && (
            <div className="border-t border-stone-200 px-3.5 py-2.5">
              {!page.changeLog || page.changeLog.length === 0 ? (
                <p className="text-xs text-stone-400">Sin registros aún.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-stone-600">
                  {[...page.changeLog].reverse().map((entry, idx) => (
                    <li key={idx} className="flex items-baseline justify-between gap-2">
                      <span>{entry.summary || entry.action}</span>
                      <time className="shrink-0 font-mono text-[11px] text-stone-400">
                        {new Date(entry.timestamp).toLocaleString('es-CL', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
