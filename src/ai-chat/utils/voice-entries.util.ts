import { z } from 'zod';
import type { AiToolDefinition } from '../providers/provider.types.js';
import { AiChart, AiTable, parseChart, parseTable, RENDER_TOOL_NAMES, RENDER_TOOLS } from '../services/ai-render-tools.js';

// Lo que queda de una llamada de voz: lo dicho (transcripción) y lo que Xoco
// dejó en pantalla para copiar (tablas, gráficas y notas).

export const NOTE_TOOL_NAME = 'mostrar_nota';
const MAX_ENTRIES = 400;
const MAX_TEXT = 4000;

export const noteSchema = z.object({
  titulo: z.string().min(1).max(120),
  contenido: z.string().min(1).max(20_000),
});
export type AiNote = z.infer<typeof noteSchema>;

export type VoiceCard = { kind: 'table'; table: AiTable } | { kind: 'chart'; chart: AiChart } | { kind: 'note'; note: AiNote };

export type VoiceEntry =
  | { id: string; role: 'user' | 'assistant'; kind: 'text'; text: string }
  | ({ id: string; role: 'assistant' } & VoiceCard);

/** Herramientas "de pantalla" de la voz: lo que no conviene leer en voz alta se deja escrito para copiarlo. */
export const VOICE_SCREEN_TOOLS: AiToolDefinition[] = [
  ...RENDER_TOOLS.filter((tool) => tool.name === RENDER_TOOL_NAMES.table || tool.name === RENDER_TOOL_NAMES.chart).map((tool) => ({
    ...tool,
    description: tool.description.replace('en el chat', 'en la pantalla de la llamada'),
  })),
  {
    name: NOTE_TOOL_NAME,
    description:
      'Deja en la pantalla de la llamada un texto para copiar: un resumen con cifras, una lista, pasos, un correo o mensaje que te pidan redactar. Admite **negritas** y listas con "- ". Úsala en vez de leer textos largos en voz.',
    inputSchema: {
      type: 'object',
      properties: {
        titulo: { type: 'string', description: 'Título corto, ej. "Resumen de ventas de diciembre".' },
        contenido: { type: 'string', description: 'El texto completo, listo para copiar.' },
      },
      required: ['titulo', 'contenido'],
    },
  },
];

const SCREEN_TOOL_NAMES = new Set(VOICE_SCREEN_TOOLS.map((tool) => tool.name));

export function isScreenTool(name: string): boolean {
  return SCREEN_TOOL_NAMES.has(name);
}

/** Valida lo que el modelo pidió mostrar en pantalla. */
export function parseScreenTool(name: string, input: unknown): { card: VoiceCard } | { error: string } {
  if (name === RENDER_TOOL_NAMES.table) {
    const result = parseTable(input);
    return 'error' in result ? result : { card: { kind: 'table', table: result.table } };
  }
  if (name === RENDER_TOOL_NAMES.chart) {
    const result = parseChart(input);
    return 'error' in result ? result : { card: { kind: 'chart', chart: result.chart } };
  }
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return { error: `Nota inválida: ${parsed.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`).join('; ')}` };
  return { card: { kind: 'note', note: parsed.data } };
}

function entryId(raw: unknown, index: number): string {
  return typeof raw === 'string' && /^[\w-]{1,64}$/.test(raw) ? raw : `entrada-${index}`;
}

/** Deja solo entradas válidas (lo que manda el navegador no se guarda tal cual). */
export function sanitizeVoiceEntries(raw: unknown[]): VoiceEntry[] {
  const entries: VoiceEntry[] = [];
  raw.slice(0, MAX_ENTRIES).forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const value = item as Record<string, unknown>;
    const id = entryId(value.id, index);
    if (value.kind === 'text' && (value.role === 'user' || value.role === 'assistant') && typeof value.text === 'string') {
      const text = value.text.trim().slice(0, MAX_TEXT);
      if (text) entries.push({ id, role: value.role, kind: 'text', text });
      return;
    }
    const tool = value.kind === 'table' ? RENDER_TOOL_NAMES.table : value.kind === 'chart' ? RENDER_TOOL_NAMES.chart : value.kind === 'note' ? NOTE_TOOL_NAME : null;
    if (!tool) return;
    const parsed = parseScreenTool(tool, value[value.kind as string]);
    if ('card' in parsed) entries.push({ id, role: 'assistant', ...parsed.card });
  });
  return entries;
}

/** Todo lo dicho y lo mostrado en texto plano (para buscar). */
export function voiceEntriesText(entries: VoiceEntry[]): string {
  return entries
    .map((entry) => {
      if (entry.kind === 'text') return entry.text;
      if (entry.kind === 'note') return `${entry.note.titulo}\n${entry.note.contenido}`;
      if (entry.kind === 'table') return entry.table.titulo;
      return entry.chart.titulo;
    })
    .join('\n')
    .slice(0, 100_000);
}

/** Nombre de la llamada: lo primero que dijo el usuario. */
export function voiceTitle(entries: VoiceEntry[]): string {
  const first = entries.find((entry) => entry.kind === 'text' && entry.role === 'user');
  if (!first || first.kind !== 'text') return 'Llamada con Xoco';
  const text = first.text.replace(/\s+/g, ' ').trim();
  return text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text;
}
