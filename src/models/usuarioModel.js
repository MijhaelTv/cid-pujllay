const pool = require('../config/db');

async function buscarPorCorreo(correo) {
  const { rows } = await pool.query(
    'SELECT id, nombre, correo, password_hash, rol FROM usuarios WHERE correo = $1',
    [correo]
  );
  return rows[0] || null;
}

async function crear({ nombre, correo, passwordHash, rol }) {
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nombre, correo, password_hash, rol)
     VALUES ($1, $2, $3, $4)
     RETURNING id, nombre, correo, rol`,
    [nombre, correo, passwordHash, rol]
  );
  return rows[0];
}

module.exports = { buscarPorCorreo, crear };
