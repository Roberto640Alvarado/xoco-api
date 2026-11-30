import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface CreateApiKeyData {
  name: string;
  keyHash: string;
  keyPrefix: string;
  last4: string;
  createdById: string;
  createdByEmail: string;
  expiresAt: Date | null;
}

// Único acceso a la colección api_keys.
@Injectable()
export class ApiKeysRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.apiKey.findMany({ orderBy: { createdAt: 'desc' } });
  }

  findById(id: string) {
    return this.prisma.apiKey.findUnique({ where: { id } });
  }

  findByHash(keyHash: string) {
    return this.prisma.apiKey.findUnique({ where: { keyHash } });
  }

  create(data: CreateApiKeyData) {
    return this.prisma.apiKey.create({ data });
  }

  revoke(id: string, revokedByEmail: string) {
    return this.prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date(), revokedByEmail } });
  }

  touch(id: string) {
    return this.prisma.apiKey.update({ where: { id }, data: { lastUsedAt: new Date() } });
  }
}
