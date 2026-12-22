import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { WeeklyReportSection } from '../enums/weekly-report-section.enum.js';
import { WeeklyReportSort, WeeklyReportStatus } from '../enums/weekly-report-status.enum.js';
import type { WeeklyChecklistChecksRepository } from '../repositories/weekly-checklist-checks.repository.js';
import type { WeeklyReportsRepository } from '../repositories/weekly-reports.repository.js';
import type { WeeklyReportKpisService } from '../services/weekly-report-kpis.service.js';
import type { WeeklyReportAccessService } from '../services/weekly-report-access.service.js';
import { WeeklyReportsService, reportStatus } from '../services/weekly-reports.service.js';

const ID = 'a'.repeat(24);
const DOC = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Buena semana' }] }] };

const report = (over: Record<string, unknown> = {}) => ({
  id: ID,
  posConfigId: 1,
  weekEnd: '2026-12-04',
  content: DOC,
  sections: null,
  version: 3,
  publishedContent: null,
  publishedKpis: null,
  publishedSections: null,
  publishedVersion: null,
  publishedAt: null,
  publishedByEmail: null,
  createdByEmail: 'admin@xoco.com',
  updatedByEmail: 'admin@xoco.com',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-02T10:00:00Z'),
  ...over,
});

function setup(repoOverrides: Record<string, unknown> = {}, visible = true, checksOverrides: Record<string, unknown> = {}) {
  const repository = {
    findById: vi.fn(async () => report()),
    findByStoreWeek: vi.fn(async () => report()),
    create: vi.fn(async (data: { content: unknown }) => report({ version: 1, content: data.content })),
    updateContent: vi.fn(async () => true),
    publish: vi.fn(async () => true),
    unpublish: vi.fn(),
    findWeek: vi.fn(async () => []),
    listForStore: vi.fn(),
    listPublishedForStore: vi.fn(async () => ({ items: [{ id: ID, posConfigId: 1, weekEnd: '2026-12-04', publishedAt: new Date('2026-12-04T22:00:00Z') }], total: 1 })),
    findPublishedSince: vi.fn(async () => []),
    ...repoOverrides,
  };
  const kpis = {
    storeName: vi.fn(async (id: number) => {
      if (id !== 1) throw new NotFoundException('Esa tienda no existe o está inactiva.');
      return 'CENTRIKA';
    }),
    stores: vi.fn(async () => [
      { id: 1, name: 'CENTRIKA' },
      { id: 2, name: 'SAN BENITO' },
    ]),
    compute: vi.fn(async () => ({ storeName: 'CENTRIKA', revenue: { current: 100, previous: 80, changePercent: 25 } })),
  };
  const access = {
    isVisibleFor: vi.fn(async () => visible),
    assertVisibleFor: vi.fn(async () => {
      if (!visible) throw new ForbiddenException('El informe semanal todavía no está habilitado para tu tienda.');
    }),
  };
  const checks = {
    findByReport: vi.fn(async () => []),
    mark: vi.fn(async () => ({})),
    unmark: vi.fn(async () => undefined),
    findDoneSince: vi.fn(async () => []),
    findItemIdsByReports: vi.fn(async () => []),
    ...checksOverrides,
  };
  const service = new WeeklyReportsService(
    repository as unknown as WeeklyReportsRepository,
    kpis as unknown as WeeklyReportKpisService,
    access as unknown as WeeklyReportAccessService,
    checks as unknown as WeeklyChecklistChecksRepository,
  );
  return { service, repository, kpis, access, checks };
}

const vendedor = (posConfigId: number | null = 1) => ({ id: 'u1', role: Role.VENDEDOR, posConfigId }) as AuthenticatedUser;

describe('reportStatus', () => {
  it('distingue borrador, publicado y cambios sin publicar', () => {
    expect(reportStatus(null)).toBe(WeeklyReportStatus.SIN_EMPEZAR);
    expect(reportStatus({ version: 2, publishedVersion: null })).toBe(WeeklyReportStatus.BORRADOR);
    expect(reportStatus({ version: 2, publishedVersion: 2 })).toBe(WeeklyReportStatus.PUBLICADO);
    expect(reportStatus({ version: 3, publishedVersion: 2 })).toBe(WeeklyReportStatus.CAMBIOS_SIN_PUBLICAR);
  });
});

