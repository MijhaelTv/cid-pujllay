const pool = require('../config/db');

const CAMPOS = `id, nombre, to_char(hora_inicio, 'HH24:MI') AS hora_inicio,
                to_char(hora_fin, 'HH24:MI') AS hora_fin, cupo, activo`;

async function listar() {
  const { rows } = await pool.query(`SELECT ${CAMPOS} FROM turnos ORDER BY hora_inicio, id`);
  return rows;
}

async function crear({ nombre, horaInicio, horaFin, cupo }) {
  const { rows } = await pool.query(
    `INSERT INTO turnos (nombre, hora_inicio, hora_fin, cupo) VALUES ($1, $2, $3, $4) RETURNING ${CAMPOS}`,
    [nombre, horaInicio, horaFin, cupo]
  );
  return rows[0];
}

async function actualizar(id, { nombre, horaInicio, horaFin, cupo, activo }) {
  const { rows } = await pool.query(
    `UPDATE turnos SET nombre = $2, hora_inicio = $3, hora_fin = $4, cupo = $5, activo = $6
     WHERE id = $1 RETURNING ${CAMPOS}`,
    [id, nombre, horaInicio, horaFin, cupo, activo]
  );
  return rows[0] || null;
}

async function eliminar(id) {
  const { rowCount } = await pool.query('DELETE FROM turnos WHERE id = $1', [id]);
  return rowCount > 0;
}

module.exports = { listar, crear, actualizar, eliminar };
