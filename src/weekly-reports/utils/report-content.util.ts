import { chartSchema, tableSchema } from '../../ai-chat/services/ai-render-tools.js';
import { ReportAttrValue, ReportDocument, ReportMark, ReportNode } from '../types/report-content.types.js';

// Validación del documento del editor antes de guardarlo. El contenido lo
// arma un admin, pero lo LEE la tienda: por eso se guarda solo una lista
// cerrada de bloques y formatos (nunca HTML), se descartan los atributos que
// no conocemos y los enlaces solo pueden ser http(s) o mailto. Las gráficas y
// tablas traídas de Xoco IA se validan con los mismos esquemas con los que la
// IA las dibuja en el chat.

/** Tope del documento serializado (JSON). Un informe semanal normal pesa unos pocos KB. */
export const MAX_REPORT_CONTENT_BYTES = 1_000_000;
const MAX_DEPTH = 16;
const MAX_NODES = 20_000;
const MAX_TEXT_LENGTH = 20_000;

export class ReportContentError extends Error {}

type AttrSanitizer = (value: unknown) => ReportAttrValue | undefined;

const TEXT_ALIGN = new Set(['left', 'center', 'right', 'justify']);
const textAlign: AttrSanitizer = (value) => (typeof value === 'string' && TEXT_ALIGN.has(value) ? value : undefined);

const headingLevel: AttrSanitizer = (value) => (value === 1 || value === 2 || value === 3 ? value : undefined);

const listStart: AttrSanitizer = (value) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10_000 ? value : undefined);

const checked: AttrSanitizer = (value) => (typeof value === 'boolean' ? value : undefined);

const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;
const color: AttrSanitizer = (value) => (typeof value === 'string' && HEX_COLOR.test(value) ? value : undefined);

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
const href: AttrSanitizer = (value) => (typeof value === 'string' && value.length <= 2_000 && SAFE_HREF.test(value.trim()) ? value.trim() : undefined);

function aiChart(value: unknown): ReportAttrValue | undefined {
  const parsed = chartSchema.safeParse(value);
  if (!parsed.success) throw new ReportContentError('Una de las gráficas del informe no es válida. Bórrala y vuelve a agregarla desde Xoco IA.');
  return parsed.data as Record<string, unknown>;
}

function aiTable(value: unknown): ReportAttrValue | undefined {
  const parsed = tableSchema.safeParse(value);
  if (!parsed.success) throw new ReportContentError('Una de las tablas del informe no es válida. Bórrala y vuelve a agregarla desde Xoco IA.');
  return parsed.data as Record<string, unknown>;
}

interface NodeRule {
  attrs?: Record<string, AttrSanitizer>;
  /** Atributos que el bloque necesita sí o sí (si faltan, el documento se rechaza). */
  required?: string[];
  leaf?: boolean;
}

const NODE_RULES: Record<string, NodeRule> = {
  doc: {},
  paragraph: { attrs: { textAlign } },
  heading: { attrs: { level: headingLevel, textAlign }, required: ['level'] },
  text: { leaf: true },
  bulletList: {},
  orderedList: { attrs: { start: listStart } },
  listItem: {},
  taskList: {},
  taskItem: { attrs: { checked } },
  blockquote: {},
  horizontalRule: { leaf: true },
  hardBreak: { leaf: true },
  aiChart: { attrs: { chart: aiChart }, required: ['chart'], leaf: true },
  aiTable: { attrs: { table: aiTable }, required: ['table'], leaf: true },
};

const MARK_RULES: Record<string, Record<string, AttrSanitizer>> = {
  bold: {},
  italic: {},
  underline: {},
  strike: {},
  code: {},
  highlight: { color },
  link: { href },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeAttrs(raw: unknown, rules: Record<string, AttrSanitizer> | undefined): Record<string, ReportAttrValue> | undefined {
  if (!rules || !isRecord(raw)) return undefined;
  const attrs: Record<string, ReportAttrValue> = {};
  for (const [key, sanitize] of Object.entries(rules)) {
    const value = sanitize(raw[key]);
    if (value !== undefined) attrs[key] = value;
  }
  return Object.keys(attrs).length ? attrs : undefined;
}

function sanitizeMarks(raw: unknown): ReportMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const marks: ReportMark[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.type !== 'string') throw new ReportContentError('El formato del texto no es válido.');
    const rules = MARK_RULES[item.type];
    if (!rules) throw new ReportContentError(`El formato "${item.type}" no está permitido en el informe.`);
    const attrs = sanitizeAttrs(item.attrs, rules);
    // Un enlace sin dirección segura se queda como texto normal.
    if (item.type === 'link' && !attrs?.href) continue;
    marks.push(attrs ? { type: item.type, attrs } : { type: item.type });
  }
  return marks.length ? marks : undefined;
}

/**
 * Devuelve una copia limpia del documento o lanza ReportContentError con un
 * mensaje en español listo para mostrar.
 */
export function sanitizeReportContent(raw: unknown): ReportDocument {
  if (!isRecord(raw) || raw.type !== 'doc' || !Array.isArray(raw.content)) {
    throw new ReportContentError('El contenido del informe no tiene el formato esperado.');
  }
  if (JSON.stringify(raw).length > MAX_REPORT_CONTENT_BYTES) {
    throw new ReportContentError('El informe es demasiado grande. Quita algunas tablas o gráficas.');
  }

  let nodes = 0;
  const walk = (value: unknown, depth: number): ReportNode => {
    nodes += 1;
    if (nodes > MAX_NODES) throw new ReportContentError('El informe tiene demasiados elementos.');
    if (depth > MAX_DEPTH) throw new ReportContentError('El informe tiene demasiados niveles anidados.');
    if (!isRecord(value) || typeof value.type !== 'string') throw new ReportContentError('El contenido del informe no tiene el formato esperado.');

    const rule = NODE_RULES[value.type];
    if (!rule) throw new ReportContentError(`El bloque "${value.type}" no está permitido en el informe.`);
    if (value.type === 'doc' && depth > 0) throw new ReportContentError('El contenido del informe no tiene el formato esperado.');

    const node: ReportNode = { type: value.type };
    const attrs = sanitizeAttrs(value.attrs, rule.attrs);
    for (const key of rule.required ?? []) {
      if (attrs?.[key] === undefined) throw new ReportContentError(`Falta información en un bloque "${value.type}" del informe.`);
    }
    if (attrs) node.attrs = attrs;

    if (value.type === 'text') {
      if (typeof value.text !== 'string' || value.text.length === 0) throw new ReportContentError('Hay un texto vacío o inválido en el informe.');
      if (value.text.length > MAX_TEXT_LENGTH) throw new ReportContentError('Un párrafo del informe es demasiado largo.');
      node.text = value.text;
      const marks = sanitizeMarks(value.marks);
      if (marks) node.marks = marks;
      return node;
    }

    if (!rule.leaf && Array.isArray(value.content)) {
      node.content = value.content.map((child) => walk(child, depth + 1));
    }
    return node;
  };

  return walk(raw, 0) as ReportDocument;
}

/** Documento vacío: así arranca la pizarra de una tienda/semana nueva. */
export function emptyReportContent(): ReportDocument {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}
