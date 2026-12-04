const fs=require('fs'); const path=require('path'); const pool=require('../src/config/db');
(async()=>{try{await pool.query(fs.readFileSync(path.join(__dirname,'../db/migracion_originales.sql'),'utf8'));console.log('Migración de originales completada.');}catch(e){console.error('No se pudo migrar:',e.code||'ERROR');process.exitCode=1;}finally{await pool.end();}})();
