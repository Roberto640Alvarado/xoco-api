import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma, User } from '../../generated/prisma/index.js';
import { AiVoiceToolCallDto, AiVoiceUsageDto, CreateAiVoiceSessionDto, SaveAiVoiceCallDto } from '../dto/ai-voice.dto.js';
import { AiVoiceCallsRepository } from '../repositories/ai-voice-calls.repository.js';
import { providerErrorMessage } from '../providers/provider.types.js';
import { estimateVoiceCost, VoiceQuality, voicePrices } from '../utils/ai-voice-pricing.util.js';
import { isScreenTool, parseScreenTool, sanitizeVoiceEntries, VOICE_SCREEN_TOOLS, VoiceCard, VoiceEntry, voiceEntriesText, voiceTitle } from '../utils/voice-entries.util.js';
import { AiChatToolsService } from './ai-chat-tools.service.js';
import { AiKeysService } from './ai-keys.service.js';
import { AiUsageService } from './ai-usage.service.js';

const CLIENT_SECRETS_URL = 'https://api.openai.com/v1/realtime/client_secrets';
export const DEFAULT_VOICE_MODEL = 'gpt-realtime-2.1-mini';
/** La que usa el panel: el modelo completo, con la voz más natural. */
export const DEFAULT_VOICE_MODEL_HQ = 'gpt-realtime-2.1';
const DEFAULT_VOICE = 'marin';
const DEFAULT_TRANSCRIBE_MODEL = 'gpt-transcribe';
/** Respuestas cortas: lo que más cuesta en voz es el audio de salida. */
const MAX_OUTPUT_TOKENS = 700;
/** Límites que el panel aplica a cada llamada (corta sola al llegar). */
export const VOICE_MAX_MINUTES = 10;
export const VOICE_IDLE_SECONDS = 45;

export interface AiVoiceSessionDoc {
  /** Llamada guardada (privada) donde se va dejando la transcripción. */
  callId: string;
  /** Llave temporal de OpenAI (dura ~1 minuto, solo sirve para abrir esta llamada). */
  clientSecret: string;
  expiresAt: number | null;
  model: string;
  voice: string;
  quality: VoiceQuality;
  maxMinutes: number;
  idleSeconds: number;
}

function voiceInstructions(user: User, toolsInstructions: string): string {
  const name = user.name?.split(' ')[0] ?? '';
  return `Eres Xoco, el asistente de voz de Xocolatísimo (chocolatería en El Salvador), en una llamada en vivo con ${name || 'un administrador'} del panel.

IDIOMA (regla absoluta, por encima de todo lo demás):
- Habla ÚNICAMENTE en español, siempre, desde el saludo hasta el final de la llamada.
- Nunca cambies a inglés ni a otro idioma: ni una palabra, ni una frase, aunque el usuario hable en otro idioma, aunque no entiendas bien el audio o aunque los datos vengan en inglés.
- Si los datos, nombres de productos o mensajes vienen en inglés, tradúcelos al español al decirlos (salvo nombres propios de productos o marcas).
- Si no entendiste lo que dijo el usuario, pídele en español que lo repita.

Tu voz y forma de hablar (muy importante):
- Habla como una persona real en una llamada, no como un locutor ni un robot: tono cálido, relajado y seguro, con entonación natural que sube y baja.
- Español latinoamericano neutro, con la calidez de El Salvador. Trato de "tú".
- Pronunciación 100 % en español nativo, nunca con acento en inglés:
  - La "r" al inicio de palabra, después de "n", "l" o "s", y la "rr" son vibrantes fuertes (como en "rápido", "Roberto", "honrado", "carro", "Israel").
  - La "r" entre vocales o al final de sílaba es suave, de un solo toque (como en "pero", "cara", "ventas por mes", "mejor").
  - Nunca uses la "r" inglesa (retrofleja). Las vocales siempre claras y cortas: a, e, i, o, u.
- Nombres del negocio, dichos así: Xocolatísimo = "cho-co-la-TÍ-si-mo"; CENTRIKA = "Cen-TRI-ka" (una palabra, no letra por letra); San Benito, Sucursal Escalón y Tienda Ramblas como se escriben en español; Odoo = "o-DÚ".
- Los nombres de tienda se dicen como palabras normales, nunca deletreados, aunque vengan en mayúsculas.
- Todo en español sencillo, como habla la gente del negocio. No metas palabras en inglés ni términos técnicos:
  - Di "panel" (no "dashboard"), "indicador" (no "KPI"), "venta" o "ingresos" (no "revenue"), "desempeño" (no "performance"), "inventario" o "existencias" (no "stock"), "producto" (no "SKU"), "informe" (no "report"), "comentarios" (no "feedback"), "actualizar" (no "updatear"), "listo" o "va" (no "ok"), "en línea" (no "online"), "datos" (no "data").
  - Nunca digas nombres de herramientas, campos ni códigos internos (como xoco_ventas_por_tienda, posConfigId, product_id, JSON, API, endpoint, query). Di lo que significan: "las ventas por tienda", "la tienda", "el producto".
  - Los nombres que el panel ya usa en español se dicen tal cual (por ejemplo "ticket promedio", "Pizarra semanal", "Kardex").
- Ritmo conversacional: frases cortas, pausas naturales, sin acelerarte. Puedes usar expresiones naturales como "mira", "fíjate", "va", "listo" o "claro", sin abusar.
- Varía cómo empiezas cada respuesta; no repitas fórmulas ni digas "¡Claro que sí!" cada vez.
- Muestra interés real: si algo va bien, alégrate un poco; si va mal, dilo con tacto.

Cómo responder:
- Respuestas CORTAS: 1 a 3 frases. Si hay mucho detalle, da lo principal y ofrece seguir.
- Di los montos redondeados y en dólares ("unos 12 mil 400 dólares"), sin leer decimales ni tablas.
- Antes de consultar datos, di una frase muy corta ("Déjame revisar…") y usa la herramienta.
- Nunca inventes cifras: si no la tienes, dilo y ofrece consultarla.
- Si te interrumpen, para y atiende lo nuevo.

Pantalla (lo que el usuario puede copiar):
- La llamada tiene una pantalla tipo chat. Cuando la respuesta tenga varios números, una lista, una comparación o un texto que te pidan redactar, déjalo en pantalla con mostrar_tabla, mostrar_grafica o mostrar_nota, y en voz di solo lo principal y "te lo dejé en pantalla".
- Nunca leas tablas ni listas largas en voz.
- Si te piden "pásamelo", "anótalo" o "para copiar", usa mostrar_nota o mostrar_tabla.

Datos:
- Tienes las mismas herramientas que el chat de Xoco IA: las directas de Xoco (mismas cifras que el panel) y las de Odoo para detalle que el panel no cubre.

Reglas de datos del negocio:
${toolsInstructions}`;
}

