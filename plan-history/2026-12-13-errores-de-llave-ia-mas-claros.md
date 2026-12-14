# Errores de llave de Xoco IA más claros

## Objetivo

El chat de Xoco IA (y el panel de Xoco IA en la Pizarra) mostraba "ChatGPT: la llave de la API no es válida o no tiene permiso." para cualquier 401/403, sin decir cuál de los problemas era ni dónde arreglarlo.

## Cambios realizados

- `providerErrorMessage` (`ai-chat/providers/provider.types.ts`) distingue:
  - 401 → llave no válida o revocada.
  - 403 → la llave no tiene permiso para el modelo configurado (con el detalle corto del proveedor).
  - 402/403/429 con cuota o crédito agotado (ej. `insufficient_quota` de OpenAI) → la cuenta no tiene crédito.
  - 404 de modelo → sin acceso al modelo.
  - 429 normal → límite de uso momentáneo (igual que antes).
- Los mensajes de llave indican revisarla en Xoco IA → Llaves de API (botón "Probar ahora").
- Los proveedores de Claude y ChatGPT pasan el modelo para nombrarlo en el mensaje.
- Pruebas nuevas en `tests/provider-error-message.spec.ts`.

## Razones del cambio

El error lo genera OpenAI al rechazar la llave guardada; la API no puede arreglarlo sola, pero sí debe decir qué pasó para que el Super admin cambie o recargue la llave correcta.

## Resultado final

Todas las pruebas pasan. La causa real se confirma con "Probar ahora" en Llaves de API.
