import { describe, expect, it } from 'vitest';
import { summarizeKardex } from '../services/mcp-tools.service.js';

const line = (type: string, quantityIn: number, quantityOut: number, balance: number) => ({
  storeDate: '2026-12-10',
  occurredAt: '2026-12-10T18:00:00.000Z',
  type,
  concept: type,
  reference: 'ref',
  registeredBy: type === 'VENTA' ? null : 'admin@xoco.sv',
  quantityIn,
  quantityOut,
  adjustment: null,
  balance,
});

const data = {
  posConfigId: 1,
  storeName: 'CENTRIKA',
  dateFrom: '2026-12-01',
  dateTo: '2026-12-22',
  products: [
    {
      productId: 10,
      productName: ' Bombón Pacamara ',
      categoryName: 'Bombones',
      unit: 'unidad',
      openingBalance: 20,
      closingBalance: 23,
      totalIn: 10,
      totalOut: 7,
      totalAdjustment: 0,
      rows: [line('VENTA', 0, 5, 15), line('MERMA', 0, 2, 13), line('ENTRADA', 10, 0, 23)],
    },
    { productId: 11, productName: 'Barra 70%', categoryName: 'Barras', unit: 'unidad', openingBalance: 0, closingBalance: 0, totalIn: 0, totalOut: 0, totalAdjustment: 0, rows: [] },
  ],
};

describe('summarizeKardex', () => {
  it('trae una fila por producto con las salidas por tipo y deja fuera los que no tienen nada', () => {
    const result = summarizeKardex(data, {});
    expect(result.productos).toBe(1);
    expect(result.filas).toEqual([['Bombón Pacamara', 10, 'Bombones', 'unidad', 20, 10, 5, 2, 0, 0, 0, 0, 23]]);
    expect(result.lineas).toBeUndefined();
  });

  it('con detalle y tipo trae solo esas líneas, con quién las registró', () => {
    const result = summarizeKardex(data, { detalle: true, tipo: 'MERMA' });
    expect(result.lineas).toEqual({ 'Bombón Pacamara': [['2026-12-10', 'MERMA', 'ref', 'admin@xoco.sv', 0, 2, null, 13]] });
  });

  it('incluye los productos sin movimiento si se pide', () => {
    expect(summarizeKardex(data, { incluirSinMovimiento: true }).productos).toBe(2);
    expect(summarizeKardex(data, { buscar: 'barra', incluirSinMovimiento: true }).productos).toBe(1);
  });
});
