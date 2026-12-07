// Documento del editor (Tiptap/ProseMirror en JSON). Se guarda tal cual en
// Mongo, después de pasar por sanitizeReportContent: el panel lo vuelve a
// dibujar con el mismo editor, en modo lectura para la tienda.

export type ReportAttrValue = string | number | boolean | null | Record<string, unknown>;

export interface ReportMark {
  type: string;
  attrs?: Record<string, ReportAttrValue>;
}

export interface ReportNode {
  type: string;
  attrs?: Record<string, ReportAttrValue>;
  content?: ReportNode[];
  marks?: ReportMark[];
  text?: string;
}

export interface ReportDocument extends ReportNode {
  type: 'doc';
  content: ReportNode[];
}
