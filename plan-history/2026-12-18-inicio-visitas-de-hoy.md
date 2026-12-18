# Inicio: Visitas de hoy

## Objetivo
Agregar en Inicio una sección "Visitas de hoy" junto a "Ventas de hoy".

## Cambios realizados
- xoco-api `TodaySalesService` (GET /sales/today): por hora `lastWeekOrders`; por tienda y total `lastWeekOrdersToNow`, `ordersChangePct` y `busiestHour`. Campos nuevos, no rompe a nadie; test actualizado.
- xoco-app `features/home/components/today-visits.tsx`: `TodayVisitsAllStores` (Admin/Finanzas) y `TodayVisitsMyStore` (Vendedor). Usa la misma consulta que Ventas de hoy (sin pedir nada extra).
  - Tarjetas: Visitas hoy (% contra el mismo día de la semana pasada a esta hora), Semana pasada a esta hora, Hora con más visitas y Tienda con más visitas (Vendedor: Última visita).
  - Tarjeta por tienda ordenada por visitas, con barra y mini gráfica por hora; al tocarla filtra la gráfica.
  - Gráfica "Visitas por hora": barras de hoy y línea punteada de la semana pasada.
- `today-sales.tsx` exporta sus piezas comunes (`LiveHeader`, `Change`, `hourLabel`, `visibleHours`, `weekdayOf`, `ErrorBox`, `LoadingBlock`).
- Permiso: igual que Tráfico › Visitas (`dashboard.visitas`).
- Tipos opcionales en el front: si la API aún no está desplegada, la comparación sale "—".

## Resultado final
Inicio muestra Ventas de hoy y debajo Visitas de hoy (visita = orden de caja, igual que la pantalla Visitas).

## Ajuste
Ventas de hoy y Visitas de hoy van cada una dentro de su propio contenedor (borde, fondo gris suave y esquinas amplias) para que se lean como dos bloques separados.

## Ajuste: elegir contra qué comparar
- xoco-api: `GET /sales/today?compare=semana|ayer|mes|anio` (enum `TodayCompare`, por defecto semana). Mes = mismo número de día del mes anterior (o su último día); año = misma fecha del año pasado (29 feb → 28 feb). La respuesta agrega `compare` y `compareDate`; los campos `lastWeek*` traen ese día. El endpoint también acepta el permiso `dashboard.visitas` (antes solo `dashboard.resumen`). Test de `compareDateFor`.
- xoco-app: selector "vs semana pasada / ayer / mes anterior / año pasado" en el encabezado de Ventas de hoy y de Visitas de hoy (cada uno el suyo). Textos, leyendas, tooltips y tarjetas usan la comparación elegida (`CompareContext` + `compareText`).

## Ajuste: filtro de comparación mejorado y día personalizado
- xoco-api: `compare=fecha` + `compareDate=YYYY-MM-DD` (anterior a hoy; si no, 400 "Elige un día anterior a hoy para comparar."). Tests.
- xoco-app: `CompareFilter` (popover) reemplaza el select: botón "vs Semana pasada · vie, 11 dic"; lista con la fecha real debajo de cada opción; "Otro día…" abre un calendario (hasta ayer). `lib/today-compare.ts` replica las reglas de fecha de la API para mostrar las fechas antes de pedir datos.
