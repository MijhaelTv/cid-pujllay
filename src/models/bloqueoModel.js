const pool = require('../config/db');

async function listar() {
  const { rows } = await pool.query(
    `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, motivo FROM dias_bloqueados ORDER BY fecha`
  );
  return rows;
}

async function crear(fecha, motivo) {
  await pool.query(
    `INSERT INTO dias_bloqueados (fecha, motivo) VALUES ($1, $2)
     ON CONFLICT (fecha) DO UPDATE SET motivo = EXCLUDED.motivo`,
    [fecha, motivo]
  );
}

async function eliminar(fecha) {
  const { rowCount } = await pool.query('DELETE FROM dias_bloqueados WHERE fecha = $1', [fecha]);
  return rowCount > 0;
}

module.exports = { listar, crear, eliminar };
