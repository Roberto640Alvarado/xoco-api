// Tipos comunes a los proveedores de IA (Claude y OpenAI): el bucle del
// agente (AiChatService) no sabe de qué API viene cada paso.

export type AiProviderKey = 'claude' | 'openai';

/** Herramienta en formato neutro (JSON Schema de entrada). */
export interface AiToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface AiToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface AiToolResult {
  id: string;
  name: string;
  output: string;
  isError: boolean;
}

export interface AiStep {
  text: string;
  toolCalls: AiToolCall[];
  usage: { inputTokens: number; outputTokens: number };
}

/**
 * Archivo adjunto ya listo para mandarse a la IA. Imágenes y PDF van en
 * base64 (ambos proveedores los leen directo); los de texto (CSV, TXT, JSON,
 * y Excel que el panel convierte a CSV) van como texto.
 */
export type AiAttachmentContent =
  | { kind: 'image'; name: string; mimeType: string; data: string }
  | { kind: 'pdf'; name: string; data: string }
  | { kind: 'text'; name: string; text: string };

/** Mensaje del historial (texto y, en preguntas, archivos adjuntos). */
export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: AiAttachmentContent[];
}

/** Cómo se presenta un archivo de texto dentro del mensaje. */
export function attachmentTextBlock(attachment: { name: string; text: string }): string {
  return `Archivo adjunto "${attachment.name}":\n\n${attachment.text}`;
}

/** Una conversación en curso con un proveedor: guarda sus mensajes en su propio formato. */
export interface AiStepOptions {
  /** false: el modelo ya no puede pedir herramientas y debe responder con lo que tiene. */
  allowTools?: boolean;
}

export interface AiProviderSession {
  step(signal?: AbortSignal, options?: AiStepOptions): Promise<AiStep>;
  addToolResults(results: AiToolResult[]): void;
}

export interface AiSessionInput {
  apiKey: string;
  model: string;
  system: string;
  tools: AiToolDefinition[];
  messages: AiChatMessage[];
  /** Tope de tokens de salida (ej. para generar el título de un chat). */
  maxTokens?: number;
}

export interface AiProvider {
  readonly key: AiProviderKey;
  readonly label: string;
  startSession(input: AiSessionInput): AiProviderSession;
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const NO_CREDIT = /credit|balance|billing|quota|insufficient|payment/i;
const WHERE_TO_FIX = 'Revísala en Xoco IA → Llaves de API (botón "Probar ahora").';

/**
 * Mensaje corto y seguro del error de un proveedor (sin llaves ni cuerpos
 * largos). Distingue llave revocada, llave sin acceso al modelo y cuenta sin
 * crédito, para que quien lo vea sepa qué arreglar en Llaves de API.
 */
export async function providerErrorMessage(label: string, response: Response, model?: string): Promise<string> {
  let detail = '';
  let code = '';
  try {
    const body = (await response.json()) as { error?: { message?: string; code?: string; type?: string } };
    detail = body.error?.message ?? '';
    code = `${body.error?.code ?? ''} ${body.error?.type ?? ''}`;
  } catch {
    detail = '';
  }
  const text = `${code} ${detail}`;
  const forModel = model ? ` ${model}` : ' este modelo';
  if (response.status === 401) return `${label}: la llave de la API no es válida o fue revocada. ${WHERE_TO_FIX}`;
  if (NO_CREDIT.test(text) && (response.status === 403 || response.status === 429 || response.status === 402)) {
    return `${label}: la cuenta no tiene crédito o llegó a su límite de gasto. Recarga saldo en la consola de ${label}.`;
  }
  if (response.status === 403) {
    return `${label}: la llave no tiene permiso para usar${forModel}${detail ? ` (${detail.slice(0, 160)})` : ''}. ${WHERE_TO_FIX}`;
  }
  if (response.status === 404 && /model/i.test(text)) return `${label}: la llave no tiene acceso al modelo${forModel}. ${WHERE_TO_FIX}`;
  if (response.status === 429) return `${label}: se alcanzó el límite de uso. Intenta en un momento.`;
  if (response.status >= 500) return `${label} no está respondiendo (error ${response.status}). Intenta de nuevo.`;
  return `${label} rechazó la consulta (${response.status})${detail ? `: ${detail.slice(0, 300)}` : '.'}`;
}
