import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosInstance, isAxiosError } from 'axios';
import {
  OdooCredentials,
  OdooJsonRpcError,
  OdooJsonRpcSuccess,
  OdooReadGroupOptions,
  OdooSearchReadOptions,
} from '../types/odoo-common.types.js';
import {
  OdooAccountMove,
  OdooAccountMoveGroup,
  OdooPosConfig,
  OdooPosOrderGroup,
  OdooPosOrder,
  OdooPosOrderLine,
  OdooComboProduct,
  OdooPosPaymentGroup,
  OdooPosPaymentMethod,
  OdooPosSession,
  OdooProduct,
  OdooProductCategory,
} from '../types/odoo-entities.types.js';
import {
  ConcurrencyLimiter,
  ODOO_MAX_CONCURRENT,
  ODOO_MAX_RETRIES,
  ODOO_RETRYABLE_STATUSES,
  retryDelayMs,
  sleep,
} from '../utils/odoo-request-limiter.util.js';

// Error propio, para que OdooService lo traduzca a una excepción de Nest
// en vez de dejar pasar el error crudo de axios/Odoo (ver CLAUDE.md,
// "Manejo de Errores").
export class OdooRequestError extends Error {
  constructor(
    message: string,
    readonly odooCode?: number,
    /** Odoo pidió bajar el ritmo (429/503) y no se recuperó tras reintentar. */
    readonly rateLimited = false,
  ) {
    super(message);
    this.name = 'OdooRequestError';
  }
}

// Único módulo que le habla a Odoo por HTTP — todo lo demás en la API
// pasa por OdooService, nunca directo por aquí ni por axios suelto (ver
// CLAUDE.md, "Repository Pattern" / "Nunca llamar a Odoo directamente...").
@Injectable()
export class OdooRepository {
  private readonly logger = new Logger(OdooRepository.name);
  private readonly http: AxiosInstance;
  private requestId = 0;
  private readonly limiter = new ConcurrencyLimiter(ODOO_MAX_CONCURRENT);

  constructor() {
    this.http = axios.create({ timeout: 15_000 });
  }

  private async executeKw<T>(
    credentials: OdooCredentials,
    model: string,
    method: string,
    args: unknown[],
    kwargs: Record<string, unknown> = {},
  ): Promise<T> {
    const { baseUrl, db, uid, apiKey, lang } = credentials;
    // Todo en el idioma del usuario (ver OdooCredentials.lang); un contexto
    // que mande quien llama (ej. active_test) se respeta.
    if (lang) {
      kwargs = { ...kwargs, context: { lang, ...((kwargs.context as Record<string, unknown> | undefined) ?? {}) } };
    }

    const body = {
      jsonrpc: '2.0',
      method: 'call',
      params: {
        service: 'object',
        method: 'execute_kw',
        args: [db, uid, apiKey, model, method, args, kwargs],
      },
      id: ++this.requestId,
    };
    const response = await this.limiter.run(() => this.postWithRetry<T>(baseUrl, body, `${model}.${method}`));

    if ('error' in response.data) {
      const { code, message } = response.data.error;
      this.logger.error(`Odoo respondió error (${model}.${method}): [${code}] ${message}`);
      throw new OdooRequestError(message, code);
    }

    return response.data.result;
  }

