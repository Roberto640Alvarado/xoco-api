import { StoreChecklistLevel } from '../../generated/prisma/index.js';
import type { ChecklistBlockTemplate } from '../types/store-checklist.types.js';

/** Claves de bloque y ids de actividad: letras, números, - y _. */
export const CHECKLIST_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;
export const CHECKLIST_BLOCK_MAX_ITEMS = 60;
export const CHECKLIST_ACTIVITY_TITLE_MAX = 160;
export const CHECKLIST_BLOCK_LABEL_MAX = 60;
export const CHECKLIST_NOTE_MAX = 300;
export const CHECKLIST_MAX_BLOCKS = 40;
/** Cuánto antes de que empiece un bloque con hora avisa la campana a la tienda. */
export const CHECKLIST_REMINDER_MINUTES = 15;

/** Orden de las listas en el panel (y en la hoja del día). */
export const CHECKLIST_LEVELS: StoreChecklistLevel[] = [
  StoreChecklistLevel.SERVICIO,
  StoreChecklistLevel.ADMINISTRADOR,
  StoreChecklistLevel.ENCARGADO,
  StoreChecklistLevel.CAJERO,
];

export const CHECKLIST_LEVEL_LABEL: Record<StoreChecklistLevel, string> = {
  SERVICIO: 'Servicio',
  ADMINISTRADOR: 'Administrador',
  ENCARGADO: 'Encargado',
  CAJERO: 'Cajero',
};

/** Ruta de cada lista en el panel: /dashboard/listas-chequeo/<slug>. */
export const CHECKLIST_LEVEL_SLUG: Record<StoreChecklistLevel, string> = {
  SERVICIO: 'servicio',
  ADMINISTRADOR: 'administrador',
  ENCARGADO: 'encargado',
  CAJERO: 'cajero',
};

const items = (prefix: string, rows: [string, number | null][]) =>
  rows.map(([title, minutes], index) => ({ id: `${prefix}-${String(index + 1).padStart(2, '0')}`, title, minutes }));

/**
 * Plantilla inicial, tomada de las hojas "servicio", "administrador",
 * "encargado" y "cajero" del Excel "Listas de Chequeo Xocolatísimo". Se carga
 * por lista la primera vez que esa lista no tiene bloques; después todo se
 * edita desde el panel.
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
  {
    key: 'encargado-actividades',
    level: StoreChecklistLevel.ENCARGADO,
    label: 'Actividades',
    startTime: null,
    endTime: null,
    order: 1,
    items: items('en', [
      ['Revisar la entrada al local', null],
      ['Revisar la limpieza exterior e interior', 5],
      ['Revisar el periódico, las redes sociales y los chats pendientes', 15],
      ['Revisar las listas de chequeo de caja y de servicio', 15],
      ['Revisar el mantenimiento preventivo y correctivo', 10],
      ['Revisar caja chica, gastos y remesas efectuadas en el banco autorizado', 10],
      ['Verificar el funcionamiento de los aires acondicionados', 5],
      ['Revisar el buen funcionamiento de cámaras y equipo de computación', 10],
      ['Revisar el buen funcionamiento de los equipos refrigerados', 15],
      ['Pasar la lista de higiene y seguridad', 30],
      ['Verificar el funcionamiento de las luces (focos o lámparas quemados)', 10],
      ['Revisar pedidos pendientes de entrega', 10],
      ['Revisar la limpieza de los baños: espejo, azulejos, rejillas, papel y jabón', 10],
      ['Revisar orden y limpieza del área de caja y promocionales a la venta', 10],
      ['Revisar orden y limpieza en el servicio del restaurante: mesas, sillas y utilería', 15],
      ['Revisar orden y limpieza de productos en mostrador y equipo refrigerado', 20],
      ['Verificar el abastecimiento de las áreas', 15],
      ['Supervisar que los clientes sean atendidos sin problemas y evitar cuellos de botella', 10],
      ['Resolver problemas con clientes o empleados', 15],
      ['Verificar que se esté facturando correctamente', 10],
      ['Platicar con empleados con llegadas tarde o ausencias (formato)', 15],
      ['Verificar que se cumpla el horario establecido y que los empleados coman a la hora establecida', null],
    ]),
  },
  {
    key: 'cajero-apertura',
    level: StoreChecklistLevel.CAJERO,
    label: 'Apertura',
    startTime: null,
    endTime: null,
    order: 1,
    items: items('cj', [
      ['Contar el fondo de caja chica y hacer cambio si es necesario para el vuelto', null],
      ['Probar el equipo de cómputo y hacer prueba de tickets en las impresoras', null],
      ['Verificar que el efectivo del día anterior esté remesado en el banco autorizado', null],
      ['Verificar los materiales necesarios para el día, siguiendo las listas de abastecimiento', null],
      ['Ordenar el área de trabajo', null],
      ['Contestar el teléfono con el script autorizado', null],
      ['Sonreír en todo momento y hacer sentir importante al cliente', null],
      ['Verificar que las facturas tengan la información completa', null],
      ['Estar pendiente de los clientes', null],
      ['Hacer corte de caja y entregar el fondo al encargado', null],
      ['Hacer el corte en el POS', null],
      ['Brindar toda la información que el cliente solicite', null],
      ['Hacer el procedimiento de cobro en el tiempo establecido', null],
    ]),
  },
];
