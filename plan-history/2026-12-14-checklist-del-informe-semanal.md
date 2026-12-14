# Checklist del informe semanal

## Objetivo

Que Admin y Finanzas dejen en la Pizarra semanal un checklist de tareas (título + detalle) para cada tienda. La tienda las ve en su Informe semanal y las marca al cumplirlas. Admin y Finanzas reciben una notificación con el detalle, y al tocarla llegan a la Pizarra de esa tienda y semana.

## Cambios realizados

- `prisma/schema.prisma`:
  - `WeeklyStoreReport` guarda `checklist` (el borrador) y `publishedChecklist` (lo que ve la tienda).
  - Nuevo modelo `WeeklyChecklistCheck` (`weekly_checklist_checks`): una fila por tarea cumplida, con tienda, semana, título, detalle, quién la marcó y cuándo. Es única por informe y tarea.
- `utils/report-checklist.util.ts`: `normalizeChecklist` limpia ids, quita repetidos y recorta textos. Máximo 15 tareas, título de 120 caracteres y detalle de 500.
- DTOs: `ChecklistItemDto` (en `SaveWeeklyReportDto.checklist`) y `SetChecklistItemDto { done }`.
- `WeeklyChecklistChecksRepository`: `findByReport`, `mark` (conserva la primera marca), `unmark` y `findDoneSince`.
- `WeeklyReportsService`:
  - El autoguardado incluye el checklist.
  - Al publicar se congela `publishedChecklist`, con solo las tareas que tienen título. "Todas las tiendas" lo copia a cada tienda.
  - El tablero trae `checklistChecks`.
  - `getMine` devuelve las tareas con `done`, `doneAt` y `doneByEmail`.
  - `setMineCheck` marca o desmarca una tarea, con las mismas reglas de acceso que `getMine`.
  - `recentChecksForNotification` cubre los últimos 45 días; es solo para Admin y Finanzas.
- Nuevo endpoint `PUT /weekly-reports/mine/:id/checklist/:itemId` (tienda), documentado en Swagger.
- `NotificationsService`:
  - Nuevo tipo `checklist`: "{tienda} cumplió: {tarea}", con el detalle, la semana y quién la marcó.
  - El link lleva a `/dashboard/pizarra-semanal?tienda=…&semana=…#checklist`.
  - Solo llega a quien tiene habilitada la Pizarra semanal (`PermissionsService`).
- Tests nuevos para el servicio de informes y el de notificaciones.

## Razones del cambio

Las tareas de la semana se comunicaban aparte (WhatsApp) y no quedaba registro de quién cumplió qué ni cuándo. Las marcas viven en su propia colección, así que editar el borrador no las borra mientras la tarea conserve su id, y la notificación se arma con datos que no cambian aunque se edite el informe.

## Resultado final

`tsc` sin errores y vitest con 35 archivos y 252 tests en verde. Hay que correr `npx prisma generate` en local por el modelo nuevo.
