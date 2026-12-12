import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, mensajeError, type Material } from '../lib/supabase'
import { solicitudSchema, erroresPorCampo, fechaISO, sumarDias } from '../lib/validacion'
import { Aviso, Pasos } from '../componentes/Comunes'
import { fechaLarga } from './Vecino'

const ICONO: Record<string, string> = { 'Cartón': '📦', 'Plástico PET': '🧴', 'Papel': '📄', 'Vidrio': '🍾' }
const VOLUMENES = [
  { v: 'bolsa', t: 'Una bolsa', i: '🛍' },
  { v: 'saco', t: 'Un saco', i: '🎒' },
  { v: 'varios_sacos', t: 'Varios sacos', i: '🧺' },
] as const

/** HU-02: pedir el recojo en 3 pasos: materiales, cantidad y día. */
export function Solicitar() {
  const ir = useNavigate()
  const [paso, setPaso] = useState(1)
  const [materiales, setMateriales] = useState<Material[]>([])
  const [elegidos, setElegidos] = useState<number[]>([])
  const [volumen, setVolumen] = useState<string>('')
  const [fecha, setFecha] = useState('')
  const [franja, setFranja] = useState<string>('')
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    supabase.from('material').select('id_material, nombre').order('id_material').then(({ data }) => setMateriales(data ?? []))
  }, [])

  const dias = Array.from({ length: 7 }, (_, i) => fechaISO(sumarDias(new Date(), i + 1)))

  function siguiente() {
    setErrores({})
    if (paso === 1 && elegidos.length === 0) return setErrores({ materiales: 'Elige al menos un material.' })
    if (paso === 2 && !volumen) return setErrores({ volumen: 'Indica cuánto material tienes.' })
    setPaso(paso + 1)
  }

  async function confirmar() {
    setError(null)
    const r = solicitudSchema.safeParse({ materiales: elegidos, volumen, fecha, franja })
    if (!r.success) return setErrores(erroresPorCampo(r.error))
    setEnviando(true)
    try {
      const { data: yo } = await supabase.from('usuario').select('id_usuario').single()
      const { data: sol, error: e1 } = await supabase
        .from('solicitud')
        .insert({ id_usuario: yo?.id_usuario, fecha_programada: r.data.fecha, franja: r.data.franja, volumen: r.data.volumen })
        .select('id_solicitud')
        .single()
      if (e1) throw e1
      const { error: e2 } = await supabase
        .from('solicitud_material')
        .insert(r.data.materiales.map((id_material) => ({ id_solicitud: sol.id_solicitud, id_material })))
      if (e2) throw e2
      ir('/', { replace: true })
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="contenedor estrecho">
      <h1>Pedir recojo</h1>
      <Pasos actual={paso} total={3} />
      <div className="tarjeta">
        {paso === 1 && (
          <>
            <h2>1. ¿Qué material tienes?</h2>
            <div className="opciones-rejilla">
              {materiales.map((m) => {
                const sel = elegidos.includes(m.id_material)
                return (
                  <button
                    type="button"
                    key={m.id_material}
                    aria-pressed={sel}
                    className={`opcion grande ${sel ? 'elegida' : ''}`}
                    onClick={() => setElegidos(sel ? elegidos.filter((x) => x !== m.id_material) : [...elegidos, m.id_material])}
                  >
                    <span className="icono" aria-hidden>{ICONO[m.nombre] ?? '♻'}</span>
                    {m.nombre}
                  </button>
                )
              })}
            </div>
            <p className="detalle">No recogemos orgánicos, residuos peligrosos ni desmonte.</p>
            {errores.materiales && <Aviso tipo="error">{errores.materiales}</Aviso>}
          </>
        )}
        {paso === 2 && (
          <>
            <h2>2. ¿Cuánto tienes?</h2>
            <div className="opciones-rejilla">
              {VOLUMENES.map((o) => (
                <button type="button" key={o.v} aria-pressed={volumen === o.v} className={`opcion grande ${volumen === o.v ? 'elegida' : ''}`} onClick={() => setVolumen(o.v)}>
                  <span className="icono" aria-hidden>{o.i}</span>
                  {o.t}
                </button>
              ))}
            </div>
            {errores.volumen && <Aviso tipo="error">{errores.volumen}</Aviso>}
          </>
        )}
        {paso === 3 && (
          <>
            <h2>3. ¿Qué día y a qué hora?</h2>
            <div className="dias">
              {dias.map((d) => (
                <button type="button" key={d} aria-pressed={fecha === d} className={`opcion capital ${fecha === d ? 'elegida' : ''}`} onClick={() => setFecha(d)}>
                  {fechaLarga(d)}
                </button>
              ))}
            </div>
            {errores.fecha && <Aviso tipo="error">{errores.fecha}</Aviso>}
            <div className="opciones-fila">
              {[
                ['manana', '☀ Mañana (8 a 12)'],
                ['tarde', '🌇 Tarde (14 a 18)'],
              ].map(([v, t]) => (
                <button type="button" key={v} aria-pressed={franja === v} className={`opcion ${franja === v ? 'elegida' : ''}`} onClick={() => setFranja(v)}>
                  {t}
                </button>
              ))}
            </div>
            {errores.franja && <Aviso tipo="error">{errores.franja}</Aviso>}
          </>
        )}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div className="acciones">
          <button className="boton boton-secundario" onClick={() => (paso === 1 ? ir('/') : setPaso(paso - 1))}>
            ← Atrás
          </button>
          {paso < 3 ? (
            <button className="boton" onClick={siguiente}>Siguiente →</button>
          ) : (
            <button className="boton" onClick={confirmar} disabled={enviando}>{enviando ? 'Enviando…' : '✔ Confirmar recojo'}</button>
          )}
        </div>
      </div>
    </main>
  )
}
