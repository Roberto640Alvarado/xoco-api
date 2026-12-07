# Pizarra en tres pasos, secciones a elegir y vista previa

## Objetivo

Hacer la Pizarra semanal más clara para el admin: sin el tour ni la tarjeta de pasos, con confirmación al publicar y retirar, un flujo en orden (escribir → elegir la información → Xoco IA), la opción de elegir qué secciones de números ve la tienda y una vista previa de cómo la verá.

## Cambios realizados

### API (`xoco-api`)

- `WeeklyStoreReport`: `sections` (borrador) y `publishedSections` (lo publicado), JSON con la lista de secciones. `null` = todas (informes viejos).
- Enum `WeeklyReportSection` (`resumen`, `destacados`, `metas`, `venta-diaria`, `pagos`, `productos`) y `normalizeSections`.
- `PUT /weekly-reports/board` acepta `sections` (opcional, validado); la Pizarra las devuelve; publicar las congela y retirar las borra; `GET /weekly-reports/mine/:id` devuelve `sections`.
- Pruebas: secciones al crear y guardar, informe viejo = todas, publicar copia las secciones.

### Panel (`xoco-app`)

- Pizarra sin "Tour guiado" ni tarjeta de pasos. Una sola columna:
  - Barra fija arriba: tienda y semana, estado, guardado, y botones Vista previa, Copiar, Retirar y Publicar.
  - Paso 1 "Escribe el informe" (editor).
  - Paso 2 "Información de la semana": tarjetas con check por sección, cada una con su dato principal, y "Seleccionar todo". Dice cuántas secciones se agregarán al informe. Se guardan solas con el borrador.
  - Paso 3 "Pregúntale a Xoco IA" (solo Super admin): cada respuesta tiene "Copiar" y "Pegar en el informe" (pega en el paso 1 y regresa a él).
- Publicar y Retirar piden confirmación. La de Publicar resume qué se va: palabras del texto, secciones elegidas y si la tienda tiene el informe oculto.
- Vista previa (`ReportPreviewDialog`): el informe como lo verá la tienda, en computadora o celular, con botón para publicar desde ahí.
- `StoreReportView` (nuevo): la misma vista para el Vendedor y la vista previa. El Vendedor ve solo las secciones publicadas.
- `WeeklyKpis` muestra solo las secciones pedidas (sin el botón de "Ver detalle").
- Sistema de diseño: `CheckCard` y `CheckAll` nuevos (catálogo y README).

## Razones del cambio

El admin pidió menos ruido arriba, un orden claro de trabajo, controlar qué números ve cada tienda y ver el resultado antes de publicar.

## Resultado final

- API: 230 pruebas pasan, `tsc` sin errores. Panel: `tsc`, ESLint de lo tocado y `next build` sin errores.
- Probado en el navegador con API simulada: Pizarra completa, desmarcar secciones, pegar una respuesta de Xoco IA, vista previa en computadora y celular, confirmaciones de publicar y retirar, y la tienda viendo solo las secciones marcadas.
- Correr `npx prisma generate` en `xoco-api` (cambió `schema.prisma`).
