# Sección "Clientes y ticket por día" (API)

## Objetivo

Aceptar y guardar la nueva sección del informe semanal `clientes-ticket` (órdenes y ticket promedio por día).

## Cambios realizados

- `WeeklyReportSection`: nuevo valor `CLIENTES_TICKET = 'clientes-ticket'`, después de `venta-diaria`.
- Pruebas de secciones actualizadas (siete secciones).

## Razones del cambio

Sin el valor en el enum, la API descartaría la sección al guardar o publicar.

## Resultado final

247 pruebas pasan. Los KPIs ya incluían órdenes y venta por día; no hay cálculos nuevos.
