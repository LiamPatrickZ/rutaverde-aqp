import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip, useMapEvents } from 'react-leaflet'
import { CENTRO_CERRO_COLORADO, ZONAS_PRUEBA } from '../lib/zonas'
import type { ParadaHoy } from '../lib/supabase'

const OSM = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATRIBUCION = '&copy; colaboradores de OpenStreetMap'

function Zonas() {
  return (
    <>
      {ZONAS_PRUEBA.map((z) => (
        <Polygon key={z.nombre} positions={z.esquinas} pathOptions={{ color: '#1B6B45', weight: 1, fillOpacity: 0.08 }}>
          <Tooltip sticky>{z.nombre}</Tooltip>
        </Polygon>
      ))}
    </>
  )
}

function ClicEnMapa({ onElegir }: { onElegir: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onElegir(e.latlng.lat, e.latlng.lng) })
  return null
}

/** HU-01: el vecino toca el mapa para marcar su casa. */
export function MapaUbicacion({
  lat,
  lon,
  onElegir,
}: {
  lat?: number
  lon?: number
  onElegir: (lat: number, lon: number) => void
}) {
  return (
    <MapContainer center={CENTRO_CERRO_COLORADO} zoom={14} className="mapa" scrollWheelZoom>
      <TileLayer url={OSM} attribution={ATRIBUCION} />
      <Zonas />
      <ClicEnMapa onElegir={onElegir} />
      {lat !== undefined && lon !== undefined && (
        <CircleMarker center={[lat, lon]} radius={10} pathOptions={{ color: '#fff', weight: 3, fillColor: '#C2410C', fillOpacity: 1 }}>
          <Tooltip permanent direction="top">Mi casa</Tooltip>
        </CircleMarker>
      )}
    </MapContainer>
  )
}

function iconoNumero(n: number, estado: string) {
  const clase = estado === 'atendida' ? 'num-atendida' : estado === 'no_atendida' ? 'num-no' : 'num-pendiente'
  return L.divIcon({ className: '', html: `<div class="num ${clase}">${n}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] })
}

/** HU-05a: paradas del día numeradas en el orden de la ruta. */
export function MapaRuta({ paradas, origen }: { paradas: ParadaHoy[]; origen?: [number, number] }) {
  const puntos = paradas.map((p) => [p.lat, p.lon] as [number, number])
  const linea = origen ? [origen, ...puntos] : puntos
  const centro = origen ?? puntos[0] ?? CENTRO_CERRO_COLORADO
  return (
    <MapContainer center={centro} zoom={15} className="mapa" scrollWheelZoom>
      <TileLayer url={OSM} attribution={ATRIBUCION} />
      <Zonas />
      {linea.length > 1 && <Polyline positions={linea} pathOptions={{ color: '#1B6B45', weight: 4, dashArray: '6 8' }} />}
      {origen && (
        <CircleMarker center={origen} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#1D4ED8', fillOpacity: 1 }}>
          <Tooltip permanent direction="top">Tú</Tooltip>
        </CircleMarker>
      )}
      {paradas.map((p) => (
        <Marker key={p.id_parada} position={[p.lat, p.lon]} icon={iconoNumero(p.orden, p.estado_parada)}>
          <Tooltip>{p.direccion}</Tooltip>
        </Marker>
      ))}
    </MapContainer>
  )
}