describe('WeeklyReportsService — pizarra', () => {
  it('sin informe guardado devuelve un borrador vacío con versión 0', async () => {
    const { service } = setup({ findByStoreWeek: vi.fn(async () => null) });
    const board = await service.getBoard(1, '2026-12-04');
    expect(board).toMatchObject({ id: null, version: 0, status: WeeklyReportStatus.SIN_EMPEZAR, weekStart: '2026-11-28', storeName: 'CENTRIKA' });
  });

  it('el primer guardado (versión 0) crea el informe', async () => {
    const { service, repository } = setup({ findByStoreWeek: vi.fn(async () => null) });
    const saved = await service.save({ posConfigId: 1, weekEnd: '2026-12-04', content: DOC, version: 0 }, 'admin@xoco.com');
    expect(repository.create).toHaveBeenCalledOnce();
    expect(saved).toMatchObject({ id: ID, version: 1, status: WeeklyReportStatus.BORRADOR });
  });

  it('si otro admin guardó antes responde 409 y no pisa sus cambios', async () => {
    const { service } = setup({ updateContent: vi.fn(async () => false) });
    await expect(service.save({ posConfigId: 1, weekEnd: '2026-12-04', content: DOC, version: 2 }, 'otro@xoco.com')).rejects.toBeInstanceOf(ConflictException);
  });

  it('si ya existe y se manda versión 0, también es conflicto', async () => {
    const { service, repository } = setup();
    await expect(service.save({ posConfigId: 1, weekEnd: '2026-12-04', content: DOC, version: 0 }, 'admin@xoco.com')).rejects.toBeInstanceOf(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rechaza contenido no permitido con 400', async () => {
    const { service } = setup();
    await expect(
      service.save({ posConfigId: 1, weekEnd: '2026-12-04', content: { type: 'doc', content: [{ type: 'iframe' }] }, version: 3 }, 'admin@xoco.com'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza tiendas inexistentes', async () => {
    const { service } = setup();
    await expect(service.save({ posConfigId: 99, weekEnd: '2026-12-04', content: DOC, version: 3 }, 'admin@xoco.com')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un informe nuevo arranca con todas las secciones; las marcadas se guardan en orden', async () => {
    const { service, repository } = setup({ findByStoreWeek: vi.fn(async () => null) });
    await service.save({ posConfigId: 1, weekEnd: '2026-12-04', content: DOC, version: 0 }, 'admin@xoco.com');
    expect(repository.create).toHaveBeenLastCalledWith(expect.objectContaining({ sections: ['resumen', 'destacados', 'metas', 'venta-diaria', 'clientes-ticket', 'pagos', 'productos'] }));
    const second = setup();
    await second.service.save(
      { posConfigId: 1, weekEnd: '2026-12-04', content: DOC, version: 3, sections: [WeeklyReportSection.PAGOS, WeeklyReportSection.RESUMEN] },
      'admin@xoco.com',
    );
    expect(second.repository.updateContent).toHaveBeenCalledWith(ID, 3, DOC, { sections: ['resumen', 'pagos'], checklist: undefined }, 'admin@xoco.com');
  });

  it('un informe viejo sin secciones muestra todas', async () => {
    const { service } = setup();
    const board = await service.getBoard(1, '2026-12-04');
    expect(board.sections).toHaveLength(7);
  });

  it('publicar congela contenido y KPIs de la versión vista', async () => {
    const { service, repository, kpis } = setup();
    repository.findById.mockResolvedValueOnce(report({ sections: ['pagos'] })).mockResolvedValueOnce(report({ publishedVersion: 3, publishedAt: new Date() }));
    const result = await service.publish(ID, 3, 'admin@xoco.com');
    expect(kpis.compute).toHaveBeenCalledWith(1, '2026-12-04');
    expect(repository.publish).toHaveBeenCalledWith(ID, 3, expect.objectContaining({ publishedContent: DOC, publishedSections: ['pagos'], publishedVersion: 3, publishedByEmail: 'admin@xoco.com' }));
    expect(result.status).toBe(WeeklyReportStatus.PUBLICADO);
  });

  it('no publica una versión vieja', async () => {
    const { service, repository } = setup();
    await expect(service.publish(ID, 2, 'admin@xoco.com')).rejects.toBeInstanceOf(ConflictException);
    expect(repository.publish).not.toHaveBeenCalled();
  });

  it('estado de cada tienda en la semana', async () => {
    const { service } = setup({ findWeek: vi.fn(async () => [report({ publishedVersion: 3, publishedAt: new Date() })]) });
    const overview = await service.weekOverview('2026-12-04');
    expect(overview.map((item) => [item.storeName, item.status])).toEqual([
      ['CENTRIKA', WeeklyReportStatus.PUBLICADO],
      ['SAN BENITO', WeeklyReportStatus.SIN_EMPEZAR],
    ]);
  });
});

describe('WeeklyReportsService — Todas las tiendas', () => {
  const ALL_ID = 'b'.repeat(24);
  const allReport = (over: Record<string, unknown> = {}) => report({ id: ALL_ID, posConfigId: 0, sections: ['resumen', 'pagos'], ...over });

  it('el borrador de "Todas" no consulta tiendas en Odoo', async () => {
    const { service, kpis } = setup({ findByStoreWeek: vi.fn(async () => null) });
    const board = await service.getBoard(0, '2026-12-04');
    expect(board.storeName).toBe('Todas las tiendas');
    expect(kpis.storeName).not.toHaveBeenCalled();
  });

  it('publicar "Todas" copia el texto y las secciones a cada tienda y publica cada una con sus números', async () => {
    const existing = report({ id: 'c'.repeat(24), posConfigId: 1, version: 5 });
    const { service, repository, kpis } = setup({
      findById: vi.fn(async (id: string) => (id === ALL_ID ? allReport() : id === existing.id ? report({ ...existing, version: 6 }) : report({ id }))),
      // Tienda 1 ya tenía informe; tienda 2 todavía no.
      findByStoreWeek: vi.fn(async (posConfigId: number) => (posConfigId === 1 ? existing : null)),
      create: vi.fn(async (data: { posConfigId: number }) => report({ id: 'd'.repeat(24), posConfigId: data.posConfigId, version: 1 })),
    });
    const result = await service.publish(ALL_ID, 3, 'admin@xoco.com');
    expect(repository.updateContent).toHaveBeenCalledWith(existing.id, 5, DOC, { sections: ['resumen', 'pagos'], checklist: [] }, 'admin@xoco.com');
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ posConfigId: 2, sections: ['resumen', 'pagos'] }));
    expect(kpis.compute).toHaveBeenCalledWith(1, '2026-12-04');
    expect(kpis.compute).toHaveBeenCalledWith(2, '2026-12-04');
    expect(repository.publish).toHaveBeenCalledWith(existing.id, 6, expect.objectContaining({ publishedSections: ['resumen', 'pagos'], publishedVersion: 6 }));
    expect(repository.publish).toHaveBeenCalledWith(ALL_ID, 3, expect.not.objectContaining({ publishedKpis: expect.anything() }));
    expect(result.storeResults).toEqual([
      { posConfigId: 1, storeName: 'CENTRIKA', ok: true },
      { posConfigId: 2, storeName: 'SAN BENITO', ok: true },
    ]);
  });

  it('si una tienda falla, sigue con las demás y lo dice', async () => {
    const { service, kpis } = setup({ findById: vi.fn(async (id: string) => (id === ALL_ID ? allReport() : report({ id }))), findByStoreWeek: vi.fn(async () => null) });
    kpis.compute.mockRejectedValueOnce(new Error('Odoo no respondió.'));
    const result = await service.publish(ALL_ID, 3, 'admin@xoco.com');
    expect(result.storeResults?.map((item) => item.ok)).toEqual([false, true]);
    expect(result.storeResults?.[0].message).toBe('Odoo no respondió.');
  });

  it('retirar "Todas" quita la publicación de cada tienda de la semana', async () => {
    const published = new Date();
    const { service, repository } = setup({
      findById: vi.fn(async () => allReport({ publishedAt: published, publishedVersion: 3 })),
      findWeek: vi.fn(async () => [
        { id: 'e'.repeat(24), posConfigId: 1, publishedAt: published },
        { id: 'f'.repeat(24), posConfigId: 2, publishedAt: null },
        { id: ALL_ID, posConfigId: 0, publishedAt: published },
      ]),
      unpublish: vi.fn(async (id: string) => (id === ALL_ID ? allReport() : report({ id }))),
    });
    const result = await service.unpublish(ALL_ID);
    expect(repository.unpublish).toHaveBeenCalledWith('e'.repeat(24));
    expect(repository.unpublish).not.toHaveBeenCalledWith('f'.repeat(24));
    expect(repository.unpublish).toHaveBeenCalledWith(ALL_ID);
    expect(result.storeResults).toEqual([{ posConfigId: 1, storeName: 'CENTRIKA', ok: true }]);
  });
});

describe('WeeklyReportsService — informe del Vendedor', () => {
  const query = { page: 1, limit: 12, sort: WeeklyReportSort.RECENT };

  it('lista solo los publicados de SU tienda', async () => {
    const { service, repository } = setup();
    const result = await service.listMine(vendedor(1), query);
    expect(repository.listPublishedForStore).toHaveBeenCalledWith(1, 1, 12, 'desc');
    expect(result.items[0]).toMatchObject({ weekStart: '2026-11-28', weekEnd: '2026-12-04' });
  });

  it('sin tienda asignada no ve nada', async () => {
    const { service, repository } = setup();
    const result = await service.listMine(vendedor(null), query);
    expect(result.meta.total).toBe(0);
    expect(repository.listPublishedForStore).not.toHaveBeenCalled();
  });

  it('nunca ve el informe de otra tienda ni un borrador', async () => {
    const published = report({ publishedContent: DOC, publishedAt: new Date(), publishedVersion: 3, publishedKpis: { storeName: 'CENTRIKA' } });
    const { service, repository } = setup({ findById: vi.fn(async () => published) });
    await expect(service.getMine(vendedor(2), ID)).rejects.toBeInstanceOf(NotFoundException);
    repository.findById.mockResolvedValueOnce(report());
    await expect(service.getMine(vendedor(1), ID)).rejects.toBeInstanceOf(NotFoundException);
    const mine = await service.getMine(vendedor(1), ID);
    expect(mine).toMatchObject({ storeName: 'CENTRIKA', content: DOC, weekStart: '2026-11-28' });
  });

  it('tienda oculta: 403 y sin aviso en la campana', async () => {
    const published = report({ publishedContent: DOC, publishedAt: new Date(), publishedVersion: 3 });
    const { service, repository } = setup({ findById: vi.fn(async () => published), findPublishedSince: vi.fn(async () => [published]) }, false);
    await expect(service.listMine(vendedor(1), query)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.listPublishedForStore).not.toHaveBeenCalled();
    await expect(service.getMine(vendedor(1), ID)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await service.recentForNotification(vendedor(1))).toEqual([]);
    expect(repository.findPublishedSince).not.toHaveBeenCalled();
  });

  it('la campana trae los informes publicados recientes de SU tienda', async () => {
    const at = new Date('2026-12-04T22:00:00Z');
    const { service, repository } = setup({ findPublishedSince: vi.fn(async () => [{ id: ID, weekEnd: '2026-12-04', publishedAt: at }]) });
    const recent = await service.recentForNotification(vendedor(1));
    expect(repository.findPublishedSince).toHaveBeenCalledWith(1, expect.any(Date), 8);
    expect(recent).toEqual([{ id: ID, weekStart: '2026-11-28', weekEnd: '2026-12-04', publishedAt: at }]);
  });

  describe('checklist', () => {
    const CHECKLIST = [
      { id: 'vitrina', title: 'Cambiar la vitrina navideña', description: 'Con los adornos de Planta.' },
      { id: 'borrador', title: '   ', description: 'A medio escribir' },
    ];
    const admin = { id: 'a1', role: Role.SUPER_ADMIN, email: 'admin@xoco.com' } as AuthenticatedUser;

    it('se guarda limpio con el borrador (sin ids repetidos ni basura)', async () => {
      const { service, repository } = setup();
      await service.save(
        { posConfigId: 1, weekEnd: '2026-12-04', content: DOC, version: 3, checklist: [...CHECKLIST, { id: 'vitrina', title: 'Repetida' }, { id: 'mal id!', title: 'x' }] as never },
        'admin@xoco.com',
      );
      expect(repository.updateContent).toHaveBeenCalledWith(
        ID,
        3,
        DOC,
        { sections: undefined, checklist: [CHECKLIST[0], { id: 'borrador', title: '', description: 'A medio escribir' }] },
        'admin@xoco.com',
      );
    });

    it('al publicar solo van las tareas con título; el tablero trae lo que la tienda ya cumplió', async () => {
      const doneAt = new Date('2026-12-05T15:00:00Z');
      const { service, repository } = setup({}, true, {
        findByReport: vi.fn(async () => [{ itemId: 'vitrina', doneAt, doneByEmail: 'centrika@xoco.com' }]),
      });
      repository.findById.mockResolvedValueOnce(report({ checklist: CHECKLIST })).mockResolvedValueOnce(report({ checklist: CHECKLIST, publishedVersion: 3, publishedAt: new Date() }));
      const board = await service.publish(ID, 3, 'admin@xoco.com');
      expect(repository.publish).toHaveBeenCalledWith(ID, 3, expect.objectContaining({ publishedChecklist: [CHECKLIST[0]] }));
      expect(board.checklistChecks).toEqual([{ itemId: 'vitrina', doneAt, doneByEmail: 'centrika@xoco.com' }]);
    });

    it('la tienda ve su checklist con lo cumplido y puede marcar y desmarcar solo sus tareas', async () => {
      const published = report({ publishedContent: DOC, publishedAt: new Date(), publishedVersion: 3, publishedChecklist: [CHECKLIST[0]], publishedKpis: { storeName: 'CENTRIKA' } });
      const { service, checks } = setup({ findById: vi.fn(async () => published) });
      const user = { ...vendedor(1), email: 'centrika@xoco.com' } as AuthenticatedUser;
      const mine = await service.getMine(user, ID);
      expect(mine.checklist).toEqual([{ ...CHECKLIST[0], done: false, doneAt: null, doneByEmail: null }]);

      await service.setMineCheck(user, ID, 'vitrina', true);
      expect(checks.mark).toHaveBeenCalledWith(
        expect.objectContaining({ reportId: ID, posConfigId: 1, weekEnd: '2026-12-04', itemId: 'vitrina', itemTitle: 'Cambiar la vitrina navideña', doneByEmail: 'centrika@xoco.com' }),
      );
      await service.setMineCheck(user, ID, 'vitrina', false);
      expect(checks.unmark).toHaveBeenCalledWith(ID, 'vitrina');

      await expect(service.setMineCheck(user, ID, 'no-existe', true)).rejects.toThrow('ya no está en el checklist');
      await expect(service.setMineCheck({ ...user, posConfigId: 2 } as AuthenticatedUser, ID, 'vitrina', true)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('la campana de Admin/Finanzas trae lo cumplido con el nombre de la tienda; la tienda no', async () => {
      const doneAt = new Date('2026-12-05T15:00:00Z');
      const { service } = setup({}, true, {
        findDoneSince: vi.fn(async () => [
          { id: 'k1', posConfigId: 2, weekEnd: '2026-12-04', itemTitle: 'Cambiar la vitrina', itemDescription: null, doneAt, doneByEmail: 'sb@xoco.com' },
        ]),
      });
      expect(await service.recentChecksForNotification(admin)).toEqual([
        { id: 'k1', posConfigId: 2, storeName: 'SAN BENITO', weekStart: '2026-11-28', weekEnd: '2026-12-04', itemTitle: 'Cambiar la vitrina', itemDescription: null, doneAt, doneByEmail: 'sb@xoco.com' },
      ]);
      expect(await service.recentChecksForNotification(vendedor(1))).toEqual([]);
    });
  });

  it('id inválido es 404, sin consultar la base', async () => {
    const { service, repository } = setup();
    await expect(service.getMine(vendedor(1), 'no-es-un-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findById).not.toHaveBeenCalled();
  });
});

describe('WeeklyReportsService — semanas anteriores', () => {
  it('cuenta solo las tareas publicadas que la tienda marcó', async () => {
    const items = [
      { ...report({ weekEnd: '2026-12-11' }), publishedChecklist: [{ id: 'a', title: 'A', description: '' }, { id: 'b', title: 'B', description: '' }] },
      { ...report({ id: '507f1f77bcf86cd799439022', weekEnd: '2026-12-04' }), publishedChecklist: null },
    ];
    const { service } = setup(
      { listForStore: vi.fn(async () => ({ items, total: 2 })) },
      true,
      { findItemIdsByReports: vi.fn(async () => [{ reportId: items[0].id, itemId: 'a' }, { reportId: items[0].id, itemId: 'quitada' }]) },
    );
    const page = await service.storeHistory(1, { page: 1, limit: 12, sort: 'recent' } as never);
    expect(page.items[0]).toMatchObject({ weekEnd: '2026-12-11', storeName: 'CENTRIKA', tasks: { total: 2, done: 1 } });
    expect(page.items[1].tasks).toBeNull();
  });
});
