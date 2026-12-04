// Revisa registros vencidos. Por defecto NO borra nada; usar --apply tras validar respaldo y política de retención.
require('dotenv').config();
const pool=require('../src/config/db');
const {HOY_LIMA}=require('../src/config/fechas');
const aplicar=process.argv.includes('--apply');
(async()=>{const cliente=await pool.connect();try{
 await cliente.query('BEGIN');
 const r=await cliente.query(`SELECT id FROM citas WHERE fecha < ${HOY_LIMA} - 30 AND estado IN ('aprobada','rechazada','cancelada') FOR UPDATE`);
 console.log('Citas elegibles para depuración de permisos y listas:',r.rowCount);
 if(aplicar && r.rowCount){const ids=r.rows.map(x=>x.id);
  await cliente.query('DELETE FROM asistentes WHERE cita_id=ANY($1::int[])',[ids]);
  await cliente.query('DELETE FROM permisos_apoderado WHERE cita_id=ANY($1::int[])',[ids]);
  await cliente.query('DELETE FROM permisos_director WHERE cita_id=ANY($1::int[])',[ids]);
  console.log('Permisos y asistentes de citas vencidas depurados.');
 }
 if(aplicar) await cliente.query('COMMIT');else {await cliente.query('ROLLBACK');console.log('Simulación: sin cambios.');}
 }catch(e){await cliente.query('ROLLBACK');throw e;}finally{cliente.release();await pool.end();}})().catch(e=>{console.error(e);process.exitCode=1});
