import type { ChecklistItem } from '../types/report-checklist.types.js';

/** Cuántas tareas puede tener el checklist de un informe. */
export const CHECKLIST_MAX_ITEMS = 15;
export const CHECKLIST_TITLE_MAX = 120;
export const CHECKLIST_DESCRIPTION_MAX = 500;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * Lee el checklist guardado (Json de Prisma) o el que manda la Pizarra y lo
 * deja limpio: solo tareas con id válido, sin ids repetidos, textos
 * recortados y como mucho CHECKLIST_MAX_ITEMS. Con `onlyComplete`, quita las
 * tareas sin título (las que el admin dejó a medio escribir): así se publica.
 */
export function normalizeChecklist(raw: unknown, onlyComplete = false): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: ChecklistItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { id, title, description } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !ID_PATTERN.test(id) || seen.has(id)) continue;
    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, CHECKLIST_TITLE_MAX) : '';
    if (onlyComplete && cleanTitle === '') continue;
    const cleanDescription = typeof description === 'string' ? description.trim().slice(0, CHECKLIST_DESCRIPTION_MAX) : '';
    seen.add(id);
    items.push({ id, title: cleanTitle, description: cleanDescription });
    if (items.length >= CHECKLIST_MAX_ITEMS) break;
  }
  return items;
}
