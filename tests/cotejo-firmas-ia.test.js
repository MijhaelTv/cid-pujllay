const test=require('node:test'),assert=require('node:assert/strict');
const {referencias,variantes,imagen}=require('./fixtures/firmasSinteticas');
const {prepararEntrada,similitudCoseno,medirFirmasIA,compararFirmasIA,umbralIA,VERSION,DIM}=require('../src/utils/verificarFirmaIA');
const {compararFirmas,FirmaInvalida}=require('../src/utils/verificarFirma');
const {cotejarReferencia}=require('../src/utils/cotejoFirma');
const {compararFirmaConfigurada}=require('../src/utils/comparadorFirma');
const {performance}=require('node:perf_hooks');
const [a,b,c]=referencias;

test('entrada de la CNN: 150x220, fondo cero, rango válido, rechazo del dibujo vacío',()=>{
  const datos=prepararEntrada(a);
  assert.equal(datos.length,150*220);
  assert.ok(datos.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  assert.ok(datos.some(x=>x>.4));assert.equal(datos[0],0);
  assert.throws(()=>prepararEntrada(imagen([])),FirmaInvalida);
  assert.throws(()=>prepararEntrada('PNG roto'),FirmaInvalida);
});
test('coseno: vectores iguales, ortogonales, dimensiones/valores inválidos',()=>{
  const x=new Float32Array(DIM),y=new Float32Array(DIM);x[0]=1;y[1]=1;
  assert.equal(similitudCoseno(x,x),1);assert.equal(similitudCoseno(x,y),0);
  assert.throws(()=>similitudCoseno(x,new Float32Array(DIM)),{code:'FIRMA_IA_VECTOR_VACIO'});
  assert.throws(()=>similitudCoseno(x,[1]),{code:'FIRMA_IA_DIMENSION'});
  y[2]=NaN;assert.throws(()=>similitudCoseno(x,y),{code:'FIRMA_IA_VECTOR_INVALIDO'});
});
test('modelo real: compara patrones sintéticos, variaciones y formas diferentes',async()=>{
  const inicio=performance.now();
  const igual=await medirFirmasIA(a,a);
  assert.equal(igual.puntaje,100);assert.equal(igual.version,VERSION);
  for(let i=0;i<3;i++){
    const genuina=await medirFirmasIA(referencias[i],variantes[i]);
    for(let j=0;j<3;j++)if(i!==j){
      const diferente=await medirFirmasIA(referencias[i],variantes[j]);
      console.log('Patrón sintético',i+1,'misma forma',genuina.puntaje,'vs forma',j+1,diferente.puntaje,
        '| tradicional:',compararFirmas(referencias[i],variantes[i]).puntaje,compararFirmas(referencias[i],variantes[j]).puntaje);
      assert.ok(genuina.similitud>diferente.similitud,'La variante sintética de la misma forma debe superar a la distinta');
    }
  }
  console.log('Comparaciones técnicas: tiempo total ms',Math.round(performance.now()-inicio),'RSS MiB',Math.round(process.memoryUsage().rss/1048576));
});
test('IA requiere umbral explícito y no sustituye automáticamente el criterio anterior',async()=>{
  process.env.FIRMA_MODO='ia';delete process.env.FIRMA_IA_UMBRAL;
  await assert.rejects(compararFirmaConfigurada(a,a),{code:'FIRMA_IA_UMBRAL_NO_CONFIGURADO'});
  process.env.FIRMA_IA_UMBRAL='abc';assert.throws(umbralIA,{code:'FIRMA_IA_UMBRAL_NO_CONFIGURADO'});
  process.env.FIRMA_MODO='modo_invalido';await assert.rejects(compararFirmaConfigurada(a,a),{code:'FIRMA_MODO_INVALIDO'});
  process.env.FIRMA_MODO='tradicional';
  assert.equal((await compararFirmaConfigurada(a,a)).version,'forma-estatica-v1');
});
test('flujo de identidad y referencia usa el modelo real; no devuelve puntaje al rechazar',async()=>{
  process.env.FIRMA_MODO='ia';process.env.FIRMA_IA_UMBRAL='100';
  const datos={coincide:true,nombres:['PRUEBA']};
  const buscar=async()=>[{id:123,firma:a}];
  const r=await cotejarReferencia(datos,a,buscar);
  assert.ok(r.ok);assert.equal(r.verificacion.id,123);assert.equal(r.verificacion.version,VERSION);
  assert.equal(r.verificacion.umbral,100);
  const rechazo=await cotejarReferencia(datos,b,buscar);
  assert.equal(rechazo.codigo,'FIRMA_NO_COINCIDE');assert.equal(rechazo.verificacion,undefined);
  assert.equal((await cotejarReferencia(datos,imagen([]),buscar)).codigo,'FIRMA_INVALIDA');
  assert.equal((await cotejarReferencia({coincide:false,nombres:[]},a,()=>assert.fail('Consulta indebida'))).codigo,'COTEJO_NO_COINCIDE');
  delete process.env.FIRMA_IA_UMBRAL;
  await assert.rejects(cotejarReferencia(datos,a,buscar),{code:'FIRMA_IA_UMBRAL_NO_CONFIGURADO'});
  process.env.FIRMA_MODO='tradicional';
});

test('controlador de permisos: registra la evidencia neuronal y bloquea si IA no está configurada',async()=>{
  const {createRequire}=require('node:module'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const p=path.resolve(__dirname,'../src/controllers/publicoController.js'),reqReal=createRequire(p);
  const registros=[];
  const mock={
    '../utils/decolecta':{cotejarDatos:async()=>({coincide:true,nombres:['NOMBRE PRUEBA']})},
    '../models/firmaModel':{buscarPorNombres:async()=>[{id:42,firma:a}]},
    '../models/citaModel':{porToken:async()=>({id:3,requiere_autorizacion:true,estado:'aprobada',vigente:true})},
    '../models/registroModel':{crearPermisoApoderado:async x=>registros.push(x)},
    '../models/nivelModel':{},'../models/configModel':{}
  };
  const modulo={exports:{}};
  vm.runInNewContext(fs.readFileSync(p,'utf8'),{module:modulo,require:n=>Object.hasOwn(mock,n)?mock[n]:reqReal(n),console:{warn(){}}});
  const enviar=async firma=>{
    const res={statusCode:200,status(n){this.statusCode=n;return this;},json(x){this.body=x;return this;}};
    await modulo.exports.permisoEnviar({params:{token:'a'.repeat(48)},body:{
      estudiante_nombre:'ESTUDIANTE PRUEBA',apoderado_nombre:'NOMBRE PRUEBA',
      estudiante_dni:'00000000',apoderado_dni:'00000001',apoderado_domicilio:'Domicilio ficticio',
      parentesco:'padre',autoriza:true,consentimiento_cotejo:true,consentimiento_firma:true,firma}},res);
    return res;
  };
  process.env.FIRMA_MODO='ia';process.env.FIRMA_IA_UMBRAL='90';
  assert.equal((await enviar(variantes[0])).statusCode,201);
  assert.equal(registros[0].verificacionFirma.version,VERSION);
  assert.equal(registros[0].verificacionFirma.id,42);
  assert.equal((await enviar(b)).statusCode,422);
  delete process.env.FIRMA_IA_UMBRAL;
  const noDisponible=await enviar(a);
  assert.equal(noDisponible.statusCode,503);
  assert.equal(noDisponible.body.codigo,'FIRMA_COTEJO_NO_DISPONIBLE');
  assert.equal(registros.length,1);
  process.env.FIRMA_MODO='tradicional';
});
