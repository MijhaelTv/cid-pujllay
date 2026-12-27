// Comparación offline privada, sin DNI, sin API externa y sin modificar PostgreSQL.
const fs=require('node:fs');
const path=require('node:path');
const {medirFirmasIA,VERSION}=require('../src/utils/verificarFirmaIA');
const {compararFirmas}=require('../src/utils/verificarFirma');
const MAX=185000;
function png(file){
  const p=path.resolve(file);
  if(fs.statSync(p).size>MAX)throw Error('PNG demasiado grande; exporta desde Canvas.');
  return 'data:image/png;base64,'+fs.readFileSync(p).toString('base64');
}
async function mostrar(a,b){
  const IA=await medirFirmasIA(a,b), clasico=compararFirmas(a,b);
  console.log('IA SigNet-F:',IA.puntaje+'/100','| comparación clásica:',clasico.puntaje+'/100');
  console.log('Modelo:',VERSION);
  console.log('Índices de similitud; no son probabilidades de autenticidad. No se guarda nada.');
}
(async()=>{
  const args=process.argv.slice(2);
  if(args.length===3&&args[0]==='--referencias'){
    throw Error('Usa --referencia ARCHIVO_JSON NUMERO CANDIDATA.png (4 argumentos).');
  }
  if(args.length===4&&args[0]==='--referencia'){
    const file=path.resolve(args[1]);
    if(fs.statSync(file).size>30*1024*1024)throw Error('Archivo privado demasiado grande.');
    const datos=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    const indice=Number(args[2]);
    if(!Number.isInteger(indice)||indice<1||indice>datos?.referencias?.length)
      throw Error('Número de referencia inválido.');
    await mostrar(datos.referencias[indice-1].firma,png(args[3]));
    return;
  }
  if(args.length!==2)throw Error('Uso: npm run firmas:ia:comparar -- referencia.png candidata.png');
  await mostrar(png(args[0]),png(args[1]));
})().catch(e=>{console.error('No se pudo comparar:',e.code||e.name);process.exitCode=1;});
