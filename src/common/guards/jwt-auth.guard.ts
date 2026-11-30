import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { AuthenticatedUser } from '../interfaces/jwt-payload.interface.js';
import { ApiKeysService } from '../../api-keys/services/api-keys.service.js';
import { extractApiKey } from '../../api-keys/utils/api-key.util.js';

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

/**
 * Guard global de autenticación (registrado en AppModule vía APP_GUARD).
 * Acepta el JWT de una sesión del panel o, para otros sistemas de la empresa
 * (ej. el ERP), una llave de API en `X-API-Key` (o `Authorization: Bearer
 * xoco_sk_…`). La llave actúa como el Super admin que la creó, así que los
 * guards que siguen (roles y módulos) la tratan igual que a esa cuenta.
 * Los endpoints marcados con @Public() (ej. POST /auth/login) omiten la
 * validación.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly apiKeysService: ApiKeysService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const apiKey = extractApiKey(request.headers);

    if (apiKey) {
      request.user = await this.apiKeysService.authenticate(apiKey);
      return true;
    }

    return (await super.canActivate(context)) as boolean;
  }
}
