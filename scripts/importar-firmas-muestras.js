const fs=require('node:fs'),path=require('node:path');
const {validarMuestras,importarMuestras}=require('../src/utils/importarMuestrasFirma');
(async()=>{
  const args=process.argv.slice(2);
  if(args.length!==2||args[0]!=='--autorizadas'){
    console.error('Uso: npm run db:firmas:muestras:importar -- --autorizadas "ruta/firmas_muestras_privadas.json"');
    process.exitCode=1;return;
  }
  let datos;
  try{
    const archivo=fs.realpathSync(path.resolve(args[1])),publica=path.resolve(__dirname,'../public');
    const relativa=path.relative(publica,archivo);
    if(!relativa||(!relativa.startsWith('..'+path.sep)&&relativa!=='..'&&!path.isAbsolute(relativa)))throw Error('ARCHIVO_PUBLICO');
    if(fs.statSync(archivo).size>1024*1024)throw Error('ARCHIVO_GRANDE');
    datos=JSON.parse(fs.readFileSync(archivo,'utf8').replace(/^\uFEFF/,''));
    validarMuestras(datos);
  }catch(e){console.error('No se puede importar el archivo:',e.codigo||e.code||e.message);process.exitCode=1;return;}
  const pool=require('../src/config/db');
  let cliente;
  try{
    if(!process.env.DATABASE_URL)throw Error('DATABASE_URL_FALTANTE');
    cliente=await pool.connect();
    console.table(await importarMuestras(cliente,datos));
    console.log('Importación completada; no se modificó la referencia original.');
  }catch(e){console.error('No se pudo importar:',e.codigo||e.code||e.message);process.exitCode=1;}
  finally{cliente?.release();await pool.end();}
})();