  // Un 429/503 de Odoo se reintenta (ver odoo-request-limiter.util); cualquier
  // otro fallo de red se reporta de una.
  private async postWithRetry<T>(baseUrl: string, body: unknown, label: string) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.http.post<OdooJsonRpcSuccess<T> | OdooJsonRpcError>(baseUrl, body);
      } catch (error) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        const retryable = status !== undefined && ODOO_RETRYABLE_STATUSES.has(status);
        if (retryable && attempt < ODOO_MAX_RETRIES) {
          const retryAfter = isAxiosError(error) ? (error.response?.headers?.['retry-after'] as string | undefined) : undefined;
          const delay = retryDelayMs(attempt, retryAfter);
          this.logger.warn(`Odoo pidió esperar (${label}, HTTP ${status}): reintento ${attempt + 1} en ${delay}ms`);
          await sleep(delay);
          continue;
        }
        const message = error instanceof Error ? error.message : 'Error de red desconocido';
        this.logger.error(`Fallo de red llamando a Odoo (${label}): ${message}`);
        if (retryable) {
          throw new OdooRequestError('Odoo está recibiendo demasiadas consultas en este momento.', undefined, true);
        }
        throw new OdooRequestError(`No se pudo contactar a Odoo: ${message}`);
      }
    }
  }

  private toSearchReadArgs(options: OdooSearchReadOptions = {}) {
    const { domain = [], ...kwargs } = options;
    return { args: [domain], kwargs };
  }

  // ---------------------------------------------------------------------
  // Consultas genéricas de SOLO LECTURA sobre cualquier modelo (las usa el
  // conector MCP de Admin/Finanzas). Solo métodos que no escriben nada.
  // ---------------------------------------------------------------------

  searchReadModel(credentials: OdooCredentials, model: string, options: OdooSearchReadOptions & { fields?: string[] }) {
    const { domain = [], fields, ...kwargs } = options;
    return this.executeKw<Record<string, unknown>[]>(credentials, model, 'search_read', [domain], {
      ...(fields?.length ? { fields } : {}),
      ...kwargs,
    });
  }

  searchCountModel(credentials: OdooCredentials, model: string, domain: unknown[] = []) {
    return this.executeKw<number>(credentials, model, 'search_count', [domain]);
  }

  readGroupModel(
    credentials: OdooCredentials,
    model: string,
    options: OdooReadGroupOptions & { limit?: number; offset?: number },
  ) {
    const { domain = [], fields, groupby, ...kwargs } = options;
    return this.executeKw<Record<string, unknown>[]>(credentials, model, 'read_group', [domain, fields, groupby], {
      lazy: false,
      ...kwargs,
    });
  }

  fieldsGetModel(credentials: OdooCredentials, model: string) {
    return this.executeKw<Record<string, Record<string, unknown>>>(credentials, model, 'fields_get', [], {
      attributes: ['string', 'type', 'relation', 'help', 'selection', 'store'],
    });
  }

  // Idioma del usuario dueño del API key (res.users.lang), ej. "es_MX".
  async findUserLang(credentials: OdooCredentials): Promise<string | null> {
    const users = await this.executeKw<{ lang: string | false }[]>(
      { ...credentials, lang: undefined },
      'res.users',
      'read',
      [[credentials.uid]],
      { fields: ['lang'] },
    );
    return users[0]?.lang || null;
  }

  findProducts(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooProduct[]>(
      credentials,
      'product.product',
      'search_read',
      args,
      {
        fields: [
          'id',
          'display_name',
          'default_code',
          'barcode',
          'categ_id',
          'type',
          'list_price',
          'standard_price',
          'uom_id',
          'qty_available',
          'active',
          'product_tmpl_id',
          'create_date',
          'write_date',
        ],
        limit: 100,
        ...kwargs,
      },
    );
  }

  findCategories(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooProductCategory[]>(
      credentials,
      'product.category',
      'search_read',
      args,
      {
        fields: ['id', 'name', 'complete_name', 'parent_id', 'create_date', 'write_date'],
        limit: 100,
        ...kwargs,
      },
    );
  }

  findPosConfigs(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooPosConfig[]>(
      credentials,
      'pos.config',
      'search_read',
      args,
      {
        fields: [
          'id',
          'name',
          'warehouse_id',
          'picking_type_id',
          'company_id',
          'active',
          'invoice_journal_id',
          'ccf_journal_id',
          'nr_journal_id',
          'fex_journal_id',
          'nc_journal_id',
          'nd_journal_id',
          'anu_journal_id',
          'create_date',
          'write_date',
        ],
        limit: 100,
        ...kwargs,
      },
    );
  }

  findPosSessions(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooPosSession[]>(
      credentials,
      'pos.session',
      'search_read',
      args,
      {
        fields: [
          'id',
          'name',
          'config_id',
          'state',
          'start_at',
          'stop_at',
          'cash_register_balance_start',
          'cash_register_balance_end_real',
          'user_id',
          'create_date',
          'write_date',
        ],
        limit: 100,
        ...kwargs,
      },
    );
  }

  findPosOrders(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooPosOrder[]>(
      credentials,
      'pos.order',
      'search_read',
      args,
      {
        fields: [
          'id',
          'name',
          'session_id',
          'config_id',
          'partner_id',
          'date_order',
          'state',
          'amount_total',
          'amount_tax',
          'amount_paid',
          'amount_return',
          'user_id',
          'company_id',
          'create_date',
          'write_date',
          'pos_reference',
        ],
        limit: 100,
        ...kwargs,
      },
    );
  }

  findPosOrderLines(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooPosOrderLine[]>(
      credentials,
      'pos.order.line',
      'search_read',
      args,
      {
        fields: [
          'id',
          'order_id',
          'product_id',
          'product_uom_id',
          'qty',
          'price_unit',
          'price_subtotal',
          'price_subtotal_incl',
          'discount',
          'full_product_name',
          'create_date',
          'write_date',
          'is_combo_product',
          'qty_combo_dict',
        ],
        limit: 100,
        ...kwargs,
      },
    );
  }

  /** Sabores de las cajas de bombones (combo.products) con su producto real. */
  findComboProducts(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooComboProduct[]>(credentials, 'combo.products', 'search_read', args, {
      fields: ['id', 'name', 'product_id', 'manage_inventory'],
      limit: 500,
      ...kwargs,
    });
  }

  findPosPaymentMethods(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooPosPaymentMethod[]>(
      credentials,
      'pos.payment.method',
      'search_read',
      args,
      {
        fields: ['id', 'name', 'type', 'active', 'company_id', 'create_date', 'write_date'],
        limit: 100,
        ...kwargs,
      },
    );
  }

  // read_group sobre pos.payment (pagos de las órdenes de caja) — mismo
  // mecanismo que readGroupPosOrders/readGroupAccountMoves. Lo usa
  // SalesService.findPaymentMethodsSummary para agrupar por método de
  // pago (Efectivo vs. otros medios).
  readGroupPosPayments(credentials: OdooCredentials, options: OdooReadGroupOptions) {
    const { domain = [], fields, groupby, ...kwargs } = options;
    return this.executeKw<OdooPosPaymentGroup[]>(
      credentials,
      'pos.payment',
      'read_group',
      [domain, fields, groupby],
      { lazy: false, ...kwargs },
    );
  }

  // search_count — total de registros que matchean un domain, sin traer
  // los datos. Se usa para armar `meta.total` en endpoints paginados.
  countPosOrders(credentials: OdooCredentials, domain: unknown[] = []) {
    return this.executeKw<number>(credentials, 'pos.order', 'search_count', [domain]);
  }

  findAccountMoves(credentials: OdooCredentials, options?: OdooSearchReadOptions) {
    const { args, kwargs } = this.toSearchReadArgs(options);
    return this.executeKw<OdooAccountMove[]>(
      credentials,
      'account.move',
      'search_read',
      args,
      {
        fields: [
          'id',
          'journal_id',
          'invoice_user_id',
          'partner_id',
          'commercial_partner_id',
          'pos_order_ids',
          // Variantes `_signed`: una nota de crédito viene en negativo,
          // así que sumarlas deja el monto NETO, igual que la lista de
          // facturas de Odoo.
          'amount_untaxed_signed',
          'amount_total_signed',
        ],
        limit: 100,
        ...kwargs,
      },
    );
  }

  // read_group sobre pos.order — mismo mecanismo que
  // readGroupAccountMoves (ver abajo).
  readGroupPosOrders(credentials: OdooCredentials, options: OdooReadGroupOptions) {
    const { domain = [], fields, groupby, ...kwargs } = options;
    return this.executeKw<OdooPosOrderGroup[]>(
      credentials,
      'pos.order',
      'read_group',
      [domain, fields, groupby],
      { lazy: false, ...kwargs },
    );
  }

  // read_group sobre account.move (facturas) — Odoo agrupa y suma del
  // lado del servidor, igual que cuando se agrupa la lista de facturas en
  // su interfaz. `lazy: false` es lo que hace que cada fila traiga
  // `__count` y todos los groupby resueltos en una sola llamada (con
  // `lazy: true`, el default, Odoo solo expande el primer groupby).
  readGroupAccountMoves(credentials: OdooCredentials, options: OdooReadGroupOptions) {
    const { domain = [], fields, groupby, ...kwargs } = options;
    return this.executeKw<OdooAccountMoveGroup[]>(
      credentials,
      'account.move',
      'read_group',
      [domain, fields, groupby],
      { lazy: false, ...kwargs },
    );
  }
}
