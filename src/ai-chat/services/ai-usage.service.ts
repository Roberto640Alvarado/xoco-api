import { Injectable, Logger } from '@nestjs/common';
import { Prisma, Role, User } from '../../generated/prisma/index.js';
import { UsersService } from '../../users/services/users.service.js';
import { AiProviderKey } from '../providers/provider.types.js';
import { AiUsageRepository } from '../repositories/ai-usage.repository.js';
import { AiUsageResetsRepository } from '../repositories/ai-usage-resets.repository.js';
import { AiKeyHistoryRepository } from '../repositories/ai-key-history.repository.js';
import { AiKeysRepository } from '../repositories/ai-keys.repository.js';
import { estimateCost } from '../utils/ai-pricing.util.js';
import { FindAiUsageQueryDto } from '../dto/find-ai-usage-query.dto.js';

const STORE_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador' });

export interface RecordUsageInput {
  user: User;
  provider: AiProviderKey;
  model: string;
  inputTokens: number;
  outputTokens: number;
  steps: number;
  toolCalls: number;
  status: 'OK' | 'ERROR' | 'DETENIDA';
  errorMessage?: string | null;
  durationMs: number;
  /** Costo ya calculado (la voz tiene precios de audio aparte). Si falta, se estima con el precio del modelo. */
  costUsd?: number;
}

