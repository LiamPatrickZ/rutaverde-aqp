import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, mensajeError } from '../lib/supabase'
import { useSesion } from '../auth'
import { Aviso, Campo } from '../componentes/Comunes'

export function Ingresar() {
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const { recargarPerfil } = useSesion()
  const ir = useNavigate()

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!correo.includes('@') || !contrasena) {
      setError('Escribe tu correo y tu contraseña.')
      return
    }
    setEnviando(true)
    const { error: err } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: contrasena })
    setEnviando(false)
    if (err) {
      setError(mensajeError(err))
      return
    }
    await recargarPerfil()
    ir('/')
  }

  return (
    <main className="contenedor estrecho">
      <h1>Ingresar</h1>
      <p className="subtitulo">Recojo de reciclables en Cerro Colorado</p>
      <form onSubmit={enviar} className="tarjeta" noValidate>
        <Campo etiqueta="Correo">
          <input type="email" autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} />
        </Campo>
        <Campo etiqueta="Contraseña">
          <input type="password" autoComplete="current-password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} />
        </Campo>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="boton" disabled={enviando}>{enviando ? 'Ingresando…' : 'Ingresar'}</button>
      </form>
      <p className="centro">
        ¿No tienes cuenta? <Link to="/registro">Regístrate</Link>
      </p>
    </main>
  )
}
