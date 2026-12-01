-- =====================================================================
-- RutaVerde AQP - Esquema de base de datos para Supabase
-- (PostgreSQL 16 + PostGIS). Taller de Proyectos 1
-- Versión 2.0 (PA3, semana 6). Cumple la tercera forma normal (3FN).
--
-- Cambios respecto a la versión del PA2:
--   * SC-01 / HU-13: eliminar mi cuenta (Ley 29733) -> función eliminar_mi_cuenta().
--   * HU-01: la zona se asigna sola desde la ubicación; solo Cerro Colorado.
--            El usuario ya no puede cambiar su rol ni su zona.
--   * HU-02: una solicitud activa por día; fecha entre mañana y 7 días;
--            el vecino solo puede cancelar.
--   * HU-05a: generar_mi_ruta() ordena las paradas por cercanía.
--   * HU-06: registrar_entrega() valida el QR y el peso y no duplica.
--   * HU-09 (sin pantalla en el PMV): alta_reciclador() + carga inicial.
--   * Políticas RLS del reciclador.
--
-- CÓMO USARLO: Supabase > SQL Editor > New query > pegar todo > Run.
-- Se puede ejecutar varias veces: primero BORRA las tablas del proyecto
-- (y sus datos) y luego las vuelve a crear.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS postgis    WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
SET search_path = public, extensions;

-- ---------------------------------------------------------------------
-- 0. Limpieza (permite volver a ejecutar el script sin errores)
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_saldo_puntos, v_tablero_zona, v_kilos_reciclador, v_entregas CASCADE;
DROP TABLE IF EXISTS movimiento_puntos, entrega, parada, ruta, incidencia, programacion,
    solicitud_material, solicitud, asignacion, reciclador, usuario, material,
    asociacion, zona, rol CASCADE;
DROP FUNCTION IF EXISTS mi_id_usuario() CASCADE;
DROP FUNCTION IF EXISTS hoy_lima() CASCADE;
DROP FUNCTION IF EXISTS tg_usuario_zona() CASCADE;
DROP FUNCTION IF EXISTS tg_solicitud_reglas() CASCADE;
DROP FUNCTION IF EXISTS eliminar_mi_cuenta(TEXT) CASCADE;
DROP FUNCTION IF EXISTS alta_reciclador(CHAR, INTEGER, VARCHAR, DATE, INTEGER, DATE, DATE) CASCADE;
DROP FUNCTION IF EXISTS generar_mi_ruta(DOUBLE PRECISION, DOUBLE PRECISION) CASCADE;
DROP FUNCTION IF EXISTS mis_paradas_hoy() CASCADE;
DROP FUNCTION IF EXISTS registrar_entrega(UUID, SMALLINT, NUMERIC, UUID, TIMESTAMPTZ) CASCADE;
DROP FUNCTION IF EXISTS marcar_no_atendida(INTEGER, VARCHAR) CASCADE;

