const crypto=require('node:crypto');
const {ErrorNegocio}=require('../config/errores');
const ia=require('./rostroIA');
const ref=require('../models/rostroModel');
const retos=new Map();
let ejecutando=false;
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const fallo=(m)=>new ErrorNegocio(m,422);
function umbral(){
  const n=Number(process.env.ROSTRO_UMBRAL||0.55);
  if(!Number.isFinite(n)||n<.4||n>.95)throw new Error('ROSTRO_UMBRAL inválido');
  return n;
}
function limpiar(){
  for(const [k,v] of retos)if(Date.now()>v.expira)retos.delete(k);
}
function nuevo({scope,datos,referencia=null,registro=null}){
  limpiar();
  if(retos.size>=64)throw new ErrorNegocio('Verificación ocupada. Intenta en un momento.',503);
  const id=crypto.randomBytes(32).toString('hex');
  retos.set(id,{scope,datos:hash(JSON.stringify(datos)),referencia,registro,expira:Date.now()+180000,paso:'abierto',objetivo:crypto.randomInt(1,3),hechos:0,frames:0,ultimo:0,vistos:new Set(),vectores:[],scores:[],umbral:umbral()});
  return {reto:id,paso:'abierto',mensaje:'Mira directamente a la cámara con ambos ojos abiertos.'};
}
function acceder(id,scope){
  limpiar();
  const r=retos.get(id);
  if(!r||r.scope!==scope)throw fallo('La verificación expiró. Iníciala de nuevo.');
  return r;
}
function estado(r){
  const mensajes={abierto:'Mira directamente a la cámara con ambos ojos abiertos.',cerrado:'Cierra ambos ojos un instante, hasta que te pidamos abrirlos.',reabierto:'Abre los ojos y mira al frente.',listo:'Identidad facial y parpadeo comprobados.'};
  return {paso:r.paso,mensaje:mensajes[r.paso],hechos:r.hechos,objetivo:r.objetivo};
}
function avanzar(r,{ojos,vector},ahora){
  const score=r.referencia?ia.similitud(vector,r.referencia.vector):null;
  const abierto=ojos.every(x=>x>=.19);
  if(r.paso==='abierto'){
    if(!abierto)return;
    if(score!==null&&score<r.umbral)throw fallo('El rostro no coincide con la referencia registrada. Contacta a la encargada si el problema persiste.');
    r.base=ojos;r.vectores.push(vector);if(score!==null)r.scores.push(score);
    r.paso='cerrado';r.faseEn=ahora;
  }else{
    // Impide intercambiar la persona entre fases. Los ojos cerrados alteran el descriptor.
    if(ia.similitud(vector,r.vectores[0])<.40)throw fallo('El rostro cambió durante la prueba. Inicia de nuevo.');
    if(r.paso==='cerrado' && ahora-r.faseEn>=250 && ojos.every((x,i)=>x<=Math.min(.16,r.base[i]*.68))){
      r.paso='reabierto';r.faseEn=ahora;
    }else if(r.paso==='reabierto' && ahora-r.faseEn>=250 && ojos.every((x,i)=>x>=Math.max(.19,r.base[i]*.78))){
      if(score!==null&&score<r.umbral)throw fallo('El rostro no coincide con la referencia registrada.');
      r.vectores.push(vector);if(score!==null)r.scores.push(score);
      if(++r.hechos>=r.objetivo){r.paso='listo';r.expira=ahora+120000;}
      else{r.paso='cerrado';r.faseEn=ahora;}
    }
  }
}
async function fotograma(id,scope,captura){
  const r=acceder(id,scope);
  if(r.paso==='listo')return estado(r);
  if(ejecutando||r.ocupado)return {...estado(r),mensaje:'Procesando otra captura. Mantén la posición.'};
  const ahora=Date.now();
  if(ahora-r.ultimo<200)throw new ErrorNegocio('Espera antes de otra captura.',429);
  r.ultimo=ahora;
  if(++r.frames>80){retos.delete(id);throw fallo('Prueba agotada. Iníciala nuevamente.');}
  if(typeof captura!=='string'||captura.length>650000)throw fallo('Captura inválida.');
  const h=hash(captura);
  if(r.vistos.has(h))return estado(r);
  r.vistos.add(h);r.ocupado=ejecutando=true;
  try{
    let datos;
    try{datos=await ia.analizar(captura);}
    catch(e){if(e instanceof ErrorNegocio||e.name==='CapturaInvalida')return {...estado(r),mensaje:e.message};throw e;}
    try{avanzar(r,datos,Date.now());}
    catch(e){retos.delete(id);throw e;}
    if(r.paso==='listo'&&r.registro){
      const vector=ia.normalizar(r.vectores[0].map((_,i)=>r.vectores.reduce((s,v)=>s+v[i],0)/r.vectores.length));
      try{await ref.registrar({...r.registro,vector});}
      finally{retos.delete(id);}
    }
    return estado(r);
  }finally{r.ocupado=ejecutando=false;}
}
async function consumir(id,scope,datos,nombre){
  const r=acceder(id,scope);
  if(r.ocupado||r.paso!=='listo'||r.registro||r.datos!==hash(JSON.stringify(datos)))throw fallo('Verifica el rostro de nuevo para estos datos.');
  retos.delete(id);
  const actual=await ref.obtener(nombre);
  if(!actual||actual.id!==r.referencia.id)throw fallo('La referencia cambió. Inicia de nuevo.');
  return {id:actual.id,similitud:Math.min(...r.scores),umbral:r.umbral,modelo:ia.VERSION,parpadeos:r.hechos};
}
module.exports={nuevo,fotograma,consumir,avanzar,umbral};
