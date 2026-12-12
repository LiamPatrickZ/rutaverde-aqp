import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useSesion } from '../auth'

const NOMBRE_ROL: Record<string, string> = {
  vecino: 'Vecino',
  comercio: 'Comercio',
  reciclador: 'Reciclador',
  admin_asociacion: 'Asociación',
  gestor_municipal: 'Municipalidad',
}

export function Encabezado() {
  const { perfil, salir } = useSesion()
  return (
    <header className="encabezado">
      <Link to="/" className="marca">
        <span className="hoja" aria-hidden>♻</span> RutaVerde AQP
      </Link>
      {perfil && (
        <div className="usuario">
          <span>
            {perfil.nombres} · <strong>{NOMBRE_ROL[perfil.rol] ?? perfil.rol}</strong>
          </span>
          {(perfil.rol === 'vecino' || perfil.rol === 'comercio') && (
            <Link to="/cuenta" className="enlace-claro">Mi cuenta</Link>
          )}
          <button className="boton-texto" onClick={salir}>Salir</button>
        </div>
      )}
    </header>
  )
}

/** Estado de la conexión. Los avisos no dependen solo del color: llevan ícono y texto. */
export function useEnLinea() {
  const [enLinea, setEnLinea] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setEnLinea(true)
    const off = () => setEnLinea(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return enLinea
}

export function Aviso({ tipo, children }: { tipo: 'error' | 'ok' | 'info' | 'sin-senal'; children: ReactNode }) {
  const icono = { error: '⚠', ok: '✔', info: 'ℹ', 'sin-senal': '📶' }[tipo]
  return (
    <div className={`aviso aviso-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      <span aria-hidden>{icono}</span> <span>{children}</span>
    </div>
  )
}

export function Campo({
  etiqueta,
  error,
  children,
  ayuda,
}: {
  etiqueta: string
  error?: string
  ayuda?: string
  children: ReactNode
}) {
  return (
    <label className={`campo ${error ? 'campo-error' : ''}`}>
      <span className="campo-etiqueta">{etiqueta}</span>
      {children}
      {ayuda && !error && <span className="campo-ayuda">{ayuda}</span>}
      {error && (
        <span className="campo-mensaje" role="alert">
          ⚠ {error}
        </span>
      )}
    </label>
  )
}

export function Pasos({ actual, total }: { actual: number; total: number }) {
  return (
    <ol className="pasos" aria-label={`Paso ${actual} de ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <li key={i} className={i + 1 === actual ? 'activo' : i + 1 < actual ? 'hecho' : ''}>
          {i + 1 < actual ? '✔' : i + 1}
        </li>
      ))}
    </ol>
  )
}
