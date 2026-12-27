// Solo uso local por administrador técnico: no imprime imágenes, DNI ni credenciales.
const pool=require('../src/config/db');
(async()=>{
  try{
    if(!process.env.DATABASE_URL)throw Error('DATABASE_URL_FALTANTE');
    const {rows}=await pool.query(`SELECT r.id,r.nombre,count(m.id)::integer as muestras_canvas
      FROM firmas_referencia r LEFT JOIN firmas_referencia_muestras m ON m.referencia_id=r.id
      GROUP BY r.id,r.nombre ORDER BY r.id`);
    console.table(rows);
  }catch(e){console.error('No se pudieron consultar las referencias:',e.code||'ERROR');process.exitCode=1;}
  finally{await pool.end();}
})();
