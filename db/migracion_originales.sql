BEGIN;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS original_archivo BYTEA;
ALTER TABLE permisos_apoderado ADD COLUMN IF NOT EXISTS original_tipo TEXT;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS original_archivo BYTEA;
ALTER TABLE permisos_director ADD COLUMN IF NOT EXISTS original_tipo TEXT;
-- Reconecta permisos históricos NO AUTORIZO sin convertirlos en consentimiento.
UPDATE asistentes a SET permiso_id=p.id FROM permisos_apoderado p
 WHERE a.cita_id=p.cita_id AND lower(a.nombre)=lower(p.estudiante_nombre)
 AND a.permiso_id IS NULL;
COMMIT;
