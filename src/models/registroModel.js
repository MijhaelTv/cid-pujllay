const pool = require('../config/db');

// ----- Formulario del docente -----
async function obtenerFormulario(citaId) {
  const { rows } = await pool.query(
    `SELECT f.institucion, f.grado, f.seccion, f.cantidad_estudiantes, f.docentes, f.colegio_id, c.codigo_local
     FROM formularios_docente f LEFT JOIN colegios c ON c.id=f.colegio_id WHERE f.cita_id = $1`, [citaId]);
  return rows[0] || null;
}

const normalizarColegio = (nombre) => nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-PE').replace(/[^a-z0-9]/g, '');

async function listarColegios(busqueda = '') {
  const texto = normalizarColegio(busqueda);
  if (!texto) {
    return (await pool.query(`SELECT id, nombre, codigo_local, distrito FROM colegios WHERE codigo_local IS NOT NULL ORDER BY nombre, codigo_local LIMIT 40`)).rows;
  }
  if (texto.length < 2) return [];
  const { rows } = await pool.query(`SELECT id, nombre, codigo_local, distrito FROM colegios
    WHERE codigo_local IS NOT NULL AND (regexp_replace(lower(translate(nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '[^a-z0-9]', '', 'g') LIKE $1 OR codigo_local LIKE $2)
    ORDER BY nombre, codigo_local LIMIT 30`, [`%${texto}%`, `%${busqueda.trim()}%`]);
  return rows;
}

async function guardarFormulario(citaId, d) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    let colegio;
    if (!d.colegio_id) throw new Error('Selecciona un colegio de la lista oficial UGEL');
    const r = await cliente.query('SELECT id, nombre, codigo_local FROM colegios WHERE id=$1 AND codigo_local IS NOT NULL', [d.colegio_id]);
    colegio = r.rows[0];
    if (!colegio) throw new Error('El colegio seleccionado no pertenece al catálogo UGEL');
    const g = await cliente.query(`INSERT INTO grados_colegio(colegio_id,grado,seccion)
      VALUES($1,$2,$3) ON CONFLICT(colegio_id,grado,seccion)
      DO UPDATE SET grado=EXCLUDED.grado RETURNING id`, [colegio.id,d.grado,d.seccion]);
    await cliente.query(`INSERT INTO formularios_docente
      (cita_id,institucion,grado,seccion,cantidad_estudiantes,docentes,colegio_id,grado_colegio_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(cita_id) DO UPDATE SET institucion=EXCLUDED.institucion,
      grado=EXCLUDED.grado,seccion=EXCLUDED.seccion,cantidad_estudiantes=EXCLUDED.cantidad_estudiantes,
      docentes=EXCLUDED.docentes,colegio_id=EXCLUDED.colegio_id,grado_colegio_id=EXCLUDED.grado_colegio_id,
      enviado_en=now()`, [citaId,colegio.nombre,d.grado,d.seccion,d.cantidad,d.docentes,colegio.id,g.rows[0].id]);
    await cliente.query(`UPDATE citas SET institucion=$2 WHERE id=$1`,[citaId,colegio.nombre]);
    // Elimina grados vacíos que ya no están referenciados tras una corrección.
    await cliente.query(`DELETE FROM grados_colegio g WHERE NOT EXISTS
      (SELECT 1 FROM formularios_docente f WHERE f.grado_colegio_id=g.id)
      AND NOT EXISTS (SELECT 1 FROM estudiantes_colegio e WHERE e.grado_colegio_id=g.id)`);
    // Reconcilia los permisos que pudieron llegar antes del formulario docente.
    await cliente.query(`INSERT INTO estudiantes_colegio(grado_colegio_id,nombre,anio)
      SELECT $1, estudiante_nombre, EXTRACT(YEAR FROM c.fecha)::integer
      FROM permisos_apoderado p JOIN citas c ON c.id=p.cita_id WHERE p.cita_id=$2
      ON CONFLICT DO NOTHING`,[g.rows[0].id,citaId]);
    await cliente.query('COMMIT');
  } catch(e) { await cliente.query('ROLLBACK'); throw e; }
  finally { cliente.release(); }
}

