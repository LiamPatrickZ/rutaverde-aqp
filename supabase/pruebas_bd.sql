-- =====================================================================
-- RutaVerde AQP - Pruebas de base de datos del PMV (Release 1)
-- Casos de prueba del PA3, sección 4.4, que se verifican en la base de datos.
--
-- CÓMO USARLO: primero ejecuta schema.sql. Luego, en Supabase > SQL Editor >
-- New query, pega todo este archivo y pulsa Run. Se muestra una tabla con
-- cada prueba y su resultado (PASA / FALLA). Un rechazo solo PASA si
-- ocurre por el motivo esperado (por ejemplo, celular inválido y no falta de permisos).
--
-- No deja datos: crea usuarios de prueba, ejecuta los casos y al final
-- deshace todo. Las pruebas cambian de usuario (vecino, reciclador) para
-- comprobar también la seguridad por fila (RLS).
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS pruebas;
REVOKE ALL ON SCHEMA pruebas FROM PUBLIC;
DROP FUNCTION IF EXISTS pruebas.ejecutar();

CREATE FUNCTION pruebas.ejecutar()
RETURNS TABLE (n INTEGER, caso TEXT, prueba TEXT, esperado TEXT, obtenido TEXT, resultado TEXT)
LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    v_r       JSONB := '[]';
    v_o       TEXT;
    v_n       INTEGER;
    v_hoy     DATE := hoy_lima();
    a_auth    UUID := gen_random_uuid();   -- vecino A
    b_auth    UUID := gen_random_uuid();   -- vecino B
    c_auth    UUID := gen_random_uuid();   -- vecino C
    r_auth    UUID := gen_random_uuid();   -- reciclador
    x_auth    UUID := gen_random_uuid();   -- registros que deben fallar
    a_id INTEGER; b_id INTEGER; c_id INTEGER; r_id INTEGER;
    sol_a INTEGER; sol_b INTEGER; sol_c INTEGER;
    qr_a      UUID;
    lu        UUID := gen_random_uuid();   -- uuid_local de una entrega
    v_dup     BOOLEAN;
    rol_vec   SMALLINT;
    rol_rec   SMALLINT;
    m_carton  SMALLINT;
    m_papel   SMALLINT;
    z1        INTEGER;
    v_asoc    INTEGER;
    p_dentro  GEOGRAPHY := ST_SetSRID(ST_MakePoint(-71.560, -16.370), 4326)::geography;
