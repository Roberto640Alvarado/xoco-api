import { StoreChecklistLevel } from '../../generated/prisma/index.js';
import type { ChecklistBlockTemplate } from '../types/store-checklist.types.js';

/** Claves de bloque y ids de actividad: letras, números, - y _. */
export const CHECKLIST_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
export const CHECKLIST_BLOCK_MAX_ITEMS = 60;
export const CHECKLIST_ACTIVITY_TITLE_MAX = 160;
export const CHECKLIST_BLOCK_LABEL_MAX = 60;
export const CHECKLIST_NOTE_MAX = 300;
export const CHECKLIST_MAX_BLOCKS = 20;
/** Cuánto antes de que empiece un bloque con hora avisa la campana a la tienda. */
export const CHECKLIST_REMINDER_MINUTES = 15;

export const CHECKLIST_LEVEL_LABEL: Record<StoreChecklistLevel, string> = {
  SERVICIO: 'Servicio',
  ADMINISTRADOR: 'Administrador',
};

const items = (prefix: string, rows: [string, number | null][]) =>
  rows.map(([title, minutes], index) => ({ id: `${prefix}-${String(index + 1).padStart(2, '0')}`, title, minutes }));

/**
 * Plantilla inicial, tomada de las hojas "servicio" y "administrador" del Excel
 * "Listas de Chequeo Xocolatísimo". Se carga la primera vez que se consultan
 * las listas (colección vacía); después todo se edita desde el panel.
 */
export const DEFAULT_CHECKLIST_BLOCKS: ChecklistBlockTemplate[] = [
  {
    key: 'servicio-apertura',
    level: StoreChecklistLevel.SERVICIO,
    label: 'Apertura',
    startTime: null,
    endTime: null,
    order: 1,
    items: items('ap', [
      ['Abrir puertas y encender luces principales', 5],
      ['Sacar sillas de la zona exterior', 5],
      ['Limpiar vitrinas', 15],
      ['Limpiar piso y baño', 10],
      ['Encender cafetera, molino, licuadora y refrigerador', 10],
      ['Lavarse las manos y colocarse el uniforme completo (gorro, delantal, gafete)', 5],
      ['Verificar el funcionamiento de los aires acondicionados', 5],
      ['Revisar el funcionamiento de las luces (focos o lámparas quemados)', 5],
      ['Verificar insumos y productos disponibles para el día', 10],
      ['Reponer chocolates, tabletas, bebidas y postres en exhibición', 10],
      ['Llenar botellas de agua para limpieza o preparación', 10],
      ['Registrar la temperatura del equipo refrigerado', 15],
      ['Verificar que no haya productos vencidos o en mal estado', 10],
      ['Revisar el orden del producto para la venta', 10],
      ['Revisión rápida del sistema de pedidos o plataforma digital', 5],
      ['Confirmar el estado del extintor', 5],
      ['Limpiar e higienizar mesas y sillas', 15],
      ['Verificar que las áreas de trabajo estén limpias y ordenadas', 10],
      ['Cumplir el protocolo de servicio', 15],
      ['Revisar ausencias, incapacidades y llegadas tarde', 5],
      ['Revisar equipos y reportar a mantenimiento cuando hay avería', 10],
      ['Analizar la venta y el número de clientes del día', 10],
      ['Revisar el exterior de la unidad: limpieza y orden', 15],
      ['Oficina limpia y ordenada', 10],
      ['Comer a la hora establecida', 10],
      ['Supervisar que los clientes sean atendidos en los tiempos establecidos', 10],
      ['Llenar el cuaderno de comunicación y anotar las novedades del turno', 5],
    ]),
  },
  {
    key: 'servicio-cierre',
    level: StoreChecklistLevel.SERVICIO,
    label: 'Cierre',
    startTime: null,
    endTime: null,
    order: 2,
    items: items('ci', [
      ['Guardar los productos no vendidos según el procedimiento (fríos, secos)', 15],
      ['Tirar productos vencidos o en mal estado (anotar en bitácora)', 10],
      ['Limpiar y desinfectar barra, mesas, vitrinas, piso y baño', 20],
      ['Apagar y limpiar equipos: cafetera, licuadora, molino, etc.', 10],
      ['Lavar utensilios y utilería', 25],
      ['Sacar la basura y colocar bolsa nueva en el basurero', 5],
      ['Apagar luces, ventilación y refrigeradores (solo si se indica)', 10],
      ['Cerrar caja registradora y hacer corte de caja (si aplica)', 10],
      ['Anotar las ventas del día o subir el reporte digital', 10],
      ['Guardar en el local las sillas exteriores', 5],
      ['Verificar puertas y ventanas cerradas', 10],
      ['Activar la alarma (si se tiene)', 5],
      ['Registrar cualquier situación especial del turno', 10],
      ['Mostrar las pertenencias personales antes de salir de la unidad', 5],
    ]),
  },
  {
    key: 'administrador-manana',
    level: StoreChecklistLevel.ADMINISTRADOR,
    label: 'Mañana',
    startTime: '10:00',
    endTime: '12:00',
    order: 1,
    items: items('am', [
      ['Verificar que todos los equipos funcionen', null],
      ['Verificar existencia de materiales', null],
      ['Verificar existencia de productos', null],
      ['Verificar asistencia de empleados', null],
      ['Supervisar la presentación de los empleados', null],
      ['Revisar la infraestructura del restaurante', null],
      ['Revisar baños', null],
      ['Revisar la limpieza del restaurante', null],
      ['Verificar el funcionamiento del aire acondicionado', null],
      ['Reunión antes de abrir', null],
      ['Revisar las listas de chequeo', null],
    ]),
  },
  {
    key: 'administrador-mediodia',
    level: StoreChecklistLevel.ADMINISTRADOR,
    label: 'Mediodía',
    startTime: '12:00',
    endTime: '14:00',
    order: 2,
    items: items('md', [
      ['Verificar tiempos de servicio', null],
      ['Verificar la calidad del producto', null],
      ['Verificar la calidad de la bebida', null],
      ['Verificar la calidad de los postres', null],
      ['Revisar calidad e higiene de los alimentos', null],
      ['Mandar a comer a los empleados ordenadamente', null],
      ['Reabastecer todas las áreas para el turno de la tarde', null],
      ['Limpieza en todas las áreas', null],
      ['Limpieza y reabastecimiento de baños', null],
      ['Caminata en 8', null],
    ]),
  },
  {
    key: 'administrador-tarde',
    level: StoreChecklistLevel.ADMINISTRADOR,
    label: 'Tarde',
    startTime: '14:00',
    endTime: '19:00',
    order: 3,
    items: items('td', [
      ['Verificar tiempos de servicio', null],
      ['Verificar la calidad del producto', null],
      ['Verificar la calidad de la bebida', null],
      ['Verificar la calidad de los postres', null],
      ['Revisar calidad e higiene de los alimentos', null],
      ['Hacer el cierre del restaurante según la lista de chequeo', null],
    ]),
  },
];
