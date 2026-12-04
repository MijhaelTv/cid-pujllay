-- Compatibilidad con instalaciones anteriores: el permiso se considera recibido al guardarse.
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS verificado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS verificado_en TIMESTAMPTZ;
UPDATE permisos_director SET verificado = TRUE, verificado_en = COALESCE(verificado_en, firmado_en, now()) WHERE verificado = FALSE;
