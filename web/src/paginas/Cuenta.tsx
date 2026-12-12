import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, mensajeError } from '../lib/supabase'
import { useSesion } from '../auth'
import { Aviso, Campo } from '../componentes/Comunes'

/** HU-13 (SC-01): eliminar mi cuenta y mis datos personales (Ley 29733). */
export function Cuenta() {
  const { perfil, salir } = useSesion()
  const ir = useNavigate()
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function eliminar() {
    setError(null)
    setEnviando(true)
    const { error: err } = await supabase.rpc('eliminar_mi_cuenta', { p_confirmacion: texto.trim() })
    setEnviando(false)
    if (err) return setError(mensajeError(err))
    await salir()
    ir('/ingresar', { replace: true, state: { eliminada: true } })
  }

  if (!perfil) return null
  return (
    <main className="contenedor estrecho">
      <h1>Mi cuenta</h1>
      <div className="tarjeta">
        <dl className="datos">
          <dt>Nombre</dt>
          <dd>{perfil.nombres} {perfil.apellidos}</dd>
          <dt>Celular</dt>
          <dd>{perfil.celular}</dd>
          <dt>Dirección</dt>
          <dd>{perfil.direccion}</dd>
        </dl>
      </div>
      <div className="tarjeta zona-peligro">
        <h2>Eliminar mi cuenta</h2>
        <p>
          Se borran tu nombre, celular, dirección y ubicación, y se cancelan tus recojos pendientes. Los kilos que ya
          entregaste se conservan sin tus datos, para las estadísticas de reciclaje del distrito. No se puede deshacer.
        </p>
        <Campo etiqueta="Para confirmar, escribe ELIMINAR">
          <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
        </Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="boton boton-peligro" disabled={texto.trim() !== 'ELIMINAR' || enviando} onClick={eliminar}>
          {enviando ? 'Eliminando…' : 'Eliminar mi cuenta'}
        </button>
      </div>
    </main>
  )
}
