// Administración local. No recibe DNI y nunca crea identidades.
const {createHash}=require('node:crypto');
const {normalizar}=require('./decolecta');
const {plantilla,decodificarPNG}=require('./verificarFirma');
const error=codigo=>Object.assign(new Error(codigo),{codigo});
function huella(firma){
  // Hash de píxeles decodificados + tamaño: detecta incluso cambios de compresión PNG.
  const {rgba,w,h}=decodificarPNG(firma);
  return createHash('sha256').update(w+'x'+h+':').update(rgba).digest('hex');
}
function validarMuestras(datos){
  if(!datos||datos.version!==1||datos.autorizadas!==true||
     Object.keys(datos).some(k=>!['version','autorizadas','referenciaId','nombre','muestras'].includes(k))||
     !Number.isInteger(datos.referenciaId)||datos.referenciaId<1||
     typeof datos.nombre!=='string'||datos.nombre.length>100||!normalizar(datos.nombre)||
     !Array.isArray(datos.muestras)||datos.muestras.length<1||datos.muestras.length>3)
    throw error('FORMATO_MUESTRAS_INVALIDO');
  const hashes=new Set();
  const muestras=datos.muestras.map((firma,i)=>{
    try{plantilla(firma);}catch{throw error('MUESTRA_INVALIDA_'+(i+1));}
    const hash=huella(firma);
    if(hashes.has(hash))throw error('MUESTRA_REPETIDA_'+(i+1));
    hashes.add(hash);return {firma,hash};
  });
  return {id:datos.referenciaId,nombre:normalizar(datos.nombre),muestras};
}
async function importarMuestras(cliente,datos){
  const lote=validarMuestras(datos);
  await cliente.query('BEGIN');
  try{
    // Todos los procesos de importación de muestras del mismo padre se serializan
    // con esta fila bloqueada. La tabla impone máximo tres por identidad.
    const {rows}=await cliente.query('SELECT id,nombre_normalizado,firma FROM firmas_referencia WHERE id=$1 FOR UPDATE',[lote.id]);
    if(rows.length!==1||rows[0].nombre_normalizado!==lote.nombre)
      throw error('ID_Y_NOMBRE_NO_COINCIDEN');
    const ids=await cliente.query('SELECT id FROM firmas_referencia WHERE nombre_normalizado=$1 LIMIT 2',[lote.nombre]);
    if(ids.rows.length!==1)throw error('NOMBRE_AMBIGUO');
    const existentes=(await cliente.query('SELECT id,numero,huella FROM firmas_referencia_muestras WHERE referencia_id=$1 ORDER BY numero',[lote.id])).rows;
    const originalHash=huella(rows[0].firma);
    if(lote.muestras.some(m=>m.hash===originalHash))throw error('MUESTRA_IGUAL_A_ORIGINAL');
    const nuevos=lote.muestras.filter(m=>!existentes.some(e=>e.huella===m.hash));
    if(existentes.length+nuevos.length>3)throw error('LIMITE_TRES_MUESTRAS');
    const ocupados=new Set(existentes.map(e=>e.numero));
    const resultado=[];
    for(const muestra of lote.muestras){
      const anterior=existentes.find(e=>e.huella===muestra.hash);
      if(anterior){resultado.push({id:anterior.id,numero:anterior.numero,estado:'ya registrada'});continue;}
      const numero=[1,2,3].find(n=>!ocupados.has(n));ocupados.add(numero);
      const r=await cliente.query(`INSERT INTO firmas_referencia_muestras(referencia_id,numero,origen,firma,huella)
       VALUES($1,$2,'canvas',$3,$4) RETURNING id`,[lote.id,numero,muestra.firma,muestra.hash]);
      resultado.push({id:r.rows[0].id,numero,estado:'registrada'});
    }
    await cliente.query('COMMIT');
    return resultado;
  }catch(e){await cliente.query('ROLLBACK');throw e;}
}
module.exports={huella,validarMuestras,importarMuestras};
