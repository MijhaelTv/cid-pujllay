const crypto = require('crypto');
const pool = require('../config/db');
const { HOY_LIMA } = require('../config/fechas');
const { ErrorNegocio } = require('../config/errores');

const generarCodigo = () => crypto.randomBytes(9).toString('hex').toUpperCase();
const hashCodigo = (codigo) => crypto.createHash('sha256').update(codigo).digest('hex');
const generarToken = () => crypto.randomBytes(24).toString('hex'); // 48 caracteres, imposible de adivinar
const COLUMNA_TOKEN = { docente: 'token_docente', permiso: 'token_permiso', director: 'token_director' };

const HORAS = `to_char(c.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(c.hora_fin, 'HH24:MI') AS hora_fin`;

const CAMPOS_LISTA = `c.id, to_char(c.fecha, 'YYYY-MM-DD') AS fecha, ${HORAS},
  c.estado, c.origen, c.docente_nombre, c.docente_celular,
  COALESCE(f.institucion, c.institucion) AS institucion,
  f.grado, f.seccion, f.cantidad_estudiantes AS declarados,
  n.nombre AS nivel, n.requiere_autorizacion,
  (SELECT count(*) FROM asistentes a WHERE a.cita_id = c.id)::int AS en_lista,
  (SELECT count(*) FROM permisos_apoderado p WHERE p.cita_id=c.id)::int AS con_permiso,
  (SELECT count(*) FROM permisos_apoderado p WHERE p.cita_id=c.id AND p.autoriza IS TRUE)::int AS autorizados,
  (SELECT count(*) FROM permisos_apoderado p WHERE p.cita_id=c.id AND p.autoriza IS FALSE)::int AS no_autorizados,
  pd.director_nombre, (pd.cita_id IS NOT NULL) AS director_verificado, f.docentes AS profesor_responsable`;

const ORIGEN_LISTA = `FROM citas c
  JOIN niveles n ON n.id = c.nivel_id
  LEFT JOIN formularios_docente f ON f.cita_id = c.id
  LEFT JOIN permisos_director pd ON pd.cita_id = c.id`;

// ---------- Disponibilidad ----------
async function diasDesdeHoy(fecha) {
  const { rows } = await pool.query(`SELECT ($1::date - ${HOY_LIMA}) AS dias`, [fecha]);
  return rows[0].dias;
}

async function disponibilidad(fecha) {
  const bloqueo = await pool.query('SELECT motivo FROM dias_bloqueados WHERE fecha = $1', [fecha]);
  if (bloqueo.rowCount > 0) {
    return { disponible: false, motivo: bloqueo.rows[0].motivo || 'Ese día no se reciben visitas', turnos: [] };
  }
  const { rows } = await pool.query(
    `SELECT t.id, t.nombre, to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio,
            to_char(t.hora_fin, 'HH24:MI') AS hora_fin, t.cupo,
            t.cupo - (SELECT count(*) FROM citas c
                      WHERE c.fecha = $1 AND (EXISTS (SELECT 1 FROM citas_turnos ct WHERE ct.cita_id = c.id AND ct.turno_id = t.id) OR (c.turno_id = t.id AND NOT EXISTS (SELECT 1 FROM citas_turnos ct0 WHERE ct0.cita_id = c.id)))
                        AND c.estado IN ('solicitada', 'aprobada'))::int AS libres
     FROM turnos t WHERE t.activo ORDER BY t.hora_inicio`,
    [fecha]
  );
  return { disponible: true, turnos: rows };
}

// Bloquea el turno mientras se cuenta y se inserta, para que dos reservas
// al mismo tiempo no pasen del cupo.
async function reservarTurno(cliente, turnoId, fecha, ignorarCitaId = null) {
  const t = await cliente.query(
    `SELECT id, cupo, activo, hora_inicio, hora_fin FROM turnos WHERE id = $1 FOR UPDATE`, [turnoId]);
  if (t.rowCount === 0 || !t.rows[0].activo) throw new ErrorNegocio('El turno elegido no está disponible');

  const bloqueo = await cliente.query('SELECT motivo FROM dias_bloqueados WHERE fecha = $1', [fecha]);
  if (bloqueo.rowCount > 0) throw new ErrorNegocio('Ese día no se reciben visitas');

  const { rows } = await cliente.query(
    `SELECT count(*)::int AS ocupados FROM citas
     WHERE fecha = $2 AND estado IN ('solicitada', 'aprobada') AND (EXISTS (SELECT 1 FROM citas_turnos ct WHERE ct.cita_id = citas.id AND ct.turno_id = $1) OR (turno_id = $1 AND NOT EXISTS (SELECT 1 FROM citas_turnos ct0 WHERE ct0.cita_id = citas.id)))
       AND ($3::int IS NULL OR id <> $3)`,
    [turnoId, fecha, ignorarCitaId]
  );
  if (rows[0].ocupados >= t.rows[0].cupo) throw new ErrorNegocio('Ese turno ya no tiene cupo', 409);
  return t.rows[0];
}

