// Datos guardados en el celular (IndexedDB) para trabajar sin señal.
import { get, set } from 'idb-keyval'
import { ColaEntregas, type Almacen } from './cola'
import type { ParadaHoy } from './supabase'

const almacenIdb: Almacen = {
  get: (clave) => get(clave),
  set: (clave, valor) => set(clave, valor),
}

export const cola = new ColaEntregas(almacenIdb)

interface RutaGuardada {
  fecha: string
  paradas: ParadaHoy[]
}

export async function guardarRuta(fecha: string, paradas: ParadaHoy[]) {
  await set('rv_ruta_hoy', { fecha, paradas } satisfies RutaGuardada)
}

export async function leerRuta(fecha: string): Promise<ParadaHoy[] | null> {
  const r = await get<RutaGuardada>('rv_ruta_hoy')
  return r && r.fecha === fecha ? r.paradas : null
}
