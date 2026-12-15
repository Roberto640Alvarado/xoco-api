import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { StoreChecklistLevel } from '../../generated/prisma/index.js';
import { DEFAULT_CHECKLIST_BLOCKS } from '../constants/store-checklist.const.js';
import type { StoreChecklistBlocksRepository } from '../repositories/store-checklist-blocks.repository.js';
import { parseActivities, StoreChecklistTemplatesService } from '../services/store-checklist-templates.service.js';

const row = (over: Record<string, unknown>) => ({
  id: 'x',
  key: 'administrador-tarde',
  level: StoreChecklistLevel.ADMINISTRADOR,
  label: 'Tarde',
  startTime: '14:00',
  endTime: '19:00',
  order: 3,
  items: [{ id: 'td-01', title: 'Verificar tiempos', minutes: null }],
  updatedByEmail: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

function setup(rows: unknown[][]) {
  let call = 0;
  const repository = {
    findAll: vi.fn(async () => rows[Math.min(call++, rows.length - 1)]),
    count: vi.fn(async () => 0),
    createMany: vi.fn(async () => undefined),
    upsert: vi.fn(async (block: Record<string, unknown>) => row(block)),
    delete: vi.fn(async (key: string) => key === 'administrador-tarde'),
  };
  return { service: new StoreChecklistTemplatesService(repository as unknown as StoreChecklistBlocksRepository), repository };
}

describe('StoreChecklistTemplatesService', () => {
  it('la primera vez carga la plantilla del Excel (Servicio: Apertura y Cierre; Administrador: 3 bloques)', async () => {
    const { service, repository } = setup([[], [row({}), row({ key: 'servicio-cierre', level: 'SERVICIO', label: 'Cierre', order: 2 })]]);
    const blocks = await service.findAll();
    expect(repository.createMany).toHaveBeenCalledWith(DEFAULT_CHECKLIST_BLOCKS);
    expect(blocks.map((block) => block.key)).toEqual(['servicio-cierre', 'administrador-tarde']);
    expect(DEFAULT_CHECKLIST_BLOCKS.map((block) => [block.key, block.items.length])).toEqual([
      ['servicio-apertura', 27],
      ['servicio-cierre', 14],
      ['administrador-manana', 11],
      ['administrador-mediodia', 10],
      ['administrador-tarde', 6],
    ]);
  });

  it('lee los items guardados descartando lo inválido o repetido', () => {
    expect(parseActivities([{ id: 'a', title: ' Uno ', minutes: 5 }, { id: 'a', title: 'Repetido' }, { id: 'mal id', title: 'x' }, { id: 'b', title: '' }, { id: 'c', title: 'Dos', minutes: -3 }, 'basura'])).toEqual([
      { id: 'a', title: 'Uno', minutes: 5 },
      { id: 'c', title: 'Dos', minutes: null },
    ]);
    expect(parseActivities(null)).toEqual([]);
  });

  it('guardar valida horario e ids y limpia los textos', async () => {
    const { service, repository } = setup([[row({})]]);
    const dto = { level: StoreChecklistLevel.ADMINISTRADOR, label: ' Tarde ', startTime: '14:00', endTime: '19:00', order: 3, items: [{ id: 'td-01', title: ' Verificar ', minutes: 5 }] };
    await service.save('administrador-tarde', dto, 'admin@xoco.com');
    expect(repository.upsert).toHaveBeenCalledWith(
      { key: 'administrador-tarde', level: 'ADMINISTRADOR', label: 'Tarde', startTime: '14:00', endTime: '19:00', order: 3, items: [{ id: 'td-01', title: 'Verificar', minutes: 5 }] },
      'admin@xoco.com',
    );
    await expect(service.save('administrador-tarde', { ...dto, endTime: '13:00' }, 'a')).rejects.toThrow('después');
    await expect(service.save('administrador-tarde', { ...dto, startTime: null }, 'a')).rejects.toThrow('hora de inicio');
    await expect(service.save('administrador-tarde', { ...dto, items: [dto.items[0], dto.items[0]] }, 'a')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.save('mal clave', dto, 'a')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('quitar un bloque que no existe es 404', async () => {
    const { service } = setup([[row({})]]);
    await expect(service.remove('administrador-tarde')).resolves.toBeUndefined();
    await expect(service.remove('nada')).rejects.toBeInstanceOf(NotFoundException);
  });
});
