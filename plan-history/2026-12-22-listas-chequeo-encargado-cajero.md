# Listas de chequeo: Encargado y Cajero

## Objetivo
Agregar las hojas "Lista de Chequeo Encargado" y "Lista de Chequeo de Cajero" como dos listas más, con su opción en el submenú.

## Cambios realizados
- xoco-api
  - `StoreChecklistLevel` suma `ENCARGADO` y `CAJERO` (`npx prisma generate`).
  - `store-checklist.const.ts`: `CHECKLIST_LEVELS`, etiquetas, `CHECKLIST_LEVEL_SLUG` y la plantilla inicial de las dos hojas:
    - Encargado › Actividades: 22 actividades con sus minutos (Time; la última sin minutos porque no se veían en la captura).
    - Cajero › Apertura: 13 actividades (la hoja no trae minutos).
  - La plantilla se carga por lista: si una lista no tiene bloques (Encargado y Cajero al estrenar), se cargan solo los suyos; lo ya editado de Servicio y Administrador no se toca. Para que no vuelva a cargarse sola, no se puede quitar el último bloque de una lista.
  - Máximo de bloques en total: 20 → 40.
  - Semana: cada casilla trae también `encargado` y `cajero`. Campana: los links usan el slug de cada lista.
  - Tests actualizados (carga por lista, último bloque, semana).
- xoco-app
  - Submenú: Encargado (`/dashboard/listas-chequeo/encargado`) y Cajero (`/dashboard/listas-chequeo/cajero`), mismo permiso `dashboard.listas-chequeo`.
  - `checklist-format.ts`: `CHECKLIST_LEVELS`, `LEVEL_SLUG`, `LEVEL_ICON`, `LEVEL_DESCRIPTION` y `levelCount` (reemplaza los `servicio : administrador` de la cuadrícula, KPIs y Excel).
  - Permisos: el módulo dice que incluye las cuatro listas.

## Notas
- Como en Servicio y Administrador, las columnas E/G del papel no se usan: cada actividad queda en Hecho o No.
- La última actividad de Encargado ("…que los empleados coman a la hora establecida") la completó el usuario.
