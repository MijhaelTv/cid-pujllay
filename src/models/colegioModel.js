const pool=require('../config/db');
const {HOY_LIMA}=require('../config/fechas');
const listar=async()=>(await pool.query(`
 SELECT c.id,c.nombre,c.codigo_local,c.director_nombre,
 COUNT(DISTINCT g.id)::int AS grados,
 GREATEST(MAX(e.id),0)::bigint AS ultimo_estudiante,
 MAX(f.enviado_en) AS ultima_ficha,
 MAX(a.creado_en) AS ultimo_asistente
 FROM colegios c
 LEFT JOIN grados_colegio g ON g.colegio_id=c.id
 LEFT JOIN estudiantes_colegio e ON e.grado_colegio_id=g.id
 LEFT JOIN formularios_docente f ON f.grado_colegio_id=g.id
 LEFT JOIN asistentes a ON a.cita_id=f.cita_id
 GROUP BY c.id
 ORDER BY GREATEST(COALESCE(MAX(a.creado_en),'epoch'::timestamptz), COALESCE(MAX(f.enviado_en),'epoch'::timestamptz)) DESC,
 MAX(e.id) DESC NULLS LAST, c.nombre ASC
 `)).rows;
const grados=async(id)=>(await pool.query(`SELECT g.id,g.grado,g.seccion,COUNT(DISTINCT e.id)::int AS estudiantes,COUNT(DISTINCT ci.id) FILTER (WHERE ci.estado='aprobada' AND ci.fecha>=${HOY_LIMA})::int AS citas_proximas FROM grados_colegio g LEFT JOIN estudiantes_colegio e ON e.grado_colegio_id=g.id LEFT JOIN formularios_docente f ON f.grado_colegio_id=g.id LEFT JOIN citas ci ON ci.id=f.cita_id WHERE g.colegio_id=$1 GROUP BY g.id ORDER BY g.grado,g.seccion`,[id])).rows;
const estudiantes=async(id)=>(await pool.query('SELECT id,nombre,anio FROM estudiantes_colegio WHERE grado_colegio_id=$1 ORDER BY nombre',[id])).rows;
const citas=async(id)=>(await pool.query(`SELECT c.id,to_char(c.fecha,'YYYY-MM-DD') AS fecha,c.estado,to_char(c.hora_inicio,'HH24:MI') AS hora FROM citas c JOIN formularios_docente f ON f.cita_id=c.id WHERE f.grado_colegio_id=$1 ORDER BY c.fecha DESC LIMIT 100`,[id])).rows;
module.exports={listar,grados,estudiantes,citas};
