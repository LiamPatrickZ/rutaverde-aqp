import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProveedorSesion, useSesion } from './auth'
import { configurado } from './lib/supabase'
import { Aviso, Encabezado } from './componentes/Comunes'
import { Ingresar } from './paginas/Ingresar'
import { Registro } from './paginas/Registro'
import { MisSolicitudes } from './paginas/Vecino'
import { Solicitar } from './paginas/Solicitar'
import { Cuenta } from './paginas/Cuenta'
import { Reciclador } from './paginas/Reciclador'

/** Cada rol ve solo sus pantallas (I-01 a I-05). */
function Inicio() {
  const { perfil } = useSesion()
  if (!perfil) return <Navigate to="/registro" replace />
  if (perfil.rol === 'reciclador') return <Reciclador />
  if (perfil.rol === 'vecino' || perfil.rol === 'comercio') return <MisSolicitudes />
  return (
    <main className="contenedor">
      <Aviso tipo="info">Las pantallas de la asociación y la municipalidad llegan en el Release 2.</Aviso>
    </main>
  )
}

function ConSesion({ children, roles }: { children: ReactNode; roles?: string[] }) {
  const { sesion, perfil } = useSesion()
  if (!sesion) return <Navigate to="/ingresar" replace />
  if (roles && (!perfil || !roles.includes(perfil.rol))) return <Navigate to="/" replace />
  return <>{children}</>
}

function Rutas() {
  const { cargando, sesion, perfil } = useSesion()
  if (cargando) return <p className="cargando">Cargando…</p>
  return (
    <>
      <Encabezado />
      <Routes>
        <Route path="/ingresar" element={sesion ? <Navigate to="/" replace /> : <Ingresar />} />
        <Route path="/registro" element={sesion && perfil ? <Navigate to="/" replace /> : <Registro />} />
        <Route path="/" element={<ConSesion><Inicio /></ConSesion>} />
        <Route path="/solicitar" element={<ConSesion roles={['vecino', 'comercio']}><Solicitar /></ConSesion>} />
        <Route path="/cuenta" element={<ConSesion roles={['vecino', 'comercio']}><Cuenta /></ConSesion>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export default function App() {
  if (!configurado) {
    return (
      <main className="contenedor estrecho">
        <h1>Falta configurar Supabase</h1>
        <Aviso tipo="error">
          Crea el archivo web/.env con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (copia .env.example).
        </Aviso>
      </main>
    )
  }
  return (
    <ProveedorSesion>
      <BrowserRouter>
        <Rutas />
      </BrowserRouter>
    </ProveedorSesion>
  )
}
