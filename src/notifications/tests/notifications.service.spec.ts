import { describe, expect, it, vi } from 'vitest';
import { InventoryMovementStatus, InventoryMovementType, Role, StockRequestStatus } from '../../generated/prisma/index.js';
import { NotificationsService } from '../services/notifications.service.js';
import type { StockRequestsService } from '../../stock-requests/services/stock-requests.service.js';
import type { InventoryMovementsService } from '../../inventory/services/inventory-movements.service.js';
import type { OdooService } from '../../odoo/services/odoo.service.js';
import type { WeeklyReportsService } from '../../weekly-reports/services/weekly-reports.service.js';
import type { PermissionsService } from '../../permissions/services/permissions.service.js';
import type { NotificationReadsRepository } from '../repositories/notification-reads.repository.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';

const request = (over: Record<string, unknown>) => ({
  id: 'r1',
  number: 12,
  posConfigId: 1,
  storeName: 'CENTRIKA',
  sourcePosConfigId: null,
  sourceName: 'Planta',
  status: StockRequestStatus.SOLICITADA,
  updatedAt: new Date('2026-11-01T15:00:00Z'),
  lines: [{ addedByPlant: false }, { addedByPlant: false }, { addedByPlant: true }],
  ...over,
});

const movement = (over: Record<string, unknown>) => ({
  id: 'm1',
  posConfigId: 1,
  productName: 'Bombones x6',
  type: InventoryMovementType.MERMA,
  quantity: 2,
  status: InventoryMovementStatus.PENDIENTE,
  registeredByEmail: 'tienda@xoco.com',
  occurredAt: new Date('2026-11-01T16:00:00Z'),
  resolvedAt: null,
  rejectionReason: null,
  ...over,
});

function setup(requests: unknown[], movements: unknown[], weeklyReports: unknown[] = [], readIds: string[] = [], checks: unknown[] = [], boardEnabled = true) {
  const reads = {
    findReadIds: vi.fn(async () => new Set(readIds)),
    markRead: vi.fn(async () => undefined),
    deleteOlderThan: vi.fn(async () => undefined),
  };
  const service = new NotificationsService(
    { findNotificationItems: vi.fn(async () => requests) } as unknown as StockRequestsService,
    { findNotificationItems: vi.fn(async () => movements) } as unknown as InventoryMovementsService,
    { findPosConfigs: vi.fn(async () => [{ id: 1, name: 'CENTRIKA' }]) } as unknown as OdooService,
    { recentForNotification: vi.fn(async () => weeklyReports), recentChecksForNotification: vi.fn(async () => checks) } as unknown as WeeklyReportsService,
    reads as unknown as NotificationReadsRepository,
    { isEnabledForRole: vi.fn(async () => boardEnabled) } as unknown as PermissionsService,
  );
  return Object.assign(service, { readsMock: reads });
}

