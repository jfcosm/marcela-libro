function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadManuscriptMd(meta, pages) {
  const title = meta?.bookTitle || 'Marcela';
  const author = meta?.author || 'Noelle';
  const header = `# ${title}\n\n*Por ${author}*\n\n---\n\n`;
  const body = pages
    .map((p) => {
      const pNum = p.printedPageNumber ? ` · Pág. impresa ${p.printedPageNumber}` : '';
      const marker = `<!-- Orden ${p.order} | ${p.sourcePhoto} (${p.side})${pNum} | Estado: ${p.status} -->`;
      return `${marker}\n\n${(p.printedText || '').trim()}`;
    })
    .filter((block) => block.trim().length > 0)
    .join('\n\n---\n\n');

  triggerDownload(`${header}${body}\n`, 'marcela-manuscrito.md', 'text/markdown');
}

export function downloadManuscriptTxt(meta, pages) {
  const title = (meta?.bookTitle || 'Marcela').toUpperCase();
  const author = meta?.author || 'Noelle';
  const header = `${title}\nPor ${author}\n${'='.repeat(40)}\n\n`;
  const body = pages
    .map((p) => (p.printedText || '').trim())
    .filter(Boolean)
    .join('\n\n\n');

  triggerDownload(`${header}${body}\n`, 'marcela-manuscrito.txt', 'text/plain');
}

export function downloadHandwrittenReportMd(meta, pages) {
  const title = meta?.bookTitle || 'Marcela';
  const author = meta?.author || 'Noelle';
  const relevant = pages.filter(
    (p) => p.hasHandwrittenNotes || (p.editorialNotes && p.editorialNotes.trim().length > 0)
  );

  const lines = [
    `# Notas a mano y comentarios editoriales — "${title}" (${author})`,
    '',
    `- Generado: ${new Date().toLocaleString('es-CL')}`,
    `- Páginas totales: ${pages.length}`,
    `- Páginas con notas a mano o comentarios editoriales: ${relevant.length}`,
    '',
    '---',
    '',
  ];

  if (relevant.length === 0) {
    lines.push('_No hay páginas con notas a mano ni comentarios editoriales registrados._');
  } else {
    for (const p of relevant) {
      const sideLabel = p.side === 'left' ? 'Izquierda' : 'Derecha';
      const pNum = p.printedPageNumber ? ` · Pág. impresa ${p.printedPageNumber}` : '';
      lines.push(`## Orden #${p.order} — ${p.sourcePhoto} (${sideLabel}${pNum})`);
      lines.push(`- **ID:** \`${p.id}\``);
      lines.push(`- **Estado:** ${p.status}`);
      lines.push(`- **Recorte:** \`${p.croppedPhoto}\``);
      lines.push('');

      if (p.hasHandwrittenNotes) {
        lines.push('### Notas manuscritas detectadas');
        if (Array.isArray(p.handwrittenNotes) && p.handwrittenNotes.length > 0) {
          p.handwrittenNotes.forEach((note, i) => {
            lines.push(`${i + 1}. **${note.location}** *(confianza: ${note.confidence})*`);
            const quoted = String(note.text || '')
              .split('\n')
              .map((l) => `   > ${l}`)
              .join('\n');
            lines.push(quoted);
          });
        } else {
          lines.push('- *(Marcada con notas a mano, sin transcripción detallada)*');
        }
        lines.push('');
      }

      if (p.editorialNotes && p.editorialNotes.trim()) {
        lines.push('### Notas editoriales');
        lines.push(p.editorialNotes.trim());
        lines.push('');
      }

      lines.push('---');
      lines.push('');
    }
  }

  triggerDownload(lines.join('\n'), 'marcela-notas-y-editorial.md', 'text/markdown');
}

export function downloadJsonBackup(meta, pages) {
  const payload = {
    meta: {
      bookTitle: 'Marcela',
      author: 'Noelle',
      ...(meta || {}),
      updatedAt: new Date().toISOString(),
    },
    pages,
  };
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `${JSON.stringify(payload, null, 2)}\n`,
    `marcela-respaldo-${dateTag}.json`,
    'application/json'
  );
}
