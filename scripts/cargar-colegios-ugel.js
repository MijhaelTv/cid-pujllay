// Importa el catálogo de colegios UGEL sin eliminar colegios ni datos históricos.
const pool = require('../src/config/db');
const datos = require('../db/catalogo_ugel.json');
const normalizar = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
(async()=>{const c=await pool.connect();try{await c.query('BEGIN');for(const d of datos){
  // Prefijo reservado: evita colisiones con los colegios anteriores.
  const clave='ugel_'+d.codigo_local+'_'+normalizar(d.nombre);
  await c.query(`INSERT INTO colegios(nombre,nombre_normalizado,codigo_local,codigo_modular,distrito) VALUES($1,$2,$3,$4,$5) ON CONFLICT(nombre_normalizado) DO UPDATE SET codigo_local=EXCLUDED.codigo_local,codigo_modular=EXCLUDED.codigo_modular,distrito=EXCLUDED.distrito`,[d.nombre,clave,d.codigo_local,d.codigo_modular,d.distrito]);
}await c.query('COMMIT');console.log('Catálogo UGEL cargado:',datos.length);}
catch(e){await c.query('ROLLBACK');console.error(e);process.exitCode=1;}finally{c.release();await pool.end();}})();
