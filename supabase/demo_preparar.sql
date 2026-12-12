-- =====================================================================
-- RutaVerde AQP - Preparar la demostración del PMV
-- Ejecutar en Supabase > SQL Editor. Cada parte se puede ejecutar sola:
-- selecciona las líneas de la parte y pulsa Run (o Ctrl + Enter).
-- =====================================================================

-- 1) SOLO LA PRIMERA VEZ: convertir la cuenta del reciclador de prueba
--    (registrada en la app como vecino) en reciclador de la asociación de
--    prueba, con zona asignada desde hoy por 30 días.
--    Si ya se hizo, da el error "asignacion_sin_cruce": es normal.
SELECT alta_reciclador('912345700', 1, 'DEMO-001', DATE '2026-01-15', 1,
                       hoy_lima(), hoy_lima() + 30);

-- 2) REINICIAR LA RUTA DE HOY (si ya se usó hoy): la ruta y sus pesajes pasan
--    a ayer. No se borra nada; así se puede armar una ruta nueva hoy.
UPDATE ruta SET fecha = fecha - 1 WHERE fecha = hoy_lima();

-- 3) "LLEGÓ EL DÍA": las solicitudes pendientes pasan a hoy para poder
--    armar la ruta en la demo (en la vida real el reciclador las atiende
--    el día que eligió el vecino).
UPDATE solicitud SET fecha_programada = hoy_lima()
WHERE estado = 'pendiente';

-- 4) Revisar
SELECT s.id_solicitud, u.nombres, u.direccion, s.fecha_programada, s.estado
FROM solicitud s JOIN usuario u ON u.id_usuario = s.id_usuario
ORDER BY s.id_solicitud;
