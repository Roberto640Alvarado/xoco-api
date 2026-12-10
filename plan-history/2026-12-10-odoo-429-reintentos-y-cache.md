# Odoo 429 (demasiadas consultas): reintentos, cola y caché

## Objetivo

Corregir el error "No se pudo contactar a Odoo: Request failed with status code 429" que apareció en Inventario → Movimientos al entrar todas las tiendas al panel.

## Cambios realizados

- `odoo/utils/odoo-request-limiter.util.ts`: cola de concurrencia (máx. 4 llamadas a Odoo a la vez) y cálculo de espera para reintentos (Retry-After de Odoo, o 0.6s → 1.2s → 2.4s con algo de azar).
- `OdooRepository`: toda llamada pasa por la cola; un 429/503 se reintenta hasta 3 veces antes de rendirse.
- `OdooService`: si aun así Odoo sigue saturado, responde 503 con un mensaje claro ("Odoo está recibiendo demasiadas consultas en este momento. Espera unos segundos y vuelve a intentar.") en vez del error crudo de axios.
- `InventoryMovementsService`: los nombres de producto se guardan 10 minutos; solo se le pregunta a Odoo por los que faltan (antes cada apertura de Movimientos y cada aviso era otra llamada).
- Pruebas de la cola y del cálculo de espera.

## Razones del cambio

Odoo limita cuántas consultas acepta por momento. Con varias tiendas abriendo Conteo, Movimientos, Solicitudes y los avisos a la vez, las ráfagas superaban ese límite.

## Resultado final

243 pruebas pasan. Las ráfagas se ordenan en cola y los 429 ocasionales se recuperan solos; Movimientos hace muchas menos consultas a Odoo.
