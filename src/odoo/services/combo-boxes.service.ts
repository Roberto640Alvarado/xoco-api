import { Injectable, Logger } from '@nestjs/common';
import { OdooService } from './odoo.service.js';
import type { OdooComboProduct } from '../types/odoo-entities.types.js';
import { comboFlavorIds, toComboFlavorMap, type ComboFlavorMap } from '../../common/utils/combo-boxes.util.js';

const CACHE_MS = 10 * 60 * 1000;

/**
 * Sabores de las cajas de bombones (combo.products de Odoo) con su producto
 * real, para que el inventario descuente cada bombón vendido en una caja.
 * Se guardan unos minutos: cambian poco y se piden en cada cálculo.
 */
@Injectable()
export class ComboBoxesService {
  private readonly logger = new Logger(ComboBoxesService.name);
  private cache = new Map<number, { record: OdooComboProduct; expiresAt: number }>();

  constructor(private readonly odooService: OdooService) {}

  /** Sabores que mueven inventario (para descontar), de los que aparecen en estas líneas. */
  async flavorsFor(lines: { is_combo_product?: boolean; qty_combo_dict?: string | false }[]): Promise<ComboFlavorMap> {
    return toComboFlavorMap([...(await this.recordsFor(lines)).values()]);
  }

  /** Todos los sabores (con su nombre) que aparecen en estas líneas, por id de combo.products. */
  async recordsFor(lines: { is_combo_product?: boolean; qty_combo_dict?: string | false }[]): Promise<Map<number, OdooComboProduct>> {
    const ids = comboFlavorIds(lines);
    if (ids.length === 0) return new Map();
    const now = Date.now();
    const missing = ids.filter((id) => (this.cache.get(id)?.expiresAt ?? 0) <= now);
    if (missing.length > 0) {
      try {
        const records = await this.odooService.findComboProducts({ domain: [['id', 'in', missing]], limit: missing.length });
        for (const record of records) this.cache.set(record.id, { record, expiresAt: now + CACHE_MS });
      } catch (error) {
        // Sin los sabores el inventario no se cae: las cajas descuentan solo la caja, como antes.
        this.logger.warn(`No se pudieron leer los sabores de las cajas de bombones: ${(error as Error).message}`);
      }
    }
    const records = new Map<number, OdooComboProduct>();
    for (const id of ids) {
      const record = this.cache.get(id)?.record;
      if (record) records.set(id, record);
    }
    return records;
  }
}
