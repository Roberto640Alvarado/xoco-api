import { describe, expect, it } from 'vitest';
import { boxContents, comboFlavorIds, describeBox, expandBoxFlavors, parseComboDict, toComboFlavorMap } from '../../common/utils/combo-boxes.util.js';
import type { OdooComboProduct } from '../../odoo/types/odoo-entities.types.js';

// Orden real Tienda/13447 (CENTRIKA, 22 dic 2026): 2 cajas "6 Unid." con un
// bombón de cada sabor. Odoo descontó 2 de cada sabor y 2 cajas.
const BOX_LINE = {
  is_combo_product: true,
  qty_combo_dict: '{"106":"1","109":"1","141":"1","142":"1","149":"1","150":"1"}',
};

const FLAVORS = toComboFlavorMap([
  { id: 106, name: 'Trufa Cappuccino', product_id: [245, 'Trufa Cappuccino'], manage_inventory: true },
  { id: 109, name: 'Bayleys', product_id: [205, 'Bayleys'], manage_inventory: true },
  { id: 141, name: 'Roca  Oscura', product_id: [250, 'Roca  Oscura'], manage_inventory: true },
  { id: 142, name: 'Ron', product_id: [206, 'Ron'], manage_inventory: true },
  { id: 149, name: 'Trufa Leche', product_id: [243, 'Trufa Leche'], manage_inventory: true },
  { id: 150, name: 'Trufa Oscura', product_id: [242, 'Trufa Oscura'], manage_inventory: false },
]);

describe('cajas de bombones', () => {
  it('lee los sabores por caja e ignora lo que no tiene forma válida', () => {
    expect([...parseComboDict('{"106":"2","109":3,"x":"1","110":"0","111":"-1"}')]).toEqual([
      [106, 2],
      [109, 3],
    ]);
    expect(parseComboDict('no es json').size).toBe(0);
    expect(parseComboDict(false).size).toBe(0);
  });

  it('pide a Odoo solo los sabores de las líneas que son cajas', () => {
    expect(comboFlavorIds([BOX_LINE, { is_combo_product: false, qty_combo_dict: '{"999":"1"}' }, {}])).toEqual([106, 109, 141, 142, 149, 150]);
  });

  it('2 cajas descuentan cada sabor × 2; los sabores sin inventario en Odoo no se descuentan', () => {
    expect(expandBoxFlavors(BOX_LINE, 2, FLAVORS)).toEqual([
      { productId: 245, productName: 'Trufa Cappuccino', quantity: 2 },
      { productId: 205, productName: 'Bayleys', quantity: 2 },
      { productId: 250, productName: 'Roca  Oscura', quantity: 2 },
      { productId: 206, productName: 'Ron', quantity: 2 },
      { productId: 243, productName: 'Trufa Leche', quantity: 2 },
    ]);
  });

  it('una línea que no es caja no saca sabores', () => {
    expect(expandBoxFlavors({ is_combo_product: false, qty_combo_dict: BOX_LINE.qty_combo_dict }, 2, FLAVORS)).toEqual([]);
  });

  it('contenido de la caja para el ticket y Registro: todos los sabores, con nombre limpio', () => {
    const records = new Map<number, OdooComboProduct>([
      [141, { id: 141, name: 'Roca  Oscura', product_id: [250, 'Roca  Oscura'], manage_inventory: true }],
      [142, { id: 142, name: 'Ron', product_id: [206, 'Ron'], manage_inventory: false }],
    ]);
    const line = { is_combo_product: true, qty_combo_dict: '{"141":"1","142":"1"}' };
    expect(boxContents(line, 2, records)).toEqual([
      { productId: 250, productName: 'Roca Oscura', quantity: 2 },
      { productId: 206, productName: 'Ron', quantity: 2 },
    ]);
    expect(describeBox(boxContents(line, 1, records))).toBe('1 de cada uno: Roca Oscura, Ron');
    expect(describeBox([{ productId: 1, productName: 'Trufa Café', quantity: 3 }, { productId: 2, productName: 'Ron', quantity: 2 }])).toBe('3 Trufa Café, 2 Ron');
  });
});
