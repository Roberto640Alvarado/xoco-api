# Listas de chequeo de las tiendas

## Objetivo

Pasar al panel las listas de chequeo diarias del Excel de operaciones (hojas "servicio" y "administrador"):

- la tienda las marca cada día con su propia cuenta;
- Super admin y Finanzas ven el cumplimiento y editan las listas;
- la campana avisa a la tienda cuando se acerca un chequeo con horario.

Va separado del checklist semanal de la Pizarra.

## Cambios realizados

- `prisma/schema.prisma`:
  - Enums `StoreChecklistLevel` (SERVICIO, ADMINISTRADOR) y `StoreChecklistStatus` (HECHO, NO).
  - `StoreChecklistBlock` (`store_checklist_blocks`): plantilla de cada bloque, con clave, nivel, nombre, horario opcional, orden y actividades `{ id, title, minutes }`.
  - `StoreChecklistMark` (`store_checklist_marks`): una fila por actividad marcada, por tienda y día local. Guarda estado, nota, quién (email y nombre de la cuenta) y cuándo, más el título y el bloque tal como estaban. Es única por tienda + día + bloque + actividad.
- Módulo nuevo `src/store-checklists/`:
  - `StoreChecklistTemplatesService`:
    - La primera consulta carga la plantilla del Excel: Servicio con Apertura (27) y Cierre (14); Administrador con Mañana 10–12 (11), Mediodía 12–2 (10) y Tarde 2–7 (6).
    - Guardar valida el horario, los ids y los límites.
  - `StoreChecklistsService`:
    - Hoja del día: la tienda solo ve la suya; Admin y Finanzas eligen tienda y día.
    - Marcar: solo la tienda, solo hoy. Un "No" exige nota. `null` desmarca.
    - Semana lunes–domingo por tienda, con hecho / no / total por nivel.
    - Recordatorios para la campana: el bloque con horario que empieza en 15 min o está en curso, mientras le falte algo.
    - Los "No" de los últimos 2 días para Admin y Finanzas.
  - Endpoints:
    - `GET /store-checklists/day`, `PUT /store-checklists/day/marks`, `GET /store-checklists/week`.
    - `GET`, `PUT` y `DELETE /store-checklists/templates[/:key]`.
- Permisos: módulo `dashboard.listas-chequeo` para SUPER_ADMIN, FINANZAS y VENDEDOR, también en el script de backfill.
- Campana (`NotificationsService`), nuevo tipo `chequeo`:
  - Tienda: "Se acerca el chequeo de Mediodía" y luego "Es hora del chequeo de Mediodía · faltan 6 de 10". Cada fase cuenta como otra notificación sin leer. Lleva a la lista en ese bloque.
  - Admin y Finanzas: "{tienda}: no se pudo «actividad»", con la nota. Lleva al detalle de ese día.
  - Solo llega a quien tiene el módulo habilitado.
- Tests:
  - Servicio de listas y de plantillas.
  - Campana: recordatorios, avisos de "No" y módulo deshabilitado.

## Razones del cambio

Las tiendas tienen dos niveles, Servicio y Administrador, y una sola cuenta por tienda. Por eso las dos listas se ven con la misma cuenta, sin PIN, y quién marcó se toma de la cuenta. Las columnas E/G del papel no se usan; cada actividad queda en Hecho o No.

La plantilla vive en Mongo y no en código para que Admin y Finanzas la ajusten sin redeploy. Las marcas guardan su propio título para que el historial no cambie si se edita la plantilla.

## Resultado final

- `tsc` sin errores.
- vitest: 37 archivos y 266 tests en verde.
- oxlint limpio.
- Probado con los servicios reales sobre repositorios en memoria y el panel en el navegador.
