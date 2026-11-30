import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { ApiKeysController } from './controllers/api-keys.controller.js';
import { ApiKeysRepository } from './repositories/api-keys.repository.js';
import { ApiKeysService } from './services/api-keys.service.js';

// Exporta ApiKeysService para JwtAuthGuard (registrado en AppModule), que
// acepta una llave de API en lugar del JWT.
@Module({
  imports: [UsersModule],
  controllers: [ApiKeysController],
  providers: [ApiKeysRepository, ApiKeysService],
  exports: [ApiKeysService],
})
export class ApiKeysModule {}
