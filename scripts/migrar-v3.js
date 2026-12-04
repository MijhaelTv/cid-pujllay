// Pasa la base a la version 3 (se ejecuta UNA sola vez).
// ATENCION: borra las tablas de prueba anteriores (sesiones, permisos, estudiantes...).
// Se conservan los niveles y los usuarios.
// Uso: npm run db:migrar -- --confirmar
const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');

(async () => {
  try {
    const { rows } = await pool.query("SELECT to_regclass('public.citas') AS tabla");
    if (rows[0].tabla) {
      console.log('La base de datos ya está en la versión 3. No se hizo ningún cambio.');
      return;
    }
    if (!process.argv.includes('--confirmar')) {
      console.log('Este comando BORRA las tablas de prueba anteriores (sesiones, permisos, estudiantes...).');
      console.log('Si estás segura, ejecuta:  npm run db:migrar -- --confirmar');
      return;
    }
    const leer = (nombre) => fs.readFileSync(path.join(__dirname, '..', 'db', nombre), 'utf8');
    await pool.query(leer('migracion_v3.sql'));
    await pool.query(leer('schema.sql'));
    console.log('Migración lista: tablas de la versión 3 creadas.');
  } catch (error) {
    console.error('Error en la migración:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
