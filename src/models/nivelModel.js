const pool = require('../config/db');

async function listar() {
  const { rows } = await pool.query(
    'SELECT id, nombre, requiere_autorizacion FROM niveles ORDER BY id'
  );
  return rows;
}

async function obtener(id) {
  const { rows } = await pool.query(
    'SELECT id, nombre, requiere_autorizacion FROM niveles WHERE id = $1', [id]);
  return rows[0] || null;
}

module.exports = { listar, obtener };
