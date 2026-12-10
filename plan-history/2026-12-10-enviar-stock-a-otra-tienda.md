# Enviar stock a otra tienda (API)

## Objetivo

Permitir que un Vendedor cree una solicitud entre tiendas donde su propia tienda surte y otra recibe, sin que la tienda que recibe la haya pedido (lo mismo que ya podía hacer el Admin).

## Cambios realizados

- `StockRequestsService.resolveRequestStore`: si el Vendedor manda `sourcePosConfigId` = su tienda y un `posConfigId` distinto, esa es la tienda que recibe. En cualquier otro caso sigue pidiendo para su propia tienda (lo que mande el cliente se ignora).
- Nuevo `assertCanReceive`: la tienda que recibe tiene que existir y tener Inventario habilitado.
- Swagger del `POST /inventory/requests` y del DTO actualizados.
- Pruebas: envío Centro → Ramblas (despacha Centro, se resta de su inventario, Ramblas recibe), tienda destino inválida o sin Inventario, y que una tienda no pueda "enviar" a nombre de otra.

## Razones del cambio

Cuando los jefes piden mandar stock de una tienda a otra, la tienda que surte necesita registrarlo ella misma para que se le descuenten las unidades al despachar.

## Resultado final

48 pruebas de stock-requests pasan. El flujo después de crear es el mismo de siempre: la que surte prepara y despacha; la que recibe confirma.
