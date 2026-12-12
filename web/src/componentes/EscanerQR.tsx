import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'

/** Lee el código QR del vecino con la cámara del celular. */
export function EscanerQR({ onLeer, onCerrar }: { onLeer: (texto: string) => void; onCerrar: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const leido = useRef(false)

  useEffect(() => {
    const lector = new Html5Qrcode('lector-qr')
    lector
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        (texto) => {
          if (leido.current) return
          leido.current = true
          lector.stop().finally(() => onLeer(texto.trim()))
        },
        () => {},
      )
      .catch(() => setError('No se pudo abrir la cámara. Escribe el código a mano.'))
    return () => {
      if (lector.isScanning) lector.stop().catch(() => {})
    }
  }, [onLeer])

  return (
    <div className="escaner">
      <div id="lector-qr" />
      {error && <p className="campo-mensaje">⚠ {error}</p>}
      <button className="boton boton-secundario" onClick={onCerrar}>Cerrar cámara</button>
    </div>
  )
}
