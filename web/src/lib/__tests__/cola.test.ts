import { describe, expect, it } from 'vitest'
import { AlmacenMemoria, ColaEntregas, type EntregaLocal, type Envio } from '../cola'

const entrega = (n: number, material = 1) => ({
  uuid_local: `uuid-${n}`,
  codigo_qr: `qr-${n}`,
  id_material: material,
  material: 'Cartón',
  peso_kg: 8.5,
  registrado_en: '2026-12-14T15:00:00Z',
})

/** Base de datos simulada: guarda por uuid_local, como registrar_entrega. */
function baseSimulada() {
  const guardadas = new Map<string, EntregaLocal>()
  let sinSenal = false
  const enviar = async (e: EntregaLocal): Promise<Envio> => {
    if (sinSenal) return { ok: false, tipo: 'red', mensaje: 'Failed to fetch' }
    if (e.peso_kg > 999.9) return { ok: false, tipo: 'rechazo', mensaje: 'El peso debe estar entre 0,1 y 999,9 kg.' }
    const duplicado = guardadas.has(e.uuid_local)
    guardadas.set(e.uuid_local, e)
    return { ok: true, duplicado }
  }
  return { guardadas, enviar, cortar: (v: boolean) => (sinSenal = v) }
}

describe('HU-06 cola de pesajes sin señal', () => {
  it('CP-10: sin red se guardan 3 entregas; al volver la señal se envían las 3 sin duplicados', async () => {
    const cola = new ColaEntregas(new AlmacenMemoria())
    const bd = baseSimulada()
    bd.cortar(true)
    for (const n of [1, 2, 3]) await cola.encolar(entrega(n))
    expect(await cola.pendientes()).toBe(3)

    const sin = await cola.sincronizar(bd.enviar)
    expect(sin).toEqual({ enviadas: 0, rechazadas: 0, quedan: 3 })

    bd.cortar(false)
    const con = await cola.sincronizar(bd.enviar)
    expect(con).toEqual({ enviadas: 3, rechazadas: 0, quedan: 0 })
    expect(bd.guardadas.size).toBe(3)
  })

  it('CP-11: la misma entrega encolada dos veces se guarda una sola vez', async () => {
    const cola = new ColaEntregas(new AlmacenMemoria())
    await cola.encolar(entrega(7))
    await cola.encolar(entrega(7))
    expect(await cola.pendientes()).toBe(1)
  })

  it('si la señal se corta a la mitad, lo enviado no se repite y lo demás queda en cola', async () => {
    const cola = new ColaEntregas(new AlmacenMemoria())
    const bd = baseSimulada()
    for (const n of [1, 2, 3]) await cola.encolar(entrega(n))
    let envios = 0
    const r = await cola.sincronizar(async (e) => {
      envios++
      if (envios === 2) return { ok: false, tipo: 'red', mensaje: 'Failed to fetch' }
      return bd.enviar(e)
    })
    expect(r).toEqual({ enviadas: 1, rechazadas: 0, quedan: 2 })
    expect((await cola.listar()).map((e) => e.uuid_local)).toEqual(['uuid-2', 'uuid-3'])
  })

  it('un rechazo de la base se marca para revisión y no bloquea a los demás', async () => {
    const cola = new ColaEntregas(new AlmacenMemoria())
    const bd = baseSimulada()
    await cola.encolar({ ...entrega(1), peso_kg: 1000 })
    await cola.encolar(entrega(2))
    const r = await cola.sincronizar(bd.enviar)
    expect(r).toEqual({ enviadas: 1, rechazadas: 1, quedan: 0 })
    const [pendiente] = await cola.listar()
    expect(pendiente.estado).toBe('error')
  })

  it('no deja pesar dos veces el mismo material en la misma parada', async () => {
    const cola = new ColaEntregas(new AlmacenMemoria())
    await cola.encolar(entrega(1))
    await expect(cola.encolar({ ...entrega(1), uuid_local: 'otro' })).rejects.toThrow('ya fue registrado')
  })
})
