// Uso: npm run db:firmas:importar -- --autorizadas [ruta al archivo privado JSON]
const fs=require('node:fs'),path=require('node:path');
const {validarLote,importarLote}=require('../src/utils/importarFirmas');
const root=path.resolve(__dirname,'..');
async function ejecutar(){
 const argumentos=process.argv.slice(2);
 if(!argumentos.includes('--autorizadas')){
  console.error('Confirma que cuentas con la autorización de todos los firmantes. Ejecuta con --autorizadas únicamente si es así.');
  process.exitCode=1;return;
 }
 const archivos=argumentos.filter(a=>a!=='--autorizadas');
 if(archivos.length>1){console.error('Indica como máximo una ruta al JSON privado.');process.exitCode=1;return;}
 let datos,archivo;
 try{
  archivo=fs.realpathSync(path.resolve(root,archivos[0]||'firmas_referencia_privadas.json'));
  const publica=path.join(root,'public');
  const relativa=path.relative(publica,archivo);
  if(!relativa||(!relativa.startsWith('..'+path.sep)&&relativa!=='..'&&!path.isAbsolute(relativa)))throw Error('ARCHIVO_DENTRO_DE_PUBLIC');
  if(fs.statSync(archivo).size>30*1024*1024)throw Error('ARCHIVO_DEMASIADO_GRANDE');
  // Acepta UTF-8 con BOM (editores Windows). No imprime datos ni credenciales.
  datos=JSON.parse(fs.readFileSync(archivo,'utf8').replace(/^\uFEFF/,''));
  validarLote(datos);
 }catch(e){
  console.error('No se pudo validar el JSON privado:',e.codigoImportacion||e.code||'ARCHIVO_INVALIDO');
  process.exitCode=1;return;
 }
 require('dotenv').config({path:path.join(root,'.env')});
 if(!process.env.DATABASE_URL){console.error('Falta DATABASE_URL en el entorno o .env del proyecto.');process.exitCode=1;return;}
 const pool=require('../src/config/db');
 let cliente;
 try{
  cliente=await pool.connect();
  const resultado=await importarLote(cliente,datos);
  for(const r of resultado)console.log('Muestra '+r.muestra+' — ID '+r.id+' — '+r.estado);
  console.log('Importación finalizada: '+resultado.length+' referencias comprobadas. No se guardaron DNI.');
 }catch(e){
  console.error('Importación no realizada:',e.codigoImportacion||e.code||'ERROR_INTERNO');
  console.error('La operación completa se revierte si hay una referencia diferente con el mismo nombre o algún otro error.');
  process.exitCode=1;
 }finally{if(cliente)cliente.release();await pool.end();}
}
ejecutar().catch(()=>{console.error('No se pudo completar la importación.');process.exitCode=1;});
