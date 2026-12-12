import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configurado = Boolean(url && clave)

export const supabase = createClient(url ?? 'http://localhost', clave ?? 'sin-clave', {
  auth: { persistSession: true, autoRefreshToken: true },
})

/** Mensaje legible de un error de Supabase (las funciones SQL ya traen el texto en español). */
export function mensajeError(error: unknown): string {
  if (!error) return 'Ocurrió un error.'
  const e = error as { message?: string; code?: string }
  const m = e.message ?? String(error)
  if (m.includes('ux_solicitud_activa_por_dia')) return 'Ya tienes un recojo para ese día.'
  if (m.includes('usuario_celular_key')) return 'Este celular ya tiene cuenta.'
  if (m.includes('User already registered')) return 'Este correo ya tiene cuenta.'
  if (m.includes('Invalid login credentials')) return 'Correo o contraseña incorrectos.'
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'Sin conexión. Inténtalo cuando tengas señal.'
  return m
}

export function esErrorDeRed(error: unknown): boolean {
  const m = String((error as { message?: string })?.message ?? error)
  return m.includes('Failed to fetch') || m.includes('NetworkError') || m.includes('Load failed') || !navigator.onLine
}

// ---------------------------------------------------------------- tipos
export type Rol = 'vecino' | 'comercio' | 'reciclador' | 'admin_asociacion' | 'gestor_municipal'

export interface Perfil {
  id_usuario: number
  nombres: string
  apellidos: string
  celular: string
  direccion: string
  id_zona: number | null
  rol: Rol
}

export interface Material {
  id_material: number
  nombre: string
}

export interface SolicitudFila {
  id_solicitud: number
  fecha_programada: string
  franja: 'manana' | 'tarde'
  volumen: 'bolsa' | 'saco' | 'varios_sacos'
  estado: 'pendiente' | 'asignada' | 'en_ruta' | 'atendida' | 'cancelada'
  codigo_qr: string
  solicitud_material: { material: { nombre: string } | null }[]
}

export interface ParadaHoy {
  id_parada: number
  orden: number
  estado_parada: 'pendiente' | 'atendida' | 'no_atendida'
  id_solicitud: number
  codigo_qr: string
  direccion: string
  lat: number
  lon: number
  franja: string
  volumen: string
  materiales: string | null
  estado_solicitud: string
}
