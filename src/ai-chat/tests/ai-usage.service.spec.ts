import { describe, expect, it, vi } from 'vitest';
import { Role, User } from '../../generated/prisma/index.js';
import { AiUsageService } from '../services/ai-usage.service.js';
import type { AiUsageRepository } from '../repositories/ai-usage.repository.js';
import type { AiUsageResetsRepository } from '../repositories/ai-usage-resets.repository.js';
import type { AiKeyHistoryRepository } from '../repositories/ai-key-history.repository.js';
import type { AiKeysRepository } from '../repositories/ai-keys.repository.js';
import type { UsersService } from '../../users/services/users.service.js';

const noResets = { findAll: vi.fn(async () => []), upsert: vi.fn() } as unknown as AiUsageResetsRepository;

/** Sin historial de llaves ni llave guardada en el panel. */
function build(repository: Record<string, unknown>, resets: AiUsageResetsRepository = noResets, history: unknown[] = [], stored: unknown = null, users: unknown[] = []) {
  const keyHistory = { findByProvider: vi.fn(async (provider: string) => (history as { provider: string }[]).filter((entry) => entry.provider === provider)), create: vi.fn(async () => ({})) };
  const keys = { findByProvider: vi.fn(async () => stored) };
  const repo = { sum: vi.fn(async () => ({ costUsd: 0, queries: 0 })), ...repository };
  return {
    service: new AiUsageService(
      repo as unknown as AiUsageRepository,
      resets,
      keyHistory as unknown as AiKeyHistoryRepository,
      keys as unknown as AiKeysRepository,
      { findAll: vi.fn(async () => users) } as unknown as UsersService,
    ),
    keyHistory,
    repo,
  };
}

const row = (createdAt: string, provider: string, userId: string, costUsd: number, status = 'OK') => ({
  provider,
  model: provider === 'claude' ? 'claude-sonnet-5-5' : 'gpt-6.1-sol',
  userId,
  userEmail: `${userId}@xoco.com`,
  userName: userId,
  costUsd,
  inputTokens: 1000,
  outputTokens: 100,
  status,
  createdAt: new Date(createdAt),
});

