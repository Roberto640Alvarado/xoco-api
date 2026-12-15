import { StoreChecklistLevel } from '../../generated/prisma/index.js';

/** Una actividad de la plantilla de un bloque. */
export interface ChecklistActivity {
  /** Se conserva al editar: lo marcado se liga a este id. */
  id: string;
  title: string;
  /** Minutos estimados (la columna "T" del Excel). */
  minutes: number | null;
}

/** Bloque de la plantilla ya normalizado (items leídos del Json). */
export interface ChecklistBlockTemplate {
  key: string;
  level: StoreChecklistLevel;
  label: string;
  startTime: string | null;
  endTime: string | null;
  order: number;
  items: ChecklistActivity[];
}
