// Recibe pares etiquetados de PNG consentidos en un JSON local. No imprime imágenes,
// rutas, nombres ni conexiones a BD; agrega métricas para ayudar a calibrar.
const fs=require('node:fs'),path=require('node:path');
const {medirFirmasIA}=require('../src/utils/verificarFirmaIA');
const {compararFirmas}=require('../src/utils/verificarFirma');
function cargarPNG(base,archivo){
  if(typeof archivo!=='string'||!archivo)throw Error('Ruta PNG inválida');
  const ruta=path.resolve(base,archivo);
  if(fs.statSync(ruta).size>185000)throw Error('PNG demasiado grande');
  return 'data:image/png;base64,'+fs.readFileSync(ruta).toString('base64');
}
function metricas(datos,campo,umbral){
  const positivos=datos.filter(x=>x.mismaPersona),negativos=datos.filter(x=>!x.mismaPersona);
  const fn=positivos.filter(x=>x[campo]<umbral).length,fp=negativos.filter(x=>x[campo]>=umbral).length;
  return {umbral,falsosRechazos:fn,aceptacionesIncorrectas:fp,
    FRR:(fn/positivos.length*100).toFixed(1)+'%',FAR:(fp/negativos.length*100).toFixed(1)+'%'};
}
(async()=>{
  if(process.argv.length!==3)throw Error('Uso: npm run firmas:ia:validar -- firmas_validacion_privadas.json');
  const archivo=path.resolve(process.argv[2]);if(fs.statSync(archivo).size>1024*1024)throw Error('JSON demasiado grande.');
  const datos=JSON.parse(fs.readFileSync(archivo,'utf8').replace(/^\uFEFF/,''));
  if(!Array.isArray(datos.pares)||datos.pares.length<2||datos.pares.length>300||
     datos.pares.some(p=>typeof p.mismaPersona!=='boolean')||
     !datos.pares.some(p=>p.mismaPersona)||!datos.pares.some(p=>!p.mismaPersona))throw Error('Necesitas pares positivos y negativos etiquetados.');
  const base=path.dirname(archivo),resultados=[];
  for(const p of datos.pares){
    const ref=cargarPNG(base,p.referencia), candidata=cargarPNG(base,p.candidata);
    if(ref===candidata)throw Error('Las copias exactas no son muestras independientes.');
    const ia=await medirFirmasIA(ref,candidata),tradicional=compararFirmas(ref,candidata);
    resultados.push({mismaPersona:p.mismaPersona,ia:ia.puntaje,tradicional:tradicional.puntaje});
  }
  const positivos=resultados.filter(x=>x.mismaPersona).length,negativos=resultados.length-positivos;
  console.log('Pares genuinos:',positivos,'| pares de distintas personas:',negativos);
  for(const campo of ['ia','tradicional']){
    const genuinos=resultados.filter(x=>x.mismaPersona).map(x=>x[campo]);
    const otros=resultados.filter(x=>!x.mismaPersona).map(x=>x[campo]);
    console.log(campo,'genuinos min/max',Math.min(...genuinos),Math.max(...genuinos),'ajenos min/max',Math.min(...otros),Math.max(...otros));
    console.table([70,75,80,85,90,95,100].map(u=>metricas(resultados,campo,u)));
  }
  console.log('Resultados de esta muestra solamente. La selección del umbral y la prueba final deben hacerse en grupos separados de muestras independientes. No se cambió ninguna configuración.');
})().catch(e=>{console.error('No se pudo validar; comprueba formato e imágenes de los pares.',e.code||e.name);process.exitCode=1;});