BEGIN
  BEGIN   -- todo lo de este bloque se deshace al final
    SELECT id_rol INTO rol_vec FROM rol WHERE nombre = 'vecino';
    SELECT id_rol INTO rol_rec FROM rol WHERE nombre = 'reciclador';
    SELECT id_material INTO m_carton FROM material WHERE nombre = 'Cartón';
    SELECT id_material INTO m_papel  FROM material WHERE nombre = 'Papel';
    SELECT id_zona INTO z1 FROM zona WHERE nombre = 'Sector de prueba 1';
    SELECT id_asociacion INTO v_asoc FROM asociacion ORDER BY id_asociacion LIMIT 1;

    INSERT INTO auth.users (instance_id, id, email, aud, role) VALUES
      ('00000000-0000-0000-0000-000000000000', a_auth, 'prueba.a@rutaverde.test', 'authenticated', 'authenticated'),
      ('00000000-0000-0000-0000-000000000000', b_auth, 'prueba.b@rutaverde.test', 'authenticated', 'authenticated'),
      ('00000000-0000-0000-0000-000000000000', c_auth, 'prueba.c@rutaverde.test', 'authenticated', 'authenticated'),
      ('00000000-0000-0000-0000-000000000000', r_auth, 'prueba.r@rutaverde.test', 'authenticated', 'authenticated'),
      ('00000000-0000-0000-0000-000000000000', x_auth, 'prueba.x@rutaverde.test', 'authenticated', 'authenticated');

    -- =============================== HU-01 Registro ===============================
    PERFORM set_config('request.jwt.claims', json_build_object('sub', x_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en)
      VALUES (x_auth, rol_vec, 'Prueba', 'X', '98765432', 'Calle de prueba 1', p_dentro, now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-01a', 'prueba', 'Celular de 8 dígitos (98765432)', 'esperado', 'rechazado', 'motivo', 'usuario_celular_check', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en)
      VALUES (x_auth, rol_vec, 'Prueba', 'X', '887654321', 'Calle de prueba 1', p_dentro, now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-01b', 'prueba', 'Celular que no empieza en 9 (887654321)', 'esperado', 'rechazado', 'motivo', 'usuario_celular_check', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en)
      VALUES (x_auth, rol_vec, 'Prueba', 'X', '987654399', 'Calle de prueba 1', p_dentro, NULL);
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-02', 'prueba', 'Registro sin consentimiento de datos', 'esperado', 'rechazado', 'motivo', 'consentimiento_en', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en)
      VALUES (x_auth, rol_vec, 'Prueba', 'X', '987654399', 'Calle de prueba 1',
              ST_SetSRID(ST_MakePoint(-71.500, -16.400), 4326)::geography, now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'REG-01', 'prueba', 'Ubicación fuera de Cerro Colorado', 'esperado', 'rechazado', 'motivo', 'Cerro Colorado', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en)
      VALUES (x_auth, rol_rec, 'Prueba', 'X', '987654399', 'Calle de prueba 1', p_dentro, now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'REG-02', 'prueba', 'Registrarse uno mismo como reciclador', 'esperado', 'rechazado', 'motivo', 'row-level security', 'obtenido', v_o);

    PERFORM set_config('request.jwt.claims', json_build_object('sub', a_auth, 'role', 'authenticated')::text, true);
    v_o := 'aceptado';
    BEGIN
      INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en)
      VALUES (a_auth, rol_vec, 'Vecina', 'A', '987654321', 'Casa A', p_dentro, now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-01c', 'prueba', 'Registro válido (987654321, con consentimiento)', 'esperado', 'aceptado', 'obtenido', v_o);

    SELECT z.nombre INTO v_o FROM usuario u JOIN zona z ON z.id_zona = u.id_zona WHERE u.id_auth = a_auth;
    v_r := v_r || jsonb_build_object('caso', 'REG-03', 'prueba', 'La zona se asigna sola desde la ubicación', 'esperado', 'Sector de prueba 1', 'obtenido', coalesce(v_o, '(sin zona)'));

    v_o := 'aceptado';
    BEGIN
      UPDATE usuario SET id_rol = rol_rec WHERE id_auth = a_auth;
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'REG-04', 'prueba', 'El vecino intenta cambiarse el rol', 'esperado', 'rechazado', 'motivo', 'permission denied', 'obtenido', v_o);

    -- Datos de apoyo (como administrador)
    PERFORM set_config('role', 'none', true);
    SELECT id_usuario INTO a_id FROM usuario WHERE id_auth = a_auth;
    INSERT INTO usuario (id_auth, id_rol, nombres, apellidos, celular, direccion, ubicacion, consentimiento_en) VALUES
      (b_auth, rol_vec, 'Vecino', 'B', '987654322', 'Casa B', ST_SetSRID(ST_MakePoint(-71.570, -16.380), 4326)::geography, now()),
      (c_auth, rol_vec, 'Vecino', 'C', '987654323', 'Casa C', ST_SetSRID(ST_MakePoint(-71.565, -16.375), 4326)::geography, now()),
      (r_auth, rol_vec, 'Reciclador', 'R', '987654324', 'Casa R', ST_SetSRID(ST_MakePoint(-71.580, -16.360), 4326)::geography, now());
    SELECT id_usuario INTO b_id FROM usuario WHERE id_auth = b_auth;
    SELECT id_usuario INTO c_id FROM usuario WHERE id_auth = c_auth;

    -- =============================== HU-09 Alta y asignación ===============================
    r_id := alta_reciclador('987654324', v_asoc, 'PRUEBA-001', v_hoy - 30, z1, v_hoy + 10, v_hoy + 20);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO asignacion (id_reciclador, id_zona, fecha_inicio, fecha_fin) VALUES (r_id, z1, v_hoy + 15, v_hoy + 25);
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'ASG-01', 'prueba', 'Dos zonas en fechas que se cruzan', 'esperado', 'rechazado', 'motivo', 'asignacion_sin_cruce', 'obtenido', v_o);

    PERFORM set_config('request.jwt.claims', json_build_object('sub', r_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    v_o := 'aceptado';
    BEGIN
      PERFORM generar_mi_ruta(-16.368, -71.558);
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-06', 'prueba', 'Reciclador sin asignación vigente hoy', 'esperado', 'rechazado', 'motivo', 'No tienes zona asignada', 'obtenido', v_o);

    PERFORM set_config('role', 'none', true);
    INSERT INTO asignacion (id_reciclador, id_zona, fecha_inicio, fecha_fin) VALUES (r_id, z1, v_hoy, v_hoy + 5);

    -- =============================== HU-02 Solicitar recojo ===============================
    PERFORM set_config('request.jwt.claims', json_build_object('sub', a_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO solicitud (id_usuario, fecha_programada, franja, volumen) VALUES (a_id, v_hoy, 'manana', 'saco');
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-03a', 'prueba', 'Recojo para hoy', 'esperado', 'rechazado', 'motivo', 'próximos 7 días', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO solicitud (id_usuario, fecha_programada, franja, volumen) VALUES (a_id, v_hoy + 8, 'manana', 'saco');
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-03b', 'prueba', 'Recojo dentro de 8 días', 'esperado', 'rechazado', 'motivo', 'próximos 7 días', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO solicitud (id_usuario, fecha_programada, franja, volumen) VALUES (a_id, v_hoy + 1, 'manana', 'saco')
      RETURNING id_solicitud INTO sol_a;
      INSERT INTO solicitud_material (id_solicitud, id_material) VALUES (sol_a, m_carton), (sol_a, m_papel);
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-03c', 'prueba', 'Recojo para mañana con cartón y papel', 'esperado', 'aceptado', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      INSERT INTO solicitud (id_usuario, fecha_programada, franja, volumen) VALUES (a_id, v_hoy + 1, 'tarde', 'bolsa');
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-04', 'prueba', 'Segunda solicitud para el mismo día', 'esperado', 'rechazado', 'motivo', 'Ya tienes un recojo', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      UPDATE solicitud SET fecha_programada = v_hoy + 2 WHERE id_solicitud = sol_a;
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'SOL-01', 'prueba', 'El vecino intenta cambiar la fecha (solo puede cancelar)', 'esperado', 'rechazado', 'motivo', 'permission denied', 'obtenido', v_o);

    SELECT count(*) INTO v_n FROM solicitud;
    v_r := v_r || jsonb_build_object('caso', 'SOL-02', 'prueba', 'El vecino A ve solo su propia solicitud', 'esperado', '1', 'obtenido', v_n::text);

    PERFORM set_config('role', 'none', true);
    INSERT INTO solicitud (id_usuario, fecha_programada, franja, volumen) VALUES (b_id, v_hoy + 1, 'manana', 'bolsa')
    RETURNING id_solicitud INTO sol_b;
    INSERT INTO solicitud (id_usuario, fecha_programada, franja, volumen) VALUES (c_id, v_hoy + 1, 'tarde', 'varios_sacos')
    RETURNING id_solicitud INTO sol_c;

    PERFORM set_config('request.jwt.claims', json_build_object('sub', b_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    SELECT count(*) INTO v_n FROM solicitud WHERE id_solicitud = sol_a;
    v_r := v_r || jsonb_build_object('caso', 'CP-05', 'prueba', 'El vecino B intenta leer la solicitud de A (RLS)', 'esperado', '0', 'obtenido', v_n::text);

    UPDATE solicitud SET estado = 'cancelada' WHERE id_solicitud = sol_a;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_r := v_r || jsonb_build_object('caso', 'SOL-03', 'prueba', 'El vecino B intenta cancelar la solicitud de A (RLS)', 'esperado', '0', 'obtenido', v_n::text);

    -- =============================== HU-05a Ruta del día ===============================
    PERFORM set_config('role', 'none', true);
    UPDATE solicitud SET fecha_programada = v_hoy WHERE id_solicitud IN (sol_a, sol_b, sol_c);  -- simula que llegó el día
    SELECT codigo_qr INTO qr_a FROM solicitud WHERE id_solicitud = sol_a;

    PERFORM set_config('request.jwt.claims', json_build_object('sub', r_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    v_o := NULL;
    BEGIN
      PERFORM generar_mi_ruta(-16.368, -71.558);
      SELECT string_agg(direccion, ' > ' ORDER BY orden) INTO v_o FROM mis_paradas_hoy();
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-07', 'prueba', 'Paradas ordenadas por cercanía desde el reciclador', 'esperado', 'Casa A > Casa C > Casa B', 'obtenido', coalesce(v_o, '(vacío)'));

    PERFORM set_config('request.jwt.claims', json_build_object('sub', a_auth, 'role', 'authenticated')::text, true);
    SELECT count(*) INTO v_n FROM parada;
    v_r := v_r || jsonb_build_object('caso', 'RUT-01', 'prueba', 'Un vecino no ve las rutas de los recicladores (RLS)', 'esperado', '0', 'obtenido', v_n::text);

    v_o := 'aceptado';
    BEGIN
      PERFORM generar_mi_ruta(-16.368, -71.558);
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'RUT-02', 'prueba', 'Un vecino intenta generar una ruta', 'esperado', 'rechazado', 'motivo', 'Solo un reciclador', 'obtenido', v_o);

    -- =============================== HU-06 Pesaje con QR ===============================
    PERFORM set_config('request.jwt.claims', json_build_object('sub', r_auth, 'role', 'authenticated')::text, true);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(gen_random_uuid(), m_carton, 5.0, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-08', 'prueba', 'QR que no está en la ruta de hoy', 'esperado', 'rechazado', 'motivo', 'no está en tu ruta', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_carton, NULL, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-09a', 'prueba', 'Peso vacío', 'esperado', 'rechazado', 'motivo', 'mayor que 0', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_carton, 0, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-09b', 'prueba', 'Peso 0 kg', 'esperado', 'rechazado', 'motivo', 'mayor que 0', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_carton, 1000, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-09c', 'prueba', 'Peso 1000 kg (máximo 999,9)', 'esperado', 'rechazado', 'motivo', 'entre 0,1 y 999,9', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_papel, 120, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-09d', 'prueba', 'Peso 120 kg de papel (la app pide confirmar; la base acepta)', 'esperado', 'aceptado', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_carton, 8.5, lu, now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-09e', 'prueba', 'Peso 8,5 kg de cartón con el QR correcto', 'esperado', 'aceptado', 'obtenido', v_o);

    BEGIN
      SELECT duplicado INTO v_dup FROM registrar_entrega(qr_a, m_carton, 8.5, lu, now());
      SELECT count(*) INTO v_n FROM entrega WHERE uuid_local = lu;
      v_o := format('duplicado=%s, filas=%s', v_dup::text, v_n);
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-11', 'prueba', 'La misma entrega llega dos veces al sincronizar', 'esperado', 'duplicado=true, filas=1', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_carton, 3.0, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'PES-01', 'prueba', 'Mismo material dos veces en la misma parada', 'esperado', 'rechazado', 'motivo', 'ya fue registrado', 'obtenido', v_o);

    PERFORM set_config('role', 'none', true);
    SELECT p.estado || '/' || s.estado INTO v_o
    FROM parada p JOIN solicitud s ON s.id_solicitud = p.id_solicitud WHERE s.id_solicitud = sol_a;
    v_r := v_r || jsonb_build_object('caso', 'PES-02', 'prueba', 'Parada y solicitud quedan atendidas', 'esperado', 'atendida/atendida', 'obtenido', coalesce(v_o, '(sin parada)'));

    PERFORM set_config('request.jwt.claims', json_build_object('sub', b_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    v_o := 'aceptado';
    BEGIN
      PERFORM registrar_entrega(qr_a, m_papel, 2.0, gen_random_uuid(), now());
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'PES-03', 'prueba', 'Un vecino intenta registrar un pesaje', 'esperado', 'rechazado', 'motivo', 'Solo un reciclador', 'obtenido', v_o);

    -- =============================== HU-13 Eliminar mi cuenta ===============================
    PERFORM set_config('request.jwt.claims', json_build_object('sub', a_auth, 'role', 'authenticated')::text, true);

    v_o := 'aceptado';
    BEGIN
      PERFORM eliminar_mi_cuenta('eliminar');
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-12a', 'prueba', 'Eliminar cuenta sin escribir ELIMINAR', 'esperado', 'rechazado', 'motivo', 'Escribe ELIMINAR', 'obtenido', v_o);

    v_o := 'aceptado';
    BEGIN
      PERFORM eliminar_mi_cuenta('ELIMINAR');
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'CP-12b', 'prueba', 'Eliminar cuenta escribiendo ELIMINAR', 'esperado', 'aceptado', 'obtenido', v_o);

    PERFORM set_config('role', 'none', true);
    SELECT format('%s %s | celular=%s | dirección=%s | activo=%s | acceso=%s',
                  nombres, apellidos, coalesce(celular, '-'), coalesce(direccion, '-'), activo::text,
                  coalesce(id_auth::text, '-'))
    INTO v_o FROM usuario WHERE id_usuario = a_id;
    v_r := v_r || jsonb_build_object('caso', 'CP-12c', 'prueba', 'Datos personales de A anonimizados', 'esperado', 'Usuario eliminado | celular=- | dirección=- | activo=false | acceso=-', 'obtenido', v_o);

    SELECT count(*) INTO v_n FROM v_entregas WHERE id_vecino = a_id;
    v_r := v_r || jsonb_build_object('caso', 'CP-12d', 'prueba', 'Las entregas de A se conservan para los reportes', 'esperado', '2', 'obtenido', v_n::text);

    SELECT count(*) INTO v_n FROM auth.users WHERE id = a_auth;
    v_r := v_r || jsonb_build_object('caso', 'CP-12e', 'prueba', 'La cuenta de acceso de A se borró de Supabase Auth', 'esperado', '0', 'obtenido', v_n::text);

    SELECT celular INTO v_o FROM usuario WHERE id_usuario = b_id;
    v_r := v_r || jsonb_build_object('caso', 'CP-13', 'prueba', 'Eliminar a A no toca los datos de B', 'esperado', '987654322', 'obtenido', coalesce(v_o, '(vacío)'));

    PERFORM set_config('request.jwt.claims', json_build_object('sub', r_auth, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    v_o := 'aceptado';
    BEGIN
      PERFORM eliminar_mi_cuenta('ELIMINAR');
    EXCEPTION WHEN OTHERS THEN v_o := 'rechazado: ' || SQLERRM; END;
    v_r := v_r || jsonb_build_object('caso', 'REG-05', 'prueba', 'Un reciclador intenta eliminar su cuenta desde la app', 'esperado', 'rechazado', 'motivo', 'asociación', 'obtenido', v_o);

    RAISE EXCEPTION USING ERRCODE = 'RV000', MESSAGE = 'fin de las pruebas';
  EXCEPTION
    WHEN SQLSTATE 'RV000' THEN
      NULL;   -- se deshacen todos los datos de prueba
    WHEN OTHERS THEN
      v_r := v_r || jsonb_build_object('caso', 'ERROR', 'prueba', 'Error inesperado: las pruebas se detuvieron aquí',
                                       'esperado', '-', 'obtenido', SQLERRM);
  END;

  RETURN QUERY
  SELECT e.ord::INTEGER, e.x->>'caso', e.x->>'prueba',
         CASE WHEN e.x ? 'motivo' THEN 'rechazado por: ' || (e.x->>'motivo') ELSE e.x->>'esperado' END,
         e.x->>'obtenido',
         CASE WHEN NOT (e.x ? 'motivo') AND e.x->>'obtenido' = e.x->>'esperado' THEN 'PASA'
              WHEN e.x ? 'motivo' AND e.x->>'obtenido' LIKE 'rechazado:%'
                   AND position(e.x->>'motivo' IN e.x->>'obtenido') > 0 THEN 'PASA'
              ELSE 'FALLA' END
  FROM jsonb_array_elements(v_r) WITH ORDINALITY AS e(x, ord);
END;
$$;

REVOKE ALL ON FUNCTION pruebas.ejecutar() FROM PUBLIC;

SELECT * FROM pruebas.ejecutar();
