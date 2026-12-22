import { Body, Controller, Delete, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '../../generated/prisma/index.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { User } from '../../common/decorators/user.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import { UsersService } from '../../users/services/users.service.js';
import { AiVoiceToolCallDto, AiVoiceUsageDto, CreateAiVoiceSessionDto, FindAiVoiceCallsQueryDto, SaveAiVoiceCallDto } from '../dto/ai-voice.dto.js';
import { AiVoiceService } from '../services/ai-voice.service.js';

// Xoco IA › Voz en vivo: solo Super admin, igual que el chat.
@ApiTags('ai-chat')
@ApiBearerAuth()
@Roles(Role.SUPER_ADMIN)
@Controller('ai-chat/voice')
export class AiVoiceController {
  constructor(
    private readonly voice: AiVoiceService,
    private readonly usersService: UsersService,
  ) {}

  private async user(authUser: AuthenticatedUser) {
    const user = await this.usersService.findById(authUser.id);
    if (!user) throw new NotFoundException('Usuario no encontrado.');
    return user;
  }

  @Post('session')
  @HttpCode(200)
  @ApiOperation({ summary: 'Abre una llamada de voz con OpenAI Realtime: crea la llamada en el historial (privada) y devuelve una llave temporal (≈1 min) con la sesión ya configurada (voz, instrucciones y herramientas).' })
  @ApiResponse({ status: 400, description: 'Falta la llave de OpenAI.' })
  @ApiResponse({ status: 502, description: 'OpenAI rechazó o no respondió.' })
  async session(@User() authUser: AuthenticatedUser, @Body() dto: CreateAiVoiceSessionDto) {
    return this.voice.createSession(await this.user(authUser), dto);
  }

  @Post('tools')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ejecuta una herramienta que pidió el modelo durante la llamada (las del conector, con los permisos del usuario) o valida una de pantalla (tabla, gráfica o nota) y la devuelve como tarjeta.' })
  async tool(@User() authUser: AuthenticatedUser, @Body() dto: AiVoiceToolCallDto) {
    return this.voice.callTool(await this.user(authUser), dto);
  }

  @Post('usage')
  @HttpCode(200)
  @ApiOperation({ summary: 'Registra el gasto de una llamada de voz en Xoco IA › Gasto (tokens de texto y audio, con su precio).' })
  async usage(@User() authUser: AuthenticatedUser, @Body() dto: AiVoiceUsageDto) {
    return this.voice.recordUsage(await this.user(authUser), dto);
  }

  @Get('calls')
  @ApiOperation({ summary: 'Llamadas de voz del usuario conectado (solo las suyas), la más reciente primero.' })
  @ApiQuery({ name: 'search', required: false })
  async listCalls(@User() authUser: AuthenticatedUser, @Query() query: FindAiVoiceCallsQueryDto) {
    return this.voice.listCalls(await this.user(authUser), query.search);
  }

  @Get('calls/:id')
  @ApiOperation({ summary: 'Una llamada propia con su transcripción y lo que Xoco dejó en pantalla.' })
  @ApiParam({ name: 'id' })
  async getCall(@User() authUser: AuthenticatedUser, @Param('id') id: string) {
    return this.voice.getCall(await this.user(authUser), id);
  }

  @Put('calls/:id')
  @ApiOperation({ summary: 'Guarda la transcripción y las tarjetas de una llamada propia (se valida todo antes de guardar).' })
  @ApiParam({ name: 'id' })
  async saveCall(@User() authUser: AuthenticatedUser, @Param('id') id: string, @Body() dto: SaveAiVoiceCallDto) {
    return this.voice.saveCall(await this.user(authUser), id, dto);
  }

  @Delete('calls/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Borra una llamada propia del historial.' })
  @ApiParam({ name: 'id' })
  async deleteCall(@User() authUser: AuthenticatedUser, @Param('id') id: string) {
    await this.voice.deleteCall(await this.user(authUser), id);
  }
}
