# Listas de chequeo: links de la campana al submenú

## Objetivo

Que las notificaciones de las listas de chequeo lleven a la nueva opción del menú de cada lista (Servicio o Administrador).

## Cambios realizados

- `NotificationsService`:
  - El recordatorio de la tienda lleva a `/dashboard/listas-chequeo/<servicio|administrador>#bloque-<clave>`.
  - El aviso de "No" para Admin y Finanzas lleva a `/dashboard/listas-chequeo/<servicio|administrador>?tienda=&fecha=`.
- Test actualizado.

## Razones del cambio

En el panel, "Listas de chequeo" pasó a ser un submenú con una pantalla por lista.

## Resultado final

Los tests de notificaciones y de listas de chequeo pasan (22).
