import { Injectable } from '@nestjs/common';
import { StoreChecklistLevel, StoreChecklistMark, StoreChecklistStatus } from '../../generated/prisma/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface SaveMarkData {
  posConfigId: number;
  date: string;
  blockKey: string;
  blockLabel: string;
  level: StoreChecklistLevel;
  itemId: string;
  itemTitle: string;
  status: StoreChecklistStatus;
  note: string | null;
  byEmail: string;
  byName: string | null;
}

// Único acceso a datos permitido a store_checklist_marks (Repository Pattern).
@Injectable()
export class StoreChecklistMarksRepository {
  constructor(private readonly prisma: PrismaService) {}

  findDay(posConfigId: number, date: string): Promise<StoreChecklistMark[]> {
    return this.prisma.storeChecklistMark.findMany({ where: { posConfigId, date } });
  }

  /** Solo lo necesario para contar (cuadrícula de la semana). */
  findRange(dateFrom: string, dateTo: string): Promise<Pick<StoreChecklistMark, 'posConfigId' | 'date' | 'blockKey' | 'itemId' | 'status'>[]> {
    return this.prisma.storeChecklistMark.findMany({
      where: { date: { gte: dateFrom, lte: dateTo } },
      select: { posConfigId: true, date: true, blockKey: true, itemId: true, status: true },
    });
  }

  /** Guarda la marca; si se vuelve a marcar, queda lo último (estado, nota, quién y cuándo). */
  save(data: SaveMarkData): Promise<StoreChecklistMark> {
    const { posConfigId, date, blockKey, itemId } = data;
    return this.prisma.storeChecklistMark.upsert({
      where: { posConfigId_date_blockKey_itemId: { posConfigId, date, blockKey, itemId } },
      create: data,
      update: { ...data, at: new Date() },
    });
  }

  async remove(posConfigId: number, date: string, blockKey: string, itemId: string): Promise<void> {
    await this.prisma.storeChecklistMark.deleteMany({ where: { posConfigId, date, blockKey, itemId } });
  }

  /** Actividades marcadas "No" desde `since`, lo más reciente primero (campana de Admin/Finanzas). */
  findNoSince(since: Date, take: number): Promise<StoreChecklistMark[]> {
    return this.prisma.storeChecklistMark.findMany({ where: { status: StoreChecklistStatus.NO, at: { gte: since } }, orderBy: { at: 'desc' }, take });
  }
}
