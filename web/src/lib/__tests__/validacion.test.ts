import { describe, expect, it } from 'vitest'
import { celularSchema, fechaRecojoValida, registroSchema, solicitudSchema, validarPeso, fechaISO, sumarDias } from '../validacion'

describe('HU-01 Registro', () => {
  it('CP-01: celular de 8 dígitos / que no empieza en 9 / válido', () => {
    expect(celularSchema.safeParse('98765432').success).toBe(false)
    expect(celularSchema.safeParse('887654321').success).toBe(false)
    expect(celularSchema.safeParse('987654321').success).toBe(true)
  })

  const base = {
    nombres: 'María', apellidos: 'Quispe Mamani', celular: '987654321', correo: 'maria@correo.pe',
    contrasena: 'clave1234', confirmacion: 'clave1234', direccion: 'Av. Aviación 123', lat: -16.37, lon: -71.56,
    consentimiento: true,
  }

  it('acepta un registro completo', () => {
    expect(registroSchema.safeParse(base).success).toBe(true)
  })
  it('CP-02: rechaza el registro sin consentimiento (Ley 29733)', () => {
    const r = registroSchema.safeParse({ ...base, consentimiento: false })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].path[0]).toBe('consentimiento')
  })
  it('rechaza contraseña sin números y contraseñas distintas', () => {
    expect(registroSchema.safeParse({ ...base, contrasena: 'solotexto', confirmacion: 'solotexto' }).success).toBe(false)
    expect(registroSchema.safeParse({ ...base, confirmacion: 'otra12345' }).success).toBe(false)
  })
  it('rechaza el registro sin ubicación en el mapa', () => {
    expect(registroSchema.safeParse({ ...base, lat: undefined }).success).toBe(false)
  })
})

describe('HU-02 Solicitar recojo', () => {
  const hoy = new Date(2026, 11, 14) // lunes 14/12/2026
  it('CP-03: hoy / mañana / dentro de 7 / dentro de 8 días', () => {
    expect(fechaRecojoValida('2026-12-14', hoy)).toBe(false)
    expect(fechaRecojoValida('2026-12-15', hoy)).toBe(true)
    expect(fechaRecojoValida('2026-12-21', hoy)).toBe(true)
    expect(fechaRecojoValida('2026-12-22', hoy)).toBe(false)
  })
  it('pide al menos un material', () => {
    const fecha = fechaISO(sumarDias(new Date(), 1))
    expect(solicitudSchema.safeParse({ materiales: [], volumen: 'saco', franja: 'tarde', fecha }).success).toBe(false)
    expect(solicitudSchema.safeParse({ materiales: [1], volumen: 'saco', franja: 'tarde', fecha }).success).toBe(true)
  })
})

describe('HU-06 validarPeso: 5 caminos independientes (V(G) = 5)', () => {
  it('CP-09a: vacío', () => expect(validarPeso('').estado).toBe('error'))
  it('CP-09b: 0 kg', () => expect(validarPeso('0').estado).toBe('error'))
  it('CP-09c: 1000 kg', () => expect(validarPeso(1000).estado).toBe('error'))
  it('CP-09d: 120 kg pide confirmar', () => expect(validarPeso('120').estado).toBe('confirmar'))
  it('CP-09e: 8,5 kg (con coma) se acepta', () => expect(validarPeso('8,5')).toEqual({ estado: 'ok', peso: 8.5 }))
  it('valores límite: 0,1 y 999,9 kg', () => {
    expect(validarPeso('0.1').estado).toBe('ok')
    expect(validarPeso('999.9').estado).toBe('confirmar')
    expect(validarPeso('50').estado).toBe('ok')
    expect(validarPeso('50.1').estado).toBe('confirmar')
  })
})
