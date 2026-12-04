require('dotenv').config();
const { Pool } = require('pg');

// La conexión se lee de la variable de entorno DATABASE_URL.
// En tu PC viene del archivo .env; en Render, de sus variables de entorno.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = pool;
