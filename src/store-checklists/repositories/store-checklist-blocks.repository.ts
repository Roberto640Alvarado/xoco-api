import { Injectable } from '@nestjs/common';
import { Prisma, StoreChecklistBlock } from '../../generated/prisma/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ChecklistBlockTemplate } from '../types/store-checklist.types.js';

// Único acceso a datos permitido a store_checklist_blocks (Repository Pattern).
@Injectable()
export class StoreChecklistBlocksRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<StoreChecklistBlock[]> {
    return this.prisma.storeChecklistBlock.findMany({ orderBy: [{ level: 'asc' }, { order: 'asc' }] });
  }

  count(): Promise<number> {
    return this.prisma.storeChecklistBlock.count();
  }

  async createMany(blocks: ChecklistBlockTemplate[]): Promise<void> {
    await this.prisma.storeChecklistBlock.createMany({
      data: blocks.map((block) => ({ ...block, items: block.items as unknown as Prisma.InputJsonValue })),
    });
  }

  upsert(block: ChecklistBlockTemplate, email: string): Promise<StoreChecklistBlock> {
    const data = {
      level: block.level,
      label: block.label,
      startTime: block.startTime,
      endTime: block.endTime,
      order: block.order,
      items: block.items as unknown as Prisma.InputJsonValue,
      updatedByEmail: email,
    };
    return this.prisma.storeChecklistBlock.upsert({ where: { key: block.key }, create: { key: block.key, ...data }, update: data });
  }

  async delete(key: string): Promise<boolean> {
    const result = await this.prisma.storeChecklistBlock.deleteMany({ where: { key } });
    return result.count > 0;
  }
}
