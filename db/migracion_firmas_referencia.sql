BEGIN;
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
COMMIT;
