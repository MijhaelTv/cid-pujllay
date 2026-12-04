// Crea las tablas ejecutando db/schema.sql en la base indicada por DATABASE_URL
const fs = require('fs');
const path = require('path');
const pool = require('../src/config/db');

(async () => {
  try {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    await pool.query(sql);
    // Catálogo oficial UGEL, idempotente en instalaciones nuevas.
    const datos = require('../db/catalogo_ugel.json');
    const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
    for (const d of datos) {
      const clave = 'ugel_' + d.codigo_local + '_' + normalizar(d.nombre);
      await pool.query(`INSERT INTO colegios(nombre,nombre_normalizado,codigo_local,codigo_modular,distrito) VALUES($1,$2,$3,$4,$5) ON CONFLICT(nombre_normalizado) DO UPDATE SET codigo_local=EXCLUDED.codigo_local,codigo_modular=EXCLUDED.codigo_modular,distrito=EXCLUDED.distrito`, [d.nombre,clave,d.codigo_local,d.codigo_modular,d.distrito]);
    }
    console.log('Tablas y catálogo UGEL cargados:', datos.length);
  } catch (error) {
    console.error('Error al crear las tablas:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