describe('AiUsageService', () => {
  it('suma por día local, por IA y por usuario', async () => {
    const rows = [
      row('2026-11-01T05:30:00Z', 'claude', 'a', 0.1), // 31 oct 23:30 en El Salvador
      row('2026-11-01T15:00:00Z', 'claude', 'a', 0.2),
      row('2026-11-01T16:00:00Z', 'openai', 'b', 0.05, 'ERROR'),
    ];
    const repository = {
      findForSummary: vi.fn(async () => rows),
      findPage: vi.fn(async () => []),
      count: vi.fn(async () => 3),
    };
    const { service } = build(repository);
    const result = await service.find({ dateFrom: '2026-10-31', dateTo: '2026-11-01' });

    const where = (repository.findForSummary.mock.calls[0] as unknown as [{ createdAt: { gte: Date; lt: Date } }])[0];
    expect(where.createdAt.gte.toISOString()).toBe('2026-10-31T06:00:00.000Z');
    expect(where.createdAt.lt.toISOString()).toBe('2026-11-02T06:00:00.000Z');
    expect(result.totals).toMatchObject({ costUsd: 0.35, queries: 3, errors: 1 });
    expect(result.byDay).toEqual([
      { date: '2026-10-31', costUsd: 0.1, queries: 1, claude: 0.1, openai: 0 },
      { date: '2026-11-01', costUsd: 0.25, queries: 2, claude: 0.2, openai: 0.05 },
    ]);
    expect(result.byUser[0]).toMatchObject({ userId: 'a', costUsd: 0.3, queries: 2 });
    expect(result.byProvider.map((item) => item.provider)).toEqual(['claude', 'openai']);
  });

  it('con filtro de usuario, los totales son de ese usuario pero la lista de usuarios trae a todos', async () => {
    const rows = [row('2026-11-01T15:00:00Z', 'claude', 'a', 0.2), row('2026-11-01T16:00:00Z', 'openai', 'b', 0.05)];
    const repository = { findForSummary: vi.fn(async () => rows), findPage: vi.fn(async () => []), count: vi.fn(async () => 1) };
    const { service } = build(repository);
    const result = await service.find({ dateFrom: '2026-11-01', dateTo: '2026-11-01', userId: 'b' });
    expect(result.totals).toMatchObject({ costUsd: 0.05, queries: 1 });
    expect(result.byUser.map((user) => user.userId)).toEqual(['a', 'b']);
    const pageWhere = (repository.findPage.mock.calls[0] as unknown as [{ userId?: string }])[0];
    expect(pageWhere.userId).toBe('b');
  });

  it('con un reinicio de contador, ignora las consultas de ese proveedor anteriores al reinicio', async () => {
    const resetAt = new Date('2026-11-10T15:00:00Z');
    const resets = { findAll: vi.fn(async () => [{ provider: 'openai', resetAt, resetByEmail: 'admin@xoco.com' }]) };
    const repository = { findForSummary: vi.fn(async () => []), findPage: vi.fn(async () => []), count: vi.fn(async () => 0) };
    const { service } = build(repository, resets as unknown as AiUsageResetsRepository);
    const result = await service.find({ dateFrom: '2026-11-01', dateTo: '2026-11-16', userId: 'b' });

    const summaryWhere = (repository.findForSummary.mock.calls[0] as unknown as [{ NOT?: unknown }])[0];
    const pageWhere = (repository.findPage.mock.calls[0] as unknown as [{ NOT?: unknown; userId?: string }])[0];
    const expected = { OR: [{ provider: 'openai', createdAt: { lt: resetAt } }] };
    expect(summaryWhere.NOT).toEqual(expected);
    expect(pageWhere.NOT).toEqual(expected);
    expect(pageWhere.userId).toBe('b');
    expect(result.resets).toEqual([{ provider: 'openai', resetAt, resetByEmail: 'admin@xoco.com' }]);
  });

  it('registrar nunca rompe el chat aunque falle la base', async () => {
    const repository = { create: vi.fn(async () => Promise.reject(new Error('mongo caído'))) };
    const { service } = build(repository);
    await expect(
      service.record({
        user: { id: 'u', email: 'a@x.com', name: 'A', role: Role.SUPER_ADMIN } as User,
        provider: 'claude',
        model: 'claude-sonnet-5-5',
        inputTokens: 10,
        outputTokens: 1,
        steps: 1,
        toolCalls: 0,
        status: 'OK',
        durationMs: 5,
      }),
    ).resolves.toBeUndefined();
  });

  it("con alcance 'todo' no esconde lo anterior al reinicio (historial completo)", async () => {
    const resets = { findAll: vi.fn(async () => [{ provider: 'openai', resetAt: new Date('2026-11-10T15:00:00Z'), resetByEmail: 'admin@xoco.com' }]) };
    const repository = { findForSummary: vi.fn(async () => []), findPage: vi.fn(async () => []), count: vi.fn(async () => 0) };
    const { service } = build(repository, resets as unknown as AiUsageResetsRepository);
    const result = await service.find({ dateFrom: '2026-11-01', dateTo: '2026-11-16', alcance: 'todo' });
    const summaryWhere = (repository.findForSummary.mock.calls[0] as unknown as [{ NOT?: unknown }])[0];
    expect(summaryWhere.NOT).toBeUndefined();
    expect(result.scope).toBe('todo');
  });

  it('gasto por llave: cada llave desde que se guardó hasta que se cambió, y lo de antes como llaves anteriores', async () => {
    const first = new Date('2026-11-01T15:00:00Z');
    const second = new Date('2026-12-14T15:36:00Z');
    const history = [
      { provider: 'openai', last4: 'aaaa', savedAt: first, savedByEmail: 'admin@xoco.com' },
      { provider: 'openai', last4: 'bbbb', savedAt: second, savedByEmail: 'admin@xoco.com' },
    ];
    const sums = new Map([
      [`none-${first.getTime()}`, { costUsd: 1.5, queries: 40 }],
      [`${first.getTime()}-${second.getTime()}`, { costUsd: 2.25, queries: 60 }],
      [`${second.getTime()}-none`, { costUsd: 0.081, queries: 1 }],
    ]);
    const { service } = build(
      {
        sum: vi.fn(async (where: { createdAt: { gte?: Date; lt?: Date } }) => sums.get(`${where.createdAt.gte?.getTime() ?? 'none'}-${where.createdAt.lt?.getTime() ?? 'none'}`) ?? { costUsd: 0, queries: 0 }),
      },
      noResets,
      history,
    );
    expect(await service.keyPeriods('openai')).toEqual([
      { provider: 'openai', last4: 'bbbb', from: second, to: null, current: true, savedByEmail: 'admin@xoco.com', costUsd: 0.081, queries: 1 },
      { provider: 'openai', last4: 'aaaa', from: first, to: second, current: false, savedByEmail: 'admin@xoco.com', costUsd: 2.25, queries: 60 },
      { provider: 'openai', last4: null, from: null, to: first, current: false, savedByEmail: null, costUsd: 1.5, queries: 40 },
    ]);
  });

  it('sin historial, registra la llave actual del panel la primera vez; sin llave guardada no hay llave "en uso"', async () => {
    const updatedAt = new Date('2026-12-14T15:36:00Z');
    const { service, keyHistory } = build({}, noResets, [], { last4: 'zzzz', updatedByEmail: 'admin@xoco.com', updatedAt });
    await service.keyPeriods('claude');
    expect(keyHistory.create).toHaveBeenCalledWith({ provider: 'claude', last4: 'zzzz', savedByEmail: 'admin@xoco.com', resetUsage: false, savedAt: updatedAt });

    const empty = build({ sum: vi.fn(async () => ({ costUsd: 0.4, queries: 3 })) });
    expect(await empty.service.keyPeriods('claude')).toEqual([
      { provider: 'claude', last4: null, from: null, to: null, current: false, savedByEmail: null, costUsd: 0.4, queries: 3 },
    ]);
    // Sin llave y sin consultas: la IA no trae ningún tramo.
    const nothing = build({ sum: vi.fn(async () => ({ costUsd: 0, queries: 0 })) });
    expect(await nothing.service.keyPeriods('claude')).toEqual([]);
  });

  it('la lista de usuarios trae a todos los Super admin activos, aunque no hayan gastado (con $0)', async () => {
    const rows = [row('2026-11-01T15:00:00Z', 'claude', 'a', 0.2)];
    const users = [
      { id: 'a', email: 'a@xoco.com', name: 'Ana', role: Role.SUPER_ADMIN, isActive: true },
      { id: 'r', email: 'roberto@xoco.com', name: 'Roberto', role: Role.SUPER_ADMIN, isActive: true },
      { id: 'x', email: 'viejo@xoco.com', name: 'Inactivo', role: Role.SUPER_ADMIN, isActive: false },
      { id: 'f', email: 'finanzas@xoco.com', name: 'Finanzas', role: Role.FINANZAS, isActive: true },
    ];
    const { service } = build({ findForSummary: vi.fn(async () => rows), findPage: vi.fn(async () => []), count: vi.fn(async () => 1) }, noResets, [], null, users);
    const result = await service.find({ dateFrom: '2026-11-01', dateTo: '2026-11-01' });
    expect(result.byUser).toEqual([
      { userId: 'a', userEmail: 'a@xoco.com', userName: 'a', costUsd: 0.2, queries: 1 },
      { userId: 'r', userEmail: 'roberto@xoco.com', userName: 'Roberto', costUsd: 0, queries: 0 },
    ]);
    expect(result.totals.queries).toBe(1);
  });
});
