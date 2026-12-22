import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, StoreChecklistLevel, StoreChecklistStatus } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import type { SalesService } from '../../sales/services/sales.service.js';
import type { UsersService } from '../../users/services/users.service.js';
import type { StoreChecklistMarksRepository } from '../repositories/store-checklist-marks.repository.js';
import { StoreChecklistsService } from '../services/store-checklists.service.js';
import type { StoreChecklistTemplatesService } from '../services/store-checklist-templates.service.js';
import type { ChecklistBlockTemplate } from '../types/store-checklist.types.js';

const BLOCKS: ChecklistBlockTemplate[] = [
  {
    key: 'servicio-apertura',
    level: StoreChecklistLevel.SERVICIO,
    label: 'Apertura',
    startTime: null,
    endTime: null,
    order: 1,
    items: [
      { id: 'ap-01', title: 'Abrir puertas', minutes: 5 },
      { id: 'ap-02', title: 'Limpiar vitrinas', minutes: 15 },
    ],
  },
  {
    key: 'administrador-manana',
    level: StoreChecklistLevel.ADMINISTRADOR,
    label: 'Mañana',
    startTime: '10:00',
    endTime: '12:00',
    order: 1,
    items: [
      { id: 'am-01', title: 'Verificar equipos', minutes: null },
      { id: 'am-02', title: 'Reunión antes de abrir', minutes: null },
    ],
  },
  {
    key: 'administrador-mediodia',
    level: StoreChecklistLevel.ADMINISTRADOR,
    label: 'Mediodía',
    startTime: '12:00',
    endTime: '14:00',
    order: 2,
    items: [{ id: 'md-01', title: 'Verificar tiempos de servicio', minutes: null }],
  },
];

const TIENDA = { id: 'u1', role: Role.VENDEDOR, email: 'centrika@xoco.com', posConfigId: 1 } as AuthenticatedUser;
const FINANZAS = { id: 'u2', role: Role.FINANZAS, email: 'finanzas@xoco.com', posConfigId: null } as AuthenticatedUser;

const mark = (over: Record<string, unknown>) => ({
  id: 'k1',
  posConfigId: 1,
  date: '2026-12-14',
  blockKey: 'servicio-apertura',
  blockLabel: 'Apertura',
  level: StoreChecklistLevel.SERVICIO,
  itemId: 'ap-01',
  itemTitle: 'Abrir puertas',
  status: StoreChecklistStatus.HECHO,
  note: null,
  byEmail: 'centrika@xoco.com',
  byName: 'Ana',
  at: new Date('2026-12-14T15:05:00Z'),
  ...over,
});

function setup(marks: unknown[] = []) {
  const repo = {
    findDay: vi.fn(async () => marks),
    findRange: vi.fn(async () => marks),
    save: vi.fn(async () => ({})),
    remove: vi.fn(async () => undefined),
    findNoSince: vi.fn(async () => marks),
  };
  const service = new StoreChecklistsService(
    { findAll: vi.fn(async () => BLOCKS) } as unknown as StoreChecklistTemplatesService,
    repo as unknown as StoreChecklistMarksRepository,
    { findStores: vi.fn(async () => [{ id: 1, name: 'CENTRIKA' }, { id: 2, name: 'San Benito' }]) } as unknown as SalesService,
    { findById: vi.fn(async () => ({ name: 'Ana' })) } as unknown as UsersService,
  );
  return { service, repo };
}