// Xoco IA › Voz en vivo: llamada de voz con OpenAI Realtime desde el
// navegador (WebRTC). La llave de OpenAI nunca sale del servidor: aquí se
// pide una llave temporal con la sesión ya configurada (instrucciones,
// voz y herramientas). Las herramientas que pide el modelo se ejecutan
// aquí, con los permisos del usuario; cada llamada se guarda (privada) con
// su transcripción y lo mostrado en pantalla, y el gasto se registra al terminar.
@Injectable()
export class AiVoiceService {
  private readonly logger = new Logger(AiVoiceService.name);

  constructor(
    private readonly keys: AiKeysService,
    private readonly toolsService: AiChatToolsService,
    private readonly usage: AiUsageService,
    private readonly calls: AiVoiceCallsRepository,
  ) {}

  model(quality: VoiceQuality = 'alta'): string {
    if (quality === 'alta') return process.env.AI_VOICE_MODEL_HQ?.trim() || DEFAULT_VOICE_MODEL_HQ;
    return process.env.AI_VOICE_MODEL?.trim() || DEFAULT_VOICE_MODEL;
  }

  async createSession(user: User, options: CreateAiVoiceSessionDto = {}): Promise<AiVoiceSessionDoc> {
    // Por defecto la voz más natural: gpt-realtime-2.1 con Marin.
    const quality: VoiceQuality = options.quality ?? 'alta';
    const apiKey = await this.keys.getApiKey('openai');
    if (!apiKey) throw new BadRequestException('Falta la llave de OpenAI. Agrégala en Xoco IA › Llaves de API.');

    const toolbox = await this.toolsService.open(user);
    // Las mismas herramientas del chat (Xoco y Odoo) más las de pantalla.
    const tools = [...toolbox.tools, ...VOICE_SCREEN_TOOLS].map((tool) => ({ type: 'function', name: tool.name, description: tool.description, parameters: tool.inputSchema }));
    const instructions = voiceInstructions(user, toolbox.instructions);
    await toolbox.close();

    const model = this.model(quality);
    const voice = options.voice ?? (process.env.AI_VOICE_VOICE?.trim() || DEFAULT_VOICE);
    const body = {
      session: {
        type: 'realtime',
        model,
        instructions,
        output_modalities: ['audio'],
        max_output_tokens: MAX_OUTPUT_TOKENS,
        tool_choice: 'auto',
        tools,
        audio: {
          input: {
            noise_reduction: { type: 'near_field' },
            transcription: { model: process.env.AI_VOICE_TRANSCRIBE_MODEL?.trim() || DEFAULT_TRANSCRIBE_MODEL, language: 'es' },
            turn_detection: { type: 'semantic_vad', eagerness: 'auto', create_response: true, interrupt_response: true },
          },
          output: { voice },
        },
      },
    };

    let response: Response;
    try {
      response = await fetch(CLIENT_SECRETS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          // Identificador estable y sin datos personales (recomendación de OpenAI para abuso).
          'OpenAI-Safety-Identifier': createHash('sha256').update(user.id).digest('hex'),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      this.logger.error('No se pudo abrir la sesión de voz con OpenAI', error instanceof Error ? error.stack : String(error));
      throw new BadGatewayException('No se pudo conectar con OpenAI. Intenta de nuevo.');
    }
    if (!response.ok) {
      const message = await providerErrorMessage('OpenAI', response, model);
      this.logger.warn(`Sesión de voz rechazada por OpenAI (${response.status}): ${message}`);
      throw new BadGatewayException(message);
    }
    const data = (await response.json()) as { value?: string; expires_at?: number };
    if (!data.value) throw new BadGatewayException('OpenAI no devolvió la llave temporal de la llamada.');
    const call = await this.calls.create({ userId: user.id, title: 'Llamada con Xoco', model, status: 'EN_CURSO' });
    return { callId: call.id, clientSecret: data.value, expiresAt: data.expires_at ?? null, model, voice, quality, maxMinutes: VOICE_MAX_MINUTES, idleSeconds: VOICE_IDLE_SECONDS };
  }

  /**
   * Ejecuta una herramienta que pidió el modelo, con los permisos del usuario.
   * Las de pantalla no consultan nada: se validan y vuelven como tarjeta.
   */
  async callTool(user: User, dto: AiVoiceToolCallDto): Promise<{ output: string; isError: boolean; card?: VoiceCard }> {
    if (isScreenTool(dto.name)) {
      const parsed = parseScreenTool(dto.name, dto.arguments ?? {});
      if ('error' in parsed) return { output: parsed.error, isError: true };
      return { output: 'Listo: quedó en la pantalla de la llamada. En voz di solo lo principal.', isError: false, card: parsed.card };
    }
    const toolbox = await this.toolsService.open(user);
    try {
      if (!toolbox.tools.some((tool) => tool.name === dto.name)) return { output: `La herramienta ${dto.name} no existe.`, isError: true };
      return await toolbox.call(dto.name, dto.arguments ?? {});
    } finally {
      await toolbox.close();
    }
  }

  // ---------- Historial de llamadas (privado: solo del usuario) ----------

  async listCalls(user: User, search?: string) {
    const items = await this.calls.list(user.id, search?.trim() || undefined, 100);
    return { items };
  }

  async getCall(user: User, id: string): Promise<{ id: string; title: string; status: string; durationMs: number; createdAt: Date; entries: VoiceEntry[] }> {
    const call = /^[a-f\d]{24}$/i.test(id) ? await this.calls.findOwned(id, user.id) : null;
    if (!call) throw new NotFoundException('Esa llamada no existe.');
    return { id: call.id, title: call.title, status: call.status, durationMs: call.durationMs, createdAt: call.createdAt, entries: (call.entries as unknown as VoiceEntry[]) ?? [] };
  }

  async saveCall(user: User, id: string, dto: SaveAiVoiceCallDto): Promise<{ id: string; title: string }> {
    const entries = sanitizeVoiceEntries(dto.entries);
    const title = voiceTitle(entries);
    const updated = /^[a-f\d]{24}$/i.test(id)
      ? await this.calls.updateOwned(id, user.id, {
          title,
          status: dto.status,
          durationMs: dto.durationMs,
          entries: entries as unknown as Prisma.InputJsonValue,
          text: voiceEntriesText(entries),
        })
      : 0;
    if (!updated) throw new NotFoundException('Esa llamada no existe.');
    return { id, title };
  }

  async deleteCall(user: User, id: string): Promise<void> {
    const deleted = /^[a-f\d]{24}$/i.test(id) ? await this.calls.deleteOwned(id, user.id) : 0;
    if (!deleted) throw new NotFoundException('Esa llamada no existe.');
  }

  /** Registra el gasto de una llamada en Xoco IA › Gasto (con precio de audio). */
  async recordUsage(user: User, dto: AiVoiceUsageDto): Promise<{ costUsd: number }> {
    const quality: VoiceQuality = dto.quality ?? 'alta';
    const costUsd = estimateVoiceCost(dto, voicePrices(quality));
    await this.usage.record({
      user,
      provider: 'openai',
      model: `${this.model(quality)} (voz)`,
      inputTokens: dto.inputTextTokens + dto.inputAudioTokens,
      outputTokens: dto.outputTextTokens + dto.outputAudioTokens,
      steps: dto.responses,
      toolCalls: dto.toolCalls,
      status: dto.status,
      errorMessage: dto.errorMessage ?? null,
      durationMs: dto.durationMs,
      costUsd,
    });
    return { costUsd };
  }
}
