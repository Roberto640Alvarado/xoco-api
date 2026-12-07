// Estado del informe de una tienda para una semana, calculado a partir de lo
// guardado (no se persiste aparte para que nunca quede desincronizado):
//
// - SIN_EMPEZAR: todavía no hay nada guardado para esa tienda y semana.
// - BORRADOR: hay borrador, pero nunca se publicó — la tienda no ve nada.
// - PUBLICADO: la tienda ve exactamente el borrador actual.
// - CAMBIOS_SIN_PUBLICAR: se publicó, pero después se guardaron cambios que
//   la tienda todavía no ve (sigue viendo la última versión publicada).
export enum WeeklyReportStatus {
  SIN_EMPEZAR = 'SIN_EMPEZAR',
  BORRADOR = 'BORRADOR',
  PUBLICADO = 'PUBLICADO',
  CAMBIOS_SIN_PUBLICAR = 'CAMBIOS_SIN_PUBLICAR',
}

export enum WeeklyReportSort {
  RECENT = 'recent',
  OLDEST = 'oldest',
}
