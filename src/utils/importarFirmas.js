// Importación administrativa fuera de la web. No recibe ni conserva DNI.
const { normalizar }=require('./decolecta');
const { plantilla }=require('./verificarFirma');
function error(codigo){const e=new Error(codigo);e.codigoImportacion=codigo;return e;}
function validarLote(datos){
 if(!datos||datos.version!==1||!Array.isArray(datos.referencias)||datos.referencias.length<1||datos.referencias.length>100)
  throw error('FORMATO_LOTE');
 const vistos=new Set();
 return datos.referencias.map((r,i)=>{
  if(!r||typeof r!=='object'||Object.keys(r).some(k=>!['nombre','firma'].includes(k))||typeof r.nombre!=='string')
   throw error('REGISTRO_INVALIDO_'+(i+1));
  const nombre=r.nombre.trim().replace(/\s+/g,' '),nombreNormalizado=normalizar(nombre);
  if(!nombre||nombre.length>100||!/\p{L}/u.test(nombre)||vistos.has(nombreNormalizado))
   throw error('NOMBRE_INVALIDO_O_DUPLICADO_'+(i+1));
  vistos.add(nombreNormalizado);
  try{plantilla(r.firma);}catch(e){throw error('FIRMA_INVALIDA_'+(i+1));}
  return {nombre,nombreNormalizado,firma:r.firma};
 });
}
async function importarLote(cliente,datos){
 // Se validan todas las muestras antes de ejecutar cambios.
 const lote=validarLote(datos);
 const resultado=[];
 await cliente.query('BEGIN');
 try{
  // Serializamos importaciones simultáneas, sin imponer unicidad global a homónimos.
  await cliente.query('LOCK TABLE firmas_referencia IN SHARE ROW EXCLUSIVE MODE');
  for(const [i,r] of lote.entries()){
   const {rows}=await cliente.query('SELECT id,firma FROM firmas_referencia WHERE nombre_normalizado=$1 ORDER BY id LIMIT 2',[r.nombreNormalizado]);
   if(rows.length===1 && rows[0].firma===r.firma){
    resultado.push({muestra:i+1,id:rows[0].id,estado:'ya registrada'});continue;
   }
   if(rows.length)throw error('REFERENCIA_PREVIA_DISTINTA_O_AMBIGUA_'+(i+1));
   const insert=await cliente.query('INSERT INTO firmas_referencia(nombre,nombre_normalizado,firma) VALUES($1,$2,$3) RETURNING id',[r.nombre,r.nombreNormalizado,r.firma]);
   resultado.push({muestra:i+1,id:insert.rows[0].id,estado:'registrada'});
  }
  await cliente.query('COMMIT');
  return resultado;
 }catch(e){
  await cliente.query('ROLLBACK');
  throw e;
 }
}
module.exports={validarLote,importarLote};