// Relación oficial: incluye tanto AUTORIZO como NO AUTORIZO, sin inferir consentimientos.
async function listarPermisosParaDirector(citaId) {
  const { rows } = await pool.query(`
    SELECT DISTINCT ON (lower(trim(p.estudiante_nombre)), coalesce(p.estudiante_dni, ''))
      p.estudiante_nombre AS nombre, p.estudiante_dni AS dni,
      p.apoderado_nombre AS apoderado, p.autoriza
    FROM permisos_apoderado p
    WHERE p.cita_id=$1
    ORDER BY lower(trim(p.estudiante_nombre)), coalesce(p.estudiante_dni, ''), p.firmado_en DESC, p.id DESC`, [citaId]);
  return rows;
}

// ----- Permiso del director -----
async function guardarDirector(citaId, nombre, dni, original = {}, rostro) {
  await pool.query(
    `INSERT INTO permisos_director (cita_id,director_nombre,director_dni,verificado,verificado_en,original_archivo,original_tipo,rostro_referencia_id,rostro_similitud,rostro_umbral,rostro_modelo,rostro_parpadeos,rostro_verificado_en)
     VALUES ($1,$2,$3,TRUE,now(),$4,$5,$6,$7,$8,$9,$10,now())
     ON CONFLICT (cita_id) DO UPDATE SET director_nombre=EXCLUDED.director_nombre,director_dni=EXCLUDED.director_dni,firma=NULL,firmado_en=now(),verificado=TRUE,verificado_en=now(),original_archivo=EXCLUDED.original_archivo,original_tipo=EXCLUDED.original_tipo,rostro_referencia_id=EXCLUDED.rostro_referencia_id,rostro_similitud=EXCLUDED.rostro_similitud,rostro_umbral=EXCLUDED.rostro_umbral,rostro_modelo=EXCLUDED.rostro_modelo,rostro_parpadeos=EXCLUDED.rostro_parpadeos,rostro_verificado_en=now()`,
    [citaId,nombre,dni,original.bytes||null,original.tipo||null,rostro.id,rostro.similitud,rostro.umbral,rostro.modelo,rostro.parpadeos]
  );
  await pool.query(`UPDATE colegios SET director_nombre=$2 WHERE id=(SELECT colegio_id FROM formularios_docente WHERE cita_id=$1)`,[citaId,nombre]);
}

async function obtenerDirector(citaId) {
  const { rows } = await pool.query(
    'SELECT director_nombre, director_dni, firma, firmado_en, rostro_referencia_id, rostro_similitud, rostro_umbral, rostro_modelo, rostro_parpadeos, rostro_verificado_en, (original_archivo IS NOT NULL) AS tiene_original FROM permisos_director WHERE cita_id = $1', [citaId]);
  return rows[0] || null;
}

// ----- Permiso del apoderado -----
// Guarda el permiso y lo enlaza con la lista: si el estudiante ya estaba en la lista
// (agregado a mano), recibe su punto verde; si no, se agrega solo.
async function crearPermisoApoderado({ citaId, estudiante, apoderado, dniApoderado, dniEstudiante, domicilio, parentesco, autoriza, original = {}, rostro }) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const { rows } = await cliente.query(
      `INSERT INTO permisos_apoderado (cita_id,estudiante_nombre,apoderado_nombre,apoderado_dni,estudiante_dni,apoderado_domicilio,parentesco,autoriza,original_archivo,original_tipo,rostro_referencia_id, rostro_similitud, rostro_umbral, rostro_modelo, rostro_parpadeos, rostro_verificado_en)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now()) RETURNING id`,
      [citaId,estudiante,apoderado,dniApoderado,dniEstudiante,domicilio,parentesco,autoriza,original.bytes||null,original.tipo||null,rostro.id,rostro.similitud,rostro.umbral,rostro.modelo,rostro.parpadeos]
    );
    const permisoId = rows[0].id;
    const enlazado = await cliente.query(
      `UPDATE asistentes SET permiso_id = $1
       WHERE cita_id = $2 AND lower(nombre) = lower($3) AND permiso_id IS NULL`,
      [permisoId, citaId, estudiante]
    );
    if (enlazado.rowCount === 0) {
      await cliente.query(
        'INSERT INTO asistentes (cita_id, nombre, permiso_id) VALUES ($1, $2, $3)',
        [citaId, estudiante, permisoId]
      );
    }
    await cliente.query(`INSERT INTO estudiantes_colegio(grado_colegio_id,nombre,anio)
      SELECT f.grado_colegio_id, $2, EXTRACT(YEAR FROM c.fecha)::integer
      FROM formularios_docente f JOIN citas c ON c.id=f.cita_id
      WHERE f.cita_id=$1 AND f.grado_colegio_id IS NOT NULL
      ON CONFLICT DO NOTHING`,[citaId,estudiante]);
    await cliente.query('COMMIT');
    return permisoId;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

