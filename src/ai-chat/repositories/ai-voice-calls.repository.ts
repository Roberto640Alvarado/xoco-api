import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const SUMMARY_SELECT = { id: true, title: true, status: true, durationMs: true, createdAt: true, updatedAt: true } as const;

// Único acceso a ai_voice_calls. Todas las consultas llevan el userId del
// dueño: nadie ve ni toca la llamada de otro.
@Injectable()
export class AiVoiceCallsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: { userId: string; title: string; model: string; status: string }) {
    return this.prisma.aiVoiceCall.create({ data: { ...data, entries: [] } });
  }

  findOwned(id: string, userId: string) {
    return this.prisma.aiVoiceCall.findFirst({ where: { id, userId } });
  }

  list(userId: string, search: string | undefined, take: number) {
    const where: Prisma.AiVoiceCallWhereInput = search
      ? { userId, OR: [{ title: { contains: search, mode: 'insensitive' } }, { text: { contains: search, mode: 'insensitive' } }] }
      : { userId };
    return this.prisma.aiVoiceCall.findMany({ where, orderBy: { createdAt: 'desc' }, take, select: SUMMARY_SELECT });
  }

  /** Solo si es del usuario: devuelve cuántas filas cambió (0 = no existe o es de otro). */
  async updateOwned(id: string, userId: string, data: { title: string; status: string; durationMs: number; entries: Prisma.InputJsonValue; text: string }) {
    const result = await this.prisma.aiVoiceCall.updateMany({ where: { id, userId }, data });
    return result.count;
  }

  async deleteOwned(id: string, userId: string) {
    const result = await this.prisma.aiVoiceCall.deleteMany({ where: { id, userId } });
    return result.count;
  }
}
