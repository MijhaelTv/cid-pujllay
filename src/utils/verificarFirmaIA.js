// SigNet-F preentrenado (Hafemann et al.), inferencia local en CPU por ONNX Runtime.
// Es un extractor de características, no un certificador de identidad. Comparamos
// sus vectores mediante coseno; esta adaptación NO reproduce el clasificador de su paper.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { decodificarPNG, normalizarImagen, FirmaInvalida } = require('./verificarFirma');

const ALTO=150, ANCHO=220, DIM=2048;
const MODELO=path.join(__dirname,'../../modelos/firmas/signet-f.onnx');
const SHA256='aaf67fbcd02ec22ca405a9e658a9c637653d1596439edecceccb915a7b47c819';
const VERSION='signet-f-0.95-int8-coseno-v1-'+SHA256.slice(0,12);
let sesionPromesa;
let cola=Promise.resolve(), trabajos=0;

function errorIA(codigo) {
  const error=new Error('El cotejo neuronal no está disponible.');
  error.code=codigo;
  return error;
}

function umbralIA(){
  const valor=String(process.env.FIRMA_IA_UMBRAL||'').trim();
  if(!/^\d{1,3}$/.test(valor)||Number(valor)<1||Number(valor)>100)
    throw errorIA('FIRMA_IA_UMBRAL_NO_CONFIGURADO');
  return Number(valor);
}

// Adaptación para las imágenes de Canvas del sistema (420 x 160 o PNG limpio):
// componer canal alfa sobre blanco, localizar tinta y centrar sin deformar la firma.
// El formato 150 x 220, tinta clara sobre fondo negro y rango [0,1] coincide con
// lo que espera SigNet; el reescalado NO es idéntico al preprocesado de GPDS.
function prepararEntrada(firma){
  const imagen=decodificarPNG(firma);
  const {rgba,w,h}=imagen;
  normalizarImagen(imagen); // mismos controles de firma legible que el flujo tradicional
  const pixeles=new Float32Array(w*h);
  let x0=w,y0=h,x1=-1,y1=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    const gris=.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2];
    const tinta=(255-gris)*rgba[i+3]/(255*255);
    if(tinta>=38/255){
      pixeles[y*w+x]=tinta;
      x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
    }
  }
  if(x1<x0||y1<y0)throw new FirmaInvalida('No se detectó una firma legible.');
  const aw=x1-x0+1,ah=y1-y0+1;
  const escala=Math.min(190/aw,120/ah);
  const sw=Math.max(1,Math.round(aw*escala)),sh=Math.max(1,Math.round(ah*escala));
  const ox=Math.floor((ANCHO-sw)/2),oy=Math.floor((ALTO-sh)/2);
  const salida=new Float32Array(ALTO*ANCHO);
  // Suavizado por área en reducción; interpolación bilineal al ampliar.
  const leer=(x,y)=> x<x0||x>x1||y<y0||y>y1 ? 0 : pixeles[y*w+x];
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
    let valor=0;
    if(escala<=1){
      const sx0=x0+x*aw/sw,sx1=x0+(x+1)*aw/sw;
      const sy0=y0+y*ah/sh,sy1=y0+(y+1)*ah/sh;
      let sum=0;
      for(let yy=Math.floor(sy0);yy<Math.ceil(sy1);yy++)
        for(let xx=Math.floor(sx0);xx<Math.ceil(sx1);xx++){
          const peso=Math.max(0,Math.min(sx1,xx+1)-Math.max(sx0,xx))*
                     Math.max(0,Math.min(sy1,yy+1)-Math.max(sy0,yy));
          if(peso)sum+=leer(xx,yy)*peso;
        }
      valor=sum/((sx1-sx0)*(sy1-sy0));
    }else{
      const sx=x0+(x+.5)*aw/sw-.5,sy=y0+(y+.5)*ah/sh-.5;
      const xx=Math.floor(sx),yy=Math.floor(sy),fx=sx-xx,fy=sy-yy;
      valor=(1-fy)*((1-fx)*leer(xx,yy)+fx*leer(xx+1,yy))+
            fy*((1-fx)*leer(xx,yy+1)+fx*leer(xx+1,yy+1));
    }
    salida[(oy+y)*ANCHO+ox+x]=Math.max(0,Math.min(1,valor));
  }
  return salida;
}

