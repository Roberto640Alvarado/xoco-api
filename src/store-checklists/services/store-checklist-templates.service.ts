import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { StoreChecklistBlock, StoreChecklistLevel } from '../../generated/prisma/index.js';
import { CHECKLIST_ACTIVITY_TITLE_MAX, CHECKLIST_BLOCK_MAX_ITEMS, CHECKLIST_ID_PATTERN, CHECKLIST_MAX_BLOCKS, DEFAULT_CHECKLIST_BLOCKS } from '../constants/store-checklist.const.js';
import type { SaveChecklistBlockDto } from '../dto/save-checklist-block.dto.js';
import { StoreChecklistBlocksRepository } from '../repositories/store-checklist-blocks.repository.js';
import type { ChecklistActivity, ChecklistBlockTemplate } from '../types/store-checklist.types.js';
import { timeToMinutes } from '../utils/store-checklist-time.util.js';

const LEVEL_ORDER: StoreChecklistLevel[] = [StoreChecklistLevel.SERVICIO, StoreChecklistLevel.ADMINISTRADOR];

/** Lee los items guardados como Json, descartando lo que no tenga la forma esperada. */
export function parseActivities(raw: unknown): ChecklistActivity[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: ChecklistActivity[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { id, title, minutes } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !CHECKLIST_ID_PATTERN.test(id) || seen.has(id)) continue;
    if (typeof title !== 'string' || !title.trim()) continue;
    seen.add(id);
    items.push({
      id,
      title: title.trim().slice(0, CHECKLIST_ACTIVITY_TITLE_MAX),
      minutes: typeof minutes === 'number' && Number.isInteger(minutes) && minutes > 0 ? minutes : null,
    });
    if (items.length >= CHECKLIST_BLOCK_MAX_ITEMS) break;
  }
  return items;
}

function toTemplate(block: StoreChecklistBlock): ChecklistBlockTemplate {
  return {
    key: block.key,
    level: block.level,
    label: block.label,
    startTime: block.startTime ?? null,
    endTime: block.endTime ?? null,
    order: block.order,
    items: parseActivities(block.items),
  };
}

/**
 * Plantillas de las listas de chequeo (qué bloques y actividades llena cada
 * nivel de la tienda). La primera vez se cargan las del Excel de operaciones;
 * después las editan Super admin y Finanzas desde el panel.
 */
@Injectable()
export class StoreChecklistTemplatesService {
  private readonly logger = new Logger(StoreChecklistTemplatesService.name);
  private seeding: Promise<void> | null = null;

  constructor(private readonly repository: StoreChecklistBlocksRepository) {}

  /** Todos los bloques, por nivel (Servicio primero) y en su orden. */
  async findAll(): Promise<ChecklistBlockTemplate[]> {
    let blocks = await this.repository.findAll();
    if (blocks.length === 0) {
      await this.seedDefaults();
      blocks = await this.repository.findAll();
    }
    return blocks
      .map(toTemplate)
      .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || a.order - b.order || a.label.localeCompare(b.label));
  }

  async save(key: string, dto: SaveChecklistBlockDto, email: string): Promise<ChecklistBlockTemplate> {
    if (!CHECKLIST_ID_PATTERN.test(key)) throw new BadRequestException('El bloque tiene una clave inválida.');
    const startTime = dto.startTime || null;
    const endTime = dto.endTime || null;
    if (endTime && !startTime) throw new BadRequestException('Si el bloque tiene hora de fin, también necesita hora de inicio.');
    if (startTime && endTime && timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      throw new BadRequestException('La hora de fin debe ser después de la hora de inicio.');
    }
    const ids = new Set<string>();
    for (const item of dto.items) {
      if (ids.has(item.id)) throw new BadRequestException('Hay dos actividades con el mismo id.');
      ids.add(item.id);
    }
    const current = await this.findAll();
    if (!current.some((block) => block.key === key) && current.length >= CHECKLIST_MAX_BLOCKS) {
      throw new BadRequestException(`Puede haber hasta ${CHECKLIST_MAX_BLOCKS} bloques en total.`);
    }
    const saved = await this.repository.upsert(
      {
        key,
        level: dto.level,
        label: dto.label.trim(),
        startTime,
        endTime,
        order: dto.order,
        items: dto.items.map((item) => ({ id: item.id, title: item.title.trim(), minutes: item.minutes ?? null })),
      },
      email,
    );
    return toTemplate(saved);
  }

  async remove(key: string): Promise<void> {
    if (!(await this.repository.delete(key))) throw new NotFoundException('Ese bloque no existe.');
  }

  /** Carga la plantilla del Excel una sola vez, aunque lleguen varias consultas a la vez. */
  private seedDefaults(): Promise<void> {
    this.seeding ??= (async () => {
      if ((await this.repository.count()) > 0) return;
      await this.repository.createMany(DEFAULT_CHECKLIST_BLOCKS);
      this.logger.log('Listas de chequeo: se cargó la plantilla inicial (Servicio y Administrador).');
    })().finally(() => {
      this.seeding = null;
    });
    return this.seeding;
  }
}
