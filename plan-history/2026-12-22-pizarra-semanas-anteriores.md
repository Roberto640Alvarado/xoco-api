# Pizarra semanal: submenú y "Semanas anteriores"

## Objetivo
Que Admin y Finanzas puedan revisar fácilmente la pizarra de semanas pasadas de cada tienda y ver qué marcó la tienda.

## Cambios realizados
- xoco-app: "Pizarra semanal" pasa a submenú con "Esta semana" (/dashboard/pizarra-semanal) y "Semanas anteriores" (/dashboard/pizarra-semanal/semanas).
- xoco-app: nueva vista `WeeklyHistoryView` (tienda, orden, paginación en la URL con nuqs): cada semana con su estado, quién la editó, cuándo se publicó, avance de tareas cumplidas y botón "Abrir" a la Pizarra en esa semana.
- xoco-api: `GET /weekly-reports/board/history` agrega `tasks: { total, done }` (tareas publicadas y cuántas marcó la tienda; null sin tareas).

## Razones del cambio
La Pizarra solo navegaba semana a semana con flechas; buscar una semana vieja o ver el cumplimiento de varias semanas era lento.

## Resultado final
Submenú nuevo y listado por tienda con acceso directo a cualquier semana. Test del historial en xoco-api.
