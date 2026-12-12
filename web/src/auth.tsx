import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, type Perfil, type Rol } from './lib/supabase'

interface Estado {
  cargando: boolean
  sesion: Session | null
  perfil: Perfil | null
  recargarPerfil: () => Promise<void>
  salir: () => Promise<void>
}

const Contexto = createContext<Estado | null>(null)

async function leerPerfil(): Promise<Perfil | null> {
  const { data, error } = await supabase
    .from('usuario')
    .select('id_usuario, nombres, apellidos, celular, direccion, id_zona, rol(nombre)')
    .maybeSingle()
  if (error || !data) return null
  const fila = data as unknown as Omit<Perfil, 'rol'> & { rol: { nombre: Rol } | null }
  return { ...fila, rol: fila.rol?.nombre ?? 'vecino' }
}

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true)
  const [sesion, setSesion] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)

  const recargarPerfil = useCallback(async () => {
    setPerfil(await leerPerfil())
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSesion(data.session)
      if (data.session) setPerfil(await leerPerfil())
      setCargando(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSesion(s)
      if (!s) setPerfil(null)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const salir = useCallback(async () => {
    await supabase.auth.signOut()
    setPerfil(null)
  }, [])

  return (
    <Contexto.Provider value={{ cargando, sesion, perfil, recargarPerfil, salir }}>{children}</Contexto.Provider>
  )
}

export function useSesion() {
  const c = useContext(Contexto)
  if (!c) throw new Error('useSesion fuera de ProveedorSesion')
  return c
}
