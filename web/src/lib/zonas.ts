// Zonas de PRUEBA cargadas en schema.sql (sección 11). Solo se dibujan en el
// mapa como guía; quien decide si la ubicación es válida es la base de datos.
export const ZONAS_PRUEBA: { nombre: string; esquinas: [number, number][] }[] = [
  {
    nombre: 'Sector de prueba 1',
    esquinas: [
      [-16.385, -71.575],
      [-16.385, -71.555],
      [-16.365, -71.555],
      [-16.365, -71.575],
    ],
  },
  {
    nombre: 'Sector de prueba 2',
    esquinas: [
      [-16.375, -71.595],
      [-16.375, -71.575],
      [-16.355, -71.575],
      [-16.355, -71.595],
    ],
  },
]

export const CENTRO_CERRO_COLORADO: [number, number] = [-16.37, -71.575]
