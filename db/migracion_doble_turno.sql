-- Una cita puede ocupar uno o varios turnos, sin duplicar permisos.
CREATE TABLE IF NOT EXISTS citas_turnos (
  cita_id INTEGER NOT NULL REFERENCES citas(id) ON DELETE CASCADE,
  turno_id INTEGER NOT NULL REFERENCES turnos(id),
  PRIMARY KEY (cita_id, turno_id)
);
INSERT INTO citas_turnos(cita_id,turno_id)
SELECT id,turno_id FROM citas WHERE turno_id IS NOT NULL
ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS ix_citas_turnos_turno ON citas_turnos(turno_id);
