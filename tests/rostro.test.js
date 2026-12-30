const {test}=require('node:test');
const assert=require('node:assert/strict');
const ort=require('onnxruntime-node');
const ia=require('../src/utils/rostroIA');
const reto=require('../src/utils/retoFacial');
const model=require('../src/models/rostroModel');
const {decodificarPNG}=require('../src/utils/capturaPNG');
const v=Array(128).fill(0);v[0]=1;
const otro=Array(128).fill(0);otro[1]=1;
const prueba=()=>({paso:'abierto',hechos:0,objetivo:2,referencia:{id:'1',vector:v},vectores:[],scores:[],umbral:.55});
test('modelo ONNX de detector, descriptor y malla ejecutan inferencia en CPU',async()=>{
 const ss=await ia.modelos();
 for(const [i,n] of [640,112,192].entries()){
   const s=ss[i],out=await s.run({[s.inputNames[0]]:new ort.Tensor('float32',new Float32Array(n*n*3),[1,3,n,n])});
   assert.ok(Object.values(out).every(t=>t.data.every(Number.isFinite)));
   if(i===1)assert.equal(Object.values(out)[0].data.length,128);
   if(i===2)assert.ok(Object.values(out).some(t=>t.data.length===1404));
 }
});
test('una imagen sin rostro se rechaza',async()=>{
 const [det]=await ia.modelos();
 await assert.rejects(ia.detectar({w:320,h:320,rgba:new Uint8Array(320*320*4)},det),/Centra tu rostro/);
});
test('cotejo coseno distingue vectores iguales y ortogonales',()=>{
 assert.equal(ia.similitud(v,v),1);assert.equal(ia.similitud(v,otro),0);
 assert.equal(ia.similitud(v,[1]),-1);
});
test('requiere abierto-cerrado-abierto dos veces y no acepta cerrar sin inicio',()=>{
 const p=prueba();
 const a=ojos=>({ojos,vector:v});
 reto.avanzar(p,a([.1,.1]),0);assert.equal(p.paso,'abierto');
 reto.avanzar(p,a([.25,.26]),500);assert.equal(p.paso,'cerrado');
 reto.avanzar(p,a([.25,.26]),1000);assert.equal(p.paso,'cerrado');
 reto.avanzar(p,a([.10,.1]),1500);assert.equal(p.paso,'reabierto');
 reto.avanzar(p,a([.25,.26]),2000);assert.equal(p.hechos,1);assert.equal(p.paso,'cerrado');
 reto.avanzar(p,a([.1,.1]),2500);reto.avanzar(p,a([.26,.26]),3000);assert.equal(p.paso,'listo');assert.equal(p.hechos,2);
});
test('rechaza rostro distinto y cambio de persona entre fases',()=>{
 const p=prueba();assert.throws(()=>reto.avanzar(p,{ojos:[.25,.25],vector:otro},1000),/no coincide/);
 reto.avanzar(p,{ojos:[.25,.25],vector:v},1000);
 assert.throws(()=>reto.avanzar(p,{ojos:[.1,.1],vector:otro},1500),/rostro cambió/);
});
test('un reto no puede usarse en otro enlace ni consumirse antes de terminar',async()=>{
 const r=reto.nuevo({scope:'permiso:A',datos:{dni:'12345678'},referencia:{id:'1',vector:v}});
 await assert.rejects(reto.consumir(r.reto,'permiso:B',{dni:'12345678'},'12345678'),/expiró/);
 await assert.rejects(reto.consumir(r.reto,'permiso:A',{dni:'12345678'},'12345678'),/Verifica/);
});
test('cifra referencia y exige autenticidad e identidad de contexto',()=>{
 process.env.ROSTRO_CLAVE='a'.repeat(64);
 const h=model.contextoNombre('José Pérez'),s=model.cifrar(v,h);
 assert.notEqual(s,model.cifrar(v,h));assert.deepEqual(model.descifrar(s,h),v);
 assert.throws(()=>model.descifrar(s,model.contextoNombre('Otro Nombre')));
 assert.equal(model.contextoNombre("  JOSE   PÉREZ "),h);
 assert.equal(model.normalizarNombre(" Peña "), "peña");
 assert.notEqual(model.normalizarNombre("Peña"),model.normalizarNombre("Pena"));
 delete process.env.ROSTRO_CLAVE;
});
test('rechaza captura arbitraria y mal formada',()=>{
 assert.throws(()=>decodificarPNG('data:image/png;base64,AA=='),/captura/);
});
