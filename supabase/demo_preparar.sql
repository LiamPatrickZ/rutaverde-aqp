-- =====================================================================
-- RutaVerde AQP - Preparar la demostración del PMV
-- Ejecutar en Supabase > SQL Editor DESPUÉS de crear las cuentas en la app.
-- =====================================================================

-- 1) Convertir la cuenta del reciclador de prueba (registrada en la app como
--    vecino) en reciclador de la asociación de prueba, con zona asignada
--    desde hoy por 30 días. Cambia el celular por el que usaste.
SELECT alta_reciclador('912345700', 1, 'DEMO-001', DATE '2026-01-15', 1,
                       hoy_lima(), hoy_lima() + 30);

-- 2) "Llegó el día": las solicitudes pendientes de la zona pasan a hoy para
--    poder armar la ruta en la demo (en la vida real el reciclador las
--    atiende el día que eligió el vecino).
UPDATE solicitud SET fecha_programada = hoy_lima()
WHERE estado = 'pendiente';

-- 3) Revisar
SELECT s.id_solicitud, u.nombres, u.direccion, s.fecha_programada, s.estado
FROM solicitud s JOIN usuario u ON u.id_usuario = s.id_usuario
ORDER BY s.id_solicitud;
