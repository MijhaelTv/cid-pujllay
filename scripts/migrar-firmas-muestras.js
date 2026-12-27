const fs=require('node:fs'),path=require('node:path');
const pool=require('../src/config/db');
(async()=>{
  try{
    await pool.query(fs.readFileSync(path.join(__dirname,'../db/migracion_firmas_muestras.sql'),'utf8'));
    console.log('Migración de muestras completada. Referencias y permisos anteriores conservados.');
  }catch(e){console.error('No se pudo aplicar la migración:',e.code||'ERROR');process.exitCode=1;}
  finally{await pool.end();}
})();
