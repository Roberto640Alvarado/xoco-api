import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { ApiKeyDoc, CreatedApiKeyDoc } from '../doc/api-key.doc.js';
import { CreateApiKeyDto } from '../dto/create-api-key.dto.js';
import { ApiKeysService } from '../services/api-keys.service.js';

// Exclusivo de SUPER_ADMIN (Administración → Llaves de API).
@ApiTags('api-keys')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Get()
  @ApiOperation({ summary: 'Lista las llaves de API (enmascaradas) con su estado y último uso.' })
  @ApiResponse({ status: 200, type: [ApiKeyDoc] })
  list(): Promise<ApiKeyDoc[]> {
    return this.apiKeysService.list();
  }

  @Post()
  @ApiOperation({
    summary: 'Genera una llave de API con acceso total (actúa como el Super admin que la crea). La llave completa solo se devuelve aquí.',
  })
  @ApiResponse({ status: 201, type: CreatedApiKeyDoc })
  @ApiResponse({ status: 403, description: 'Una llave de API no puede crear llaves.' })
  create(@Body() dto: CreateApiKeyDto, @User() user: AuthenticatedUser): Promise<CreatedApiKeyDoc> {
    return this.apiKeysService.create(dto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revoca una llave de API: deja de funcionar de inmediato y queda en el historial.' })
  @ApiParam({ name: 'id', description: 'Id de la llave.' })
  @ApiResponse({ status: 200, type: ApiKeyDoc })
  @ApiResponse({ status: 404, description: 'La llave no existe.' })
  revoke(@Param('id') id: string, @User() user: AuthenticatedUser): Promise<ApiKeyDoc> {
    return this.apiKeysService.revoke(id, user);
  }
}
