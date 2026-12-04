-- Reemplaza las tablas de las versiones 1 y 2 (se borran sus datos de prueba)
DROP VIEW IF EXISTS v_asistencia_fotos;
DROP TABLE IF EXISTS
  asistentes, permisos_apoderado, permisos_director, formularios_docente, sesiones,
  asistencia_profesores, asistencia_estudiantes, formularios_profesor,
  autorizaciones_imagen, estudiante_apoderado, profesores, apoderados, estudiantes
CASCADE;
DROP TYPE IF EXISTS estado_autorizacion;
