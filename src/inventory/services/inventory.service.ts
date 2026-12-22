import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { OdooService } from '../../odoo/services/odoo.service.js';
import { fetchAllOdooPages } from '../../common/utils/odoo-pagination.util.js';
import { isWeightUom } from '../../common/utils/product-uom.util.js';
import { productCategoryName } from '../../common/utils/product-category.util.js';
import { toOdooDateTime } from '../../common/utils/store-date.util.js';
import { OdooPosOrderState } from '../../odoo/enums/odoo-pos-order.enum.js';
import { InventoryRepository } from '../repositories/inventory.repository.js';
import { InventoryMovementsRepository } from '../repositories/inventory-movements.repository.js';
import { UpsertInventoryBulkDto } from '../dto/upsert-inventory-bulk.dto.js';
import { InventoryItemDoc, InventorySavedItemDoc } from '../doc/inventory.doc.js';
import { InventoryMovementType, StoreInventoryItem, StoreInventoryMovement } from '../../generated/prisma/index.js';
import { RecipesService } from '../../recipes/services/recipes.service.js';
import { RecipeMap, expandSale } from '../../recipes/utils/expand-recipes.util.js';
import { ComboBoxesService } from '../../odoo/services/combo-boxes.service.js';
import { expandBoxFlavors } from '../../common/utils/combo-boxes.util.js';

// Una línea vendida en Odoo desde cierta fecha — ver findUnitsSoldSince.
interface SoldLine {
  productId: number;
  qty: number;
  // Formato naive de Odoo ("YYYY-MM-DD HH:mm:ss", siempre UTC) — se
  // compara como STRING contra el mismo formato (ver estimateQuantity),
  // nunca se parsea a Date, porque así ordena igual que Odoo sin
  // depender de que el runtime entienda el formato naive.
  dateOrder: string;
}

// El conteo físico vale desde la hora en que se CONTÓ (countedAt), no desde
// que se guardó; los conteos anteriores a ese campo usan updatedAt.
export function countedAtOf(item: StoreInventoryItem): Date {
  return item.countedAt ?? item.updatedAt;
}

const MAX_COUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 2 * 60 * 1000;

// Hora del conteo que manda el cliente: ahora si no viene; nunca futura ni
// de hace más de 7 días (un error de fecha movería todo el estimado).
function resolveCountedAt(value: string | undefined): Date {
  if (!value) return new Date();
  const countedAt = new Date(value);
  const now = Date.now();
  if (countedAt.getTime() > now + FUTURE_TOLERANCE_MS) {
    throw new BadRequestException('La hora del conteo no puede ser en el futuro.');
  }
  if (countedAt.getTime() < now - MAX_COUNT_AGE_MS) {
    throw new BadRequestException('La hora del conteo no puede ser de hace más de 7 días.');
  }
  return countedAt;
}

