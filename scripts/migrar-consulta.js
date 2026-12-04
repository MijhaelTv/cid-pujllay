require('dotenv').config();
const fs=require('fs');const path=require('path');const pool=require('../src/config/db');
(async()=>{try{await pool.query(fs.readFileSync(path.join(__dirname,'../db/migracion_consulta.sql'),'utf8'));console.log('Migración de consulta completada');}catch(e){console.error(e);process.exitCode=1;}finally{await pool.end();}})();
