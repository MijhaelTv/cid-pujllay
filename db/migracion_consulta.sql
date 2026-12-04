ALTER TABLE citas ADD COLUMN IF NOT EXISTS codigo_consulta_hash TEXT UNIQUE;
DROP INDEX IF EXISTS ux_citas_codigo_consulta_hash;
