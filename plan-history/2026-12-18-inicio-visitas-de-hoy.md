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
