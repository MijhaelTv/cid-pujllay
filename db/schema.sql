-- Esquema PostgreSQL del sistema de permisos (version 3)

DO $$ BEGIN
  CREATE TYPE rol_usuario AS ENUM ('encargada', 'profesor');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS niveles (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  requiere_autorizacion BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO niveles (nombre, requiere_autorizacion) VALUES
  ('Inicial', TRUE), ('Primaria', TRUE), ('Secundaria', TRUE),
  ('Superior', FALSE), ('Nocturno', FALSE)
ON CONFLICT (nombre) DO NOTHING;

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL,
  correo TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rol rol_usuario NOT NULL
);

-- Ajustes del sistema (por ejemplo el WhatsApp de la encargada)
CREATE TABLE IF NOT EXISTS configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
INSERT INTO configuracion (clave, valor) VALUES ('whatsapp_encargada', '')
ON CONFLICT (clave) DO NOTHING;

-- Turnos en los que se puede reservar y cuantas visitas caben en cada uno
CREATE TABLE IF NOT EXISTS turnos (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL,
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  cupo INTEGER NOT NULL DEFAULT 1 CHECK (cupo BETWEEN 1 AND 20),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK (hora_fin > hora_inicio)
);
INSERT INTO turnos (nombre, hora_inicio, hora_fin)
SELECT * FROM (VALUES
  ('Turno 1', '08:15'::time, '10:30'::time),
  ('Turno 2', '10:45'::time, '13:00'::time)
) AS inicial(nombre, hora_inicio, hora_fin)
WHERE NOT EXISTS (SELECT 1 FROM turnos);

-- Feriados u otros dias en que no se reciben visitas
CREATE TABLE IF NOT EXISTS dias_bloqueados (
  fecha DATE PRIMARY KEY,
  motivo TEXT
);