// ---------- Crear ----------
// Reserva hecha por el docente (queda "solicitada") o cita creada por la encargada (queda "aprobada")
async function crear({ fecha, turnoId, turnoIds, horaInicio, horaFin, nivelId, docenteNombre, docenteCelular, institucion, origen }) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    let inicio = horaInicio || null;
    let fin = horaFin || null;
    const ids = turnoIds && turnoIds.length ? [...new Set(turnoIds.map(Number))].sort((a,b)=>a-b) : (turnoId ? [Number(turnoId)] : []);
    if (ids.length) {
      // Bloqueo ordenado para evitar carreras y bloqueos mutuos entre reservas.
      const horarios = [];
      for (const id of ids) horarios.push(await reservarTurno(cliente, id, fecha));
      horarios.sort((a,b)=>String(a.hora_inicio).localeCompare(String(b.hora_inicio)));
      for (let i=1;i<horarios.length;i++) {
        if (String(horarios[i].hora_inicio) < String(horarios[i-1].hora_fin))
          throw new ErrorNegocio('Los turnos seleccionados se superponen');
      }
      inicio = horarios[0].hora_inicio;
      fin = horarios[horarios.length-1].hora_fin;
    }
    const codigo = generarCodigo();
    const { rows } = await cliente.query(
      `INSERT INTO citas (fecha, turno_id, hora_inicio, hora_fin, nivel_id, estado, origen,
                          institucion, docente_nombre, docente_celular,
                          token_docente, token_permiso, token_director, codigo_consulta_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id, token_docente`,
      [fecha, ids[0] || null, inicio, fin, nivelId,
       origen === 'encargada' ? 'aprobada' : 'solicitada', origen,
       institucion || null, docenteNombre || null, docenteCelular || null,
       generarToken(), generarToken(), generarToken(), hashCodigo(codigo)]
    );
    for (const id of ids) await cliente.query('INSERT INTO citas_turnos(cita_id,turno_id) VALUES ($1,$2)', [rows[0].id,id]);
    await cliente.query('COMMIT');
    return { ...rows[0], codigo_consulta: codigo };
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

// ---------- Consultas ----------
async function listar({ desde, hasta, fecha, estado } = {}) {
  const condiciones = [];
  const valores = [];
  const agregar = (sql, valor) => { valores.push(valor); condiciones.push(sql.replace('?', '$' + valores.length)); };
  if (fecha) agregar('c.fecha = ?', fecha);
  if (desde) agregar('c.fecha >= ?', desde);
  if (hasta) agregar('c.fecha <= ?', hasta);
  if (estado) agregar('c.estado = ?', estado);
  const donde = condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : '';
  const { rows } = await pool.query(
    `SELECT ${CAMPOS_LISTA} ${ORIGEN_LISTA} ${donde}
     ORDER BY c.fecha, c.hora_inicio NULLS LAST, c.id LIMIT 300`,
    valores
  );
  return rows;
}

// Detalle completo de una cita para la pantalla de la encargada
async function obtener(id) {
  const { rows } = await pool.query(
    `SELECT ${CAMPOS_LISTA}, c.motivo, c.turno_id, c.token_docente, c.token_permiso, c.token_director
     ${ORIGEN_LISTA} WHERE c.id = $1`,
    [id]
  );
  if (rows.length === 0) return null;
  const cita = rows[0];
  cita.turno_ids = (await pool.query('SELECT turno_id FROM citas_turnos WHERE cita_id=$1 ORDER BY turno_id',[id])).rows.map(x=>x.turno_id);

  const docente = (await pool.query(
    `SELECT institucion, grado, seccion, cantidad_estudiantes, docentes
     FROM formularios_docente WHERE cita_id = $1`, [id])).rows[0] || null;

  const director = (await pool.query(
    'SELECT director_nombre, director_dni, firmado_en, TRUE AS verificado FROM permisos_director WHERE cita_id = $1', [id])).rows[0] || null;

  const asistentes = (await pool.query(
    `SELECT a.id, a.nombre, a.permiso_id, a.agregado_manual, p.autoriza
     FROM asistentes a LEFT JOIN permisos_apoderado p ON p.id=a.permiso_id AND p.cita_id=a.cita_id WHERE a.cita_id = $1 ORDER BY lower(a.nombre)`, [id])).rows;

  const permisos = (await pool.query(`SELECT id, estudiante_nombre, autoriza, (original_archivo IS NOT NULL) AS tiene_original FROM permisos_apoderado WHERE cita_id=$1 ORDER BY lower(estudiante_nombre)`,[id])).rows;
  return { cita, docente, director, asistentes, permisos };
}

