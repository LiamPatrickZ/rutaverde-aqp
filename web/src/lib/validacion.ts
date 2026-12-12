// Reglas de validación de la PWA (PA2, sección 4.2). Son las mismas reglas que
// aplica la base de datos: aquí se validan mientras la persona escribe y en la
// base se vuelven a validar como última defensa.
import { z } from 'zod'

const soloLetras = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' ]+$/

export const celularSchema = z
  .string()
  .regex(/^9[0-9]{8}$/, 'Debe tener 9 dígitos y empezar en 9.')

export const registroSchema = z
  .object({
    nombres: z.string().trim().min(2, 'Escribe tu nombre (solo letras).').max(60).regex(soloLetras, 'Escribe tu nombre (solo letras).'),
    apellidos: z.string().trim().min(2, 'Escribe tus apellidos (solo letras).').max(60).regex(soloLetras, 'Escribe tus apellidos (solo letras).'),
    celular: celularSchema,
    correo: z.string().trim().email('Revisa tu correo.'),
    contrasena: z
      .string()
      .min(8, 'Usa 8 caracteres o más, con letras y números.')
      .max(64)
      .regex(/[A-Za-z]/, 'Usa 8 caracteres o más, con letras y números.')
      .regex(/[0-9]/, 'Usa 8 caracteres o más, con letras y números.'),
    confirmacion: z.string(),
    direccion: z.string().trim().min(5, 'Escribe tu dirección (mínimo 5 caracteres).').max(150),
    lat: z.number({ message: 'Marca tu ubicación en el mapa.' }),
    lon: z.number({ message: 'Marca tu ubicación en el mapa.' }),
    consentimiento: z.literal(true, { message: 'Necesitamos tu autorización para usar tus datos.' }),
  })
  .refine((d) => d.contrasena === d.confirmacion, {
    path: ['confirmacion'],
    message: 'Las contraseñas no coinciden.',
  })

export type Registro = z.infer<typeof registroSchema>

// ---------------------------------------------------------------- fechas
/** Fecha local (Arequipa) como texto AAAA-MM-DD. */
export function fechaISO(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dia}`
}

export function sumarDias(d: Date, dias: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + dias)
  return r
}

/** HU-02: el recojo se pide entre mañana y 7 días después. */
export function fechaRecojoValida(fecha: string, hoy: Date = new Date()): boolean {
  const min = fechaISO(sumarDias(hoy, 1))
  const max = fechaISO(sumarDias(hoy, 7))
  return fecha >= min && fecha <= max
}

export const MATERIALES_VALIDOS = ['Cartón', 'Plástico PET', 'Papel', 'Vidrio'] as const

export const solicitudSchema = z.object({
  materiales: z.array(z.number().int()).min(1, 'Elige al menos un material.'),
  volumen: z.enum(['bolsa', 'saco', 'varios_sacos'], { message: 'Indica cuánto material tienes.' }),
  franja: z.enum(['manana', 'tarde'], { message: 'Elige la mañana o la tarde.' }),
  fecha: z.string().refine((f) => fechaRecojoValida(f), 'Elige una fecha de los próximos 7 días.'),
})

export type Solicitud = z.infer<typeof solicitudSchema>

// ---------------------------------------------------------------- peso (HU-06)
export type ResultadoPeso =
  | { estado: 'error'; mensaje: string }
  | { estado: 'confirmar'; mensaje: string; peso: number }
  | { estado: 'ok'; peso: number }

/**
 * Valida el peso del pesaje. Tiene 4 decisiones, así que su complejidad
 * ciclomática es V(G) = 4 + 1 = 5 (PA3, sección 4.3): vacío, menor que 0,1,
 * mayor que 999,9, mayor que 50 (pide confirmar) y válido.
 */
export function validarPeso(entrada: string | number | null | undefined): ResultadoPeso {
  const texto = String(entrada ?? '').trim().replace(',', '.')
  const peso = Number(texto)
  if (texto === '' || Number.isNaN(peso)) {
    return { estado: 'error', mensaje: 'El peso debe ser mayor que 0.' }
  }
  if (peso < 0.1) {
    return { estado: 'error', mensaje: 'El peso debe ser mayor que 0.' }
  }
  if (peso > 999.9) {
    return { estado: 'error', mensaje: 'El peso debe estar entre 0,1 y 999,9 kg.' }
  }
  const redondeado = Math.round(peso * 10) / 10
  if (redondeado > 50) {
    return { estado: 'confirmar', mensaje: `¿Confirmas ${redondeado.toLocaleString('es-PE')} kg?`, peso: redondeado }
  }
  return { estado: 'ok', peso: redondeado }
}

/** Convierte los errores de Zod en un objeto { campo: mensaje }. */
export function erroresPorCampo(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const campo = String(issue.path[0] ?? 'general')
    if (!out[campo]) out[campo] = issue.message
  }
  return out
}
