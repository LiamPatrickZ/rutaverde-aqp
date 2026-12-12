import { useCallback, useEffect, useState } from 'react'
import { get, set } from 'idb-keyval'
import { supabase, mensajeError, esErrorDeRed, type Material, type ParadaHoy } from '../lib/supabase'
import { cola, guardarRuta, leerRuta } from '../lib/local'
import type { EntregaLocal, Envio } from '../lib/cola'
import { validarPeso, fechaISO } from '../lib/validacion'
import { Aviso, Campo, useEnLinea } from '../componentes/Comunes'
import { MapaRuta } from '../componentes/Mapas'
import { EscanerQR } from '../componentes/EscanerQR'

const PARTIDA_PRUEBA: [number, number] = [-16.368, -71.558]
const MOTIVOS = [
  ['ausente', 'No había nadie'],
  ['sin_material', 'No tenía material'],
  ['otro', 'Otro motivo'],
] as const

/** Envía una entrega guardada en el celular a la base de datos. */
async function enviarEntrega(e: EntregaLocal): Promise<Envio> {
  try {
    const { data, error } = await supabase.rpc('registrar_entrega', {
      p_codigo_qr: e.codigo_qr,
      p_id_material: e.id_material,
      p_peso_kg: e.peso_kg,
      p_uuid_local: e.uuid_local,
      p_registrado_en: e.registrado_en,
    })
    if (error) {
      return esErrorDeRed(error) ? { ok: false, tipo: 'red', mensaje: error.message } : { ok: false, tipo: 'rechazo', mensaje: error.message }
    }
    const fila = Array.isArray(data) ? data[0] : data
    return { ok: true, duplicado: Boolean(fila?.duplicado) }
  } catch (err) {
    return { ok: false, tipo: 'red', mensaje: String(err) }
  }
}

