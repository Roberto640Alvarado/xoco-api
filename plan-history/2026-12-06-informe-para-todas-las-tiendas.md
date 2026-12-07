# Informe para todas las tiendas y selector de tienda en la barra

## Objetivo

Elegir la tienda desde la barra del informe en la Pizarra, con la opción "Todas las tiendas": un solo informe que se manda a cada tienda con sus propios números.

## Cambios realizados

### API (`xoco-api`)

- "Todas las tiendas" es la tienda `0` (`ALL_STORES_ID`). `WeeklyReportBoardQueryDto` acepta `posConfigId` 0. El borrador de la Pizarra y el guardado automático no consultan Odoo para ese id.
- `publish` de la tienda 0 (`publishToAllStores`): para cada tienda activa copia el texto y las secciones a su informe de la semana (lo crea o reemplaza el que tenía), calcula sus números y lo publica. Sigue aunque una tienda falle y devuelve `storeResults` con cómo le fue a cada una. El borrador de "Todas" queda publicado si al menos una tienda se publicó.
- `unpublish` de la tienda 0 (`unpublishAllStores`): quita la publicación de esa semana en todas las tiendas que la tengan (los borradores se quedan).
- Pruebas: borrador de "Todas" sin Odoo, publicar a todas (crear y reemplazar), una tienda que falla y retirar de todas.

### Panel (`xoco-app`)

- La tienda se elige en la barra fija del informe (`StoreStatusSelect`): "Todas las tiendas" (con "X de N publicadas") y cada tienda con el estado de su informe y el ojo tachado si la tiene oculta. Se quitaron los botones de tiendas de arriba.
- Modo "Todas las tiendas":
  - Aviso de que se manda a todas y reemplaza informes ya hechos.
  - Paso 2 con "Números de ejemplo: [tienda]" (cada tienda recibe los suyos); Xoco IA y la vista previa usan esa tienda de ejemplo.
  - Botones "Publicar a todas" / "Retirar". La confirmación lista las tiendas, cuáles se reemplazan y cuáles lo tienen oculto.
  - Después de publicar o retirar: aviso con el resultado por tienda ("Publicado en 3 de 4 tiendas. No se pudo en: …").
- Se recargan los estados y borradores de las tiendas después de publicar o retirar en todas.

## Razones del cambio

Los admin suelen mandar el mismo mensaje a todas las tiendas; así lo escriben una vez y cada tienda ve sus propios números.

## Resultado final

- API: todas las pruebas pasan y `tsc` sin errores. Panel: `tsc` y ESLint de lo tocado sin errores.
- Probado en el navegador con API simulada: elegir "Todas", escribir, confirmar y ver el resultado por tienda (incluida una tienda con error).
- `components/store-status-chips.tsx` ya no se usa: borrarlo a mano.