/** Inicio del día local de El Salvador (UTC-6) en UTC. */
function localDayStart(date: string): Date {
  return new Date(`${date}T06:00:00.000Z`);
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

const round = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

const PROVIDERS: AiProviderKey[] = ['claude', 'openai'];

/** Lo gastado con una llave: desde que se guardó (from) hasta que se cambió (to; null = la actual). */
export interface AiKeyPeriodDoc {
  provider: AiProviderKey;
  /** Últimos 4 de la llave; null = la llave del servidor (o una anterior que no quedó registrada). */
  last4: string | null;
  from: Date | null;
  to: Date | null;
  current: boolean;
  savedByEmail: string | null;
  costUsd: number;
  queries: number;
}

// Gasto de Xoco IA: registra cada pregunta con su costo estimado y arma el
// resumen (por día, por IA y por usuario) para la pantalla de Gasto.
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(
    private readonly repository: AiUsageRepository,
    private readonly resetsRepository: AiUsageResetsRepository,
    private readonly keyHistory: AiKeyHistoryRepository,
    private readonly keysRepository: AiKeysRepository,
    private readonly usersService: UsersService,
  ) {}

  /** Quienes pueden usar Xoco IA: los Super admin activos. Si falla, el Gasto sale igual. */
  private async adminUsers(): Promise<User[]> {
    try {
      return (await this.usersService.findAll()).filter((user) => user.role === Role.SUPER_ADMIN && user.isActive);
    } catch (error) {
      this.logger.warn(`No se pudo leer la lista de administradores para el Gasto: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  /** Anota en el historial que se guardó (o se quitó, last4 null) la llave de un proveedor. */
  async recordKeyChange(provider: AiProviderKey, last4: string | null, email: string, resetUsage: boolean): Promise<void> {
    await this.ensureKeyHistory(provider);
    await this.keyHistory.create({ provider, last4, savedByEmail: email, resetUsage });
  }

  /**
   * Gasto de cada llave de cada IA, de la actual a la más antigua, de todo el
   * tiempo (no depende del período elegido). Lo anterior a la primera llave
   * registrada sale como "llaves anteriores" (last4 null, from null). Una IA
   * sin ninguna llave registrada no tiene llave "en uso": si tuvo consultas,
   * salen como un tramo sin llave (last4, from y to null, current false).
   */
  async keyPeriods(provider?: AiProviderKey): Promise<AiKeyPeriodDoc[]> {
    const periods: AiKeyPeriodDoc[] = [];
    for (const key of provider ? [provider] : PROVIDERS) {
      const history = await this.ensureKeyHistory(key);
      const ranges: Omit<AiKeyPeriodDoc, 'costUsd' | 'queries'>[] = [];
      if (history.length === 0) {
        ranges.push({ provider: key, last4: null, from: null, to: null, current: false, savedByEmail: null });
      } else {
        ranges.push({ provider: key, last4: null, from: null, to: history[0].savedAt, current: false, savedByEmail: null });
        history.forEach((entry, index) => {
          const next = history[index + 1];
          ranges.push({ provider: key, last4: entry.last4 ?? null, from: entry.savedAt, to: next?.savedAt ?? null, current: !next, savedByEmail: entry.savedByEmail });
        });
      }
      const sums = await Promise.all(
        ranges.map((range) =>
          this.repository.sum({ provider: key, createdAt: { ...(range.from ? { gte: range.from } : {}), ...(range.to ? { lt: range.to } : {}) } }),
        ),
      );
      ranges.forEach((range, index) => {
        const { costUsd, queries } = sums[index];
        // El tramo sin llave (antes de la primera registrada, o una IA sin llaves) solo se muestra si tuvo consultas.
        if (!range.from && !range.current && queries === 0) return;
        periods.push({ ...range, costUsd: round(costUsd), queries });
      });
    }
    return periods.sort((a, b) => Number(b.current) - Number(a.current) || (b.from?.getTime() ?? 0) - (a.from?.getTime() ?? 0));
  }

  /**
   * Las llaves guardadas antes de que existiera el historial no tienen fila:
   * la primera vez se registra la llave actual del panel con la fecha en que
   * se guardó, para que lo de antes quede como "llaves anteriores".
   */
  private async ensureKeyHistory(provider: AiProviderKey) {
    const history = await this.keyHistory.findByProvider(provider);
    if (history.length > 0) return history;
    const stored = await this.keysRepository.findByProvider(provider);
    if (!stored) return history;
    await this.keyHistory.create({ provider, last4: stored.last4, savedByEmail: stored.updatedByEmail, resetUsage: false, savedAt: stored.updatedAt });
    return this.keyHistory.findByProvider(provider);
  }

  /** El Gasto de este proveedor empieza de cero desde ahora (no borra el historial). */
  async resetCounter(provider: AiProviderKey, email: string): Promise<void> {
    await this.resetsRepository.upsert(provider, email);
  }

  async record(input: RecordUsageInput): Promise<void> {
    try {
      await this.repository.create({
        provider: input.provider,
        model: input.model,
        userId: input.user.id,
        userEmail: input.user.email,
        userName: input.user.name ?? null,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        costUsd: input.costUsd ?? estimateCost(input.provider, input.model, input.inputTokens, input.outputTokens),
        steps: input.steps,
        toolCalls: input.toolCalls,
        status: input.status,
        errorMessage: input.errorMessage ?? null,
        durationMs: input.durationMs,
      });
    } catch (error) {
      // El registro de gasto nunca debe romper la respuesta del chat.
      this.logger.error('No se pudo registrar el uso de Xoco IA', error instanceof Error ? error.stack : String(error));
    }
  }

  async find(query: FindAiUsageQueryDto) {
    const today = STORE_DATE.format(new Date());
    const dateTo = query.dateTo ?? today;
    const dateFrom = query.dateFrom ?? `${dateTo.slice(0, 7)}-01`;
    // Sin el filtro de usuario: así la lista de usuarios (para el filtro y el
    // ranking) siempre trae a todos los del período.
    const baseWhere: Prisma.AiUsageLogWhereInput = {
      createdAt: { gte: localDayStart(dateFrom), lt: localDayStart(addDays(dateTo, 1)) },
      ...(query.provider ? { provider: query.provider } : {}),
    };
    // Con alcance 'actual' (por defecto), las consultas de un proveedor anteriores
    // a su reinicio de contador no cuentan; con 'todo', sí (historial completo).
    const resets = await this.resetsRepository.findAll();
    const scope = query.alcance ?? 'actual';
    if (scope === 'actual' && resets.length > 0) {
      baseWhere.NOT = { OR: resets.map((reset) => ({ provider: reset.provider, createdAt: { lt: reset.resetAt } })) };
    }
    const where: Prisma.AiUsageLogWhereInput = { ...baseWhere, ...(query.userId ? { userId: query.userId } : {}) };
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const [allRows, items, total, keyPeriods, admins] = await Promise.all([
      this.repository.findForSummary(baseWhere),
      this.repository.findPage(where, (page - 1) * limit, limit),
      this.repository.count(where),
      this.keyPeriods(query.provider),
      this.adminUsers(),
    ]);

    const byDay = new Map<string, { date: string; costUsd: number; queries: number; claude: number; openai: number }>();
    for (let day = dateFrom; day <= dateTo; day = addDays(day, 1)) {
      byDay.set(day, { date: day, costUsd: 0, queries: 0, claude: 0, openai: 0 });
      if (byDay.size > 400) break;
    }
    const byProvider = new Map<string, { provider: string; model: string; costUsd: number; queries: number; inputTokens: number; outputTokens: number }>();
    const byUser = new Map<string, { userId: string; userEmail: string; userName: string | null; costUsd: number; queries: number }>();
    const totals = { costUsd: 0, queries: 0, inputTokens: 0, outputTokens: 0, errors: 0 };

    for (const row of allRows) {
      const userRow = byUser.get(row.userId) ?? { userId: row.userId, userEmail: row.userEmail, userName: row.userName, costUsd: 0, queries: 0 };
      userRow.costUsd += row.costUsd;
      userRow.queries += 1;
      byUser.set(row.userId, userRow);
    }

    // Todos los que pueden usar Xoco IA (Super admin activos) salen en la lista,
    // aunque no hayan gastado nada en el período.
    for (const admin of admins) {
      if (!byUser.has(admin.id)) byUser.set(admin.id, { userId: admin.id, userEmail: admin.email, userName: admin.name ?? null, costUsd: 0, queries: 0 });
    }

    const rows = query.userId ? allRows.filter((row) => row.userId === query.userId) : allRows;
    for (const row of rows) {
      totals.costUsd += row.costUsd;
      totals.queries += 1;
      totals.inputTokens += row.inputTokens;
      totals.outputTokens += row.outputTokens;
      if (row.status === 'ERROR') totals.errors += 1;

      const day = byDay.get(STORE_DATE.format(row.createdAt));
      if (day) {
        day.costUsd += row.costUsd;
        day.queries += 1;
        if (row.provider === 'claude') day.claude += row.costUsd;
        else day.openai += row.costUsd;
      }

      const providerKey = `${row.provider}:${row.model}`;
      const providerRow = byProvider.get(providerKey) ?? { provider: row.provider, model: row.model, costUsd: 0, queries: 0, inputTokens: 0, outputTokens: 0 };
      providerRow.costUsd += row.costUsd;
      providerRow.queries += 1;
      providerRow.inputTokens += row.inputTokens;
      providerRow.outputTokens += row.outputTokens;
      byProvider.set(providerKey, providerRow);
    }

    return {
      dateFrom,
      dateTo,
      scope,
      resets: resets.map((reset) => ({ provider: reset.provider, resetAt: reset.resetAt, resetByEmail: reset.resetByEmail })),
      keyPeriods,
      totals: { ...totals, costUsd: round(totals.costUsd), averageCostUsd: totals.queries ? round(totals.costUsd / totals.queries) : 0 },
      byDay: [...byDay.values()].map((day) => ({ ...day, costUsd: round(day.costUsd), claude: round(day.claude), openai: round(day.openai) })),
      byProvider: [...byProvider.values()].map((item) => ({ ...item, costUsd: round(item.costUsd) })).sort((a, b) => b.costUsd - a.costUsd),
      byUser: [...byUser.values()]
        .map((item) => ({ ...item, costUsd: round(item.costUsd) }))
        .sort((a, b) => b.costUsd - a.costUsd || (a.userName ?? a.userEmail).localeCompare(b.userName ?? b.userEmail, 'es')),
      items: items.map((item) => ({
        id: item.id,
        createdAt: item.createdAt,
        provider: item.provider,
        model: item.model,
        userId: item.userId,
        userEmail: item.userEmail,
        userName: item.userName,
        inputTokens: item.inputTokens,
        outputTokens: item.outputTokens,
        costUsd: item.costUsd,
        steps: item.steps,
        toolCalls: item.toolCalls,
        status: item.status,
        errorMessage: item.errorMessage,
        durationMs: item.durationMs,
      })),
      page,
      limit,
      total,
    };
  }
}
