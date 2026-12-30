// Conserva IDs y evidencia histórica. Si ya se ejecutó la versión por DNI,
// vuelve a cifrar las plantillas con el nombre; no se necesitan los DNI.
const fs=require('node:fs');
const path=require('node:path');
const pool=require('../src/config/db');
const model=require('../src/models/rostroModel');
const {VERSION}=require('../src/utils/rostroIA');

async function migrar(cliente){
  await cliente.query(fs.readFileSync(path.join(__dirname,'../db/migracion_rostros.sql'),'utf8'));
  await cliente.query('LOCK TABLE rostros_referencia IN ACCESS EXCLUSIVE MODE');
  const {rows:cols}=await cliente.query("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='rostros_referencia'");
  const columnas=new Set(cols.map(c=>c.column_name));
  let convertidas=0;
  if(columnas.has('dni_clave')){
    await cliente.query('ALTER TABLE rostros_referencia ADD COLUMN IF NOT EXISTS nombre_normalizado TEXT');
    const {rows}=await cliente.query('SELECT id,nombre,dni_clave,plantilla_cifrada,modelo FROM rostros_referencia ORDER BY id');
    const nombres=new Set();
    for(const r of rows){
      const nombre=model.normalizarNombre(r.nombre);
      if(nombre.length<3||nombres.has(nombre))throw Error('Hay referencias con nombres inválidos o repetidos. No se realizaron cambios. Revisa las referencias antes de migrar.');
      nombres.add(nombre);
      if(r.modelo!==VERSION)throw Error('Hay una referencia con una versión de modelo incompatible.');
      const vector=model.descifrar(r.plantilla_cifrada,r.dni_clave);
      const cifrada=model.cifrar(vector,model.contextoNombre(r.nombre));
      await cliente.query('UPDATE rostros_referencia SET nombre_normalizado=$1,plantilla_cifrada=$2 WHERE id=$3',[nombre,cifrada,r.id]);
      convertidas++;
    }
    await cliente.query('ALTER TABLE rostros_referencia ALTER COLUMN nombre_normalizado SET NOT NULL');
    await cliente.query('CREATE UNIQUE INDEX IF NOT EXISTS rostros_referencia_nombre_normalizado_key ON rostros_referencia(nombre_normalizado)');
    await cliente.query('ALTER TABLE rostros_referencia DROP COLUMN dni_clave');
  }
  // Se conserva la fecha de consentimiento que registraba la versión anterior,
  // pero las nuevas referencias de prueba no generan una constancia ficticia.
  if(columnas.has('consentimiento_en')){
    await cliente.query('ALTER TABLE rostros_referencia ALTER COLUMN consentimiento_en DROP NOT NULL, ALTER COLUMN consentimiento_en DROP DEFAULT');
  }
  return convertidas;
}
async function main(){
  let cliente;
  try{
    cliente=await pool.connect();
    await cliente.query('BEGIN');
    const convertidas=await migrar(cliente);
    await cliente.query('COMMIT');
    console.log('Migración facial por nombre completada. Referencias anteriores convertidas: '+convertidas);
  }catch(e){
    if(cliente)await cliente.query('ROLLBACK').catch(()=>{});
    console.error('No se pudo completar la migración:',e.message);
    process.exitCode=1;
  }finally{if(cliente)cliente.release();await pool.end();}
}
if(require.main===module)main();
module.exports={migrar};