async function obtenerPermisoApoderado(citaId, permisoId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.estudiante_nombre, p.apoderado_nombre, p.apoderado_dni, p.estudiante_dni, p.apoderado_domicilio, p.parentesco, p.autoriza, p.firma, p.firmado_en, p.firma_referencia_id, p.firma_similitud, p.firma_umbral, p.firma_algoritmo, p.firma_cotejada_en, p.firma_muestra_id, p.firma_muestra_origen, p.firma_muestras_evaluadas, p.rostro_referencia_id, p.rostro_similitud, p.rostro_umbral, p.rostro_modelo, p.rostro_parpadeos, p.rostro_verificado_en, (p.original_archivo IS NOT NULL) AS tiene_original,
            to_char(c.fecha, 'YYYY-MM-DD') AS fecha,
            COALESCE(f.institucion, c.institucion) AS institucion
     FROM permisos_apoderado p
     JOIN citas c ON c.id = p.cita_id
     LEFT JOIN formularios_docente f ON f.cita_id = c.id
     WHERE p.cita_id = $1 AND p.id = $2`,
    [citaId, permisoId]
  );
  return rows[0] || null;
}

// ----- Lista de participantes -----
// Si ya existe un permiso con ese nombre, se enlaza solo.
async function agregarAsistente(citaId, nombre) {
  const { rows } = await pool.query(
    `INSERT INTO asistentes (cita_id, nombre, permiso_id, agregado_manual)
     VALUES ($1, $2,
             (SELECT id FROM permisos_apoderado
              WHERE cita_id = $1 AND lower(estudiante_nombre) = lower($2)),
             TRUE)
     RETURNING id, nombre, permiso_id, agregado_manual`,
    [citaId, nombre]
  );
  return rows[0];
}

// Cambiar el nombre no rompe el vinculo con el permiso (va por identificador)
async function renombrarAsistente(citaId, asistenteId, nombre) {
  const { rows } = await pool.query(
    `UPDATE asistentes SET nombre = $3 WHERE id = $2 AND cita_id = $1
     RETURNING id, nombre, permiso_id, agregado_manual`,
    [citaId, asistenteId, nombre]
  );
  return rows[0] || null;
}

async function eliminarAsistente(citaId, asistenteId) {
  const { rowCount } = await pool.query(
    'DELETE FROM asistentes WHERE id = $1 AND cita_id = $2', [asistenteId, citaId]);
  return rowCount > 0;
}

async function obtenerOriginal(citaId, permisoId = null) {
  const r = permisoId === null
    ? await pool.query('SELECT original_archivo, original_tipo FROM permisos_director WHERE cita_id=$1',[citaId])
    : await pool.query('SELECT original_archivo, original_tipo FROM permisos_apoderado WHERE cita_id=$1 AND id=$2',[citaId,permisoId]);
  return r.rows[0] || null;
}
module.exports = { obtenerOriginal,
  obtenerFormulario, guardarFormulario, listarColegios, guardarDirector, obtenerDirector, listarPermisosParaDirector,
  crearPermisoApoderado, obtenerPermisoApoderado,
  agregarAsistente, renombrarAsistente, eliminarAsistente
};
