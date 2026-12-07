// Lo que devuelve GET /weekly-reports/access: las tiendas cuyos Vendedores
// ven el Informe semanal. El panel decide con esto si le muestra la sección
// al Vendedor y el estado de cada tienda en Administración y en la Pizarra.
export interface WeeklyReportAccessDoc {
  enabledPosConfigIds: number[];
}