function similitudCoseno(a,b){
  if(a.length!==DIM||b.length!==DIM)throw errorIA('FIRMA_IA_DIMENSION');
  let dot=0,na=0,nb=0;
  for(let i=0;i<DIM;i++){
    if(!Number.isFinite(a[i])||!Number.isFinite(b[i]))throw errorIA('FIRMA_IA_VECTOR_INVALIDO');
    dot+=a[i]*b[i];na+=a[i]*a[i];nb+=b[i]*b[i];
  }
  if(na<=1e-12||nb<=1e-12)throw errorIA('FIRMA_IA_VECTOR_VACIO');
  return Math.max(0,Math.min(1,dot/Math.sqrt(na*nb)));
}

async function cargarModelo(){
  if(!sesionPromesa){
    sesionPromesa=(async()=>{
      let digest;
      try{digest=crypto.createHash('sha256').update(fs.readFileSync(MODELO)).digest('hex');}
      catch{throw errorIA('FIRMA_IA_MODELO_FALTANTE');}
      if(digest!==SHA256)throw errorIA('FIRMA_IA_MODELO_INCORRECTO');
      const ort=require('onnxruntime-node');
      const sesion=await ort.InferenceSession.create(MODELO,{
        executionProviders:['cpu'],
        executionMode:'sequential',
        intraOpNumThreads:1, interOpNumThreads:1,
        enableCpuMemArena:false,enableMemPattern:false,
        graphOptimizationLevel:'all'
      });
      if(sesion.inputNames.length!==1||sesion.inputNames[0]!=='imagen'||
         sesion.outputNames.length!==1||sesion.outputNames[0]!=='caracteristicas'){
        await sesion.release();
        throw errorIA('FIRMA_IA_MODELO_INCOMPATIBLE');
      }
      return {ort,sesion};
    })().catch(e=>{sesionPromesa=undefined;throw e;});
  }
  return sesionPromesa;
}

async function extraer(entrada){
  const {ort,sesion}=await cargarModelo();
  const tensor=new ort.Tensor('float32',entrada,[1,1,ALTO,ANCHO]);
  const resultados=await sesion.run({imagen:tensor});
  const salida=resultados.caracteristicas;
  if(!salida||salida.dims.length!==2||salida.dims[0]!==1||salida.dims[1]!==DIM)
    throw errorIA('FIRMA_IA_DIMENSION');
  return salida.data;
}

// Una inferencia por vez, con espera acotada, para proteger la instancia gratuita.
// Una sobrecarga se trata como indisponibilidad, jamás como firma aceptada.
function ejecutarEnCola(fn){
  if(trabajos>=4)return Promise.reject(errorIA('FIRMA_IA_OCUPADA'));
  trabajos++;
  const trabajo=cola.then(fn);
  cola=trabajo.catch(()=>{});
  return trabajo.finally(()=>{trabajos--;});
}

async function medirFirmasIA(referencia,candidata){
  const a=prepararEntrada(referencia),b=prepararEntrada(candidata);
  return ejecutarEnCola(async()=>{
    const va=await extraer(a),vb=await extraer(b);
    const similitud=similitudCoseno(va,vb);
    return {puntaje:Math.round(similitud*100),similitud,version:VERSION};
  });
}

async function compararFirmasIA(referencia,candidata){
  const limite=umbralIA();
  const resultado=await medirFirmasIA(referencia,candidata);
  return {...resultado,umbral:limite,coincide:resultado.puntaje>=limite};
}

// Una sola inferencia de la candidata; hasta cuatro referencias en la misma cola.
// Se comparan todas y se conserva un resultado por muestra, no un promedio.
async function compararGrupoIA(referencias,candidata){
  if(!Array.isArray(referencias)||referencias.length<1||referencias.length>4)
    throw errorIA('FIRMA_IA_GRUPO_INVALIDO');
  const limite=umbralIA(),b=prepararEntrada(candidata);
  const entradas=referencias.map(prepararEntrada);
  return ejecutarEnCola(async()=>{
    const vb=await extraer(b),resultados=[];
    for(const a of entradas){
      const similitud=similitudCoseno(await extraer(a),vb);
      const puntaje=Math.round(similitud*100);
      resultados.push({puntaje,similitud,umbral:limite,coincide:puntaje>=limite,version:VERSION});
    }
    return resultados;
  });
}

module.exports={prepararEntrada,similitudCoseno,medirFirmasIA,compararFirmasIA,
  cargarModelo,umbralIA,VERSION,SHA256,ALTO,ANCHO,DIM,compararGrupoIA};
