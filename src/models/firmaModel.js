const pool = require('../config/db');
// Solo se consulta después del cotejo de identidad. Limitamos a dos identidades
// para detectar ambigüedades; cada identidad puede tener hasta tres muestras nuevas.
async function buscarPorNombres(nombres){
  const multiples=String(process.env.FIRMA_MULTIMUESTRA||'no').trim().toLowerCase();
  if(!['si','no'].includes(multiples)){const e=Error('Configuración inválida');e.code='FIRMA_MULTIMUESTRA_INVALIDA';throw e;}
  if(multiples==='no'){
    const {rows}=await pool.query('SELECT id,nombre,firma FROM firmas_referencia WHERE nombre_normalizado=ANY($1::text[]) ORDER BY id LIMIT 2',[nombres]);
    return rows;
  }
  const {rows}=await pool.query(
    `SELECT r.id,r.nombre,r.firma,
      COALESCE((SELECT json_agg(json_build_object('id',m.id,'origen',m.origen,'firma',m.firma) ORDER BY m.numero)
      FROM firmas_referencia_muestras m WHERE m.referencia_id=r.id),'[]'::json) AS muestras
      FROM firmas_referencia r WHERE r.nombre_normalizado=ANY($1::text[]) ORDER BY r.id LIMIT 2`,[nombres]);
  return rows;
}
module.exports={buscarPorNombres};
