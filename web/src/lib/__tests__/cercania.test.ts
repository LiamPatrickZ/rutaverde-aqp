import { describe, expect, it } from 'vitest'
import { distanciaKm, distanciaEnOrden, ordenarPorCercania } from '../cercania'

describe('HU-05a orden por cercanía', () => {
  it('haversine: 1 grado de latitud mide unos 111,2 km', () => {
    expect(distanciaKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.2, 1)
  })

  it('CP-07: mismo caso que la prueba de base de datos (A > C > B)', () => {
    const origen = { lat: -16.368, lon: -71.558 }
    const paradas = [
      { id: 'B', lat: -16.38, lon: -71.57 },
      { id: 'A', lat: -16.37, lon: -71.56 },
      { id: 'C', lat: -16.375, lon: -71.565 },
    ]
    const { orden } = ordenarPorCercania(origen, paradas)
    expect(orden.map((p) => p.id).join(' > ')).toBe('A > C > B')
  })

  it('la ruta ordenada no es más larga que atender por orden de llegada', () => {
    const origen = { lat: -16.368, lon: -71.558 }
    const llegada = [
      { lat: -16.38, lon: -71.57 }, { lat: -16.366, lon: -71.556 }, { lat: -16.384, lon: -71.574 },
      { lat: -16.37, lon: -71.56 }, { lat: -16.375, lon: -71.565 }, { lat: -16.367, lon: -71.572 },
    ]
    const ordenada = ordenarPorCercania(origen, llegada).distanciaKm
    const fifo = distanciaEnOrden(origen, llegada)
    expect(ordenada).toBeLessThan(fifo)
    // reducción en este caso de ejemplo (objetivo del PA1: al menos 15 %)
    expect(1 - ordenada / fifo).toBeGreaterThan(0.15)
  })
})
