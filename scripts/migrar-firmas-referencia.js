const fs = require('node:fs');
const path = require('node:path');
const pool = require('../src/config/db');
(async()=>{
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,'../db/migracion_firmas_referencia.sql'),'utf8'));
    console.log('Migración de firmas de referencia completada. Los permisos existentes se conservaron.');
  } catch(e) {
    console.error('No se pudo aplicar la migración:',e.code||'ERROR');
    process.exitCode=1;
  } finally { await pool.end(); }
})();
