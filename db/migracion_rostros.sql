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
