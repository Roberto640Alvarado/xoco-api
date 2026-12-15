import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { UsersModule } from './users/users.module.js';
import { AuthModule } from './auth/auth.module.js';
import { OdooModule } from './odoo/odoo.module.js';
import { SalesModule } from './sales/sales.module.js';
import { GoalsModule } from './goals/goals.module.js';
import { SalesGoalsModule } from './sales-goals/sales-goals.module.js';
import { TicketGoalsModule } from './ticket-goals/ticket-goals.module.js';
import { WholesaleGoalsModule } from './wholesale-goals/wholesale-goals.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { StockRequestsModule } from './stock-requests/stock-requests.module.js';
import { PermissionsModule } from './permissions/permissions.module.js';
import { RecipesModule } from './recipes/recipes.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { AiChatModule } from './ai-chat/ai-chat.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ApiKeysModule } from './api-keys/api-keys.module.js';
import { WeeklyReportsModule } from './weekly-reports/weekly-reports.module.js';
import { StoreChecklistsModule } from './store-checklists/store-checklists.module.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { ModuleAccessGuard } from './common/guards/module-access.guard.js';

// @nestjs/observe (tracing/logs/métricas hospedado) quedó deliberadamente
// SIN configurar (decisión explícita: "Dejarlo por ahora, sin
// configurar"). Antes estaba registrado igual con credenciales de
// ejemplo ('YOUR_APP_KEY'/'YOUR_APP_SECRET'), lo que hacía que la app SÍ
// intentara mandar telemetría a observe.nestjs.com en cada arranque y
// recibiera un 401 (el ERROR que viste en consola) — inofensivo para la
// API en sí (arranca y sirve normal), pero ruido/una llamada de red de
// más que nunca iba a funcionar con esas credenciales. Quitado del todo
// por ahora; para activarlo de verdad más adelante: crear cuenta en
// https://observe.nestjs.com, y volver a agregar `createObserveModule()`
// + `ObserveModule.forRoot({ appKey, appSecret, serviceId })` aquí con
// las credenciales reales (idealmente desde variables de entorno, no
// hardcodeadas), y pasar `instrument: ObserveInstrument` en main.ts.
@Module({
  imports: [PrismaModule, UsersModule, AuthModule, OdooModule, SalesModule, GoalsModule, SalesGoalsModule, TicketGoalsModule, WholesaleGoalsModule, InventoryModule, StockRequestsModule, PermissionsModule, RecipesModule, McpModule, AiChatModule, NotificationsModule, ApiKeysModule, WeeklyReportsModule, StoreChecklistsModule],
  controllers: [AppController],
  providers: [
    AppService,
    // Orden importa: primero autenticación (JWT), luego autorización por
    // rol, y por último autorización por módulo (panel "Permisos", Fase 3)
    // — ModuleAccessGuard solo puede angostar lo que RolesGuard ya
    // permitió, nunca ampliarlo (ver comentario en ese guard). Endpoints
    // marcados @Public() (ej. POST /auth/login) omiten los tres.
    // JwtAuthGuard también acepta llaves de API (ApiKeysModule).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: ModuleAccessGuard },
  ],
})
export class AppModule {}
