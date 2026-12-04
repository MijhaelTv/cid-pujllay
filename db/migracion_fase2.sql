-- Ejecutar una sola vez sobre una copia de seguridad.
CREATE TABLE IF NOT EXISTS colegios (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, nombre TEXT NOT NULL, nombre_normalizado TEXT NOT NULL UNIQUE, director_nombre TEXT, creado_en TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS grados_colegio (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, colegio_id BIGINT NOT NULL REFERENCES colegios(id), grado TEXT NOT NULL, seccion TEXT NOT NULL, UNIQUE(colegio_id,grado,seccion));
ALTER TABLE formularios_docente ADD COLUMN IF NOT EXISTS colegio_id BIGINT REFERENCES colegios(id);
ALTER TABLE formularios_docente ADD COLUMN IF NOT EXISTS grado_colegio_id BIGINT REFERENCES grados_colegio(id);
CREATE TABLE IF NOT EXISTS estudiantes_colegio (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grado_colegio_id BIGINT NOT NULL REFERENCES grados_colegio(id), nombre TEXT NOT NULL, anio INTEGER NOT NULL, UNIQUE(grado_colegio_id, nombre, anio));
CREATE INDEX IF NOT EXISTS ix_estudiantes_grado ON estudiantes_colegio(grado_colegio_id,anio);