-- ---------------------------------------------------------------------
-- 1. Catálogos
-- ---------------------------------------------------------------------
CREATE TABLE rol (
    id_rol      SMALLSERIAL PRIMARY KEY,
    nombre      VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE zona (
    id_zona     SERIAL PRIMARY KEY,
    nombre      VARCHAR(80) NOT NULL UNIQUE,
    area        GEOMETRY(POLYGON, 4326) NOT NULL
);

CREATE TABLE asociacion (
    id_asociacion SERIAL PRIMARY KEY,
    ruc           CHAR(11)     NOT NULL UNIQUE CHECK (ruc ~ '^(10|20)[0-9]{9}$'),
    razon_social  VARCHAR(120) NOT NULL,
    telefono      VARCHAR(9)   CHECK (telefono ~ '^[0-9]{6,9}$')
);

CREATE TABLE material (
    id_material   SMALLSERIAL PRIMARY KEY,
    nombre        VARCHAR(40)  NOT NULL UNIQUE,
    puntos_por_kg SMALLINT     NOT NULL CHECK (puntos_por_kg BETWEEN 0 AND 100),
    precio_ref_kg NUMERIC(6,2) NOT NULL CHECK (precio_ref_kg >= 0)
);

-- ---------------------------------------------------------------------
-- 2. Usuarios (el correo y la contraseña los guarda Supabase Auth)
-- ---------------------------------------------------------------------
-- Una cuenta activa tiene acceso, celular y dirección. Una cuenta eliminada
-- (HU-13) queda anonimizada: sin acceso, sin celular, sin dirección ni
-- ubicación; se conserva la fila para que sus entregas sigan en los reportes.
CREATE TABLE usuario (
    id_usuario        SERIAL PRIMARY KEY,
    id_auth           UUID         UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
    id_rol            SMALLINT     NOT NULL REFERENCES rol(id_rol),
    id_zona           INTEGER      REFERENCES zona(id_zona),      -- la asigna el trigger
    nombres           VARCHAR(60)  NOT NULL,
    apellidos         VARCHAR(60)  NOT NULL,
    celular           CHAR(9)      UNIQUE CHECK (celular ~ '^9[0-9]{8}$'),
    direccion         VARCHAR(150) CHECK (char_length(direccion) BETWEEN 5 AND 150),
    ubicacion         GEOGRAPHY(POINT, 4326),
    consentimiento_en TIMESTAMPTZ  NOT NULL,              -- Ley 29733
    activo            BOOLEAN      NOT NULL DEFAULT TRUE, -- baja lógica
    eliminado_en      TIMESTAMPTZ,                        -- HU-13
    creado_en         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT usuario_activo_completo CHECK (
        NOT activo OR (id_auth IS NOT NULL AND celular IS NOT NULL AND direccion IS NOT NULL)),
    CONSTRAINT usuario_eliminado_anonimo CHECK (
        eliminado_en IS NULL OR (NOT activo AND celular IS NULL AND direccion IS NULL AND ubicacion IS NULL))
);

-- Subtipo 1:1 de usuario: solo recicladores formalizados (Ley 29419)
CREATE TABLE reciclador (
    id_usuario         INTEGER PRIMARY KEY REFERENCES usuario(id_usuario),
    id_asociacion      INTEGER     NOT NULL REFERENCES asociacion(id_asociacion),
    nro_acreditacion   VARCHAR(20) NOT NULL UNIQUE,
    fecha_acreditacion DATE        NOT NULL
);

-- Un reciclador no puede tener dos zonas en fechas que se crucen.
CREATE TABLE asignacion (
    id_asignacion  SERIAL PRIMARY KEY,
    id_reciclador  INTEGER NOT NULL REFERENCES reciclador(id_usuario),
    id_zona        INTEGER NOT NULL REFERENCES zona(id_zona),
    asignado_por   INTEGER REFERENCES usuario(id_usuario),   -- NULL = carga inicial
    fecha_inicio   DATE    NOT NULL,
    fecha_fin      DATE    NOT NULL,
    CHECK (fecha_fin >= fecha_inicio),
    CONSTRAINT asignacion_sin_cruce EXCLUDE USING gist (
        id_reciclador WITH =,
        daterange(fecha_inicio, fecha_fin, '[]') WITH &&)
);

-- ---------------------------------------------------------------------
-- 3. Solicitudes
-- ---------------------------------------------------------------------
CREATE TABLE solicitud (
    id_solicitud     SERIAL PRIMARY KEY,
    id_usuario       INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    fecha_programada DATE        NOT NULL,
    franja           VARCHAR(6)  NOT NULL CHECK (franja IN ('manana', 'tarde')),
    volumen          VARCHAR(12) NOT NULL CHECK (volumen IN ('bolsa', 'saco', 'varios_sacos')),
    estado           VARCHAR(10) NOT NULL DEFAULT 'pendiente'
                     CHECK (estado IN ('pendiente', 'asignada', 'en_ruta', 'atendida', 'cancelada')),
    codigo_qr        UUID        NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    creado_en        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- HU-02: una sola solicitud activa por persona y fecha
CREATE UNIQUE INDEX ux_solicitud_activa_por_dia
    ON solicitud (id_usuario, fecha_programada) WHERE estado <> 'cancelada';

CREATE TABLE solicitud_material (
    id_solicitud INTEGER  NOT NULL REFERENCES solicitud(id_solicitud) ON DELETE CASCADE,
    id_material  SMALLINT NOT NULL REFERENCES material(id_material),
    PRIMARY KEY (id_solicitud, id_material)
);

CREATE TABLE programacion (               -- HU-04 (fase posterior)
    id_programacion SERIAL PRIMARY KEY,
    id_usuario      INTEGER    NOT NULL REFERENCES usuario(id_usuario),
    dia_semana      SMALLINT   NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
    franja          VARCHAR(6) NOT NULL CHECK (franja IN ('manana', 'tarde')),
    activa          BOOLEAN    NOT NULL DEFAULT TRUE,
    UNIQUE (id_usuario, dia_semana, franja)
);

CREATE TABLE incidencia (                 -- HU-12 (fase posterior)
    id_incidencia SERIAL PRIMARY KEY,
    id_solicitud  INTEGER      NOT NULL REFERENCES solicitud(id_solicitud),
    descripcion   VARCHAR(300) NOT NULL CHECK (char_length(descripcion) >= 10),
    estado        VARCHAR(10)  NOT NULL DEFAULT 'abierta'
                  CHECK (estado IN ('abierta', 'atendida', 'cerrada')),
    creado_en     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 4. Rutas y pesaje
-- ---------------------------------------------------------------------
CREATE TABLE ruta (
    id_ruta       SERIAL PRIMARY KEY,
    id_reciclador INTEGER      NOT NULL REFERENCES reciclador(id_usuario),
    fecha         DATE         NOT NULL,
    distancia_km  NUMERIC(6,2) CHECK (distancia_km >= 0),
    estado        VARCHAR(10)  NOT NULL DEFAULT 'generada'
                  CHECK (estado IN ('generada', 'en_curso', 'cerrada')),
    UNIQUE (id_reciclador, fecha)
);

CREATE TABLE parada (
    id_parada     SERIAL PRIMARY KEY,
    id_ruta       INTEGER     NOT NULL REFERENCES ruta(id_ruta) ON DELETE CASCADE,
    id_solicitud  INTEGER     NOT NULL UNIQUE REFERENCES solicitud(id_solicitud),
    orden         SMALLINT    NOT NULL CHECK (orden >= 1),
    hora_estimada TIME,
    estado        VARCHAR(12) NOT NULL DEFAULT 'pendiente'
                  CHECK (estado IN ('pendiente', 'atendida', 'no_atendida')),
    motivo        VARCHAR(40) CHECK (motivo IN ('ausente', 'sin_material', 'otro')),
    UNIQUE (id_ruta, orden),
    CHECK (estado <> 'no_atendida' OR motivo IS NOT NULL)
);

CREATE TABLE entrega (
    id_entrega      SERIAL PRIMARY KEY,
    id_parada       INTEGER      NOT NULL REFERENCES parada(id_parada),
    id_material     SMALLINT     NOT NULL REFERENCES material(id_material),
    peso_kg         NUMERIC(4,1) NOT NULL CHECK (peso_kg >= 0.1 AND peso_kg <= 999.9),
    uuid_local      UUID         NOT NULL UNIQUE,  -- evita duplicados al sincronizar
    registrado_en   TIMESTAMPTZ  NOT NULL,         -- hora en el celular
    sincronizado_en TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (id_parada, id_material)
);

-- Historial de puntos: guarda el valor otorgado en ese momento,
-- aunque luego cambie material.puntos_por_kg. (HU-08, Release 2)
CREATE TABLE movimiento_puntos (
    id_movimiento SERIAL PRIMARY KEY,
    id_usuario    INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    id_entrega    INTEGER     UNIQUE REFERENCES entrega(id_entrega),
    puntos        INTEGER     NOT NULL CHECK (puntos <> 0),
    tipo          VARCHAR(12) NOT NULL CHECK (tipo IN ('acumulacion', 'canje', 'ajuste')),
    fecha         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((tipo = 'acumulacion') = (id_entrega IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- 5. Índices
-- ---------------------------------------------------------------------
CREATE INDEX ix_solicitud_fecha_estado ON solicitud (fecha_programada, estado);
CREATE INDEX ix_asignacion_reciclador  ON asignacion (id_reciclador, fecha_inicio, fecha_fin);
CREATE INDEX ix_entrega_registrado     ON entrega (registrado_en);
CREATE INDEX ix_zona_area              ON zona USING GIST (area);
CREATE INDEX ix_usuario_ubicacion      ON usuario USING GIST (ubicacion);

-- ---------------------------------------------------------------------
-- 6. Vistas para reportes (HU-07, HU-08, HU-10, HU-11): se calculan, no se guardan
--    security_invoker = on: la vista respeta la seguridad (RLS) de quien consulta
-- ---------------------------------------------------------------------
CREATE VIEW v_entregas WITH (security_invoker = on) AS
SELECT e.id_entrega, e.registrado_en::date AS fecha, e.peso_kg,
       m.nombre AS material, m.precio_ref_kg,
       r.id_reciclador, s.id_usuario AS id_vecino, u.id_zona
FROM entrega e
JOIN material  m ON m.id_material  = e.id_material
JOIN parada    p ON p.id_parada    = e.id_parada
JOIN ruta      r ON r.id_ruta      = p.id_ruta
JOIN solicitud s ON s.id_solicitud = p.id_solicitud
JOIN usuario   u ON u.id_usuario   = s.id_usuario;

CREATE VIEW v_kilos_reciclador WITH (security_invoker = on) AS        -- HU-07
SELECT id_reciclador, fecha, SUM(peso_kg) AS kilos,
       SUM(peso_kg * precio_ref_kg) AS ingreso_estimado
FROM v_entregas GROUP BY id_reciclador, fecha;

CREATE VIEW v_tablero_zona WITH (security_invoker = on) AS            -- HU-10 y HU-11
SELECT z.nombre AS zona, v.material, v.fecha,
       SUM(v.peso_kg) AS kilos, COUNT(*) AS entregas
FROM v_entregas v JOIN zona z ON z.id_zona = v.id_zona
GROUP BY z.nombre, v.material, v.fecha;

CREATE VIEW v_saldo_puntos WITH (security_invoker = on) AS            -- HU-08
SELECT id_usuario, SUM(puntos) AS saldo
FROM movimiento_puntos GROUP BY id_usuario;

-- ---------------------------------------------------------------------
-- 7. Funciones de apoyo
-- ---------------------------------------------------------------------
-- id_usuario de la persona que inició sesión
CREATE FUNCTION mi_id_usuario() RETURNS INTEGER
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id_usuario FROM usuario WHERE id_auth = auth.uid()
$$;

-- Fecha de hoy en Arequipa (el servidor trabaja en UTC)
CREATE FUNCTION hoy_lima() RETURNS DATE
LANGUAGE sql STABLE AS $$
    SELECT (now() AT TIME ZONE 'America/Lima')::date
$$;

-- ---------------------------------------------------------------------
-- 8. Reglas de negocio con triggers
-- ---------------------------------------------------------------------
-- HU-01: la zona se calcula desde la ubicación. Vecinos y comercios deben
-- marcar su ubicación y estar dentro de una zona de Cerro Colorado.
CREATE FUNCTION tg_usuario_zona() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, extensions AS $$
DECLARE
    v_rol  VARCHAR(30);
    v_zona INTEGER;
BEGIN
    IF NOT NEW.activo THEN
        RETURN NEW;                       -- cuenta dada de baja o eliminada
    END IF;
    SELECT nombre INTO v_rol FROM rol WHERE id_rol = NEW.id_rol;
    IF NEW.ubicacion IS NULL THEN
        IF v_rol IN ('vecino', 'comercio') THEN
            RAISE EXCEPTION 'Marca tu ubicación en el mapa.' USING ERRCODE = 'P0001';
        END IF;
        NEW.id_zona := NULL;
        RETURN NEW;
    END IF;
    SELECT z.id_zona INTO v_zona
    FROM zona z
    WHERE ST_Contains(z.area, NEW.ubicacion::geometry)
    ORDER BY z.id_zona
    LIMIT 1;
    IF v_zona IS NULL AND v_rol IN ('vecino', 'comercio') THEN
        RAISE EXCEPTION 'Por ahora solo atendemos Cerro Colorado.' USING ERRCODE = 'P0001';
    END IF;
    NEW.id_zona := v_zona;
    RETURN NEW;
END;
$$;

CREATE TRIGGER usuario_zona
    BEFORE INSERT OR UPDATE OF ubicacion, id_rol, activo ON usuario
    FOR EACH ROW EXECUTE FUNCTION tg_usuario_zona();

-- HU-02: fecha entre mañana y 7 días; una solicitud activa por día;
-- solo vecinos y comercios activos con zona.
CREATE FUNCTION tg_solicitud_reglas() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
    v_hoy DATE := hoy_lima();
BEGIN
    IF NEW.fecha_programada < v_hoy + 1 OR NEW.fecha_programada > v_hoy + 7 THEN
        RAISE EXCEPTION 'Elige una fecha de los próximos 7 días.' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM usuario u JOIN rol r ON r.id_rol = u.id_rol
                   WHERE u.id_usuario = NEW.id_usuario AND u.activo
                     AND u.id_zona IS NOT NULL AND r.nombre IN ('vecino', 'comercio')) THEN
        RAISE EXCEPTION 'Tu cuenta no puede pedir recojos.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM solicitud s
               WHERE s.id_usuario = NEW.id_usuario
                 AND s.fecha_programada = NEW.fecha_programada
                 AND s.estado <> 'cancelada') THEN
        RAISE EXCEPTION 'Ya tienes un recojo para ese día.' USING ERRCODE = 'P0001';
    END IF;
    NEW.estado := 'pendiente';
    RETURN NEW;
END;
$$;

CREATE TRIGGER solicitud_reglas
    BEFORE INSERT ON solicitud
    FOR EACH ROW EXECUTE FUNCTION tg_solicitud_reglas();

-- ---------------------------------------------------------------------
-- 9. Funciones que usa la PWA (se llaman con supabase.rpc)
-- ---------------------------------------------------------------------

-- HU-13 (SC-01): el vecino elimina su cuenta escribiendo ELIMINAR.
-- Se anonimizan sus datos personales, se cancelan sus recojos pendientes,
-- se borra su acceso en Supabase Auth y se conservan sus entregas.
CREATE FUNCTION eliminar_mi_cuenta(p_confirmacion TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_yo   INTEGER := mi_id_usuario();
    v_auth UUID    := auth.uid();
    v_rol  VARCHAR(30);
BEGIN
    IF p_confirmacion IS DISTINCT FROM 'ELIMINAR' THEN
        RAISE EXCEPTION 'Escribe ELIMINAR para confirmar.' USING ERRCODE = 'P0001';
    END IF;
    IF v_yo IS NULL THEN
        RAISE EXCEPTION 'No hay una sesión activa.' USING ERRCODE = 'P0001';
    END IF;
    SELECT r.nombre INTO v_rol FROM usuario u JOIN rol r ON r.id_rol = u.id_rol
    WHERE u.id_usuario = v_yo;
    IF v_rol NOT IN ('vecino', 'comercio') THEN
        RAISE EXCEPTION 'Para dar de baja a un reciclador, comunícate con tu asociación.'
            USING ERRCODE = 'P0001';
    END IF;

    UPDATE solicitud SET estado = 'cancelada'
    WHERE id_usuario = v_yo AND estado IN ('pendiente', 'asignada');

    UPDATE usuario
    SET nombres = 'Usuario', apellidos = 'eliminado',
        celular = NULL, direccion = NULL, ubicacion = NULL,
        activo = FALSE, eliminado_en = now()
    WHERE id_usuario = v_yo;

    DELETE FROM auth.users WHERE id = v_auth;   -- id_auth queda en NULL
END;
$$;

-- HU-09 sin pantalla en el PMV: el administrador da de alta a un reciclador
-- que ya se registró en la app y le asigna una zona. Se ejecuta en el
-- SQL Editor; la app no puede llamarla.
CREATE FUNCTION alta_reciclador(
    p_celular CHAR(9), p_id_asociacion INTEGER, p_nro_acreditacion VARCHAR(20),
    p_fecha_acreditacion DATE, p_id_zona INTEGER, p_desde DATE, p_hasta DATE)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_id INTEGER;
BEGIN
    SELECT id_usuario INTO v_id FROM usuario WHERE celular = p_celular AND activo;
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'No hay una cuenta activa con el celular %.', p_celular USING ERRCODE = 'P0001';
    END IF;
    UPDATE usuario SET id_rol = (SELECT id_rol FROM rol WHERE nombre = 'reciclador')
    WHERE id_usuario = v_id;
    INSERT INTO reciclador (id_usuario, id_asociacion, nro_acreditacion, fecha_acreditacion)
    VALUES (v_id, p_id_asociacion, p_nro_acreditacion, p_fecha_acreditacion)
    ON CONFLICT (id_usuario) DO NOTHING;
    INSERT INTO asignacion (id_reciclador, id_zona, asignado_por, fecha_inicio, fecha_fin)
    VALUES (v_id, p_id_zona, NULL, p_desde, p_hasta);
    RETURN v_id;
END;
$$;

-- HU-05a: arma la ruta de hoy del reciclador. Parte de su ubicación y
-- elige cada vez la solicitud pendiente más cercana (vecino más cercano).
-- Si la ruta ya empezó (alguna parada atendida), no la vuelve a generar.
CREATE FUNCTION generar_mi_ruta(p_lat DOUBLE PRECISION, p_lon DOUBLE PRECISION)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_yo    INTEGER := mi_id_usuario();
    v_hoy   DATE    := hoy_lima();
    v_zona  INTEGER;
    v_ruta  INTEGER;
    v_pos   GEOGRAPHY;
    v_sig   RECORD;
    v_orden SMALLINT := 0;
    v_dist  DOUBLE PRECISION := 0;
BEGIN
    IF v_yo IS NULL OR NOT EXISTS (SELECT 1 FROM reciclador WHERE id_usuario = v_yo) THEN
        RAISE EXCEPTION 'Solo un reciclador puede generar su ruta.' USING ERRCODE = 'P0001';
    END IF;
    SELECT id_zona INTO v_zona FROM asignacion
    WHERE id_reciclador = v_yo AND v_hoy BETWEEN fecha_inicio AND fecha_fin;
    IF v_zona IS NULL THEN
        RAISE EXCEPTION 'No tienes zona asignada hoy. Consulta a tu asociación.' USING ERRCODE = 'P0001';
    END IF;
    IF p_lat IS NULL OR p_lon IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lon NOT BETWEEN -180 AND 180 THEN
        RAISE EXCEPTION 'Activa tu ubicación para generar la ruta.' USING ERRCODE = 'P0001';
    END IF;

    SELECT id_ruta INTO v_ruta FROM ruta WHERE id_reciclador = v_yo AND fecha = v_hoy;
    IF v_ruta IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM parada WHERE id_ruta = v_ruta AND estado <> 'pendiente') THEN
            RETURN v_ruta;
        END IF;
        UPDATE solicitud SET estado = 'pendiente'
        WHERE estado = 'asignada'
          AND id_solicitud IN (SELECT id_solicitud FROM parada WHERE id_ruta = v_ruta);
        DELETE FROM parada WHERE id_ruta = v_ruta;
    ELSE
        INSERT INTO ruta (id_reciclador, fecha) VALUES (v_yo, v_hoy) RETURNING id_ruta INTO v_ruta;
    END IF;

    v_pos := ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography;
    LOOP
        SELECT s.id_solicitud, u.ubicacion, ST_Distance(u.ubicacion, v_pos) AS metros
        INTO v_sig
        FROM solicitud s
        JOIN usuario u ON u.id_usuario = s.id_usuario
        WHERE u.id_zona = v_zona
          AND u.ubicacion IS NOT NULL
          AND s.fecha_programada = v_hoy
          AND s.estado = 'pendiente'
          AND NOT EXISTS (SELECT 1 FROM parada p WHERE p.id_solicitud = s.id_solicitud)
        ORDER BY ST_Distance(u.ubicacion, v_pos), s.id_solicitud
        LIMIT 1;
        EXIT WHEN NOT FOUND;

        v_orden := v_orden + 1;
        v_dist  := v_dist + v_sig.metros;
        INSERT INTO parada (id_ruta, id_solicitud, orden) VALUES (v_ruta, v_sig.id_solicitud, v_orden);
        UPDATE solicitud SET estado = 'asignada' WHERE id_solicitud = v_sig.id_solicitud;
        v_pos := v_sig.ubicacion;
    END LOOP;

    UPDATE ruta SET distancia_km = round((v_dist / 1000)::numeric, 2), estado = 'generada'
    WHERE id_ruta = v_ruta;
    RETURN v_ruta;
END;
$$;

-- HU-05a: paradas de hoy del reciclador, en orden. La PWA las guarda en el
-- celular (IndexedDB) para trabajar sin señal; incluye el código QR de cada
-- solicitud para validarlo sin conexión.
CREATE FUNCTION mis_paradas_hoy()
RETURNS TABLE (id_parada INTEGER, orden SMALLINT, estado_parada VARCHAR, id_solicitud INTEGER,
               codigo_qr UUID, direccion VARCHAR, lat DOUBLE PRECISION, lon DOUBLE PRECISION,
               franja VARCHAR, volumen VARCHAR, materiales TEXT, estado_solicitud VARCHAR)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
    SELECT p.id_parada, p.orden, p.estado, s.id_solicitud, s.codigo_qr, u.direccion,
           ST_Y(u.ubicacion::geometry), ST_X(u.ubicacion::geometry),
           s.franja, s.volumen,
           (SELECT string_agg(m.nombre, ', ' ORDER BY m.nombre)
            FROM solicitud_material sm JOIN material m ON m.id_material = sm.id_material
            WHERE sm.id_solicitud = s.id_solicitud),
           s.estado
    FROM ruta r
    JOIN parada p    ON p.id_ruta = r.id_ruta
    JOIN solicitud s ON s.id_solicitud = p.id_solicitud
    JOIN usuario u   ON u.id_usuario = s.id_usuario
    WHERE r.id_reciclador = mi_id_usuario() AND r.fecha = hoy_lima()
    ORDER BY p.orden
$$;

-- HU-06: registra el pesaje leído con el QR. Es idempotente: si la misma
-- entrega llega dos veces al sincronizar (mismo uuid_local), no se duplica.
CREATE FUNCTION registrar_entrega(
    p_codigo_qr UUID, p_id_material SMALLINT, p_peso_kg NUMERIC,
    p_uuid_local UUID, p_registrado_en TIMESTAMPTZ)
RETURNS TABLE (id_entrega INTEGER, duplicado BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
    v_yo     INTEGER := mi_id_usuario();
    v_parada INTEGER;
    v_sol    INTEGER;
    v_estado VARCHAR(10);
    v_id     INTEGER;
BEGIN
    IF v_yo IS NULL OR NOT EXISTS (SELECT 1 FROM reciclador r WHERE r.id_usuario = v_yo) THEN
        RAISE EXCEPTION 'Solo un reciclador puede registrar pesajes.' USING ERRCODE = 'P0001';
    END IF;
    IF p_uuid_local IS NULL OR p_registrado_en IS NULL THEN
        RAISE EXCEPTION 'Faltan datos de la entrega.' USING ERRCODE = 'P0001';
    END IF;

    -- ¿ya llegó antes? (reintento de sincronización)
    SELECT e.id_entrega INTO v_id FROM entrega e
    JOIN parada p ON p.id_parada = e.id_parada
    JOIN ruta r   ON r.id_ruta = p.id_ruta
    WHERE e.uuid_local = p_uuid_local AND r.id_reciclador = v_yo;
    IF v_id IS NOT NULL THEN
        RETURN QUERY SELECT v_id, TRUE;
        RETURN;
    END IF;

    IF p_peso_kg IS NULL OR p_peso_kg <= 0 THEN
        RAISE EXCEPTION 'El peso debe ser mayor que 0.' USING ERRCODE = 'P0001';
    END IF;
    IF p_peso_kg < 0.1 OR p_peso_kg > 999.9 THEN
        RAISE EXCEPTION 'El peso debe estar entre 0,1 y 999,9 kg.' USING ERRCODE = 'P0001';
    END IF;
    IF p_registrado_en > now() + interval '5 minutes' THEN
        RAISE EXCEPTION 'La hora del celular no es válida.' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM material m WHERE m.id_material = p_id_material) THEN
        RAISE EXCEPTION 'Elige el material.' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.id_parada, s.id_solicitud, s.estado INTO v_parada, v_sol, v_estado
    FROM parada p
    JOIN ruta r      ON r.id_ruta = p.id_ruta
    JOIN solicitud s ON s.id_solicitud = p.id_solicitud
    WHERE s.codigo_qr = p_codigo_qr
      AND r.id_reciclador = v_yo
      AND r.fecha = (p_registrado_en AT TIME ZONE 'America/Lima')::date;
    IF v_parada IS NULL THEN
        RAISE EXCEPTION 'Este código no está en tu ruta de hoy.' USING ERRCODE = 'P0001';
    END IF;
    IF v_estado = 'cancelada' THEN
        RAISE EXCEPTION 'El vecino canceló este recojo.' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (SELECT 1 FROM entrega e WHERE e.id_parada = v_parada AND e.id_material = p_id_material) THEN
        RAISE EXCEPTION 'Este material ya fue registrado en esta parada.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO entrega (id_parada, id_material, peso_kg, uuid_local, registrado_en)
    VALUES (v_parada, p_id_material, round(p_peso_kg, 1), p_uuid_local, p_registrado_en)
    RETURNING entrega.id_entrega INTO v_id;

    UPDATE parada SET estado = 'atendida', motivo = NULL WHERE parada.id_parada = v_parada;
    UPDATE solicitud SET estado = 'atendida' WHERE solicitud.id_solicitud = v_sol;
    UPDATE ruta SET estado = 'en_curso'
    WHERE ruta.id_ruta = (SELECT p.id_ruta FROM parada p WHERE p.id_parada = v_parada)
      AND ruta.estado = 'generada';

    RETURN QUERY SELECT v_id, FALSE;
END;
$$;

-- I-04: el reciclador marca una parada como no atendida, con su motivo.
CREATE FUNCTION marcar_no_atendida(p_id_parada INTEGER, p_motivo VARCHAR)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_motivo IS NULL OR p_motivo NOT IN ('ausente', 'sin_material', 'otro') THEN
        RAISE EXCEPTION 'Indica por qué no se atendió.' USING ERRCODE = 'P0001';
    END IF;
    UPDATE parada p SET estado = 'no_atendida', motivo = p_motivo
    FROM ruta r
    WHERE r.id_ruta = p.id_ruta AND p.id_parada = p_id_parada
      AND r.id_reciclador = mi_id_usuario() AND p.estado = 'pendiente';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Esa parada no está pendiente en tu ruta.' USING ERRCODE = 'P0001';
    END IF;
END;
$$;

-- Permisos de ejecución: solo usuarios con sesión; alta_reciclador solo el administrador
REVOKE EXECUTE ON FUNCTION eliminar_mi_cuenta(TEXT)                                    FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION generar_mi_ruta(DOUBLE PRECISION, DOUBLE PRECISION)         FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION mis_paradas_hoy()                                           FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION registrar_entrega(UUID, SMALLINT, NUMERIC, UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION marcar_no_atendida(INTEGER, VARCHAR)                        FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION alta_reciclador(CHAR, INTEGER, VARCHAR, DATE, INTEGER, DATE, DATE)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION eliminar_mi_cuenta(TEXT)                                     TO authenticated;
GRANT EXECUTE ON FUNCTION generar_mi_ruta(DOUBLE PRECISION, DOUBLE PRECISION)          TO authenticated;
GRANT EXECUTE ON FUNCTION mis_paradas_hoy()                                            TO authenticated;
GRANT EXECUTE ON FUNCTION registrar_entrega(UUID, SMALLINT, NUMERIC, UUID, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION marcar_no_atendida(INTEGER, VARCHAR)                         TO authenticated;

-- ---------------------------------------------------------------------
-- 10. Permisos (GRANT) y seguridad a nivel de fila (RLS)
--     Se quitan todos los permisos y se dan solo los necesarios. Los
--     visitantes sin sesión (anon) no acceden a nada. RLS decide además
--     qué filas puede ver o cambiar cada usuario con sesión.
-- ---------------------------------------------------------------------
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
GRANT USAGE ON SCHEMA public, extensions TO authenticated;

GRANT SELECT ON rol, zona, material, asociacion                  TO authenticated;
GRANT SELECT, INSERT ON usuario, solicitud                       TO authenticated;
GRANT SELECT, INSERT, DELETE ON solicitud_material               TO authenticated;
GRANT SELECT ON reciclador, asignacion, ruta, parada, entrega    TO authenticated;
GRANT USAGE ON SEQUENCE usuario_id_usuario_seq, solicitud_id_solicitud_seq TO authenticated;
GRANT EXECUTE ON FUNCTION mi_id_usuario(), hoy_lima()            TO authenticated;

ALTER TABLE rol                ENABLE ROW LEVEL SECURITY;
ALTER TABLE zona               ENABLE ROW LEVEL SECURITY;
ALTER TABLE asociacion         ENABLE ROW LEVEL SECURITY;
ALTER TABLE material           ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuario            ENABLE ROW LEVEL SECURITY;
ALTER TABLE reciclador         ENABLE ROW LEVEL SECURITY;
ALTER TABLE asignacion         ENABLE ROW LEVEL SECURITY;
ALTER TABLE solicitud          ENABLE ROW LEVEL SECURITY;
ALTER TABLE solicitud_material ENABLE ROW LEVEL SECURITY;
ALTER TABLE programacion       ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidencia         ENABLE ROW LEVEL SECURITY;
ALTER TABLE ruta               ENABLE ROW LEVEL SECURITY;
ALTER TABLE parada             ENABLE ROW LEVEL SECURITY;
ALTER TABLE entrega            ENABLE ROW LEVEL SECURITY;
ALTER TABLE movimiento_puntos  ENABLE ROW LEVEL SECURITY;

-- Catálogos: cualquier usuario con sesión puede leerlos
CREATE POLICY rol_lectura        ON rol        FOR SELECT TO authenticated USING (true);
CREATE POLICY zona_lectura       ON zona       FOR SELECT TO authenticated USING (true);
CREATE POLICY material_lectura   ON material   FOR SELECT TO authenticated USING (true);
CREATE POLICY asociacion_lectura ON asociacion FOR SELECT TO authenticated USING (true);

-- HU-01: cada persona ve y edita solo su perfil; al registrarse solo puede
-- elegir vecino o comercio. Solo puede editar sus datos de contacto
-- (no su rol, su zona ni su estado).
CREATE POLICY usuario_ver_propio ON usuario FOR SELECT TO authenticated
    USING (id_auth = auth.uid());
CREATE POLICY usuario_registro ON usuario FOR INSERT TO authenticated
    WITH CHECK (id_auth = auth.uid() AND activo AND eliminado_en IS NULL
                AND id_rol IN (SELECT id_rol FROM rol WHERE nombre IN ('vecino', 'comercio')));
CREATE POLICY usuario_editar_propio ON usuario FOR UPDATE TO authenticated
    USING (id_auth = auth.uid()) WITH CHECK (id_auth = auth.uid());
REVOKE UPDATE ON usuario FROM anon, authenticated;
GRANT UPDATE (nombres, apellidos, celular, direccion, ubicacion) ON usuario TO authenticated;

-- HU-02 y HU-03: cada vecino ve y crea solo sus solicitudes, y solo puede cancelarlas
CREATE POLICY solicitud_ver_propia ON solicitud FOR SELECT TO authenticated
    USING (id_usuario = mi_id_usuario());
CREATE POLICY solicitud_crear ON solicitud FOR INSERT TO authenticated
    WITH CHECK (id_usuario = mi_id_usuario() AND estado = 'pendiente');
CREATE POLICY solicitud_cancelar ON solicitud FOR UPDATE TO authenticated
    USING (id_usuario = mi_id_usuario() AND estado IN ('pendiente', 'asignada'))
    WITH CHECK (id_usuario = mi_id_usuario() AND estado = 'cancelada');
REVOKE UPDATE ON solicitud FROM anon, authenticated;
GRANT UPDATE (estado) ON solicitud TO authenticated;

CREATE POLICY solicitud_material_ver ON solicitud_material FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM solicitud s
                   WHERE s.id_solicitud = solicitud_material.id_solicitud
                     AND s.id_usuario = mi_id_usuario()));
CREATE POLICY solicitud_material_agregar ON solicitud_material FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM solicitud s
                        WHERE s.id_solicitud = solicitud_material.id_solicitud
                          AND s.id_usuario = mi_id_usuario()
                          AND s.estado = 'pendiente'));
CREATE POLICY solicitud_material_quitar ON solicitud_material FOR DELETE TO authenticated
    USING (EXISTS (SELECT 1 FROM solicitud s
                   WHERE s.id_solicitud = solicitud_material.id_solicitud
                     AND s.id_usuario = mi_id_usuario()
                     AND s.estado = 'pendiente'));

-- HU-05a, HU-06 y HU-09: el reciclador ve sus datos, su asignación, sus rutas,
-- sus paradas y sus entregas. Escribe solo mediante las funciones de la sección 9.
CREATE POLICY reciclador_ver_propio ON reciclador FOR SELECT TO authenticated
    USING (id_usuario = mi_id_usuario());
CREATE POLICY asignacion_ver_propia ON asignacion FOR SELECT TO authenticated
    USING (id_reciclador = mi_id_usuario());
CREATE POLICY ruta_ver_propia ON ruta FOR SELECT TO authenticated
    USING (id_reciclador = mi_id_usuario());
CREATE POLICY parada_ver_propia ON parada FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM ruta r
                   WHERE r.id_ruta = parada.id_ruta AND r.id_reciclador = mi_id_usuario()));
