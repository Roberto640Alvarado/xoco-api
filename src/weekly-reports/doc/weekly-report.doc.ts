import { WeeklyReportStatus } from '../enums/weekly-report-status.enum.js';
import type { WeeklyReportSection } from '../enums/weekly-report-section.enum.js';
import type { ChecklistItem } from '../types/report-checklist.types.js';
import type { ReportDocument } from '../types/report-content.types.js';
import type { WeeklyReportKpisDoc } from './weekly-report-kpis.doc.js';

// Formas de respuesta del módulo de informes semanales.

/** Una tarea que la tienda ya marcó como cumplida. */
export interface ChecklistCheckDoc {
  itemId: string;
  doneAt: Date;
  doneByEmail: string;
}

/** Tarea del checklist tal como la ve la tienda, con si ya la cumplió. */
export interface PublishedChecklistItemDoc extends ChecklistItem {
  done: boolean;
  doneAt: Date | null;
  doneByEmail: string | null;
}

/** Resumen de un informe (listas, selector de tiendas, historial). */
export interface WeeklyReportSummaryDoc {
  /** null si todavía no se guardó nada para esa tienda y semana. */
  id: string | null;
  posConfigId: number;
  storeName: string;
  weekStart: string;
  weekEnd: string;
  status: WeeklyReportStatus;
  version: number;
  publishedAt: Date | null;
  updatedAt: Date | null;
  updatedByEmail: string | null;
}

/** Resultado de publicar "Todas las tiendas" en una tienda. */
export interface StorePublishResultDoc {
  posConfigId: number;
  storeName: string;
  ok: boolean;
  /** Por qué no se publicó (solo si ok es false). */
  message?: string;
}

/** Pizarra (Admin/Finanzas): el borrador editable de una tienda y semana. */
/** Una semana en el historial de una tienda: su resumen y cuántas tareas marcó la tienda. */
export interface WeeklyReportHistoryItemDoc extends WeeklyReportSummaryDoc {
  /** Tareas publicadas y cuántas cumplió la tienda; null si el informe no se publicó con tareas. */
  tasks: { total: number; done: number } | null;
}

export interface WeeklyReportBoardDoc extends WeeklyReportSummaryDoc {
  /** Solo al publicar o retirar "Todas las tiendas": cómo le fue a cada una. */
  storeResults?: StorePublishResultDoc[];
  content: ReportDocument;
  /** Secciones de números marcadas para la tienda. */
  sections: WeeklyReportSection[];
  /** Checklist del borrador (lo que se publica). */
  checklist: ChecklistItem[];
  /** Tareas publicadas que la tienda ya cumplió (vacío si no está publicado o es "Todas las tiendas"). */
  checklistChecks: ChecklistCheckDoc[];
  publishedByEmail: string | null;
}

/** Informe publicado (lo que ve la tienda). */
export interface PublishedWeeklyReportDoc {
  id: string;
  posConfigId: number;
  storeName: string;
  weekStart: string;
  weekEnd: string;
  publishedAt: Date;
  content: ReportDocument;
  kpis: WeeklyReportKpisDoc | null;
  /** Secciones de números que se publicaron (todas en informes viejos). */
  sections: WeeklyReportSection[];
  /** Checklist publicado, con lo que la tienda ya cumplió. */
  checklist: PublishedChecklistItemDoc[];
}

/** Fila de la lista del Vendedor. */
export interface PublishedWeeklyReportItemDoc {
  id: string;
  weekStart: string;
  weekEnd: string;
  publishedAt: Date;
}

export interface PaginatedDoc<T> {
  items: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}
