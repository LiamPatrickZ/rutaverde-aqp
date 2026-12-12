import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, mensajeError } from '../lib/supabase'
import { registroSchema, erroresPorCampo } from '../lib/validacion'
import { useSesion } from '../auth'
import { Aviso, Campo } from '../componentes/Comunes'
import { MapaUbicacion } from '../componentes/Mapas'

type Rol = 'vecino' | 'comercio'

/** HU-01: registro con celular, dirección, ubicación y consentimiento (Ley 29733). */
export function Registro() {
  const { sesion, recargarPerfil } = useSesion()
  const ir = useNavigate()
  const [rol, setRol] = useState<Rol>('vecino')
  const [f, setF] = useState({
    nombres: '',
    apellidos: '',
    celular: '',
    correo: sesion?.user.email ?? '',
    contrasena: '',
    confirmacion: '',
    direccion: '',
  })
  const [punto, setPunto] = useState<{ lat?: number; lon?: number }>({})
  const [consentimiento, setConsentimiento] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const completarPerfil = Boolean(sesion) // ya tiene cuenta de acceso pero le falta el perfil

  const cambiar = (campo: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [campo]: e.target.value })
    if (errores[campo]) setErrores({ ...errores, [campo]: '' })
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const datos = {
      ...f,
      contrasena: completarPerfil ? 'Completar1' : f.contrasena,
      confirmacion: completarPerfil ? 'Completar1' : f.confirmacion,
      lat: punto.lat,
      lon: punto.lon,
      consentimiento,
    }
    const r = registroSchema.safeParse(datos)
    if (!r.success) {
      setErrores(erroresPorCampo(r.error))
      return
    }
    setEnviando(true)
    try {
      let idAuth = sesion?.user.id
      if (!idAuth) {
        const { data, error: err } = await supabase.auth.signUp({ email: r.data.correo, password: r.data.contrasena })
        if (err) throw err
        if (!data.session) {
          throw new Error('Tu cuenta se creó, pero falta confirmar el correo. Revisa tu bandeja y luego ingresa.')
        }
        idAuth = data.user?.id
      }
      const { data: filaRol } = await supabase.from('rol').select('id_rol').eq('nombre', rol).single()
      const { error: errPerfil } = await supabase.from('usuario').insert({
        id_auth: idAuth,
        id_rol: filaRol?.id_rol,
        nombres: r.data.nombres.trim(),
        apellidos: r.data.apellidos.trim(),
        celular: r.data.celular,
        direccion: r.data.direccion.trim(),
        ubicacion: `SRID=4326;POINT(${r.data.lon} ${r.data.lat})`,
        consentimiento_en: new Date().toISOString(),
      })
      if (errPerfil) throw errPerfil
      await recargarPerfil()
      ir('/')
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="contenedor">
      <h1>{completarPerfil ? 'Completa tu perfil' : 'Crear cuenta'}</h1>
      <form onSubmit={enviar} className="tarjeta" noValidate>
        <fieldset className="opciones-fila">
          <legend className="campo-etiqueta">Soy</legend>
          {(['vecino', 'comercio'] as Rol[]).map((r) => (
            <button type="button" key={r} className={`opcion ${rol === r ? 'elegida' : ''}`} onClick={() => setRol(r)}>
              <span aria-hidden>{r === 'vecino' ? '🏠' : '🏪'}</span> {r === 'vecino' ? 'Vecino' : 'Comercio'}
            </button>
          ))}
        </fieldset>
        <div className="dos-columnas">
          <Campo etiqueta="Nombres" error={errores.nombres}>
            <input value={f.nombres} onChange={cambiar('nombres')} autoComplete="given-name" />
          </Campo>
          <Campo etiqueta="Apellidos" error={errores.apellidos}>
            <input value={f.apellidos} onChange={cambiar('apellidos')} autoComplete="family-name" />
          </Campo>
        </div>
        <Campo etiqueta="Celular" error={errores.celular} ayuda="9 dígitos, empieza en 9">
          <input inputMode="numeric" maxLength={9} value={f.celular} onChange={cambiar('celular')} autoComplete="tel" />
        </Campo>
        {!completarPerfil && (
          <>
            <Campo etiqueta="Correo" error={errores.correo}>
              <input type="email" value={f.correo} onChange={cambiar('correo')} autoComplete="email" />
            </Campo>
            <div className="dos-columnas">
              <Campo etiqueta="Contraseña" error={errores.contrasena} ayuda="8 o más, con letras y números">
                <input type="password" value={f.contrasena} onChange={cambiar('contrasena')} autoComplete="new-password" />
              </Campo>
              <Campo etiqueta="Repite la contraseña" error={errores.confirmacion}>
                <input type="password" value={f.confirmacion} onChange={cambiar('confirmacion')} autoComplete="new-password" />
              </Campo>
            </div>
          </>
        )}
        <Campo etiqueta="Dirección" error={errores.direccion} ayuda="Calle, número y referencia">
          <input value={f.direccion} onChange={cambiar('direccion')} autoComplete="street-address" />
        </Campo>
        <div className={`campo ${errores.lat ? 'campo-error' : ''}`}>
          <span className="campo-etiqueta">Toca el mapa para marcar tu casa</span>
          <MapaUbicacion lat={punto.lat} lon={punto.lon} onElegir={(lat, lon) => { setPunto({ lat, lon }); setErrores({ ...errores, lat: '' }) }} />
          {errores.lat && <span className="campo-mensaje">⚠ {errores.lat}</span>}
        </div>
        <label className={`check ${errores.consentimiento ? 'campo-error' : ''}`}>
          <input type="checkbox" checked={consentimiento} onChange={(e) => setConsentimiento(e.target.checked)} />
          <span>
            Autorizo el uso de mis datos (nombre, celular, dirección y ubicación) solo para coordinar el recojo de
            reciclables, según la Ley 29733. Puedo eliminar mi cuenta cuando quiera.
          </span>
        </label>
        {errores.consentimiento && <span className="campo-mensaje">⚠ {errores.consentimiento}</span>}
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button className="boton" disabled={enviando}>{enviando ? 'Guardando…' : completarPerfil ? 'Guardar perfil' : 'Crear cuenta'}</button>
      </form>
      {!completarPerfil && (
        <p className="centro">
          ¿Ya tienes cuenta? <Link to="/ingresar">Ingresa</Link>
        </p>
      )}
    </main>
  )
}