CREATE POLICY entrega_ver_reciclador ON entrega FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM parada p JOIN ruta r ON r.id_ruta = p.id_ruta
                   WHERE p.id_parada = entrega.id_parada AND r.id_reciclador = mi_id_usuario()));

-- ---------------------------------------------------------------------
-- 11. Datos iniciales (carga inicial del PMV)
-- ---------------------------------------------------------------------
INSERT INTO rol (nombre) VALUES
  ('vecino'), ('comercio'), ('reciclador'), ('admin_asociacion'), ('gestor_municipal');

INSERT INTO material (nombre, puntos_por_kg, precio_ref_kg) VALUES
  ('Cartón', 10, 0.40), ('Plástico PET', 10, 1.20), ('Papel', 8, 0.50), ('Vidrio', 5, 0.15);

-- Zonas de PRUEBA: rectángulos referenciales dentro de Cerro Colorado.
-- Antes del piloto se reemplazan por los sectores reales que defina la municipalidad.
INSERT INTO zona (nombre, area) VALUES
  ('Sector de prueba 1', ST_GeomFromText(
      'POLYGON((-71.575 -16.385, -71.555 -16.385, -71.555 -16.365, -71.575 -16.365, -71.575 -16.385))', 4326)),
  ('Sector de prueba 2', ST_GeomFromText(
      'POLYGON((-71.595 -16.375, -71.575 -16.375, -71.575 -16.355, -71.595 -16.355, -71.595 -16.375))', 4326));

-- Asociación FICTICIA para pruebas. Se reemplaza por la asociación aliada.
INSERT INTO asociacion (ruc, razon_social, telefono) VALUES
  ('20000000001', 'Asociación de prueba (dato ficticio)', NULL);

-- Para dar de alta a un reciclador (después de que se registre en la app):
--   SELECT alta_reciclador('9XXXXXXXX', 1, 'ACRED-001', '2026-01-15', 1, '2026-12-01', '2026-12-31');
