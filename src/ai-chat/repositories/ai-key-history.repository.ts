import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface AiKeyHistoryEntryData {
  provider: string;
  last4: string | null;
  savedByEmail: string;
  resetUsage: boolean;
  savedAt?: Date;
}

// Único acceso a la colección ai_key_history.
@Injectable()
export class AiKeyHistoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Llaves de un proveedor, de la más antigua a la más reciente. */
  findByProvider(provider: string) {
    return this.prisma.aiKeyHistory.findMany({ where: { provider }, orderBy: { savedAt: 'asc' } });
  }

  create(data: AiKeyHistoryEntryData) {
    return this.prisma.aiKeyHistory.create({ data });
  }
}
