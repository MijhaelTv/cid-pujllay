const pool = require('../config/db');
// La API pública solo realiza la búsqueda interna después del cotejo de identidad.
// No hay endpoints para listar, registrar, probar ni eliminar las referencias.
async function buscarPorNombres(nombres){
  const {rows}=await pool.query('SELECT id,nombre,firma FROM firmas_referencia WHERE nombre_normalizado=ANY($1::text[]) ORDER BY id LIMIT 2',[nombres]);
  return rows;
}
module.exports={buscarPorNombres};
