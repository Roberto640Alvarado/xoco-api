# Informe semanal por tienda (API)

## Objetivo

Guardar, por tienda y semana (sábado a viernes), el informe que arman Admin/Finanzas en la Pizarra, y entregar a cada tienda solo lo publicado de su propia tienda.

## Cambios realizados

- Prisma: modelo `WeeklyStoreReport` (`weekly_store_reports`), único por `posConfigId + weekEnd` (viernes, día local "YYYY-MM-DD"). El borrador vive en `content` con `version` (bloqueo optimista); al publicar se copian `publishedContent`, `publishedKpis` y `publishedVersion`.
- Módulo `weekly-reports`:
  - `GET/PUT /weekly-reports/board`, `GET /weekly-reports/board/week`, `GET /weekly-reports/board/history`, `GET /weekly-reports/board/kpis`, `POST /weekly-reports/board/:id/publish` y `POST /weekly-reports/board/:id/unpublish` (SUPER_ADMIN y FINANZAS, moduleKey `dashboard.pizarra-semanal`).
  - `GET /weekly-reports/mine` y `GET /weekly-reports/mine/:id` (VENDEDOR, moduleKey `dashboard.informe-semanal`): solo publicados y solo de `user.posConfigId`; otra tienda o sin publicar responde 404.
  - `WeeklyReportKpisService`: venta, órdenes y ticket contra el mismo tramo de la semana anterior, venta por día, efectivo vs. otros medios, top 5 productos y metas del mes. Reusa SalesService, GoalsService, SalesGoalsService y TicketGoalsService (ahora exportados). Cada sección falla por separado (`unavailable`).
  - `report-content.util.ts`: lista cerrada de bloques y marcas, enlaces solo http(s)/mailto, gráficas y tablas validadas con los esquemas de Xoco IA y topes de tamaño.
- Xoco IA: `reportContext` opcional en `POST /ai-chat/stream`; agrega al prompt la tienda y la semana para enfocar las respuestas.
- Notificaciones: aviso "Ya está tu informe semanal" al Vendedor durante 7 días tras publicarse.
- `module-keys.const.ts` y `prisma/backfill-role-module-access.mjs` con los dos moduleKey nuevos.

## Razones del cambio

- El Vendedor nunca debe ver borradores ni otras tiendas: el servidor fuerza la tienda del usuario.
- El bloqueo por versión evita que dos admins se pisen con el guardado automático.
- Los KPIs se congelan al publicar para que lo presentado el viernes no cambie si Odoo se ajusta después.

## Resultado final

- `tsc` sin errores y `vitest` con 224 pruebas en verde (nuevas: semana sáb–vie, validación del contenido, servicio del informe, KPIs y notificación).
- Tras desplegar: `npx prisma generate` y `npm run db:push` (índice único). El backfill de permisos es opcional (sin fila = permitido).
