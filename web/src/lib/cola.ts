// HU-06: cola de pesajes sin señal.
// Cada pesaje se guarda primero en el celular (IndexedDB) con un uuid_local.
// Al volver la conexión se envía a la base; si llega dos veces, la función
// registrar_entrega reconoce el uuid_local y no lo duplica.

export interface EntregaLocal {
  uuid_local: string
  codigo_qr: string
  id_material: number
  material: string
  peso_kg: number
  registrado_en: string // ISO, hora del celular
  direccion?: string
  estado: 'pendiente' | 'error'
  error?: string
}

/** Almacenamiento mínimo (IndexedDB en la app, un Map en las pruebas). */
export interface Almacen {
  get<T>(clave: string): Promise<T | undefined>
  set(clave: string, valor: unknown): Promise<void>
}

/** Resultado de enviar una entrega a la base. */
export type Envio =
  | { ok: true; duplicado: boolean }
  | { ok: false; tipo: 'red'; mensaje: string } // sin señal: se reintenta
  | { ok: false; tipo: 'rechazo'; mensaje: string } // regla de negocio: no se reintenta

export type Enviar = (e: EntregaLocal) => Promise<Envio>

const CLAVE = 'rv_cola_entregas'

export class ColaEntregas {
  private almacen: Almacen
  constructor(almacen: Almacen) {
    this.almacen = almacen
  }

  async listar(): Promise<EntregaLocal[]> {
    return (await this.almacen.get<EntregaLocal[]>(CLAVE)) ?? []
  }

  private async guardar(lista: EntregaLocal[]) {
    await this.almacen.set(CLAVE, lista)
  }

  /** Guarda un pesaje en el celular. Si el uuid_local ya está, no lo repite. */
  async encolar(e: Omit<EntregaLocal, 'estado'>): Promise<void> {
    const lista = await this.listar()
    if (lista.some((x) => x.uuid_local === e.uuid_local)) return
    const repetido = lista.some(
      (x) => x.codigo_qr === e.codigo_qr && x.id_material === e.id_material && x.estado === 'pendiente',
    )
    if (repetido) throw new Error('Este material ya fue registrado en esta parada.')
    lista.push({ ...e, estado: 'pendiente' })
    await this.guardar(lista)
  }

  async pendientes(): Promise<number> {
    return (await this.listar()).filter((e) => e.estado === 'pendiente').length
  }

  /**
   * Envía las entregas pendientes en orden. Se detiene al primer error de red
   * (sigue sin señal); los rechazos se marcan como error para revisarlos.
   */
  async sincronizar(enviar: Enviar): Promise<{ enviadas: number; rechazadas: number; quedan: number }> {
    let lista = await this.listar()
    let enviadas = 0
    let rechazadas = 0
    for (const e of [...lista]) {
      if (e.estado !== 'pendiente') continue
      const r = await enviar(e)
      if (r.ok) {
        lista = lista.filter((x) => x.uuid_local !== e.uuid_local)
        enviadas++
      } else if (r.tipo === 'rechazo') {
        lista = lista.map((x) => (x.uuid_local === e.uuid_local ? { ...x, estado: 'error', error: r.mensaje } : x))
        rechazadas++
      } else {
        break
      }
      // se guarda tras cada envío: si la señal se corta a la mitad, no se pierde nada
      await this.guardar(lista)
    }
    return { enviadas, rechazadas, quedan: lista.filter((x) => x.estado === 'pendiente').length }
  }

  /** Quita de la cola una entrega rechazada después de revisarla. */
  async descartar(uuid_local: string): Promise<void> {
    await this.guardar((await this.listar()).filter((e) => e.uuid_local !== uuid_local))
  }
}

/** Almacén en memoria para las pruebas. */
export class AlmacenMemoria implements Almacen {
  private datos = new Map<string, unknown>()
  async get<T>(clave: string) {
    return structuredClone(this.datos.get(clave)) as T | undefined
  }
  async set(clave: string, valor: unknown) {
    this.datos.set(clave, structuredClone(valor))
  }
}