describe('StoreChecklistsService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Lunes 14 dic 2026, 11:50 a. m. en El Salvador (17:50 UTC).
    vi.setSystemTime(new Date('2026-12-14T17:50:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('la tienda ve su hoja de hoy por nivel, con lo marcado, avance y en qué va cada bloque', async () => {
    const { service } = setup([mark({}), mark({ id: 'k2', blockKey: 'administrador-manana', level: StoreChecklistLevel.ADMINISTRADOR, itemId: 'am-02', status: StoreChecklistStatus.NO, note: 'Faltó el encargado' })]);
    const day = await service.getDay(TIENDA, { posConfigId: 2 });
    expect(day).toMatchObject({ posConfigId: 1, storeName: 'CENTRIKA', date: '2026-12-14', isToday: true, editable: true });
    const [servicio, administrador] = day.levels;
    expect(servicio).toMatchObject({ level: 'SERVICIO', label: 'Servicio', done: 1, no: 0, total: 2, minutes: 20 });
    expect(servicio.blocks[0].items[0].mark).toMatchObject({ status: 'HECHO', byName: 'Ana' });
    expect(administrador).toMatchObject({ done: 0, no: 1, total: 3 });
    expect(administrador.blocks.map((block) => block.phase)).toEqual(['en-curso', 'proximo']);
    expect(administrador.blocks[0].items[1].mark).toMatchObject({ status: 'NO', note: 'Faltó el encargado' });
  });

  it('Admin/Finanzas consultan cualquier tienda y día pasado, sin poder marcar; necesitan elegir tienda', async () => {
    const { service } = setup();
    const day = await service.getDay(FINANZAS, { posConfigId: 2, date: '2026-12-10' });
    expect(day).toMatchObject({ storeName: 'San Benito', isToday: false, editable: false });
    expect(day.levels[1].blocks.every((block) => block.phase === 'sin-horario')).toBe(true);
    await expect(service.getDay(FINANZAS, {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getDay(FINANZAS, { posConfigId: 1, date: '2026-12-15' })).rejects.toThrow('todavía no llega');
    await expect(service.getDay(FINANZAS, { posConfigId: 99 })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('marcar: guarda hoy con quién y el bloque; un NO pide nota; null desmarca', async () => {
    const { service, repo } = setup();
    await service.setMark(TIENDA, { blockKey: 'administrador-manana', itemId: 'am-01', status: StoreChecklistStatus.HECHO, note: 'ignorada' });
    expect(repo.save).toHaveBeenCalledWith({
      posConfigId: 1,
      date: '2026-12-14',
      blockKey: 'administrador-manana',
      blockLabel: 'Mañana',
      level: 'ADMINISTRADOR',
      itemId: 'am-01',
      itemTitle: 'Verificar equipos',
      status: 'HECHO',
      note: null,
      byEmail: 'centrika@xoco.com',
      byName: 'Ana',
    });
    await expect(service.setMark(TIENDA, { blockKey: 'administrador-manana', itemId: 'am-01', status: StoreChecklistStatus.NO, note: '  ' })).rejects.toThrow('nota');
    await service.setMark(TIENDA, { blockKey: 'administrador-manana', itemId: 'am-01', status: null });
    expect(repo.remove).toHaveBeenCalledWith(1, '2026-12-14', 'administrador-manana', 'am-01');
    await expect(service.setMark(TIENDA, { blockKey: 'administrador-manana', itemId: 'zz', status: StoreChecklistStatus.HECHO })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.setMark(FINANZAS, { blockKey: 'administrador-manana', itemId: 'am-01', status: StoreChecklistStatus.HECHO })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('semana: lunes a domingo por tienda, con hecho/no por nivel y los días que no llegan', async () => {
    const { service } = setup([mark({}), mark({ id: 'k3', posConfigId: 2, date: '2026-12-15', blockKey: 'administrador-mediodia', level: 'ADMINISTRADOR', itemId: 'md-01', status: 'NO' })]);
    const week = await service.getWeek('2026-12-16');
    expect(week).toMatchObject({ weekStart: '2026-12-14', weekEnd: '2026-12-20', today: '2026-12-14' });
    expect(week.dates).toHaveLength(7);
    expect(week.stores[0].days[0]).toEqual({ date: '2026-12-14', future: false, servicio: { done: 1, no: 0, total: 2 }, administrador: { done: 0, no: 0, total: 3 }, encargado: { done: 0, no: 0, total: 0 }, cajero: { done: 0, no: 0, total: 0 } });
    expect(week.stores[1].days[1]).toMatchObject({ future: true, administrador: { done: 0, no: 1, total: 3 } });
  });

  it('recordatorios: el bloque que está por empezar (15 min) y el que está en curso, solo si falta algo', async () => {
    const { service } = setup([mark({ blockKey: 'administrador-manana', itemId: 'am-01' })]);
    expect(await service.remindersFor(TIENDA)).toEqual([
      expect.objectContaining({ key: 'administrador-manana', phase: 'en-curso', pending: 1, total: 2 }),
      expect.objectContaining({ key: 'administrador-mediodia', phase: 'proximo', pending: 1, total: 1 }),
    ]);
    // 11:30: el de mediodía todavía no avisa.
    expect((await service.remindersFor(TIENDA, new Date('2026-12-14T17:30:00Z'))).map((item) => item.key)).toEqual(['administrador-manana']);
    expect(await service.remindersFor(FINANZAS)).toEqual([]);
  });

  it('bloque completo no avisa', async () => {
    const { service } = setup([mark({ blockKey: 'administrador-manana', itemId: 'am-01' }), mark({ id: 'k2', blockKey: 'administrador-manana', itemId: 'am-02', status: 'NO' })]);
    expect((await service.remindersFor(TIENDA, new Date('2026-12-14T16:30:00Z'))).map((item) => item.key)).toEqual([]);
  });

  it('avisos de "No" para Admin/Finanzas, con el nombre de la tienda; la tienda no los recibe', async () => {
    const { service } = setup([mark({ id: 'n1', posConfigId: 2, status: 'NO', note: 'Sin gas' })]);
    expect(await service.noNoticesFor(FINANZAS)).toEqual([expect.objectContaining({ id: 'n1', storeName: 'San Benito', note: 'Sin gas', itemTitle: 'Abrir puertas' })]);
    expect(await service.noNoticesFor(TIENDA)).toEqual([]);
  });
});
