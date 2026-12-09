const PROPER_NOUNS = [
  'Marcela',
  'Noelle',
  'Honorina',
  'Montes',
  'Basteri',
  'Luis',
  'Miguel',
  'Alejandro',
  'Sergio',
  'Gallego',
  'España',
  'Argentina',
  'Buenos Aires',
  'México',
  'Italia',
  'Chile',
  'Madrid',
  'Carrara',
  'Dios',
  'Jesús',
  'Cristo',
  'María',
];

const LETTER_RE = /\p{L}/u;

function upperChar(ch) {
  return ch.toLocaleUpperCase('es-ES');
}

function capitalizeFirstLetterInSegment(segment) {
  let done = false;
  return segment.replace(/\p{L}/u, (ch) => {
    if (done) return ch;
    done = true;
    return upperChar(ch);
  });
}

function restoreProperNouns(text) {
  let result = text;
  for (const noun of PROPER_NOUNS) {
    const escaped = noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, 'giu');
    result = result.replace(re, noun);
  }

  // Números romanos después de "Capítulo" o "Parte" (ej. "Capítulo IV")
  result = result.replace(
    /\b(Cap[ií]tulo|Parte)\s+([ivxlcdm]+)\b/giu,
    (_, word, roman) => `${capitalizeFirstLetterInSegment(word.toLocaleLowerCase('es-ES'))} ${roman.toUpperCase()}`
  );

  return result;
}

/**
 * Convierte todo el texto a minúsculas respetando reglas del español (tildes, ñ, ü).
 */
export function toLowerSpanish(text) {
  if (!text) return '';
  return text.toLocaleLowerCase('es-ES');
}

/**
 * Convierte a mayúsculas iniciales cuando corresponde según reglas editoriales en español:
 *  - Inicio de texto y de cada estrofa/párrafo.
 *  - Tras signos de cierre de oración (. ! ? …).
 *  - Tras numeraciones iniciales de poemas/títulos (ej. "1. ", "3) ") y guiones de subtítulo ("Capítulo 1 – ").
 *  - Respeta nombres propios frecuentes del libro (Marcela, Noelle, Honorina, Montes, España, Argentina, Dios...).
 */
export function toSentenceCaseSpanish(text) {
  if (!text) return '';
  let out = text.toLocaleLowerCase('es-ES');

  // 1. Capitalizar inicio del texto (saltando espacios, numeraciones y signos de apertura)
  out = out.replace(
    /^([\s\d.)\-–—"“«'‘(¡¿]*)(\p{L})/u,
    (_, prefix, ch) => `${prefix}${upperChar(ch)}`
  );

  // 2. Capitalizar inicio de cada párrafo/estrofa (después de línea en blanco)
  out = out.replace(
    /(\n[ \t]*\n[\s\d.)\-–—"“«'‘(¡¿]*)(\p{L})/gu,
    (_, prefix, ch) => `${prefix}${upperChar(ch)}`
  );

  // 3. Capitalizar tras cierre de oración (. ! ? …)
  out = out.replace(
    /([.!?…]+["”»'’)\]]*[\s\n]+[\d.)\-–—"“«'‘(¡¿]*)(\p{L})/gu,
    (_, prefix, ch) => `${prefix}${upperChar(ch)}`
  );

  // 4. Capitalizar inicio de línea numerada (ej. "1. el año..." o "3) la confesión...")
  out = out.replace(
    /(^|\n)([ \t]*\d+[.)][ \t]+["“«'‘(¡¿]*)(\p{L})/gu,
    (_, start, prefix, ch) => `${start}${prefix}${upperChar(ch)}`
  );

  // 5. Capitalizar después de raya/guión en títulos de capítulo/epílogo/prólogo
  out = out.replace(
    /(^|\n)([ \t]*(?:cap[ií]tulo\s+[\divxlcdm]+|ep[ií]logo|pr[oóò]logo|parte\s+[\divxlcdm]+)[ \t]*[–—-][ \t]*["“«'‘(¡¿]*)(\p{L})/giu,
    (_, start, prefix, ch) => `${start}${capitalizeFirstLetterInSegment(prefix)}${upperChar(ch)}`
  );

  // 6. Capitalizar tras ¿ o ¡ al comienzo de línea
  out = out.replace(
    /(^|\n)([ \t]*["“«'‘(—–-]*[¡¿][ \t]*)(\p{L})/gu,
    (_, start, prefix, ch) => `${start}${prefix}${upperChar(ch)}`
  );

  // 7. Restaurar nombres propios conocidos del libro
  out = restoreProperNouns(out);

  return out;
}

/**
 * Igual que tipo oración, pero además inicia cada línea/verso no vacío con mayúscula.
 */
export function toVerseCaseSpanish(text) {
  if (!text) return '';
  let out = toSentenceCaseSpanish(text);

  out = out
    .split('\n')
    .map((line) => {
      if (!LETTER_RE.test(line)) return line;
      return line.replace(
        /^([\s\d.)\-–—"“«'‘(¡¿]*)(\p{L})/u,
        (_, prefix, ch) => `${prefix}${upperChar(ch)}`
      );
    })
    .join('\n');

  return out;
}
