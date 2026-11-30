import { ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { ApiKey, Role } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { UsersService } from '../../users/services/users.service.js';
import { ApiKeyDoc, ApiKeyStatus, CreatedApiKeyDoc } from '../doc/api-key.doc.js';
import { CreateApiKeyDto } from '../dto/create-api-key.dto.js';
import { ApiKeysRepository } from '../repositories/api-keys.repository.js';
import { generateApiKey, hashApiKey, isApiKeyFormat, maskApiKey } from '../utils/api-key.util.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// lastUsedAt se actualiza como mucho una vez por minuto por llave, para no
// escribir en la base en cada request del otro sistema.
const TOUCH_INTERVAL_MS = 60_000;
const OBJECT_ID = /^[a-f\d]{24}$/i;

function statusOf(key: ApiKey, now = new Date()): ApiKeyStatus {
  if (key.revokedAt) return ApiKeyStatus.REVOCADA;
  if (key.expiresAt && key.expiresAt <= now) return ApiKeyStatus.VENCIDA;
  return ApiKeyStatus.ACTIVA;
}

function toDoc(key: ApiKey): ApiKeyDoc {
  return plainToInstance(
    ApiKeyDoc,
    { ...key, maskedKey: maskApiKey(key.keyPrefix, key.last4), status: statusOf(key) },
    { excludeExtraneousValues: true },
  );
}

/**
 * Llaves de API para sistemas internos (ej. el ERP). Una llave da acceso
 * total: actúa como el Super admin que la creó, con sus mismos permisos, y se
 * vuelve a comprobar en cada request que esa cuenta siga activa y siga siendo
 * Super admin.
 */
@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(
    private readonly repository: ApiKeysRepository,
    private readonly usersService: UsersService,
  ) {}

  async list(): Promise<ApiKeyDoc[]> {
    const keys = await this.repository.findAll();
    return keys.map(toDoc);
  }

  async create(dto: CreateApiKeyDto, user: AuthenticatedUser): Promise<CreatedApiKeyDoc> {
    this.assertManagedByPerson(user);
    const generated = generateApiKey();
    const created = await this.repository.create({
      name: dto.name,
      keyHash: generated.hash,
      keyPrefix: generated.keyPrefix,
      last4: generated.last4,
      createdById: user.id,
      createdByEmail: user.email,
      expiresAt: dto.durationDays ? new Date(Date.now() + dto.durationDays * DAY_MS) : null,
    });
    return plainToInstance(
      CreatedApiKeyDoc,
      { ...toDoc(created), apiKey: generated.plain },
      { excludeExtraneousValues: true },
    );
  }

  async revoke(id: string, user: AuthenticatedUser): Promise<ApiKeyDoc> {
    this.assertManagedByPerson(user);
    const key = OBJECT_ID.test(id) ? await this.repository.findById(id) : null;
    if (!key) throw new NotFoundException('La llave de API no existe.');
    if (key.revokedAt) return toDoc(key);
    return toDoc(await this.repository.revoke(id, user.email));
  }

  /** Valida la llave de un request y devuelve el usuario con el que actúa. */
  async authenticate(plain: string): Promise<AuthenticatedUser> {
    const key = isApiKeyFormat(plain) ? await this.repository.findByHash(hashApiKey(plain)) : null;
    if (!key) throw new UnauthorizedException('Llave de API inválida.');

    const status = statusOf(key);
    if (status === ApiKeyStatus.REVOCADA) throw new UnauthorizedException('La llave de API fue revocada.');
    if (status === ApiKeyStatus.VENCIDA) throw new UnauthorizedException('La llave de API venció.');

    const owner = await this.usersService.findById(key.createdById);
    if (!owner || !owner.isActive || owner.role !== Role.SUPER_ADMIN) {
      throw new UnauthorizedException('La cuenta que creó esta llave ya no es un Super admin activo.');
    }

    this.touch(key);
    return {
      id: owner.id,
      email: owner.email,
      role: owner.role,
      posConfigId: owner.posConfigId,
      inventoryEnabled: owner.inventoryEnabled === true,
      apiKeyId: key.id,
    };
  }

  // Las llaves se administran desde el panel, por una persona: una llave no
  // puede crear ni revocar llaves.
  private assertManagedByPerson(user: AuthenticatedUser): void {
    if (user.apiKeyId) {
      throw new ForbiddenException('Las llaves de API solo se administran desde el panel, con tu sesión.');
    }
  }

  private touch(key: ApiKey): void {
    if (key.lastUsedAt && Date.now() - key.lastUsedAt.getTime() < TOUCH_INTERVAL_MS) return;
    this.repository.touch(key.id).catch((error: unknown) => {
      this.logger.warn(`No se pudo registrar el uso de la llave ${key.id}: ${String(error)}`);
    });
  }
}
