# Inventario: descontar los bombones de las cajas

## Objetivo
Las tiendas reportaron que el inventario de bombones se descuadra: en el POS una caja ("6 Unid.", "15 Unid.", "24 Unid.", "3 Unidades", PY, TEMPORADA) se vende como una sola línea y el panel solo descontaba la caja, no los sabores.

## Lo que hace Odoo
- La línea de la caja (`pos.order.line`, `is_combo_product = true`) guarda los sabores escogidos POR CAJA en `qty_combo_dict` (`{"<id combo.products>": "<cuántos>"}`).
- `combo.products` apunta al producto real (`product_id`) y dice si maneja inventario (`manage_inventory`).
- Al cerrar la venta, el movimiento de inventario (stock.move del picking WH/POS/…) descuenta la caja × N y cada sabor × cuántos por caja × N. Verificado: Tienda/13447 (2 × "6 Unid.", 1 de cada sabor → 2 de cada uno) y Tienda/13245 (2 × "15 Unid.", 3 de cada sabor → 6 de cada uno).
- En diciembre (hasta el 22) se vendieron ~1,750 cajas que el panel no abría.

## Cambios realizados
- `OdooRepository.findPosOrderLines` trae `is_combo_product` y `qty_combo_dict`; nuevo `findComboProducts` (modelo `combo.products`).
- `inventory/utils/combo-boxes.util.ts` (puro, con tests): `parseComboDict`, `comboFlavorIds`, `toComboFlavorMap` (solo sabores con `manage_inventory`) y `expandBoxFlavors`.
- `ComboBoxesService`: lee los sabores de Odoo de una vez por cálculo y los guarda 10 min; si Odoo falla, las cajas descuentan solo la caja (como antes) y se registra el aviso.
- Conteo (`InventoryService.findUnitsSoldSince`): cada caja descuenta la caja y sus sabores × cajas (también pasan por recetas, por si un sabor tuviera).
- Registro y Kardex (`InventoryLedgerService.findSales`): una línea de venta por sabor con el detalle "6 Unid. ×2 · Tienda/13447". Al filtrar por un producto, se traen también todas las líneas de cajas.
- Ventas y reportes de productos no cambian: ahí la caja sigue siendo la caja.

## Resultado final
El panel descuenta igual que el movimiento de inventario de Odoo. La existencia estimada de los bombones baja de golpe (se restan las cajas desde el último conteo): conviene un conteo físico de bombones por tienda.

## Ajuste: ver lo que lleva cada caja
- `ComboBoxesService` y la utilidad pasan a lugares compartidos (`src/odoo/services/combo-boxes.service.ts`, exportado por OdooModule; `src/common/utils/combo-boxes.util.ts`) para usarlos en Inventario y en Tickets. Nuevos `boxContents` (todos los sabores, manejen inventario o no) y `describeBox`.
- Registro/Kardex: la fila de la caja dice lo que lleva cada una, ej. "Tienda/13447 · Por caja: 1 de cada uno: Trufa Cappuccino, Bayleys, …".
- Tickets › detalle (`GET /sales/tickets/:id`): cada línea trae `boxItems` (sabores × cajas, o null). En el panel se ven debajo de la caja, con la etiqueta "Caja de bombones".
