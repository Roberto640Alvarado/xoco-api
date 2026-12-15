# Gasto de IA: todos los administradores en la lista de usuarios

## Objetivo

Que el filtro de usuario y "Por usuario" de Xoco IA → Gasto muestren a todos los administradores, no solo a los que hicieron consultas en el período.

## Cambios realizados

- `AiUsageService.find`: suma a `byUser` todos los Super admin activos (quienes pueden usar Xoco IA), con $0 si no gastaron. Se ordena por gasto y luego por nombre. Si falla la lectura de usuarios, el Gasto sale igual.
- `AiUsageService` recibe `UsersService` (UsersModule ya estaba importado en AiChatModule).
- Test: aparecen los Super admin activos sin gasto; no aparecen los inactivos ni los de otros roles.

## Razones del cambio

Pedido del usuario: "no me sale todos los admin". La lista salía solo de los registros de consultas del período.

## Resultado final

- `tsc` sin errores.
- vitest: 37 archivos y 271 tests en verde.
- oxlint limpio.