-- Una cita = la visita de un grupo en una fecha y hora. Tiene 3 enlaces secretos.
CREATE TABLE IF NOT EXISTS citas (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fecha DATE NOT NULL,
  turno_id INTEGER REFERENCES turnos(id) ON DELETE SET NULL,
  hora_inicio TIME,
  hora_fin TIME,
  nivel_id INTEGER NOT NULL REFERENCES niveles(id),
  estado TEXT NOT NULL DEFAULT 'solicitada'
    CHECK (estado IN ('solicitada', 'aprobada', 'rechazada', 'cancelada')),
  origen TEXT NOT NULL DEFAULT 'docente' CHECK (origen IN ('docente', 'encargada')),
  institucion TEXT,
  docente_nombre TEXT,
  docente_celular TEXT,
  motivo TEXT,
  token_docente TEXT NOT NULL UNIQUE,
  token_permiso TEXT NOT NULL UNIQUE,
  token_director TEXT NOT NULL UNIQUE,
  creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  decidida_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_citas_fecha ON citas (fecha);

-- Lo que responde el docente (una respuesta por cita)
CREATE TABLE IF NOT EXISTS formularios_docente (
  cita_id INTEGER PRIMARY KEY REFERENCES citas(id) ON DELETE CASCADE,
  institucion TEXT NOT NULL,
  grado TEXT NOT NULL,
  seccion TEXT NOT NULL,
  cantidad_estudiantes INTEGER NOT NULL CHECK (cantidad_estudiantes BETWEEN 1 AND 500),
  docentes TEXT NOT NULL,
  enviado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Permiso del director (uno por cita)
CREATE TABLE IF NOT EXISTS permisos_director (
  cita_id INTEGER PRIMARY KEY REFERENCES citas(id) ON DELETE CASCADE,
  director_nombre TEXT NOT NULL,
  firma TEXT NOT NULL,
  firmado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Permiso de uso de imagen firmado por un apoderado (uno por estudiante y cita)
CREATE TABLE IF NOT EXISTS permisos_apoderado (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cita_id INTEGER NOT NULL REFERENCES citas(id) ON DELETE CASCADE,
  estudiante_nombre TEXT NOT NULL,
  apoderado_nombre TEXT NOT NULL,
  firma TEXT NOT NULL,
  firmado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_permiso_estudiante
  ON permisos_apoderado (cita_id, lower(estudiante_nombre));

-- Campos del formato histórico 2026 (datos privados, no exponer en listados públicos)
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS director_dni VARCHAR(8);
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS apoderado_dni VARCHAR(8);
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS apoderado_domicilio TEXT;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS estudiante_dni VARCHAR(8);
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS parentesco VARCHAR(20);
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS autoriza BOOLEAN;

-- La lista de participantes de la cita (con permiso o agregados a mano)
CREATE TABLE IF NOT EXISTS asistentes (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cita_id INTEGER NOT NULL REFERENCES citas(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  permiso_id INTEGER REFERENCES permisos_apoderado(id) ON DELETE SET NULL,
  agregado_manual BOOLEAN NOT NULL DEFAULT FALSE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_asistente_nombre
  ON asistentes (cita_id, lower(nombre));

-- Esquema integrado: colegios, turnos múltiples, consulta y permisos.
CREATE TABLE IF NOT EXISTS colegios (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 nombre TEXT NOT NULL, nombre_normalizado TEXT NOT NULL UNIQUE,
 director_nombre TEXT, creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS grados_colegio (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 colegio_id BIGINT NOT NULL REFERENCES colegios(id),
 grado TEXT NOT NULL, seccion TEXT NOT NULL,
 UNIQUE(colegio_id, grado, seccion)
);
ALTER TABLE formularios_docente ADD COLUMN IF NOT EXISTS colegio_id BIGINT REFERENCES colegios(id);
ALTER TABLE formularios_docente ADD COLUMN IF NOT EXISTS grado_colegio_id BIGINT REFERENCES grados_colegio(id);
CREATE TABLE IF NOT EXISTS estudiantes_colegio (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grado_colegio_id BIGINT NOT NULL REFERENCES grados_colegio(id),
 nombre TEXT NOT NULL, anio INTEGER NOT NULL,
 UNIQUE(grado_colegio_id, nombre, anio)
);
CREATE INDEX IF NOT EXISTS ix_estudiantes_grado ON estudiantes_colegio(grado_colegio_id, anio);
CREATE TABLE IF NOT EXISTS citas_turnos (
 cita_id INTEGER NOT NULL REFERENCES citas(id) ON DELETE CASCADE,
 turno_id INTEGER NOT NULL REFERENCES turnos(id),
 PRIMARY KEY(cita_id,turno_id)
);
INSERT INTO citas_turnos(cita_id,turno_id)
 SELECT id,turno_id FROM citas WHERE turno_id IS NOT NULL ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS ix_citas_turnos_turno ON citas_turnos(turno_id);
ALTER TABLE citas ADD COLUMN IF NOT EXISTS codigo_consulta_hash TEXT UNIQUE;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS verificado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS verificado_en TIMESTAMPTZ;
UPDATE permisos_director SET verificado=TRUE, verificado_en=COALESCE(verificado_en,firmado_en,now())
 WHERE NOT verificado;

DROP INDEX IF EXISTS ux_citas_codigo_consulta_hash;

-- Catalogo UGEL: codigo de local diferencia colegios con nombres iguales.
ALTER TABLE colegios ADD COLUMN IF NOT EXISTS codigo_local TEXT;
ALTER TABLE colegios ADD COLUMN IF NOT EXISTS codigo_modular TEXT;
ALTER TABLE colegios ADD COLUMN IF NOT EXISTS distrito TEXT;
CREATE INDEX IF NOT EXISTS ix_colegios_codigo_local ON colegios(codigo_local);

ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS original_archivo BYTEA;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS original_tipo TEXT;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS original_archivo BYTEA;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS original_tipo TEXT;
-- Reconecta permisos históricos NO AUTORIZO sin convertirlos en consentimiento.
UPDATE asistentes a SET permiso_id=p.id FROM permisos_apoderado p
 WHERE a.cita_id=p.cita_id AND lower(a.nombre)=lower(p.estudiante_nombre)
 AND a.permiso_id IS NULL;

-- Firmas de referencia (sin DNI).
CREATE TABLE IF NOT EXISTS firmas_referencia (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 100),
  nombre_normalizado TEXT NOT NULL,
  firma TEXT NOT NULL CHECK (length(firma) BETWEEN 1 AND 250000),
  registrada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_firmas_referencia_nombre ON firmas_referencia(nombre_normalizado);
-- Los permisos previos conservan valores NULL: no se les atribuye una comprobación inexistente.
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_referencia_id INTEGER REFERENCES firmas_referencia(id) ON DELETE SET NULL;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_similitud SMALLINT CHECK (firma_similitud BETWEEN 0 AND 100);
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_umbral SMALLINT CHECK (firma_umbral BETWEEN 0 AND 100);
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_algoritmo TEXT;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_cotejada_en TIMESTAMPTZ;

-- Una sola referencia de identidad por apoderado. Las nuevas muestras no crean
-- nuevas filas de identidad ni almacenan DNI.
CREATE TABLE IF NOT EXISTS firmas_referencia_muestras (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  referencia_id INTEGER NOT NULL REFERENCES firmas_referencia(id) ON DELETE CASCADE,
  numero SMALLINT NOT NULL CHECK (numero BETWEEN 1 AND 3),
  origen TEXT NOT NULL DEFAULT 'canvas' CHECK (origen = 'canvas'),
  firma TEXT NOT NULL CHECK (length(firma) BETWEEN 1 AND 250000),
  huella TEXT NOT NULL CHECK (huella ~ '^[a-f0-9]{64}$'),
  registrada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (referencia_id,numero),
  UNIQUE (referencia_id,huella)
);
-- Evidencia exacta de la muestra elegida; los permisos históricos quedan intactos.
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_muestra_id INTEGER REFERENCES firmas_referencia_muestras(id) ON DELETE SET NULL;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_muestra_origen TEXT CHECK (firma_muestra_origen IN ('original','canvas'));
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS firma_muestras_evaluadas SMALLINT CHECK (firma_muestras_evaluadas BETWEEN 1 AND 4);

-- Verificación facial

CREATE TABLE IF NOT EXISTS rostros_referencia (
 id BIGSERIAL PRIMARY KEY,
 nombre_normalizado TEXT NOT NULL UNIQUE,
 nombre TEXT NOT NULL,
 plantilla_cifrada TEXT NOT NULL,
 modelo TEXT NOT NULL,
 registrado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
 registrado_por INTEGER NOT NULL REFERENCES usuarios(id),
 consentimiento_en TIMESTAMPTZ
);
ALTER TABLE permisos_director ALTER COLUMN firma DROP NOT NULL;
ALTER TABLE permisos_apoderado ALTER COLUMN firma DROP NOT NULL;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['permisos_director','permisos_apoderado'] LOOP
   EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS rostro_referencia_id BIGINT REFERENCES rostros_referencia(id) ON DELETE SET NULL',t);
   EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS rostro_similitud REAL CHECK (rostro_similitud BETWEEN -1 AND 1)',t);
   EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS rostro_umbral REAL CHECK (rostro_umbral BETWEEN -1 AND 1)',t);
   EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS rostro_modelo TEXT',t);
   EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS rostro_parpadeos SMALLINT CHECK (rostro_parpadeos BETWEEN 1 AND 2)',t);
   EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS rostro_verificado_en TIMESTAMPTZ',t);
 END LOOP;
END $$;
