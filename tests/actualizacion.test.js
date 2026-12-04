const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const codigo=fs.readFileSync(require('node:path').join(__dirname,'../public/comun.js'),'utf8');
function entorno(){
 const eventos={}; const reloj=[];
 const document={visibilityState:'visible',activeElement:null,addEventListener:(tipo,fn)=>eventos[tipo]=fn,querySelectorAll:()=>[]};
 const context=vm.createContext({document,window:{},setInterval:(fn,ms)=>{reloj.push({fn,ms});},fetch:async()=>({status:200,ok:true,json:async()=>({ok:true})})});
 vm.runInContext(codigo,context);
 return {document,reloj,eventos,context,eval:s=>vm.runInContext(s,context)};
}
const drenar=()=>new Promise(resolve=>setImmediate(resolve));
test('consulta automática a los cinco segundos y al volver a la pestaña',async()=>{
 const e=entorno();e.eval('let llamadas=0; const cargar=cargaPeriodica(async()=>{llamadas++});');
 assert.equal(e.reloj[0].ms,5000);await e.eval('cargar()');e.reloj[0].fn();await drenar();assert.equal(e.eval('llamadas'),2);
 e.document.visibilityState='hidden';e.reloj[0].fn();await drenar();assert.equal(e.eval('llamadas'),2);
 e.document.visibilityState='visible';e.eventos.visibilitychange();await drenar();assert.equal(e.eval('llamadas'),3);
});
test('pausa ante edición, y descarta respuesta si se empieza a editar durante consulta',async()=>{
 const e=entorno();e.eval('let editar=false,aplicadas=0,terminar;const cargar=cargaPeriodica(async(vigente)=>{await new Promise(r=>terminar=r);if(vigente())aplicadas++},{puedeActualizar:()=>!editar});');
 e.eval('editar=true');e.reloj[0].fn();await drenar();assert.equal(e.eval('typeof terminar'),'undefined');
 e.eval('editar=false');e.reloj[0].fn();await drenar();e.eval('editar=true;terminar()');await drenar();assert.equal(e.eval('aplicadas'),0);
});
test('no solapa consultas automáticas y prioriza una actualización manual pendiente',async()=>{
 const e=entorno();e.eval('let llamadas=0,aplicadas=0,terminar;const cargar=cargaPeriodica(async(vigente)=>{llamadas++;await new Promise(r=>terminar=r);if(vigente())aplicadas++});');
 e.reloj[0].fn();await drenar();e.reloj[0].fn();await drenar();assert.equal(e.eval('llamadas'),1);
 const manual=e.eval('cargar()');e.eval('terminar()');await drenar();assert.equal(e.eval('aplicadas'),0);assert.equal(e.eval('llamadas'),2);
 e.eval('terminar()');await manual;assert.equal(e.eval('aplicadas'),1);
});
test('no actualiza durante escrituras y descarta lecturas previas a un envío',async()=>{
 const e=entorno();e.eval('let llamadas=0,aplicadas=0,terminar;const cargar=cargaPeriodica(async(vigente)=>{llamadas++;await new Promise(r=>terminar=r);if(vigente())aplicadas++});');
 e.reloj[0].fn();await drenar();await e.eval("api('/api/prueba',{method:'POST'})");e.eval('terminar()');await drenar();assert.equal(e.eval('aplicadas'),0);
 e.context.fetch=()=>new Promise(r=>e.context.finalizarFetch=r);const escrita=e.eval("api('/api/prueba',{method:'PATCH'})");e.reloj[0].fn();await drenar();assert.equal(e.eval('llamadas'),1);e.context.finalizarFetch({status:200,ok:true,json:async()=>({})});await escrita;
});
test('detecta texto y cambios de casillas aunque se pierda el foco',()=>{
 const e=entorno();e.document.querySelectorAll=()=>[{type:'text',value:'Alumno nuevo',defaultValue:''}];assert.equal(e.eval("formularioConBorrador('input')"),true);
 e.document.querySelectorAll=()=>[{type:'checkbox',checked:true,defaultChecked:false}];assert.equal(e.eval("formularioConBorrador('input')"),true);
 e.document.querySelectorAll=()=>[{type:'text',value:'',defaultValue:''},{type:'checkbox',checked:false,defaultChecked:false}];assert.equal(e.eval("formularioConBorrador('input')"),false);
});
