const pool = require('../config/db');

// Modelo: solo habla con la base de datos
async function horaDeLaBase() {
  const { rows } = await pool.query('SELECT now() AS hora');
  return rows[0].hora;
}

module.exports = { horaDeLaBase };
