const test=require('node:test'),assert=require('node:assert/strict');
const {deflateSync}=require('node:zlib');
const {compararFirmas,plantilla,FirmaInvalida}=require('../src/utils/verificarFirma');
const {cotejarReferencia}=require('../src/utils/cotejoFirma');
const {cotejarDatos}=require('../src/utils/decolecta');

const rutas=[
  [[6,22],[18,6],[26,35],[35,9],[47,26],[59,13],[67,32],[80,20],[110,24],[82,39],[33,40]],
  [[8,8],[45,8],[45,35],[8,35],[8,8],[20,20],[36,20],[36,28],[20,28],[20,20]],
  [[12,8],[30,33],[55,7],[84,35],[110,5],[110,39],[70,39],[50,28],[17,39]]
];
function crc(buf){
  let c=0xffffffff;for(const n of buf){c^=n;for(let i=0;i<8;i++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;
}
function chunk(type,data){
 const len=Buffer.alloc(4),sum=Buffer.alloc(4),b=Buffer.concat([Buffer.from(type),data]);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(b));return Buffer.concat([len,b,sum]);
}
function imagen(ruta,{fondo=false,dx=20,dy=10,k=2,grosor=2}={}){
 const w=420,h=160;const raw=Buffer.alloc((w*4+1)*h);
 if(fondo)for(let y=0;y<h;y++)raw.fill(255,y*(w*4+1)+1,(y+1)*(w*4+1));
 const punto=(x,y)=>{if(x<0||x>=w||y<0||y>=h)return;const i=y*(w*4+1)+1+x*4;raw[i]=fondo?15:17;raw[i+1]=fondo?25:17;raw[i+2]=fondo?120:17;raw[i+3]=255;};
 for(let j=1;j<ruta.length;j++){
  const [a,b]=ruta[j-1],[c,d]=ruta[j],n=Math.ceil(Math.hypot(c-a,d-b)*k*2);
  for(let i=0;i<=n;i++){const x=Math.round(dx+(a+(c-a)*i/n)*k),y=Math.round(dy+(b+(d-b)*i/n)*k);
   for(let u=-grosor;u<=grosor;u++)for(let v=-grosor;v<=grosor;v++)if(u*u+v*v<=grosor*grosor)punto(x+u,y+v);
  }
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const [a,b,c]=rutas.map(r=>imagen(r));
const variantes=rutas.map((r,i)=>imagen(r.map(([x,y],j)=>[x+(j%2?1:-1),y+(j%3===0?1:0)]),{fondo:i%2===0,dx:82,dy:30,k:1.6}));
process.env.FIRMA_UMBRAL='80';
test('tres patrones sintéticos: formas correspondientes en distinto tamaño, posición y fondo',()=>{
 for(const [i,ref] of [a,b,c].entries()){
  const r=compararFirmas(ref,variantes[i]);
  console.log('Patrón sintético',i+1,'misma forma:',r.puntaje);
  assert.ok(r.coincide);
 }
});
test('tres patrones sintéticos: formas distintas quedan debajo del umbral inicial',()=>{
 for(const [i,ref] of [a,b,c].entries())for(const [j,otra] of variantes.entries())if(i!==j){
  const r=compararFirmas(ref,otra);
  console.log('Patrones sintéticos',i+1,'vs',j+1,':',r.puntaje);
  assert.equal(r.coincide,false);
 }
});
test('firma idéntica puntúa 100: no detecta reutilización de una copia',()=>assert.equal(compararFirmas(a,a).puntaje,100));
test('rechaza imagen vacía y PNG corrupto',()=>{
 assert.throws(()=>plantilla(imagen([])),FirmaInvalida);
 assert.throws(()=>plantilla(a.slice(0,-15)+'AAAAAAAAAAA='),FirmaInvalida);
 assert.throws(()=>plantilla('data:image/png;base64,AAAA'),FirmaInvalida);
});
test('no consulta referencias sin identidad cotejada',async()=>{
 const r=await cotejarReferencia({coincide:false,nombres:['NOMBRE PRUEBA']},a,()=>assert.fail('No se debe buscar'));
 assert.equal(r.codigo,'COTEJO_NO_COINCIDE');
});
test('nombre verificado sin referencia y homónimos bloquean el permiso',async()=>{
 const cotejo={coincide:true,nombres:['NOMBRE PRUEBA','PRUEBA NOMBRE']};
 assert.equal((await cotejarReferencia(cotejo,a,async()=>[])).codigo,'FIRMA_SIN_REFERENCIA');
 assert.equal((await cotejarReferencia(cotejo,a,async()=>[{id:1,firma:a},{id:2,firma:b}])).codigo,'FIRMA_REFERENCIA_AMBIGUA');
});
test('busca por nombre verificado, sin DNI, y devuelve el ID para guardar evidencia',async()=>{
 const nombres=['NOMBRE PRUEBA','PRUEBA NOMBRE'];
 const r=await cotejarReferencia({coincide:true,nombres},variantes[0],async entrada=>{assert.deepEqual(entrada,nombres);return [{id:7,firma:a}];});
 assert.equal(r.ok,true);assert.equal(r.verificacion.id,7);assert.equal(r.verificacion.umbral,80);assert.equal(r.verificacion.version,'forma-estatica-v1');
});
test('firma distinta rechazada sin exponer comparación ni imagen a la respuesta pública',async()=>{
 const r=await cotejarReferencia({coincide:true,nombres:['NOMBRE PRUEBA']},b,async()=>[{id:1,firma:a}]);
 assert.equal(r.codigo,'FIRMA_NO_COINCIDE');assert.equal(r.verificacion,undefined);
 assert.equal((await cotejarReferencia({coincide:true,nombres:['NOMBRE PRUEBA']},imagen([]),async()=>[{id:1,firma:a}])).codigo,'FIRMA_INVALIDA');
});
test('Decolecta entrega alternativas normalizadas verificadas sin cambiar la función anterior',async()=>{
 process.env.DECOLECTA_API_TOKEN='token-prueba';
 const res=await cotejarDatos('00000000','Prueba Ejemplo Ána',async()=>({ok:true,json:async()=>({document_number:'00000000',first_name:'Ána',first_last_name:'Prueba',second_last_name:'Ejemplo'})}));
 assert.deepEqual(res,{coincide:true,nombres:['ANA PRUEBA EJEMPLO','PRUEBA EJEMPLO ANA']});
});
// Ejercitar el controlador real, sustituyendo exclusivamente el acceso externo y a BD.
function entorno({coincide=true,refs=[{id:1,firma:a}]}={}){
 const {createRequire}=require('node:module'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const p=path.resolve(__dirname,'../src/controllers/publicoController.js'),reqReal=createRequire(p),registros=[],busquedas=[];
 const mock={
  '../utils/decolecta':{cotejarDatos:async()=>({coincide,nombres:['NOMBRE PRUEBA','PRUEBA NOMBRE']})},
  '../models/firmaModel':{buscarPorNombres:async nombres=>{busquedas.push(nombres);return refs;}},
  '../models/citaModel':{porToken:async()=>({id:3,requiere_autorizacion:true,estado:'aprobada',vigente:true})},
  '../models/registroModel':{crearPermisoApoderado:async x=>registros.push(x)},
  '../models/nivelModel':{},'../models/configModel':{}
 };
 const modulo={exports:{}};
 vm.runInNewContext(fs.readFileSync(p,'utf8'),{module:modulo,require:n=>Object.hasOwn(mock,n)?mock[n]:reqReal(n),console});
 const body={estudiante_nombre:'ESTUDIANTE PRUEBA',apoderado_nombre:'NOMBRE PRUEBA',estudiante_dni:'00000000',apoderado_dni:'00000001',apoderado_domicilio:'Domicilio de prueba',parentesco:'padre',autoriza:true,consentimiento_cotejo:true,consentimiento_firma:true,firma:variantes[0]};
 const enviar=async cambios=>{const res={statusCode:200,status(n){this.statusCode=n;return this;},json(x){this.body=x;return this;}};await modulo.exports.permisoEnviar({params:{token:'a'.repeat(48)},body:{...body,...cambios}},res);return res;};
 return {registros,busquedas,enviar};
}
test('controlador: no guarda cuando faltan consentimiento, identidad, referencia o coincidencia',async()=>{
 for(const [config,cambios,estado] of [[{}, {consentimiento_firma:false},400],[{coincide:false},{},422],[{refs:[]},{},422],[{refs:[{id:1,firma:b}]},{},422],[{refs:[{id:1,firma:a},{id:2,firma:a}]},{},422]]){
  const e=entorno(config),r=await e.enviar(cambios);
  assert.equal(r.statusCode,estado);assert.equal(e.registros.length,0);
  if(config.coincide===false||cambios.consentimiento_firma===false)assert.equal(e.busquedas.length,0);
 }
});
test('controlador: registra permiso solo con la firma y la identidad cotejadas',async()=>{
 const e=entorno(),r=await e.enviar({});
 assert.equal(r.statusCode,201);assert.equal(r.body.ok,true);assert.equal(e.registros.length,1);assert.equal(e.registros[0].verificacionFirma.id,1);assert.equal(e.registros[0].verificacionFirma.coincide,true);
 assert.equal(r.body.verificacionFirma,undefined);
});

const {validarLote,importarLote}=require('../src/utils/importarFirmas');
function falsoCliente(inicial=[]){
 let filas=inicial.map(r=>({...r})),reserva=null,siguiente=filas.length+1;
 const llamadas=[];
 return {llamadas, get filas(){return filas;},async query(sql,params=[]){
  llamadas.push(sql);
  if(sql==='BEGIN'){reserva=filas.map(r=>({...r}));return {rows:[]};}
  if(sql==='ROLLBACK'){filas=reserva;return {rows:[]};}
  if(sql==='COMMIT'||sql.startsWith('LOCK TABLE'))return {rows:[]};
  if(sql.startsWith('SELECT'))return {rows:filas.filter(r=>r.normalizado===params[0]).slice(0,2)};
  if(sql.startsWith('INSERT')){const [nombre,normalizado,firma]=params;const id=siguiente++;filas.push({nombre,normalizado,firma,id});return {rows:[{id}]};}
  throw Error('SQL inesperado');
 }};
}
const lotePrueba={version:1,referencias:[
 {nombre:'Persona Ejemplo Uno',firma:a},{nombre:'Persona Ejemplo Dos',firma:b},{nombre:'Persona Ejemplo Tres',firma:c}
]};
test('importación privada de tres referencias con ID y nombre: repetir no duplica',async()=>{
 const db=falsoCliente();
 const primera=await importarLote(db,lotePrueba);
 assert.deepEqual(primera.map(x=>x.id),[1,2,3]);
 assert.equal(db.filas.length,3);assert.equal(db.filas[0].normalizado,'PERSONA EJEMPLO UNO');
 const segunda=await importarLote(db,lotePrueba);
 assert.equal(db.filas.length,3);
 assert.ok(segunda.every(x=>x.estado==='ya registrada'));
 assert.ok(db.filas.every(x=>!Object.hasOwn(x,'dni')));
});
test('lote privado con duplicados, DNI o imagen inválida se rechaza antes del SQL',()=>{
 assert.throws(()=>validarLote({version:1,referencias:[lotePrueba.referencias[0],lotePrueba.referencias[0]]}));
 assert.throws(()=>validarLote({version:1,referencias:[{...lotePrueba.referencias[0],dni:'00000000'}]}));
 assert.throws(()=>validarLote({version:1,referencias:[{nombre:'Persona',firma:'no es PNG'}]}));
});
test('si una referencia previa difiere, la importación no la reemplaza y revierte las novedades',async()=>{
 const db=falsoCliente([{id:1,nombre:'Persona Ejemplo Dos',normalizado:'PERSONA EJEMPLO DOS',firma:c}]);
 await assert.rejects(importarLote(db,lotePrueba),{codigoImportacion:'REFERENCIA_PREVIA_DISTINTA_O_AMBIGUA_2'});
 assert.equal(db.filas.length,1);assert.equal(db.filas[0].firma,c);assert.ok(db.llamadas.includes('ROLLBACK'));
});
test('no queda expuesta la API de administración de referencias',()=>{
 const fs=require('fs'),path=require('path'),root=path.join(__dirname,'..');
 assert.ok(!fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8').includes("router.use('/firmas-referencia'"));
 assert.ok(!fs.readFileSync(path.join(root,'public/comun.js'),'utf8').includes("'/firmas-referencia.html'"));
});
