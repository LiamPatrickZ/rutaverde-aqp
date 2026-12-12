// HU-05a: orden de paradas por cercanía.
// La base de datos arma la ruta con la misma idea (generar_mi_ruta); esta copia
// sirve para mostrar distancias y volver a ordenar en el celular sin señal.

export interface Punto {
  lat: number
  lon: number
}

const RADIO_TIERRA_KM = 6371.0088 // radio medio de la Tierra (UGGI)

const rad = (grados: number) => (grados * Math.PI) / 180

/**
 * Distancia sobre la superficie terrestre con la fórmula del haversine:
 * d = 2R · asin( √( sin²(Δφ/2) + cos φ1 · cos φ2 · sin²(Δλ/2) ) )
 */
export function distanciaKm(a: Punto, b: Punto): number {
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Heurística del vecino más cercano: desde el origen, elige siempre la parada
 * pendiente más cercana. No garantiza la ruta óptima, pero es O(n²) y basta
 * para un MVP (la versión con el algoritmo de ahorros llega en el Release 2).
 */
export function ordenarPorCercania<T extends Punto>(origen: Punto, paradas: T[]): { orden: T[]; distanciaKm: number } {
  const pendientes = [...paradas]
  const orden: T[] = []
  let actual: Punto = origen
  let total = 0
  while (pendientes.length > 0) {
    let mejor = 0
    let mejorDist = Infinity
    pendientes.forEach((p, i) => {
      const d = distanciaKm(actual, p)
      if (d < mejorDist) {
        mejorDist = d
        mejor = i
      }
    })
    const [sig] = pendientes.splice(mejor, 1)
    orden.push(sig)
    total += mejorDist
    actual = sig
  }
  return { orden, distanciaKm: total }
}

/** Distancia si se atienden las paradas en el orden en que llegaron. */
export function distanciaEnOrden(origen: Punto, paradas: Punto[]): number {
  let total = 0
  let actual = origen
  for (const p of paradas) {
    total += distanciaKm(actual, p)
    actual = p
  }
  return total
}
