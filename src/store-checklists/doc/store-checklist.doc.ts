import { StoreChecklistLevel, StoreChecklistStatus } from '../../generated/prisma/index.js';
import type { BlockPhase } from '../utils/store-checklist-time.util.js';
import type { ChecklistActivity, ChecklistBlockTemplate } from '../types/store-checklist.types.js';

export interface ChecklistMarkDoc {
  status: StoreChecklistStatus;
  note: string | null;
  byEmail: string;
  byName: string | null;
  at: Date;
}

export interface ChecklistDayItemDoc extends ChecklistActivity {
  mark: ChecklistMarkDoc | null;
}

/** done = marcadas "Hecho"; no = marcadas "No"; total = actividades del bloque. */
export interface ChecklistCountDoc {
  done: number;
  no: number;
  total: number;
}

export interface ChecklistDayBlockDoc extends ChecklistCountDoc {
  key: string;
  label: string;
  startTime: string | null;
  endTime: string | null;
  /** Solo para hoy; otros días, 'sin-horario'. */
  phase: BlockPhase;
  minutes: number;
  items: ChecklistDayItemDoc[];
}

export interface ChecklistDayLevelDoc extends ChecklistCountDoc {
  level: StoreChecklistLevel;
  label: string;
  minutes: number;
  blocks: ChecklistDayBlockDoc[];
}

export interface ChecklistDayDoc {
  posConfigId: number;
  storeName: string;
  date: string;
  isToday: boolean;
  /** La tienda solo puede marcar el día de hoy. */
  editable: boolean;
  levels: ChecklistDayLevelDoc[];
}

export interface ChecklistWeekCellDoc {
  date: string;
  /** Día que todavía no llega. */
  future: boolean;
  servicio: ChecklistCountDoc;
  administrador: ChecklistCountDoc;
  encargado: ChecklistCountDoc;
  cajero: ChecklistCountDoc;
}

export interface ChecklistWeekStoreDoc {
  posConfigId: number;
  storeName: string;
  days: ChecklistWeekCellDoc[];
}

export interface ChecklistWeekDoc {
  weekStart: string;
  weekEnd: string;
  today: string;
  dates: string[];
  stores: ChecklistWeekStoreDoc[];
}

export type ChecklistTemplateDoc = ChecklistBlockTemplate;

/** Para la campana de la tienda: un bloque con hora que se acerca o está en curso. */
export interface ChecklistBlockReminder {
  date: string;
  key: string;
  level: StoreChecklistLevel;
  label: string;
  startTime: string;
  endTime: string | null;
  phase: 'proximo' | 'en-curso';
  pending: number;
  total: number;
}

/** Para la campana de Admin/Finanzas: una actividad que la tienda marcó "No". */
export interface ChecklistNoNotice {
  id: string;
  posConfigId: number;
  storeName: string;
  date: string;
  level: StoreChecklistLevel;
  blockLabel: string;
  itemTitle: string;
  note: string | null;
  byEmail: string;
  byName: string | null;
  at: Date;
}
