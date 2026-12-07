# Habilitar el Informe semanal por tienda

## Objetivo

Que el Super admin decida, desde Administración, qué tiendas ven el Informe semanal: todas de una vez o una en específico.

## Cambios realizados

### API (`xoco-api`)

- Modelo `StoreWeeklyReportAccess` (colección `store_weekly_report_access`): `posConfigId` único, `enabled`, `updatedByEmail`, `updatedAt`. Sin fila = oculto.
- `WeeklyReportAccessRepository` y `WeeklyReportAccessService` (`isVisibleFor`, `assertVisibleFor`, `setEnabled` para una o varias tiendas).
- `WeeklyReportsAccessController` (`/weekly-reports/access`):
  - `GET`: tiendas habilitadas (Super admin, Finanzas y Vendedor; el menú lo necesita).
  - `PUT` con `{ posConfigIds, enabled }`: varias tiendas de una vez (solo Super admin).
  - `PUT /:posConfigId` con `{ enabled }`: una tienda (solo Super admin).
- `WeeklyReportsService`: si la tienda del Vendedor está oculta, `mine` responde 403 y la campana no avisa. La Pizarra no cambia para Admin y Finanzas.
- Pruebas: `weekly-report-access.service.spec.ts` (nuevo) y caso de tienda oculta en `weekly-reports.service.spec.ts`.

### Panel (`xoco-app`)

- Administración → **Informe semanal por tienda** (`/dashboard/admin/informe-semanal`): "X de N tiendas ven el Informe semanal", botones Habilitar todas / Ocultar todas, interruptor por tienda con el estado del informe de esta semana, y confirmación antes de cada cambio.
- El Vendedor solo ve "Informe semanal" en el menú si su tienda está habilitada; por URL directa ve un aviso (`WeeklyReportAccessGate`).
- Pizarra: las tiendas ocultas llevan un ojo tachado en su chip y, al abrirlas, un aviso "{tienda} no ve el Informe semanal" con botón "Habilitar tienda" (solo Super admin).

## Razones del cambio

Poder ir mostrando el informe tienda por tienda (o a todas) sin dejar de armarlo, igual que ya se hace con Inventario.

## Resultado final

- API: 228 pruebas pasan y `tsc` sin errores. Panel: `tsc`, ESLint de lo tocado y `next build` sin errores.
- Probado en el navegador con API simulada: Vendedor con tienda oculta (sin menú y con aviso), Administración (una tienda y "Habilitar todas"), aviso en la Pizarra y Vendedor ya habilitado (menú visible).
- Al desplegar, todas las tiendas arrancan ocultas: hay que entrar a Administración → Informe semanal por tienda y pulsar "Habilitar todas" (o elegir tiendas).
- Hay que correr `npx prisma generate` en `xoco-api` porque cambió `schema.prisma`.