/** HU-05a y HU-06: ruta del día y pesaje con QR, también sin señal. */
export function Reciclador() {
  const enLinea = useEnLinea()
  const hoy = fechaISO(new Date())
  const [paradas, setParadas] = useState<ParadaHoy[] | null>(null)
  const [origen, setOrigen] = useState<[number, number] | undefined>()
  const [materiales, setMateriales] = useState<Material[]>([])
  const [enCola, setEnCola] = useState<EntregaLocal[]>([])
  const [mensaje, setMensaje] = useState<{ tipo: 'error' | 'ok' | 'info'; texto: string } | null>(null)
  const [generando, setGenerando] = useState(false)
  const [pesando, setPesando] = useState<ParadaHoy | 'escaner' | null>(null)
  // materiales ya pesados por parada (en la base y en la cola del celular)
  const [pesados, setPesados] = useState<Record<number, number[]>>({})

  const refrescarCola = useCallback(async () => setEnCola(await cola.listar()), [])

  const cargarParadas = useCallback(async () => {
    const { data, error } = await supabase.rpc('mis_paradas_hoy')
    if (error) {
      const guardada = await leerRuta(hoy)
      setParadas(guardada ?? [])
      const p = await get<{ fecha: string; mapa: Record<number, number[]> }>('rv_pesados')
      if (p?.fecha === hoy) setPesados(p.mapa)
      if (!esErrorDeRed(error)) setMensaje({ tipo: 'error', texto: mensajeError(error) })
      return
    }
    const lista = (data ?? []) as ParadaHoy[]
    // las paradas pesadas sin señal se muestran como atendidas
    const pendientesLocales = new Set((await cola.listar()).filter((e) => e.estado === 'pendiente').map((e) => e.codigo_qr))
    const conLocal = lista.map((p) => (pendientesLocales.has(p.codigo_qr) ? { ...p, estado_parada: 'atendida' as const } : p))
    setParadas(conLocal)
    await guardarRuta(hoy, conLocal)
    const { data: entregas } = await supabase.from('entrega').select('id_parada, id_material')
    const mapa: Record<number, number[]> = {}
    for (const e of entregas ?? []) (mapa[e.id_parada] ??= []).push(e.id_material)
    setPesados(mapa)
    await set('rv_pesados', { fecha: hoy, mapa })
  }, [hoy])

  const sincronizar = useCallback(async () => {
    const r = await cola.sincronizar(enviarEntrega)
    await refrescarCola()
    if (r.enviadas > 0 || r.rechazadas > 0) {
      setMensaje({
        tipo: r.rechazadas ? 'error' : 'ok',
        texto: `Sincronizado: ${r.enviadas} enviada(s)${r.rechazadas ? `, ${r.rechazadas} con observaciones` : ''}.`,
      })
      await cargarParadas()
    }
  }, [cargarParadas, refrescarCola])

  useEffect(() => {
    ;(async () => {
      await refrescarCola()
      const { data } = await supabase.from('material').select('id_material, nombre').order('id_material')
      if (data?.length) {
        setMateriales(data)
        await set('rv_materiales', data)
      } else {
        setMateriales((await get<Material[]>('rv_materiales')) ?? [])
      }
      await cargarParadas()
    })()
  }, [cargarParadas, refrescarCola])

  // al volver la señal, se envía lo pendiente
  useEffect(() => {
    if (enLinea) sincronizar()
  }, [enLinea, sincronizar])

  function generar(usarPrueba = false) {
    setMensaje(null)
    const llamar = async (lat: number, lon: number) => {
      setOrigen([lat, lon])
      setGenerando(true)
      const { error } = await supabase.rpc('generar_mi_ruta', { p_lat: lat, p_lon: lon })
      setGenerando(false)
      if (error) return setMensaje({ tipo: 'error', texto: mensajeError(error) })
      await cargarParadas()
      setMensaje({ tipo: 'ok', texto: 'Ruta del día lista. Las paradas están ordenadas por cercanía.' })
    }
    if (usarPrueba || !navigator.geolocation) return llamar(...PARTIDA_PRUEBA)
    navigator.geolocation.getCurrentPosition(
      (pos) => llamar(pos.coords.latitude, pos.coords.longitude),
      () => setMensaje({ tipo: 'info', texto: 'No se pudo leer tu ubicación. Puedes usar el punto de partida de prueba.' }),
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  async function noAtendida(p: ParadaHoy, motivo: string) {
    const { error } = await supabase.rpc('marcar_no_atendida', { p_id_parada: p.id_parada, p_motivo: motivo })
    if (error) return setMensaje({ tipo: 'error', texto: mensajeError(error) })
    await cargarParadas()
  }

  const pendientes = enCola.filter((e) => e.estado === 'pendiente')
  const conError = enCola.filter((e) => e.estado === 'error')
  const atendidas = paradas?.filter((p) => p.estado_parada === 'atendida').length ?? 0

  return (
    <main className="contenedor">
      <div className="titulo-con-accion">
        <h1>Mi ruta de hoy</h1>
        <button className="boton boton-auto" onClick={() => setPesando('escaner')}>📷 Escanear QR</button>
      </div>

      {!enLinea && (
        <Aviso tipo="sin-senal">
          Modo sin señal: puedes seguir pesando. {pendientes.length} entrega(s) se enviarán al volver la conexión.
        </Aviso>
      )}
      {enLinea && pendientes.length > 0 && (
        <Aviso tipo="info">
          {pendientes.length} entrega(s) guardadas en el celular.{' '}
          <button className="boton-texto" onClick={sincronizar}>Sincronizar ahora</button>
        </Aviso>
      )}
      {conError.map((e) => (
        <Aviso tipo="error" key={e.uuid_local}>
          {e.material} {e.peso_kg} kg ({e.direccion ?? 'parada'}): {e.error}{' '}
          <button className="boton-texto" onClick={async () => { await cola.descartar(e.uuid_local); refrescarCola() }}>Descartar</button>
        </Aviso>
      ))}
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}

      {paradas && paradas.length > 0 && (
        <p className="resumen">
          <strong>{atendidas}</strong> de <strong>{paradas.length}</strong> paradas atendidas
        </p>
      )}

      {paradas && paradas.length === 0 && (
        <div className="tarjeta vacio">
          <p>Todavía no tienes ruta para hoy.</p>
          <button className="boton" onClick={() => generar()} disabled={generando || !enLinea}>
            {generando ? 'Generando…' : '📍 Generar mi ruta desde mi ubicación'}
          </button>
          <button className="boton-texto" onClick={() => generar(true)} disabled={generando || !enLinea}>
            Usar punto de partida de prueba
          </button>
        </div>
      )}

      {paradas && paradas.length > 0 && (
        <>
          <MapaRuta paradas={paradas} origen={origen} />
          <ol className="lista paradas">
            {paradas.map((p) => (
              <li key={p.id_parada} className={`tarjeta parada parada-${p.estado_parada}`}>
                <span className="numero" aria-hidden>{p.orden}</span>
                <div className="parada-info">
                  <strong>{p.direccion}</strong>
                  <div className="detalle">
                    {p.materiales ?? 'Sin materiales'} · {p.volumen.replace('_', ' ')} · {p.franja === 'manana' ? 'mañana' : 'tarde'}
                  </div>
                  <div className="detalle">
                    {p.estado_parada === 'atendida' ? '✔ Atendida' : p.estado_parada === 'no_atendida' ? '✖ No atendida' : '● Pendiente'}
                  </div>
                </div>
                {p.estado_parada === 'atendida' && (
                  <div className="parada-acciones">
                    <button className="boton boton-secundario" onClick={() => setPesando(p)}>＋ Otro material</button>
                  </div>
                )}
                {p.estado_parada === 'pendiente' && (
                  <div className="parada-acciones">
                    <button className="boton" onClick={() => setPesando(p)}>⚖ Pesar</button>
                    <select
                      aria-label="Marcar como no atendida"
                      defaultValue=""
                      disabled={!enLinea}
                      onChange={(e) => e.target.value && noAtendida(p, e.target.value)}
                    >
                      <option value="">No atendida…</option>
                      {MOTIVOS.map(([v, t]) => (
                        <option key={v} value={v}>{t}</option>
                      ))}
                    </select>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </>
      )}

      {pesando && (
        <Pesaje
          parada={pesando === 'escaner' ? null : pesando}
          paradas={paradas ?? []}
          materiales={materiales}
          yaPesados={(p) => [
            ...(pesados[p.id_parada] ?? []),
            ...enCola.filter((e) => e.estado === 'pendiente' && e.codigo_qr === p.codigo_qr).map((e) => e.id_material),
          ]}
          onCerrar={() => setPesando(null)}
          onGuardado={async (texto) => {
            setPesando(null)
            setMensaje({ tipo: 'ok', texto })
            await refrescarCola()
            if (navigator.onLine) await sincronizar()
            else {
              // sin señal: se marca la parada como atendida en el celular
              const qrs = new Set((await cola.listar()).map((e) => e.codigo_qr))
              const nuevas = (paradas ?? []).map((p) => (qrs.has(p.codigo_qr) ? { ...p, estado_parada: 'atendida' as const } : p))
              setParadas(nuevas)
              await guardarRuta(hoy, nuevas)
            }
          }}
        />
      )}
    </main>
  )
}

/** I-05: pesaje con QR. Valida todo en el celular, sin necesitar señal. */
function Pesaje({
  parada,
  paradas,
  materiales,
  yaPesados,
  onCerrar,
  onGuardado,
}: {
  parada: ParadaHoy | null
  paradas: ParadaHoy[]
  materiales: Material[]
  yaPesados: (p: ParadaHoy) => number[]
  onCerrar: () => void
  onGuardado: (texto: string) => void
}) {
  const [elegida, setElegida] = useState<ParadaHoy | null>(parada)
  const [escaneando, setEscaneando] = useState(parada === null)
  const [codigo, setCodigo] = useState('')
  const [idMaterial, setIdMaterial] = useState<number | ''>('')
  const [peso, setPeso] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [porConfirmar, setPorConfirmar] = useState<string | null>(null)

  // propone el primer material declarado por el vecino que todavía no se pesó
  useEffect(() => {
    if (!elegida || idMaterial !== '') return
    const ya = yaPesados(elegida)
    const declarados = elegida.materiales?.split(', ') ?? []
    const m = materiales.find((x) => declarados.includes(x.nombre) && !ya.includes(x.id_material))
    if (m) setIdMaterial(m.id_material)
  }, [elegida, materiales, idMaterial, yaPesados])

  const buscarCodigo = useCallback(
    (texto: string) => {
      const p = paradas.find((x) => x.codigo_qr.toLowerCase() === texto.trim().toLowerCase())
      setEscaneando(false)
      if (!p) return setError('Este código no está en tu ruta de hoy.')
      if (p.estado_parada === 'no_atendida') return setError('Esta parada se marcó como no atendida.')
      setError(null)
      setElegida(p)
    },
    [paradas],
  )

  async function guardar(confirmado = false) {
    setError(null)
    if (!elegida) return setError('Escanea el QR del vecino.')
    if (idMaterial === '') return setError('Elige el material.')
    if (yaPesados(elegida).includes(idMaterial)) return setError('Este material ya fue registrado en esta parada.')
    const r = validarPeso(peso)
    if (r.estado === 'error') return setError(r.mensaje)
    if (r.estado === 'confirmar' && !confirmado) return setPorConfirmar(r.mensaje)
    const material = materiales.find((m) => m.id_material === idMaterial)!
    try {
      await cola.encolar({
        uuid_local: crypto.randomUUID(),
        codigo_qr: elegida.codigo_qr,
        id_material: material.id_material,
        material: material.nombre,
        peso_kg: r.peso,
        registrado_en: new Date().toISOString(),
        direccion: elegida.direccion,
      })
      onGuardado(`Guardado: ${r.peso.toLocaleString('es-PE')} kg de ${material.nombre} en ${elegida.direccion}.`)
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  return (
    <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Pesaje con QR">
      <div className="modal">
        <h2>⚖ Registrar pesaje</h2>
        {escaneando ? (
          <EscanerQR onLeer={buscarCodigo} onCerrar={() => setEscaneando(false)} />
        ) : !elegida ? (
          <>
            <button className="boton" onClick={() => setEscaneando(true)}>📷 Escanear QR</button>
            <Campo etiqueta="O escribe el código del QR">
              <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="xxxxxxxx-xxxx-…" />
            </Campo>
            <button className="boton boton-secundario" onClick={() => buscarCodigo(codigo)}>Buscar código</button>
          </>
        ) : (
          <>
            <p className="parada-elegida">
              <strong>Parada {elegida.orden}:</strong> {elegida.direccion}
              <br />
              <span className="detalle">Declaró: {elegida.materiales ?? '—'}</span>
            </p>
            <Campo etiqueta="Material">
              <select value={idMaterial} onChange={(e) => setIdMaterial(e.target.value ? Number(e.target.value) : '')}>
                <option value="">Elige el material</option>
                {materiales.map((m) => (
                  <option key={m.id_material} value={m.id_material}>
                    {m.nombre}{yaPesados(elegida).includes(m.id_material) ? ' (ya pesado)' : ''}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Peso (kg)" ayuda="Con un decimal, por ejemplo 8,5">
              <input inputMode="decimal" value={peso} onChange={(e) => { setPeso(e.target.value); setPorConfirmar(null) }} autoFocus />
            </Campo>
          </>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        {porConfirmar && (
          <Aviso tipo="info">
            {porConfirmar}{' '}
            <button className="boton-texto" onClick={() => guardar(true)}>Sí, confirmar</button>
          </Aviso>
        )}
        <div className="acciones">
          <button className="boton boton-secundario" onClick={onCerrar}>Cancelar</button>
          {elegida && <button className="boton" onClick={() => guardar()}>Guardar pesaje</button>}
        </div>
      </div>
    </div>
  )
}
