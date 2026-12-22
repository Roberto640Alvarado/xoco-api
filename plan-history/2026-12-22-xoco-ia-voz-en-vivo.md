# Xoco IA › Voz en vivo

## Objetivo
Que el Super admin hable con Xoco como en una llamada (estilo ChatGPT voz / Gemini Live), con datos reales del negocio y gastando poco.

## Cambios realizados
- xoco-api (`ai-chat`): `AiVoiceController` + `AiVoiceService`.
  - `POST /ai-chat/voice/session`: pide a OpenAI una llave temporal (`/v1/realtime/client_secrets`) con la sesión ya configurada: modelo `gpt-realtime-2.1-mini` (AI_VOICE_MODEL), voz `marin` (AI_VOICE_VOICE), instrucciones en español con respuestas cortas, `max_output_tokens` 700, VAD semántico con interrupción, transcripción (`gpt-transcribe`, AI_VOICE_TRANSCRIBE_MODEL) y solo las herramientas `xoco_*` del conector.
  - `POST /ai-chat/voice/tools`: ejecuta la herramienta que pide el modelo, con los permisos del usuario.
  - `POST /ai-chat/voice/usage`: registra la llamada en Gasto con precio de audio aparte (`ai-voice-pricing.util.ts`, ajustable con AI_VOICE_PRICE_*).
- xoco-app: Xoco IA › "Voz en vivo" (`/dashboard/ia-xoco/voz`), hook `useVoiceCall` (WebRTC con OpenAI, transcripción, herramientas, mute, corte por 10 min o 45 s de silencio, gasto con `keepalive`) y vista con el personaje de Xoco reaccionando al volumen.

## Razones del cambio
La llave de OpenAI ya existe en el panel; gpt-realtime-2.1-mini es la opción en vivo más barata de OpenAI. La llave real nunca sale del servidor.

## Resultado final
Llamada de voz solo para Super admin, con tests del servicio y del cálculo de costo en xoco-api.

## Segunda vuelta (mismo día)
- Acceso completo como el chat: la voz recibe todas las herramientas del conector (Xoco y Odoo), no solo las `xoco_*`.
- Herramientas de pantalla: `mostrar_tabla`, `mostrar_grafica` (las del chat) y `mostrar_nota` (texto para copiar). La API las valida y las devuelve como tarjeta; en voz Xoco dice solo lo principal.
- Historial privado: modelo `AiVoiceCall` (`ai_voice_calls`), creado al abrir la sesión y guardado solo durante y al final de la llamada (`PUT /ai-chat/voice/calls/:id`, entradas validadas). `GET /calls`, `GET /calls/:id` y `DELETE /calls/:id` filtran siempre por el usuario conectado.
- Panel: nuevo diseño (escenario oscuro con Xoco, anillos y ondas que siguen la voz, botones tipo llamada), conversación tipo chat con tablas, gráficas y notas copiables ("Copiar todo"), y "Tus llamadas" (buscar, abrir y borrar con confirmación).

## Prueba con GPT-Live (descartada)
- Se probó pasar la voz a GPT-Live (voz salvadoreña por descripción y respaldo gpt-6-luna), pero tardaba mucho en responder. Se regresó a OpenAI Realtime.
- Queda así: gpt-realtime-2.1 con la voz Marin, saludo al conectar, instrucciones de pronunciación en español (r/rr, nombres del negocio), esfera WebGL (`components/ui/voice-powered-orb.tsx`, ogl), historial privado y tarjetas para copiar.
