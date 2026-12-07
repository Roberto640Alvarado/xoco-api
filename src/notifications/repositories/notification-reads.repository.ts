import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

// Único acceso a datos de notification_reads (ver CLAUDE.md, Repository Pattern).
@Injectable()
export class NotificationReadsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** De estos ids, cuáles ya leyó el usuario. */
  async findReadIds(userId: string, notificationIds: string[]): Promise<Set<string>> {
    if (notificationIds.length === 0) return new Set();
    const rows = await this.prisma.notificationRead.findMany({
      where: { userId, notificationId: { in: notificationIds } },
      select: { notificationId: true },
    });
    return new Set(rows.map((row) => row.notificationId));
  }

  /** Marca como leídas (las que ya estaban se quedan igual). */
  async markRead(userId: string, notificationIds: string[]): Promise<void> {
    const already = await this.findReadIds(userId, notificationIds);
    const missing = [...new Set(notificationIds)].filter((id) => !already.has(id));
    if (missing.length === 0) return;
    await this.prisma.notificationRead.createMany({ data: missing.map((notificationId) => ({ userId, notificationId })) });
  }

  /** Limpia lo leído hace mucho (las notificaciones de esa fecha ya no salen). */
  async deleteOlderThan(userId: string, before: Date): Promise<void> {
    await this.prisma.notificationRead.deleteMany({ where: { userId, readAt: { lt: before } } });
  }
}
