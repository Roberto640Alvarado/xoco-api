# Xoco IA: pizarra semanal, listas de chequeo, movimientos, solicitudes y notificaciones

## Objetivo
Que el chat de Xoco IA, la Voz en vivo y el conector MCP "Xoco" sepan que pueden consultar la pizarra semanal, las listas de chequeo, los movimientos de inventario, las solicitudes de stock y las notificaciones, y no respondan "no tengo acceso".

## Cambios realizados
- `src/mcp/services/mcp-tools.service.ts`:
  - Las instrucciones del conector nombran estos temas entre los que activan el conector.
  - Agregan las rutas exactas para cada uno, con lo que devuelve cada ruta:
    - pizarra: `/weekly-reports/board/week`, `/board`, `/board/kpis`, `/board/history`;
    - chequeos: `/store-checklists/day`, `/week`, `/templates`;
    - movimientos: `/inventory/movements/inbox`, `/inventory/stores/{id}/movements`, `/ledger`;
    - solicitudes: `/inventory/requests`, `/{id}`, `/summary`;
    - notificaciones: `/notifications`.
  - Le indican al modelo que busque en `xoco_endpoints` antes de decir que algo no está disponible.
- La descripción de `xoco_endpoints` menciona estos temas y da ejemplos de búsqueda.

## Razones del cambio
Las rutas ya estaban disponibles vía `xoco_get` (el catálogo sale de Swagger y usa los permisos del panel), pero las instrucciones no las mencionaban, así que el modelo no sabía buscarlas.

## Resultado final
El chat y la voz usan estas mismas instrucciones (`toolbox.instructions`), así que los tres reciben el cambio. Sigue siendo solo lectura. Pruebas de `src/mcp` y `src/ai-chat`: 75 de 75 pasan. tsc sin errores nuevos.

## Kardex completo
- Problema: el kardex de una tienda en un mes (CENTRIKA, diciembre) pasa de 120.000 caracteres. El conector lo recortaba ahí, y el chat y la voz solo leen 24.000, así que Xoco veía una parte de los productos. Además, la respuesta cruda del panel se recortaba ANTES de leerla, así que un JSON grande llegaba roto.
- `xoco_kardex` (función `summarizeKardex`) ahora devuelve TODOS los productos de la tienda en formato compacto (columnas + filas): inicial, entradas, ventas, merma, regalías, degustaciones, traslados, ajuste por conteo y final. Son unos 60 caracteres por producto.
- Con `detalle`, `productId`, `buscar` o `tipo` trae las líneas: fecha, tipo, referencia, quién lo registró, entra, sale y saldo.
- `XocoApiCatalogService.get` ya no recorta la respuesta antes de leerla (tope de seguridad de 20 MB); el recorte se hace sobre lo que se le devuelve al asistente.
- Las respuestas de las herramientas van en JSON sin sangría, para que quepa más.
- Prueba nueva: `src/mcp/tests/kardex-summary.spec.ts`. En total, 78 de 78 pruebas pasan.
