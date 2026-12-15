# Gasto de IA: historial por llave

## Objetivo

Poder ver lo gastado con llaves anteriores. Antes, al guardar una llave con "reiniciar contador", el resumen escondía todo lo anterior, y solo se guardaba el último reinicio.

## Cambios realizados

- `prisma/schema.prisma`: nuevo modelo `AiKeyHistory` (`ai_key_history`). Guarda una fila cada vez que se guarda una llave (proveedor, últimos 4, fecha, quién, si reinició el contador) o se quita (last4 null = vuelve la del servidor).
- `AiKeyHistoryRepository` y `AiUsageRepository.sum()` (aggregate de gasto y consultas).
- `AiUsageService`:
  - `recordKeyChange`: agrega una fila al historial.
  - `keyPeriods`: el gasto de cada llave, desde que se guardó hasta que se cambió, de todo el tiempo. Lo anterior a la primera llave registrada sale como "llaves anteriores".
  - La primera vez, si no hay historial, registra la llave actual del panel con la fecha en que se guardó.
  - `find` acepta `alcance` (`actual`, por defecto, que respeta el reinicio; `todo`, el historial completo) y devuelve `scope` y `keyPeriods`.
- `AiKeysService`: al guardar o quitar una llave se anota en el historial. `DELETE /ai-chat/keys/:provider` ahora pasa quién la quitó.
- Tests: alcance `todo`, reparto por llave, registro de la llave actual la primera vez, y el historial al guardar y al quitar.

## Razones del cambio

Pedido del usuario: no salía el historial de las API keys anteriores. Los registros de consultas no guardan con qué llave se hicieron, así que el gasto se reparte por fechas: cada llave cuenta desde que se guardó hasta que se cambió.

## Resultado final

- `tsc` sin errores.
- vitest: 37 archivos y 271 tests en verde.
- oxlint limpio.
- Hay que correr `npx prisma generate` por el modelo nuevo.

## Ajuste

Una IA sin ninguna llave guardada en el panel ya no aparece como "Llave en uso":

- Si nunca tuvo consultas, su tarjeta dice "Sin llave guardada y sin consultas".
- Si tuvo consultas, salen como "Sin llave registrada".
- Con el filtro de una IA, el historial muestra solo esa IA.
- La terminación de la llave (••••608A) va en monoespaciada y el resto del texto en la letra normal.
