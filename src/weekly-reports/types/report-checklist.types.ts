/** Una tarea del checklist que Admin/Finanzas le dejan a la tienda en el informe semanal. */
export interface ChecklistItem {
  /** Lo genera la Pizarra; se mantiene al editar para no perder lo ya cumplido. */
  id: string;
  title: string;
  /** Detalle de qué hacer (puede ir vacío). */
  description: string;
}
