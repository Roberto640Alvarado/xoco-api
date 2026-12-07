# Notificaciones: leídas / no leídas, historial de informes y rediseño

## Objetivo

Mejorar la campana de notificaciones: ver "Todas" o "No leídas", que cada una se marque como leída al abrirla, que la tienda reciba un aviso por cada informe semanal publicado y que ese aviso lleve directo a su informe. Darle mejor diseño.

## Cambios realizados

### API (`xoco-api`)

- Modelo `NotificationRead` (colección `notification_reads`): qué notificación leyó cada usuario (`userId`, `notificationId`, `readAt`). Las notificaciones se siguen calculando al vuelo; solo se guarda la lectura.
- Ids con versión del evento: solicitudes `request-{id}-{estado}-{fecha}`, movimientos `movement-{id}-{estado}`, informes `report-{id}-{fecha de publicación}`. Si el evento cambia (otro estado, se vuelve a publicar), sale como no leída otra vez.
- `GET /notifications` devuelve `read` en cada una y `unread` (el globo).
- `POST /notifications/read` (`{ ids }`) marca las que se abrieron; `POST /notifications/read-all` marca todas las que le salen hoy al usuario y limpia lecturas de más de 90 días.
- Informe semanal: la tienda recibe un aviso por cada informe publicado en los últimos 45 días (máx. 8), no solo el último; el más reciente dice "Ya está tu informe semanal". Cada uno lleva a `/dashboard/informe-semanal?informe={id}`. Si la tienda tiene el informe oculto, no recibe avisos.
- `WeeklyReportsService.recentForNotification` reemplaza `latestForNotification`.
- Pruebas: avisos por informe, leídas/no leídas, nueva versión del evento y "marcar todo".

### Panel (`xoco-app`)

- Campana: el globo cuenta las no leídas.
- Panel rediseñado: encabezado con "N sin leer", filtro "Todas · N" / "No leídas · N" (abre en No leídas si hay), "Marcar todo como leído", agrupado en Hoy / Ayer / Esta semana / Antes.
- Cada notificación dice de qué es (Informe semanal, Solicitud de stock, Inventario) y hace cuánto; ícono por tipo (el informe con su propio ícono, no el del camión); las no leídas resaltadas con punto.
- Al tocar una: se marca como leída al instante y lleva a su pantalla (el informe de esa semana).

## Razones del cambio

El panel solo mostraba lo pendiente sin distinguir lo ya visto, el aviso del informe usaba el ícono de envío y solo se veía el último informe.

## Resultado final

- API: todas las pruebas pasan y `tsc` sin errores. Panel: `tsc` y ESLint sin errores.
- Probado en el navegador con API simulada como Vendedor: globo con 4, abrir el informe (marca leído y lleva a la semana), filtro Todas / No leídas y "Marcar todo como leído".
- Correr `npx prisma generate` en `xoco-api` (nuevo modelo).