// Primer tramo del módulo Inventario (ver plan-history): inventario
// INICIAL por tienda, capturado a mano por Finanzas. Vive enteramente en
// nuestra base — el API key de Odoo es de solo lectura, así que no hay
// forma de escribir esto en Odoo como pide el diagrama del negocio ("CARGA
// EN ODOO COMO INVENTARIO INICIAL"). `estimatedQuantity` ya descuenta
// ventas (desde Odoo) y mermas/regalías/degustaciones CONFIRMADAS, y ya
// SUMA las entradas (envíos planta→tienda) CONFIRMADAS — todo desde
// InventoryMovementsRepository (segundo y tercer tramo). El Kardex por
// tienda vive en InventoryKardexService, con el mismo criterio de saldo.
@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    private readonly inventoryRepository: InventoryRepository,
    private readonly inventoryMovementsRepository: InventoryMovementsRepository,
    private readonly odooService: OdooService,
    private readonly recipesService: RecipesService,
    private readonly comboBoxes: ComboBoxesService,
  ) {}

  // Todo lo vendido (pos.order.line, vía sus pos.order de esta tienda)
  // desde `sinceDate` en adelante — la mitad confiable del estimado de
  // Inventario (a diferencia de stock.quant, esto SÍ coincide con la
  // realidad, ver plan-history 2026-10-02). Se excluyen las órdenes
  // canceladas (mismo criterio que SalesService). Se trae UNA vez desde
  // la fecha más antigua entre los productos ya contados de la tienda —
  // findItemsForStore filtra por producto en memoria contra el propio
  // `updatedAt` de cada uno, en vez de pedir esto producto por producto.
  // Las ventas de productos con receta salen ya como consumo de sus
  // ingredientes (ver RecipesService / expandSale), y una caja de bombones
  // descuenta la caja y cada sabor escogido × cajas (ver ComboBoxesService),
  // igual que el movimiento de inventario de Odoo.
  private async findUnitsSoldSince(posConfigId: number, sinceDate: Date, recipes: RecipeMap): Promise<SoldLine[]> {
    const orders = await fetchAllOdooPages(
      (options) => this.odooService.findPosOrders(options),
      [
        ['config_id', '=', posConfigId],
        ['date_order', '>=', toOdooDateTime(sinceDate.getTime())],
        ['state', '!=', OdooPosOrderState.CANCEL],
      ],
      'InventoryService.findUnitsSoldSince (órdenes)',
      this.logger,
    );
    if (orders.length === 0) return [];

    const dateOrderByOrderId = new Map(orders.map((order) => [order.id, order.date_order]));
    const lines = await fetchAllOdooPages(
      (options) => this.odooService.findPosOrderLines(options),
      [['order_id', 'in', orders.map((order) => order.id)]],
      'InventoryService.findUnitsSoldSince (líneas)',
      this.logger,
    );

    const flavors = await this.comboBoxes.flavorsFor(lines);
    const soldLines: SoldLine[] = [];
    for (const line of lines) {
      if (!line.product_id || !line.order_id) continue;
      const dateOrder = dateOrderByOrderId.get(line.order_id[0]) ?? '';
      for (const sale of expandSale(line.product_id[0], line.qty, recipes)) {
        soldLines.push({ productId: sale.productId, qty: sale.quantity, dateOrder });
      }
      for (const flavor of expandBoxFlavors(line, line.qty, flavors)) {
        for (const sale of expandSale(flavor.productId, flavor.quantity, recipes)) {
          soldLines.push({ productId: sale.productId, qty: sale.quantity, dateOrder });
        }
      }
    }
    return soldLines;
  }

  // `saved.quantity` (lo que se contó físicamente) menos lo vendido desde
  // ESE conteo en particular, menos las mermas/regalías/degustaciones ya
  // CONFIRMADAS desde esa misma fecha, MÁS las entradas (envíos
  // planta→tienda) ya CONFIRMADAS desde esa misma fecha (ver
  // InventoryMovementsRepository.findConfirmedSince) — null si el
  // producto nunca se ha contado. ENTRADA es el único tipo que suma en
  // vez de restar (ver movedSinceThisCount abajo); usa
  // `receivedQuantity` (lo que la tienda confirmó recibir de una
  // solicitud) cuando existe, y si no cae en `quantity`.
  private estimateQuantity(
    saved: StoreInventoryItem | undefined,
    soldLinesByProduct: Map<number, SoldLine[]>,
    movementsByProduct: Map<number, StoreInventoryMovement[]>,
  ): number | null {
    if (!saved) return null;
    const countedAt = countedAtOf(saved);
    const sinceThisCount = toOdooDateTime(countedAt.getTime());
    const soldSinceThisCount = (soldLinesByProduct.get(saved.productId) ?? [])
      .filter((line) => line.dateOrder >= sinceThisCount)
      .reduce((sum, line) => sum + line.qty, 0);
    const movedSinceThisCount = (movementsByProduct.get(saved.productId) ?? [])
      .filter((movement) => movement.occurredAt >= countedAt)
      .reduce((sum, movement) => {
        const amount = movement.receivedQuantity ?? movement.quantity;
        return movement.type === InventoryMovementType.ENTRADA ? sum - amount : sum + amount;
      }, 0);
    return saved.quantity - soldSinceThisCount - movedSinceThisCount;
  }

  // Catálogo completo de Odoo (activo) cruzado con lo ya capturado en
  // Mongo para esta tienda. La existencia de Odoo (stock.quant) NO se usa:
  // Odoo solo ve las ventas del POS, nunca las entradas ni los ajustes, así
  // que sus cantidades quedan negativas y no sirven ni de referencia. Se
  // trae TODO el catálogo, sin importar si el producto ya tiene cantidad
  // guardada o no, para que Finanzas vea de una vez qué falta por contar.
  async findItemsForStore(posConfigId: number): Promise<InventoryItemDoc[]> {
    const [products, savedItems, recipes] = await Promise.all([
      fetchAllOdooPages(
        (options) => this.odooService.findProducts(options),
        [],
        'InventoryService.findItemsForStore (productos)',
        this.logger,
      ),
      this.inventoryRepository.findManyForStore(posConfigId),
      this.recipesService.findRecipeMap(posConfigId),
    ]);

    const savedByProductId = new Map(savedItems.map((item) => [item.productId, item]));

    // Una sola consulta de ventas desde el conteo MÁS ANTIGUO de la
    // tienda — cada producto filtra de ahí lo que le corresponde según
    // su propio `updatedAt` en estimateQuantity.
    const earliestCountedAt = savedItems.length
      ? new Date(Math.min(...savedItems.map((item) => countedAtOf(item).getTime())))
      : null;
    const [soldLines, confirmedMovements] = await Promise.all([
      earliestCountedAt ? this.findUnitsSoldSince(posConfigId, earliestCountedAt, recipes) : Promise.resolve([]),
      earliestCountedAt
        ? this.inventoryMovementsRepository.findConfirmedSince(posConfigId, earliestCountedAt)
        : Promise.resolve([]),
    ]);
    const soldLinesByProduct = new Map<number, SoldLine[]>();
    for (const line of soldLines) {
      const list = soldLinesByProduct.get(line.productId) ?? [];
      list.push(line);
      soldLinesByProduct.set(line.productId, list);
    }
    const movementsByProduct = new Map<number, StoreInventoryMovement[]>();
    for (const movement of confirmedMovements) {
      const list = movementsByProduct.get(movement.productId) ?? [];
      list.push(movement);
      movementsByProduct.set(movement.productId, list);
    }

    return products
      .map((product): InventoryItemDoc => {
        const saved = savedByProductId.get(product.id);
        const recipe = recipes.get(product.id);
        return {
          productId: product.id,
          productName: product.display_name,
          categoryName: productCategoryName(product.categ_id),
          unit: isWeightUom(product.uom_id) ? 'kg' : 'unidad',
          quantity: saved ? saved.quantity : null,
          // Un producto con receta no lleva existencia: lo que baja son sus ingredientes.
          estimatedQuantity: recipe ? null : this.estimateQuantity(saved, soldLinesByProduct, movementsByProduct),
          recipe: recipe ? { components: recipe.components } : null,
          countedAt: saved ? countedAtOf(saved) : null,
          updatedAt: saved ? saved.updatedAt : null,
          updatedByEmail: saved ? saved.updatedByEmail : null,
        };
      })
      .sort((a, b) => a.productName.localeCompare(b.productName));
  }

  async upsertBulk(
    posConfigId: number,
    dto: UpsertInventoryBulkDto,
    updatedByEmail: string,
  ): Promise<InventorySavedItemDoc[]> {
    const countedAt = resolveCountedAt(dto.countedAt);
    // Cantidad que había guardada justo antes — para el historial de
    // conteos (Registro de entradas y salidas).
    const previous = new Map(
      (await this.inventoryRepository.findManyForStore(posConfigId)).map((item) => [item.productId, item.quantity]),
    );
    const saved = await this.inventoryRepository.upsertMany(
      dto.entries.map((entry) => ({
        posConfigId,
        productId: entry.productId,
        quantity: entry.quantity,
        countedAt,
        updatedByEmail,
      })),
    );

    await this.inventoryRepository.createCountLogs(
      dto.entries.map((entry) => ({
        posConfigId,
        productId: entry.productId,
        quantity: entry.quantity,
        previousQuantity: previous.get(entry.productId) ?? null,
        countedByEmail: updatedByEmail,
        countedAt,
      })),
    );

    return saved.map((item) => ({
      id: item.id,
      posConfigId: item.posConfigId,
      productId: item.productId,
      quantity: item.quantity,
      updatedAt: item.updatedAt,
      updatedByEmail: item.updatedByEmail,
    }));
  }
}
