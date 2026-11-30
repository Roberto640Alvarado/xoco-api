# Llaves de API para sistemas internos

## Objetivo
Permitir que otros sistemas de la empresa (el ERP de Xocolatísimo) consuman esta API sin una sesión de usuario, con acceso total.

## Cambios realizados
- `prisma/schema.prisma`: modelo `ApiKey` (colección `api_keys`). Guarda solo el hash SHA-256, el inicio y los últimos 4 caracteres, quién la creó, vencimiento opcional, último uso y revocación.
- Módulo `api-keys`: `GET /api-keys`, `POST /api-keys` (devuelve la llave completa una sola vez) y `DELETE /api-keys/:id` (revoca). Solo `SUPER_ADMIN`.
- `JwtAuthGuard`: además del JWT acepta la llave en `X-API-Key` (o `Authorization: Bearer xoco_sk_…`).
- `AuthenticatedUser.apiKeyId`: marca los requests que llegan con llave.
- Pruebas en `src/api-keys/tests/api-keys.spec.ts`.

## Razones del cambio
- Acceso total sin crear un rol nuevo: la llave actúa como el Super admin que la creó, así los guards de rol y de módulo no cambian. Si esa cuenta se desactiva o deja de ser Super admin, la llave deja de servir.
- Solo se guarda el hash: una copia de la base no basta para usar una llave.
- Una llave no puede crear ni revocar llaves; eso se hace desde el panel con sesión.

## Resultado final
Administración → Llaves de API en xoco-app genera la llave; el ERP la guarda en Integraciones → Xoco-app y llama a la API con `X-API-Key`. Requiere `npx prisma generate` y `npm run db:push` (índice único de `keyHash`).
