import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { supabase, mensajeError, type SolicitudFila } from '../lib/supabase'
import { Aviso } from '../componentes/Comunes'

const ESTADO: Record<SolicitudFila['estado'], { texto: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', clase: 'etiqueta-gris' },
  asignada: { texto: 'En la ruta de hoy', clase: 'etiqueta-ambar' },
  en_ruta: { texto: 'En camino', clase: 'etiqueta-ambar' },
  atendida: { texto: 'Recogido', clase: 'etiqueta-verde' },
  cancelada: { texto: 'Cancelado', clase: 'etiqueta-gris' },
}
const FRANJA = { manana: 'Mañana (8:00 a 12:00)', tarde: 'Tarde (14:00 a 18:00)' }
const VOLUMEN = { bolsa: 'Una bolsa', saco: 'Un saco', varios_sacos: 'Varios sacos' }

export function fechaLarga(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** I-03: mis solicitudes, con su estado, franja y el QR que muestra el vecino al reciclador. */
export function MisSolicitudes() {
  const [lista, setLista] = useState<SolicitudFila[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<number | null>(null)

  const cargar = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('solicitud')
      .select('id_solicitud, fecha_programada, franja, volumen, estado, codigo_qr, solicitud_material(material(nombre))')
      .order('fecha_programada', { ascending: false })
      .limit(20)
    if (err) setError(mensajeError(err))
    else setLista(data as unknown as SolicitudFila[])
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  async function cancelar(id: number) {
    if (!confirm('¿Cancelar este recojo?')) return
    const { error: err } = await supabase.from('solicitud').update({ estado: 'cancelada' }).eq('id_solicitud', id)
    if (err) setError(err.message.includes('row-level') ? 'Este recojo ya está en ruta y no se puede cancelar.' : mensajeError(err))
    await cargar()
  }

  return (
    <main className="contenedor">
      <div className="titulo-con-accion">
        <h1>Mis recojos</h1>
        <Link to="/solicitar" className="boton boton-auto">＋ Pedir recojo</Link>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {lista === null && !error && <p>Cargando…</p>}
      {lista?.length === 0 && (
        <div className="tarjeta vacio">
          <p>Aún no pediste ningún recojo.</p>
          <Link to="/solicitar" className="boton">Pedir mi primer recojo</Link>
        </div>
      )}
      <ul className="lista">
        {lista?.map((s) => (
          <li key={s.id_solicitud} className="tarjeta solicitud">
            <div className="solicitud-cabecera">
              <div>
                <strong>{fechaLarga(s.fecha_programada)}</strong>
                <div className="detalle">{FRANJA[s.franja]} · {VOLUMEN[s.volumen]}</div>
                <div className="detalle">
                  {s.solicitud_material.map((m) => m.material?.nombre).filter(Boolean).join(', ')}
                </div>
              </div>
              <span className={`etiqueta ${ESTADO[s.estado].clase}`}>{ESTADO[s.estado].texto}</span>
            </div>
            {(s.estado === 'pendiente' || s.estado === 'asignada') && (
              <div className="acciones">
                <button className="boton boton-secundario" onClick={() => setAbierto(abierto === s.id_solicitud ? null : s.id_solicitud)}>
                  {abierto === s.id_solicitud ? 'Ocultar QR' : 'Mostrar mi QR'}
                </button>
                <button className="boton-texto peligro" onClick={() => cancelar(s.id_solicitud)}>Cancelar</button>
              </div>
            )}
            {abierto === s.id_solicitud && (
              <div className="qr">
                <QRCodeSVG value={s.codigo_qr} size={200} marginSize={2} />
                <p className="detalle">Muéstralo al reciclador cuando pase.</p>
                <code className="codigo">{s.codigo_qr}</code>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  )
}
