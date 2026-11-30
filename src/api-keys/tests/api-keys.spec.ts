import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ApiKey } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import type { UsersService } from '../../users/services/users.service.js';
import type { ApiKeysRepository } from '../repositories/api-keys.repository.js';
import { ApiKeysService } from '../services/api-keys.service.js';
import { ApiKeyStatus } from '../doc/api-key.doc.js';
import { extractApiKey, generateApiKey, hashApiKey, isApiKeyFormat, maskApiKey } from '../utils/api-key.util.js';

const OWNER_ID = '64b7f0c2a1b2c3d4e5f60718';
const KEY_ID = '64b7f0c2a1b2c3d4e5f60719';

const admin: AuthenticatedUser = {
  id: OWNER_ID,
  email: 'admin@xoco.sv',
  role: 'SUPER_ADMIN',
  posConfigId: null,
  inventoryEnabled: false,
};

function storedKey(overrides: Partial<ApiKey> = {}): ApiKey {
  return {
    id: KEY_ID,
    name: 'ERP',
    keyHash: 'hash',
    keyPrefix: 'xoco_sk_Ab12',
    last4: 'wxyz',
    createdById: OWNER_ID,
    createdByEmail: 'admin@xoco.sv',
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    revokedByEmail: null,
    createdAt: new Date('2026-11-01T00:00:00Z'),
    updatedAt: new Date('2026-11-01T00:00:00Z'),
    ...overrides,
  };
}

function setup(key: ApiKey | null = storedKey(), owner: Record<string, unknown> | null = { id: OWNER_ID, email: 'admin@xoco.sv', role: 'SUPER_ADMIN', isActive: true, posConfigId: null, inventoryEnabled: null }) {
  const repository = {
    findAll: vi.fn(async () => (key ? [key] : [])),
    findById: vi.fn(async () => key),
    findByHash: vi.fn(async () => key),
    create: vi.fn(async (data: Partial<ApiKey>) => storedKey({ ...data })),
    revoke: vi.fn(async () => storedKey({ revokedAt: new Date(), revokedByEmail: 'admin@xoco.sv' })),
    touch: vi.fn(async () => key),
  };
  const users = { findById: vi.fn(async () => owner) };
  const service = new ApiKeysService(repository as unknown as ApiKeysRepository, users as unknown as UsersService);
  return { service, repository, users };
}

describe('utilidades de llaves de API', () => {
  it('genera llaves con prefijo y guarda solo el hash', () => {
    const key = generateApiKey();
    expect(key.plain.startsWith('xoco_sk_')).toBe(true);
    expect(key.plain.length).toBeGreaterThan(40);
    expect(key.hash).toBe(hashApiKey(key.plain));
    expect(key.hash).not.toContain(key.plain);
    expect(key.keyPrefix).toBe(key.plain.slice(0, 12));
    expect(key.last4).toBe(key.plain.slice(-4));
    expect(generateApiKey().plain).not.toBe(key.plain);
    expect(maskApiKey(key.keyPrefix, key.last4)).toBe(`${key.keyPrefix}••••${key.last4}`);
  });

  it('lee la llave de X-API-Key o de Authorization, pero no confunde un JWT', () => {
    expect(extractApiKey({ 'x-api-key': ' xoco_sk_abcdef ' })).toBe('xoco_sk_abcdef');
    expect(extractApiKey({ authorization: 'Bearer xoco_sk_abcdef' })).toBe('xoco_sk_abcdef');
    expect(extractApiKey({ authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.x.y' })).toBeNull();
    expect(extractApiKey({})).toBeNull();
    expect(isApiKeyFormat('xoco_sk_')).toBe(false);
  });
});

describe('ApiKeysService', () => {
  it('crea una llave y devuelve la llave completa solo al crearla', async () => {
    const { service, repository } = setup();
    const created = await service.create({ name: 'ERP', durationDays: 30 }, admin);
    expect(created.apiKey.startsWith('xoco_sk_')).toBe(true);
    const data = repository.create.mock.calls[0]?.[0] as Partial<ApiKey>;
    expect(data.keyHash).toBe(hashApiKey(created.apiKey));
    expect(data).not.toHaveProperty('apiKey');
    expect(data.createdById).toBe(OWNER_ID);
    expect(data.expiresAt).toBeInstanceOf(Date);

    const listed = await service.list();
    expect(listed[0]).not.toHaveProperty('apiKey');
    expect(listed[0]).not.toHaveProperty('keyHash');
    expect(listed[0]?.maskedKey).toBe('xoco_sk_Ab12••••wxyz');
  });

  it('una llave no puede crear ni revocar llaves', async () => {
    const { service } = setup();
    const viaKey = { ...admin, apiKeyId: KEY_ID };
    await expect(service.create({ name: 'Otra' }, viaKey)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.revoke(KEY_ID, viaKey)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('revoca y responde 404 si no existe', async () => {
    const { service, repository } = setup();
    expect((await service.revoke(KEY_ID, admin)).status).toBe(ApiKeyStatus.REVOCADA);
    expect(repository.revoke).toHaveBeenCalledWith(KEY_ID, 'admin@xoco.sv');
    await expect(setup(null).service.revoke(KEY_ID, admin)).rejects.toBeInstanceOf(NotFoundException);
    await expect(setup().service.revoke('no-es-id', admin)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('autentica como el Super admin que creó la llave', async () => {
    const { service, repository } = setup();
    const user = await service.authenticate('xoco_sk_valida123');
    expect(repository.findByHash).toHaveBeenCalledWith(hashApiKey('xoco_sk_valida123'));
    expect(user).toEqual({ ...admin, apiKeyId: KEY_ID });
    expect(repository.touch).toHaveBeenCalledWith(KEY_ID);
  });

  it('rechaza llaves desconocidas, revocadas, vencidas o de una cuenta que ya no es Super admin', async () => {
    await expect(setup(null).service.authenticate('xoco_sk_nada1234')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(setup().service.authenticate('otro-formato')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(setup(storedKey({ revokedAt: new Date() })).service.authenticate('xoco_sk_valida123')).rejects.toThrow('revocada');
    await expect(setup(storedKey({ expiresAt: new Date(Date.now() - 1000) })).service.authenticate('xoco_sk_valida123')).rejects.toThrow('venció');
    await expect(
      setup(storedKey(), { id: OWNER_ID, email: 'x', role: 'FINANZAS', isActive: true }).service.authenticate('xoco_sk_valida123'),
    ).rejects.toThrow('Super admin');
    await expect(
      setup(storedKey(), { id: OWNER_ID, email: 'x', role: 'SUPER_ADMIN', isActive: false }).service.authenticate('xoco_sk_valida123'),
    ).rejects.toThrow('Super admin');
  });

  it('no escribe el último uso en cada request', async () => {
    const { service, repository } = setup(storedKey({ lastUsedAt: new Date() }));
    await service.authenticate('xoco_sk_valida123');
    expect(repository.touch).not.toHaveBeenCalled();
  });
});
