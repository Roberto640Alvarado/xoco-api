// Cajas de bombones — pura, para que Conteo, Registro, Kardex y el detalle del
// ticket usen la misma regla y se pueda probar sin Odoo.
//
// En el POS una caja (ej. "6 Unid.") se vende como UNA línea: la caja × N.
// Los sabores que se escogieron van dentro de la línea, por caja, en
// `qty_combo_dict` ({ "<id de combo.products>": "<cuántos>" }). Odoo, al
// cerrar la venta, descuenta del inventario la caja y cada sabor × N; aquí se
// hace lo mismo.

import type { OdooComboProduct } from '../../odoo/types/odoo-entities.types.js';

/** Sabor de caja (id de combo.products) -> su producto real, solo si Odoo maneja su inventario. */
export type ComboFlavorMap = Map<number, { productId: number; productName: string }>;

export interface BoxFlavorSale {
  productId: number;
  productName: string;
  quantity: number;
}

/** Lee `qty_combo_dict`: id del sabor -> cuántos por caja. Ignora lo que no tenga forma válida. */
export function parseComboDict(raw: string | false | null | undefined): Map<number, number> {
  const result = new Map<number, number>();
  if (!raw) return result;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return result;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return result;
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const id = Number(key);
    const quantity = Number(value);
    if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(quantity) || quantity <= 0) continue;
    result.set(id, (result.get(id) ?? 0) + quantity);
  }
  return result;
}

/** Ids de sabores que aparecen en estas líneas (para pedirlos a Odoo de una vez). */
export function comboFlavorIds(lines: { is_combo_product?: boolean; qty_combo_dict?: string | false }[]): number[] {
  const ids = new Set<number>();
  for (const line of lines) {
    if (!line.is_combo_product) continue;
    for (const id of parseComboDict(line.qty_combo_dict).keys()) ids.add(id);
  }
  return [...ids];
}

/** Arma el mapa de sabores con lo que devolvió Odoo (sin los que no manejan inventario). */
export function toComboFlavorMap(records: OdooComboProduct[]): ComboFlavorMap {
  const map: ComboFlavorMap = new Map();
  for (const record of records) {
    if (!record.manage_inventory || !record.product_id) continue;
    map.set(record.id, { productId: record.product_id[0], productName: record.product_id[1] });
  }
  return map;
}

/** Sabores que salen por `boxes` cajas vendidas (cuántos por caja × cajas). */
export function expandBoxFlavors(
  line: { is_combo_product?: boolean; qty_combo_dict?: string | false },
  boxes: number,
  flavors: ComboFlavorMap,
): BoxFlavorSale[] {
  if (!line.is_combo_product) return [];
  const sales: BoxFlavorSale[] = [];
  for (const [flavorId, perBox] of parseComboDict(line.qty_combo_dict)) {
    const flavor = flavors.get(flavorId);
    if (!flavor) continue;
    sales.push({ productId: flavor.productId, productName: flavor.productName, quantity: Math.round(perBox * boxes * 1000) / 1000 });
  }
  return sales;
}

export interface BoxContentItem {
  productId: number | null;
  productName: string;
  quantity: number;
}

/**
 * Lo que lleva(n) `boxes` caja(s), con TODOS los sabores escogidos (manejen
 * inventario o no): para mostrar el contenido en el ticket y en Registro.
 */
export function boxContents(
  line: { is_combo_product?: boolean; qty_combo_dict?: string | false },
  boxes: number,
  records: Map<number, OdooComboProduct>,
): BoxContentItem[] {
  if (!line.is_combo_product) return [];
  const items: BoxContentItem[] = [];
  for (const [flavorId, perBox] of parseComboDict(line.qty_combo_dict)) {
    const record = records.get(flavorId);
    items.push({
      productId: record?.product_id ? record.product_id[0] : null,
      productName: (record?.product_id ? record.product_id[1] : record?.name)?.replace(/\s+/g, ' ').trim() || `Sabor ${flavorId}`,
      quantity: Math.round(perBox * boxes * 1000) / 1000,
    });
  }
  return items;
}

/** "1 de cada uno: Bayleys, Ron" o "3 Trufa Café, 2 Ron": lo que lleva UNA caja. */
export function describeBox(perBox: BoxContentItem[]): string {
  if (perBox.length === 0) return '';
  const first = perBox[0].quantity;
  if (perBox.length > 1 && perBox.every((item) => item.quantity === first)) {
    return `${first} de cada uno: ${perBox.map((item) => item.productName).join(', ')}`;
  }
  return perBox.map((item) => `${item.quantity} ${item.productName}`).join(', ');
}