// Busca la cita a la que pertenece un enlace publico.
// "vigente" = hasta el dia siguiente a la visita (con hora de Lima).
async function porToken(tipo, token) {
  const columna = COLUMNA_TOKEN[tipo];
  if (!columna) return null;
  const { rows } = await pool.query(
    `SELECT c.id, to_char(c.fecha, 'YYYY-MM-DD') AS fecha, ${HORAS}, c.estado, c.docente_nombre,
            COALESCE(f.institucion, c.institucion) AS institucion,
            n.nombre AS nivel, n.requiere_autorizacion,
            (c.fecha >= ${HOY_LIMA} - 1) AS vigente,
            c.token_docente, c.token_permiso, c.token_director
     FROM citas c
     JOIN niveles n ON n.id = c.nivel_id
     LEFT JOIN formularios_docente f ON f.cita_id = c.id
     WHERE c.${columna} = $1`,
    [token]
  );
  return rows[0] || null;
}

// ---------- Cambios de estado ----------
const TRANSICIONES = {
  solicitada: ['aprobada', 'rechazada', 'cancelada'],
  aprobada: ['cancelada'],
  rechazada: [],
  cancelada: []
};

// Si la cita se rechaza o se cancela, se borran los permisos y la lista recibidos
async function cambiarEstado(id, nuevo, motivo) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const actual = await cliente.query('SELECT estado FROM citas WHERE id = $1 FOR UPDATE', [id]);
    if (actual.rowCount === 0) { await cliente.query('ROLLBACK'); return null; }
    if (!TRANSICIONES[actual.rows[0].estado].includes(nuevo)) {
      throw new ErrorNegocio(`No se puede pasar de "${actual.rows[0].estado}" a "${nuevo}"`, 409);
    }
    await cliente.query(
      'UPDATE citas SET estado = $2, motivo = $3, decidida_en = now() WHERE id = $1',
      [id, nuevo, motivo || null]
    );
    if (nuevo === 'rechazada' || nuevo === 'cancelada') {
      await cliente.query('DELETE FROM asistentes WHERE cita_id = $1', [id]);
      await cliente.query('DELETE FROM permisos_apoderado WHERE cita_id = $1', [id]);
      await cliente.query('DELETE FROM permisos_director WHERE cita_id = $1', [id]);
    }
    await cliente.query('COMMIT');
    return { id, estado: nuevo };
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

// Cambia la fecha y el turno de una cita (reprogramar)
async function reprogramar(id, fecha, turnoIds = null) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const actual = await cliente.query('SELECT estado, turno_id FROM citas WHERE id=$1 FOR UPDATE', [id]);
    if (!actual.rowCount) { await cliente.query('ROLLBACK'); return null; }
    if (!['solicitada', 'aprobada'].includes(actual.rows[0].estado))
      throw new ErrorNegocio('Solo se pueden reprogramar citas pendientes o aprobadas',409);
    if (!turnoIds) {
      const r = await cliente.query('SELECT turno_id FROM citas_turnos WHERE cita_id=$1 ORDER BY turno_id', [id]);
      turnoIds = r.rows.length ? r.rows.map(x => x.turno_id) : [actual.rows[0].turno_id];
    }
    const ids = [...new Set(turnoIds.map(Number))].sort((a,b)=>a-b);
    if (!ids.length || ids.length > 2 || ids.some(x=>!Number.isInteger(x)||x<=0))
      throw new ErrorNegocio('Selecciona uno o dos turnos válidos');
    const horarios=[];
    for (const turnoId of ids) horarios.push(await reservarTurno(cliente,turnoId,fecha,id));
    horarios.sort((a,b)=>String(a.hora_inicio).localeCompare(String(b.hora_inicio)));
    for(let i=1;i<horarios.length;i++) if(String(horarios[i].hora_inicio)<String(horarios[i-1].hora_fin))
      throw new ErrorNegocio('Los turnos se superponen');
    await cliente.query('UPDATE citas SET fecha=$2,turno_id=$3,hora_inicio=$4,hora_fin=$5 WHERE id=$1',
      [id,fecha,horarios[0].id,horarios[0].hora_inicio,horarios[horarios.length-1].hora_fin]);
    await cliente.query('DELETE FROM citas_turnos WHERE cita_id=$1',[id]);
    for(const turnoId of ids) await cliente.query('INSERT INTO citas_turnos(cita_id,turno_id) VALUES ($1,$2)',[id,turnoId]);
    await cliente.query('COMMIT');
    return {id,turno_ids:ids};
  } catch(error) {await cliente.query('ROLLBACK');throw error;}
  finally {cliente.release();}
}

async function eliminar(id) {
  const { rowCount } = await pool.query('DELETE FROM citas WHERE id = $1', [id]);
  return rowCount > 0;
}

async function recuperarPorCodigo(codigo, celular) {
  const { rows } = await pool.query(
    `SELECT token_docente FROM citas WHERE codigo_consulta_hash = $1 AND docente_celular = $2 AND origen = 'docente' LIMIT 1`,
    [hashCodigo(codigo), celular]
  );
  return rows[0] || null;
}

module.exports = {
  recuperarPorCodigo,
  diasDesdeHoy, disponibilidad, crear, listar, obtener, porToken, cambiarEstado, reprogramar, eliminar
};