describe('NotificationsService', () => {
  it('Planta: solicitudes por responder y por despachar', async () => {
    const service = setup([request({}), request({ id: 'r2', number: 13, status: StockRequestStatus.EN_PREPARACION, updatedAt: new Date('2026-11-01T17:00:00Z') })], []);
    const { items } = await service.find({ role: Role.PLANTA } as AuthenticatedUser);
    expect(items.map((item) => item.title)).toEqual(['Lista para despachar: SOL-0013', 'Nueva solicitud de CENTRIKA']);
    expect(items[1]).toMatchObject({ tone: 'warning', description: 'SOL-0012 · 2 productos · por responder', href: '/dashboard/inventario/solicitudes' });
  });

  it('Vendedor: envío en camino, lo que le piden y movimientos resueltos', async () => {
    const service = setup(
      [request({ status: StockRequestStatus.EN_CAMINO }), request({ id: 'r3', posConfigId: 2, storeName: 'San Benito', sourcePosConfigId: 1 })],
      [movement({ status: InventoryMovementStatus.RECHAZADO, rejectionReason: 'No coincide', resolvedAt: new Date('2026-11-01T18:00:00Z') })],
    );
    const { items } = await service.find({ role: Role.VENDEDOR, posConfigId: 1 } as AuthenticatedUser);
    expect(items[0]).toMatchObject({ tone: 'danger', title: 'Rechazaron tu merma', description: 'Bombones x6 · 2 · motivo: No coincide' });
    expect(items.map((item) => item.title)).toContain('Tu pedido SOL-0012 va en camino');
    expect(items.map((item) => item.title)).toContain('San Benito te pide productos');
  });

  it('Admin: movimientos por confirmar con el nombre de la tienda', async () => {
    const service = setup([], [movement({})]);
    const { items, total } = await service.find({ role: Role.SUPER_ADMIN } as AuthenticatedUser);
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ title: 'Merma por confirmar en CENTRIKA', description: 'Bombones x6 · 2 · registró tienda@xoco.com', href: '/dashboard/inventario/movimientos' });
  });

  it('Vendedor: un aviso por cada informe semanal publicado, que lleva a ese informe', async () => {
    const latest = new Date('2026-12-04T22:00:00Z');
    const older = new Date('2026-11-27T22:00:00Z');
    const service = setup([], [], [
      { id: 'w2', weekStart: '2026-11-28', weekEnd: '2026-12-04', publishedAt: latest },
      { id: 'w1', weekStart: '2026-11-21', weekEnd: '2026-11-27', publishedAt: older },
    ]);
    const { items } = await service.find({ id: 'u1', role: Role.VENDEDOR, posConfigId: 1 } as AuthenticatedUser);
    expect(items[0]).toMatchObject({
      id: `report-w2-${latest.getTime()}`,
      kind: 'report',
      title: 'Ya está tu informe semanal',
      description: 'Semana del 28 nov al 4 dic. Toca para verlo.',
      href: '/dashboard/informe-semanal?informe=w2',
    });
    expect(items[1]).toMatchObject({ title: 'Informe semanal publicado', href: '/dashboard/informe-semanal?informe=w1' });
  });

  it('dice cuáles ya leyó el usuario y cuántas faltan', async () => {
    const at = new Date('2026-12-04T22:00:00Z');
    const service = setup([], [movement({})], [{ id: 'w2', weekStart: '2026-11-28', weekEnd: '2026-12-04', publishedAt: at }], [`report-w2-${at.getTime()}`]);
    const result = await service.find({ id: 'u1', role: Role.SUPER_ADMIN } as AuthenticatedUser);
    expect(result.unread).toBe(1);
    expect(result.items.find((item) => item.kind === 'report')?.read).toBe(true);
    expect(result.items.find((item) => item.kind === 'movement')?.read).toBe(false);
  });

  it('si el evento cambia (otro estado), es otra notificación sin leer', async () => {
    const before = setup([request({})], []);
    const after = setup([request({ status: StockRequestStatus.EN_PREPARACION, updatedAt: new Date('2026-11-02T15:00:00Z') })], []);
    const [first] = (await before.find({ id: 'u1', role: Role.PLANTA } as AuthenticatedUser)).items;
    const [second] = (await after.find({ id: 'u1', role: Role.PLANTA } as AuthenticatedUser)).items;
    expect(first.id).not.toBe(second.id);
  });

  it('marcar todo como leído guarda las que hoy le salen', async () => {
    const service = setup([], [movement({})]);
    await service.markAllRead({ id: 'u1', role: Role.SUPER_ADMIN } as AuthenticatedUser);
    expect(service.readsMock.markRead).toHaveBeenCalledWith('u1', ['movement-m1-PENDIENTE']);
  });

  it('Admin/Finanzas: tarea del checklist cumplida, con su detalle y el link a la Pizarra de esa tienda y semana', async () => {
    const check = {
      id: 'k1',
      posConfigId: 2,
      storeName: 'San Benito',
      weekStart: '2026-11-28',
      weekEnd: '2026-12-04',
      itemTitle: 'Cambiar la vitrina navideña',
      itemDescription: 'Con los adornos que llegaron de Planta.',
      doneAt: new Date('2026-12-05T15:00:00Z'),
      doneByEmail: 'sanbenito@xoco.com',
    };
    const service = setup([], [], [], [], [check]);
    const { items } = await service.find({ role: Role.FINANZAS } as AuthenticatedUser);
    expect(items[0]).toMatchObject({
      id: 'check-k1',
      kind: 'checklist',
      tone: 'success',
      title: 'San Benito cumplió: Cambiar la vitrina navideña',
      description: 'Con los adornos que llegaron de Planta. · Semana del 28 nov al 4 dic · marcó sanbenito@xoco.com',
      href: '/dashboard/pizarra-semanal?tienda=2&semana=2026-12-04#checklist',
    });
    // Sin permiso a la Pizarra no le llega (el link no le abriría).
    const noBoard = setup([], [], [], [], [check], false);
    expect((await noBoard.find({ role: Role.FINANZAS } as AuthenticatedUser)).items).toEqual([]);
  });
});
