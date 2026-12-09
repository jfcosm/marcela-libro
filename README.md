# Estudio Editorial — Libro *Marcela* (Noelle)

Herramienta 100% local para digitalizar, revisar, anotar, reordenar y exportar el libro **Marcela** a partir de fotografías de hojas tamaño carta (dos páginas por foto).

## Estructura del proyecto

```text
.
├── photos/
│   ├── raw/          # Fotos originales .HEIC (nunca se modifican)
│   ├── full/         # Copias completas en .JPG compatibles con navegadores
│   └── pages/        # Páginas recortadas izquierda/derecha en .JPG
├── data/
│   ├── marcela.json  # Base de datos editable del manuscrito
│   └── backups/      # Respaldos automáticos con fecha/hora
├── scripts/
│   ├── convert_heic.mjs   # Convierte photos/raw/*.heic -> photos/full/*.jpg
│   └── process_photos.mjs # Recorte + extracción OCR estructurada con Gemini
├── app/
│   ├── server.mjs    # Servidor local Express (API + imágenes + respaldos)
│   └── ...           # Frontend React + Vite + Tailwind CSS
├── .env.example      # Plantilla de configuración
└── package.json
```

## Configuración inicial

1. Copia `.env.example` a `.env` y configura tu `GEMINI_API_KEY` y `GEMINI_MODEL`.
2. Instala dependencias:
   ```bash
   npm install
   npm --prefix app install
   ```

## Comandos principales

### 1. Convertir fotos `.HEIC` a `.JPG` (hojas completas para navegador)
```bash
npm run convert:heic
```
Conserva `photos/raw/` intacto y genera copias `.jpg` en `photos/full/`.

### 2. Procesar fotos con recorte + OCR (Gemini)
- **Prueba rápida con las primeras 3 fotos pendientes:**
  ```bash
  npm run process:test
  # o: node scripts/process_photos.mjs --limit 3
  ```
- **Procesar el resto del lote (reanudable, salta las ya procesadas):**
  ```bash
  npm run process
  ```
- **Reprocesar una foto puntual:**
  ```bash
  node scripts/process_photos.mjs --reprocess IMG_2024.heic
  ```
  Agrega `--reset-edits` si también deseas reiniciar `status` y `editorialNotes`.

### 3. Abrir la app web local de revisión y edición
```bash
npm run app:build
npm start
```
Luego abre `http://localhost:3001` en tu navegador.

Para desarrollo en caliente del frontend (con recarga automática):
```bash
npm run server   # Terminal 1 (API en puerto 3001)
npm run app:dev  # Terminal 2 (Vite en puerto 5173 con proxy a 3001)
```

## Funcionalidades de la app editorial

- **Visor de imagen interactivo:** zoom, paneo por arrastre, rotación rápida (±90°), ajuste a pantalla y selector entre **página recortada** y **hoja completa original**.
- **Editor de texto y notas a mano:** edición de `printedText` con guardado automático y respaldo en `data/backups/`, panel destacado con las notas manuscritas detectadas (`location`, `text`, `confidence`), estado de revisión (`pendiente`, `revisada`, `con_dudas`, `aprobada`) y notas editoriales.
- **Organización y filtros:** filtros por notas a mano, por estado, búsqueda de texto completo y reordenamiento de páginas (arrastrar y soltar o botones subir/bajar) sin perder referencia a la foto original.
- **Exportación:** manuscrito limpio en `.md` y `.txt` respetando el orden actual, además de un informe separado con las páginas que tienen notas manuscritas y comentarios editoriales.
